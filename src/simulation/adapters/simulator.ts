import type { CircuitModel } from '../../circuit/model/CircuitModel';
import type { CircuitCalculationRecord } from '../../database/types';
import { netlistToSpice } from '../spice/netlistExport';
import { simulateNetlistWithNgspice } from '../spice/ngspiceRunner';
import { simulateCircuitMNA } from './mna';

function formatResistance(r: number): string {
  if (r >= 1e6) return `${(r / 1e6).toFixed(2)} MΩ`;
  if (r >= 1e3) return `${(r / 1e3).toFixed(2)} kΩ`;
  return `${r.toFixed(1)} Ω`;
}

function formatCapacitance(c: number): string {
  if (c >= 1e-3) return `${(c * 1e3).toFixed(2)} mF`;
  if (c >= 1e-6) return `${(c * 1e6).toFixed(2)} μF`;
  if (c >= 1e-9) return `${(c * 1e9).toFixed(2)} nF`;
  return `${(c * 1e12).toFixed(1)} pF`;
}

function pickPrimaryOutput(circuit: CircuitModel, results: any): { vout: number; outNodeIndex?: number } {
  // 1. Prefer explicit VOUT / OUT net from validated netlist
  if (results.netVoltages) {
    for (const key of ['VOUT', 'OUT', 'V_OUT', 'Vout']) {
      if (results.netVoltages[key] !== undefined) {
        if (results.acAnalysis?.netMagnitudes?.[key] !== undefined) {
          return { vout: results.acAnalysis.netMagnitudes[key] };
        }
        return { vout: results.netVoltages[key] };
      }
    }
  }

  // 2. Check AC analysis node magnitude if linear AC circuit
  const opamp = circuit.components.find((c) => c.type === 'opamp' || c.type === 'comparator');
  const reg = circuit.components.find((c) => ['regulator7805', 'regulator7812', 'lm317'].includes(c.type));
  const timer = circuit.components.find((c) => c.type === 'timer555');
  const gate = circuit.components.find((c) =>
    ['andGate', 'orGate', 'notGate', 'nandGate', 'norGate', 'xorGate'].includes(c.type)
  );
  const zener = circuit.components.find((c) => c.type === 'zener');
  const bridge = circuit.components.find((c) => c.type === 'bridgeRectifier');
  const caps = circuit.components.filter((c) => c.type.includes('capacitor'));
  const led = circuit.components.find((c) => c.type === 'led');
  const npnOrMosfet = circuit.components.find((c) => ['npn', 'pnp', 'nmos', 'pmos'].includes(c.type));
  const resistors = circuit.components.filter((c) => c.type.includes('resistor'));

  if (opamp && results.components[opamp.id]) {
    return { vout: results.components[opamp.id].signedVoltage ?? results.components[opamp.id].voltageDrop };
  }
  if (reg && results.components[reg.id]) {
    return { vout: results.components[reg.id].voltageDrop };
  }
  if (timer && results.components[timer.id]) {
    return { vout: results.components[timer.id].voltageDrop };
  }
  if (gate && results.components[gate.id]) {
    return { vout: results.components[gate.id].voltageDrop };
  }
  if (zener && results.components[zener.id]) {
    return { vout: results.components[zener.id].voltageDrop };
  }
  if (bridge && results.components[bridge.id]) {
    return { vout: results.components[bridge.id].voltageDrop };
  }
  if (npnOrMosfet && results.components[npnOrMosfet.id]) {
    return { vout: results.components[npnOrMosfet.id].voltageDrop };
  }
  if (led && results.components[led.id]) {
    return { vout: results.components[led.id].voltageDrop };
  }
  if (circuit.analysisType === 'ac' && caps.length > 0 && results.acAnalysis) {
    const cap = caps[caps.length - 1];
    const mag = results.acAnalysis.nodeMagnitudes?.[`${cap.id}_top`] ?? results.acAnalysis.nodeMagnitudes?.[`${cap.id}_left`];
    if (mag !== undefined) return { vout: mag };
  }
  if (resistors.length > 0 && results.components[resistors[resistors.length - 1].id]) {
    return { vout: results.components[resistors[resistors.length - 1].id].voltageDrop };
  }
  if (caps.length > 0 && results.components[caps[0].id]) {
    return { vout: results.components[caps[0].id].voltageDrop };
  }
  return { vout: 0 };
}

