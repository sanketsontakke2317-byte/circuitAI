import type { CircuitComponent, CircuitModel } from '../../circuit/model/CircuitModel';
import { resolveSchematicPin } from '../../circuit/schema/componentLibrary';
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

interface Complex {
  re: number;
  im: number;
}

const cAdd = (a: Complex, b: Complex): Complex => ({ re: a.re + b.re, im: a.im + b.im });
const cSub = (a: Complex, b: Complex): Complex => ({ re: a.re - b.re, im: a.im - b.im });
const cMul = (a: Complex, b: Complex): Complex => ({
  re: a.re * b.re - a.im * b.im,
  im: a.re * b.im + a.im * b.re,
});
const cDiv = (a: Complex, b: Complex): Complex => {
  const denom = b.re * b.re + b.im * b.im;
  if (denom < 1e-24) return { re: 0, im: 0 };
  return {
    re: (a.re * b.re + a.im * b.im) / denom,
    im: (a.im * b.re - a.re * b.im) / denom,
  };
};
const cAbs = (a: Complex): number => Math.hypot(a.re, a.im);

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

function complexGaussianElimination(A: Complex[][], b: Complex[]): Complex[] | null {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let maxEl = cAbs(A[i][i]);
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      const mag = cAbs(A[k][i]);
      if (mag > maxEl) {
        maxEl = mag;
        maxRow = k;
      }
    }

    [A[maxRow], A[i]] = [A[i], A[maxRow]];
    [b[maxRow], b[i]] = [b[i], b[maxRow]];

    if (cAbs(A[i][i]) < 1e-12) return null;

    for (let k = i + 1; k < n; k++) {
      const c = cDiv({ re: -A[k][i].re, im: -A[k][i].im }, A[i][i]);
      for (let j = i; j < n; j++) {
        if (i === j) {
          A[k][j] = { re: 0, im: 0 };
        } else {
          A[k][j] = cAdd(A[k][j], cMul(c, A[i][j]));
        }
      }
      b[k] = cAdd(b[k], cMul(c, b[i]));
    }
  }

  const x: Complex[] = Array.from({ length: n }, () => ({ re: 0, im: 0 }));
  for (let i = n - 1; i >= 0; i--) {
    x[i] = cDiv(b[i], A[i][i]);
    for (let k = i - 1; k >= 0; k--) {
      b[k] = cSub(b[k], cMul(A[k][i], x[i]));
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

function stampComplexAdmittance(A: Complex[][], n1: number, n2: number, y: Complex) {
  if (n1 !== 0) A[n1 - 1][n1 - 1] = cAdd(A[n1 - 1][n1 - 1], y);
  if (n2 !== 0) A[n2 - 1][n2 - 1] = cAdd(A[n2 - 1][n2 - 1], y);
  if (n1 !== 0 && n2 !== 0) {
    A[n1 - 1][n2 - 1] = cSub(A[n1 - 1][n2 - 1], y);
    A[n2 - 1][n1 - 1] = cSub(A[n2 - 1][n1 - 1], y);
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
  const gOff = 1e-9;
  const gOn = 1 / Math.max(0.5, ron);

  if (vak >= vf * 0.85) {
    // Forward conducting: I(a->k) = gOn * (Va - Vk - Vf)
    // KCL at anode: +gOn*(Va - Vk) = +gOn*Vf => Norton source gOn*Vf from cathode -> anode
    stampConductance(A, nAnode, nCathode, gOn);
    stampCurrent(Z, nCathode, nAnode, gOn * vf);
  } else if (vz !== undefined && -vak >= vz * 0.9) {
    // Reverse Zener breakdown: I(k->a) = gOn * (Vk - Va - Vz)
    // KCL at cathode: +gOn*(Vk - Va) = +gOn*Vz => Norton source gOn*Vz from anode -> cathode
    stampConductance(A, nAnode, nCathode, gOn);
    stampCurrent(Z, nAnode, nCathode, gOn * vz);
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

interface TopologyGraph {
  n: number;
  nodeMap: Record<string, number>;
  getTerminalNode: (compId: string, pin: string) => number;
  vSources: CircuitComponent[];
  opamps: CircuitComponent[];
  regulators: CircuitComponent[];
  transformers: CircuitComponent[];
  timers: CircuitComponent[];
  digitalGates: CircuitComponent[];
  m: number;
}

const VOLTAGE_SOURCE_TYPES = ['dcSource', 'battery', 'acSource', 'pulseSource'];

function buildTopology(circuit: CircuitModel): TopologyGraph {
  const uf = new UnionFind();

  circuit.connections.forEach((conn) => {
    const srcHandle = conn.sourcePin?.replace('-t', '') || 'right';
    const tgtHandle = conn.targetPin?.replace('-t', '') || 'left';
    uf.union(`${conn.source}_${srcHandle}`, `${conn.target}_${tgtHandle}`);
  });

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

  for (const comp of circuit.components) {
    if (comp.type === 'ground') continue;
    for (const pin of getComponentPins(comp)) {
      getTerminalNode(comp.id, pin);
    }
  }

  const vSources = circuit.components.filter((c) => VOLTAGE_SOURCE_TYPES.includes(c.type));
  const opamps = circuit.components.filter((c) => c.type === 'opamp' || c.type === 'comparator');
  const regulators = circuit.components.filter((c) =>
    ['regulator7805', 'regulator7812', 'lm317'].includes(c.type)
  );
  const transformers = circuit.components.filter((c) => c.type === 'transformer');
  const timers = circuit.components.filter((c) => c.type === 'timer555');
  const digitalGates = circuit.components.filter((c) =>
    ['andGate', 'orGate', 'notGate', 'nandGate', 'norGate', 'xorGate'].includes(c.type)
  );

  const m =
    vSources.length +
    opamps.length +
    regulators.length +
    transformers.length * 2 +
    timers.length +
    digitalGates.length;

  return {
    n: nodeCount,
    nodeMap,
    getTerminalNode,
    vSources,
    opamps,
    regulators,
    transformers,
    timers,
    digitalGates,
    m,
  };
}

interface CompanionState {
  dt: number;
  capPrevV: Record<string, number>;
  indPrevI: Record<string, number>;
  timeS: number;
}

function solveOperatingPoint(
  circuit: CircuitModel,
  topo: TopologyGraph,
  companion?: CompanionState,
  initialPrevVoltages?: number[]
): { voltages: number[]; auxSolution: number[] } | { error: string } {
  const { n, m, getTerminalNode } = topo;
  const size = n + m;
  if (size === 0) return { error: 'Circuit is empty or has no nodes.' };

  const MAX_ITERS = 32;
  let prevVoltages = initialPrevVoltages ? [...initialPrevVoltages] : new Array(n + 1).fill(0);
  let finalX: number[] | null = null;
  let converged = false;

  for (let iter = 0; iter < MAX_ITERS; iter++) {
    const A: number[][] = Array(size)
      .fill(0)
      .map(() => Array(size).fill(0));
    const Z: number[] = Array(size).fill(0);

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
        if (companion && comp.type.includes('capacitor')) {
          const cap = Math.max(1e-12, Number(comp.properties.capacitance) || 1e-6);
          const geq = cap / companion.dt;
          const vPrev = companion.capPrevV[comp.id] ?? 0;
          stampConductance(A, n1, n2, geq);
          stampCurrent(Z, n2, n1, geq * vPrev);
        } else {
          stampConductance(A, n1, n2, 1e-9);
        }
      } else if (comp.type.includes('inductor')) {
        const n1 = getTerminalNode(comp.id, 'left');
        const n2 = getTerminalNode(comp.id, 'right');
        const dcr = Math.max(0.05, Number(comp.properties.dcr) || 0.2);
        if (companion) {
          const ind = Math.max(1e-9, Number(comp.properties.inductance) || 1e-3);
          const lOverDt = ind / companion.dt;
          const req = dcr + lOverDt;
          const geq = 1 / req;
          const iPrev = companion.indPrevI[comp.id] ?? 0;
          stampConductance(A, n1, n2, geq);
          stampCurrent(Z, n1, n2, (lOverDt / req) * iPrev);
        } else {
          stampConductance(A, n1, n2, 1 / dcr);
        }
      } else if (comp.type === 'currentSource') {
        const nTop = getTerminalNode(comp.id, 'top');
        const nBot = getTerminalNode(comp.id, 'bottom');
        const I = Number(comp.properties.current) || 0.01;
        stampCurrent(Z, nBot, nTop, I);
      } else if (VOLTAGE_SOURCE_TYPES.includes(comp.type)) {
        const n1 = getTerminalNode(comp.id, 'top');
        const n2 = getTerminalNode(comp.id, 'bottom');
        let V = Number(comp.properties.voltage ?? 5);
        if (companion && comp.type === 'acSource') {
          const freq = Number(comp.properties.frequency) || 50;
          const phaseRad = ((Number(comp.properties.phase) || 0) * Math.PI) / 180;
          V = V * Math.sin(2 * Math.PI * freq * companion.timeS + phaseRad);
        } else if (companion && comp.type === 'pulseSource') {
          const freq = Number(comp.properties.frequency) || 1000;
          const duty = Math.min(0.95, Math.max(0.05, (Number(comp.properties.dutyCycle) || 50) / 100));
          const period = 1 / Math.max(0.1, freq);
          const phase = (companion.timeS % period) / period;
          V = phase < duty ? V : 0;
        } else if (comp.type === 'acSource' && Number(comp.properties.phase) === 180) {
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
        const ron = comp.type === 'led' ? 5 : comp.type === 'schottky' ? 1 : 2;
        stampPiecewiseDiode(A, Z, nA, nK, vOf(nA), vOf(nK), vf, ron);
      } else if (comp.type === 'zener') {
        const nA = getTerminalNode(comp.id, 'left');
        const nK = getTerminalNode(comp.id, 'right');
        const vf = Number(comp.properties.forwardVoltage) || 0.7;
        const vz = Number(comp.properties.zenerVoltage) || 5.1;
        stampPiecewiseDiode(A, Z, nA, nK, vOf(nA), vOf(nK), vf, 2, vz);
      } else if (comp.type === 'bridgeRectifier') {
        const ac1 = getTerminalNode(comp.id, 'ac1');
        const ac2 = getTerminalNode(comp.id, 'ac2');
        const pos = getTerminalNode(comp.id, 'pos');
        const neg = getTerminalNode(comp.id, 'neg');
        const vf = 0.7;
        stampPiecewiseDiode(A, Z, ac1, pos, vOf(ac1), vOf(pos), vf, 2);
        stampPiecewiseDiode(A, Z, ac2, pos, vOf(ac2), vOf(pos), vf, 2);
        stampPiecewiseDiode(A, Z, neg, ac1, vOf(neg), vOf(ac1), vf, 2);
        stampPiecewiseDiode(A, Z, neg, ac2, vOf(neg), vOf(ac2), vf, 2);
      } else if (comp.type === 'npn') {
        const nb = getTerminalNode(comp.id, 'base');
        const nc = getTerminalNode(comp.id, 'collector');
        const ne = getTerminalNode(comp.id, 'emitter');
        const vbeOn = Number(comp.properties.vbe) || 0.7;
        const beta = Number(comp.properties.beta) || 150;
        const vbe = vOf(nb) - vOf(ne);
        const vce = vOf(nc) - vOf(ne);
        stampPiecewiseDiode(A, Z, nb, ne, vOf(nb), vOf(ne), vbeOn, 50);
        if (vbe >= vbeOn * 0.85) {
          const ib = Math.max(0, (vbe - vbeOn) / 50);
          if (vce <= 0.25) {
            stampConductance(A, nc, ne, 1 / 5);
          } else {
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
        const gain = Math.min(100000, Number(comp.properties.openLoopGain) || 100000);
        const rHigh = Number(comp.properties.railHigh ?? 15);
        const rLow = Number(comp.properties.railLow ?? -15);

        stampConductance(A, nPlus, 0, 1e-8);
        stampConductance(A, nMinus, 0, 1e-8);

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
      } else if (['andGate', 'orGate', 'notGate', 'nandGate', 'norGate', 'xorGate'].includes(comp.type)) {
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
    const damp = iter >= 16 ? 0.5 : 1.0;
    for (let i = 1; i <= n; i++) {
      const target = x[i - 1];
      nextVoltages[i] = damp * target + (1 - damp) * prevVoltages[i];
      maxDelta = Math.max(maxDelta, Math.abs(nextVoltages[i] - prevVoltages[i]));
    }

    prevVoltages = nextVoltages;
    finalX = x;
    if (iter >= 2 && maxDelta < 1e-4) {
      converged = true;
      break;
    }
  }

  if (!finalX) {
    return { error: 'Simulation did not converge.' };
  }
  if (!converged) {
    // Allow minor oscillation tolerances on digital latches while still reporting genuine failure if diverging
    const maxMag = Math.max(...prevVoltages.map(Math.abs));
    if (!Number.isFinite(maxMag) || maxMag > 1e6) {
      return { error: 'Nonlinear solver diverged.' };
    }
  }

  return { voltages: prevVoltages, auxSolution: finalX };
}

function solveAcPhasor(
  circuit: CircuitModel,
  topo: TopologyGraph,
  freqHz: number
): { phasors: Complex[]; auxPhasors: Complex[] } | null {
  const { n, m, getTerminalNode } = topo;
  const size = n + m;
  if (size === 0) return null;

  const omega = 2 * Math.PI * Math.max(0.01, freqHz);
  const A: Complex[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => ({ re: 0, im: 0 }))
  );
  const Z: Complex[] = Array.from({ length: size }, () => ({ re: 0, im: 0 }));

  for (let i = 1; i <= n; i++) {
    A[i - 1][i - 1] = cAdd(A[i - 1][i - 1], { re: 1e-9, im: 0 });
  }

  let auxIdx = n;
  for (const comp of circuit.components) {
    if (comp.type === 'ground') continue;

    if (comp.type.includes('resistor') || comp.type === 'ldr' || comp.type === 'thermistor') {
      const pins = getComponentPins(comp);
      const R = Math.max(0.01, Number(comp.properties.resistance) || 1000);
      stampComplexAdmittance(A, getTerminalNode(comp.id, pins[0]), getTerminalNode(comp.id, pins[1]), {
        re: 1 / R,
        im: 0,
      });
    } else if (comp.type === 'potentiometer') {
      const totalR = Math.max(1, Number(comp.properties.resistance) || 10000);
      const wiper = Math.min(0.98, Math.max(0.02, Number(comp.properties.wiperPosition ?? 0.5)));
      stampComplexAdmittance(A, getTerminalNode(comp.id, 'left'), getTerminalNode(comp.id, 'top'), {
        re: 1 / (totalR * wiper),
        im: 0,
      });
      stampComplexAdmittance(A, getTerminalNode(comp.id, 'top'), getTerminalNode(comp.id, 'right'), {
        re: 1 / (totalR * (1 - wiper)),
        im: 0,
      });
    } else if (comp.type.includes('capacitor')) {
      const pins = getComponentPins(comp);
      const C = Math.max(1e-12, Number(comp.properties.capacitance) || 1e-6);
      stampComplexAdmittance(A, getTerminalNode(comp.id, pins[0]), getTerminalNode(comp.id, pins[1]), {
        re: 0,
        im: omega * C,
      });
    } else if (comp.type.includes('inductor')) {
      const L = Math.max(1e-9, Number(comp.properties.inductance) || 1e-3);
      const dcr = Math.max(0.05, Number(comp.properties.dcr) || 0.2);
      const yL = cDiv({ re: 1, im: 0 }, { re: dcr, im: omega * L });
      stampComplexAdmittance(A, getTerminalNode(comp.id, 'left'), getTerminalNode(comp.id, 'right'), yL);
    } else if (comp.type === 'lamp' || comp.type === 'buzzer' || comp.type === 'motor') {
      const R = Math.max(0.5, Number(comp.properties.resistance) || 50);
      stampComplexAdmittance(A, getTerminalNode(comp.id, 'left'), getTerminalNode(comp.id, 'right'), {
        re: 1 / R,
        im: 0,
      });
    } else if (comp.type === 'switchSpst' || comp.type === 'pushButton') {
      const closed = comp.properties.closed !== false;
      stampComplexAdmittance(A, getTerminalNode(comp.id, 'left'), getTerminalNode(comp.id, 'right'), {
        re: closed ? 1 / 0.05 : 1e-8,
        im: 0,
      });
    } else if (VOLTAGE_SOURCE_TYPES.includes(comp.type)) {
      const n1 = getTerminalNode(comp.id, 'top');
      const n2 = getTerminalNode(comp.id, 'bottom');
      const mag = comp.type === 'acSource' ? Number(comp.properties.voltage ?? 5) : 0;
      const phaseRad = ((Number(comp.properties.phase) || 0) * Math.PI) / 180;
      const idx = auxIdx++;
      if (n1 !== 0) {
        A[n1 - 1][idx] = cAdd(A[n1 - 1][idx], { re: 1, im: 0 });
        A[idx][n1 - 1] = cAdd(A[idx][n1 - 1], { re: 1, im: 0 });
      }
      if (n2 !== 0) {
        A[n2 - 1][idx] = cSub(A[n2 - 1][idx], { re: 1, im: 0 });
        A[idx][n2 - 1] = cSub(A[idx][n2 - 1], { re: 1, im: 0 });
      }
      Z[idx] = { re: mag * Math.cos(phaseRad), im: mag * Math.sin(phaseRad) };
    } else if (comp.type === 'opamp' || comp.type === 'comparator') {
      const nPlus = getTerminalNode(comp.id, 'nonInv');
      const nMinus = getTerminalNode(comp.id, 'inv');
      const nOut = getTerminalNode(comp.id, 'out');
      const gain = Math.min(100000, Number(comp.properties.openLoopGain) || 100000);
      const idx = auxIdx++;
      if (nOut !== 0) {
        A[nOut - 1][idx] = cAdd(A[nOut - 1][idx], { re: 1, im: 0 });
        A[idx][nOut - 1] = cAdd(A[idx][nOut - 1], { re: 1, im: 0 });
      }
      if (nPlus !== 0) A[idx][nPlus - 1] = cSub(A[idx][nPlus - 1], { re: gain, im: 0 });
      if (nMinus !== 0) A[idx][nMinus - 1] = cAdd(A[idx][nMinus - 1], { re: gain, im: 0 });
    } else if (['regulator7805', 'regulator7812', 'lm317', 'timer555'].includes(comp.type)) {
      const idx = auxIdx++;
      const nOut = getTerminalNode(comp.id, 'out');
      if (nOut !== 0) {
        A[nOut - 1][idx] = { re: 1, im: 0 };
        A[idx][nOut - 1] = { re: 1, im: 0 };
      }
    } else if (comp.type === 'transformer') {
      auxIdx += 2;
    } else if (['andGate', 'orGate', 'notGate', 'nandGate', 'norGate', 'xorGate'].includes(comp.type)) {
      auxIdx += 1;
    }
  }

  const sol = complexGaussianElimination(A, Z);
  if (!sol) return null;

  const phasors: Complex[] = [{ re: 0, im: 0 }, ...sol.slice(0, n)];
  return { phasors, auxPhasors: sol };
}

function extractComponentMetrics(
  circuit: CircuitModel,
  topo: TopologyGraph,
  getNodeVoltage: (nodeIdx: number) => number,
  auxSolution: number[],
  acPhasors?: Complex[],
  acAuxPhasors?: Complex[],
  acFreqHz?: number
) {
  const { n, getTerminalNode } = topo;
  const components: Record<string, any> = {};
  let auxReadIdx = n;
  const omega = acFreqHz ? 2 * Math.PI * acFreqHz : 0;

  for (const comp of circuit.components) {
    if (comp.type === 'ground') continue;

    const pins = getComponentPins(comp);
    const n1 = getTerminalNode(comp.id, pins[0]);
    const n2 = getTerminalNode(comp.id, pins[1] || pins[0]);
    const v1 = getNodeVoltage(n1);
    const v2 = getNodeVoltage(n2);
    let vDrop = v1 - v2;
    let current = 0;
    let phaseDeg: number | undefined;

    if (acPhasors) {
      const p1 = n1 === 0 ? { re: 0, im: 0 } : acPhasors[n1] || { re: 0, im: 0 };
      const p2 = n2 === 0 ? { re: 0, im: 0 } : acPhasors[n2] || { re: 0, im: 0 };
      const diff = cSub(p1, p2);
      vDrop = cAbs(diff);
      phaseDeg = (Math.atan2(diff.im, diff.re) * 180) / Math.PI;
    }

    if (comp.type.includes('resistor') || comp.type === 'ldr' || comp.type === 'thermistor') {
      const R = Math.max(0.01, Number(comp.properties.resistance) || 1000);
      current = vDrop / R;
    } else if (comp.type === 'potentiometer') {
      const R = Math.max(1, Number(comp.properties.resistance) || 10000);
      const nW = getTerminalNode(comp.id, 'top');
      vDrop = getNodeVoltage(nW);
      current = Math.abs(v1 - v2) / R;
    } else if (comp.type.includes('capacitor')) {
      const C = Math.max(1e-12, Number(comp.properties.capacitance) || 1e-6);
      current = acPhasors ? vDrop * omega * C : vDrop * 1e-9;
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
      const L = Math.max(1e-9, Number(comp.properties.inductance) || 1e-3);
      current = acPhasors ? vDrop / Math.hypot(dcr, omega * L) : vDrop / dcr;
    } else if (comp.type === 'currentSource') {
      current = Number(comp.properties.current) || 0.01;
    } else if (VOLTAGE_SOURCE_TYPES.includes(comp.type)) {
      if (acAuxPhasors) {
        current = cAbs(acAuxPhasors[auxReadIdx++] || { re: 0, im: 0 });
      } else {
        current = auxSolution[auxReadIdx++] ?? 0;
      }
    } else if (comp.type === 'opamp' || comp.type === 'comparator') {
      const nOut = getTerminalNode(comp.id, 'out');
      vDrop = acPhasors ? cAbs(acPhasors[nOut] || { re: 0, im: 0 }) : getNodeVoltage(nOut);
      if (acPhasors) {
        const po = acPhasors[nOut] || { re: 0, im: 0 };
        phaseDeg = (Math.atan2(po.im, po.re) * 180) / Math.PI;
      }
      current = acAuxPhasors
        ? cAbs(acAuxPhasors[auxReadIdx++] || { re: 0, im: 0 })
        : auxSolution[auxReadIdx++] ?? 0;
    } else if (['regulator7805', 'regulator7812', 'lm317'].includes(comp.type)) {
      const nOut = getTerminalNode(comp.id, 'out');
      vDrop = getNodeVoltage(nOut);
      current = auxSolution[auxReadIdx++] ?? 0;
    } else if (comp.type === 'transformer') {
      const s1 = getTerminalNode(comp.id, 'secTop');
      const s2 = getTerminalNode(comp.id, 'secBot');
      vDrop = getNodeVoltage(s1) - getNodeVoltage(s2);
      current = auxSolution[auxReadIdx++] ?? 0;
      auxReadIdx++;
    } else if (comp.type === 'timer555') {
      const nOut = getTerminalNode(comp.id, 'out');
      vDrop = getNodeVoltage(nOut);
      current = auxSolution[auxReadIdx++] ?? 0;
    } else if (['andGate', 'orGate', 'notGate', 'nandGate', 'norGate', 'xorGate'].includes(comp.type)) {
      const nY = getTerminalNode(comp.id, 'y');
      vDrop = getNodeVoltage(nY);
      current = auxSolution[auxReadIdx++] ?? 0;
    } else if (['diode', 'rectifierDiode', 'led', 'schottky', 'photodiode', 'varactor', 'zener'].includes(comp.type)) {
      const vf =
        Number(comp.properties.forwardVoltage) ||
        (comp.type === 'led' ? 2.0 : comp.type === 'schottky' ? 0.32 : 0.7);
      const ron = comp.type === 'led' ? 5 : comp.type === 'schottky' ? 1 : comp.type === 'zener' ? 2 : 2;
      if (vDrop >= vf * 0.85) {
        current = (vDrop - vf) / ron;
      } else if (comp.type === 'zener' && -vDrop >= (Number(comp.properties.zenerVoltage) || 5.1) * 0.9) {
        current = (-vDrop - (Number(comp.properties.zenerVoltage) || 5.1)) / 2;
      } else {
        current = vDrop * 1e-9;
      }
    } else if (comp.type === 'bridgeRectifier') {
      const ac1 = getTerminalNode(comp.id, 'ac1');
      const ac2 = getTerminalNode(comp.id, 'ac2');
      const pos = getTerminalNode(comp.id, 'pos');
      const neg = getTerminalNode(comp.id, 'neg');
      vDrop = getNodeVoltage(pos) - getNodeVoltage(neg);
      const d1 = Math.max(0, (getNodeVoltage(ac1) - getNodeVoltage(pos) - 0.7) / 2);
      const d2 = Math.max(0, (getNodeVoltage(ac2) - getNodeVoltage(pos) - 0.7) / 2);
      current = d1 + d2;
    } else if (comp.type === 'npn' || comp.type === 'pnp') {
      const nb = getTerminalNode(comp.id, 'base');
      const nc = getTerminalNode(comp.id, 'collector');
      const ne = getTerminalNode(comp.id, 'emitter');
      const vbeOn = Number(comp.properties.vbe) || 0.7;
      const beta = Number(comp.properties.beta) || 150;
      const vbe = comp.type === 'npn' ? getNodeVoltage(nb) - getNodeVoltage(ne) : getNodeVoltage(ne) - getNodeVoltage(nb);
      const vce = comp.type === 'npn' ? getNodeVoltage(nc) - getNodeVoltage(ne) : getNodeVoltage(ne) - getNodeVoltage(nc);
      vDrop = vce;
      if (vbe >= vbeOn * 0.85) {
        const ib = Math.max(0, (vbe - vbeOn) / 50);
        current = vce <= 0.25 ? vce / 5 : Math.min(0.5, beta * ib) + vce / 2000;
      } else {
        current = vce * 1e-7;
      }
    } else if (comp.type === 'nmos' || comp.type === 'pmos' || comp.type === 'jfet') {
      const ng = getTerminalNode(comp.id, 'gate');
      const nd = getTerminalNode(comp.id, 'drain');
      const ns = getTerminalNode(comp.id, 'source');
      const vgs = getNodeVoltage(ng) - getNodeVoltage(ns);
      const vds = comp.type === 'pmos' ? getNodeVoltage(ns) - getNodeVoltage(nd) : getNodeVoltage(nd) - getNodeVoltage(ns);
      vDrop = vds;
      const isOn =
        comp.type === 'jfet'
          ? vgs > Number(comp.properties.vgsOff ?? -1.5)
          : comp.type === 'pmos'
          ? vgs <= Number(comp.properties.vth ?? -2.0)
          : vgs >= Number(comp.properties.vth ?? 2.0);
      const rOn = comp.type === 'jfet' ? 150 : Math.max(0.05, Number(comp.properties.rdsOn) || 0.2);
      current = isOn ? vds / rOn : vds * 1e-7;
    }

    components[comp.id] = {
      voltageDrop: Math.abs(vDrop),
      signedVoltage: vDrop,
      current: Math.abs(current),
      signedCurrent: current,
      power: Math.abs(vDrop * current),
      ...(phaseDeg !== undefined ? { phaseDeg } : {}),
    };
  }

  return components;
}

function getNetNodeIndex(circuit: CircuitModel, topo: TopologyGraph, firstConn: string | undefined): number | null {
  if (!firstConn || !circuit.netlist) return null;
  const dotIdx = firstConn.indexOf('.');
  if (dotIdx < 0) return null;
  const compId = firstConn.slice(0, dotIdx);
  const canonicalPin = firstConn.slice(dotIdx + 1);
  const netComp = circuit.netlist.components.find((c) => c.id === compId);
  const placedComp = circuit.components.find((c) => c.id === compId);
  if (!netComp || !placedComp) return null;
  const mappedPin = resolveSchematicPin(netComp.type, placedComp.type, canonicalPin);
  return topo.getTerminalNode(compId, mappedPin);
}

export const simulateCircuitMNA = (circuit: CircuitModel) => {
  try {
    const topo = buildTopology(circuit);
    if (topo.n + topo.m === 0) {
      return { error: 'Circuit is empty or has no nodes.' };
    }

    const dcRes = solveOperatingPoint(circuit, topo);
    if ('error' in dcRes) {
      return { error: dcRes.error };
    }

    const getDcVoltage = (nodeIdx: number) => (nodeIdx === 0 ? 0 : dcRes.voltages[nodeIdx] || 0);
    const nodes: Record<string, number> = {};
    for (const [term, idx] of Object.entries(topo.nodeMap)) {
      nodes[term] = getDcVoltage(idx);
    }

    // Named net voltages if netlist metadata is present
    const netVoltages: Record<string, number> = {};
    if (circuit.netlist) {
      netVoltages[circuit.netlist.ground] = 0;
      for (const net of circuit.netlist.nets) {
        if (net.name === circuit.netlist.ground) continue;
        const nIdx = getNetNodeIndex(circuit, topo, net.connections[0]);
        if (nIdx !== null) {
          netVoltages[net.name] = getDcVoltage(nIdx);
        }
      }
    }

    const hasAc = circuit.components.some((c) => c.type === 'acSource');
    const hasNonlinear = circuit.components.some((c) =>
      ['diode', 'rectifierDiode', 'led', 'zener', 'bridgeRectifier', 'npn', 'pnp', 'nmos', 'pmos'].includes(c.type)
    );
    const hasReactive = circuit.components.some((c) => c.type.includes('capacitor') || c.type.includes('inductor'));
    const analysisType = circuit.analysisType || (hasAc ? 'ac' : 'dc');

    let acAnalysis:
      | {
          frequencyHz: number;
          nodeMagnitudes: Record<string, number>;
          nodePhasesDeg: Record<string, number>;
          netMagnitudes: Record<string, number>;
          netPhasesDeg: Record<string, number>;
          bodeSweep?: {
            frequenciesHz: number[];
            labels: string[];
            gainDb: number[];
            phaseDeg: number[];
          };
        }
      | undefined;
    let acPhasors: Complex[] | undefined;
    let acAuxPhasors: Complex[] | undefined;

    if (analysisType === 'ac' && hasAc && !hasNonlinear) {
      const acComp = circuit.components.find((c) => c.type === 'acSource');
      const freqHz = Number(acComp?.properties.frequency) || circuit.netlist?.frequencyHz || 1000;
      const acRes = solveAcPhasor(circuit, topo, freqHz);
      if (acRes) {
        acPhasors = acRes.phasors;
        acAuxPhasors = acRes.auxPhasors;
        const nodeMagnitudes: Record<string, number> = {};
        const nodePhasesDeg: Record<string, number> = {};
        for (const [term, idx] of Object.entries(topo.nodeMap)) {
          const ph = idx === 0 ? { re: 0, im: 0 } : acRes.phasors[idx] || { re: 0, im: 0 };
          nodeMagnitudes[term] = cAbs(ph);
          nodePhasesDeg[term] = (Math.atan2(ph.im, ph.re) * 180) / Math.PI;
          nodes[term] = cAbs(ph);
        }
        const netMagnitudes: Record<string, number> = {};
        const netPhasesDeg: Record<string, number> = {};
        if (circuit.netlist) {
          netMagnitudes[circuit.netlist.ground] = 0;
          netPhasesDeg[circuit.netlist.ground] = 0;
          for (const net of circuit.netlist.nets) {
            if (net.name === circuit.netlist.ground) continue;
            const idx = getNetNodeIndex(circuit, topo, net.connections[0]);
            if (idx === null) continue;
            const ph = idx === 0 ? { re: 0, im: 0 } : acRes.phasors[idx] || { re: 0, im: 0 };
            netMagnitudes[net.name] = cAbs(ph);
            netPhasesDeg[net.name] = (Math.atan2(ph.im, ph.re) * 180) / Math.PI;
            netVoltages[net.name] = cAbs(ph);
          }
        }

        // Compute log-spaced Bode frequency sweep around the operating frequency
        let outNodeIdx: number | null = null;
        if (circuit.netlist) {
          for (const key of ['VOUT', 'OUT', 'V_OUT', 'Vout']) {
            const matchNet = circuit.netlist.nets.find((n) => n.name === key);
            if (matchNet && matchNet.connections.length > 0) {
              outNodeIdx = getNetNodeIndex(circuit, topo, matchNet.connections[0]);
              break;
            }
          }
        }
        if (outNodeIdx === null || outNodeIdx === 0) {
          const caps = circuit.components.filter((c) => c.type.includes('capacitor'));
          const opamp = circuit.components.find((c) => c.type === 'opamp' || c.type === 'comparator');
          if (opamp) {
            outNodeIdx = topo.nodeMap[`${opamp.id}_out`] ?? null;
          } else if (caps.length > 0) {
            const cap = caps[caps.length - 1];
            const tIdx = topo.nodeMap[`${cap.id}_top`] ?? topo.nodeMap[`${cap.id}_left`] ?? 0;
            outNodeIdx = tIdx !== 0 ? tIdx : topo.nodeMap[`${cap.id}_bottom`] ?? topo.nodeMap[`${cap.id}_right`] ?? null;
          }
        }

        let bodeSweep:
          | { frequenciesHz: number[]; labels: string[]; gainDb: number[]; phaseDeg: number[] }
          | undefined;
        if (outNodeIdx !== null && outNodeIdx > 0) {
          const vinAmp = Math.max(Math.abs(Number(acComp?.properties.voltage) || 1), 1e-6);
          const minExp = Math.max(0, Math.floor(Math.log10(Math.max(1, freqHz))) - 2);
          const maxExp = Math.min(7, minExp + 4);
          const steps = 24;
          const frequenciesHz: number[] = [];
          const labels: string[] = [];
          const gainDb: number[] = [];
          const phaseDeg: number[] = [];
          for (let i = 0; i <= steps; i++) {
            const f = Math.pow(10, minExp + ((maxExp - minExp) * i) / steps);
            const sweepRes = solveAcPhasor(circuit, topo, f);
            const ph = sweepRes?.phasors[outNodeIdx] || { re: 0, im: 0 };
            const mag = cAbs(ph);
            const db = 20 * Math.log10(Math.max(mag / vinAmp, 1e-6));
            const deg = (Math.atan2(ph.im, ph.re) * 180) / Math.PI;
            frequenciesHz.push(Number(f.toFixed(2)));
            labels.push(
              f >= 1e6
                ? `${(f / 1e6).toFixed(1)}MHz`
                : f >= 1e3
                  ? `${(f / 1e3).toFixed(f >= 1e4 ? 0 : 1)}kHz`
                  : `${f.toFixed(0)}Hz`
            );
            gainDb.push(Number(db.toFixed(2)));
            phaseDeg.push(Number(deg.toFixed(1)));
          }
          bodeSweep = { frequenciesHz, labels, gainDb, phaseDeg };
        }

        acAnalysis = {
          frequencyHz: freqHz,
          nodeMagnitudes,
          nodePhasesDeg,
          netMagnitudes,
          netPhasesDeg,
          bodeSweep,
        };
      }
    }

    // Real transient simulation for transient circuits or nonlinear AC circuits (e.g. rectifiers)
    let transientTrace:
      | {
          labels: string[];
          nodeSeries: Record<number, number[]>;
          sourceSeries: number[];
          xLabel: string;
        }
      | undefined;

    if ((analysisType === 'transient' && hasReactive) || (hasAc && hasNonlinear)) {
      const acComp = circuit.components.find((c) => c.type === 'acSource' || c.type === 'pulseSource');
      const rVal = Number(circuit.components.find((c) => c.type.includes('resistor'))?.properties.resistance) || 1000;
      const cVal = Number(circuit.components.find((c) => c.type.includes('capacitor'))?.properties.capacitance) || 1e-6;
      const lVal = Number(circuit.components.find((c) => c.type.includes('inductor'))?.properties.inductance) || 1e-3;
      const tau = circuit.components.some((c) => c.type.includes('capacitor')) ? rVal * cVal : lVal / Math.max(1, rVal);
      const freq = Number(acComp?.properties.frequency) || 50;
      const totalT = acComp ? 2 / Math.max(0.1, freq) : Math.max(1e-4, 5 * tau);
      const steps = 48;
      const dt = totalT / steps;

      const capPrevV: Record<string, number> = {};
      const indPrevI: Record<string, number> = {};
      let prevV = new Array(topo.n + 1).fill(0);

      const labels: string[] = [];
      const nodeSeries: Record<number, number[]> = {};
      for (let i = 0; i <= topo.n; i++) nodeSeries[i] = [];
      const sourceSeries: number[] = [];

      const primarySrc = circuit.components.find((c) => VOLTAGE_SOURCE_TYPES.includes(c.type));

      for (let s = 0; s <= steps; s++) {
        const timeS = s * dt;
        const stepRes = solveOperatingPoint(circuit, topo, { dt, capPrevV, indPrevI, timeS }, prevV);
        if ('error' in stepRes) break;

        prevV = stepRes.voltages;
        labels.push(totalT < 0.1 ? `${(timeS * 1000).toFixed(2)}ms` : `${timeS.toFixed(2)}s`);

        for (let i = 0; i <= topo.n; i++) {
          nodeSeries[i].push(Number((prevV[i] || 0).toFixed(3)));
        }

        if (primarySrc) {
          const pNode = topo.getTerminalNode(primarySrc.id, 'top');
          const nNode = topo.getTerminalNode(primarySrc.id, 'bottom');
          sourceSeries.push(Number(((prevV[pNode] || 0) - (prevV[nNode] || 0)).toFixed(3)));
        } else {
          sourceSeries.push(0);
        }

        // Update companion history
        for (const comp of circuit.components) {
          if (comp.type.includes('capacitor')) {
            const pins = getComponentPins(comp);
            const v1 = prevV[topo.getTerminalNode(comp.id, pins[0])] || 0;
            const v2 = prevV[topo.getTerminalNode(comp.id, pins[1])] || 0;
            capPrevV[comp.id] = v1 - v2;
          } else if (comp.type.includes('inductor')) {
            const v1 = prevV[topo.getTerminalNode(comp.id, 'left')] || 0;
            const v2 = prevV[topo.getTerminalNode(comp.id, 'right')] || 0;
            const ind = Math.max(1e-9, Number(comp.properties.inductance) || 1e-3);
            const dcr = Math.max(0.05, Number(comp.properties.dcr) || 0.2);
            const req = dcr + ind / dt;
            const iPrev = indPrevI[comp.id] ?? 0;
            indPrevI[comp.id] = (v1 - v2 + (ind / dt) * iPrev) / req;
          }
        }
      }

      if (labels.length > 1) {
        transientTrace = {
          labels,
          nodeSeries,
          sourceSeries,
          xLabel: totalT < 0.1 ? 'Time (ms)' : 'Time (s)',
        };
      }
    }

    const components = extractComponentMetrics(
      circuit,
      topo,
      getDcVoltage,
      dcRes.auxSolution,
      acPhasors,
      acAuxPhasors,
      acAnalysis?.frequencyHz
    );

    return {
      nodes,
      netVoltages,
      components,
      acAnalysis,
      transientTrace,
      nodeIndexLookup: topo.nodeMap,
      error: null,
    };
  } catch (err: any) {
    return { error: err.message };
  }
};
