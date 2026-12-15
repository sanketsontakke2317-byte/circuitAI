import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateCircuitNetlist } from '../src/circuit/erc/validateNetlist';
import { snapToStandardValue } from '../src/circuit/calc/standardValues';
import type { CircuitNetlist } from '../src/circuit/schema/circuitSchema';

export interface SampleCircuitEntry {
  id: string;
  category:
    | 'LED & Indicators'
    | 'Voltage Dividers'
    | 'RC & RL Filters'
    | 'RLC Resonance'
    | 'Transistor & MOSFET'
    | 'Op-Amp Amplifiers'
    | '555 Timers'
    | 'Power & Regulators'
    | 'Rectifiers'
    | 'Digital Logic'
    | 'Resistor Networks';
  title: string;
  prompt: string;
  netlist: CircuitNetlist;
}

function formatResistance(ohms: number): { value: string; unit: 'ohm' | 'kohm' | 'Mohm' } {
  if (ohms >= 1e6) return { value: String(Number((ohms / 1e6).toFixed(2))), unit: 'Mohm' };
  if (ohms >= 1e3) return { value: String(Number((ohms / 1e3).toFixed(2))), unit: 'kohm' };
  return { value: String(Number(ohms.toFixed(1))), unit: 'ohm' };
}

function formatCap(farads: number): { value: string; unit: 'pF' | 'nF' | 'uF' } {
  if (farads >= 1e-6) return { value: String(Number((farads * 1e6).toFixed(2))), unit: 'uF' };
  if (farads >= 1e-9) return { value: String(Number((farads * 1e9).toFixed(2))), unit: 'nF' };
  return { value: String(Number((farads * 1e12).toFixed(1))), unit: 'pF' };
}

function formatInd(henries: number): { value: string; unit: 'uH' | 'mH' | 'H' } {
  if (henries >= 1) return { value: String(Number(henries.toFixed(2))), unit: 'H' };
  if (henries >= 1e-3) return { value: String(Number((henries * 1e3).toFixed(2))), unit: 'mH' };
  return { value: String(Number((henries * 1e6).toFixed(1))), unit: 'uH' };
}

const samples: SampleCircuitEntry[] = [];
let seq = 1;

function addSample(
  category: SampleCircuitEntry['category'],
  title: string,
  prompt: string,
  netlist: CircuitNetlist
) {
  const erc = validateCircuitNetlist(netlist, { prompt });
  if (!erc.valid) {
    throw new Error(`Sample "${title}" failed ERC: ${erc.errors.map((e) => e.message).join(' | ')}`);
  }
  samples.push({
    id: `sample_${String(seq++).padStart(3, '0')}`,
    category,
    title,
    prompt,
    netlist,
  });
}

