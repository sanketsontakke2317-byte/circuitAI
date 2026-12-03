import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { clearCache } from '../server/cache/llmCache';
import { app } from '../server/index';

async function invokeApp(method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close();
        reject(new Error('Failed to bind ephemeral port'));
        return;
      }
      const payload = body !== undefined ? JSON.stringify(body) : undefined;
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: addr.port,
          path,
          method,
          headers: payload
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload),
              }
            : undefined,
        },
        (res) => {
          let raw = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            raw += chunk;
          });
          res.on('end', () => {
            server.close();
            try {
              resolve({ status: res.statusCode ?? 500, json: JSON.parse(raw) });
            } catch (err) {
              reject(err);
            }
          });
        }
      );
      req.on('error', (err) => {
        server.close();
        reject(err);
      });
      if (payload) req.write(payload);
      req.end();
    });
  });
}

describe('Backend HTTP Endpoints (/health/llm and /api/circuit/generate)', () => {
  const prevMock = process.env.LLM_MOCK_MODE;
  const prevKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    if (prevMock === undefined) delete process.env.LLM_MOCK_MODE;
    else process.env.LLM_MOCK_MODE = prevMock;

    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  });

  it('GET /health/llm fails loudly with 500 when GEMINI_API_KEY is missing', async () => {
    process.env.LLM_MOCK_MODE = 'false';
    delete process.env.GEMINI_API_KEY;

    const res = await invokeApp('GET', '/health/llm');
    expect(res.status).toBe(500);
    expect(res.json.ok).toBe(false);
    expect(res.json.error).toContain('GEMINI_API_KEY is missing');
  });

  it('GET /api/health/llm succeeds in mock mode and returns rawResponse', async () => {
    process.env.LLM_MOCK_MODE = 'true';

    const res = await invokeApp('GET', '/api/health/llm');
    expect(res.status).toBe(200);
    expect(res.json.ok).toBe(true);
    expect(res.json.mode).toBe('mock');
    expect(res.json.rawResponse).toContain('ok');
  });

  it('POST /api/circuit/generate returns needsClarification on vague prompt, supports cache hit + bypassCache, edit, and logs', async () => {
    clearCache();

    // 1. Vague prompt triggers clarification
    const vagueRes = await invokeApp('POST', '/api/circuit/generate', {
      prompt: 'make an amplifier',
      mockMode: true,
    });
    expect(vagueRes.status).toBe(200);
    expect(vagueRes.json.ok).toBe(true);
    expect(vagueRes.json.needsClarification).toBe(true);
    expect(vagueRes.json.clarification.questions.length).toBeGreaterThanOrEqual(2);

    // 2. Direct clarify endpoint check
    const clarifyRes = await invokeApp('POST', '/api/circuit/clarify', {
      prompt: 'design an LED circuit with 9V battery',
      mockMode: true,
    });
    expect(clarifyRes.status).toBe(200);
    expect(clarifyRes.json.status).toBe('complete');

    // 3. First generate populates cache
    const gen1 = await invokeApp('POST', '/api/circuit/generate', {
      prompt: 'LED with 9V battery',
      mockMode: true,
      bypassCache: true,
    });
    expect(gen1.status).toBe(200);
    expect(gen1.json.ok).toBe(true);
    expect(gen1.json.fromCache).toBe(false);

    // 4. Repeat generate hits cache
    const gen2 = await invokeApp('POST', '/api/circuit/generate', {
      prompt: '  led  WITH 9v   BATTERY ',
      mockMode: true,
    });
    expect(gen2.status).toBe(200);
    expect(gen2.json.fromCache).toBe(true);
    expect(gen2.json.attempts).toBe(0);

    // 5. Bypass cache regenerates fresh
    const gen3 = await invokeApp('POST', '/api/circuit/generate', {
      prompt: 'LED with 9V battery',
      mockMode: true,
      bypassCache: true,
    });
    expect(gen3.status).toBe(200);
    expect(gen3.json.fromCache).toBe(false);

    // 6. Edit current netlist via patch prompt
    const editRes = await invokeApp('POST', '/api/circuit/edit', {
      currentNetlist: gen1.json.netlist,
      instruction: 'change R1 to 1k',
      mockMode: true,
    });
    expect(editRes.status).toBe(200);
    expect(editRes.json.ok).toBe(true);
    const updatedR1 = editRes.json.netlist.components.find((c: any) => c.id === 'R1');
    expect(updatedR1?.value).toBe('1');
    expect(updatedR1?.unit).toBe('kohm');

    // 7. Logs endpoint records requests
    const logsRes = await invokeApp('GET', '/api/logs?limit=10');
    expect(logsRes.status).toBe(200);
    expect(logsRes.json.ok).toBe(true);
    expect(Array.isArray(logsRes.json.logs)).toBe(true);
    expect(logsRes.json.logs.length).toBeGreaterThanOrEqual(4);
  });
});
