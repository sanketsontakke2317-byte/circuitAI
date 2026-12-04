import { COMPONENT_LIBRARY, parseValueToSI } from '../schema/componentLibrary';
import { CircuitNetlistSchema, type CircuitNetlist, type NetlistComponent } from '../schema/circuitSchema';

export interface ErcIssue {
  code:
    | 'SCHEMA_ERROR'
    | 'UNKNOWN_COMPONENT'
    | 'UNKNOWN_PIN'
    | 'DUPLICATE_NET'
    | 'DUPLICATE_PIN_CONNECTION'
    | 'SINGLE_PIN_NET'
    | 'FLOATING_PIN'
    | 'MISSING_GROUND'
    | 'DISCONNECTED_CIRCUIT'
    | 'SHORTED_SOURCE'
    | 'CONFLICTING_PARALLEL_SOURCES'
    | 'MISSING_CURRENT_LIMITING_RESISTOR'
    | 'POLARITY_REVERSED'
    | 'RATING_EXCEEDED'
    | 'TOPOLOGY_ERROR'
    | 'PROMPT_MISMATCH';
  message: string;
  componentId?: string;
  netName?: string;
}

export interface ValidateNetlistOptions {
  prompt?: string;
}

export interface ErcResult {
  valid: boolean;
  errors: ErcIssue[];
  netlist?: CircuitNetlist;
}

