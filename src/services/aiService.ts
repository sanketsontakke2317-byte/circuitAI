import type { CircuitModel } from '../circuit/model/CircuitModel';
import { resolveCircuitPrompt, type PromptResolution } from './circuitSynthesizer';

export type AIPromptResult =
  | { status: 'matched'; circuit: CircuitModel }
  | { status: 'clarification'; message: string; suggestions: string[] };

export const processPrompt = async (prompt: string): Promise<AIPromptResult | null> => {
  const trimmed = prompt.trim();
  if (!trimmed) return null;

  const resolution: PromptResolution = resolveCircuitPrompt(trimmed);
  return resolution;
};
