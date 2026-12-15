import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import componentsJson from '../../src/circuit/schema/components.json';

export interface DbUser {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
  updatedAt: string;
}

export interface DbAuthSession {
  token: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  expiresAt: string;
  createdAt: string;
}

export interface DbProjectSummary {
  id: string;
  userId: string | null;
  name: string;
  description: string;
  shareSlug: string;
  isPublic: boolean;
  activeVersionId: string | null;
  versionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DbCircuitVersion {
  id: string;
  projectId: string;
  versionNumber: number;
  label: string;
  circuit: Record<string, any>;
  netlist: Record<string, any> | null;
  createdAt: string;
}

export interface DbSimulationRun {
  id: string;
  projectId: string;
  versionId: string | null;
  analysisType: string;
  status: string;
  vin: number;
  vout: number;
  totalCurrentMa: number;
  totalPowerMw: number;
  results: Record<string, any> | null;
  calculations: Array<Record<string, any>>;
  explanation: string;
  createdAt: string;
}

export interface DbProjectDetail extends DbProjectSummary {
  latestVersion: DbCircuitVersion | null;
  latestSimulation: DbSimulationRun | null;
}

export interface DbStats {
  dbPath: string;
  journalMode: string;
  foreignKeys: number;
  counts: {
    users: number;
    sessions: number;
    projects: number;
    circuitVersions: number;
    simulationRuns: number;
    componentsCatalog: number;
  };
}

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'circuitai.db');
const instances = new Map<string, DatabaseSync>();

function hashPasswordNode(password: string, saltHex: string): string {
  return crypto.pbkdf2Sync(password, Buffer.from(saltHex, 'hex'), 100000, 32, 'sha256').toString('hex');
}

function verifyPasswordNode(password: string, saltHex: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashPasswordNode(password, saltHex), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      share_slug TEXT NOT NULL UNIQUE,
      is_public INTEGER NOT NULL DEFAULT 0,
      active_version_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS circuit_versions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      version_number INTEGER NOT NULL,
      label TEXT NOT NULL,
      circuit_json TEXT NOT NULL,
      netlist_json TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(project_id, version_number)
    );

    CREATE TABLE IF NOT EXISTS simulation_runs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      version_id TEXT REFERENCES circuit_versions(id) ON DELETE SET NULL,
      analysis_type TEXT NOT NULL DEFAULT 'dc',
      status TEXT NOT NULL DEFAULT 'Success',
      vin REAL NOT NULL DEFAULT 0,
      vout REAL NOT NULL DEFAULT 0,
      total_current_ma REAL NOT NULL DEFAULT 0,
      total_power_mw REAL NOT NULL DEFAULT 0,
      results_json TEXT,
      calculations_json TEXT NOT NULL DEFAULT '[]',
      explanation TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS components_catalog (
      type TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      category TEXT NOT NULL,
      spice_prefix TEXT NOT NULL,
      pin_count INTEGER NOT NULL,
      definition_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_projects_user_updated ON projects(user_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_projects_updated ON projects(updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_projects_share_slug ON projects(share_slug);
    CREATE INDEX IF NOT EXISTS idx_versions_project_num ON circuit_versions(project_id, version_number DESC);
    CREATE INDEX IF NOT EXISTS idx_sim_runs_project ON simulation_runs(project_id, created_at DESC);
  `);

  seedComponentsCatalog(db);
}

function seedComponentsCatalog(db: DatabaseSync): void {
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO components_catalog (type, display_name, category, spice_prefix, pin_count, definition_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(type) DO UPDATE SET
      display_name = excluded.display_name,
      category = excluded.category,
      spice_prefix = excluded.spice_prefix,
      pin_count = excluded.pin_count,
      definition_json = excluded.definition_json,
      updated_at = excluded.updated_at
  `);

  for (const part of componentsJson as Array<Record<string, any>>) {
    stmt.run(
      String(part.type),
      String(part.description || part.type),
      String(part.category || 'misc'),
      String(part.spicePrefix || 'X'),
      Array.isArray(part.pins) ? part.pins.length : 0,
      JSON.stringify(part),
      now
    );
  }
}

export function getDatabase(dbPath: string = process.env.CIRCUITAI_DB_PATH || DEFAULT_DB_PATH): DatabaseSync {
  const resolved = dbPath === ':memory:' ? ':memory:' : path.resolve(dbPath);
  const existing = instances.get(resolved);
  if (existing) return existing;

  if (resolved !== ':memory:') {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }
  const db = new DatabaseSync(resolved);
  initializeSchema(db);
  instances.set(resolved, db);
  return db;
}

export function closeDatabase(dbPath: string = process.env.CIRCUITAI_DB_PATH || DEFAULT_DB_PATH): void {
  const resolved = dbPath === ':memory:' ? ':memory:' : path.resolve(dbPath);
  const db = instances.get(resolved);
  if (db) {
    db.close();
    instances.delete(resolved);
  }
}

export function getDbStats(dbPath?: string): DbStats {
  const resolved = dbPath || process.env.CIRCUITAI_DB_PATH || DEFAULT_DB_PATH;
  const db = getDatabase(resolved);
  const journalRow = db.prepare('PRAGMA journal_mode').get() as { journal_mode: string } | undefined;
  const fkRow = db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number } | undefined;

  const countOf = (table: string): number => {
    const row = db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as { cnt: number };
    return Number(row?.cnt ?? 0);
  };

  return {
    dbPath: resolved === ':memory:' ? ':memory:' : path.resolve(resolved),
    journalMode: journalRow?.journal_mode || 'unknown',
    foreignKeys: Number(fkRow?.foreign_keys ?? 0),
    counts: {
      users: countOf('users'),
      sessions: countOf('sessions'),
      projects: countOf('projects'),
      circuitVersions: countOf('circuit_versions'),
      simulationRuns: countOf('simulation_runs'),
      componentsCatalog: countOf('components_catalog'),
    },
  };
}

