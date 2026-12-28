import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { migrateSessionHashing } from '../server/migrations/sessionHashing.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function sha256Hex(v) {
  return crypto.createHash('sha256').update(v, 'utf8').digest('hex');
}

async function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const a = s.address();
      s.close(() => res(a.port));
    });
    s.on('error', rej);
  });
}

async function waitHealth(base) {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${base}/api/health`)).status === 200) return;
    } catch {
      /* wait */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server health timeout');
}

test('DEF-HW-01 migration: legacy plaintext, mixed schema, interrupted staging table & idempotency', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-mig-hash-'));
  try {
    // 1. Legacy plaintext table
    const p1 = path.join(dir, 'legacy.sqlite');
    const db1 = new DatabaseSync(p1);
    db1.exec(`
      CREATE TABLE migration_history (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL, notes TEXT);
      CREATE TABLE auth_sessions (
        token TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        account_id TEXT,
        bound_role TEXT DEFAULT 'owner',
        last_activity_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
    `);
    db1.prepare('INSERT INTO auth_sessions VALUES (?, ?, ?, ?, ?, ?)').run(
      'raw_plaintext_token_abc123',
      'alice',
      'acct_1',
      'owner',
      new Date().toISOString(),
      '2099-01-01T00:00:00.000Z'
    );
    const r1 = migrateSessionHashing(db1);
    assert.equal(r1.rebuilt, true);
    assert.equal(r1.revokedLegacyRows, 1);
    const cols1 = db1.prepare('PRAGMA table_info(auth_sessions)').all().map((c) => c.name);
    assert.ok(cols1.includes('token_hash'));
    assert.ok(!cols1.includes('token'));
    assert.equal(db1.prepare('SELECT COUNT(*) AS c FROM auth_sessions').get().c, 0);
    // Idempotent second run
    const r1b = migrateSessionHashing(db1);
    assert.equal(r1b.rebuilt, false);
    assert.equal(r1b.revokedLegacyRows, 0);
    db1.close();

    // 2. Mixed schema (both token and token_hash) + leftover auth_sessions_next from interrupted run
    const p2 = path.join(dir, 'mixed.sqlite');
    const db2 = new DatabaseSync(p2);
    db2.exec(`
      CREATE TABLE migration_history (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL, notes TEXT);
      CREATE TABLE auth_sessions_next (x TEXT);
      CREATE TABLE auth_sessions (
        token TEXT,
        token_hash TEXT,
        username TEXT NOT NULL,
        account_id TEXT,
        bound_role TEXT DEFAULT 'owner',
        last_activity_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
    `);
    db2.prepare('INSERT INTO auth_sessions VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      'raw_mixed',
      sha256Hex('raw_mixed'),
      'bob',
      'acct_2',
      'member',
      new Date().toISOString(),
      '2099-01-01T00:00:00.000Z'
    );
    const r2 = migrateSessionHashing(db2);
    assert.equal(r2.rebuilt, true);
    assert.equal(r2.revokedLegacyRows, 1);
    assert.equal(db2.prepare("SELECT COUNT(*) AS c FROM sqlite_master WHERE name='auth_sessions_next'").get().c, 0);
    const cols2 = db2.prepare('PRAGMA table_info(auth_sessions)').all().map((c) => c.name);
    assert.ok(cols2.includes('token_hash'));
    assert.ok(!cols2.includes('token'));
    assert.equal(db2.prepare('SELECT COUNT(*) AS c FROM auth_sessions').get().c, 0);
    assert.equal(db2.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    db2.close();
  } finally {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* best effort on Windows */
    }
  }
});

test('DEF-HW-01 API & SQLite lifecycle: SHA-256 storage, zero plaintext fallback, revoke, password rotation, restore, restart & brute-force limit', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-auth-hash-'));
  const dbPath = path.join(dir, 'auth.sqlite');
  const restorePath = path.join(dir, 'auth-restored.sqlite');
  let port = await freePort();
  let base = `http://127.0.0.1:${port}`;
  const startServer = (p, targetDb, disableRateLimit = true) =>
    spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        PORT: String(p),
        DEEP_PROFILE_DB_PATH: targetDb,
      DEEP_PROFILE_DEV_MODE: '1',
        DISABLE_BG_WORKERS: '1',
        ...(disableRateLimit ? { DEEP_PROFILE_DISABLE_RATE_LIMIT: '1' } : { DEEP_PROFILE_DISABLE_RATE_LIMIT: '0' }),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  let proc = startServer(port, dbPath, false);
  const api = async (b, p, headers = {}, method = 'GET', body) => {
    const r = await fetch(`${b}${p}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, json: await r.json().catch(() => null) };
  };

  try {
    await waitHealth(base);

    // Register owner A & member B
    const regA = await api(base, '/api/auth/register', {}, 'POST', { username: 'sec_alice', password: 'StrongPassword1!' });
    assert.equal(regA.status, 200);
    const rawTokA1 = regA.json.token;
    assert.equal(rawTokA1.length, 64);
    const aH1 = { 'x-auth-token': rawTokA1, 'x-profile-id': 'personal-default' };

    const regB = await api(base, '/api/auth/register', aH1, 'POST', { username: 'sec_bob', password: 'StrongPassword2!' });
    assert.equal(regB.status, 200);
    const bProfileId = regB.json.status.allowedProfileIds[0];
    const bH = { 'x-auth-token': regB.json.token, 'x-profile-id': bProfileId };

    // Verify SQLite stores ONLY SHA-256 hash, zero raw token anywhere in auth_sessions / audit_logs / server_settings
    const dbInspect = new DatabaseSync(dbPath, { readOnly: true });
    const cols = dbInspect.prepare('PRAGMA table_info(auth_sessions)').all().map((c) => c.name);
    assert.ok(cols.includes('token_hash'));
    assert.ok(!cols.includes('token'));
    const sessRows = dbInspect.prepare('SELECT token_hash FROM auth_sessions').all();
    assert.equal(sessRows.length, 2);
    assert.ok(sessRows.some((r) => r.token_hash === sha256Hex(rawTokA1)));
    assert.ok(!sessRows.some((r) => r.token_hash === rawTokA1));
    assert.equal(dbInspect.prepare('SELECT COUNT(*) AS c FROM audit_logs WHERE detail LIKE ?').get(`%${rawTokA1}%`).c, 0);
    assert.equal(dbInspect.prepare('SELECT COUNT(*) AS c FROM server_settings WHERE value LIKE ?').get(`%${rawTokA1}%`).c, 0);
    dbInspect.close();

    // Ensure NO plaintext fallback: insert raw token directly into token_hash column and verify rejected
    const fakePlainToken = crypto.randomBytes(32).toString('hex');
    const dbMut = new DatabaseSync(dbPath);
    dbMut.prepare('INSERT INTO auth_sessions (token_hash, username, account_id, bound_role, last_activity_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      fakePlainToken,
      'sec_alice',
      regA.json.status.accountId,
      'owner',
      new Date().toISOString(),
      '2099-01-01T00:00:00.000Z'
    );
    dbMut.close();
    assert.equal((await api(base, '/api/goals', { 'x-auth-token': fakePlainToken, 'x-profile-id': 'personal-default' })).status, 401);
    assert.equal((await api(base, '/api/goals', { 'x-auth-token': crypto.randomBytes(32).toString('hex'), 'x-profile-id': 'personal-default' })).status, 401);
    assert.equal((await api(base, '/api/goals', { 'x-auth-token': 'invalid', 'x-profile-id': 'personal-default' })).status, 401);

    // Cross-profile isolation check
    assert.equal((await api(base, '/api/goals', { 'x-auth-token': regB.json.token, 'x-profile-id': 'personal-default' })).status, 403);
    assert.equal((await api(base, '/api/goals', bH)).status, 200);

    // Query parameter token strictly rejected
    assert.equal((await api(base, `/api/goals?authToken=${rawTokA1}`)).status, 401);

    // Multi-session login, safe list (no token/token_hash leaked), revoke other session
    const loginA2 = await api(base, '/api/auth/login', {}, 'POST', { username: 'sec_alice', password: 'StrongPassword1!' });
    assert.equal(loginA2.status, 200);
    const aH2 = { 'x-auth-token': loginA2.json.token, 'x-profile-id': 'personal-default' };

    const listResp = await api(base, '/api/auth/sessions', aH1);
    assert.equal(listResp.status, 200);
    const listText = JSON.stringify(listResp.json);
    assert.ok(!listText.includes(rawTokA1));
    assert.ok(!listText.includes(sha256Hex(rawTokA1)));
    assert.ok(!listText.includes(loginA2.json.token));
    assert.ok(!listText.includes(sha256Hex(loginA2.json.token)));
    const otherAlice = listResp.json.items.find((s) => s.username === 'sec_alice' && !s.current);
    assert.ok(otherAlice);
    assert.equal((await api(base, `/api/auth/sessions/${otherAlice.sessionId}`, aH1, 'DELETE')).status, 200);
    assert.equal((await api(base, '/api/goals', aH2)).status, 401);

    // Concurrent valid & invalid requests
    const conc = await Promise.all([
      api(base, '/api/goals', aH1),
      api(base, '/api/goals', aH1),
      api(base, '/api/goals', aH2),
      api(base, '/api/goals', bH),
    ]);
    assert.deepEqual(conc.map((r) => r.status), [200, 200, 401, 200]);

    // Password change rotates caller token & revokes prior session
    const chPwd = await api(base, '/api/auth/change-password', aH1, 'POST', {
      currentPassword: 'StrongPassword1!',
      newPassword: 'EvenStrongerPassword9!',
    });
    assert.equal(chPwd.status, 200);
    const aHNew = { 'x-auth-token': chPwd.json.token, 'x-profile-id': 'personal-default' };
    assert.equal((await api(base, '/api/goals', aH1)).status, 401);
    assert.equal((await api(base, '/api/goals', aHNew)).status, 200);

    // Logout & verify previously revoked token fails
    assert.equal((await api(base, '/api/auth/logout', aHNew, 'POST', {})).status, 200);
    assert.equal((await api(base, '/api/goals', aHNew)).status, 401);

    // Deleted backing account rejects lingering session
    const loginB2 = await api(base, '/api/auth/login', {}, 'POST', { username: 'sec_bob', password: 'StrongPassword2!' });
    const dbDel = new DatabaseSync(dbPath);
    dbDel.prepare('DELETE FROM auth_accounts WHERE username = ?').run('sec_bob');
    dbDel.close();
    assert.equal((await api(base, '/api/goals', { 'x-auth-token': loginB2.json.token, 'x-profile-id': bProfileId })).status, 401);

    // Brute-force per-username lockout check (with rate limit enabled!)
    let saw429 = false;
    for (let i = 0; i < 15; i++) {
      const failRes = await api(base, '/api/auth/login', {}, 'POST', { username: 'sec_alice', password: `wrong-${i}` });
      if (failRes.status === 429) {
        saw429 = true;
        break;
      }
      assert.equal(failRes.status, 401);
    }
    assert.equal(saw429, true);

    // Backup & restore drill + server restart with hashed sessions
    const dbBk = new DatabaseSync(dbPath, { readOnly: true });
    dbBk.exec(`VACUUM INTO '${restorePath.replace(/\\/g, '/')}'`);
    dbBk.close();
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    port = await freePort();
    base = `http://127.0.0.1:${port}`;
    proc = startServer(port, restorePath, true);
    await waitHealth(base);

    const loginAfterRestore = await api(base, '/api/auth/login', {}, 'POST', {
      username: 'sec_alice',
      password: 'EvenStrongerPassword9!',
    });
    assert.equal(loginAfterRestore.status, 200);
    assert.equal(
      (await api(base, '/api/goals', { 'x-auth-token': loginAfterRestore.json.token, 'x-profile-id': 'personal-default' })).status,
      200
    );
    const dbFinal = new DatabaseSync(restorePath, { readOnly: true });
    assert.equal(dbFinal.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.equal(dbFinal.prepare('PRAGMA foreign_key_check').all().length, 0);
    assert.ok(dbFinal.prepare('SELECT token_hash FROM auth_sessions WHERE token_hash = ?').get(sha256Hex(loginAfterRestore.json.token)));
    dbFinal.close();
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 400));
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* best effort on Windows */
    }
  }
});
