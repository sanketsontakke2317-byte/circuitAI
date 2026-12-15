import { describe, expect, it } from 'vitest';
import { generateValidatedCircuit } from '../server/generateCircuit';
import { layoutNetlistToCircuitModel } from '../src/circuit/layout/autoLayout';
import { validateCircuitNetlist } from '../src/circuit/erc/validateNetlist';
import { simulateCircuit } from '../src/simulation/adapters/simulator';
import { netlistToSpice } from '../src/simulation/spice/netlistExport';

function assertSuccessSim(sim: ReturnType<typeof simulateCircuit>) {
  expect(sim).not.toBeNull();
  expect(sim?.status).toBe('Success');
  if (!sim || !('vout' in sim)) {
    throw new Error(`Expected successful simulation, got: ${JSON.stringify(sim)}`);
  }
  return sim;
}

describe('Step 6: End-to-End Prompt -> ERC -> Auto-Layout -> SPICE/MNA Simulation', () => {
  it('1. LED with 9V battery', async () => {
    const gen = await generateValidatedCircuit('design an LED circuit with a 9V battery', { mockMode: true });
    expect(gen.ok).toBe(true);
    if (!gen.ok) return;

    const erc = validateCircuitNetlist(gen.netlist);
    expect(erc.valid).toBe(true);

    const model = layoutNetlistToCircuitModel(gen.netlist);
    expect(model.components.length).toBeGreaterThanOrEqual(4);
    expect(model.connections.length).toBeGreaterThanOrEqual(4);

    const spice = netlistToSpice(gen.netlist);
    expect(spice).toContain('V_V1');
    expect(spice).toContain('D_D1');
    expect(spice).toContain('.end');

    const sim = assertSuccessSim(simulateCircuit(model));
    expect(sim.vin).toBeCloseTo(9, 2);
    // Red LED forward drop ~2.0V + ~5ohm*20mA = ~2.1V
    expect(sim.vout).toBeGreaterThan(1.9);
    expect(sim.vout).toBeLessThan(2.4);
    // Current ~ (9 - 2.0) / (350 + 5) = 19.72 mA
    expect(sim.totalCurrentMa).toBeGreaterThan(17);
    expect(sim.totalCurrentMa).toBeLessThan(23);
  });

  it('2. Voltage divider 12V to 5V', async () => {
    const gen = await generateValidatedCircuit('Voltage divider 12V to 5V', { mockMode: true });
    expect(gen.ok).toBe(true);
    if (!gen.ok) return;

    const model = layoutNetlistToCircuitModel(gen.netlist);
    const sim = assertSuccessSim(simulateCircuit(model));
    expect(sim.vin).toBeCloseTo(12, 2);
    expect(sim.vout).toBeCloseTo(5.0, 1);
    expect(sim.netVoltages?.VOUT).toBeCloseTo(5.0, 1);
    // 12V / (14k + 10k) = 0.50 mA
    expect(sim.totalCurrentMa).toBeCloseTo(0.5, 2);
  });

  it('3. RC low-pass filter at 1kHz (AC complex phasor analysis)', async () => {
    const gen = await generateValidatedCircuit('RC low-pass filter at 1kHz', { mockMode: true });
    expect(gen.ok).toBe(true);
    if (!gen.ok) return;

    const model = layoutNetlistToCircuitModel(gen.netlist);
    const spice = netlistToSpice(gen.netlist);
    expect(spice).toContain('.ac dec');

    const sim = assertSuccessSim(simulateCircuit(model));
    expect(sim.vin).toBeCloseTo(5, 2);
    // At fc = 1 / (2*pi*1590*100nF) = 1001 Hz, |Vout| = Vin / sqrt(2) ≈ 3.536 V (-3 dB)
    expect(sim.vout).toBeCloseTo(3.54, 1);
    expect(sim.acAnalysis?.netPhasesDeg?.VOUT).toBeCloseTo(-45, 0);
    const bode = sim.acAnalysis?.bodeSweep;
    expect(bode).toBeDefined();
    if (!bode) return;
    expect(bode.gainDb.length).toBeGreaterThan(10);
    // Low-pass filter: passband gain (~0 dB) > stopband gain (< -20 dB)
    expect(bode.gainDb[0]).toBeGreaterThan(-1);
    expect(bode.gainDb[bode.gainDb.length - 1]).toBeLessThan(-20);
    const peakWaveOut = Math.max(...(sim.waveforms?.voutData || [0]));
    expect(peakWaveOut).toBeGreaterThan(3.0);
  });

  it('4. NPN transistor switch', async () => {
    const gen = await generateValidatedCircuit('NPN transistor switch', { mockMode: true });
    expect(gen.ok).toBe(true);
    if (!gen.ok) return;

    const model = layoutNetlistToCircuitModel(gen.netlist);
    const sim = assertSuccessSim(simulateCircuit(model));
    // Driven into saturation: collector pulled near 0V (< 0.25V) and base around ~0.72V
    expect(sim.netVoltages?.VOUT).toBeLessThan(0.25);
    expect(sim.netVoltages?.VB).toBeGreaterThan(0.65);
    expect(sim.netVoltages?.VB).toBeLessThan(0.85);
    expect(sim.components?.Q1?.current * 1000).toBeGreaterThan(8);
  });

  it('5. Inverting op-amp with gain of 10', async () => {
    const gen = await generateValidatedCircuit('Inverting op-amp with gain of 10', { mockMode: true });
    expect(gen.ok).toBe(true);
    if (!gen.ok) return;

    const model = layoutNetlistToCircuitModel(gen.netlist);
    const sim = assertSuccessSim(simulateCircuit(model));
    expect(sim.vin).toBeCloseTo(0.5, 2);
    // Av = -Rf / Rin = -10k / 1k = -10 => Vout = -5.00 V
    expect(sim.vout).toBeCloseTo(-5.0, 1);
    expect(sim.netVoltages?.VOUT).toBeCloseTo(-5.0, 1);
  });

  it('6. Transient RC charging simulation solves exponential time response', () => {
    const model = layoutNetlistToCircuitModel({
      name: 'RC Step Transient',
      analysisType: 'transient',
      components: [
        { id: 'V1', type: 'dc_source', value: '5', unit: 'V' },
        { id: 'R1', type: 'resistor', value: '1', unit: 'kohm' },
        { id: 'C1', type: 'capacitor', value: '1', unit: 'uF' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'VIN', connections: ['V1.positive', 'R1.pin1'] },
        { name: 'VOUT', connections: ['R1.pin2', 'C1.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'C1.pin2', 'GND1.gnd'] },
      ],
      ground: 'GND',
    });

    const sim = assertSuccessSim(simulateCircuit(model));
    const voutSeries: number[] = sim.waveforms?.voutData || [];
    expect(voutSeries.length).toBeGreaterThan(20);
    // Starts near 0V and charges close to 5V at 5*tau
    expect(voutSeries[0]).toBeLessThan(1.0);
    expect(voutSeries[voutSeries.length - 1]).toBeGreaterThan(4.8);
  });
});
