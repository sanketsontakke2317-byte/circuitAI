import type { CircuitComponent, CircuitModel } from '../../circuit/model/CircuitModel';
import { getComponentDefinition } from '../../database/componentsDb';

class UnionFind {
  parent: Record<string, string> = {};

  find(i: string): string {
    if (!this.parent[i]) this.parent[i] = i;
    if (this.parent[i] === i) return i;
    return (this.parent[i] = this.find(this.parent[i]));
  }

  union(i: string, j: string) {
    const rootI = this.find(i);
    const rootJ = this.find(j);
    if (rootI !== rootJ) {
      this.parent[rootI] = rootJ;
    }
  }
}

function gaussianElimination(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let maxEl = Math.abs(A[i][i]);
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(A[k][i]) > maxEl) {
        maxEl = Math.abs(A[k][i]);
        maxRow = k;
      }
    }

    const tmpA = A[maxRow];
    A[maxRow] = A[i];
    A[i] = tmpA;
    const tmpB = b[maxRow];
    b[maxRow] = b[i];
    b[i] = tmpB;

    if (Math.abs(A[i][i]) < 1e-12) {
      return null;
    }

    for (let k = i + 1; k < n; k++) {
      const c = -A[k][i] / A[i][i];
      for (let j = i; j < n; j++) {
        if (i === j) {
          A[k][j] = 0;
        } else {
          A[k][j] += c * A[i][j];
        }
      }
      b[k] += c * b[i];
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    x[i] = b[i] / A[i][i];
    for (let k = i - 1; k >= 0; k--) {
      b[k] -= A[k][i] * x[i];
    }
  }
  return x;
}

function stampConductance(A: number[][], n1: number, n2: number, g: number) {
  if (n1 !== 0) A[n1 - 1][n1 - 1] += g;
  if (n2 !== 0) A[n2 - 1][n2 - 1] += g;
  if (n1 !== 0 && n2 !== 0) {
    A[n1 - 1][n2 - 1] -= g;
    A[n2 - 1][n1 - 1] -= g;
  }
}

function stampCurrent(Z: number[], nFrom: number, nTo: number, current: number) {
  if (nFrom !== 0) Z[nFrom - 1] -= current;
  if (nTo !== 0) Z[nTo - 1] += current;
}

function stampPiecewiseDiode(
  A: number[][],
  Z: number[],
  nAnode: number,
  nCathode: number,
  vAnodePrev: number,
  vCathodePrev: number,
  vf: number,
  ron: number,
  vz?: number
) {
  const vak = vAnodePrev - vCathodePrev;
  const gOff = 1e-8;
  const gOn = 1 / Math.max(1, ron);

  if (vak >= vf * 0.85) {
    // Forward conducting: I = gOn * (V_a - V_k - Vf) => Norton current = gOn * Vf from cathode to anode
    stampConductance(A, nAnode, nCathode, gOn);
    stampCurrent(Z, nAnode, nCathode, gOn * vf);
  } else if (vz !== undefined && -vak >= vz * 0.9) {
    // Zener reverse breakdown: V_k - V_a ≈ Vz
    stampConductance(A, nAnode, nCathode, gOn);
    stampCurrent(Z, nCathode, nAnode, gOn * vz);
  } else {
    stampConductance(A, nAnode, nCathode, gOff);
  }
}

function getComponentPins(comp: CircuitComponent): string[] {
  const def = getComponentDefinition(comp.type);
  if (def && def.pins.length > 0) {
    return def.pins.map((p) => p.id);
  }
  const verticalTypes = [
    'resistorVertical',
    'dcSource',
    'acSource',
    'battery',
    'capacitor',
    'electrolyticCapacitor',
    'voltmeter',
    'ammeter',
    'currentSource',
    'oscilloscope',
    'pulseSource',
  ];
  return verticalTypes.includes(comp.type) ? ['top', 'bottom'] : ['left', 'right'];
}

