import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { CircuitNetlistSchema } from '../src/circuit/schema/circuitSchema';
import { validateCircuitNetlist } from '../src/circuit/erc/validateNetlist';
import { layoutNetlistToCircuitModel } from '../src/circuit/layout/autoLayout';
import { simulateCircuit } from '../src/simulation/adapters/simulator';
import {
  exportBomCsv,
  exportCircuitJson,
  exportSchematicSvg,
  exportSimulationCsv,
  exportSpiceNetlist,
} from '../src/simulation/export/exporters';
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
import {
  closeDatabase,
  deleteDbSession,
  deleteProjectById,
  getDbSession,
  getDbStats,
  getProjectById,
  getProjectByShareSlug,
  getProjectVersions,
  listCatalogComponents,
  listProjects,
  loginDbUser,
  registerDbUser,
  saveProjectWithVersion,
  updateProjectMeta,
} from './db/database';
import {
  createRateLimiter,
  requestIdMiddleware,
  securityHeadersMiddleware,
  validatePromptText,
} from './middleware/security';
import { fetchCircuitVerseProjects } from './integrations/circuitVerse';

const app = express();
const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean)
  : null;

app.disable('x-powered-by');
app.use(securityHeadersMiddleware);
app.use(requestIdMiddleware);
app.use(
  cors(
    allowedOrigins && allowedOrigins.length > 0
      ? { origin: allowedOrigins, credentials: true }
      : undefined
  )
);
app.use(express.json({ limit: '1mb' }));

const aiRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30, keyPrefix: 'ai' });
const authRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 20, keyPrefix: 'auth' });

function handleHealth(_req: express.Request, res: express.Response) {
  let dbHealthy = true;
  let dbStats: ReturnType<typeof getDbStats> | null = null;
  try {
    dbStats = getDbStats();
  } catch {
    dbHealthy = false;
  }

  res.status(dbHealthy ? 200 : 503).json({
    ok: dbHealthy,
    service: 'circuitai-backend',
    uptimeSeconds: Math.round(process.uptime()),
    llmConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    database: dbStats ? { ok: true, journalMode: dbStats.journalMode, counts: dbStats.counts } : { ok: false },
    timestamp: new Date().toISOString(),
  });
}

app.get('/api/health', handleHealth);
app.get('/health', handleHealth);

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

