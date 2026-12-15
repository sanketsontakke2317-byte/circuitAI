import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { CircuitNetlist } from '../../src/circuit/schema/circuitSchema';

export const CIRCUIT_CACHE_SCHEMA_VERSION = 'v1';
const DEFAULT_CACHE_FILE = resolve(process.cwd(), 'cache/llm_cache.json');
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

export interface CachedCircuitEntry {
  key: string;
  normalizedPrompt: string;
  model: string;
  schemaVersion: string;
  mode: 'live' | 'mock';
  netlist: CircuitNetlist;
  rawResponse: string;
  repaired: boolean;
  attempts: number;
  calculationNotes?: string[];
  createdAt: number;
  expiresAt: number;
}

interface CacheStoreFile {
  version: number;
  entries: Record<string, CachedCircuitEntry>;
}

export interface CacheOptions {
  cacheFilePath?: string;
  ttlMs?: number;
  schemaVersion?: string;
}

export function normalizePromptForCache(prompt: string): string {
  return prompt.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function buildCacheKey(
  prompt: string,
  model: string,
  schemaVersion = CIRCUIT_CACHE_SCHEMA_VERSION,
  mode: 'live' | 'mock' = 'live'
): string {
  const normalized = normalizePromptForCache(prompt);
  const payload = `${schemaVersion}::${mode}::${model}::${normalized}`;
  return createHash('sha256').update(payload).digest('hex');
}

export function getCacheTtlMs(overrideTtlMs?: number): number {
  if (typeof overrideTtlMs === 'number' && Number.isFinite(overrideTtlMs) && overrideTtlMs >= 0) {
    return overrideTtlMs;
  }
  const envVal = process.env.LLM_CACHE_TTL_MS;
  if (envVal) {
    const parsed = Number(envVal);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return DEFAULT_TTL_MS;
}

function readStore(filePath: string): CacheStoreFile {
  if (!existsSync(filePath)) {
    return { version: 1, entries: {} };
  }
  try {
    const raw = readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<CacheStoreFile>;
    if (parsed && typeof parsed === 'object' && parsed.entries && typeof parsed.entries === 'object') {
      return {
        version: typeof parsed.version === 'number' ? parsed.version : 1,
        entries: parsed.entries as Record<string, CachedCircuitEntry>,
      };
    }
  } catch (err) {
    console.warn('[llmCache] Failed to read cache store, reinitializing:', err);
  }
  return { version: 1, entries: {} };
}

function writeStore(filePath: string, store: CacheStoreFile): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(store, null, 2), 'utf-8');
}

export function getCachedNetlist(
  prompt: string,
  model: string,
  mode: 'live' | 'mock' = 'live',
  options: CacheOptions = {}
): CachedCircuitEntry | null {
  const filePath = options.cacheFilePath ?? DEFAULT_CACHE_FILE;
  const schemaVersion = options.schemaVersion ?? CIRCUIT_CACHE_SCHEMA_VERSION;
  const key = buildCacheKey(prompt, model, schemaVersion, mode);
  const store = readStore(filePath);
  const entry = store.entries[key];
  if (!entry) return null;

  const now = Date.now();
  if (entry.expiresAt <= now) {
    delete store.entries[key];
    writeStore(filePath, store);
    return null;
  }

  return entry;
}

export function setCachedNetlist(
  params: {
    prompt: string;
    model: string;
    mode: 'live' | 'mock';
    netlist: CircuitNetlist;
    rawResponse: string;
    repaired: boolean;
    attempts: number;
    calculationNotes?: string[];
  },
  options: CacheOptions = {}
): CachedCircuitEntry {
  const filePath = options.cacheFilePath ?? DEFAULT_CACHE_FILE;
  const schemaVersion = options.schemaVersion ?? CIRCUIT_CACHE_SCHEMA_VERSION;
  const ttlMs = getCacheTtlMs(options.ttlMs);
  const now = Date.now();
  const key = buildCacheKey(params.prompt, params.model, schemaVersion, params.mode);

  const entry: CachedCircuitEntry = {
    key,
    normalizedPrompt: normalizePromptForCache(params.prompt),
    model: params.model,
    schemaVersion,
    mode: params.mode,
    netlist: params.netlist,
    rawResponse: params.rawResponse,
    repaired: params.repaired,
    attempts: params.attempts,
    calculationNotes: params.calculationNotes,
    createdAt: now,
    expiresAt: now + ttlMs,
  };

  const store = readStore(filePath);
  for (const [k, existing] of Object.entries(store.entries)) {
    if (existing.expiresAt <= now) {
      delete store.entries[k];
    }
  }
  store.entries[key] = entry;
  writeStore(filePath, store);
  return entry;
}

export function clearCache(options: { cacheFilePath?: string } = {}): void {
  const filePath = options.cacheFilePath ?? DEFAULT_CACHE_FILE;
  writeStore(filePath, { version: 1, entries: {} });
}
