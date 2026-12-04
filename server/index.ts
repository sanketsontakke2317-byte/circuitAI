import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { CircuitNetlistSchema } from '../src/circuit/schema/circuitSchema';
import { formatCircuitError } from '../src/circuit/errors/circuitErrors';
import { checkLlmHealth, LlmConfigError, LlmRequestError } from './llm_client';
import { generateValidatedCircuit } from './generateCircuit';
import { classifyCircuitPrompt } from './clarifyPrompt';
import { editCircuitByPrompt } from './editCircuit';
import { appendRequestLog, readRecentLogs } from './logging/logger';
import {
  consumeResetVerificationToken,
  sendPasswordResetOtp,
  verifyPasswordResetOtp,
} from './authOtp';

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'circuitai-backend', timestamp: new Date().toISOString() });
});

async function handleLlmHealth(_req: express.Request, res: express.Response) {
  try {
    const result = await checkLlmHealth();
    res.json({
      ok: true,
      mode: result.mode,
      model: result.model,
      latencyMs: result.latencyMs,
      rawResponse: result.rawText,
      parsed: result.data,
    });
  } catch (err) {
    const status = err instanceof LlmConfigError ? 500 : 502;
    const message = err instanceof Error ? err.message : String(err);
    const rawResponse = err instanceof LlmRequestError ? err.rawResponse : undefined;
    console.error('[/health/llm] failed:', message, rawResponse ? { rawResponse } : '');
    res.status(status).json({
      ok: false,
      error: message,
      rawResponse,
    });
  }
}

app.get('/api/health/llm', handleLlmHealth);
app.get('/health/llm', handleLlmHealth);

app.post('/api/circuit/clarify', async (req, res) => {
  const startedAt = Date.now();
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  const mockMode = typeof req.body?.mockMode === 'boolean' ? req.body.mockMode : undefined;

  if (!prompt) {
    res.status(400).json({
      ok: false,
      error: 'Missing required "prompt" string in request body.',
      structuredError: formatCircuitError('Missing required "prompt" string.', { code: 'VALIDATION_FAILED' }),
    });
    return;
  }

  try {
    const classification = await classifyCircuitPrompt(prompt, { mockMode });
    appendRequestLog({
      endpoint: '/api/circuit/clarify',
      userPrompt: prompt,
      simulationSummary: `${classification.status} (${classification.questions.length} question(s))`,
      latencyMs: Date.now() - startedAt,
      fromCache: false,
    });
    res.json({ ok: true, ...classification });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const structuredError = formatCircuitError(message, {
      code: err instanceof LlmConfigError ? 'LLM_UNAVAILABLE' : undefined,
    });
    appendRequestLog({
      endpoint: '/api/circuit/clarify',
      userPrompt: prompt,
      latencyMs: Date.now() - startedAt,
      errorType: structuredError.code,
      errorMessage: message,
    });
    res.status(structuredError.code === 'LLM_UNAVAILABLE' ? 500 : 422).json({
      ok: false,
      error: message,
      structuredError,
    });
  }
});

app.post('/api/circuit/generate', async (req, res) => {
  const startedAt = Date.now();
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  const mockMode = typeof req.body?.mockMode === 'boolean' ? req.body.mockMode : undefined;
  const bypassCache = req.body?.bypassCache === true;
  const skipClarify = req.body?.skipClarify === true;
  const answers =
    req.body?.answers && typeof req.body.answers === 'object'
      ? (req.body.answers as Record<string, string>)
      : undefined;

  if (!prompt) {
    res.status(400).json({
      ok: false,
      error: 'Missing required "prompt" string in request body.',
      structuredError: formatCircuitError('Missing required "prompt" string.', { code: 'VALIDATION_FAILED' }),
    });
    return;
  }

  try {
    if (!skipClarify && !answers) {
      const clarification = await classifyCircuitPrompt(prompt, { mockMode });
      if (clarification.status === 'needs_more_info' && clarification.questions.length > 0) {
        appendRequestLog({
          endpoint: '/api/circuit/generate',
          userPrompt: prompt,
          simulationSummary: `clarification requested (${clarification.questions.length} question(s))`,
          latencyMs: Date.now() - startedAt,
          fromCache: false,
        });
        res.json({
          ok: true,
          needsClarification: true,
          clarification,
        });
        return;
      }
    }

    const combinedPrompt = answers && Object.keys(answers).length > 0
      ? `${prompt} (${Object.entries(answers)
          .filter(([, v]) => String(v).trim().length > 0)
          .map(([k, v]) => `${k}: ${String(v).trim()}`)
          .join(', ')})`
      : prompt;

    const outcome = await generateValidatedCircuit(combinedPrompt, { mockMode, bypassCache });
    const latencyMs = Date.now() - startedAt;

    if (outcome.ok) {
      appendRequestLog({
        endpoint: '/api/circuit/generate',
        userPrompt: prompt,
        finalLlmPrompt: outcome.finalLlmPrompt,
        rawResponse: outcome.rawResponse,
        retries: Math.max(0, outcome.attempts - 1),
        simulationSummary: `${outcome.netlist.components.length} components, ${outcome.netlist.nets.length} nets (${outcome.netlist.analysisType})`,
        latencyMs,
        fromCache: outcome.fromCache,
      });
      res.json(outcome);
      return;
    }

    appendRequestLog({
      endpoint: '/api/circuit/generate',
      userPrompt: prompt,
      finalLlmPrompt: outcome.finalLlmPrompt,
      rawResponse: outcome.rawResponse,
      validationErrors: outcome.issues.map((i) => `[${i.code}] ${i.message}`),
      retries: Math.max(0, outcome.attempts - 1),
      latencyMs,
      fromCache: false,
      errorType: outcome.structuredError.code,
      errorMessage: outcome.error,
    });
    const status = outcome.structuredError.code === 'LLM_UNAVAILABLE' ? 500 : 422;
    res.status(status).json(outcome);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const structuredError = formatCircuitError(message);
    console.error('[/api/circuit/generate] unexpected error:', message);
    appendRequestLog({
      endpoint: '/api/circuit/generate',
      userPrompt: prompt,
      latencyMs: Date.now() - startedAt,
      errorType: structuredError.code,
      errorMessage: message,
    });
    res.status(500).json({ ok: false, error: message, structuredError });
  }
});

