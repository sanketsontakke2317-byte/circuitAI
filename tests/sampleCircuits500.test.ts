import { describe, expect, it } from 'vitest';
import sampleCircuits from '../src/database/sampleCircuits500.json';
import { validateCircuitNetlist } from '../src/circuit/erc/validateNetlist';

describe('500 Commonly Required Sample Circuits Library', () => {
  it('contains exactly 500 unique circuits across all major families', () => {
    expect(sampleCircuits.length).toBe(500);
    const ids = new Set(sampleCircuits.map((c) => c.id));
    expect(ids.size).toBe(500);

    const categories = new Set(sampleCircuits.map((c) => c.category));
    expect(categories.size).toBeGreaterThanOrEqual(10);
  });

  it('passes deterministic ERC validation on all 500 sample circuits', () => {
    for (const sample of sampleCircuits) {
      const erc = validateCircuitNetlist(sample.netlist, { prompt: sample.prompt });
      if (!erc.valid) {
        throw new Error(`Sample ${sample.id} (${sample.title}) failed ERC: ${erc.errors.map((e) => e.message).join(' | ')}`);
      }
      expect(erc.valid).toBe(true);
    }
  });
});
