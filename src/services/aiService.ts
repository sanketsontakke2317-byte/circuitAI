import { formatCircuitError, type StructuredCircuitError } from '../circuit/errors/circuitErrors';
import { layoutNetlistToCircuitModel } from '../circuit/layout/autoLayout';
import type { CircuitModel } from '../circuit/model/CircuitModel';
import type { CircuitNetlist } from '../circuit/schema/circuitSchema';
import { netlistToSpice } from '../simulation/spice/netlistExport';

export interface ClarifyingQuestion {
  id: string;
  label: string;
  defaultValue: string;
  unit: string;
  placeholder: string;
}

export interface RequestLogRecord {
  timestamp: string;
  endpoint: string;
  userPrompt: string;
  finalLlmPrompt?: string;
  rawResponse?: string;
  validationErrors?: string[];
  retries?: number;
  simulationSummary?: string;
  latencyMs: number;
  fromCache?: boolean;
  errorType?: string;
  errorMessage?: string;
}

export type AIPromptResult =
  | {
      status: 'matched';
      circuit: CircuitModel;
      meta?: {
        mode: 'live' | 'mock';
        model: string;
        repaired: boolean;
        attempts: number;
        fromCache?: boolean;
        patchSummary?: string;
      };
    }
  | {
      status: 'needs_clarification';
      originalPrompt: string;
      reason?: string;
      questions: ClarifyingQuestion[];
    }
  | {
      status: 'error';
      message: string;
      structuredError?: StructuredCircuitError;
      canRetryMock?: boolean;
      issues?: Array<{ code: string; message: string }>;
    };

export interface ProcessPromptOptions {
  mockMode?: boolean;
  bypassCache?: boolean;
  skipClarify?: boolean;
  answers?: Record<string, string>;
}

export const processPrompt = async (
  prompt: string,
  options?: ProcessPromptOptions
): Promise<AIPromptResult | null> => {
  const trimmed = prompt.trim();
  if (!trimmed) return null;

  try {
    const response = await fetch('/api/circuit/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: trimmed,
        ...(options?.mockMode !== undefined ? { mockMode: options.mockMode } : {}),
        ...(options?.bypassCache ? { bypassCache: true } : {}),
        ...(options?.skipClarify ? { skipClarify: true } : {}),
        ...(options?.answers ? { answers: options.answers } : {}),
      }),
    });

    const data = await response.json();
    if (response.ok && data?.ok && data?.needsClarification && data?.clarification) {
      return {
        status: 'needs_clarification',
        originalPrompt: trimmed,
        reason: data.clarification.reason,
        questions: Array.isArray(data.clarification.questions) ? data.clarification.questions : [],
      };
    }

    if (!response.ok || !data.ok) {
      const msg = typeof data?.error === 'string' ? data.error : `Backend error (HTTP ${response.status})`;
      const structuredError: StructuredCircuitError =
        data?.structuredError ||
        formatCircuitError(msg, {
          details: Array.isArray(data?.issues) ? data.issues.map((i: any) => i.message) : undefined,
        });
      const missingKey = structuredError.code === 'LLM_UNAVAILABLE' || msg.includes('GEMINI_API_KEY is missing');
      return {
        status: 'error',
        message: structuredError.message,
        structuredError,
        canRetryMock: missingKey,
        issues: Array.isArray(data?.issues) ? data.issues : undefined,
      };
    }

    const netlist = data.netlist as CircuitNetlist;
    const circuit = layoutNetlistToCircuitModel(netlist);
    circuit.netlist = netlist;
    circuit.spiceNetlist = netlistToSpice(netlist);

    return {
      status: 'matched',
      circuit,
      meta: {
        mode: data.mode,
        model: data.model,
        repaired: Boolean(data.repaired),
        attempts: Number(data.attempts) || 0,
        fromCache: Boolean(data.fromCache),
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const structuredError = formatCircuitError(msg, { code: 'LLM_UNAVAILABLE' });
    return {
      status: 'error',
      message: structuredError.message,
      structuredError,
    };
  }
};

export const editCircuitPrompt = async (
  currentNetlist: CircuitNetlist,
  instruction: string,
  options?: { mockMode?: boolean }
): Promise<AIPromptResult | null> => {
  const trimmed = instruction.trim();
  if (!trimmed) return null;

  try {
    const response = await fetch('/api/circuit/edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentNetlist,
        instruction: trimmed,
        ...(options?.mockMode !== undefined ? { mockMode: options.mockMode } : {}),
      }),
    });

    const data = await response.json();
    if (!response.ok || !data.ok) {
      const msg = typeof data?.error === 'string' ? data.error : `Edit failed (HTTP ${response.status})`;
      const structuredError: StructuredCircuitError =
        data?.structuredError ||
        formatCircuitError(msg, {
          details: Array.isArray(data?.issues) ? data.issues.map((i: any) => i.message) : undefined,
        });
      return {
        status: 'error',
        message: structuredError.message,
        structuredError,
        canRetryMock: structuredError.code === 'LLM_UNAVAILABLE',
        issues: Array.isArray(data?.issues) ? data.issues : undefined,
      };
    }

    const netlist = data.netlist as CircuitNetlist;
    const circuit = layoutNetlistToCircuitModel(netlist);
    circuit.netlist = netlist;
    circuit.spiceNetlist = netlistToSpice(netlist);

    return {
      status: 'matched',
      circuit,
      meta: {
        mode: data.mode || 'mock',
        model: data.mode === 'mock' ? 'gemini-2.5-flash (mock)' : 'gemini-2.5-flash',
        repaired: Boolean(data.repaired),
        attempts: Number(data.attempts) || 1,
        fromCache: false,
        patchSummary: data?.patch?.summary || `Edited: ${trimmed}`,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const structuredError = formatCircuitError(msg, { code: 'LLM_UNAVAILABLE' });
    return {
      status: 'error',
      message: structuredError.message,
      structuredError,
    };
  }
};

export const fetchRequestLogs = async (limit = 50): Promise<RequestLogRecord[]> => {
  const response = await fetch(`/api/logs?limit=${encodeURIComponent(String(limit))}`);
  if (!response.ok) {
    throw new Error(`Failed to fetch request logs (HTTP ${response.status})`);
  }
  const data = await response.json();
  return Array.isArray(data?.logs) ? (data.logs as RequestLogRecord[]) : [];
};