app.post('/api/circuit/edit', async (req, res) => {
  const startedAt = Date.now();
  const instruction = typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
  const mockMode = typeof req.body?.mockMode === 'boolean' ? req.body.mockMode : undefined;

  if (!instruction) {
    res.status(400).json({
      ok: false,
      error: 'Missing required "instruction" string.',
      structuredError: formatCircuitError('Missing required edit instruction.', { code: 'VALIDATION_FAILED' }),
    });
    return;
  }

  const parsedNetlist = CircuitNetlistSchema.safeParse(req.body?.currentNetlist);
  if (!parsedNetlist.success) {
    const details = parsedNetlist.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    const structuredError = formatCircuitError('Invalid currentNetlist provided for edit.', {
      code: 'VALIDATION_FAILED',
      details,
    });
    res.status(400).json({
      ok: false,
      error: structuredError.message,
      structuredError,
    });
    return;
  }

  try {
    const outcome = await editCircuitByPrompt(parsedNetlist.data, instruction, { mockMode });
    const latencyMs = Date.now() - startedAt;

    if (outcome.ok) {
      appendRequestLog({
        endpoint: '/api/circuit/edit',
        userPrompt: instruction,
        retries: Math.max(0, outcome.attempts - 1),
        simulationSummary: outcome.patch.summary ?? `${outcome.patch.operations.length} patch op(s)`,
        latencyMs,
        fromCache: false,
      });
      res.json(outcome);
      return;
    }

    const structuredError = formatCircuitError(outcome.error, {
      code: outcome.issues.length > 0 ? 'VALIDATION_FAILED' : undefined,
      details: outcome.issues.map((i) => i.message),
    });
    appendRequestLog({
      endpoint: '/api/circuit/edit',
      userPrompt: instruction,
      validationErrors: outcome.issues.map((i) => `[${i.code}] ${i.message}`),
      retries: Math.max(0, outcome.attempts - 1),
      latencyMs,
      fromCache: false,
      errorType: structuredError.code,
      errorMessage: outcome.error,
    });
    res.status(structuredError.code === 'LLM_UNAVAILABLE' ? 500 : 422).json({
      ...outcome,
      structuredError,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const structuredError = formatCircuitError(message);
    appendRequestLog({
      endpoint: '/api/circuit/edit',
      userPrompt: instruction,
      latencyMs: Date.now() - startedAt,
      errorType: structuredError.code,
      errorMessage: message,
    });
    res.status(500).json({ ok: false, error: message, structuredError });
  }
});

app.get('/api/logs', (req, res) => {
  const limitRaw = typeof req.query?.limit === 'string' ? Number(req.query.limit) : 50;
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 50;
  res.json({
    ok: true,
    logs: readRecentLogs(limit),
  });
});

app.post('/api/auth/send-otp', async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email : '';
  const result = await sendPasswordResetOtp(email);
  if (result.ok) {
    res.json({ ok: true, cooldownSeconds: result.cooldownSeconds });
    return;
  }
  res.status(result.status).json({
    ok: false,
    error: result.error,
    retryAfterSeconds: result.retryAfterSeconds,
  });
});

app.post('/api/auth/verify-otp', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email : '';
  const otp = typeof req.body?.otp === 'string' ? req.body.otp : '';
  const result = verifyPasswordResetOtp(email, otp);
  if (result.ok) {
    res.json({ ok: true, verificationToken: result.verificationToken });
    return;
  }
  res.status(result.status).json({ ok: false, error: result.error });
});

app.post('/api/auth/consume-reset-token', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email : '';
  const token = typeof req.body?.verificationToken === 'string' ? req.body.verificationToken : '';
  const ok = consumeResetVerificationToken(email, token);
  if (!ok) {
    res.status(403).json({
      ok: false,
      error: 'Email verification is required or has expired. Please verify your OTP again.',
    });
    return;
  }
  res.json({ ok: true });
});

const PORT = Number(process.env.PORT) || 3001;

if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.info(`[circuitai-backend] listening on http://localhost:${PORT}`);
  });
}

export { app };
