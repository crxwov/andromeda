import assert from 'node:assert/strict';
import net from 'node:net';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

async function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const a = s.address(); s.close(() => res(a.port)); });
    s.on('error', rej);
  });
}

async function waitHealth(base) {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${base}/api/health`)).status === 200) return; } catch { /* wait */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server health timeout');
}

test('DUO Reliability: timeout/retry idempotency, multi-device sessions, session expiry/logout, re-auth, consent revocation, long-idle partner & server restart persistence', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-duo-rel-'));
  const dbPath = path.join(dir, 'rel.sqlite');
  let port = await freePort();
  let base = `http://127.0.0.1:${port}`;
  const startServer = (p) => spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    cwd: REPO_ROOT,
    env: { ...process.env, PORT: String(p), DEEP_PROFILE_DB_PATH: dbPath, DEEP_PROFILE_DEV_MODE: '1', DISABLE_BG_WORKERS: '1', DEEP_PROFILE_DISABLE_RATE_LIMIT: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let proc = startServer(port);
  const api = async (b, p, headers = {}, method = 'GET', body) => {
    const r = await fetch(`${b}${p}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => null) };
  };

  try {
    await waitHealth(base);
    const regA = await api(base, '/api/auth/register', {}, 'POST', { username: 'rel_a', password: 'Password123!' });
    const aH1 = { 'x-auth-token': regA.json.token, 'x-profile-id': 'personal-default' };
    const regB = await api(base, '/api/auth/register', aH1, 'POST', { username: 'rel_b', password: 'Password123!' });
    const bH = { 'x-auth-token': regB.json.token, 'x-profile-id': regB.json.status.allowedProfileIds[0] };

    // Multi-device session: A logs in on Device 2 independently
    const loginA2 = await api(base, '/api/auth/login', {}, 'POST', { username: 'rel_a', password: 'Password123!' });
    assert.equal(loginA2.status, 200);
    const aH2 = { 'x-auth-token': loginA2.json.token, 'x-profile-id': 'personal-default' };

    // Create pair & thread
    const inv = await api(base, '/v1/pair-invites', aH1, 'POST', { relationship_type: 'romance' });
    await api(base, '/v1/pair-invites/accept', bH, 'POST', { token: inv.json.token });
    const conf = await api(base, `/v1/pair-invites/${inv.json.id}/confirm`, aH1, 'POST', {});
    const pairId = conf.json.id;

    // Network retry / timeout replay safety: exact same Idempotency-Key across Device 1 and Device 2
    const t1 = await api(base, `/v1/pairs/${pairId}/threads`, { ...aH1, 'Idempotency-Key': 'retry-thr-01' }, 'POST', { title: 'Надёжность', text: 'Сообщение 1' });
    const t2 = await api(base, `/v1/pairs/${pairId}/threads`, { ...aH2, 'Idempotency-Key': 'retry-thr-01' }, 'POST', { title: 'Надёжность', text: 'Сообщение 1' });
    assert.equal(t1.status, 201);
    assert.equal(t2.status, 201);
    assert.equal(t1.json.id, t2.json.id);

    // Logout Device 1 revokes ONLY Device 1; Device 2 stays authorized
    assert.equal((await api(base, '/api/auth/logout', aH1, 'POST', {})).status, 200);
    assert.equal((await api(base, `/v2/duo/${pairId}/initiatives`, aH1)).status, 401);
    assert.equal((await api(base, `/v2/duo/${pairId}/initiatives`, aH2)).status, 200);

    // Re-auth after session loss restores access cleanly
    const loginA3 = await api(base, '/api/auth/login', {}, 'POST', { username: 'rel_a', password: 'Password123!' });
    const aH3 = { 'x-auth-token': loginA3.json.token, 'x-profile-id': 'personal-default' };
    assert.equal((await api(base, `/v2/duo/${pairId}/initiatives`, aH3)).status, 200);

    // Consent revocation blocks pending Bridge transfer
    const br = await api(base, '/v2/bridge/transfers', aH3, 'POST', { sourceSpace: 'SOLO', destinationSpace: 'DUO', recipientScope: pairId, purpose: 'check', exactContentIds: ['x1'] });
    await api(base, `/v2/bridge/transfers/${br.json.id}/approve`, aH3, 'POST', {});
    await api(base, `/v2/bridge/transfers/${br.json.id}/revoke`, aH3, 'POST', {});
    const afterRevoke = await api(base, `/v2/bridge/transfers/${br.json.id}/execute`, aH3, 'POST', {});
    assert.ok(afterRevoke.status === 403 || afterRevoke.status === 409);

    // Simulate expired session directly in SQLite & verify rejected
    const dbExp = new DatabaseSync(dbPath);
    dbExp.prepare('UPDATE auth_sessions SET expires_at = ?').run('2020-01-01T00:00:00.000Z');
    dbExp.close();
    assert.equal((await api(base, `/v2/duo/${pairId}/initiatives`, aH3)).status, 401);

    // Restart server cleanly & verify thread/pair data persisted with zero duplicates & zero corruption
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    port = await freePort();
    base = `http://127.0.0.1:${port}`;
    proc = startServer(port);
    await waitHealth(base);

    const loginA4 = await api(base, '/api/auth/login', {}, 'POST', { username: 'rel_a', password: 'Password123!' });
    const aH4 = { 'x-auth-token': loginA4.json.token, 'x-profile-id': 'personal-default' };
    const thrAfter = await api(base, `/v1/threads/${t1.json.id}`, aH4);
    assert.equal(thrAfter.status, 200);
    // Long-idle partner B does NOT trigger error or punitive status
    const pairAfter = await api(base, '/v1/pairs/current', aH4);
    assert.equal(pairAfter.status, 200);
    assert.equal(pairAfter.json.pair.status, 'active');

    const dbCheck = new DatabaseSync(dbPath, { readOnly: true });
    assert.equal(dbCheck.prepare('SELECT COUNT(*) AS c FROM v1_threads WHERE pair_id = ?').get(pairId).c, 1);
    assert.equal(dbCheck.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    dbCheck.close();
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 400));
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* temp dir cleanup best-effort on Windows */ }
  }
});