app.post('/api/circuit/clarify', aiRateLimiter, async (req, res) => {
  const startedAt = Date.now();
  const promptCheck = validatePromptText(req.body?.prompt, 'prompt');
  const mockMode = typeof req.body?.mockMode === 'boolean' ? req.body.mockMode : undefined;

  if (!promptCheck.ok) {
    res.status(400).json({
      ok: false,
      error: promptCheck.error,
      structuredError: formatCircuitError(promptCheck.error, { code: 'VALIDATION_FAILED' }),
    });
    return;
  }
  const prompt = promptCheck.value;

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

app.post('/api/circuit/generate', aiRateLimiter, async (req, res) => {
  const startedAt = Date.now();
  const promptCheck = validatePromptText(req.body?.prompt, 'prompt');
  const mockMode = typeof req.body?.mockMode === 'boolean' ? req.body.mockMode : undefined;
  const bypassCache = req.body?.bypassCache === true;
  const skipClarify = req.body?.skipClarify === true;
  const answers =
    req.body?.answers && typeof req.body.answers === 'object'
      ? (req.body.answers as Record<string, string>)
      : undefined;

  if (!promptCheck.ok) {
    res.status(400).json({
      ok: false,
      error: promptCheck.error,
      structuredError: formatCircuitError(promptCheck.error, { code: 'VALIDATION_FAILED' }),
    });
    return;
  }
  const prompt = promptCheck.value;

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

app.post('/api/circuit/edit', aiRateLimiter, async (req, res) => {
  const startedAt = Date.now();
  const instructionCheck = validatePromptText(req.body?.instruction, 'instruction');
  const mockMode = typeof req.body?.mockMode === 'boolean' ? req.body.mockMode : undefined;

  if (!instructionCheck.ok) {
    res.status(400).json({
      ok: false,
      error: instructionCheck.error,
      structuredError: formatCircuitError(instructionCheck.error, { code: 'VALIDATION_FAILED' }),
    });
    return;
  }
  const instruction = instructionCheck.value;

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

function extractBearerToken(req: express.Request): string {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

app.get('/api/db/stats', (_req, res) => {
  res.json({ ok: true, stats: getDbStats() });
});

app.get('/api/db/components', (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const components = listCatalogComponents(category);
  res.json({ ok: true, count: components.length, components });
});

app.get('/api/integrations/circuitverse/projects', async (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q : '';
  const pageRaw = Number(req.query.page);
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? Math.floor(pageRaw) : 1;
  const result = await fetchCircuitVerseProjects(query, page);
  if (!result.ok) {
    res.status(502).json(result);
    return;
  }
  res.json(result);
});

app.post('/api/auth/register', authRateLimiter, (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name : '';
  const email = typeof req.body?.email === 'string' ? req.body.email : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const result = registerDbUser({ name, email, password });
  if (!result.ok) {
    res.status(400).json({ ok: false, error: result.error });
    return;
  }
  res.status(201).json({ ok: true, session: result.session, user: result.user });
});

app.post('/api/auth/login', authRateLimiter, (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const result = loginDbUser({ email, password });
  if (!result.ok) {
    res.status(401).json({ ok: false, error: result.error });
    return;
  }
  res.json({ ok: true, session: result.session, user: result.user });
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractBearerToken(req) || (typeof req.body?.token === 'string' ? req.body.token : '');
  const deleted = token ? deleteDbSession(token) : false;
  res.json({ ok: true, deleted });
});

app.get('/api/auth/me', (req, res) => {
  const token = extractBearerToken(req);
  const session = getDbSession(token);
  if (!session) {
    res.status(401).json({ ok: false, error: 'Invalid or expired session token.' });
    return;
  }
  res.json({ ok: true, session });
});

app.get('/api/projects', (req, res) => {
  const session = getDbSession(extractBearerToken(req));
  const query = typeof req.query.q === 'string' ? req.query.q : undefined;
  const limitRaw = Number(req.query.limit);
  const projects = listProjects({
    userId: session?.userId,
    query,
    limit: Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 50,
  });
  res.json({ ok: true, projects });
});

app.get('/api/projects/share/:slug', (req, res) => {
  const project = getProjectByShareSlug(req.params.slug);
  if (!project) {
    res.status(404).json({ ok: false, error: 'Shared project not found or not public.' });
    return;
  }
  res.json({ ok: true, project, readOnly: true });
});

app.get('/api/projects/:id/versions', (req, res) => {
  const project = getProjectById(req.params.id);
  if (!project) {
    res.status(404).json({ ok: false, error: 'Project not found.' });
    return;
  }
  res.json({ ok: true, versions: getProjectVersions(req.params.id) });
});

app.get('/api/projects/:id', (req, res) => {
  const project = getProjectById(req.params.id);
  if (!project) {
    res.status(404).json({ ok: false, error: 'Project not found.' });
    return;
  }
  res.json({ ok: true, project });
});

app.post('/api/projects', (req, res) => {
  const circuit = req.body?.circuit;
  if (!circuit || typeof circuit !== 'object') {
    res.status(400).json({ ok: false, error: 'Missing required "circuit" object.' });
    return;
  }
  const session = getDbSession(extractBearerToken(req));
  const project = saveProjectWithVersion({
    id: typeof req.body?.id === 'string' ? req.body.id : circuit.id,
    userId: session?.userId ?? null,
    name: typeof req.body?.name === 'string' ? req.body.name : circuit.name || 'Untitled Circuit',
    description: typeof req.body?.description === 'string' ? req.body.description : '',
    versionLabel: typeof req.body?.versionLabel === 'string' ? req.body.versionLabel : undefined,
    circuit,
    simulationResults: req.body?.simulationResults ?? null,
    calculations: Array.isArray(req.body?.calculations) ? req.body.calculations : [],
    explanation: typeof req.body?.explanation === 'string' ? req.body.explanation : '',
    isPublic: typeof req.body?.isPublic === 'boolean' ? req.body.isPublic : undefined,
  });
  res.status(201).json({ ok: true, project });
});

app.patch('/api/projects/:id', (req, res) => {
  const updated = updateProjectMeta(req.params.id, {
    name: typeof req.body?.name === 'string' ? req.body.name : undefined,
    description: typeof req.body?.description === 'string' ? req.body.description : undefined,
    isPublic: typeof req.body?.isPublic === 'boolean' ? req.body.isPublic : undefined,
  });
  if (!updated) {
    res.status(404).json({ ok: false, error: 'Project not found.' });
    return;
  }
  res.json({ ok: true, project: updated });
});

app.delete('/api/projects/:id', (req, res) => {
  const deleted = deleteProjectById(req.params.id);
  if (!deleted) {
    res.status(404).json({ ok: false, error: 'Project not found.' });
    return;
  }
  res.json({ ok: true, deleted: true });
});

app.post('/api/circuit/validate', (req, res) => {
  const parsed = CircuitNetlistSchema.safeParse(req.body?.netlist ?? req.body);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    res.status(400).json({
      ok: false,
      valid: false,
      errors: details,
      structuredError: formatCircuitError('Schema validation failed.', { code: 'VALIDATION_FAILED', details }),
    });
    return;
  }

  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt : undefined;
  const erc = validateCircuitNetlist(parsed.data, { prompt });
  res.status(erc.valid ? 200 : 422).json({
    ok: erc.valid,
    valid: erc.valid,
    errors: erc.errors,
    netlist: parsed.data,
  });
});

app.post('/api/circuit/simulate', (req, res) => {
  let circuitModel = req.body?.circuit;
  if (!circuitModel && req.body?.netlist) {
    const parsed = CircuitNetlistSchema.safeParse(req.body.netlist);
    if (!parsed.success) {
      const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
      res.status(400).json({
        ok: false,
        error: 'Invalid netlist provided for simulation.',
        structuredError: formatCircuitError('Invalid netlist provided for simulation.', {
          code: 'VALIDATION_FAILED',
          details,
        }),
      });
      return;
    }
    const erc = validateCircuitNetlist(parsed.data);
    if (!erc.valid) {
      res.status(422).json({
        ok: false,
        error: erc.errors.map((e) => e.message).join(' | '),
        issues: erc.errors,
        structuredError: formatCircuitError('Circuit failed ERC before simulation.', {
          code: 'VALIDATION_FAILED',
          details: erc.errors.map((e) => e.message),
        }),
      });
      return;
    }
    circuitModel = layoutNetlistToCircuitModel(parsed.data);
  }

  if (!circuitModel || !Array.isArray(circuitModel.components)) {
    res.status(400).json({
      ok: false,
      error: 'Provide either a valid "netlist" or "circuit" object to simulate.',
    });
    return;
  }

  const sim = simulateCircuit(circuitModel);
  if (!sim || sim.status === 'Error') {
    res.status(422).json({
      ok: false,
      error: sim?.error || 'Simulation failed.',
      structuredError: formatCircuitError(sim?.error || 'Simulation failed.', { code: 'SIMULATION_FAILED' }),
    });
    return;
  }

  res.json({ ok: true, circuit: circuitModel, simulation: sim });
});

app.post('/api/export/:format', (req, res) => {
  const format = String(req.params.format || '').toLowerCase();
  let circuit = req.body?.circuit;
  if (!circuit && req.body?.netlist) {
    const parsed = CircuitNetlistSchema.safeParse(req.body.netlist);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: 'Invalid netlist provided for export.' });
      return;
    }
    circuit = layoutNetlistToCircuitModel(parsed.data);
  }

  if (!circuit || !Array.isArray(circuit.components)) {
    res.status(400).json({ ok: false, error: 'Missing "circuit" or "netlist" in request body.' });
    return;
  }

  const baseName = String(circuit.name || 'circuit')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');

  if (format === 'spice' || format === 'cir') {
    const content = exportSpiceNetlist(circuit);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.cir"`);
    res.send(content);
    return;
  }
  if (format === 'json') {
    const content = exportCircuitJson(circuit);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.json"`);
    res.send(content);
    return;
  }
  if (format === 'svg') {
    const content = exportSchematicSvg(circuit);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.svg"`);
    res.send(content);
    return;
  }
  if (format === 'bom') {
    const content = exportBomCsv(circuit);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}-bom.csv"`);
    res.send(content);
    return;
  }
  if (format === 'csv') {
    const sim = req.body?.simulationResults ?? simulateCircuit(circuit);
    const content = exportSimulationCsv(circuit, sim);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}-simulation.csv"`);
    res.send(content);
    return;
  }

  res.status(400).json({
    ok: false,
    error: `Unsupported export format "${format}". Supported: spice, json, svg, bom, csv.`,
  });
});

// Global error handler: ensures malformed JSON bodies and unexpected errors return structured JSON
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      ok: false,
      error: 'Malformed JSON in request body.',
      requestId: res.locals.requestId,
    });
    return;
  }
  const message = err instanceof Error ? err.message : 'Internal server error';
  console.error('[circuitai-backend] unhandled error:', message);
  res.status(500).json({
    ok: false,
    error: message,
    requestId: res.locals.requestId,
  });
});

const PORT = Number(process.env.PORT) || 3001;

if (process.env.NODE_ENV !== 'test') {
  const server = app.listen(PORT, () => {
    console.info(`[circuitai-backend] listening on http://localhost:${PORT}`);
  });

  const shutdown = (signal: string) => {
    console.info(`[circuitai-backend] received ${signal}, shutting down gracefully...`);
    server.close(() => {
      closeDatabase();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

export { app };
