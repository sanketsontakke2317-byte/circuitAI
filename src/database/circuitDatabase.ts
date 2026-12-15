import type { CircuitModel } from '../circuit/model/CircuitModel';
import { ALL_LIBRARY_COMPONENTS } from './componentsDb';
import { CIRCUIT_TEMPLATES } from './circuitTemplates';
import type { CircuitCalculationRecord, SavedCircuitRecord } from './types';

const DB_NAME = 'CircuitAIDB';
const DB_VERSION = 1;
const STORE_COMPONENTS = 'components';
const STORE_TEMPLATES = 'templates';
const STORE_SAVED_CIRCUITS = 'savedCircuits';
const LS_SAVED_KEY = 'circuitai_saved_circuits_v1';
const LS_SESSION_KEY = 'circuitai_session_v1';

function getAuthHeader(): Record<string, string> {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LS_SESSION_KEY) : null;
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed?.token ? { Authorization: `Bearer ${parsed.token}` } : {};
  } catch {
    return {};
  }
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
let seeded = false;

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_COMPONENTS)) {
            db.createObjectStore(STORE_COMPONENTS, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(STORE_TEMPLATES)) {
            db.createObjectStore(STORE_TEMPLATES, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(STORE_SAVED_CIRCUITS)) {
            db.createObjectStore(STORE_SAVED_CIRCUITS, { keyPath: 'id' });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

export async function initializeCircuitDatabase(): Promise<void> {
  if (seeded) return;
  seeded = true;

  const db = await openDatabase();
  if (!db) return;

  try {
    const tx = db.transaction([STORE_COMPONENTS, STORE_TEMPLATES], 'readwrite');
    const compStore = tx.objectStore(STORE_COMPONENTS);
    const tplStore = tx.objectStore(STORE_TEMPLATES);

    for (const comp of ALL_LIBRARY_COMPONENTS) {
      compStore.put(comp);
    }
    for (const tpl of CIRCUIT_TEMPLATES) {
      tplStore.put(tpl);
    }
  } catch {
    // Ignore IndexedDB seed errors; in-memory and localStorage remain available
  }
}

function readLocalSavedCircuits(): SavedCircuitRecord[] {
  try {
    const raw = localStorage.getItem(LS_SAVED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalSavedCircuits(records: SavedCircuitRecord[]): void {
  try {
    localStorage.setItem(LS_SAVED_KEY, JSON.stringify(records));
  } catch {
    // Ignore quota errors
  }
}

export async function saveCircuitRecord(
  circuit: CircuitModel,
  simulationResults?: any,
  calculations?: CircuitCalculationRecord[],
  explanation?: string
): Promise<SavedCircuitRecord> {
  await initializeCircuitDatabase();

  const record: SavedCircuitRecord = {
    id: circuit.id || `circuit_${Date.now()}`,
    name: circuit.name || 'Untitled Circuit',
    circuit: {
      ...circuit,
      updatedAt: new Date().toISOString(),
    },
    simulationResults: simulationResults || null,
    calculations: calculations || [],
    explanation: explanation || circuit.explanation || '',
    savedAt: new Date().toISOString(),
  };

  // Always mirror in localStorage for instant synchronous fallback
  const existing = readLocalSavedCircuits().filter((r) => r.id !== record.id);
  writeLocalSavedCircuits([record, ...existing].slice(0, 100));

  const db = await openDatabase();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction([STORE_SAVED_CIRCUITS], 'readwrite');
        tx.objectStore(STORE_SAVED_CIRCUITS).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // Fallback already persisted to localStorage
    }
  }

  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
        body: JSON.stringify({
          id: record.id,
          name: record.name,
          circuit: record.circuit,
          simulationResults: record.simulationResults,
          calculations: record.calculations,
          explanation: record.explanation,
        }),
      });
    } catch {
      // Offline/local mode: IndexedDB + localStorage already persisted
    }
  }

  return record;
}

export async function getSavedCircuitRecords(): Promise<SavedCircuitRecord[]> {
  await initializeCircuitDatabase();

  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    try {
      const resp = await fetch('/api/projects', { headers: getAuthHeader() });
      if (resp.ok) {
        const data = await resp.json();
        if (data?.ok && Array.isArray(data.projects) && data.projects.length > 0) {
          const mapped: SavedCircuitRecord[] = data.projects
            .filter((p: any) => p?.latestVersion?.circuit)
            .map((p: any) => ({
              id: p.id,
              name: p.name,
              circuit: p.latestVersion.circuit,
              simulationResults: p.latestSimulation?.results ?? null,
              calculations: p.latestSimulation?.calculations ?? [],
              explanation: p.latestSimulation?.explanation || p.latestVersion.circuit.explanation || '',
              savedAt: p.updatedAt,
            }));
          if (mapped.length > 0) {
            writeLocalSavedCircuits(mapped.slice(0, 100));
            return mapped;
          }
        }
      }
    } catch {
      // Fallback to IndexedDB / localStorage below
    }
  }

  const db = await openDatabase();
  if (db) {
    try {
      const records = await new Promise<SavedCircuitRecord[]>((resolve) => {
        const tx = db.transaction([STORE_SAVED_CIRCUITS], 'readonly');
        const req = tx.objectStore(STORE_SAVED_CIRCUITS).getAll();
        req.onsuccess = () => resolve((req.result as SavedCircuitRecord[]) || []);
        req.onerror = () => resolve([]);
      });
      if (records.length > 0) {
        return records.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
      }
    } catch {
      // Fallback below
    }
  }
  return readLocalSavedCircuits();
}

export async function deleteSavedCircuitRecord(id: string): Promise<void> {
  const remaining = readLocalSavedCircuits().filter((r) => r.id !== id);
  writeLocalSavedCircuits(remaining);

  const db = await openDatabase();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction([STORE_SAVED_CIRCUITS], 'readwrite');
        tx.objectStore(STORE_SAVED_CIRCUITS).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // Ignore
    }
  }

  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    try {
      await fetch(`/api/projects/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeader(),
      });
    } catch {
      // Offline fallback already removed locally
    }
  }
}

