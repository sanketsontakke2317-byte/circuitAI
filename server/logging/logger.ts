import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const DEFAULT_LOG_FILE = resolve(process.cwd(), 'logs/requests.jsonl');

export interface RequestLogEntry {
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

export interface LoggerOptions {
  logFilePath?: string;
}

export function appendRequestLog(
  entry: Omit<RequestLogEntry, 'timestamp'> & { timestamp?: string },
  options: LoggerOptions = {}
): RequestLogEntry {
  const filePath = options.logFilePath ?? DEFAULT_LOG_FILE;
  const fullEntry: RequestLogEntry = {
    timestamp: entry.timestamp ?? new Date().toISOString(),
    endpoint: entry.endpoint,
    userPrompt: entry.userPrompt,
    finalLlmPrompt: entry.finalLlmPrompt,
    rawResponse: entry.rawResponse,
    validationErrors: entry.validationErrors,
    retries: entry.retries,
    simulationSummary: entry.simulationSummary,
    latencyMs: entry.latencyMs,
    fromCache: entry.fromCache,
    errorType: entry.errorType,
    errorMessage: entry.errorMessage,
  };

  try {
    mkdirSync(dirname(filePath), { recursive: true });
    appendFileSync(filePath, `${JSON.stringify(fullEntry)}\n`, 'utf-8');
  } catch (err) {
    console.warn('[logger] Failed to append request log:', err);
  }
  return fullEntry;
}

export function readRecentLogs(
  limit = 50,
  options: LoggerOptions = {}
): RequestLogEntry[] {
  const filePath = options.logFilePath ?? DEFAULT_LOG_FILE;
  if (!existsSync(filePath)) {
    return [];
  }

  try {
    const raw = readFileSync(filePath, 'utf-8');
    const lines = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    const parsed: RequestLogEntry[] = [];
    for (const line of lines) {
      try {
        const obj = JSON.parse(line) as RequestLogEntry;
        if (obj && typeof obj.timestamp === 'string') {
          parsed.push(obj);
        }
      } catch {
        // Ignore partially written or malformed log lines
      }
    }

    const boundedLimit = Math.max(1, Math.min(limit, 500));
    return parsed.slice(-boundedLimit).reverse();
  } catch (err) {
    console.warn('[logger] Failed to read request logs:', err);
    return [];
  }
}

export function clearLogs(options: LoggerOptions = {}): void {
  const filePath = options.logFilePath ?? DEFAULT_LOG_FILE;
  if (existsSync(filePath)) {
    writeFileSync(filePath, '', 'utf-8');
  }
}
