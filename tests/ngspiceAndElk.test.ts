import { describe, expect, it } from 'vitest';
import { layoutNetlistWithElk } from '../src/circuit/layout/autoLayout';
import { validateCircuitNetlist } from '../src/circuit/erc/validateNetlist';
import { simulateNetlistWithNgspice } from '../src/simulation/spice/ngspiceRunner';
import type { CircuitNetlist } from '../src/circuit/schema/circuitSchema';

const NE555_ASTABLE: CircuitNetlist = {
  name: '555 Timer Astable Oscillator',
  analysisType: 'transient',
  frequencyHz: 1.385,
  components: [
    { id: 'V1', type: 'dc_source', value: '5', unit: 'V' },
    { id: 'R1', type: 'resistor', value: '10', unit: 'kohm' },
    { id: 'R2', type: 'resistor', value: '47', unit: 'kohm' },
    { id: 'C1', type: 'capacitor', value: '10', unit: 'uF' },
    { id: 'C_CTRL', type: 'capacitor', value: '10', unit: 'nF' },
    { id: 'U1', type: 'timer555', value: '5', unit: 'V' },
    { id: 'RL', type: 'resistor', value: '1', unit: 'kohm' },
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
};

describe('ELK.js Layout + ngspice WASM Simulation', () => {
  it('lays out 555 astable with ELK orthogonal routing, local grounds, and all 8 IC pins', async () => {
    const erc = validateCircuitNetlist(NE555_ASTABLE);
    expect(erc.valid).toBe(true);

    const model = await layoutNetlistWithElk(NE555_ASTABLE);
    const v1 = model.components.find((c) => c.id === 'V1')!;
    const u1 = model.components.find((c) => c.id === 'U1')!;
    const rl = model.components.find((c) => c.id === 'RL')!;
    expect(u1.type).toBe('timer555');
    // Supply on the left, IC/loads to the right, shunt load resistor oriented vertically
    expect(v1.position.x).toBeLessThan(u1.position.x);
    expect(rl.type).toBe('resistorVertical');
    // Local ground symbols should replace long return wires and sit below components
    const localGrounds = model.components.filter((c) => c.type === 'ground');
    expect(localGrounds.length).toBeGreaterThanOrEqual(4);
    expect(localGrounds.every((g) => g.position.y > v1.position.y)).toBe(true);

    // Every signal wire from ELK should have routedPoints
    const signalWires = model.connections.filter((c) => c.netName !== 'GND');
    expect(signalWires.length).toBeGreaterThanOrEqual(5);
    expect(signalWires.every((w) => Array.isArray(w.routedPoints) && w.routedPoints.length >= 2)).toBe(true);
  });

  it('simulates 555 astable in ngspice WASM (~1.4 Hz transient oscillation)', async () => {
    const res = await simulateNetlistWithNgspice(NE555_ASTABLE);
    expect(res.ok).toBe(true);
    expect(res.waveforms).toBeDefined();
    expect(res.waveforms!.voutData.length).toBeGreaterThan(20);
    const minOut = Math.min(...res.waveforms!.voutData);
    const maxOut = Math.max(...res.waveforms!.voutData);
    // Output must oscillate between ~0V and ~5V (never static!)
    expect(maxOut - minOut).toBeGreaterThan(3.5);
    expect(res.frequencyHz).toBeDefined();
    expect(res.frequencyHz!).toBeGreaterThan(1.0);
    expect(res.frequencyHz!).toBeLessThan(1.8);
  });
});
