import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';

export interface LlmConfig {
  provider: 'gemini';
  apiKey: string;
  model: string;
  mockMode: boolean;
  timeoutMs: number;
  maxRetries: number;
}

export class LlmConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LlmConfigError';
  }
}

export class LlmRequestError extends Error {
  readonly statusCode?: number;
  readonly rawResponse?: string;

  constructor(message: string, opts?: { statusCode?: number; rawResponse?: string; cause?: unknown }) {
    super(message, { cause: opts?.cause });
    this.name = 'LlmRequestError';
    this.statusCode = opts?.statusCode;
    this.rawResponse = opts?.rawResponse;
  }
}

export interface LlmJsonRequest {
  systemInstruction: string;
  userPrompt: string;
  jsonSchema?: Record<string, unknown>;
  temperature?: number;
  timeoutMs?: number;
  maxRetries?: number;
  mockMode?: boolean;
}

export interface LlmJsonResponse<T = unknown> {
  data: T;
  rawText: string;
  model: string;
  mode: 'live' | 'mock';
  latencyMs: number;
  attempts: number;
}

export function loadLlmConfig(overrides?: Partial<{ mockMode: boolean; timeoutMs: number; maxRetries: number }>): LlmConfig {
  const mockMode = overrides?.mockMode ?? process.env.LLM_MOCK_MODE === 'true';
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const model = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();
  const timeoutMs = overrides?.timeoutMs ?? Math.max(1000, Number(process.env.LLM_TIMEOUT_MS) || 25000);
  const maxRetries = overrides?.maxRetries ?? Math.max(0, Number(process.env.LLM_MAX_RETRIES) || 2);

  if (!mockMode && !apiKey) {
    throw new LlmConfigError(
      'GEMINI_API_KEY is missing in .env (and LLM_MOCK_MODE is not set to "true"). Add GEMINI_API_KEY=your_key to .env or enable LLM_MOCK_MODE=true for offline testing.'
    );
  }

  return {
    provider: 'gemini',
    apiKey,
    model,
    mockMode,
    timeoutMs,
    maxRetries,
  };
}

export type MockResponder = (request: LlmJsonRequest) => unknown;

let registeredMockResponder: MockResponder | null = null;

export function setMockLlmResponder(responder: MockResponder | null): void {
  registeredMockResponder = responder;
}

