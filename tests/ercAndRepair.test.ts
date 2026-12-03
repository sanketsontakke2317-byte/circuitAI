import { describe, expect, it, afterEach } from 'vitest';
import { validateCircuitNetlist } from '../src/circuit/erc/validateNetlist';
import { generateValidatedCircuit } from '../server/generateCircuit';
import { setMockLlmResponder } from '../server/llm_client';

afterEach(() => {
  setMockLlmResponder(null);
});

describe('Step 2 & 3: Schema, Component Library & ERC Validation', () => {
  it('accepts a valid 9V LED netlist', () => {
    const res = validateCircuitNetlist({
      components: [
        { id: 'V1', type: 'battery', value: '9', unit: 'V' },
        { id: 'R1', type: 'resistor', value: '350', unit: 'ohm' },
        { id: 'D1', type: 'led', value: '2.0', unit: 'V' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'N1', connections: ['V1.positive', 'R1.pin1'] },
        { name: 'N2', connections: ['R1.pin2', 'D1.anode'] },
        { name: 'GND', connections: ['V1.negative', 'D1.cathode', 'GND1.gnd'] },
      ],
      ground: 'GND',
    });
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it('rejects unknown pins, single-pin nets, and floating pins', () => {
    const res = validateCircuitNetlist({
      components: [
        { id: 'V1', type: 'battery', value: '9', unit: 'V' },
        { id: 'R1', type: 'resistor', value: '330', unit: 'ohm' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'N1', connections: ['V1.positive', 'R1.badpin'] },
        { name: 'N2', connections: ['R1.pin2'] },
        { name: 'GND', connections: ['V1.negative', 'GND1.gnd'] },
      ],
      ground: 'GND',
    });
    expect(res.valid).toBe(false);
    const codes = res.errors.map((e) => e.code);
    expect(codes).toContain('UNKNOWN_PIN');
    expect(codes).toContain('SINGLE_PIN_NET');
    expect(codes).toContain('FLOATING_PIN');
  });

  it('rejects LEDs without a current-limiting resistor', () => {
    const res = validateCircuitNetlist({
      components: [
        { id: 'V1', type: 'battery', value: '9', unit: 'V' },
        { id: 'D1', type: 'led', value: '2.0', unit: 'V' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'N1', connections: ['V1.positive', 'D1.anode'] },
        { name: 'GND', connections: ['V1.negative', 'D1.cathode', 'GND1.gnd'] },
      ],
      ground: 'GND',
    });
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.code === 'MISSING_CURRENT_LIMITING_RESISTOR')).toBe(true);
  });

  it('rejects reversed LED and electrolytic capacitor polarity', () => {
    const res = validateCircuitNetlist({
      components: [
        { id: 'V1', type: 'battery', value: '9', unit: 'V' },
        { id: 'R1', type: 'resistor', value: '350', unit: 'ohm' },
        { id: 'D1', type: 'led', value: '2.0', unit: 'V' },
        { id: 'C1', type: 'electrolytic_capacitor', value: '10', unit: 'uF' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'N1', connections: ['V1.positive', 'R1.pin1', 'C1.negative'] },
        { name: 'N2', connections: ['R1.pin2', 'D1.cathode'] },
        { name: 'GND', connections: ['V1.negative', 'D1.anode', 'C1.positive', 'GND1.gnd'] },
      ],
      ground: 'GND',
    });
    expect(res.valid).toBe(false);
    const polarityErrors = res.errors.filter((e) => e.code === 'POLARITY_REVERSED');
    expect(polarityErrors.length).toBeGreaterThanOrEqual(2);
  });

  it('rejects shorted and conflicting parallel voltage sources', () => {
    const res = validateCircuitNetlist({
      components: [
        { id: 'V1', type: 'dc_source', value: '5', unit: 'V' },
        { id: 'V2', type: 'dc_source', value: '9', unit: 'V' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'VCC', connections: ['V1.positive', 'V2.positive'] },
        { name: 'GND', connections: ['V1.negative', 'V2.negative', 'GND1.gnd'] },
      ],
      ground: 'GND',
    });
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.code === 'CONFLICTING_PARALLEL_SOURCES')).toBe(true);
  });

  it('auto-repairs invalid LLM JSON within 3 retries', async () => {
    let callCount = 0;
    setMockLlmResponder(() => {
      callCount++;
      if (callCount === 1) {
        return '{bad json';
      }
      if (callCount === 2) {
        // Missing current-limiting resistor on LED
        return {
          components: [
            { id: 'V1', type: 'battery', value: '9', unit: 'V' },
            { id: 'D1', type: 'led', value: '2.0', unit: 'V' },
            { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
          ],
          nets: [
            { name: 'N1', connections: ['V1.positive', 'D1.anode'] },
            { name: 'GND', connections: ['V1.negative', 'D1.cathode', 'GND1.gnd'] },
          ],
          ground: 'GND',
        };
      }
      return {
        components: [
          { id: 'V1', type: 'battery', value: '9', unit: 'V' },
          { id: 'R1', type: 'resistor', value: '350', unit: 'ohm' },
          { id: 'D1', type: 'led', value: '2.0', unit: 'V' },
          { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
        ],
        nets: [
          { name: 'N1', connections: ['V1.positive', 'R1.pin1'] },
          { name: 'N2', connections: ['R1.pin2', 'D1.anode'] },
          { name: 'GND', connections: ['V1.negative', 'D1.cathode', 'GND1.gnd'] },
        ],
        ground: 'GND',
      };
    });

    const outcome = await generateValidatedCircuit('LED with 9V battery', {
      mockMode: true,
      bypassCache: true,
    });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.attempts).toBe(3);
      expect(outcome.repaired).toBe(true);
    }
  });

  it('fails cleanly after 3 failed repair attempts', async () => {
    setMockLlmResponder(() => ({
      components: [{ id: 'R1', type: 'resistor', value: '100', unit: 'ohm' }],
      nets: [{ name: 'N1', connections: ['R1.pin1'] }],
      ground: 'GND',
    }));

    const outcome = await generateValidatedCircuit('broken circuit', {
      mockMode: true,
      maxRepairRetries: 3,
      bypassCache: true,
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.attempts).toBe(4);
      expect(outcome.error).toContain('failed after 3 auto-repair attempt(s)');
    }
  });
});
