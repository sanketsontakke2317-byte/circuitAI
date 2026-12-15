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
  const rawKey = (process.env.GEMINI_API_KEY || '').trim();
  const apiKey = rawKey.replace(/^["']|["']$/g, '').trim();
  const model = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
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

  if (/arduino|esp32|stm32|raspberry|fpga|bluetooth|wi-?fi|microcontroller|stepper|servo|lora|transceiver|hdmi|usb/.test(lower)) {
    return {
      unsupported: true,
      reason: 'This request requires a microcontroller, radio, or specialized IC that is not in the supported 25-part analog/basic-logic component library.',
      components: [],
      nets: [],
      ground: 'GND',
    };
  }

  if (/\b555\b|astable|\btimer\b/.test(lower)) {
    return {
      name: '555 Timer Astable Oscillator',
      analysisType: 'transient',
      frequencyHz: 1.39,
      components: [
        { id: 'V1', type: 'dc_source', value: 5, unit: 'V' },
        { id: 'R1', type: 'resistor', value: 10, unit: 'kohm' },
        { id: 'R2', type: 'resistor', value: 47, unit: 'kohm' },
        { id: 'C1', type: 'capacitor', value: 10, unit: 'uF' },
        { id: 'C_CTRL', type: 'capacitor', value: 10, unit: 'nF' },
        { id: 'U1', type: 'timer555', value: 5, unit: 'V' },
        { id: 'RL', type: 'resistor', value: 1, unit: 'kohm' },
        { id: 'GND', type: 'ground', value: 0, unit: 'V' },
      ],
      nets: [
        { name: 'VCC', connections: ['V1.positive', 'R1.pin1', 'U1.vcc', 'U1.reset'] },
        { name: 'DISCH', connections: ['R1.pin2', 'R2.pin1', 'U1.disch'] },
        { name: 'TIMING', connections: ['R2.pin2', 'C1.pin1', 'U1.thresh', 'U1.trig'] },
        { name: 'CTRL_N', connections: ['U1.ctrl', 'C_CTRL.pin1'] },
        { name: 'VOUT', connections: ['U1.out', 'RL.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'C1.pin2', 'C_CTRL.pin2', 'U1.gnd', 'RL.pin2', 'GND.gnd'] },
      ],
      ground: 'GND',
      formulas: ['f = 1.44 / ((R1 + 2*R2) * C1) = 1.44 / ((10k + 94k) * 10uF) = 1.385 Hz'],
      explanation: '555 astable oscillator (~1.4 Hz) with R1=10k, R2=47k, C1=10uF, pin 4 tied to VCC, pin 5 decoupled via 10nF to GND.',
    };
  }

  if (/\b7805\b|regulator/.test(lower)) {
    return {
      name: '7805 5V Linear Voltage Regulator',
      analysisType: 'dc',
      components: [
        { id: 'V1', type: 'dc_source', value: 12, unit: 'V' },
        { id: 'CIN', type: 'capacitor', value: 330, unit: 'nF' },
        { id: 'U1', type: 'regulator7805', value: 5, unit: 'V' },
        { id: 'COUT', type: 'capacitor', value: 100, unit: 'nF' },
        { id: 'RL', type: 'resistor', value: 1, unit: 'kohm' },
        { id: 'GND', type: 'ground', value: 0, unit: 'V' },
      ],
      nets: [
        { name: 'VIN', connections: ['V1.positive', 'CIN.pin1', 'U1.in'] },
        { name: 'VOUT', connections: ['U1.out', 'COUT.pin1', 'RL.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'CIN.pin2', 'U1.gnd', 'COUT.pin2', 'RL.pin2', 'GND.gnd'] },
      ],
      ground: 'GND',
      formulas: ['Vout = 5.00 V (regulated, Vin >= 7V)'],
      explanation: '7805 regulator steps 12V down to 5.00V with input (330nF) and output (100nF) decoupling capacitors.',
    };
  }

  if (/\bzener\b/.test(lower)) {
    return {
      name: '5.1V Zener Shunt Regulator',
      analysisType: 'dc',
      components: [
        { id: 'V1', type: 'dc_source', value: 12, unit: 'V' },
        { id: 'RS', type: 'resistor', value: 330, unit: 'ohm' },
        { id: 'DZ1', type: 'zener', value: 5.1, unit: 'V' },
        { id: 'RL', type: 'resistor', value: 1, unit: 'kohm' },
        { id: 'GND', type: 'ground', value: 0, unit: 'V' },
      ],
      nets: [
        { name: 'VIN', connections: ['V1.positive', 'RS.pin1'] },
        { name: 'VOUT', connections: ['RS.pin2', 'DZ1.cathode', 'RL.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'DZ1.anode', 'RL.pin2', 'GND.gnd'] },
      ],
      ground: 'GND',
      formulas: ['Iz = (Vin - Vz) / Rs - Vz / RL'],
      explanation: '5.1V Zener shunt regulator powered from 12V through 330 ohm series resistor.',
    };
  }

  if (/\bbridge\b|full[-\s]?wave/.test(lower)) {
    return {
      name: 'Full-Wave Bridge Rectifier',
      analysisType: 'transient',
      frequencyHz: 50,
      components: [
        { id: 'V1', type: 'ac_source', value: 12, unit: 'V', frequencyHz: 50 },
        { id: 'D1', type: 'diode', value: 0.7, unit: 'V' },
        { id: 'D2', type: 'diode', value: 0.7, unit: 'V' },
        { id: 'D3', type: 'diode', value: 0.7, unit: 'V' },
        { id: 'D4', type: 'diode', value: 0.7, unit: 'V' },
        { id: 'RL', type: 'resistor', value: 1, unit: 'kohm' },
        { id: 'GND', type: 'ground', value: 0, unit: 'V' },
      ],
      nets: [
        { name: 'AC_HI', connections: ['V1.positive', 'D1.anode', 'D3.cathode'] },
        { name: 'AC_LO', connections: ['V1.negative', 'D2.anode', 'D4.cathode'] },
        { name: 'VOUT', connections: ['D1.cathode', 'D2.cathode', 'RL.pin1'] },
        { name: 'GND', connections: ['D3.anode', 'D4.anode', 'RL.pin2', 'GND.gnd'] },
      ],
      ground: 'GND',
      formulas: ['Vpeak_out = Vpeak_in - 2 * Vf = 12 - 1.4 = 10.6 V'],
      explanation: '4-diode full-wave bridge rectifier driving a 1kohm load.',
    };
  }

  if (/half[-\s]?wave|rectifier/.test(lower)) {
    return {
      name: 'Half-Wave Rectifier',
      analysisType: 'transient',
      frequencyHz: 50,
      components: [
        { id: 'V1', type: 'ac_source', value: 12, unit: 'V', frequencyHz: 50 },
        { id: 'D1', type: 'diode', value: 0.7, unit: 'V' },
        { id: 'RL', type: 'resistor', value: 1, unit: 'kohm' },
        { id: 'GND', type: 'ground', value: 0, unit: 'V' },
      ],
      nets: [
        { name: 'VIN', connections: ['V1.positive', 'D1.anode'] },
        { name: 'VOUT', connections: ['D1.cathode', 'RL.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'RL.pin2', 'GND.gnd'] },
      ],
      ground: 'GND',
      formulas: ['Vpeak_out = Vpeak_in - 0.7V = 11.3 V'],
      explanation: 'Half-wave diode rectifier feeding a 1kohm load.',
    };
  }

  if (/\b(and|or|not|nand|nor|xor)\s+gate\b|\blogic\b/.test(lower)) {
    const gateType = lower.includes('nand')
      ? 'nand_gate'
      : lower.includes('nor')
      ? 'nor_gate'
      : lower.includes('xor')
      ? 'xor_gate'
      : lower.includes('or gate')
      ? 'or_gate'
      : lower.includes('not')
      ? 'not_gate'
      : 'and_gate';
    const isNot = gateType === 'not_gate';
    return {
      name: `${gateType.replace('_', ' ').toUpperCase()} Test Circuit`,
      analysisType: 'dc',
      components: [
        { id: 'V1', type: 'dc_source', value: 5, unit: 'V' },
        { id: 'R1', type: 'resistor', value: 10, unit: 'kohm' },
        ...(isNot ? [] : [{ id: 'R2', type: 'resistor', value: 10, unit: 'kohm' }]),
        { id: 'U1', type: gateType, value: 5, unit: 'V' },
        { id: 'RL', type: 'resistor', value: 1, unit: 'kohm' },
        { id: 'GND', type: 'ground', value: 0, unit: 'V' },
      ],
      nets: [
        { name: 'VCC', connections: ['V1.positive', 'R1.pin1', ...(isNot ? [] : ['R2.pin1']), 'U1.vcc'] },
        ...(isNot
          ? [{ name: 'IN_A', connections: ['R1.pin2', 'U1.in'] }]
          : [
              { name: 'IN_A', connections: ['R1.pin2', 'U1.in1'] },
              { name: 'IN_B', connections: ['R2.pin2', 'U1.in2'] },
            ]),
        { name: 'VOUT', connections: ['U1.out', 'RL.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'U1.gnd', 'RL.pin2', 'GND.gnd'] },
      ],
      ground: 'GND',
      formulas: ['Logic supply = 5.0 V'],
      explanation: `5V ${gateType} logic circuit with pull-up inputs and 1kohm output load.`,
    };
  }

  if (/\brlc\b|resonan/.test(lower)) {
    return {
      name: 'Series RLC Resonant Circuit',
      analysisType: 'ac',
      frequencyHz: 1000,
      components: [
        { id: 'V1', type: 'ac_source', value: 5, unit: 'V', frequencyHz: 1000 },
        { id: 'R1', type: 'resistor', value: 100, unit: 'ohm' },
        { id: 'L1', type: 'inductor', value: 25.3, unit: 'mH' },
        { id: 'C1', type: 'capacitor', value: 1, unit: 'uF' },
        { id: 'GND', type: 'ground', value: 0, unit: 'V' },
      ],
      nets: [
        { name: 'VIN', connections: ['V1.positive', 'R1.pin1'] },
        { name: 'N1', connections: ['R1.pin2', 'L1.pin1'] },
        { name: 'VOUT', connections: ['L1.pin2', 'C1.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'C1.pin2', 'GND.gnd'] },
      ],
      ground: 'GND',
      formulas: ['f0 = 1 / (2 * pi * sqrt(L * C)) = 1000 Hz'],
      explanation: 'Series RLC resonant circuit tuned to ~1 kHz.',
    };
  }

  if (/\brl\b/.test(lower)) {
    return {
      name: '1kHz RL Low-Pass Circuit',
      analysisType: 'ac',
      frequencyHz: 1000,
      components: [
        { id: 'V1', type: 'ac_source', value: 5, unit: 'V', frequencyHz: 1000 },
        { id: 'L1', type: 'inductor', value: 15.9, unit: 'mH' },
        { id: 'R1', type: 'resistor', value: 100, unit: 'ohm' },
        { id: 'GND', type: 'ground', value: 0, unit: 'V' },
      ],
      nets: [
        { name: 'VIN', connections: ['V1.positive', 'L1.pin1'] },
        { name: 'VOUT', connections: ['L1.pin2', 'R1.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'R1.pin2', 'GND.gnd'] },
      ],
      ground: 'GND',
      formulas: ['fc = R / (2 * pi * L) = 1000 Hz'],
      explanation: 'Series RL low-pass circuit with fc ≈ 1 kHz.',
    };
  }

  if (/high[-\s]?pass/.test(lower)) {
    return {
      name: '1kHz RC High-Pass Filter',
      analysisType: 'ac',
      frequencyHz: 1000,
      components: [
        { id: 'V1', type: 'ac_source', value: 5, unit: 'V', frequencyHz: 1000 },
        { id: 'C1', type: 'capacitor', value: 100, unit: 'nF' },
        { id: 'R1', type: 'resistor', value: 1.59, unit: 'kohm' },
        { id: 'GND', type: 'ground', value: 0, unit: 'V' },
      ],
      nets: [
        { name: 'VIN', connections: ['V1.positive', 'C1.pin1'] },
        { name: 'VOUT', connections: ['C1.pin2', 'R1.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'R1.pin2', 'GND.gnd'] },
      ],
      ground: 'GND',
      formulas: ['fc = 1 / (2 * pi * R * C) = 1001 Hz'],
      explanation: 'First-order passive RC high-pass filter tuned to fc ≈ 1 kHz.',
    };
  }

  if (/\bled\b|\bdiode\b|\bbattery\b|\blight\b/.test(lower)) {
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

  if (/\brlc\b|\bresonan/i.test(lower)) {
    return {
      name: 'Series RLC Resonant Circuit',
      analysisType: 'ac',
      frequencyHz: 1590,
      components: [
        { id: 'V1', type: 'ac_source', value: 5, unit: 'V', frequencyHz: 1590 },
        { id: 'R1', type: 'resistor', value: 100, unit: 'ohm' },
        { id: 'L1', type: 'inductor', value: 10, unit: 'mH' },
        { id: 'C1', type: 'capacitor', value: 1, unit: 'uF' },
        { id: 'GND', type: 'ground', value: 0, unit: 'V' },
      ],
      nets: [
        { name: 'VIN', connections: ['V1.positive', 'R1.pin1'] },
        { name: 'N1', connections: ['R1.pin2', 'L1.pin1'] },
        { name: 'VOUT', connections: ['L1.pin2', 'C1.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'C1.pin2', 'GND.gnd'] },
      ],
      ground: 'GND',
      formulas: ['f0 = 1 / (2 * pi * sqrt(L * C)) = 1 / (2 * pi * sqrt(10mH * 1uF)) = 1591.5 Hz'],
      explanation: 'Series RLC circuit with R=100Ω, L=10mH, and C=1μF resonating near 1.59 kHz.',
    };
  }

  return {
    unsupported: true,
    reason: 'Unsupported circuit prompt: could not map request to a supported circuit family in the 25-part component library.',
    components: [],
    nets: [],
    ground: 'GND',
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
  const candidateModels = Array.from(
    new Set([config.model, 'gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash'])
  );
  let lastError: unknown;

  for (const activeModel of candidateModels) {
    let tryNextModel = false;

    for (let attempt = 1; attempt <= config.maxRetries + 1; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(
        () => controller.abort(new Error(`LLM request timed out after ${config.timeoutMs}ms`)),
        config.timeoutMs
      );

      try {
        const response = await ai.models.generateContent({
          model: activeModel,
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
          console.error('[llm_client] JSON parse failure', { attempt, model: activeModel, rawText });
          throw new LlmRequestError('Gemini returned non-JSON output despite JSON schema mode.', {
            rawResponse: rawText,
            cause: parseErr,
          });
        }

        const latencyMs = Date.now() - startedAt;
        console.info('[llm_client] response (live)', {
          model: activeModel,
          attempt,
          latencyMs,
          rawPreview: rawText.slice(0, 400),
        });

        return {
          data: parsed,
          rawText,
          model: activeModel,
          mode: 'live',
          latencyMs,
          attempts: attempt,
        };
      } catch (err) {
        lastError = err;
        const errMsg = err instanceof Error ? err.message : String(err);
        console.error('[llm_client] attempt failed', {
          model: activeModel,
          attempt,
          maxAttempts: config.maxRetries + 1,
          error: errMsg,
        });

        if (/NOT_FOUND|no longer available|is not found/i.test(errMsg)) {
          tryNextModel = true;
          break;
        }

        if (attempt <= config.maxRetries && isRetryableError(err)) {
          const backoffMs = 400 * 2 ** (attempt - 1);
          await delay(backoffMs);
          continue;
        }

        if (/503|UNAVAILABLE|429|RESOURCE_EXHAUSTED|high demand/i.test(errMsg)) {
          tryNextModel = true;
        }
        break;
      } finally {
        clearTimeout(timer);
      }
    }

    if (!tryNextModel) {
      break;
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