export function registerDbUser(
  input: { name: string; email: string; password: string; role?: string },
  dbPath?: string
): { ok: true; session: DbAuthSession; user: DbUser } | { ok: false; error: string } {
  const db = getDatabase(dbPath);
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!name || name.length < 2) return { ok: false, error: 'Name must be at least 2 characters.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Please enter a valid email address.' };
  if (!password || password.length < 6) return { ok: false, error: 'Password must be at least 6 characters.' };

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
  if (existing) {
    return { ok: false, error: 'An account with this email already exists.' };
  }

  const now = new Date().toISOString();
  const id = `usr_${crypto.randomUUID()}`;
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPasswordNode(password, salt);
  const role = input.role || 'user';

  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, salt, role, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, name, email, passwordHash, salt, role, now, now);

  const session = createDbSession(id, name, email, role, dbPath);
  return {
    ok: true,
    session,
    user: { id, name, email, role, createdAt: now, updatedAt: now },
  };
}

export function loginDbUser(
  input: { email: string; password: string },
  dbPath?: string
): { ok: true; session: DbAuthSession; user: DbUser } | { ok: false; error: string } {
  const db = getDatabase(dbPath);
  const email = input.email.trim().toLowerCase();
  const row = db
    .prepare('SELECT id, name, email, password_hash, salt, role, created_at, updated_at FROM users WHERE email = ?')
    .get(email) as
    | {
        id: string;
        name: string;
        email: string;
        password_hash: string;
        salt: string;
        role: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!row || !verifyPasswordNode(input.password, row.salt, row.password_hash)) {
    return { ok: false, error: 'Invalid email or password.' };
  }

  const session = createDbSession(row.id, row.name, row.email, row.role, dbPath);
  return {
    ok: true,
    session,
    user: {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
  };
}

function createDbSession(
  userId: string,
  name: string,
  email: string,
  role: string,
  dbPath?: string
): DbAuthSession {
  const db = getDatabase(dbPath);
  const now = new Date();
  const expires = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 14); // 14 days
  const token = `sess_${crypto.randomBytes(24).toString('hex')}`;
  const createdAt = now.toISOString();
  const expiresAt = expires.toISOString();

  db.prepare(`INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`).run(
    token,
    userId,
    expiresAt,
    createdAt
  );

  return { token, userId, name, email, role, expiresAt, createdAt };
}