class DisjointSet {
  private parent = new Map<string, string>();

  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    const p = this.parent.get(x)!;
    if (p === x) return x;
    const root = this.find(p);
    this.parent.set(x, root);
    return root;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

function getSourceVoltage(comp: NetlistComponent): number {
  return parseValueToSI(comp.value, comp.unit) ?? 0;
}

function isSwitchClosed(comp: NetlistComponent): boolean {
  const v = comp.value.trim().toLowerCase();
  return v === 'closed' || v === '1' || v === 'true';
}

export function validateCircuitNetlist(rawInput: unknown, options: ValidateNetlistOptions = {}): ErcResult {
  const parsed = CircuitNetlistSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      valid: false,
      errors: parsed.error.issues.map((issue) => ({
        code: 'SCHEMA_ERROR' as const,
        message: `${issue.path.length ? issue.path.join('.') + ': ' : ''}${issue.message}`,
      })),
    };
  }

  const netlist = parsed.data;
  const errors: ErcIssue[] = [];
  const compMap = new Map<string, NetlistComponent>();
  for (const c of netlist.components) {
    compMap.set(c.id, c);
  }

  // 1. Net uniqueness, pin existence, and pin-to-net mapping
  const netNames = new Set<string>();
  const pinToNet = new Map<string, string>();
  const compUsedPins = new Map<string, Set<string>>();
  for (const c of netlist.components) {
    compUsedPins.set(c.id, new Set<string>());
  }

  for (const net of netlist.nets) {
    if (netNames.has(net.name)) {
      errors.push({
        code: 'DUPLICATE_NET',
        netName: net.name,
        message: `Duplicate net name "${net.name}". Merge connections under one net.`,
      });
    }
    netNames.add(net.name);

    const uniqueConns = new Set(net.connections);
    if (uniqueConns.size < 2) {
      errors.push({
        code: 'SINGLE_PIN_NET',
        netName: net.name,
        message: `Net "${net.name}" has fewer than 2 distinct connections (${net.connections.join(', ')}). Single-pin nets are invalid.`,
      });
    }

    for (const conn of uniqueConns) {
      const dotIdx = conn.indexOf('.');
      const compId = conn.slice(0, dotIdx);
      const pinName = conn.slice(dotIdx + 1);
      const comp = compMap.get(compId);

      if (!comp) {
        errors.push({
          code: 'UNKNOWN_COMPONENT',
          componentId: compId,
          netName: net.name,
          message: `Connection "${conn}" in net "${net.name}" references non-existent component "${compId}".`,
        });
        continue;
      }

      const spec = COMPONENT_LIBRARY[comp.type];
      if (!spec.pins.includes(pinName)) {
        errors.push({
          code: 'UNKNOWN_PIN',
          componentId: compId,
          netName: net.name,
          message: `Connection "${conn}" uses invalid pin "${pinName}" for ${comp.type} "${compId}". Valid pins: ${spec.pins.join(', ')}.`,
        });
        continue;
      }

      const prevNet = pinToNet.get(conn);
      if (prevNet && prevNet !== net.name) {
        errors.push({
          code: 'DUPLICATE_PIN_CONNECTION',
          componentId: compId,
          netName: net.name,
          message: `Pin "${conn}" is connected to multiple nets ("${prevNet}" and "${net.name}"). Merge those nets into one.`,
        });
      } else {
        pinToNet.set(conn, net.name);
        compUsedPins.get(compId)?.add(pinName);
      }
    }
  }

  // 2. Floating / unconnected required pins
  for (const comp of netlist.components) {
    const spec = COMPONENT_LIBRARY[comp.type];
    const used = compUsedPins.get(comp.id) ?? new Set<string>();
    const missingPins = spec.pinSpecs
      .filter((p) => p.required && !used.has(p.name))
      .map((p) => `${p.name} (pin ${p.number})`);
    if (missingPins.length > 0) {
      errors.push({
        code: 'FLOATING_PIN',
        componentId: comp.id,
        message: `Component "${comp.id}" (${comp.type}) has unconnected required pin(s): ${missingPins.join(', ')}.`,
      });
    }
  }

  // 3. Ground reference check
  const groundNet = netlist.nets.find((n) => n.name === netlist.ground);
  const groundComps = netlist.components.filter((c) => c.type === 'ground');
  if (groundComps.length === 0) {
    errors.push({
      code: 'MISSING_GROUND',
      message: `Circuit must include at least one component of type "ground" connected to net "${netlist.ground}".`,
    });
  }
  if (!groundNet) {
    errors.push({
      code: 'MISSING_GROUND',
      netName: netlist.ground,
      message: `Ground net "${netlist.ground}" is missing from "nets".`,
    });
  } else {
    for (const gComp of groundComps) {
      const gPinNet = pinToNet.get(`${gComp.id}.gnd`);
      if (gPinNet && gPinNet !== netlist.ground) {
        errors.push({
          code: 'MISSING_GROUND',
          componentId: gComp.id,
          netName: gPinNet,
          message: `Ground component "${gComp.id}.gnd" must connect to ground net "${netlist.ground}" (found "${gPinNet}").`,
        });
      }
    }
  }

  // 4. Connected graph check (all components connected together)
  if (netlist.components.length > 1) {
    const adj = new Map<string, Set<string>>();
    for (const c of netlist.components) adj.set(c.id, new Set());
    for (const net of netlist.nets) {
      const compsInNet = Array.from(
        new Set(
          net.connections
            .map((conn) => conn.slice(0, conn.indexOf('.')))
            .filter((id) => compMap.has(id))
        )
      );
      for (let i = 0; i < compsInNet.length; i++) {
        for (let j = i + 1; j < compsInNet.length; j++) {
          adj.get(compsInNet[i])?.add(compsInNet[j]);
          adj.get(compsInNet[j])?.add(compsInNet[i]);
        }
      }
    }
    const startId = groundComps[0]?.id || netlist.components[0].id;
    const visited = new Set<string>();
    const queue = [startId];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (visited.has(curr)) continue;
      visited.add(curr);
      for (const next of adj.get(curr) ?? []) {
        if (!visited.has(next)) queue.push(next);
      }
    }
    const disconnected = netlist.components.filter((c) => !visited.has(c.id));
    if (disconnected.length > 0) {
      errors.push({
        code: 'DISCONNECTED_CIRCUIT',
        componentId: disconnected[0].id,
        message: `Disconnected island detected: component(s) ${disconnected.map((d) => d.id).join(', ')} are not connected to the main circuit.`,
      });
    }
  }

  // Stop structural topology checks if fundamental pin/net errors already exist
  if (errors.length > 0) {
    return { valid: false, errors };
  }

  // 5. Shorted voltage sources & parallel conflicting voltage sources (via zero-impedance union-find)
  const zeroZ = new DisjointSet();
  for (const net of netlist.nets) zeroZ.find(net.name);
  for (const comp of netlist.components) {
    if (comp.type === 'switch' && isSwitchClosed(comp)) {
      const n1 = pinToNet.get(`${comp.id}.pin1`);
      const n2 = pinToNet.get(`${comp.id}.pin2`);
      if (n1 && n2) zeroZ.union(n1, n2);
    }
  }

  const voltageSources = netlist.components.filter(
    (c) => c.type === 'battery' || c.type === 'dc_source' || c.type === 'ac_source'
  );

  for (const src of voltageSources) {
    const nPos = pinToNet.get(`${src.id}.positive`)!;
    const nNeg = pinToNet.get(`${src.id}.negative`)!;
    if (zeroZ.find(nPos) === zeroZ.find(nNeg)) {
      errors.push({
        code: 'SHORTED_SOURCE',
        componentId: src.id,
        message: `Voltage source "${src.id}" is shorted: positive ("${nPos}") and negative ("${nNeg}") are directly connected.`,
      });
    }
  }

  for (let i = 0; i < voltageSources.length; i++) {
    for (let j = i + 1; j < voltageSources.length; j++) {
      const a = voltageSources[i];
      const b = voltageSources[j];
      const aPos = zeroZ.find(pinToNet.get(`${a.id}.positive`)!);
      const aNeg = zeroZ.find(pinToNet.get(`${a.id}.negative`)!);
      const bPos = zeroZ.find(pinToNet.get(`${b.id}.positive`)!);
      const bNeg = zeroZ.find(pinToNet.get(`${b.id}.negative`)!);

      const sameDir = aPos === bPos && aNeg === bNeg;
      const oppDir = aPos === bNeg && aNeg === bPos;
      if (sameDir || oppDir) {
        const va = getSourceVoltage(a);
        const vb = oppDir ? -getSourceVoltage(b) : getSourceVoltage(b);
        if (Math.abs(va - vb) > 1e-6 || a.type !== b.type) {
          errors.push({
            code: 'CONFLICTING_PARALLEL_SOURCES',
            componentId: b.id,
            message: `Voltage sources "${a.id}" (${a.value}${a.unit}) and "${b.id}" (${b.value}${b.unit}) are wired in parallel with conflicting potentials.`,
          });
        }
      }
    }
  }

  // 6. LED / diode current-limiting check:
  // Follow directed forward conduction (anode -> cathode) plus closed switches (zeroZ);
  // no diode/LED may lie on a resistor-less forward loop across a voltage source.
  const ledsAndDiodes = netlist.components.filter((c) => c.type === 'led' || c.type === 'diode');
  if (ledsAndDiodes.length > 0 && voltageSources.length > 0) {
    const fwdAdj = new Map<string, Set<string>>();
    for (const otherD of ledsAndDiodes) {
      const na = zeroZ.find(pinToNet.get(`${otherD.id}.anode`)!);
      const nk = zeroZ.find(pinToNet.get(`${otherD.id}.cathode`)!);
      if (!fwdAdj.has(na)) fwdAdj.set(na, new Set());
      fwdAdj.get(na)!.add(nk);
    }

    const canReachFwd = (startNet: string, targetNet: string): boolean => {
      const start = zeroZ.find(startNet);
      const target = zeroZ.find(targetNet);
      if (start === target) return true;
      const seen = new Set<string>([start]);
      const q = [start];
      while (q.length > 0) {
        const curr = q.shift()!;
        for (const nxt of fwdAdj.get(curr) ?? []) {
          if (nxt === target) return true;
          if (!seen.has(nxt)) {
            seen.add(nxt);
            q.push(nxt);
          }
        }
      }
      return false;
    };

    for (const d of ledsAndDiodes) {
      const dAnode = zeroZ.find(pinToNet.get(`${d.id}.anode`)!);
      const dCathode = zeroZ.find(pinToNet.get(`${d.id}.cathode`)!);
      for (const src of voltageSources) {
        const sPos = zeroZ.find(pinToNet.get(`${src.id}.positive`)!);
        const sNeg = zeroZ.find(pinToNet.get(`${src.id}.negative`)!);
        const posHalfShort = canReachFwd(sPos, dAnode) && canReachFwd(dCathode, sNeg);
        const negHalfShort = src.type === 'ac_source' && canReachFwd(sNeg, dAnode) && canReachFwd(dCathode, sPos);
        const directAcrossSource =
          (dAnode === sPos && dCathode === sNeg) || (dAnode === sNeg && dCathode === sPos);

        if (posHalfShort || negHalfShort || directAcrossSource) {
          errors.push({
            code: 'MISSING_CURRENT_LIMITING_RESISTOR',
            componentId: d.id,
            message: `${d.type.toUpperCase()} "${d.id}" has no series current-limiting resistor against voltage source "${src.id}". Add a series resistor (e.g. R = (Vs - Vf) / I).`,
          });
          break;
        }
      }
    }
  }

  // 7. Polarity checks for DC circuits (LEDs, electrolytic caps, and non-flyback DC diodes)
  const hasAcSource = netlist.components.some((c) => c.type === 'ac_source');
  const dcSources = netlist.components.filter((c) => c.type === 'battery' || c.type === 'dc_source');

  if (!hasAcSource && dcSources.length > 0) {
    // Estimate DC node potential by solving a linear resistive proxy (resistors + sources, LEDs/diodes/caps as 10k probes)
    const netNamesList = netlist.nets.map((n) => n.name);
    const groundIdx = netNamesList.indexOf(netlist.ground);
    const unknownNets = netNamesList.filter((n) => n !== netlist.ground);
    const idxMap = new Map<string, number>();
    unknownNets.forEach((n, i) => idxMap.set(n, i));

    const nNodes = unknownNets.length;
    const mSources = dcSources.length;
    const size = nNodes + mSources;

    if (size > 0 && groundIdx >= 0) {
      const A: number[][] = Array.from({ length: size }, () => Array(size).fill(0));
      const Z: number[] = Array(size).fill(0);
      for (let i = 0; i < nNodes; i++) A[i][i] += 1e-6;

      const stampG = (n1Name: string, n2Name: string, g: number) => {
        const i1 = idxMap.get(n1Name);
        const i2 = idxMap.get(n2Name);
        if (i1 !== undefined) A[i1][i1] += g;
        if (i2 !== undefined) A[i2][i2] += g;
        if (i1 !== undefined && i2 !== undefined) {
          A[i1][i2] -= g;
          A[i2][i1] -= g;
        }
      };

      for (const comp of netlist.components) {
        if (comp.type === 'resistor') {
          const r = Math.max(0.01, parseValueToSI(comp.value, comp.unit) ?? 1000);
          stampG(pinToNet.get(`${comp.id}.pin1`)!, pinToNet.get(`${comp.id}.pin2`)!, 1 / r);
        } else if (comp.type === 'switch' && isSwitchClosed(comp)) {
          stampG(pinToNet.get(`${comp.id}.pin1`)!, pinToNet.get(`${comp.id}.pin2`)!, 1 / 0.05);
        } else if (comp.type === 'inductor') {
          stampG(pinToNet.get(`${comp.id}.pin1`)!, pinToNet.get(`${comp.id}.pin2`)!, 1 / 0.5);
        } else if (comp.type === 'led' || comp.type === 'diode') {
          stampG(pinToNet.get(`${comp.id}.anode`)!, pinToNet.get(`${comp.id}.cathode`)!, 1 / 2000);
        } else if (comp.type === 'electrolytic_capacitor') {
          stampG(pinToNet.get(`${comp.id}.positive`)!, pinToNet.get(`${comp.id}.negative`)!, 1 / 100000);
        } else if (comp.type === 'capacitor') {
          stampG(pinToNet.get(`${comp.id}.pin1`)!, pinToNet.get(`${comp.id}.pin2`)!, 1 / 100000);
        } else if (comp.type === 'npn' || comp.type === 'pnp') {
          stampG(pinToNet.get(`${comp.id}.collector`)!, pinToNet.get(`${comp.id}.emitter`)!, 1 / 1000);
          stampG(pinToNet.get(`${comp.id}.base`)!, pinToNet.get(`${comp.id}.emitter`)!, 1 / 2000);
        } else if (comp.type === 'nmos' || comp.type === 'pmos') {
          stampG(pinToNet.get(`${comp.id}.drain`)!, pinToNet.get(`${comp.id}.source`)!, 1 / 1000);
        }
      }

      dcSources.forEach((src, sIdx) => {
        const row = nNodes + sIdx;
        const pIdx = idxMap.get(pinToNet.get(`${src.id}.positive`)!);
        const nIdx = idxMap.get(pinToNet.get(`${src.id}.negative`)!);
        if (pIdx !== undefined) {
          A[pIdx][row] += 1;
          A[row][pIdx] += 1;
        }
        if (nIdx !== undefined) {
          A[nIdx][row] -= 1;
          A[row][nIdx] -= 1;
        }
        Z[row] = getSourceVoltage(src);
      });

      const nodePotentials = solveSmallLinearSystem(A, Z);
      if (nodePotentials) {
        const vOf = (netName: string) => {
          const idx = idxMap.get(netName);
          return idx === undefined ? 0 : nodePotentials[idx];
        };

        const hasInductor = netlist.components.some((c) => c.type === 'inductor');

        for (const comp of netlist.components) {
          if (comp.type === 'electrolytic_capacitor') {
            const vPos = vOf(pinToNet.get(`${comp.id}.positive`)!);
            const vNeg = vOf(pinToNet.get(`${comp.id}.negative`)!);
            if (vPos < vNeg - 0.05) {
              errors.push({
                code: 'POLARITY_REVERSED',
                componentId: comp.id,
                message: `Electrolytic capacitor "${comp.id}" is reverse-polarized (positive at ${vPos.toFixed(2)}V < negative at ${vNeg.toFixed(2)}V).`,
              });
            }
          } else if (comp.type === 'led') {
            const vA = vOf(pinToNet.get(`${comp.id}.anode`)!);
            const vK = vOf(pinToNet.get(`${comp.id}.cathode`)!);
            if (vA < vK - 0.05) {
              errors.push({
                code: 'POLARITY_REVERSED',
                componentId: comp.id,
                message: `LED "${comp.id}" is reverse-biased (anode at ${vA.toFixed(2)}V < cathode at ${vK.toFixed(2)}V). Connect anode toward higher potential and cathode toward ground.`,
              });
            }
          } else if (comp.type === 'diode' && !hasInductor) {
            const nA = pinToNet.get(`${comp.id}.anode`)!;
            const nK = pinToNet.get(`${comp.id}.cathode`)!;
            const vA = vOf(nA);
            const vK = vOf(nK);
            if (nA === netlist.ground && vK > 0.05) {
              errors.push({
                code: 'POLARITY_REVERSED',
                componentId: comp.id,
                message: `Diode "${comp.id}" appears reverse-biased to ground (anode on "${nA}", cathode at ${vK.toFixed(2)}V).`,
              });
            } else if (vA < vK - 0.05) {
              errors.push({
                code: 'POLARITY_REVERSED',
                componentId: comp.id,
                message: `Diode "${comp.id}" is reverse-biased in DC path (anode at ${vA.toFixed(2)}V < cathode at ${vK.toFixed(2)}V).`,
              });
            }
          }
        }
      }
    }
  }

  // 8. Topology rules per circuit family & maxRatings / decoupling checks
  const netMembers = new Map<string, string[]>();
  for (const net of netlist.nets) {
    netMembers.set(net.name, net.connections);
  }

  const getNet = (compId: string, pin: string) => pinToNet.get(`${compId}.${pin}`);
  const resistorsOnNet = (netName?: string) => {
    if (!netName) return [];
    return netlist.components.filter(
      (c) => c.type === 'resistor' && (getNet(c.id, 'pin1') === netName || getNet(c.id, 'pin2') === netName)
    );
  };
  const capsOnNet = (netName?: string) => {
    if (!netName) return [];
    return netlist.components.filter((c) => {
      if (c.type === 'capacitor') {
        return getNet(c.id, 'pin1') === netName || getNet(c.id, 'pin2') === netName;
      }
      if (c.type === 'electrolytic_capacitor') {
        return getNet(c.id, 'positive') === netName || getNet(c.id, 'negative') === netName;
      }
      return false;
    });
  };
  const otherPinNet = (c: NetlistComponent, knownNet: string): string | undefined => {
    if (c.type === 'resistor') {
      const n1 = getNet(c.id, 'pin1');
      const n2 = getNet(c.id, 'pin2');
      return n1 === knownNet ? n2 : n1;
    }
    if (c.type === 'capacitor') {
      const n1 = getNet(c.id, 'pin1');
      const n2 = getNet(c.id, 'pin2');
      return n1 === knownNet ? n2 : n1;
    }
    if (c.type === 'electrolytic_capacitor') {
      const n1 = getNet(c.id, 'positive');
      const n2 = getNet(c.id, 'negative');
      return n1 === knownNet ? n2 : n1;
    }
    return undefined;
  };

  // Supply voltage rating checks
  const maxSupplyV = netlist.components
    .filter((c) => c.type === 'dc_source' || c.type === 'battery')
    .reduce((mx, s) => Math.max(mx, getSourceVoltage(s)), 0);

  for (const comp of netlist.components) {
    const spec = COMPONENT_LIBRARY[comp.type];
    if (spec.maxRatings && spec.category !== 'source' && maxSupplyV > 0) {
      if (
        (comp.type === 'timer555' ||
          comp.type === 'and_gate' ||
          comp.type === 'or_gate' ||
          comp.type === 'not_gate' ||
          comp.type === 'nand_gate' ||
          comp.type === 'nor_gate' ||
          comp.type === 'xor_gate') &&
        maxSupplyV > spec.maxRatings.maxVoltageV
      ) {
        errors.push({
          code: 'RATING_EXCEEDED',
          componentId: comp.id,
          message: `Supply ${maxSupplyV}V exceeds max voltage rating (${spec.maxRatings.maxVoltageV}V) for ${comp.type} "${comp.id}".`,
        });
      }
    }

    if (comp.type === 'timer555') {
      const nVcc = getNet(comp.id, 'vcc');
      const nGnd = getNet(comp.id, 'gnd');
      const nReset = getNet(comp.id, 'reset');
      const nCtrl = getNet(comp.id, 'ctrl');
      const nTrig = getNet(comp.id, 'trig');
      const nThresh = getNet(comp.id, 'thresh');
      const nDisch = getNet(comp.id, 'disch');

      if (nGnd !== netlist.ground) {
        errors.push({
          code: 'TOPOLOGY_ERROR',
          componentId: comp.id,
          message: `555 timer "${comp.id}" pin 1 (gnd) must connect to ground net "${netlist.ground}".`,
        });
      }
      if (!nVcc || nVcc === netlist.ground) {
        errors.push({
          code: 'TOPOLOGY_ERROR',
          componentId: comp.id,
          message: `555 timer "${comp.id}" pin 8 (vcc) must connect to positive supply.`,
        });
      }
      if (!nReset || nReset === netlist.ground) {
        errors.push({
          code: 'TOPOLOGY_ERROR',
          componentId: comp.id,
          message: `555 timer "${comp.id}" pin 4 (reset) must be tied high (VCC), not floating or grounded.`,
        });
      }
      // Pin 5 (ctrl) decoupling check
      const ctrlCaps = capsOnNet(nCtrl).filter((c) => otherPinNet(c, nCtrl!) === netlist.ground);
      if (!nCtrl || ctrlCaps.length === 0) {
        errors.push({
          code: 'TOPOLOGY_ERROR',
          componentId: comp.id,
          message: `555 timer "${comp.id}" pin 5 (ctrl) must connect to "${netlist.ground}" via a decoupling capacitor (e.g. 10nF).`,
        });
      }
      if (nDisch && (nDisch === nVcc || nDisch === netlist.ground)) {
        errors.push({
          code: 'TOPOLOGY_ERROR',
          componentId: comp.id,
          message: `555 timer "${comp.id}" pin 7 (disch) must not be shorted directly to VCC or GND; connect it to the R1-R2 timing junction.`,
        });
      }
      // Astable check: trig and thresh tied together -> must have timing cap to GND & R2 to disch
      if (nTrig && nThresh && nTrig === nThresh) {
        const timingCaps = capsOnNet(nTrig).filter((c) => otherPinNet(c, nTrig) === netlist.ground);
        if (timingCaps.length === 0) {
          errors.push({
            code: 'TOPOLOGY_ERROR',
            componentId: comp.id,
            message: `555 astable "${comp.id}": pins 2 (trig) and 6 (thresh) on net "${nTrig}" require a timing capacitor to "${netlist.ground}".`,
          });
        }
        const r2BetweenTimingAndDisch = resistorsOnNet(nTrig).filter((r) => otherPinNet(r, nTrig) === nDisch);
        const r1BetweenDischAndVcc = resistorsOnNet(nDisch).filter((r) => otherPinNet(r, nDisch!) === nVcc);
        if (r2BetweenTimingAndDisch.length === 0 || r1BetweenDischAndVcc.length === 0) {
          errors.push({
            code: 'TOPOLOGY_ERROR',
            componentId: comp.id,
            message: `555 astable "${comp.id}": connect R1 between VCC and disch (pin 7), and R2 between disch (pin 7) and trig/thresh (pins 2 & 6).`,
          });
        }
      }
    }

    if (comp.type === 'opamp') {
      const nOut = getNet(comp.id, 'output');
      const nInv = getNet(comp.id, 'inverting');
      const nNonInv = getNet(comp.id, 'non_inverting');
      if (nInv && nNonInv && nInv === nNonInv) {
        errors.push({
          code: 'TOPOLOGY_ERROR',
          componentId: comp.id,
          message: `Op-amp "${comp.id}" inputs (inverting and non_inverting) are shorted together.`,
        });
      }
      const hasNegFeedback =
        (nOut && nInv && nOut === nInv) ||
        (nInv !== netlist.ground &&
          (resistorsOnNet(nOut).some((r) => otherPinNet(r, nOut!) === nInv) ||
            capsOnNet(nOut).some((c) => otherPinNet(c, nOut!) === nInv)));
      if (!hasNegFeedback) {
        errors.push({
          code: 'TOPOLOGY_ERROR',
          componentId: comp.id,
          message: `Op-amp "${comp.id}" requires negative feedback from output to inverting input.`,
        });
      }
    }

    if (comp.type === 'regulator7805') {
      const nIn = getNet(comp.id, 'in');
      const nOut = getNet(comp.id, 'out');
      const nGnd = getNet(comp.id, 'gnd');
      if (nGnd !== netlist.ground) {
        errors.push({
          code: 'TOPOLOGY_ERROR',
          componentId: comp.id,
          message: `7805 regulator "${comp.id}" pin 2 (gnd) must connect to "${netlist.ground}".`,
        });
      }
      if (maxSupplyV > 0 && maxSupplyV < 7) {
        errors.push({
          code: 'RATING_EXCEEDED',
          componentId: comp.id,
          message: `7805 regulator "${comp.id}" requires input >= 7V for 5V regulation (found ${maxSupplyV}V).`,
        });
      }
      const hasDecoupling =
        capsOnNet(nIn).some((c) => otherPinNet(c, nIn!) === netlist.ground) ||
        capsOnNet(nOut).some((c) => otherPinNet(c, nOut!) === netlist.ground);
      if (!hasDecoupling) {
        errors.push({
          code: 'TOPOLOGY_ERROR',
          componentId: comp.id,
          message: `7805 regulator "${comp.id}" requires at least one decoupling capacitor to "${netlist.ground}".`,
        });
      }
    }

    if (comp.type === 'npn' || comp.type === 'pnp') {
      const nB = getNet(comp.id, 'base');
      const nC = getNet(comp.id, 'collector');
      const nE = getNet(comp.id, 'emitter');
      if (nC && nE && nC === nE) {
        errors.push({
          code: 'TOPOLOGY_ERROR',
          componentId: comp.id,
          message: `Transistor "${comp.id}" collector and emitter are shorted on "${nC}".`,
        });
      }
      // Base should not be directly shorted to a >1V voltage source without resistor
      const directSrcAtBase = netlist.components.some(
        (s) =>
          (s.type === 'dc_source' || s.type === 'battery') &&
          getSourceVoltage(s) > 1.0 &&
          getNet(s.id, 'positive') === nB &&
          getNet(s.id, 'negative') === nE
      );
      if (directSrcAtBase) {
        errors.push({
          code: 'TOPOLOGY_ERROR',
          componentId: comp.id,
          message: `Transistor "${comp.id}" base-emitter junction is driven directly by a voltage source without a base current-limiting resistor.`,
        });
      }
    }
  }

  // 9. Prompt-to-circuit verification (when prompt is provided)
  if (options.prompt && options.prompt.trim().length > 0) {
    const lowerP = options.prompt.toLowerCase();
    if (/\b555\b|astable/.test(lowerP) && !netlist.components.some((c) => c.type === 'timer555')) {
      errors.push({
        code: 'PROMPT_MISMATCH',
        message: 'Prompt requested a 555 timer circuit, but no timer555 component is present.',
      });
    }
    if (/op[-\s]?amp/.test(lowerP) && !netlist.components.some((c) => c.type === 'opamp')) {
      errors.push({
        code: 'PROMPT_MISMATCH',
        message: 'Prompt requested an op-amp circuit, but no opamp component is present.',
      });
    }
    if (/\b7805\b/.test(lowerP) && !netlist.components.some((c) => c.type === 'regulator7805')) {
      errors.push({
        code: 'PROMPT_MISMATCH',
        message: 'Prompt requested a 7805 regulator, but no regulator7805 component is present.',
      });
    }
    if (/\bled\b/.test(lowerP) && !netlist.components.some((c) => c.type === 'led')) {
      errors.push({
        code: 'PROMPT_MISMATCH',
        message: 'Prompt requested an LED circuit, but no led component is present.',
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    netlist: errors.length === 0 ? netlist : undefined,
  };
}

function solveSmallLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(A[k][i]) > Math.abs(A[maxRow][i])) maxRow = k;
    }
    [A[i], A[maxRow]] = [A[maxRow], A[i]];
    [b[i], b[maxRow]] = [b[maxRow], b[i]];
    if (Math.abs(A[i][i]) < 1e-12) return null;

    for (let k = i + 1; k < n; k++) {
      const factor = A[k][i] / A[i][i];
      for (let j = i; j < n; j++) A[k][j] -= factor * A[i][j];
      b[k] -= factor * b[i];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = b[i];
    for (let j = i + 1; j < n; j++) sum -= A[i][j] * x[j];
    x[i] = sum / A[i][i];
  }
  return x;
}