export const simulateCircuitMNA = (circuit: CircuitModel) => {
  try {
    const uf = new UnionFind();

    // Connect terminals via wires
    circuit.connections.forEach((conn) => {
      const srcHandle = conn.sourcePin?.replace('-t', '') || 'right';
      const tgtHandle = conn.targetPin?.replace('-t', '') || 'left';
      uf.union(`${conn.source}_${srcHandle}`, `${conn.target}_${tgtHandle}`);
    });

    // Unify all ground components to global node 0
    const groundComps = circuit.components.filter((c) => c.type === 'ground');
    let groundNodeId: string | null = null;
    if (groundComps.length > 0) {
      groundNodeId = `${groundComps[0].id}_top`;
      for (const gComp of groundComps) {
        uf.union(groundNodeId, `${gComp.id}_top`);
      }
      groundNodeId = uf.find(groundNodeId);
    }

    const nodeMap: Record<string, number> = {};
    let nodeCount = 0;

    const getTerminalNode = (compId: string, pin: string): number => {
      const root = uf.find(`${compId}_${pin}`);
      if (groundNodeId && root === groundNodeId) return 0;
      if (nodeMap[root] === undefined) {
        nodeCount++;
        nodeMap[root] = nodeCount;
      }
      return nodeMap[root];
    };

    // Register all component pins in nodeMap
    for (const comp of circuit.components) {
      if (comp.type === 'ground') continue;
      for (const pin of getComponentPins(comp)) {
        getTerminalNode(comp.id, pin);
      }
    }

    // Check which components act as voltage-source rows in MNA
    const voltageSourceTypes = ['dcSource', 'battery', 'acSource', 'pulseSource'];
    const vSources = circuit.components.filter((c) => voltageSourceTypes.includes(c.type));
    const opamps = circuit.components.filter((c) => c.type === 'opamp' || c.type === 'comparator');
    const regulators = circuit.components.filter((c) =>
      ['regulator7805', 'regulator7812', 'lm317'].includes(c.type)
    );
    const transformers = circuit.components.filter((c) => c.type === 'transformer');
    const timers = circuit.components.filter((c) => c.type === 'timer555');
    const digitalGates = circuit.components.filter((c) =>
      ['andGate', 'orGate', 'notGate', 'nandGate', 'norGate', 'xorGate'].includes(c.type)
    );

    const n = nodeCount;
    const m =
      vSources.length +
      opamps.length +
      regulators.length +
      transformers.length * 2 +
      timers.length +
      digitalGates.length;

    const size = n + m;
    if (size === 0) return { error: 'Circuit is empty or has no nodes.' };

    // Iterative nonlinear MNA solver (up to 16 iterations for diodes, BJTs, MOSFETs, op-amp rail saturation)
    const MAX_ITERS = 16;
    let prevVoltages = new Array(n + 1).fill(0);
    let finalX: number[] | null = null;

    for (let iter = 0; iter < MAX_ITERS; iter++) {
      const A: number[][] = Array(size)
        .fill(0)
        .map(() => Array(size).fill(0));
      const Z: number[] = Array(size).fill(0);

      // Tiny gmin to ground on every node to prevent singular matrices on capacitive/open islands
      for (let nodeIdx = 1; nodeIdx <= n; nodeIdx++) {
        A[nodeIdx - 1][nodeIdx - 1] += 1e-9;
      }

      let auxIdx = n;
      const vOf = (nodeIdx: number) => (nodeIdx === 0 ? 0 : prevVoltages[nodeIdx] || 0);

      for (const comp of circuit.components) {
        if (comp.type === 'ground') continue;

        if (comp.type.includes('resistor') || comp.type === 'ldr' || comp.type === 'thermistor') {
          const pins = getComponentPins(comp);
          const n1 = getTerminalNode(comp.id, pins[0]);
          const n2 = getTerminalNode(comp.id, pins[1]);
          const R = Math.max(0.01, Number(comp.properties.resistance) || 1000);
          stampConductance(A, n1, n2, 1 / R);
        } else if (comp.type === 'potentiometer') {
          const nLeft = getTerminalNode(comp.id, 'left');
          const nRight = getTerminalNode(comp.id, 'right');
          const nWiper = getTerminalNode(comp.id, 'top');
          const totalR = Math.max(1, Number(comp.properties.resistance) || 10000);
          const wiper = Math.min(0.98, Math.max(0.02, Number(comp.properties.wiperPosition ?? 0.5)));
          stampConductance(A, nLeft, nWiper, 1 / (totalR * wiper));
          stampConductance(A, nWiper, nRight, 1 / (totalR * (1 - wiper)));
        } else if (comp.type === 'lamp' || comp.type === 'buzzer' || comp.type === 'motor') {
          const n1 = getTerminalNode(comp.id, 'left');
          const n2 = getTerminalNode(comp.id, 'right');
          const R = Math.max(0.5, Number(comp.properties.resistance) || 50);
          stampConductance(A, n1, n2, 1 / R);
        } else if (comp.type === 'fuse') {
          const n1 = getTerminalNode(comp.id, 'left');
          const n2 = getTerminalNode(comp.id, 'right');
          const R = Math.max(0.01, Number(comp.properties.resistance) || 0.05);
          stampConductance(A, n1, n2, 1 / R);
        } else if (comp.type === 'switchSpst' || comp.type === 'pushButton') {
          const n1 = getTerminalNode(comp.id, 'left');
          const n2 = getTerminalNode(comp.id, 'right');
          const closed = comp.properties.closed !== false;
          stampConductance(A, n1, n2, closed ? 1 / 0.05 : 1e-8);
        } else if (comp.type === 'switchSpdt') {
          const nCom = getTerminalNode(comp.id, 'left');
          const nTop = getTerminalNode(comp.id, 'rightTop');
          const nBot = getTerminalNode(comp.id, 'rightBot');
          const pos = comp.properties.position || 'top';
          stampConductance(A, nCom, nTop, pos === 'top' ? 1 / 0.05 : 1e-8);
          stampConductance(A, nCom, nBot, pos === 'bottom' ? 1 / 0.05 : 1e-8);
        } else if (comp.type === 'relay') {
          const cTop = getTerminalNode(comp.id, 'coilTop');
          const cBot = getTerminalNode(comp.id, 'coilBot');
          const com = getTerminalNode(comp.id, 'com');
          const no = getTerminalNode(comp.id, 'no');
          const rCoil = Math.max(10, Number(comp.properties.coilResistance) || 100);
          stampConductance(A, cTop, cBot, 1 / rCoil);
          const vCoil = Math.abs(vOf(cTop) - vOf(cBot));
          const vTrig = Number(comp.properties.triggerVoltage) || 3.5;
          stampConductance(A, com, no, vCoil >= vTrig ? 1 / 0.05 : 1e-8);
        } else if (comp.type === 'voltmeter' || comp.type === 'oscilloscope') {
          const n1 = getTerminalNode(comp.id, 'top');
          const n2 = getTerminalNode(comp.id, 'bottom');
          stampConductance(A, n1, n2, 1e-7);
        } else if (comp.type === 'ammeter') {
          const n1 = getTerminalNode(comp.id, 'top');
          const n2 = getTerminalNode(comp.id, 'bottom');
          stampConductance(A, n1, n2, 1 / 0.01);
        } else if (comp.type.includes('capacitor') || comp.type === 'crystal') {
          const pins = getComponentPins(comp);
          const n1 = getTerminalNode(comp.id, pins[0]);
          const n2 = getTerminalNode(comp.id, pins[1]);
          stampConductance(A, n1, n2, 1e-8);
        } else if (comp.type.includes('inductor')) {
          const n1 = getTerminalNode(comp.id, 'left');
          const n2 = getTerminalNode(comp.id, 'right');
          const dcr = Math.max(0.05, Number(comp.properties.dcr) || 0.2);
          stampConductance(A, n1, n2, 1 / dcr);
        } else if (comp.type === 'currentSource') {
          const nTop = getTerminalNode(comp.id, 'top');
          const nBot = getTerminalNode(comp.id, 'bottom');
          const I = Number(comp.properties.current) || 0.01;
          stampCurrent(Z, nBot, nTop, I);
        } else if (voltageSourceTypes.includes(comp.type)) {
          const n1 = getTerminalNode(comp.id, 'top');
          const n2 = getTerminalNode(comp.id, 'bottom');
          let V = Number(comp.properties.voltage ?? 5);
          if (comp.type === 'acSource' && Number(comp.properties.phase) === 180) {
            V = -V;
          }
          const idx = auxIdx++;
          if (n1 !== 0) {
            A[n1 - 1][idx] += 1;
            A[idx][n1 - 1] += 1;
          }
          if (n2 !== 0) {
            A[n2 - 1][idx] -= 1;
            A[idx][n2 - 1] -= 1;
          }
          Z[idx] = V;
        } else if (
          comp.type === 'diode' ||
          comp.type === 'rectifierDiode' ||
          comp.type === 'led' ||
          comp.type === 'schottky' ||
          comp.type === 'photodiode' ||
          comp.type === 'varactor'
        ) {
          const nA = getTerminalNode(comp.id, 'left');
          const nK = getTerminalNode(comp.id, 'right');
          const vf =
            Number(comp.properties.forwardVoltage) ||
            (comp.type === 'led' ? 2.0 : comp.type === 'schottky' ? 0.32 : 0.7);
          const ron = comp.type === 'led' ? 15 : comp.type === 'schottky' ? 3 : 8;
          stampPiecewiseDiode(A, Z, nA, nK, vOf(nA), vOf(nK), vf, ron);
        } else if (comp.type === 'zener') {
          const nA = getTerminalNode(comp.id, 'left');
          const nK = getTerminalNode(comp.id, 'right');
          const vf = Number(comp.properties.forwardVoltage) || 0.7;
          const vz = Number(comp.properties.zenerVoltage) || 5.1;
          stampPiecewiseDiode(A, Z, nA, nK, vOf(nA), vOf(nK), vf, 5, vz);
        } else if (comp.type === 'bridgeRectifier') {
          const ac1 = getTerminalNode(comp.id, 'ac1');
          const ac2 = getTerminalNode(comp.id, 'ac2');
          const pos = getTerminalNode(comp.id, 'pos');
          const neg = getTerminalNode(comp.id, 'neg');
          const vf = 0.7;
          stampPiecewiseDiode(A, Z, ac1, pos, vOf(ac1), vOf(pos), vf, 4);
          stampPiecewiseDiode(A, Z, ac2, pos, vOf(ac2), vOf(pos), vf, 4);
          stampPiecewiseDiode(A, Z, neg, ac1, vOf(neg), vOf(ac1), vf, 4);
          stampPiecewiseDiode(A, Z, neg, ac2, vOf(neg), vOf(ac2), vf, 4);
        } else if (comp.type === 'npn') {
          const nb = getTerminalNode(comp.id, 'base');
          const nc = getTerminalNode(comp.id, 'collector');
          const ne = getTerminalNode(comp.id, 'emitter');
          const vbeOn = Number(comp.properties.vbe) || 0.7;
          const beta = Number(comp.properties.beta) || 150;
          const vbe = vOf(nb) - vOf(ne);
          const vce = vOf(nc) - vOf(ne);
          // Base-emitter diode
          stampPiecewiseDiode(A, Z, nb, ne, vOf(nb), vOf(ne), vbeOn, 50);
          if (vbe >= vbeOn * 0.85) {
            const ib = Math.max(0, (vbe - vbeOn) / 50);
            if (vce <= 0.25) {
              // Saturated CE switch
              stampConductance(A, nc, ne, 1 / 5);
            } else {
              // Active region collector current Ic = beta * Ib
              const ic = Math.min(0.5, beta * ib);
              stampConductance(A, nc, ne, 1 / 2000);
              stampCurrent(Z, nc, ne, ic);
            }
          } else {
            stampConductance(A, nc, ne, 1e-7);
          }
        } else if (comp.type === 'pnp') {
          const nb = getTerminalNode(comp.id, 'base');
          const ne = getTerminalNode(comp.id, 'emitter');
          const nc = getTerminalNode(comp.id, 'collector');
          const vebOn = Number(comp.properties.vbe) || 0.7;
          const beta = Number(comp.properties.beta) || 150;
          const veb = vOf(ne) - vOf(nb);
          const vec = vOf(ne) - vOf(nc);
          stampPiecewiseDiode(A, Z, ne, nb, vOf(ne), vOf(nb), vebOn, 50);
          if (veb >= vebOn * 0.85) {
            const ib = Math.max(0, (veb - vebOn) / 50);
            if (vec <= 0.25) {
              stampConductance(A, ne, nc, 1 / 5);
            } else {
              const ic = Math.min(0.5, beta * ib);
              stampConductance(A, ne, nc, 1 / 2000);
              stampCurrent(Z, ne, nc, ic);
            }
          } else {
            stampConductance(A, ne, nc, 1e-7);
          }
        } else if (comp.type === 'nmos' || comp.type === 'jfet') {
          const ng = getTerminalNode(comp.id, 'gate');
          const nd = getTerminalNode(comp.id, 'drain');
          const ns = getTerminalNode(comp.id, 'source');
          stampConductance(A, ng, ns, 1e-8);
          const vgs = vOf(ng) - vOf(ns);
          const isJfet = comp.type === 'jfet';
          const vth = isJfet ? Number(comp.properties.vgsOff ?? -1.5) : Number(comp.properties.vth ?? 2.0);
          const isOn = isJfet ? vgs > vth : vgs >= vth;
          const rOn = isJfet ? 150 : Math.max(0.05, Number(comp.properties.rdsOn) || 0.2);
          stampConductance(A, nd, ns, isOn ? 1 / rOn : 1e-7);
        } else if (comp.type === 'pmos') {
          const ng = getTerminalNode(comp.id, 'gate');
          const ns = getTerminalNode(comp.id, 'source');
          const nd = getTerminalNode(comp.id, 'drain');
          stampConductance(A, ng, ns, 1e-8);
          const vgs = vOf(ng) - vOf(ns);
          const vth = Number(comp.properties.vth ?? -2.0);
          const isOn = vgs <= vth;
          const rOn = Math.max(0.05, Number(comp.properties.rdsOn) || 0.2);
          stampConductance(A, ns, nd, isOn ? 1 / rOn : 1e-7);
        } else if (comp.type === 'opamp' || comp.type === 'comparator') {
          const nPlus = getTerminalNode(comp.id, 'nonInv');
          const nMinus = getTerminalNode(comp.id, 'inv');
          const nOut = getTerminalNode(comp.id, 'out');
          const gain = Math.min(10000, Number(comp.properties.openLoopGain) || 10000);
          const rHigh = Number(comp.properties.railHigh ?? 15);
          const rLow = Number(comp.properties.railLow ?? -15);

          stampConductance(A, nPlus, 0, 1e-7);
          stampConductance(A, nMinus, 0, 1e-7);

          const vDiff = vOf(nPlus) - vOf(nMinus);
          const vIdeal = gain * vDiff;
          const idx = auxIdx++;

          if (iter > 0 && vIdeal > rHigh) {
            if (nOut !== 0) {
              A[nOut - 1][idx] += 1;
              A[idx][nOut - 1] += 1;
            }
            Z[idx] = rHigh;
          } else if (iter > 0 && vIdeal < rLow) {
            if (nOut !== 0) {
              A[nOut - 1][idx] += 1;
              A[idx][nOut - 1] += 1;
            }
            Z[idx] = rLow;
          } else {
            // VCVS: V(out) - gain*(V+ - V-) = 0
            if (nOut !== 0) {
              A[nOut - 1][idx] += 1;
              A[idx][nOut - 1] += 1;
            }
            if (nPlus !== 0) A[idx][nPlus - 1] -= gain;
            if (nMinus !== 0) A[idx][nMinus - 1] += gain;
            Z[idx] = 0;
          }
        } else if (['regulator7805', 'regulator7812', 'lm317'].includes(comp.type)) {
          const nIn = getTerminalNode(comp.id, 'in');
          const nOut = getTerminalNode(comp.id, 'out');
          const nGnd = getTerminalNode(comp.id, 'gnd');
          const vIn = vOf(nIn);
          const dropout = Number(comp.properties.dropoutVoltage ?? 2);
          const vRef = Number(comp.properties.vref ?? 1.25);
          const targetV =
            comp.type === 'lm317'
              ? Math.min(Math.max(0, vIn - dropout), vOf(nGnd) + vRef)
              : Math.min(
                  Math.max(0, vIn - dropout),
                  Number(comp.properties.outputVoltage ?? (comp.type === 'regulator7812' ? 12 : 5))
                );

          stampConductance(A, nIn, nGnd, 1 / 500);
          const idx = auxIdx++;
          if (nOut !== 0) {
            A[nOut - 1][idx] += 1;
            A[idx][nOut - 1] += 1;
          }
          if (comp.type === 'lm317' && nGnd !== 0) {
            A[nGnd - 1][idx] -= 1;
            A[idx][nGnd - 1] -= 1;
            Z[idx] = Math.min(vRef, Math.max(0, vIn - dropout));
          } else {
            if (nGnd !== 0) {
              A[nGnd - 1][idx] -= 1;
              A[idx][nGnd - 1] -= 1;
            }
            Z[idx] = Math.max(0, targetV);
          }
        } else if (comp.type === 'transformer') {
          const p1 = getTerminalNode(comp.id, 'priTop');
          const p2 = getTerminalNode(comp.id, 'priBot');
          const s1 = getTerminalNode(comp.id, 'secTop');
          const sCt = getTerminalNode(comp.id, 'secCt');
          const s2 = getTerminalNode(comp.id, 'secBot');
          const ratio = Number(comp.properties.turnsRatio) || 0.1;
          stampConductance(A, p1, p2, 1 / 100);
          // Half-winding 1: V(s1) - V(sCt) = ratio * (V(p1) - V(p2))
          const idx1 = auxIdx++;
          if (s1 !== 0) {
            A[s1 - 1][idx1] += 1;
            A[idx1][s1 - 1] += 1;
          }
          if (sCt !== 0) {
            A[sCt - 1][idx1] -= 1;
            A[idx1][sCt - 1] -= 1;
          }
          if (p1 !== 0) A[idx1][p1 - 1] -= ratio;
          if (p2 !== 0) A[idx1][p2 - 1] += ratio;
          Z[idx1] = 0;

          // Half-winding 2: V(sCt) - V(s2) = ratio * (V(p1) - V(p2))
          const idx2 = auxIdx++;
          if (sCt !== 0) {
            A[sCt - 1][idx2] += 1;
            A[idx2][sCt - 1] += 1;
          }
          if (s2 !== 0) {
            A[s2 - 1][idx2] -= 1;
            A[idx2][s2 - 1] -= 1;
          }
          if (p1 !== 0) A[idx2][p1 - 1] -= ratio;
          if (p2 !== 0) A[idx2][p2 - 1] += ratio;
          Z[idx2] = 0;
        } else if (comp.type === 'timer555') {
          const nVcc = getTerminalNode(comp.id, 'vcc');
          const nGnd = getTerminalNode(comp.id, 'gnd');
          const nOut = getTerminalNode(comp.id, 'out');
          const vccVal = Math.max(0, vOf(nVcc) - vOf(nGnd)) || Number(comp.properties.vcc ?? 5);
          stampConductance(A, nVcc, nGnd, 1 / 1000);
          const outLevel = comp.properties.mode === 'bistable' ? vccVal : vccVal * 0.6;
          const idx = auxIdx++;
          if (nOut !== 0) {
            A[nOut - 1][idx] += 1;
            A[idx][nOut - 1] += 1;
          }
          if (nGnd !== 0) {
            A[nGnd - 1][idx] -= 1;
            A[idx][nGnd - 1] -= 1;
          }
          Z[idx] = outLevel;
        } else if (
          ['andGate', 'orGate', 'notGate', 'nandGate', 'norGate', 'xorGate'].includes(comp.type)
        ) {
          const nA = getTerminalNode(comp.id, 'a');
          const nY = getTerminalNode(comp.id, 'y');
          const vcc = Number(comp.properties.vcc ?? 5);
          const thresh = vcc * 0.5;
          const aHigh = vOf(nA) >= thresh;
          let bHigh = false;
          if (comp.type !== 'notGate') {
            const nB = getTerminalNode(comp.id, 'b');
            bHigh = vOf(nB) >= thresh;
          }

          let outHigh = false;
          if (comp.type === 'andGate') outHigh = aHigh && bHigh;
          else if (comp.type === 'orGate') outHigh = aHigh || bHigh;
          else if (comp.type === 'notGate') outHigh = !aHigh;
          else if (comp.type === 'nandGate') outHigh = !(aHigh && bHigh);
          else if (comp.type === 'norGate') outHigh = !(aHigh || bHigh);
          else if (comp.type === 'xorGate') outHigh = aHigh !== bHigh;

          const idx = auxIdx++;
          if (nY !== 0) {
            A[nY - 1][idx] += 1;
            A[idx][nY - 1] += 1;
          }
          Z[idx] = iter === 0 ? vcc * 0.5 : outHigh ? vcc : 0;
        }
      }

      const x = gaussianElimination(A, Z);
      if (!x) {
        return {
          error:
            'Simulation failed. Matrix is singular. Check for shorted voltage sources, missing ground, or floating nodes.',
        };
      }

      const nextVoltages = new Array(n + 1).fill(0);
      let maxDelta = 0;
      for (let i = 1; i <= n; i++) {
        nextVoltages[i] = x[i - 1];
        maxDelta = Math.max(maxDelta, Math.abs(nextVoltages[i] - prevVoltages[i]));
      }

      prevVoltages = nextVoltages;
      finalX = x;
      if (iter >= 2 && maxDelta < 1e-4) {
        break;
      }
    }

    if (!finalX) {
      return { error: 'Simulation did not converge.' };
    }

    const getNodeVoltage = (nodeIdx: number) => (nodeIdx === 0 ? 0 : prevVoltages[nodeIdx] || 0);

    const results: any = {
      nodes: {},
      components: {},
      error: null,
    };

    for (const [term, idx] of Object.entries(nodeMap)) {
      results.nodes[term] = getNodeVoltage(idx);
    }

    // Read auxiliary currents and component metrics
    let auxReadIdx = n;
    for (const comp of circuit.components) {
      if (comp.type === 'ground') continue;

      const pins = getComponentPins(comp);
      const n1 = getTerminalNode(comp.id, pins[0]);
      const n2 = getTerminalNode(comp.id, pins[1] || pins[0]);
      const v1 = getNodeVoltage(n1);
      const v2 = getNodeVoltage(n2);
      let vDrop = v1 - v2;
      let current = 0;

      if (comp.type.includes('resistor') || comp.type === 'ldr' || comp.type === 'thermistor') {
        const R = Math.max(0.01, Number(comp.properties.resistance) || 1000);
        current = vDrop / R;
      } else if (comp.type === 'potentiometer') {
        const R = Math.max(1, Number(comp.properties.resistance) || 10000);
        const nW = getTerminalNode(comp.id, 'top');
        vDrop = getNodeVoltage(nW);
        current = Math.abs(v1 - v2) / R;
      } else if (comp.type === 'lamp' || comp.type === 'buzzer' || comp.type === 'motor') {
        const R = Math.max(0.5, Number(comp.properties.resistance) || 50);
        current = vDrop / R;
      } else if (comp.type === 'fuse' || comp.type === 'ammeter') {
        const R = comp.type === 'ammeter' ? 0.01 : Math.max(0.01, Number(comp.properties.resistance) || 0.05);
        current = vDrop / R;
      } else if (comp.type === 'switchSpst' || comp.type === 'pushButton') {
        current = comp.properties.closed !== false ? vDrop / 0.05 : 0;
      } else if (comp.type.includes('inductor')) {
        const dcr = Math.max(0.05, Number(comp.properties.dcr) || 0.2);
        current = vDrop / dcr;
      } else if (comp.type === 'currentSource') {
        current = Number(comp.properties.current) || 0.01;
      } else if (voltageSourceTypes.includes(comp.type)) {
        current = finalX[auxReadIdx++];
      } else if (comp.type === 'opamp' || comp.type === 'comparator') {
        const nOut = getTerminalNode(comp.id, 'out');
        vDrop = getNodeVoltage(nOut);
        current = finalX[auxReadIdx++];
      } else if (['regulator7805', 'regulator7812', 'lm317'].includes(comp.type)) {
        const nOut = getTerminalNode(comp.id, 'out');
        vDrop = getNodeVoltage(nOut);
        current = finalX[auxReadIdx++];
      } else if (comp.type === 'transformer') {
        const s1 = getTerminalNode(comp.id, 'secTop');
        const s2 = getTerminalNode(comp.id, 'secBot');
        vDrop = getNodeVoltage(s1) - getNodeVoltage(s2);
        current = finalX[auxReadIdx++];
        auxReadIdx++;
      } else if (comp.type === 'timer555') {
        const nOut = getTerminalNode(comp.id, 'out');
        vDrop = getNodeVoltage(nOut);
        current = finalX[auxReadIdx++];
      } else if (
        ['andGate', 'orGate', 'notGate', 'nandGate', 'norGate', 'xorGate'].includes(comp.type)
      ) {
        const nY = getTerminalNode(comp.id, 'y');
        vDrop = getNodeVoltage(nY);
        current = finalX[auxReadIdx++];
      } else if (
        ['diode', 'rectifierDiode', 'led', 'schottky', 'photodiode', 'varactor', 'zener'].includes(
          comp.type
        )
      ) {
        const vf =
          Number(comp.properties.forwardVoltage) ||
          (comp.type === 'led' ? 2.0 : comp.type === 'schottky' ? 0.32 : 0.7);
        const ron = comp.type === 'led' ? 15 : comp.type === 'schottky' ? 3 : 8;
        if (vDrop >= vf * 0.85) {
          current = (vDrop - vf) / ron;
        } else if (comp.type === 'zener' && -vDrop >= (Number(comp.properties.zenerVoltage) || 5.1) * 0.9) {
          current = (-vDrop - (Number(comp.properties.zenerVoltage) || 5.1)) / 5;
        } else {
          current = vDrop * 1e-8;
        }
      } else if (comp.type === 'bridgeRectifier') {
        const pos = getTerminalNode(comp.id, 'pos');
        const neg = getTerminalNode(comp.id, 'neg');
        vDrop = getNodeVoltage(pos) - getNodeVoltage(neg);
        current = Math.max(0, vDrop / 100);
      } else if (comp.type === 'npn' || comp.type === 'pnp') {
        const nc = getTerminalNode(comp.id, 'collector');
        const ne = getTerminalNode(comp.id, 'emitter');
        vDrop = getNodeVoltage(nc) - getNodeVoltage(ne);
        current = Math.abs(vDrop) / 100;
      } else if (comp.type === 'nmos' || comp.type === 'pmos' || comp.type === 'jfet') {
        const nd = getTerminalNode(comp.id, 'drain');
        const ns = getTerminalNode(comp.id, 'source');
        vDrop = getNodeVoltage(nd) - getNodeVoltage(ns);
        current = Math.abs(vDrop) / 50;
      }

      results.components[comp.id] = {
        voltageDrop: Math.abs(vDrop),
        signedVoltage: vDrop,
        current: Math.abs(current),
        power: Math.abs(vDrop * current),
      };
    }

    return results;
  } catch (err: any) {
    return { error: err.message };
  }
};