function buildWaveforms(_circuit: CircuitModel, results: any, vin: number, vout: number) {
  // 1. Use exact solved transient waveforms when available
  if (results.transientTrace) {
    const { labels, sourceSeries, nodeSeries, xLabel } = results.transientTrace;
    let outIdx = 1;
    // Match output node index cleanly
    const nodeKeys = Object.keys(results.nodeIndexLookup || {});
    const targetKey =
      nodeKeys.find((k) => k.endsWith('_out')) ||
      nodeKeys.find((k) => k.endsWith('_collector')) ||
      nodeKeys.find((k) => k.endsWith('_top') && !k.startsWith('v1') && !k.startsWith('V1')) ||
      nodeKeys.find((k) => !k.startsWith('v1') && !k.startsWith('V1')) ||
      nodeKeys[0];
    if (targetKey && results.nodeIndexLookup[targetKey] !== undefined) {
      outIdx = results.nodeIndexLookup[targetKey];
    }
    const voutData = nodeSeries[outIdx] || sourceSeries.map(() => Number(vout.toFixed(2)));
    return {
      labels,
      vinData: sourceSeries,
      voutData,
      xLabel,
    };
  }

  // 2. Use exact solved AC phasors when available
  if (results.acAnalysis) {
    const { frequencyHz, netMagnitudes, netPhasesDeg } = results.acAnalysis;
    const periodMs = (1 / Math.max(0.1, frequencyHz)) * 1000;
    const outMag = netMagnitudes?.VOUT ?? Math.abs(vout);
    const outPhaseRad = ((netPhasesDeg?.VOUT ?? 0) * Math.PI) / 180;
    const points = 40;
    const labels: string[] = [];
    const vinData: number[] = [];
    const voutData: number[] = [];

    for (let i = 0; i <= points; i++) {
      const frac = i / points;
      const tMs = frac * periodMs * 2;
      const angle = frac * 2 * Math.PI * 2;
      labels.push(`${tMs.toFixed(periodMs < 2 ? 2 : 1)}ms`);
      vinData.push(Number((vin * Math.sin(angle)).toFixed(3)));
      voutData.push(Number((outMag * Math.sin(angle + outPhaseRad)).toFixed(3)));
    }
    return { labels, vinData, voutData, xLabel: 'Time (ms)' };
  }

  // 3. Steady-state DC waveforms (no fabricated pulse/555 placeholders)

  const labels: string[] = [];
  const vinData: number[] = [];
  const voutData: number[] = [];
  for (let i = 0; i <= 10; i++) {
    labels.push(`${(i * 0.1).toFixed(1)}s`);
    vinData.push(Number(vin.toFixed(3)));
    voutData.push(Number(vout.toFixed(3)));
  }
  return { labels, vinData, voutData, xLabel: 'Time (s)' };
}

function buildCalculationsAndExplanation(
  circuit: CircuitModel,
  results: any,
  vin: number,
  vout: number,
  totalCurrentMa: number,
  totalPowerMw: number
): { calculations: CircuitCalculationRecord[]; explanation: string } {
  const calculations: CircuitCalculationRecord[] = [];
  const resistors = circuit.components.filter((c) => c.type.includes('resistor'));
  const leds = circuit.components.filter((c) => c.type === 'led');
  const caps = circuit.components.filter((c) => c.type.includes('capacitor'));
  const inds = circuit.components.filter((c) => c.type === 'inductor');
  const opamps = circuit.components.filter((c) => c.type === 'opamp');
  const timers = circuit.components.filter((c) => c.type === 'timer555');

  if (circuit.formulas && circuit.formulas.length > 0) {
    circuit.formulas.forEach((f) => {
      calculations.push({
        formula: f,
        substituted: `Vin = ${vin.toFixed(2)} V, I_total = ${totalCurrentMa.toFixed(3)} mA`,
        result: `Vout = ${vout.toFixed(3)} V`,
      });
    });
  }

  if (resistors.length === 2 && leds.length === 0 && opamps.length === 0 && timers.length === 0 && caps.length === 0) {
    const r1 = Number(resistors[0].properties.resistance) || 1000;
    const r2 = Number(resistors[1].properties.resistance) || 1000;
    const vDiv = (vin * r2) / (r1 + r2);
    calculations.push({
      formula: 'Vout = Vin × R2 / (R1 + R2)',
      substituted: `${vin.toFixed(2)}V × ${formatResistance(r2)} / (${formatResistance(r1)} + ${formatResistance(r2)})`,
      result: `${vDiv.toFixed(3)} V`,
    });
  }

  if (leds.length > 0 && resistors.length > 0) {
    const vf = Number(leds[0].properties.forwardVoltage) || 2.0;
    const rLim = Number(resistors[0].properties.resistance) || 220;
    const iLed = Math.max(0, (vin - vf) / rLim) * 1000;
    calculations.push({
      formula: 'I_LED = (Vs - Vf) / R',
      substituted: `(${vin.toFixed(2)}V - ${vf.toFixed(1)}V) / ${formatResistance(rLim)}`,
      result: `${iLed.toFixed(2)} mA`,
    });
  }

  if (caps.length > 0 && resistors.length > 0) {
    const rVal = Number(resistors[0].properties.resistance) || 1000;
    const cVal = Number(caps[0].properties.capacitance) || 1e-6;
    const tau = rVal * cVal;
    const fc = 1 / (2 * Math.PI * rVal * cVal);
    calculations.push({
      formula: 'τ = R × C  |  fc = 1 / (2π·R·C)',
      substituted: `${formatResistance(rVal)} × ${formatCapacitance(cVal)}`,
      result: `τ = ${tau < 0.01 ? `${(tau * 1000).toFixed(3)} ms` : `${tau.toFixed(3)} s`}, fc = ${fc.toFixed(1)} Hz`,
    });
  }

  if (inds.length > 0 && caps.length > 0) {
    const lVal = Number(inds[0].properties.inductance) || 0.01;
    const cVal = Number(caps[0].properties.capacitance) || 1e-6;
    const f0 = 1 / (2 * Math.PI * Math.sqrt(lVal * cVal));
    calculations.push({
      formula: 'f0 = 1 / (2π · √(L · C))',
      substituted: `1 / (2π · √(${lVal} H · ${formatCapacitance(cVal)}))`,
      result: `${f0.toFixed(1)} Hz`,
    });
  }

  calculations.push({
    formula: 'P_total = Vin × I_total',
    substituted: `${vin.toFixed(2)} V × ${totalCurrentMa.toFixed(3)} mA`,
    result: `${totalPowerMw.toFixed(3)} mW`,
  });

  const seen = new Set<string>();
  const uniqueCalcs = calculations.filter((c) => {
    if (seen.has(c.formula)) return false;
    seen.add(c.formula);
    return true;
  });

  const explanation =
    circuit.explanation ||
    `This ${circuit.name} circuit contains ${circuit.components.length} components and ${circuit.connections.length} wire connections. With an input of ${vin.toFixed(2)} V, the MNA solver computes an output of ${vout.toFixed(2)} V, drawing ${totalCurrentMa.toFixed(2)} mA (${totalPowerMw.toFixed(2)} mW total power).`;

  const nodeCount = Object.keys(results.nodes || {}).length;
  if (nodeCount > 0 && !circuit.explanation) {
    return {
      calculations: uniqueCalcs,
      explanation: `${explanation} Solved across ${nodeCount} electrical terminal nodes.`,
    };
  }

  return { calculations: uniqueCalcs, explanation };
}

