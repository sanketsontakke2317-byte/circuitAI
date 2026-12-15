import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDatabase } from '../server/db/database';
import { app } from '../server/index';

describe('Backend Hardening: Security, Validation, Simulation & Export APIs', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'circuitai-backend-test-'));
  const dbPath = path.join(tempDir, 'backend.db');
  const prevDbEnv = process.env.CIRCUITAI_DB_PATH;
  let server: ReturnType<typeof app.listen>;
  let baseUrl = '';

  const validDividerNetlist = {
    name: '12V to 5V Divider',
    analysisType: 'dc' as const,
    components: [
      { id: 'V1', type: 'dc_source', value: '12', unit: 'V' },
      { id: 'R1', type: 'resistor', value: '14', unit: 'kohm' },
      { id: 'R2', type: 'resistor', value: '10', unit: 'kohm' },
      { id: 'GND', type: 'ground', value: '0', unit: 'V' },
    ],
    nets: [
      { name: 'VIN', connections: ['V1.positive', 'R1.pin1'] },
      { name: 'VOUT', connections: ['R1.pin2', 'R2.pin1'] },
      { name: 'GND', connections: ['V1.negative', 'R2.pin2', 'GND.gnd'] },
    ],
    ground: 'GND',
  };

  beforeAll(async () => {
    process.env.CIRCUITAI_DB_PATH = dbPath;
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    closeDatabase(dbPath);
    if (prevDbEnv === undefined) delete process.env.CIRCUITAI_DB_PATH;
    else process.env.CIRCUITAI_DB_PATH = prevDbEnv;
    try {
      fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {
      // Ignore transient Windows handle cleanup delay
    }
  });

  it('sets security headers, X-Request-Id, and reports DB health on /api/health', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-request-id')).toBeTruthy();

    const json = (await res.json()) as any;
    expect(json.ok).toBe(true);
    expect(json.database?.ok).toBe(true);
    expect(typeof json.llmConfigured).toBe('boolean');
  });

  it('rejects oversized prompts and malformed JSON with structured 400 JSON', async () => {
    const tooLongPrompt = 'a'.repeat(2500);
    const longRes = await fetch(`${baseUrl}/api/circuit/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: tooLongPrompt, mockMode: true }),
    });
    expect(longRes.status).toBe(400);
    const longJson = (await longRes.json()) as any;
    expect(longJson.ok).toBe(false);
    expect(longJson.error).toContain('2000');

    const badJsonRes = await fetch(`${baseUrl}/api/circuit/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-valid-json',
    });
    expect(badJsonRes.status).toBe(400);
    const badJson = (await badJsonRes.json()) as any;
    expect(badJson.ok).toBe(false);
    expect(badJson.error).toContain('Malformed JSON');
  });

  it('validates, simulates, and exports circuits via backend endpoints', async () => {
    const valRes = await fetch(`${baseUrl}/api/circuit/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ netlist: validDividerNetlist }),
    });
    expect(valRes.status).toBe(200);
    const valJson = (await valRes.json()) as any;
    expect(valJson.valid).toBe(true);

    const simRes = await fetch(`${baseUrl}/api/circuit/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ netlist: validDividerNetlist }),
    });
    expect(simRes.status).toBe(200);
    const simJson = (await simRes.json()) as any;
    expect(simJson.ok).toBe(true);
    expect(simJson.simulation.vout).toBeCloseTo(5.0, 1);

    const spiceRes = await fetch(`${baseUrl}/api/export/spice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ netlist: validDividerNetlist }),
    });
    expect(spiceRes.status).toBe(200);
    const spiceText = await spiceRes.text();
    expect(spiceText).toContain('V1');
    expect(spiceText).toContain('R1');

    const bomRes = await fetch(`${baseUrl}/api/export/bom`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ netlist: validDividerNetlist }),
    });
    expect(bomRes.status).toBe(200);
    const bomText = await bomRes.text();
    expect(bomText).toContain('R1');
  });

  it('enforces rate limiting with 429 and Retry-After header', async () => {
    let lastStatus = 200;
    let retryAfter: string | null = null;
    for (let i = 0; i < 32; i++) {
      const res = await fetch(`${baseUrl}/api/circuit/clarify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-test-rate-limit': '1',
        },
        body: JSON.stringify({ prompt: 'LED with 9V battery', mockMode: true }),
      });
      lastStatus = res.status;
      retryAfter = res.headers.get('retry-after');
      if (lastStatus === 429) break;
    }
    expect(lastStatus).toBe(429);
    expect(Number(retryAfter)).toBeGreaterThanOrEqual(1);
  });
});
