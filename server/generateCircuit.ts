import { CIRCUIT_NETLIST_LLM_JSON_SCHEMA, type CircuitNetlist } from '../src/circuit/schema/circuitSchema';
import { applyCalculationRequestsToNetlist } from '../src/circuit/calc/applyCalculations';
import { validateCircuitNetlist, type ErcIssue } from '../src/circuit/erc/validateNetlist';
import { formatCircuitError, type StructuredCircuitError } from '../src/circuit/errors/circuitErrors';
import { getCachedNetlist, setCachedNetlist } from './cache/llmCache';
import { generateStructuredJson, loadLlmConfig, LlmConfigError, LlmRequestError } from './llm_client';
import { buildCircuitSystemPrompt, buildRepairPrompt } from './prompts/circuitPrompt';

export interface GenerateCircuitOptions {
  maxRepairRetries?: number;
  mockMode?: boolean;
  bypassCache?: boolean;
  cacheFilePath?: string;
}

export type GenerateCircuitOutcome =
  | {
      ok: true;
      netlist: CircuitNetlist;
      mode: 'live' | 'mock';
      model: string;
      attempts: number;
      repaired: boolean;
      rawResponse: string;
      fromCache: boolean;
      finalLlmPrompt: string;
    }
  | {
      ok: false;
      error: string;
      structuredError: StructuredCircuitError;
      issues: ErcIssue[];
      attempts: number;
      rawResponse?: string;
      finalLlmPrompt?: string;
    };

export async function generateValidatedCircuit(
  userPrompt: string,
  options: GenerateCircuitOptions = {}
): Promise<GenerateCircuitOutcome> {
  const maxRepairRetries = options.maxRepairRetries ?? 3;
  const systemInstruction = buildCircuitSystemPrompt();
  const initialPrompt = `Design this circuit: ${userPrompt.trim()}`;

  let config;
  try {
    config = loadLlmConfig({ mockMode: options.mockMode });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: message,
      structuredError: formatCircuitError(message, { code: 'LLM_UNAVAILABLE' }),
      issues: [],
      attempts: 0,
      finalLlmPrompt: initialPrompt,
    };
  }

  const cacheMode: 'live' | 'mock' = config.mockMode ? 'mock' : 'live';
  if (!options.bypassCache) {
    const cached = getCachedNetlist(userPrompt, config.model, cacheMode, {
      cacheFilePath: options.cacheFilePath,
    });
    if (cached) {
      return {
        ok: true,
        netlist: cached.netlist,
        mode: cached.mode,
        model: cached.model,
        attempts: 0,
        repaired: cached.repaired,
        rawResponse: cached.rawResponse,
        fromCache: true,
        finalLlmPrompt: initialPrompt,
      };
    }
  }

  let currentPrompt = initialPrompt;
  let lastRaw = '';
  let lastIssues: ErcIssue[] = [];
  let totalAttempts = 0;

  for (let attempt = 0; attempt <= maxRepairRetries; attempt++) {
    totalAttempts = attempt + 1;
    let llmRes;
    try {
      llmRes = await generateStructuredJson<unknown>({
        systemInstruction,
        userPrompt: currentPrompt,
        jsonSchema: CIRCUIT_NETLIST_LLM_JSON_SCHEMA,
        temperature: 0.1,
        mockMode: options.mockMode,
      });
    } catch (err) {
      if (err instanceof LlmConfigError) {
        return {
          ok: false,
          error: err.message,
          structuredError: formatCircuitError(err.message, { code: 'LLM_UNAVAILABLE' }),
          issues: [],
          attempts: totalAttempts,
          finalLlmPrompt: currentPrompt,
        };
      }
      const raw = err instanceof LlmRequestError ? err.rawResponse : undefined;
      const errMsg = err instanceof Error ? err.message : String(err);
      if (attempt < maxRepairRetries && raw) {
        lastRaw = raw;
        lastIssues = [{ code: 'SCHEMA_ERROR', message: errMsg }];
        currentPrompt = buildRepairPrompt(userPrompt, raw, [errMsg]);
        continue;
      }
      return {
        ok: false,
        error: errMsg,
        structuredError: formatCircuitError(errMsg, {
          code: !raw ? 'LLM_UNAVAILABLE' : undefined,
          details: lastIssues.map((i) => i.message),
        }),
        issues: lastIssues,
        attempts: totalAttempts,
        rawResponse: raw,
        finalLlmPrompt: currentPrompt,
      };
    }

    lastRaw = llmRes.rawText;
    let candidateData: unknown = llmRes.data;
    if (
      candidateData &&
      typeof candidateData === 'object' &&
      (candidateData as Record<string, unknown>).unsupported === true
    ) {
      const reason =
        typeof (candidateData as Record<string, unknown>).reason === 'string' &&
        String((candidateData as Record<string, unknown>).reason).trim().length > 0
          ? String((candidateData as Record<string, unknown>).reason).trim()
          : 'This circuit request is unsupported by the current component library.';
      return {
        ok: false,
        error: reason,
        structuredError: formatCircuitError(reason, { code: 'UNSUPPORTED_COMPONENT' }),
        issues: [],
        attempts: totalAttempts,
        rawResponse: lastRaw,
        finalLlmPrompt: currentPrompt,
      };
    }
    if (candidateData && typeof candidateData === 'object' && 'calculationRequests' in candidateData) {
      const preCheck = validateCircuitNetlist(candidateData);
      if (preCheck.valid && preCheck.netlist) {
        candidateData = applyCalculationRequestsToNetlist(
          preCheck.netlist,
          preCheck.netlist.calculationRequests as any
        );
      }
    }
    const erc = validateCircuitNetlist(candidateData, { prompt: userPrompt });
    if (erc.valid && erc.netlist) {
      setCachedNetlist(
        {
          prompt: userPrompt,
          model: config.model,
          mode: llmRes.mode,
          netlist: erc.netlist,
          rawResponse: lastRaw,
          repaired: attempt > 0,
          attempts: totalAttempts,
        },
        { cacheFilePath: options.cacheFilePath }
      );
      return {
        ok: true,
        netlist: erc.netlist,
        mode: llmRes.mode,
        model: llmRes.model,
        attempts: totalAttempts,
        repaired: attempt > 0,
        rawResponse: lastRaw,
        fromCache: false,
        finalLlmPrompt: currentPrompt,
      };
    }

    lastIssues = erc.errors;
    console.warn('[generateCircuit] ERC validation failed', {
      attempt: totalAttempts,
      errors: erc.errors.map((e) => e.message),
    });

    if (attempt < maxRepairRetries) {
      currentPrompt = buildRepairPrompt(
        userPrompt,
        lastRaw,
        erc.errors.map((e) => `[${e.code}] ${e.message}`)
      );
    }
  }

  const finalError = `Circuit validation failed after ${maxRepairRetries} auto-repair attempt(s): ${lastIssues.map((e) => e.message).join(' | ')}`;
  return {
    ok: false,
    error: finalError,
    structuredError: formatCircuitError(finalError, {
      code: 'VALIDATION_FAILED',
      details: lastIssues.map((e) => e.message),
    }),
    issues: lastIssues,
    attempts: totalAttempts,
    rawResponse: lastRaw,
    finalLlmPrompt: currentPrompt,
  };
}