// 1. LED & Indicators (60 circuits): supply x color x target current
const ledSupplies = [3.3, 5, 6, 9, 12, 15, 24];
const ledColors = [
  { name: 'Red', vf: 2.0 },
  { name: 'Green', vf: 2.2 },
  { name: 'Yellow', vf: 2.1 },
  { name: 'Blue', vf: 3.1 },
  { name: 'White', vf: 3.2 },
];
const ledCurrentsMa = [10, 15, 20];
for (const vs of ledSupplies) {
  for (const col of ledColors) {
    for (const imA of ledCurrentsMa) {
      if (samples.length >= 60) break;
      if (vs <= col.vf + 0.5) continue;
      const rawR = (vs - col.vf) / (imA / 1000);
      const snapped = snapToStandardValue(rawR, 'E24', 'up');
      const rFmt = formatResistance(snapped.standardValue);
      addSample(
        'LED & Indicators',
        `${vs}V ${col.name} LED (${imA}mA)`,
        `Design a ${col.name.toLowerCase()} LED circuit with ${vs}V supply at ${imA}mA`,
        {
          name: `${vs}V ${col.name} LED Circuit`,
          analysisType: 'dc',
          components: [
            { id: 'V1', type: vs === 9 ? 'battery' : 'dc_source', value: String(vs), unit: 'V' },
            { id: 'R1', type: 'resistor', value: rFmt.value, unit: rFmt.unit },
            { id: 'D1', type: 'led', value: String(col.vf), unit: 'V' },
            { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
          ],
          nets: [
            { name: 'N1', connections: ['V1.positive', 'R1.pin1'] },
            { name: 'N2', connections: ['R1.pin2', 'D1.anode'] },
            { name: 'GND', connections: ['V1.negative', 'D1.cathode', 'GND1.gnd'] },
          ],
          ground: 'GND',
          formulas: [`R = (${vs}V - ${col.vf}V) / ${imA}mA = ${rawR.toFixed(1)} ohm -> ${rFmt.value}${rFmt.unit}`],
          explanation: `${vs}V supply drives a ${col.name.toLowerCase()} LED (Vf=${col.vf}V) at ~${imA}mA through ${rFmt.value}${rFmt.unit}.`,
        }
      );
    }
  }
}

// 2. Voltage Dividers (60 circuits): Vin x Vout pairs
const divPairs: Array<[number, number]> = [
  [5, 3.3], [5, 2.5], [5, 1.8], [5, 1.2], [5, 1.0],
  [9, 5.0], [9, 3.3], [9, 4.5], [9, 2.5], [9, 1.5],
  [12, 5.0], [12, 3.3], [12, 6.0], [12, 9.0], [12, 4.0], [12, 2.5], [12, 1.8],
  [15, 5.0], [15, 10.0], [15, 3.3], [15, 7.5], [15, 12.0],
  [24, 12.0], [24, 5.0], [24, 3.3], [24, 10.0], [24, 15.0], [24, 6.0],
  [3.3, 1.8], [3.3, 1.2],
];
const divBaseR2 = [4700, 10000];
for (const [vin, vout] of divPairs) {
  for (const r2Base of divBaseR2) {
    const r1Raw = r2Base * (vin / vout - 1);
    const r1Snap = snapToStandardValue(r1Raw, 'E24', 'nearest').standardValue;
    const r1Fmt = formatResistance(r1Snap);
    const r2Fmt = formatResistance(r2Base);
    addSample(
      'Voltage Dividers',
      `${vin}V to ${vout}V Divider (R2=${r2Fmt.value}${r2Fmt.unit})`,
      `Voltage divider ${vin}V to ${vout}V using R2=${r2Fmt.value}${r2Fmt.unit}`,
      {
        name: `${vin}V to ${vout}V Voltage Divider`,
        analysisType: 'dc',
        components: [
          { id: 'V1', type: 'dc_source', value: String(vin), unit: 'V' },
          { id: 'R1', type: 'resistor', value: r1Fmt.value, unit: r1Fmt.unit },
          { id: 'R2', type: 'resistor', value: r2Fmt.value, unit: r2Fmt.unit },
          { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
        ],
        nets: [
          { name: 'VIN', connections: ['V1.positive', 'R1.pin1'] },
          { name: 'VOUT', connections: ['R1.pin2', 'R2.pin1'] },
          { name: 'GND', connections: ['V1.negative', 'R2.pin2', 'GND1.gnd'] },
        ],
        ground: 'GND',
        formulas: [`Vout = ${vin}V * ${r2Fmt.value}${r2Fmt.unit} / (${r1Fmt.value}${r1Fmt.unit} + ${r2Fmt.value}${r2Fmt.unit})`],
        explanation: `Resistive divider scaling ${vin}V down to ~${vout}V.`,
      }
    );
  }
}

// 3. RC Low-Pass, RC High-Pass & RL Filters (90 circuits)
const filterFreqs = [50, 100, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000];
const filterCaps = [1e-9, 10e-9, 100e-9];
for (const fc of filterFreqs) {
  for (const cVal of filterCaps) {
    const rRaw = 1 / (2 * Math.PI * fc * cVal);
    const rSnap = snapToStandardValue(Math.max(10, Math.min(1e6, rRaw)), 'E24', 'nearest').standardValue;
    const rFmt = formatResistance(rSnap);
    const cFmt = formatCap(cVal);
    addSample(
      'RC & RL Filters',
      `RC Low-Pass ${fc}Hz (C=${cFmt.value}${cFmt.unit})`,
      `RC low-pass filter at ${fc}Hz with ${cFmt.value}${cFmt.unit}`,
      {
        name: `${fc}Hz RC Low-Pass Filter`,
        analysisType: 'ac',
        frequencyHz: fc,
        components: [
          { id: 'V1', type: 'ac_source', value: '5', unit: 'V', frequencyHz: fc },
          { id: 'R1', type: 'resistor', value: rFmt.value, unit: rFmt.unit },
          { id: 'C1', type: 'capacitor', value: cFmt.value, unit: cFmt.unit },
          { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
        ],
        nets: [
          { name: 'VIN', connections: ['V1.positive', 'R1.pin1'] },
          { name: 'VOUT', connections: ['R1.pin2', 'C1.pin1'] },
          { name: 'GND', connections: ['V1.negative', 'C1.pin2', 'GND1.gnd'] },
        ],
        ground: 'GND',
        formulas: [`fc = 1 / (2*pi*R*C) ≈ ${fc} Hz`],
        explanation: `First-order RC low-pass filter with cutoff near ${fc} Hz.`,
      }
    );

    addSample(
      'RC & RL Filters',
      `RC High-Pass ${fc}Hz (C=${cFmt.value}${cFmt.unit})`,
      `RC high-pass filter at ${fc}Hz with ${cFmt.value}${cFmt.unit}`,
      {
        name: `${fc}Hz RC High-Pass Filter`,
        analysisType: 'ac',
        frequencyHz: fc,
        components: [
          { id: 'V1', type: 'ac_source', value: '5', unit: 'V', frequencyHz: fc },
          { id: 'C1', type: 'capacitor', value: cFmt.value, unit: cFmt.unit },
          { id: 'R1', type: 'resistor', value: rFmt.value, unit: rFmt.unit },
          { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
        ],
        nets: [
          { name: 'VIN', connections: ['V1.positive', 'C1.pin1'] },
          { name: 'VOUT', connections: ['C1.pin2', 'R1.pin1'] },
          { name: 'GND', connections: ['V1.negative', 'R1.pin2', 'GND1.gnd'] },
        ],
        ground: 'GND',
        formulas: [`fc = 1 / (2*pi*R*C) ≈ ${fc} Hz`],
        explanation: `First-order RC high-pass filter with cutoff near ${fc} Hz.`,
      }
    );
  }
}

for (const fc of filterFreqs) {
  for (const lVal of [1e-3, 10e-3, 100e-3]) {
    const rRaw = 2 * Math.PI * fc * lVal;
    const rSnap = snapToStandardValue(Math.max(10, Math.min(100000, rRaw)), 'E24', 'nearest').standardValue;
    const rFmt = formatResistance(rSnap);
    const lFmt = formatInd(lVal);
    addSample(
      'RC & RL Filters',
      `RL Low-Pass ${fc}Hz (L=${lFmt.value}${lFmt.unit})`,
      `RL low-pass circuit at ${fc}Hz with ${lFmt.value}${lFmt.unit}`,
      {
        name: `${fc}Hz RL Low-Pass Circuit`,
        analysisType: 'ac',
        frequencyHz: fc,
        components: [
          { id: 'V1', type: 'ac_source', value: '5', unit: 'V', frequencyHz: fc },
          { id: 'L1', type: 'inductor', value: lFmt.value, unit: lFmt.unit },
          { id: 'R1', type: 'resistor', value: rFmt.value, unit: rFmt.unit },
          { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
        ],
        nets: [
          { name: 'VIN', connections: ['V1.positive', 'L1.pin1'] },
          { name: 'VOUT', connections: ['L1.pin2', 'R1.pin1'] },
          { name: 'GND', connections: ['V1.negative', 'R1.pin2', 'GND1.gnd'] },
        ],
        ground: 'GND',
        formulas: [`fc = R / (2*pi*L) ≈ ${fc} Hz`],
        explanation: `Series RL low-pass filter at ${fc} Hz.`,
      }
    );
  }
}

// 4. RLC Resonance (30 circuits)
const rlcFreqs = [500, 1000, 2000, 5000, 10000, 20000];
const rlcCaps = [10e-9, 47e-9, 100e-9, 470e-9, 1e-6];
for (const f0 of rlcFreqs) {
  for (const cVal of rlcCaps) {
    const lRaw = 1 / ((2 * Math.PI * f0) ** 2 * cVal);
    const lFmt = formatInd(Math.max(1e-6, Math.min(10, lRaw)));
    const cFmt = formatCap(cVal);
    addSample(
      'RLC Resonance',
      `Series RLC ${f0}Hz (C=${cFmt.value}${cFmt.unit})`,
      `Series RLC resonant circuit at ${f0}Hz using ${cFmt.value}${cFmt.unit}`,
      {
        name: `${f0}Hz Series RLC Resonant Circuit`,
        analysisType: 'ac',
        frequencyHz: f0,
        components: [
          { id: 'V1', type: 'ac_source', value: '5', unit: 'V', frequencyHz: f0 },
          { id: 'R1', type: 'resistor', value: '100', unit: 'ohm' },
          { id: 'L1', type: 'inductor', value: lFmt.value, unit: lFmt.unit },
          { id: 'C1', type: 'capacitor', value: cFmt.value, unit: cFmt.unit },
          { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
        ],
        nets: [
          { name: 'VIN', connections: ['V1.positive', 'R1.pin1'] },
          { name: 'N1', connections: ['R1.pin2', 'L1.pin1'] },
          { name: 'VOUT', connections: ['L1.pin2', 'C1.pin1'] },
          { name: 'GND', connections: ['V1.negative', 'C1.pin2', 'GND1.gnd'] },
        ],
        ground: 'GND',
        formulas: [`f0 = 1 / (2*pi*sqrt(L*C)) ≈ ${f0} Hz`],
        explanation: `Series RLC band-pass/resonant circuit tuned to ${f0} Hz.`,
      }
    );
  }
}

// 5. Transistor & MOSFET Switches (50 circuits)
for (const vcc of [5, 9, 12, 15, 24]) {
  for (const rc of [220, 470, 1000, 2200, 4700]) {
    const rcFmt = formatResistance(rc);
    addSample(
      'Transistor & MOSFET',
      `NPN Switch (${vcc}V, RC=${rcFmt.value}${rcFmt.unit})`,
      `NPN transistor switch with ${vcc}V supply and ${rcFmt.value}${rcFmt.unit} load`,
      {
        name: `${vcc}V NPN Transistor Switch`,
        analysisType: 'dc',
        components: [
          { id: 'V1', type: 'dc_source', value: String(vcc), unit: 'V' },
          { id: 'RB', type: 'resistor', value: '10', unit: 'kohm' },
          { id: 'RC', type: 'resistor', value: rcFmt.value, unit: rcFmt.unit },
          { id: 'Q1', type: 'npn', value: '150', unit: 'beta' },
          { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
        ],
        nets: [
          { name: 'VCC', connections: ['V1.positive', 'RB.pin1', 'RC.pin1'] },
          { name: 'VB', connections: ['RB.pin2', 'Q1.base'] },
          { name: 'VOUT', connections: ['RC.pin2', 'Q1.collector'] },
          { name: 'GND', connections: ['V1.negative', 'Q1.emitter', 'GND1.gnd'] },
        ],
        ground: 'GND',
        formulas: [`Ib = (${vcc}-0.7)/10k, Ic_sat ≈ ${vcc}/${rc}`],
        explanation: `Low-side NPN switch operating from ${vcc}V with ${rcFmt.value}${rcFmt.unit} collector load.`,
      }
    );

    addSample(
      'Transistor & MOSFET',
      `NMOS Switch (${vcc}V, RD=${rcFmt.value}${rcFmt.unit})`,
      `NMOS FET switch with ${vcc}V supply and ${rcFmt.value}${rcFmt.unit} drain load`,
      {
        name: `${vcc}V NMOS Low-Side Switch`,
        analysisType: 'dc',
        components: [
          { id: 'V1', type: 'dc_source', value: String(vcc), unit: 'V' },
          { id: 'RG', type: 'resistor', value: '10', unit: 'kohm' },
          { id: 'RD', type: 'resistor', value: rcFmt.value, unit: rcFmt.unit },
          { id: 'M1', type: 'nmos', value: '2.0', unit: 'V' },
          { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
        ],
        nets: [
          { name: 'VCC', connections: ['V1.positive', 'RG.pin1', 'RD.pin1'] },
          { name: 'VG', connections: ['RG.pin2', 'M1.gate'] },
          { name: 'VOUT', connections: ['RD.pin2', 'M1.drain'] },
          { name: 'GND', connections: ['V1.negative', 'M1.source', 'GND1.gnd'] },
        ],
        ground: 'GND',
        formulas: [`Vgs = ${vcc}V > Vth (2.0V)`],
        explanation: `N-channel MOSFET low-side switch driving ${rcFmt.value}${rcFmt.unit} from ${vcc}V.`,
      }
    );
  }
}

// 6. Op-Amp Amplifiers (50 circuits): inverting & non-inverting across gains & Vin
const opGains = [2, 3, 5, 10, 15, 20, 22, 33, 47, 100];
const opVins = [0.1, 0.25, 0.5];
for (const gain of opGains) {
  for (const vin of opVins) {
    const rfFmt = formatResistance(gain * 1000);
    addSample(
      'Op-Amp Amplifiers',
      `Inverting Op-Amp (Gain -${gain}, Vin=${vin}V)`,
      `Inverting op-amp with gain of ${gain} and ${vin}V input`,
      {
        name: `Inverting Op-Amp (Gain -${gain})`,
        analysisType: 'dc',
        components: [
          { id: 'V1', type: 'dc_source', value: String(vin), unit: 'V' },
          { id: 'RIN', type: 'resistor', value: '1', unit: 'kohm' },
          { id: 'RF', type: 'resistor', value: rfFmt.value, unit: rfFmt.unit },
          { id: 'U1', type: 'opamp', value: '100000', unit: 'gain' },
          { id: 'RL', type: 'resistor', value: '10', unit: 'kohm' },
          { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
        ],
        nets: [
          { name: 'VIN', connections: ['V1.positive', 'RIN.pin1'] },
          { name: 'V_INV', connections: ['RIN.pin2', 'RF.pin1', 'U1.inverting'] },
          { name: 'VOUT', connections: ['U1.output', 'RF.pin2', 'RL.pin1'] },
          { name: 'GND', connections: ['V1.negative', 'U1.non_inverting', 'RL.pin2', 'GND1.gnd'] },
        ],
        ground: 'GND',
        formulas: [`Av = -Rf/Rin = -${gain}, Vout = -${(gain * vin).toFixed(2)}V`],
        explanation: `Inverting amplifier with closed-loop gain -${gain}.`,
      }
    );
  }
}
for (const gain of [2, 3, 4, 5, 6, 8, 10, 11, 16, 21]) {
  for (const vin of [0.5, 1.0]) {
    const rfFmt = formatResistance((gain - 1) * 1000);
    addSample(
      'Op-Amp Amplifiers',
      `Non-Inverting Op-Amp (Gain +${gain}, Vin=${vin}V)`,
      `Non-inverting op-amp amplifier with gain of ${gain} and ${vin}V input`,
      {
        name: `Non-Inverting Op-Amp (Gain +${gain})`,
        analysisType: 'dc',
        components: [
          { id: 'V1', type: 'dc_source', value: String(vin), unit: 'V' },
          { id: 'R1', type: 'resistor', value: '1', unit: 'kohm' },
          { id: 'RF', type: 'resistor', value: rfFmt.value, unit: rfFmt.unit },
          { id: 'U1', type: 'opamp', value: '100000', unit: 'gain' },
          { id: 'RL', type: 'resistor', value: '10', unit: 'kohm' },
          { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
        ],
        nets: [
          { name: 'VIN', connections: ['V1.positive', 'U1.non_inverting'] },
          { name: 'V_INV', connections: ['R1.pin1', 'RF.pin1', 'U1.inverting'] },
          { name: 'VOUT', connections: ['U1.output', 'RF.pin2', 'RL.pin1'] },
          { name: 'GND', connections: ['V1.negative', 'R1.pin2', 'RL.pin2', 'GND1.gnd'] },
        ],
        ground: 'GND',
        formulas: [`Av = 1 + Rf/R1 = ${gain}, Vout = ${(gain * vin).toFixed(2)}V`],
        explanation: `Non-inverting op-amp amplifier with gain +${gain}.`,
      }
    );
  }
}

// 7. 555 Timer Astable Oscillators (40 circuits)
const timerConfigs: Array<[number, number, number, number]> = [
  [10e3, 47e3, 10e-6, 5],
  [10e3, 100e3, 10e-6, 5],
  [4.7e3, 47e3, 10e-6, 9],
  [10e3, 10e3, 47e-6, 5],
  [1e3, 10e3, 10e-6, 5],
  [10e3, 47e3, 1e-6, 5],
  [4.7e3, 22e3, 1e-6, 9],
  [10e3, 68e3, 100e-9, 5],
  [1e3, 6.8e3, 100e-9, 5],
  [10e3, 47e3, 100e-9, 12],
  [2.2e3, 10e3, 100e-9, 5],
  [4.7e3, 33e3, 10e-9, 5],
  [1e3, 4.7e3, 10e-9, 5],
  [10e3, 15e3, 10e-9, 9],
  [1e3, 2.2e3, 10e-9, 5],
  [10e3, 47e3, 22e-6, 5],
  [10e3, 22e3, 4.7e-6, 5],
  [4.7e3, 10e3, 2.2e-6, 9],
  [10e3, 33e3, 470e-9, 5],
  [1e3, 4.7e3, 47e-9, 5],
];
for (const [r1, r2, c1, vcc] of timerConfigs) {
  for (const rl of [470, 1000]) {
    const f = Number((1.44 / ((r1 + 2 * r2) * c1)).toFixed(2));
    const r1Fmt = formatResistance(r1);
    const r2Fmt = formatResistance(r2);
    const c1Fmt = formatCap(c1);
    const rlFmt = formatResistance(rl);
    addSample(
      '555 Timers',
      `555 Astable ${f}Hz (${vcc}V)`,
      `555 astable oscillator at ${f}Hz with ${vcc}V supply and ${rlFmt.value}${rlFmt.unit} load`,
      {
        name: `555 Astable Oscillator (${f} Hz)`,
        analysisType: 'transient',
        frequencyHz: f,
        components: [
          { id: 'V1', type: 'dc_source', value: String(vcc), unit: 'V' },
          { id: 'R1', type: 'resistor', value: r1Fmt.value, unit: r1Fmt.unit },
          { id: 'R2', type: 'resistor', value: r2Fmt.value, unit: r2Fmt.unit },
          { id: 'C1', type: 'capacitor', value: c1Fmt.value, unit: c1Fmt.unit },
          { id: 'C_CTRL', type: 'capacitor', value: '10', unit: 'nF' },
          { id: 'U1', type: 'timer555', value: String(vcc), unit: 'V' },
          { id: 'RL', type: 'resistor', value: rlFmt.value, unit: rlFmt.unit },
          { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
        ],
        nets: [
          { name: 'VCC', connections: ['V1.positive', 'R1.pin1', 'U1.vcc', 'U1.reset'] },
          { name: 'DISCH', connections: ['R1.pin2', 'R2.pin1', 'U1.disch'] },
          { name: 'TIMING', connections: ['R2.pin2', 'C1.pin1', 'U1.thresh', 'U1.trig'] },
          { name: 'CTRL_N', connections: ['U1.ctrl', 'C_CTRL.pin1'] },
          { name: 'VOUT', connections: ['U1.out', 'RL.pin1'] },
          { name: 'GND', connections: ['V1.negative', 'C1.pin2', 'C_CTRL.pin2', 'U1.gnd', 'RL.pin2', 'GND1.gnd'] },
        ],
        ground: 'GND',
        formulas: [`f = 1.44 / ((R1 + 2*R2)*C1) = ${f} Hz`],
        explanation: `555 timer astable oscillator with R1=${r1Fmt.value}${r1Fmt.unit}, R2=${r2Fmt.value}${r2Fmt.unit}, C1=${c1Fmt.value}${c1Fmt.unit}.`,
      }
    );
  }
}

// 8. Power & Regulators (30 circuits: 7805 + Zener)
for (const vin of [8, 9, 12, 15, 18, 24]) {
  for (const rl of [220, 470, 1000]) {
    const rlFmt = formatResistance(rl);
    addSample(
      'Power & Regulators',
      `7805 5V Regulator (Vin=${vin}V, RL=${rlFmt.value}${rlFmt.unit})`,
      `7805 5V regulator from ${vin}V with ${rlFmt.value}${rlFmt.unit} load`,
      {
        name: `7805 5V Regulator (${vin}V In)`,
        analysisType: 'dc',
        components: [
          { id: 'V1', type: 'dc_source', value: String(vin), unit: 'V' },
          { id: 'CIN', type: 'capacitor', value: '330', unit: 'nF' },
          { id: 'U1', type: 'regulator7805', value: '5', unit: 'V' },
          { id: 'COUT', type: 'capacitor', value: '100', unit: 'nF' },
          { id: 'RL', type: 'resistor', value: rlFmt.value, unit: rlFmt.unit },
          { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
        ],
        nets: [
          { name: 'VIN', connections: ['V1.positive', 'CIN.pin1', 'U1.in'] },
          { name: 'VOUT', connections: ['U1.out', 'COUT.pin1', 'RL.pin1'] },
          { name: 'GND', connections: ['V1.negative', 'CIN.pin2', 'U1.gnd', 'COUT.pin2', 'RL.pin2', 'GND1.gnd'] },
        ],
        ground: 'GND',
        formulas: [`Vout = 5.00 V (Vin=${vin}V >= 7V)`],
        explanation: `7805 linear 5V regulator powered from ${vin}V with decoupling capacitors.`,
      }
    );
  }
}
for (const vz of [3.3, 4.7, 5.1, 6.2, 9.1, 12.0]) {
  for (const vin of [15, 24]) {
    const rsFmt = formatResistance(snapToStandardValue((vin - vz) / 0.02, 'E24', 'up').standardValue);
    addSample(
      'Power & Regulators',
      `${vz}V Zener Shunt (Vin=${vin}V)`,
      `${vz}V Zener diode shunt regulator from ${vin}V supply`,
      {
        name: `${vz}V Zener Regulator`,
        analysisType: 'dc',
        components: [
          { id: 'V1', type: 'dc_source', value: String(vin), unit: 'V' },
          { id: 'RS', type: 'resistor', value: rsFmt.value, unit: rsFmt.unit },
          { id: 'DZ1', type: 'zener', value: String(vz), unit: 'V' },
          { id: 'RL', type: 'resistor', value: '1', unit: 'kohm' },
          { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
        ],
        nets: [
          { name: 'VIN', connections: ['V1.positive', 'RS.pin1'] },
          { name: 'VOUT', connections: ['RS.pin2', 'DZ1.cathode', 'RL.pin1'] },
          { name: 'GND', connections: ['V1.negative', 'DZ1.anode', 'RL.pin2', 'GND1.gnd'] },
        ],
        ground: 'GND',
        formulas: [`Vout ≈ ${vz}V`],
        explanation: `${vz}V Zener shunt regulator powered from ${vin}V.`,
      }
    );
  }
}

// 9. Rectifiers (20 circuits: Half-Wave & Full-Wave Bridge)
for (const vac of [6, 9, 12, 15, 24]) {
  for (const rl of [470, 1000]) {
    const rlFmt = formatResistance(rl);
    addSample(
      'Rectifiers',
      `Half-Wave Rectifier (${vac}V AC, RL=${rlFmt.value}${rlFmt.unit})`,
      `Half-wave rectifier with ${vac}V AC and ${rlFmt.value}${rlFmt.unit} load`,
      {
        name: `${vac}V Half-Wave Rectifier`,
        analysisType: 'transient',
        frequencyHz: 50,
        components: [
          { id: 'V1', type: 'ac_source', value: String(vac), unit: 'V', frequencyHz: 50 },
          { id: 'D1', type: 'diode', value: '0.7', unit: 'V' },
          { id: 'RL', type: 'resistor', value: rlFmt.value, unit: rlFmt.unit },
          { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
        ],
        nets: [
          { name: 'VIN', connections: ['V1.positive', 'D1.anode'] },
          { name: 'VOUT', connections: ['D1.cathode', 'RL.pin1'] },
          { name: 'GND', connections: ['V1.negative', 'RL.pin2', 'GND1.gnd'] },
        ],
        ground: 'GND',
        formulas: [`Vpeak_out = ${vac} - 0.7 = ${(vac - 0.7).toFixed(1)}V`],
        explanation: `Half-wave diode rectifier on ${vac}V AC.`,
      }
    );
    addSample(
      'Rectifiers',
      `Full-Wave Bridge (${vac}V AC, RL=${rlFmt.value}${rlFmt.unit})`,
      `Full-wave bridge rectifier with ${vac}V AC and ${rlFmt.value}${rlFmt.unit} load`,
      {
        name: `${vac}V Full-Wave Bridge Rectifier`,
        analysisType: 'transient',
        frequencyHz: 50,
        components: [
          { id: 'V1', type: 'ac_source', value: String(vac), unit: 'V', frequencyHz: 50 },
          { id: 'D1', type: 'diode', value: '0.7', unit: 'V' },
          { id: 'D2', type: 'diode', value: '0.7', unit: 'V' },
          { id: 'D3', type: 'diode', value: '0.7', unit: 'V' },
          { id: 'D4', type: 'diode', value: '0.7', unit: 'V' },
          { id: 'RL', type: 'resistor', value: rlFmt.value, unit: rlFmt.unit },
          { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
        ],
        nets: [
          { name: 'AC_HI', connections: ['V1.positive', 'D1.anode', 'D3.cathode'] },
          { name: 'AC_LO', connections: ['V1.negative', 'D2.anode', 'D4.cathode'] },
          { name: 'VOUT', connections: ['D1.cathode', 'D2.cathode', 'RL.pin1'] },
          { name: 'GND', connections: ['D3.anode', 'D4.anode', 'RL.pin2', 'GND1.gnd'] },
        ],
        ground: 'GND',
        formulas: [`Vpeak_out = ${vac} - 1.4 = ${(vac - 1.4).toFixed(1)}V`],
        explanation: `Full-wave 4-diode bridge rectifier on ${vac}V AC.`,
      }
    );
  }
}

// 10. Digital Logic Gates (30 circuits)
const gateTypes = ['and_gate', 'or_gate', 'nand_gate', 'nor_gate', 'xor_gate', 'not_gate'] as const;
for (const gt of gateTypes) {
  for (const vcc of [3.3, 5]) {
    for (const rl of [470, 1000]) {
      const isNot = gt === 'not_gate';
      const rlFmt = formatResistance(rl);
      addSample(
        'Digital Logic',
        `${gt.replace('_gate', '').toUpperCase()} Gate (${vcc}V, RL=${rlFmt.value}${rlFmt.unit})`,
        `${vcc}V ${gt.replace('_', ' ')} logic circuit with ${rlFmt.value}${rlFmt.unit} load`,
        {
          name: `${vcc}V ${gt.replace('_gate', '').toUpperCase()} Gate`,
          analysisType: 'dc',
          components: [
            { id: 'V1', type: 'dc_source', value: String(vcc), unit: 'V' },
            { id: 'R1', type: 'resistor', value: '10', unit: 'kohm' },
            ...(isNot ? [] : [{ id: 'R2', type: 'resistor' as const, value: '10', unit: 'kohm' }]),
            { id: 'U1', type: gt, value: String(vcc), unit: 'V' },
            { id: 'RL', type: 'resistor', value: rlFmt.value, unit: rlFmt.unit },
            { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
          ],
          nets: [
            { name: 'VCC', connections: ['V1.positive', 'R1.pin1', ...(isNot ? [] : ['R2.pin1']), 'U1.vcc'] },
            ...(isNot
              ? [{ name: 'IN_A', connections: ['R1.pin2', 'U1.in'] }]
              : [
                  { name: 'IN_A', connections: ['R1.pin2', 'U1.in1'] },
                  { name: 'IN_B', connections: ['R2.pin2', 'U1.in2'] },
                ]),
            { name: 'VOUT', connections: ['U1.out', 'RL.pin1'] },
            { name: 'GND', connections: ['V1.negative', 'U1.gnd', 'RL.pin2', 'GND1.gnd'] },
          ],
          ground: 'GND',
          formulas: [`Voh ≈ ${vcc}V`],
          explanation: `${vcc}V CMOS ${gt.replace('_gate', '').toUpperCase()} logic gate with pull-up inputs.`,
        }
      );
    }
  }
}

// 11. Resistor Networks (fill remaining up to exact 500)
const netResValues = [100, 220, 330, 470, 680, 1000, 2200, 4700, 10000, 22000];
for (const vin of [5, 9, 12, 15, 24]) {
  for (const r1 of netResValues) {
    for (const r2 of netResValues) {
      if (samples.length >= 500) break;
      const r1Fmt = formatResistance(r1);
      const r2Fmt = formatResistance(r2);
      addSample(
        'Resistor Networks',
        `Series-Parallel ${r1Fmt.value}${r1Fmt.unit} + 2×${r2Fmt.value}${r2Fmt.unit} (${vin}V)`,
        `Series-parallel resistor network ${r1Fmt.value}${r1Fmt.unit} in series with two ${r2Fmt.value}${r2Fmt.unit} at ${vin}V`,
        {
          name: `Series-Parallel Network (${vin}V)`,
          analysisType: 'dc',
          components: [
            { id: 'V1', type: 'dc_source', value: String(vin), unit: 'V' },
            { id: 'R1', type: 'resistor', value: r1Fmt.value, unit: r1Fmt.unit },
            { id: 'R2', type: 'resistor', value: r2Fmt.value, unit: r2Fmt.unit },
            { id: 'R3', type: 'resistor', value: r2Fmt.value, unit: r2Fmt.unit },
            { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
          ],
          nets: [
            { name: 'VIN', connections: ['V1.positive', 'R1.pin1'] },
            { name: 'VOUT', connections: ['R1.pin2', 'R2.pin1', 'R3.pin1'] },
            { name: 'GND', connections: ['V1.negative', 'R2.pin2', 'R3.pin2', 'GND1.gnd'] },
          ],
          ground: 'GND',
          formulas: [`Req = R1 + (R2 || R3) = ${r1} + ${r2 / 2} ohm`],
          explanation: `Series-parallel resistor divider on ${vin}V.`,
        }
      );
    }
    if (samples.length >= 500) break;
  }
  if (samples.length >= 500) break;
}

const outPath = resolve(process.cwd(), 'src/database/sampleCircuits500.json');
writeFileSync(outPath, JSON.stringify(samples, null, 2), 'utf-8');
console.log(`Generated ${samples.length} validated sample circuits -> ${outPath}`);
