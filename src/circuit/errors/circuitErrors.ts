export type CircuitErrorCode =
  | 'LLM_UNAVAILABLE'
  | 'INVALID_JSON'
  | 'VALIDATION_FAILED'
  | 'SIMULATION_FAILED'
  | 'UNSUPPORTED_COMPONENT';

export interface StructuredCircuitError {
  code: CircuitErrorCode;
  title: string;
  message: string;
  suggestedFix: string;
  details?: string[];
}

export function formatCircuitError(
  rawMessage: string,
  opts?: { code?: CircuitErrorCode; details?: string[] }
): StructuredCircuitError {
  const lower = rawMessage.toLowerCase();
  const code =
    opts?.code ??
    (lower.includes('api_key') ||
    lower.includes('not reachable') ||
    lower.includes('fetch') ||
    lower.includes('timed out') ||
    lower.includes('quota') ||
    lower.includes('429')
      ? 'LLM_UNAVAILABLE'
      : lower.includes('non-json') || lower.includes('invalid json') || lower.includes('unexpected token')
      ? 'INVALID_JSON'
      : lower.includes('unsupported') || lower.includes('invalid enum value') || lower.includes('invalid option')
      ? 'UNSUPPORTED_COMPONENT'
      : lower.includes('singular') || lower.includes('converge') || lower.includes('diverged') || lower.includes('simulation')
      ? 'SIMULATION_FAILED'
      : 'VALIDATION_FAILED');

  switch (code) {
    case 'LLM_UNAVAILABLE':
      return {
        code,
        title: 'AI Service Unavailable',
        message: rawMessage.includes('GEMINI_API_KEY')
          ? 'Gemini API key is not configured on the backend.'
          : 'Could not reach the AI circuit generator service.',
        suggestedFix:
          'Add GEMINI_API_KEY in your .env file and ensure the backend is running ("npm run dev:all"), or retry using Offline Mock Mode.',
        details: opts?.details,
      };
    case 'INVALID_JSON':
      return {
        code,
        title: 'Invalid AI Response Format',
        message: 'The AI returned malformed JSON instead of a valid circuit netlist.',
        suggestedFix: 'Click Retry / Regenerate or rephrase your prompt slightly.',
        details: opts?.details,
      };
    case 'UNSUPPORTED_COMPONENT':
      return {
        code,
        title: 'Unsupported Component Requested',
        message: 'Your prompt required a component type that is not yet in the supported library.',
        suggestedFix:
          'Try phrasing with supported parts: battery, DC/AC source, resistor, capacitor, inductor, diode, LED, Zener, switch, BJT, MOSFET, op-amp, 555 timer, or 7805 regulator.',
        details: opts?.details,
      };
    case 'SIMULATION_FAILED':
      return {
        code,
        title: 'Simulation Could Not Solve Circuit',
        message: translateSimulationMessage(rawMessage),
        suggestedFix:
          'Verify that the circuit has a Ground (GND) reference, no shorted voltage sources, and no disconnected components.',
        details: opts?.details,
      };
    case 'VALIDATION_FAILED':
    default:
      return {
        code: 'VALIDATION_FAILED',
        title: 'Circuit Failed Electrical Rule Check (ERC)',
        message: 'The generated or edited circuit violated electrical design rules.',
        suggestedFix: 'Review the listed issues below, clarify your prompt, or fix the highlighted wiring.',
        details: opts?.details?.length ? opts.details : [rawMessage],
      };
  }
}

export function translateSimulationMessage(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('singular')) {
    return 'The circuit matrix could not be solved (likely a shorted voltage source, floating node, or missing ground path).';
  }
  if (lower.includes('converge') || lower.includes('diverged')) {
    return 'Nonlinear devices (diodes/transistors/op-amps) did not settle to a stable operating point.';
  }
  if (lower.includes('empty')) {
    return 'No electrical components were found to simulate.';
  }
  return raw;
}
