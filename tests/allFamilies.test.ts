import { describe, expect, it } from 'vitest';
import { generateValidatedCircuit } from '../server/generateCircuit';
import { validateCircuitNetlist } from '../src/circuit/erc/validateNetlist';
import { layoutNetlistWithElk } from '../src/circuit/layout/autoLayout';
import { simulateCircuitAsync } from '../src/simulation/adapters/simulator';
import { simulateNetlistWithNgspice } from '../src/simulation/spice/ngspiceRunner';

describe('Full Pipeline: 20+ Circuit Families & Deliberate Failure Cases', () => {
  const familyPrompts = [
    { name: '01. 555 Astable (~1.4 Hz)', prompt: 'Design a 555 astable oscillator at 1.4 Hz with 5V supply' },
    { name: '02. 9V LED Circuit', prompt: 'Design an LED circuit with a 9V battery' },
    { name: '03. Voltage Divider', prompt: 'Voltage divider 12V to 5V' },
    { name: '04. RC Low-Pass Filter', prompt: 'RC low-pass filter at 1kHz' },
    { name: '05. RC High-Pass Filter', prompt: 'RC high-pass filter at 1kHz' },
    { name: '06. RL Low-Pass Circuit', prompt: 'RL circuit at 1kHz' },
    { name: '07. RLC Resonant Circuit', prompt: 'RLC resonant circuit at 1kHz' },
    { name: '08. NPN Transistor Switch', prompt: 'NPN transistor switch' },
    { name: '09. Inverting Op-Amp', prompt: 'Inverting op-amp with gain of 10' },
    { name: '10. 7805 5V Regulator', prompt: '7805 5V voltage regulator from 12V' },
    { name: '11. Zener Shunt Regulator', prompt: '5.1V zener regulator from 12V' },
    { name: '12. Half-Wave Rectifier', prompt: 'Half-wave rectifier with 12V AC source' },
    { name: '13. Full-Wave Bridge Rectifier', prompt: 'Full-wave bridge rectifier with 12V AC source' },
    { name: '14. AND Gate Logic', prompt: '5V AND gate logic circuit' },
    { name: '15. OR Gate Logic', prompt: '5V OR gate logic circuit' },
    { name: '16. NOT Gate Inverter', prompt: '5V NOT gate inverter circuit' },
    { name: '17. NAND Gate Logic', prompt: '5V NAND gate logic circuit' },
    { name: '18. NOR Gate Logic', prompt: '5V NOR gate logic circuit' },
    { name: '19. XOR Gate Logic', prompt: '5V XOR gate logic circuit' },
    { name: '20. Series-Parallel Resistors', prompt: 'Series parallel resistor network with 12V battery' },
  ];

  it.each(familyPrompts)('$name passes generation, ERC, ELK layout, and simulation', async ({ prompt }) => {
    const gen = await generateValidatedCircuit(prompt, { mockMode: true, bypassCache: true });
    expect(gen.ok).toBe(true);
    if (!gen.ok) return;

    const erc = validateCircuitNetlist(gen.netlist, { prompt });
    expect(erc.valid).toBe(true);

    const model = await layoutNetlistWithElk(gen.netlist);
    expect(model.components.length).toBeGreaterThanOrEqual(3);
    expect(model.connections.length).toBeGreaterThanOrEqual(2);

    const sim = await simulateCircuitAsync(model);
    expect(sim).not.toBeNull();
    expect(sim?.status).toBe('Success');
  }, 15000);

  it('verifies exact 555 astable topology (all 8 pins) and ~1.4 Hz ngspice transient oscillation', async () => {
    const gen = await generateValidatedCircuit('Design a 555 astable oscillator', {
      mockMode: true,
      bypassCache: true,
    });
    expect(gen.ok).toBe(true);
    if (!gen.ok) return;

    const netOf = (conn: string) => gen.netlist.nets.find((n) => n.connections.includes(conn))?.name;
    // Pin 4 (reset) & Pin 8 (vcc) to VCC; Pin 1 (gnd) to GND
    expect(netOf('U1.vcc')).toBe('VCC');
    expect(netOf('U1.reset')).toBe('VCC');
    expect(netOf('U1.gnd')).toBe('GND');
    // Pin 7 (disch) at R1-R2 junction
    expect(netOf('U1.disch')).toBe(netOf('R1.pin2'));
    expect(netOf('U1.disch')).toBe(netOf('R2.pin1'));
    // Pins 2 & 6 tied to R2/C1 junction
    expect(netOf('U1.trig')).toBe(netOf('U1.thresh'));
    expect(netOf('U1.trig')).toBe(netOf('R2.pin2'));
    expect(netOf('U1.trig')).toBe(netOf('C1.pin1'));
    // Pin 5 (ctrl) decoupled to GND via 10nF capacitor
    expect(netOf('U1.ctrl')).toBe(netOf('C_CTRL.pin1'));
    expect(netOf('C_CTRL.pin2')).toBe('GND');

    const ng = await simulateNetlistWithNgspice(gen.netlist);
    expect(ng.ok).toBe(true);
    expect(ng.frequencyHz).toBeGreaterThan(1.0);
    expect(ng.frequencyHz).toBeLessThan(1.8);
  });

  it('rejects unsupported circuits cleanly instead of guessing', async () => {
    const res = await generateValidatedCircuit('Build an ESP32 WiFi weather station', {
      mockMode: true,
      bypassCache: true,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.structuredError.code).toBe('UNSUPPORTED_COMPONENT');
    }
  });

  it('rejects deliberately broken 555, op-amp, 7805, and BJT circuits in deterministic ERC', () => {
    // 1. 555 missing pin 4 (reset)
    const missingReset = validateCircuitNetlist({
      components: [
        { id: 'V1', type: 'dc_source', value: '5', unit: 'V' },
        { id: 'R1', type: 'resistor', value: '10', unit: 'kohm' },
        { id: 'R2', type: 'resistor', value: '47', unit: 'kohm' },
        { id: 'C1', type: 'capacitor', value: '10', unit: 'uF' },
        { id: 'C2', type: 'capacitor', value: '10', unit: 'nF' },
        { id: 'U1', type: 'timer555', value: '5', unit: 'V' },
        { id: 'RL', type: 'resistor', value: '1', unit: 'kohm' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'VCC', connections: ['V1.positive', 'R1.pin1', 'U1.vcc'] },
        { name: 'DISCH', connections: ['R1.pin2', 'R2.pin1', 'U1.disch'] },
        { name: 'TIMING', connections: ['R2.pin2', 'C1.pin1', 'U1.trig', 'U1.thresh'] },
        { name: 'CTRL', connections: ['U1.ctrl', 'C2.pin1'] },
        { name: 'OUT', connections: ['U1.out', 'RL.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'C1.pin2', 'C2.pin2', 'U1.gnd', 'RL.pin2', 'GND1.gnd'] },
      ],
      ground: 'GND',
    });
    expect(missingReset.valid).toBe(false);
    expect(missingReset.errors.some((e) => e.code === 'FLOATING_PIN')).toBe(true);

    // 2. 555 missing pin 5 decoupling capacitor
    const missingCtrlCap = validateCircuitNetlist({
      components: [
        { id: 'V1', type: 'dc_source', value: '5', unit: 'V' },
        { id: 'R1', type: 'resistor', value: '10', unit: 'kohm' },
        { id: 'R2', type: 'resistor', value: '47', unit: 'kohm' },
        { id: 'C1', type: 'capacitor', value: '10', unit: 'uF' },
        { id: 'U1', type: 'timer555', value: '5', unit: 'V' },
        { id: 'RL', type: 'resistor', value: '1', unit: 'kohm' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'VCC', connections: ['V1.positive', 'R1.pin1', 'U1.vcc', 'U1.reset'] },
        { name: 'DISCH', connections: ['R1.pin2', 'R2.pin1', 'U1.disch'] },
        { name: 'TIMING', connections: ['R2.pin2', 'C1.pin1', 'U1.trig', 'U1.thresh'] },
        { name: 'OUT', connections: ['U1.out', 'RL.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'C1.pin2', 'U1.gnd', 'RL.pin2', 'GND1.gnd'] },
      ],
      ground: 'GND',
    });
    expect(missingCtrlCap.valid).toBe(false);
    expect(missingCtrlCap.errors.some((e) => e.code === 'TOPOLOGY_ERROR')).toBe(true);

    // 3. 555 over-voltage (24V > 16V maxRatings)
    const overVoltage555 = validateCircuitNetlist({
      components: [
        { id: 'V1', type: 'dc_source', value: '24', unit: 'V' },
        { id: 'R1', type: 'resistor', value: '10', unit: 'kohm' },
        { id: 'R2', type: 'resistor', value: '47', unit: 'kohm' },
        { id: 'C1', type: 'capacitor', value: '10', unit: 'uF' },
        { id: 'C2', type: 'capacitor', value: '10', unit: 'nF' },
        { id: 'U1', type: 'timer555', value: '5', unit: 'V' },
        { id: 'RL', type: 'resistor', value: '1', unit: 'kohm' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'VCC', connections: ['V1.positive', 'R1.pin1', 'U1.vcc', 'U1.reset'] },
        { name: 'DISCH', connections: ['R1.pin2', 'R2.pin1', 'U1.disch'] },
        { name: 'TIMING', connections: ['R2.pin2', 'C1.pin1', 'U1.trig', 'U1.thresh'] },
        { name: 'CTRL', connections: ['U1.ctrl', 'C2.pin1'] },
        { name: 'OUT', connections: ['U1.out', 'RL.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'C1.pin2', 'C2.pin2', 'U1.gnd', 'RL.pin2', 'GND1.gnd'] },
      ],
      ground: 'GND',
    });
    expect(overVoltage555.valid).toBe(false);
    expect(overVoltage555.errors.some((e) => e.code === 'RATING_EXCEEDED')).toBe(true);

    // 4. Op-amp without negative feedback
    const openLoopOpamp = validateCircuitNetlist({
      components: [
        { id: 'V1', type: 'dc_source', value: '1', unit: 'V' },
        { id: 'U1', type: 'opamp', value: '100000', unit: 'gain' },
        { id: 'RL', type: 'resistor', value: '10', unit: 'kohm' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'VIN', connections: ['V1.positive', 'U1.non_inverting'] },
        { name: 'VOUT', connections: ['U1.output', 'RL.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'U1.inverting', 'RL.pin2', 'GND1.gnd'] },
      ],
      ground: 'GND',
    });
    expect(openLoopOpamp.valid).toBe(false);
    expect(openLoopOpamp.errors.some((e) => e.code === 'TOPOLOGY_ERROR')).toBe(true);

    // 5. 7805 missing decoupling capacitor
    const regNoCap = validateCircuitNetlist({
      components: [
        { id: 'V1', type: 'dc_source', value: '12', unit: 'V' },
        { id: 'U1', type: 'regulator7805', value: '5', unit: 'V' },
        { id: 'RL', type: 'resistor', value: '500', unit: 'ohm' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'VIN', connections: ['V1.positive', 'U1.in'] },
        { name: 'VOUT', connections: ['U1.out', 'RL.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'U1.gnd', 'RL.pin2', 'GND1.gnd'] },
      ],
      ground: 'GND',
    });
    expect(regNoCap.valid).toBe(false);
    expect(regNoCap.errors.some((e) => e.code === 'TOPOLOGY_ERROR')).toBe(true);

    // 6. BJT base shorted directly to 5V source
    const bjtNoBaseResistor = validateCircuitNetlist({
      components: [
        { id: 'V1', type: 'dc_source', value: '5', unit: 'V' },
        { id: 'RC', type: 'resistor', value: '470', unit: 'ohm' },
        { id: 'Q1', type: 'npn', value: '150', unit: 'beta' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'VCC', connections: ['V1.positive', 'RC.pin1', 'Q1.base'] },
        { name: 'VOUT', connections: ['RC.pin2', 'Q1.collector'] },
        { name: 'GND', connections: ['V1.negative', 'Q1.emitter', 'GND1.gnd'] },
      ],
      ground: 'GND',
    });
    expect(bjtNoBaseResistor.valid).toBe(false);
    expect(bjtNoBaseResistor.errors.some((e) => e.code === 'TOPOLOGY_ERROR')).toBe(true);
  });
});