export const simulateCircuit = (circuit: CircuitModel) => {
  if (!circuit || circuit.components.length === 0) return null;

  const results = simulateCircuitMNA(circuit);

  if (results.error) {
    return {
      error: results.error,
      status: 'Error',
    };
  }

  const sources = circuit.components.filter((c) =>
    ['dcSource', 'battery', 'acSource', 'pulseSource', 'currentSource'].includes(c.type)
  );
  const vin =
    sources.length > 0 ? Math.max(...sources.map((s) => Number(s.properties.voltage ?? 0))) : 0;

  const { vout } = pickPrimaryOutput(circuit, results);

  let totalCurrent = 0;
  let totalPower = 0;
  sources.forEach((src) => {
    if (results.components?.[src.id]) {
      totalCurrent += results.components[src.id].current;
      totalPower += results.components[src.id].power;
    }
  });

  const waveforms = buildWaveforms(circuit, results, vin, vout);
  const { calculations, explanation } = buildCalculationsAndExplanation(
    circuit,
    results,
    vin,
    vout,
    totalCurrent * 1000,
    totalPower * 1000
  );

  const spiceNetlist = circuit.spiceNetlist || (circuit.netlist ? netlistToSpice(circuit.netlist) : undefined);

  return {
    ...results,
    vout,
    vin,
    totalCurrentMa: totalCurrent * 1000,
    totalPowerMw: totalPower * 1000,
    waveforms,
    calculations,
    explanation,
    spiceNetlist,
    status: 'Success',
  };
};

/**
 * Full async simulator using real ngspice WASM (eecircuit-engine) when a validated netlist
 * is present, falling back to MNA component metrics for operating-point breakdown.
 */
export async function simulateCircuitAsync(circuit: CircuitModel) {
  if (!circuit || circuit.components.length === 0) return null;

  const baseResult = simulateCircuit(circuit);
  if (!circuit.netlist) {
    return baseResult;
  }

  try {
    const ng = await simulateNetlistWithNgspice(circuit.netlist);
    if (!ng.ok) {
      return {
        error: ng.errors.join(' | ') || 'ngspice WASM simulation failed.',
        status: 'Error',
      };
    }

    if (!baseResult || !('vout' in baseResult)) {
      return {
        vout: ng.vout,
        vin: ng.vin,
        netVoltages: ng.netVoltages,
        frequencyHz: ng.frequencyHz,
        waveforms: ng.waveforms,
        spiceNetlist: ng.spiceNetlist,
        totalCurrentMa: 0,
        totalPowerMw: 0,
        calculations: [],
        explanation: circuit.explanation || 'Simulated with ngspice WASM.',
        status: 'Success',
      };
    }

    return {
      ...baseResult,
      vin: ng.vin || baseResult.vin,
      vout: circuit.netlist.analysisType === 'ac' ? baseResult.vout : (ng.waveforms ? ng.vout : ng.vout || baseResult.vout),
      netVoltages: Object.keys(ng.netVoltages).length > 0 && circuit.netlist.analysisType !== 'ac'
        ? { ...baseResult.netVoltages, ...ng.netVoltages }
        : baseResult.netVoltages,
      frequencyHz: ng.frequencyHz ?? circuit.netlist.frequencyHz,
      waveforms: ng.waveforms ?? baseResult.waveforms,
      spiceNetlist: ng.spiceNetlist,
      status: 'Success',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      error: `SPICE simulation unavailable (${msg}).`,
      status: 'Error',
    };
  }
}
