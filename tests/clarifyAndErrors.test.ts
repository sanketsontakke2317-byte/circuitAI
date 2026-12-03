import { describe, expect, it } from 'vitest';
import { classifyCircuitPrompt } from '../server/clarifyPrompt';
import { formatCircuitError } from '../src/circuit/errors/circuitErrors';

describe('Feature 3 & 4: Clarifying Questions & Structured Error Types', () => {
  it('flags vague prompts as needs_more_info with sensible defaults', async () => {
    const res = await classifyCircuitPrompt('make an amplifier', { mockMode: true });
    expect(res.status).toBe('needs_more_info');
    expect(res.questions.length).toBeGreaterThanOrEqual(2);
    expect(res.questions.some((q) => q.id === 'gain' && q.defaultValue === '10')).toBe(true);

    const filterRes = await classifyCircuitPrompt('design a filter', { mockMode: true });
    expect(filterRes.status).toBe('needs_more_info');
    expect(filterRes.questions.some((q) => q.id === 'cutoffHz')).toBe(true);
  });

  it('marks specific prompts as complete without extra questions', async () => {
    const res = await classifyCircuitPrompt('design an LED circuit with a 9V battery', { mockMode: true });
    expect(res.status).toBe('complete');
    expect(res.questions).toEqual([]);

    const divRes = await classifyCircuitPrompt('Voltage divider 12V to 5V', { mockMode: true });
    expect(divRes.status).toBe('complete');
  });

  it('maps raw errors into clear user-facing StructuredCircuitError categories', () => {
    const llmErr = formatCircuitError('GEMINI_API_KEY is missing in .env');
    expect(llmErr.code).toBe('LLM_UNAVAILABLE');
    expect(llmErr.suggestedFix).toContain('GEMINI_API_KEY');

    const jsonErr = formatCircuitError('Gemini returned non-JSON output');
    expect(jsonErr.code).toBe('INVALID_JSON');

    const simErr = formatCircuitError('Simulation failed. Matrix is singular.');
    expect(simErr.code).toBe('SIMULATION_FAILED');
    expect(simErr.message).toContain('shorted voltage source');

    const ercErr = formatCircuitError('LED D1 missing resistor', {
      code: 'VALIDATION_FAILED',
      details: ['LED D1 has no series current-limiting resistor'],
    });
    expect(ercErr.code).toBe('VALIDATION_FAILED');
    expect(ercErr.details?.length).toBe(1);
  });
});
