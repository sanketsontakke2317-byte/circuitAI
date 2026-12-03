import { generateStructuredJson, loadLlmConfig } from './llm_client';

export interface ClarifyingQuestion {
  id: string;
  label: string;
  defaultValue: string;
  unit: string;
  placeholder: string;
}

export interface ClarifyClassification {
  status: 'complete' | 'needs_more_info';
  reason?: string;
  questions: ClarifyingQuestion[];
}

const CLARIFY_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['complete', 'needs_more_info'] },
    reason: { type: 'string' },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          label: { type: 'string' },
          defaultValue: { type: 'string' },
          unit: { type: 'string' },
          placeholder: { type: 'string' },
        },
        required: ['id', 'label', 'defaultValue', 'unit', 'placeholder'],
        additionalProperties: false,
      },
    },
  },
  required: ['status', 'questions'],
  additionalProperties: false,
};

function heuristicClassify(prompt: string): ClarifyClassification {
  const lower = prompt.toLowerCase().trim();
  const hasNumber = /\d/.test(lower);
  const wordCount = lower.split(/\s+/).filter(Boolean).length;

  // Specific well-defined prompts skip clarifying questions
  if (hasNumber || lower.includes('voltage divider') || lower.includes('7805') || lower.includes('bridge rectifier') || lower.includes('half wave') || lower.includes('half-wave')) {
    return { status: 'complete', questions: [] };
  }

  if (/\bamplifier\b|\bop[-\s]?amp\b/.test(lower) && wordCount <= 5) {
    return {
      status: 'needs_more_info',
      reason: 'Amplifier topology, gain, and input voltage were not specified.',
      questions: [
        { id: 'topology', label: 'Topology (inverting / non-inverting)', defaultValue: 'inverting', unit: '', placeholder: 'inverting' },
        { id: 'gain', label: 'Target Gain', defaultValue: '10', unit: 'V/V', placeholder: '10' },
        { id: 'vin', label: 'Input Signal Amplitude', defaultValue: '0.5', unit: 'V', placeholder: '0.5' },
        { id: 'load', label: 'Load Resistance', defaultValue: '10k', unit: 'ohm', placeholder: '10k' },
      ],
    };
  }

  if (/\bfilter\b/.test(lower) && !/\d+\s*(hz|khz|mhz)/.test(lower)) {
    return {
      status: 'needs_more_info',
      reason: 'Filter type and cutoff frequency are missing.',
      questions: [
        { id: 'filterType', label: 'Filter Type (low-pass / high-pass)', defaultValue: 'low-pass', unit: '', placeholder: 'low-pass' },
        { id: 'cutoffHz', label: 'Cutoff Frequency', defaultValue: '1000', unit: 'Hz', placeholder: '1000' },
        { id: 'vin', label: 'Input AC Amplitude', defaultValue: '5', unit: 'V', placeholder: '5' },
      ],
    };
  }

  if (/\bled\b/.test(lower) && !/\d+\s*v/.test(lower)) {
    return {
      status: 'needs_more_info',
      reason: 'Supply voltage and target LED current were not specified.',
      questions: [
        { id: 'supplyV', label: 'Supply Voltage', defaultValue: '9', unit: 'V', placeholder: '9' },
        { id: 'ledColor', label: 'LED Color / Vf', defaultValue: 'Red (2.0V)', unit: '', placeholder: 'Red (2.0V)' },
        { id: 'currentMa', label: 'Target LED Current', defaultValue: '20', unit: 'mA', placeholder: '20' },
      ],
    };
  }

  if (/\boscillator\b|\b555\b|\bblinker\b/.test(lower) && !/\d+\s*hz/.test(lower)) {
    return {
      status: 'needs_more_info',
      reason: 'Oscillation frequency and supply voltage are missing.',
      questions: [
        { id: 'supplyV', label: 'Supply Voltage', defaultValue: '5', unit: 'V', placeholder: '5' },
        { id: 'freqHz', label: 'Target Frequency', defaultValue: '2', unit: 'Hz', placeholder: '2' },
      ],
    };
  }

  if (/\bpower supply\b|\bregulator\b/.test(lower) && !/\d+\s*v/.test(lower)) {
    return {
      status: 'needs_more_info',
      reason: 'Input voltage and desired output voltage are missing.',
      questions: [
        { id: 'vin', label: 'Input Voltage', defaultValue: '12', unit: 'V', placeholder: '12' },
        { id: 'vout', label: 'Desired Output Voltage', defaultValue: '5', unit: 'V', placeholder: '5' },
        { id: 'load', label: 'Load Resistance', defaultValue: '500', unit: 'ohm', placeholder: '500' },
      ],
    };
  }

  return { status: 'complete', questions: [] };
}

export async function classifyCircuitPrompt(
  prompt: string,
  options?: { mockMode?: boolean }
): Promise<ClarifyClassification> {
  const trimmed = prompt.trim();
  if (!trimmed) {
    return { status: 'complete', questions: [] };
  }

  let mockMode = options?.mockMode;
  if (mockMode === undefined) {
    try {
      mockMode = loadLlmConfig().mockMode;
    } catch {
      // If no API key yet, fall back to heuristic classification cleanly
      return heuristicClassify(trimmed);
    }
  }

  if (mockMode) {
    return heuristicClassify(trimmed);
  }

  const systemInstruction = `You determine whether an electrical circuit design prompt has enough parameters to build a deterministic circuit, or needs clarifying questions.
If the prompt specifies numeric values OR refers to a standard fixed topology (like "7805 regulator", "half-wave rectifier", "NPN switch"), mark status "complete" with empty questions [].
If the prompt is vague (e.g. "make an amplifier", "design a filter", "build a power supply", "LED circuit" without voltage), mark status "needs_more_info" and return 2 to 4 concise questions (with sensible defaultValue and unit).
Return JSON only.`;

  try {
    const res = await generateStructuredJson<ClarifyClassification>({
      systemInstruction,
      userPrompt: `Classify this circuit prompt: "${trimmed}"`,
      jsonSchema: CLARIFY_JSON_SCHEMA,
      temperature: 0.1,
      timeoutMs: 12000,
      maxRetries: 0,
      mockMode: false,
    });
    return res.data;
  } catch {
    return heuristicClassify(trimmed);
  }
}