export function getDbSession(token: string, dbPath?: string): DbAuthSession | null {
  if (!token) return null;
  const db = getDatabase(dbPath);
  const row = db
    .prepare(
      `SELECT s.token, s.user_id, s.expires_at, s.created_at, u.name, u.email, u.role
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token) as
    | {
        token: string;
        user_id: string;
        expires_at: string;
        created_at: string;
        name: string;
        email: string;
        role: string;
      }
    | undefined;

  if (!row) return null;
  if (Date.parse(row.expires_at) <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  return {
    token: row.token,
    userId: row.user_id,
    name: row.name,
    email: row.email,
    role: row.role,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

export function deleteDbSession(token: string, dbPath?: string): boolean {
  const db = getDatabase(dbPath);
  const info = db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  return Number(info.changes) > 0;
}

export interface SaveProjectInput {
  id?: string;
  userId?: string | null;
  name: string;
  description?: string;
  versionLabel?: string;
  circuit: Record<string, any>;
  simulationResults?: Record<string, any> | null;
  calculations?: Array<Record<string, any>>;
  explanation?: string;
  isPublic?: boolean;
}

export function saveProjectWithVersion(input: SaveProjectInput, dbPath?: string): DbProjectDetail {
  const db = getDatabase(dbPath);
  const now = new Date().toISOString();
  const projectId = input.id?.trim() || input.circuit?.id || `proj_${crypto.randomUUID()}`;
  const name = input.name?.trim() || input.circuit?.name || 'Untitled Circuit';
  const description = input.description?.trim() ?? '';

  const existing = db.prepare('SELECT id, share_slug, is_public, created_at FROM projects WHERE id = ?').get(projectId) as
    | { id: string; share_slug: string; is_public: number; created_at: string }
    | undefined;

  const shareSlug = existing?.share_slug || `share_${crypto.randomBytes(6).toString('hex')}`;
  const isPublic = input.isPublic !== undefined ? (input.isPublic ? 1 : 0) : existing?.is_public ?? 0;

  if (!existing) {
    db.prepare(
      `INSERT INTO projects (id, user_id, name, description, share_slug, is_public, active_version_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)`
    ).run(projectId, input.userId ?? null, name, description, shareSlug, isPublic, now, now);
  } else {
    db.prepare(
      `UPDATE projects SET name = ?, description = ?, is_public = ?, updated_at = ? WHERE id = ?`
    ).run(name, description, isPublic, now, projectId);
  }

  const maxVerRow = db
    .prepare('SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM circuit_versions WHERE project_id = ?')
    .get(projectId) as { max_ver: number };
  const nextVersionNumber = Number(maxVerRow?.max_ver ?? 0) + 1;
  const versionId = `ver_${crypto.randomUUID()}`;
  const versionLabel = input.versionLabel?.trim() || `v${nextVersionNumber}`;
  const circuitPayload: Record<string, any> = { ...input.circuit, id: projectId, name, updatedAt: now };
  const netlistJson = circuitPayload.netlist ? JSON.stringify(circuitPayload.netlist) : null;

  db.prepare(
    `INSERT INTO circuit_versions (id, project_id, version_number, label, circuit_json, netlist_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(versionId, projectId, nextVersionNumber, versionLabel, JSON.stringify(circuitPayload), netlistJson, now);

  db.prepare('UPDATE projects SET active_version_id = ?, updated_at = ? WHERE id = ?').run(versionId, now, projectId);

  if (input.simulationResults) {
    const simId = `sim_${crypto.randomUUID()}`;
    db.prepare(
      `INSERT INTO simulation_runs (
        id, project_id, version_id, analysis_type, status, vin, vout, total_current_ma, total_power_mw,
        results_json, calculations_json, explanation, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      simId,
      projectId,
      versionId,
      String(circuitPayload.analysisType || 'dc'),
      String(input.simulationResults.status || 'Success'),
      Number(input.simulationResults.vin ?? 0),
      Number(input.simulationResults.vout ?? 0),
      Number(input.simulationResults.totalCurrentMa ?? 0),
      Number(input.simulationResults.totalPowerMw ?? 0),
      JSON.stringify(input.simulationResults),
      JSON.stringify(input.calculations || input.simulationResults.calculations || []),
      input.explanation || input.simulationResults.explanation || circuitPayload.explanation || '',
      now
    );
  }

  return getProjectById(projectId, dbPath)!;
}

function mapVersionRow(row: any): DbCircuitVersion {
  return {
    id: row.id,
    projectId: row.project_id,
    versionNumber: Number(row.version_number),
    label: row.label,
    circuit: JSON.parse(row.circuit_json),
    netlist: row.netlist_json ? JSON.parse(row.netlist_json) : null,
    createdAt: row.created_at,
  };
}

function mapSimulationRow(row: any): DbSimulationRun {
  return {
    id: row.id,
    projectId: row.project_id,
    versionId: row.version_id,
    analysisType: row.analysis_type,
    status: row.status,
    vin: Number(row.vin),
    vout: Number(row.vout),
    totalCurrentMa: Number(row.total_current_ma),
    totalPowerMw: Number(row.total_power_mw),
    results: row.results_json ? JSON.parse(row.results_json) : null,
    calculations: row.calculations_json ? JSON.parse(row.calculations_json) : [],
    explanation: row.explanation || '',
    createdAt: row.created_at,
  };
}

export function listProjects(
  options: { userId?: string | null; query?: string; limit?: number } = {},
  dbPath?: string
): DbProjectDetail[] {
  const db = getDatabase(dbPath);
  const limit = Math.min(Math.max(Number(options.limit) || 50, 1), 200);
  const q = options.query?.trim().toLowerCase() || '';

  let sql = `
    SELECT p.*, (SELECT COUNT(*) FROM circuit_versions cv WHERE cv.project_id = p.id) AS version_count
    FROM projects p
    WHERE 1=1
  `;
  const params: Array<string | number> = [];

  if (options.userId) {
    sql += ' AND (p.user_id = ? OR p.user_id IS NULL)';
    params.push(options.userId);
  }
  if (q) {
    sql += ' AND (LOWER(p.name) LIKE ? OR LOWER(p.description) LIKE ?)';
    params.push(`%${q}%`, `%${q}%`);
  }
  sql += ' ORDER BY p.updated_at DESC LIMIT ?';
  params.push(limit);

  const rows = db.prepare(sql).all(...params) as any[];
  return rows.map((row) => attachLatestToProject(db, row));
}

function attachLatestToProject(db: DatabaseSync, row: any): DbProjectDetail {
  const latestVerRow = row.active_version_id
    ? db.prepare('SELECT * FROM circuit_versions WHERE id = ?').get(row.active_version_id)
    : db.prepare('SELECT * FROM circuit_versions WHERE project_id = ? ORDER BY version_number DESC LIMIT 1').get(row.id);

  const latestSimRow = db
    .prepare('SELECT * FROM simulation_runs WHERE project_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(row.id);

  return {
    id: row.id,
    userId: row.user_id ?? null,
    name: row.name,
    description: row.description || '',
    shareSlug: row.share_slug,
    isPublic: Boolean(row.is_public),
    activeVersionId: row.active_version_id ?? null,
    versionCount: Number(row.version_count ?? 1),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    latestVersion: latestVerRow ? mapVersionRow(latestVerRow) : null,
    latestSimulation: latestSimRow ? mapSimulationRow(latestSimRow) : null,
  };
}

export function getProjectById(id: string, dbPath?: string): DbProjectDetail | null {
  const db = getDatabase(dbPath);
  const row = db
    .prepare(
      `SELECT p.*, (SELECT COUNT(*) FROM circuit_versions cv WHERE cv.project_id = p.id) AS version_count
       FROM projects p WHERE p.id = ?`
    )
    .get(id) as any;
  if (!row) return null;
  return attachLatestToProject(db, row);
}

export function getProjectByShareSlug(slug: string, dbPath?: string): DbProjectDetail | null {
  const db = getDatabase(dbPath);
  const row = db
    .prepare(
      `SELECT p.*, (SELECT COUNT(*) FROM circuit_versions cv WHERE cv.project_id = p.id) AS version_count
       FROM projects p WHERE p.share_slug = ? AND p.is_public = 1`
    )
    .get(slug) as any;
  if (!row) return null;
  return attachLatestToProject(db, row);
}

export function getProjectVersions(projectId: string, dbPath?: string): DbCircuitVersion[] {
  const db = getDatabase(dbPath);
  const rows = db
    .prepare('SELECT * FROM circuit_versions WHERE project_id = ? ORDER BY version_number DESC')
    .all(projectId) as any[];
  return rows.map(mapVersionRow);
}

export function updateProjectMeta(
  id: string,
  updates: { name?: string; description?: string; isPublic?: boolean },
  dbPath?: string
): DbProjectDetail | null {
  const db = getDatabase(dbPath);
  const existing = db.prepare('SELECT id, name, description, is_public FROM projects WHERE id = ?').get(id) as any;
  if (!existing) return null;

  const now = new Date().toISOString();
  const nextName = updates.name?.trim() || existing.name;
  const nextDesc = updates.description !== undefined ? updates.description.trim() : existing.description;
  const nextPublic = updates.isPublic !== undefined ? (updates.isPublic ? 1 : 0) : existing.is_public;

  db.prepare('UPDATE projects SET name = ?, description = ?, is_public = ?, updated_at = ? WHERE id = ?').run(
    nextName,
    nextDesc,
    nextPublic,
    now,
    id
  );
  return getProjectById(id, dbPath);
}

export function deleteProjectById(id: string, dbPath?: string): boolean {
  const db = getDatabase(dbPath);
  const info = db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  return Number(info.changes) > 0;
}

export function listCatalogComponents(category?: string, dbPath?: string): Array<Record<string, any>> {
  const db = getDatabase(dbPath);
  const rows = category
    ? (db.prepare('SELECT definition_json FROM components_catalog WHERE category = ? ORDER BY display_name').all(category) as any[])
    : (db.prepare('SELECT definition_json FROM components_catalog ORDER BY category, display_name').all() as any[]);
  return rows.map((r) => JSON.parse(r.definition_json));
}
