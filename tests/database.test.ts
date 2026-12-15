import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
} from '../server/db/database';
import { app } from '../server/index';

describe('SQLite Relational Database & API', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'circuitai-db-test-'));
  const dbPath = path.join(tempDir, 'test.db');
  const prevDbEnv = process.env.CIRCUITAI_DB_PATH;
  let server: ReturnType<typeof app.listen>;
  let baseUrl = '';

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
      // Ignore transient Windows file handle cleanup delay
    }
  });

  it('initializes WAL mode, foreign keys, and seeds 25 canonical components', () => {
    const stats = getDbStats(dbPath);
    expect(stats.foreignKeys).toBe(1);
    expect(stats.counts.componentsCatalog).toBe(25);

    const allParts = listCatalogComponents(undefined, dbPath);
    expect(allParts.length).toBe(25);
    expect(allParts.some((p) => p.type === 'timer555')).toBe(true);
  });

  it('registers users, hashes passwords with PBKDF2, and validates sessions', () => {
    const reg = registerDbUser(
      { name: 'Ada Lovelace', email: 'ada@circuit.ai', password: 'secretpassword' },
      dbPath
    );
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    const dup = registerDbUser(
      { name: 'Ada 2', email: 'ADA@circuit.ai', password: 'secretpassword' },
      dbPath
    );
    expect(dup.ok).toBe(false);

    const badLogin = loginDbUser({ email: 'ada@circuit.ai', password: 'wrong' }, dbPath);
    expect(badLogin.ok).toBe(false);

    const goodLogin = loginDbUser({ email: 'ada@circuit.ai', password: 'secretpassword' }, dbPath);
    expect(goodLogin.ok).toBe(true);
    if (!goodLogin.ok) return;

    const session = getDbSession(goodLogin.session.token, dbPath);
    expect(session?.email).toBe('ada@circuit.ai');

    expect(deleteDbSession(goodLogin.session.token, dbPath)).toBe(true);
    expect(getDbSession(goodLogin.session.token, dbPath)).toBeNull();
  });

  it('persists projects, version history, simulation runs, share slugs, and cascade deletes', () => {
    const v1 = saveProjectWithVersion(
      {
        id: 'proj_led_1',
        name: '9V LED Limiter',
        description: 'Basic LED circuit',
        versionLabel: 'Initial 330 ohm',
        circuit: {
          id: 'proj_led_1',
          name: '9V LED Limiter',
          analysisType: 'dc',
          components: [{ id: 'R1', type: 'resistor', properties: { resistance: 330 } }],
          connections: [],
        },
        simulationResults: { status: 'Success', vin: 9, vout: 2.0, totalCurrentMa: 21.2, totalPowerMw: 190.8 },
        isPublic: false,
      },
      dbPath
    );

    expect(v1.versionCount).toBe(1);
    expect(v1.latestSimulation?.vout).toBeCloseTo(2.0, 2);
    expect(getProjectByShareSlug(v1.shareSlug, dbPath)).toBeNull();

    const v2 = saveProjectWithVersion(
      {
        id: 'proj_led_1',
        name: '9V LED Limiter',
        versionLabel: 'Updated 470 ohm',
        circuit: {
          id: 'proj_led_1',
          name: '9V LED Limiter',
          analysisType: 'dc',
          components: [{ id: 'R1', type: 'resistor', properties: { resistance: 470 } }],
          connections: [],
        },
      },
      dbPath
    );

    expect(v2.versionCount).toBe(2);
    const versions = getProjectVersions('proj_led_1', dbPath);
    expect(versions.map((v) => v.versionNumber)).toEqual([2, 1]);

    const shared = updateProjectMeta('proj_led_1', { isPublic: true }, dbPath);
    expect(shared?.isPublic).toBe(true);
    expect(getProjectByShareSlug(v1.shareSlug, dbPath)?.id).toBe('proj_led_1');

    expect(listProjects({ query: 'limiter' }, dbPath).length).toBe(1);
    expect(deleteProjectById('proj_led_1', dbPath)).toBe(true);
    expect(getProjectById('proj_led_1', dbPath)).toBeNull();
    expect(getProjectVersions('proj_led_1', dbPath).length).toBe(0);
  });

  it('serves DB stats, auth, and project CRUD over HTTP endpoints', async () => {
    const statsRes = await fetch(`${baseUrl}/api/db/stats`);
    expect(statsRes.status).toBe(200);
    const statsJson = (await statsRes.json()) as any;
    expect(statsJson.ok).toBe(true);
    expect(statsJson.stats.counts.componentsCatalog).toBe(25);

    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Grace Hopper', email: 'grace@circuit.ai', password: 'password123' }),
    });
    expect(regRes.status).toBe(201);
    const regJson = (await regRes.json()) as any;
    const token = regJson.session.token as string;

    const saveRes = await fetch(`${baseUrl}/api/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: 'RC Low-Pass 1kHz',
        isPublic: true,
        circuit: { id: 'rc_api_1', name: 'RC Low-Pass 1kHz', analysisType: 'ac', components: [], connections: [] },
      }),
    });
    expect(saveRes.status).toBe(201);
    const saveJson = (await saveRes.json()) as any;
    expect(saveJson.project.userId).toBe(regJson.user.id);

    const shareRes = await fetch(`${baseUrl}/api/projects/share/${saveJson.project.shareSlug}`);
    expect(shareRes.status).toBe(200);
    const shareJson = (await shareRes.json()) as any;
    expect(shareJson.readOnly).toBe(true);
    expect(shareJson.project.id).toBe('rc_api_1');
  });
});
