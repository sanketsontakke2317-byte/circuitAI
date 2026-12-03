import { describe, expect, it } from 'vitest';
import { editCircuitByPrompt } from '../server/editCircuit';
import type { CircuitNetlist } from '../src/circuit/schema/circuitSchema';
import { layoutNetlistToCircuitModel } from '../src/circuit/layout/autoLayout';
import { simulateCircuit } from '../src/simulation/adapters/simulator';

const BASE_LED_NETLIST: CircuitNetlist = {
  name: '9V Battery LED Circuit',
  analysisType: 'dc',
  components: [
    { id: 'V1', type: 'battery', value: '9', unit: 'V' },
    { id: 'R1', type: 'resistor', value: '350', unit: 'ohm' },
    { id: 'D1', type: 'led', value: '2.0', unit: 'V' },
    { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
  ],
  nets: [
    { name: 'N1', connections: ['V1.positive', 'R1.pin1'] },
    { name: 'VOUT', connections: ['R1.pin2', 'D1.anode'] },
    { name: 'GND', connections: ['V1.negative', 'D1.cathode', 'GND1.gnd'] },
  ],
  ground: 'GND',
};

describe('Feature 5: Edit by Prompt (Patch Operations + Re-validation + Re-simulation)', () => {
  it('changes R1 to 1k via patch and lowers LED current', async () => {
    const edited = await editCircuitByPrompt(BASE_LED_NETLIST, 'change R1 to 1k', { mockMode: true });
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;

    const r1 = edited.netlist.components.find((c) => c.id === 'R1');
    expect(r1?.value).toBe('1');
    expect(r1?.unit).toBe('kohm');

    const sim = simulateCircuit(layoutNetlistToCircuitModel(edited.netlist));
    expect(sim?.status).toBe('Success');
    if (sim && 'totalCurrentMa' in sim) {
      // (9 - 2) / 1005 ≈ 6.96 mA
      expect(sim.totalCurrentMa).toBeCloseTo(6.97, 0);
    }
  });

  it('adds a capacitor across the output via patch', async () => {
    const edited = await editCircuitByPrompt(BASE_LED_NETLIST, 'add a 10uF capacitor across the output', {
      mockMode: true,
    });
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;

    const cap = edited.netlist.components.find((c) => c.type === 'capacitor');
    expect(cap).toBeDefined();
    expect(cap?.value).toBe('10');
    expect(cap?.unit).toBe('uF');
    expect(edited.netlist.nets.find((n) => n.name === 'VOUT')?.connections).toContain(`${cap?.id}.pin1`);
    expect(edited.netlist.nets.find((n) => n.name === 'GND')?.connections).toContain(`${cap?.id}.pin2`);
  });

  it('replaces the LED with a green LED via patch', async () => {
    const edited = await editCircuitByPrompt(BASE_LED_NETLIST, 'replace the LED with a green LED', { mockMode: true });
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;

    const led = edited.netlist.components.find((c) => c.id === 'D1');
    expect(led?.value).toBe('2.2');
    expect(led?.label).toContain('Green');
  });
});
