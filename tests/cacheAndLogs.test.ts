import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildCacheKey,
  clearCache,
  getCachedNetlist,
  normalizePromptForCache,
  setCachedNetlist,
} from '../server/cache/llmCache';
import {
  appendRequestLog,
  clearLogs,
  readRecentLogs,
} from '../server/logging/logger';
import type { CircuitNetlist } from '../src/circuit/schema/circuitSchema';

const SAMPLE_NETLIST: CircuitNetlist = {
  analysisType: 'dc',
  components: [
    { id: 'V1', type: 'battery', value: '9', unit: 'V' },
    { id: 'R1', type: 'resistor', value: '330', unit: 'ohm' },
    { id: 'D1', type: 'led', value: '2', unit: 'V' },
    { id: 'GND', type: 'ground', value: '0', unit: 'V' },
  ],
  nets: [
    { name: 'N1', connections: ['V1.positive', 'R1.pin1'] },
    { name: 'N2', connections: ['R1.pin2', 'D1.anode'] },
    { name: 'GND', connections: ['V1.negative', 'D1.cathode', 'GND.gnd'] },
  ],
  ground: 'GND',
};

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = join(tmpdir(), `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  mkdirSync(dir, { recursive: true });
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    if (existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Feature 7: LLM Response Cache', () => {
  it('normalizes whitespace and case for cache keys', () => {
    expect(normalizePromptForCache('  LED   with 9V   Battery ')).toBe('led with 9v battery');
    const k1 = buildCacheKey('LED with 9V battery', 'gemini-2.5-flash', 'v1', 'mock');
    const k2 = buildCacheKey('  led   WITH 9v   BATTERY ', 'gemini-2.5-flash', 'v1', 'mock');
    const k3 = buildCacheKey('LED with 9V battery', 'gemini-2.5-pro', 'v1', 'mock');
    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);
  });

  it('stores, retrieves, expires by TTL, and clears cached netlists', () => {
    const dir = makeTempDir('circuitai-cache');
    const cacheFilePath = join(dir, 'llm_cache.json');

    expect(getCachedNetlist('LED with 9V battery', 'gemini-2.5-flash', 'mock', { cacheFilePath })).toBeNull();

    setCachedNetlist(
      {
        prompt: 'LED with 9V battery',
        model: 'gemini-2.5-flash',
        mode: 'mock',
        netlist: SAMPLE_NETLIST,
        rawResponse: '{"ok":true}',
        repaired: false,
        attempts: 1,
      },
      { cacheFilePath, ttlMs: 60_000 }
    );

    const hit = getCachedNetlist('  led with   9v battery ', 'gemini-2.5-flash', 'mock', {
      cacheFilePath,
    });
    expect(hit).not.toBeNull();
    expect(hit?.netlist.components.length).toBe(4);
    expect(hit?.mode).toBe('mock');

    clearCache({ cacheFilePath });
    expect(getCachedNetlist('LED with 9V battery', 'gemini-2.5-flash', 'mock', { cacheFilePath })).toBeNull();

    // Expired TTL returns null
    setCachedNetlist(
      {
        prompt: 'Voltage divider',
        model: 'gemini-2.5-flash',
        mode: 'mock',
        netlist: SAMPLE_NETLIST,
        rawResponse: '{}',
        repaired: false,
        attempts: 1,
      },
      { cacheFilePath, ttlMs: 0 }
    );
    const expired = getCachedNetlist('Voltage divider', 'gemini-2.5-flash', 'mock', { cacheFilePath });
    expect(expired).toBeNull();
  });
});

describe('Feature 8: Structured JSONL Logger', () => {
  it('handles missing log files gracefully and reads entries newest-first with limits', () => {
    const dir = makeTempDir('circuitai-logs');
    const logFilePath = join(dir, 'requests.jsonl');

    expect(readRecentLogs(20, { logFilePath })).toEqual([]);

    appendRequestLog(
      {
        endpoint: '/api/circuit/generate',
        userPrompt: 'First prompt',
        latencyMs: 12,
        fromCache: false,
        retries: 0,
        simulationSummary: 'OK',
      },
      { logFilePath }
    );
    appendRequestLog(
      {
        endpoint: '/api/circuit/generate',
        userPrompt: 'Failed prompt',
        latencyMs: 34,
        fromCache: false,
        retries: 3,
        errorType: 'VALIDATION_FAILED',
        errorMessage: 'Missing ground',
        validationErrors: ['Missing GND'],
      },
      { logFilePath }
    );
    appendRequestLog(
      {
        endpoint: '/api/circuit/edit',
        userPrompt: 'change R1 to 1k',
        latencyMs: 19,
        fromCache: true,
      },
      { logFilePath }
    );

    const recent2 = readRecentLogs(2, { logFilePath });
    expect(recent2.length).toBe(2);
    expect(recent2[0].userPrompt).toBe('change R1 to 1k');
    expect(recent2[0].fromCache).toBe(true);
    expect(recent2[1].errorType).toBe('VALIDATION_FAILED');
    expect(recent2[1].validationErrors).toEqual(['Missing GND']);

    clearLogs({ logFilePath });
    expect(readRecentLogs(10, { logFilePath })).toEqual([]);
  });
});