function defaultMockPayload(prompt: string): unknown {
  const lower = prompt.toLowerCase();
  if (/\bhealth\b|\bping\b/.test(lower)) {
    return { status: 'ok', provider: 'gemini-mock', message: 'LLM mock responder healthy' };
  }

  if (/\bdivider\b/.test(lower)) {
    return {
      analysisType: 'dc',
      components: [
        { id: 'V1', type: 'dc_source', value: 12, unit: 'V' },
        { id: 'R1', type: 'resistor', value: 14, unit: 'kohm' },
        { id: 'R2', type: 'resistor', value: 10, unit: 'kohm' },
        { id: 'GND', type: 'ground', value: 0, unit: 'V' },
      ],
      nets: [
        { name: 'VIN', connections: ['V1.positive', 'R1.pin1'] },
        { name: 'VOUT', connections: ['R1.pin2', 'R2.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'R2.pin2', 'GND.gnd'] },
      ],
      ground: 'GND',
      formulas: ['Vout = Vin * R2 / (R1 + R2) = 12 * 10k / (14k + 10k) = 5.00 V'],
      explanation: '12V-to-5V resistive voltage divider using R1 = 14kΩ and R2 = 10kΩ.',
    };
  }

  if (/\brc\b|low[-\s]?pass|\bfilter\b/.test(lower)) {
    return {
      analysisType: 'ac',
      frequencyHz: 1000,
      components: [
        { id: 'V1', type: 'ac_source', value: 5, unit: 'V', frequencyHz: 1000 },
        { id: 'R1', type: 'resistor', value: 1.59, unit: 'kohm' },
        { id: 'C1', type: 'capacitor', value: 100, unit: 'nF' },
        { id: 'GND', type: 'ground', value: 0, unit: 'V' },
      ],
      nets: [
        { name: 'VIN', connections: ['V1.positive', 'R1.pin1'] },
        { name: 'VOUT', connections: ['R1.pin2', 'C1.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'C1.pin2', 'GND.gnd'] },
      ],
      ground: 'GND',
      formulas: ['fc = 1 / (2 * pi * R * C) = 1 / (2 * pi * 1.59k * 100nF) = 1001 Hz'],
      explanation: 'First-order passive RC low-pass filter tuned to fc ≈ 1 kHz.',
    };
  }

  if (/\btransistor\b|\bnpn\b|\bbjt\b/.test(lower)) {
    return {
      analysisType: 'dc',
      components: [
        { id: 'V1', type: 'dc_source', value: 5, unit: 'V' },
        { id: 'RB', type: 'resistor', value: 10, unit: 'kohm' },
        { id: 'RC', type: 'resistor', value: 470, unit: 'ohm' },
        { id: 'Q1', type: 'npn', value: 150, unit: 'beta' },
        { id: 'GND', type: 'ground', value: 0, unit: 'V' },
      ],
      nets: [
        { name: 'VCC', connections: ['V1.positive', 'RB.pin1', 'RC.pin1'] },
        { name: 'VB', connections: ['RB.pin2', 'Q1.base'] },
        { name: 'VOUT', connections: ['RC.pin2', 'Q1.collector'] },
        { name: 'GND', connections: ['V1.negative', 'Q1.emitter', 'GND.gnd'] },
      ],
      ground: 'GND',
      formulas: ['Ib = (Vcc - Vbe) / Rb = (5 - 0.7) / 10k = 0.43 mA', 'Ic_sat ≈ (Vcc - Vce_sat) / Rc ≈ 10.2 mA'],
      explanation: 'Low-side NPN BJT switch driven into saturation through RB = 10kΩ with collector load RC = 470Ω.',
    };
  }

  if (/op[-\s]?amp|\binverting\b|\bamplifier\b/.test(lower)) {
    return {
      analysisType: 'dc',
      components: [
        { id: 'V1', type: 'dc_source', value: 0.5, unit: 'V' },
        { id: 'RIN', type: 'resistor', value: 1, unit: 'kohm' },
        { id: 'RF', type: 'resistor', value: 10, unit: 'kohm' },
        { id: 'U1', type: 'opamp', value: 100000, unit: 'gain' },
        { id: 'RL', type: 'resistor', value: 10, unit: 'kohm' },
        { id: 'GND', type: 'ground', value: 0, unit: 'V' },
      ],
      nets: [
        { name: 'VIN', connections: ['V1.positive', 'RIN.pin1'] },
        { name: 'V_INV', connections: ['RIN.pin2', 'RF.pin1', 'U1.inverting'] },
        { name: 'VOUT', connections: ['U1.output', 'RF.pin2', 'RL.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'U1.non_inverting', 'RL.pin2', 'GND.gnd'] },
      ],
      ground: 'GND',
      formulas: ['Av = -Rf / Rin = -10k / 1k = -10', 'Vout = -10 * 0.5V = -5.00 V'],
      explanation: 'Inverting op-amp amplifier with closed-loop gain Av = -Rf / Rin = -10.',
    };
  }

  // Default: LED with 9V battery
  return {
    analysisType: 'dc',
    components: [
      { id: 'V1', type: 'battery', value: 9, unit: 'V' },
      { id: 'R1', type: 'resistor', value: 350, unit: 'ohm' },
      { id: 'D1', type: 'led', value: 2, unit: 'V' },
      { id: 'GND', type: 'ground', value: 0, unit: 'V' },
    ],
    nets: [
      { name: 'N1', connections: ['V1.positive', 'R1.pin1'] },
      { name: 'N2', connections: ['R1.pin2', 'D1.anode'] },
      { name: 'GND', connections: ['V1.negative', 'D1.cathode', 'GND.gnd'] },
    ],
    ground: 'GND',
    formulas: ['R = (Vs - Vf) / I = (9V - 2V) / 20mA = 350 Ω'],
    explanation: '9V battery drives a red LED (Vf = 2.0V) through a 350Ω current-limiting resistor (~20mA).',
  };
}

function isRetryableError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  if (msg.includes('abort') || msg.includes('timeout') || msg.includes('429') || msg.includes('503') || msg.includes('500')) {
    return true;
  }
  if (msg.includes('fetch failed') || msg.includes('econnreset') || msg.includes('etimedout')) {
    return true;
  }
  return false;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function generateStructuredJson<T = unknown>(req: LlmJsonRequest): Promise<LlmJsonResponse<T>> {
  const config = loadLlmConfig({
    mockMode: req.mockMode,
    timeoutMs: req.timeoutMs,
    maxRetries: req.maxRetries,
  });

  const startedAt = Date.now();
  console.info('[llm_client] request', {
    provider: config.provider,
    model: config.model,
    mockMode: config.mockMode,
    promptPreview: req.userPrompt.slice(0, 200),
  });

  if (config.mockMode) {
    const payload = registeredMockResponder ? registeredMockResponder(req) : defaultMockPayload(req.userPrompt);
    const rawText = typeof payload === 'string' ? payload : JSON.stringify(payload);
    let parsed: T;
    try {
      parsed = JSON.parse(rawText) as T;
    } catch (parseErr) {
      console.error('[llm_client] mock JSON parse failed', { rawText, parseErr });
      throw new LlmRequestError('LLM returned invalid JSON in mock mode.', { rawResponse: rawText, cause: parseErr });
    }
    const latencyMs = Date.now() - startedAt;
    console.info('[llm_client] response (mock)', { latencyMs, rawPreview: rawText.slice(0, 300) });
    return {
      data: parsed,
      rawText,
      model: `${config.model} (mock)`,
      mode: 'mock',
      latencyMs,
      attempts: 1,
    };
  }

  const ai = new GoogleGenAI({ apiKey: config.apiKey });
  let lastError: unknown;

  for (let attempt = 1; attempt <= config.maxRetries + 1; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`LLM request timed out after ${config.timeoutMs}ms`)), config.timeoutMs);

    try {
      const response = await ai.models.generateContent({
        model: config.model,
        contents: req.userPrompt,
        config: {
          systemInstruction: req.systemInstruction,
          temperature: req.temperature ?? 0.1,
          responseMimeType: 'application/json',
          ...(req.jsonSchema ? { responseJsonSchema: req.jsonSchema } : {}),
          abortSignal: controller.signal,
        },
      });

      const rawText = (response.text || '').trim();
      if (!rawText) {
        throw new LlmRequestError('Gemini returned an empty response body.', { rawResponse: rawText });
      }

      let parsed: T;
      try {
        parsed = JSON.parse(rawText) as T;
      } catch (parseErr) {
        console.error('[llm_client] JSON parse failure', { attempt, rawText });
        throw new LlmRequestError('Gemini returned non-JSON output despite JSON schema mode.', {
          rawResponse: rawText,
          cause: parseErr,
        });
      }

      const latencyMs = Date.now() - startedAt;
      console.info('[llm_client] response (live)', {
        model: config.model,
        attempt,
        latencyMs,
        rawPreview: rawText.slice(0, 400),
      });

      return {
        data: parsed,
        rawText,
        model: config.model,
        mode: 'live',
        latencyMs,
        attempts: attempt,
      };
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error('[llm_client] attempt failed', { attempt, maxAttempts: config.maxRetries + 1, error: errMsg });

      if (attempt <= config.maxRetries && isRetryableError(err)) {
        const backoffMs = 400 * 2 ** (attempt - 1);
        await delay(backoffMs);
        continue;
      }
      break;
    } finally {
      clearTimeout(timer);
    }
  }

  const errMsg = lastError instanceof Error ? lastError.message : String(lastError);
  throw new LlmRequestError(`LLM request failed: ${errMsg}`, {
    rawResponse: lastError instanceof LlmRequestError ? lastError.rawResponse : undefined,
    cause: lastError,
  });
}

export async function checkLlmHealth(overrides?: { mockMode?: boolean }) {
  const healthSchema: Record<string, unknown> = {
    type: 'object',
    properties: {
      status: { type: 'string', enum: ['ok'] },
      provider: { type: 'string' },
      message: { type: 'string' },
    },
    required: ['status', 'message'],
    additionalProperties: false,
  };

  return generateStructuredJson<{ status: string; provider?: string; message: string }>({
    systemInstruction: 'Return JSON strictly matching the schema confirming health check.',
    userPrompt: 'Health check ping: return {"status":"ok","provider":"gemini","message":"ready"}',
    jsonSchema: healthSchema,
    temperature: 0,
    timeoutMs: 12000,
    maxRetries: 0,
    mockMode: overrides?.mockMode,
  });
}
