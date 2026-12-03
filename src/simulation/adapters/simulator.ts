import type { CircuitModel } from '../../circuit/model/CircuitModel';
import type { CircuitCalculationRecord } from '../../database/types';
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

function buildWaveforms(circuit: CircuitModel, vin: number, vout: number) {
  const analysisType = circuit.analysisType || (circuit.components.some((c) => c.type === 'acSource') ? 'ac' : 'dc');
  const hasTimer555 = circuit.components.some((c) => c.type === 'timer555');
  const hasPulse = circuit.components.some((c) => c.type === 'pulseSource');
  const hasCap = circuit.components.some((c) => c.type.includes('capacitor'));
  const hasInd = circuit.components.some((c) => c.type === 'inductor');
  const hasBridge = circuit.components.some((c) => c.type === 'bridgeRectifier');
  const hasRectDiode = circuit.components.some((c) => c.type === 'rectifierDiode' || c.type === 'diode');
  const hasAc = circuit.components.some((c) => c.type === 'acSource');

  const points = 24;
  const labels: string[] = [];
  const vinData: number[] = [];
  const voutData: number[] = [];

  if (hasTimer555 || hasPulse) {
    const resistors = circuit.components.filter((c) => c.type.includes('resistor'));
    const caps = circuit.components.filter((c) => c.type.includes('capacitor'));
    const r1 = resistors[0]?.properties.resistance || 10000;
    const r2 = resistors[1]?.properties.resistance || r1;
    const cVal = caps[0]?.properties.capacitance || 1e-5;
    const freq = hasTimer555
      ? 1.44 / ((r1 + 2 * r2) * cVal)
      : Number(circuit.components.find((c) => c.type === 'pulseSource')?.properties.frequency) || 1000;
    const periodMs = Math.max(0.01, (1 / Math.max(0.1, freq)) * 1000);
    const duty = hasTimer555 ? (r1 + r2) / (r1 + 2 * r2) : 0.5;
    const vHigh = Math.max(vout, vin || 5);

    for (let i = 0; i <= points; i++) {
      const tMs = (i / points) * (periodMs * 2);
      labels.push(`${tMs.toFixed(periodMs < 1 ? 2 : 0)}ms`);
      vinData.push(Number(vin.toFixed(2)));
      const phase = (tMs % periodMs) / periodMs;
      voutData.push(phase < duty ? Number(vHigh.toFixed(2)) : 0);
    }
    return { labels, vinData, voutData, xLabel: 'Time (ms)' };
  }

  if (analysisType === 'ac' || hasAc) {
    const acComp = circuit.components.find((c) => c.type === 'acSource');
    const freq = Number(acComp?.properties.frequency) || 50;
    const periodMs = (1 / freq) * 1000;
    const ampIn = vin || Number(acComp?.properties.voltage) || 12;
    const ampOut = Math.abs(vout) > 0.05 ? vout : ampIn * 0.85;

    for (let i = 0; i <= points; i++) {
      const frac = i / points;
      const angle = frac * 2 * Math.PI * 2; // 2 cycles
      const tMs = frac * periodMs * 2;
      labels.push(`${tMs.toFixed(1)}ms`);
      const s = Math.sin(angle);
      const vinSample = ampIn * s;
      vinData.push(Number(vinSample.toFixed(2)));

      if (hasBridge) {
        const rect = Math.max(0, Math.abs(ampOut) * Math.abs(s));
        voutData.push(Number((hasCap ? Math.max(ampOut * 0.88, rect) : rect).toFixed(2)));
      } else if (hasRectDiode) {
        const rect = s > 0 ? ampOut * s : 0;
        voutData.push(Number((hasCap ? Math.max(ampOut * 0.82, rect) : rect).toFixed(2)));
      } else {
        voutData.push(Number((ampOut * s).toFixed(2)));
      }
    }
    return { labels, vinData, voutData, xLabel: 'Time (ms)' };
  }

  if (analysisType === 'transient' && (hasCap || hasInd)) {
    const rVal = circuit.components.find((c) => c.type.includes('resistor'))?.properties.resistance || 1000;
    const cVal = circuit.components.find((c) => c.type.includes('capacitor'))?.properties.capacitance || 1e-4;
    const lVal = circuit.components.find((c) => c.type === 'inductor')?.properties.inductance || 0.01;
    const tau = hasCap ? rVal * cVal : lVal / Math.max(1, rVal);
    const totalT = Math.max(0.001, 5 * tau);
    const targetV = Math.abs(vout) > 0.01 ? vout : vin;

    for (let i = 0; i <= points; i++) {
      const t = (i / points) * totalT;
      labels.push(totalT < 0.1 ? `${(t * 1000).toFixed(1)}ms` : `${t.toFixed(2)}s`);
      vinData.push(Number(vin.toFixed(2)));
      if (hasCap && hasInd) {
        // Underdamped RLC step response
        const omega = 1 / Math.sqrt(lVal * cVal);
        const alpha = rVal / (2 * lVal);
        const resp = targetV * (1 - Math.exp(-alpha * t) * Math.cos(omega * t));
        voutData.push(Number(resp.toFixed(2)));
      } else {
        const resp = targetV * (1 - Math.exp(-t / Math.max(1e-6, tau)));
        voutData.push(Number(resp.toFixed(2)));
      }
    }
    return { labels, vinData, voutData, xLabel: totalT < 0.1 ? 'Time (ms)' : 'Time (s)' };
  }

  // Steady-state DC
  for (let i = 0; i <= 10; i++) {
    labels.push(`${(i * 0.1).toFixed(1)}s`);
    vinData.push(Number(vin.toFixed(2)));
    voutData.push(Number(vout.toFixed(2)));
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

  if (resistors.length === 2 && leds.length === 0 && opamps.length === 0 && timers.length === 0) {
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

  if (timers.length > 0 && resistors.length >= 2 && caps.length > 0) {
    const r1 = Number(resistors[0].properties.resistance) || 10000;
    const r2 = Number(resistors[1].properties.resistance) || 47000;
    const cVal = Number(caps[0].properties.capacitance) || 1e-5;
    const freq = 1.44 / ((r1 + 2 * r2) * cVal);
    const duty = ((r1 + r2) / (r1 + 2 * r2)) * 100;
    calculations.push({
      formula: 'f = 1.44 / ((R1 + 2·R2) × C)',
      substituted: `1.44 / ((${formatResistance(r1)} + 2×${formatResistance(r2)}) × ${formatCapacitance(cVal)})`,
      result: `${freq.toFixed(2)} Hz (${duty.toFixed(1)}% duty)`,
    });
  }

  calculations.push({
    formula: 'P_total = Vin × I_total',
    substituted: `${vin.toFixed(2)} V × ${totalCurrentMa.toFixed(3)} mA`,
    result: `${totalPowerMw.toFixed(3)} mW`,
  });

  // Deduplicate identical formula entries
  const seen = new Set<string>();
  const uniqueCalcs = calculations.filter((c) => {
    if (seen.has(c.formula)) return false;
    seen.add(c.formula);
    return true;
  });

  const explanation =
    circuit.explanation ||
    `This ${circuit.name} circuit contains ${circuit.components.length} components and ${circuit.connections.length} wire connections. With an input of ${vin.toFixed(2)} V, the MNA solver computes an output of ${vout.toFixed(2)} V, drawing ${totalCurrentMa.toFixed(2)} mA (${totalPowerMw.toFixed(2)} mW total power).`;

  // Also add node-voltage summary into explanation if available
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

  // Choose primary output voltage smartly across common component types
  const opamp = circuit.components.find((c) => c.type === 'opamp' || c.type === 'comparator');
  const reg = circuit.components.find((c) =>
    ['regulator7805', 'regulator7812', 'lm317'].includes(c.type)
  );
  const timer = circuit.components.find((c) => c.type === 'timer555');
  const gate = circuit.components.find((c) =>
    ['andGate', 'orGate', 'notGate', 'nandGate', 'norGate', 'xorGate'].includes(c.type)
  );
  const bridge = circuit.components.find((c) => c.type === 'bridgeRectifier');
  const resistors = circuit.components.filter((c) => c.type.includes('resistor'));
  const led = circuit.components.find((c) => c.type === 'led');
  const zener = circuit.components.find((c) => c.type === 'zener');

  let vout = 0;
  if (opamp && results.components[opamp.id]) {
    vout = results.components[opamp.id].signedVoltage ?? results.components[opamp.id].voltageDrop;
  } else if (reg && results.components[reg.id]) {
    vout = results.components[reg.id].voltageDrop;
  } else if (timer && results.components[timer.id]) {
    vout = results.components[timer.id].voltageDrop;
  } else if (gate && results.components[gate.id]) {
    vout = results.components[gate.id].voltageDrop;
  } else if (zener && results.components[zener.id]) {
    vout = results.components[zener.id].voltageDrop;
  } else if (bridge && results.components[bridge.id]) {
    vout = results.components[bridge.id].voltageDrop;
  } else if (resistors.length > 0 && results.components[resistors[resistors.length - 1].id]) {
    vout = results.components[resistors[resistors.length - 1].id].voltageDrop;
  } else if (led && results.components[led.id]) {
    vout = results.components[led.id].voltageDrop;
  } else if (circuit.components.length > 1) {
    const nonSource = circuit.components.find(
      (c) => !['dcSource', 'battery', 'acSource', 'pulseSource', 'ground'].includes(c.type)
    );
    if (nonSource && results.components[nonSource.id]) {
      vout = results.components[nonSource.id].voltageDrop || 0;
    }
  }

  const sources = circuit.components.filter((c) =>
    ['dcSource', 'battery', 'acSource', 'pulseSource', 'currentSource'].includes(c.type)
  );
  const vin =
    sources.length > 0
      ? Math.max(...sources.map((s) => Number(s.properties.voltage ?? 0)))
      : 0;

  let totalCurrent = 0;
  let totalPower = 0;
  sources.forEach((src) => {
    if (results.components[src.id]) {
      totalCurrent += results.components[src.id].current;
      totalPower += results.components[src.id].power;
    }
  });

  const waveforms = buildWaveforms(circuit, vin, vout);
  const { calculations, explanation } = buildCalculationsAndExplanation(
    circuit,
    results,
    vin,
    vout,
    totalCurrent * 1000,
    totalPower * 1000
  );

  return {
    ...results,
    vout,
    vin,
    totalCurrentMa: totalCurrent * 1000,
    totalPowerMw: totalPower * 1000,
    waveforms,
    calculations,
    explanation,
    status: 'Success',
  };
};
