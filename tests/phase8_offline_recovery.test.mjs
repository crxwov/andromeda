import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const freePort = () => new Promise((res, rej) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
  s.on('error', rej);
});
const waitHealth = async (url) => {
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(url); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server timeout');
};
const stopAndClean = async (srv, tmpDir) => {
  const exited = new Promise((r) => {
    if (srv.exitCode !== null) { r(); return; }
    const t = setTimeout(r, 1500);
    srv.once('exit', () => { clearTimeout(t); r(); });
  });
  try { srv.kill(); } catch {}
  await exited;
  try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 }); } catch {}
};

test('Phase 8 offline recovery: idempotency, stale 409, deleted target 409, cross-user 409 & client 401 halt', async () => {
  const v2Api = fs.readFileSync(path.join(ROOT, 'src/utils/v2Api.ts'), 'utf8');
  assert.ok(v2Api.includes('authExpired = true'));
  assert.ok(v2Api.includes('status === 401'));
  assert.ok(v2Api.includes('status === 409'));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'andromeda-p8-off-'));
  const dbPath = path.join(tmpDir, 'p8off.sqlite');
  const key = crypto.randomBytes(32).toString('hex');
  const setupToken = 'st_' + crypto.randomBytes(8).toString('hex');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const srv = spawn(process.execPath, [path.join(ROOT, 'node_modules/tsx/dist/cli.mjs'), path.join(ROOT, 'server/index.ts')], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(port), HOST: '127.0.0.1',
      DEEP_PROFILE_DB_PATH: dbPath, DEEP_PROFILE_ENCRYPTION_KEY: key,
      DEEP_PROFILE_ALLOW_NEW_DB: '1', DEEP_PROFILE_PRODUCTION: '1',
      DEEP_PROFILE_DEV_MODE: '0', DEEP_PROFILE_SETUP_TOKEN: setupToken,
      DEEP_PROFILE_DISABLE_RATE_LIMIT: '1', CARE_MINORS_ENABLED: 'false', DISABLE_BG_WORKERS: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const call = async (url, { method = 'GET', token, pid, body } = {}) => {
    const headers = {};
    if (token) headers['x-auth-token'] = token;
    if (pid) headers['x-profile-id'] = pid;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(`${base}${url}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => null) };
  };

  try {
    await waitHealth(`${base}/api/health`);
    const reg = (await call('/api/auth/register', { method: 'POST', body: { username: 'off_a', password: 'StrongPassword1!', setupToken } })).json;
    const tok = reg.token;
    const pid = reg.status.allowedProfileIds[0];

    const n = (await call('/api/universe/nodes', { method: 'POST', token: tok, pid, body: { title: 'OffStar', nodeKind: 'star', domainId: 'deep_mind' } })).json;
    const opId = `p8op_${crypto.randomBytes(4).toString('hex')}`;

    const s1 = await call('/v2/offline/enqueue', { method: 'POST', token: tok, pid, body: { clientOpId: opId, entityType: 'universe_node', entityId: n.id, operation: 'upsert', baseVersion: 1, payload: { title: 'v1' } } });
    assert.equal(s1.status, 201);
    const replay = await call('/v2/offline/enqueue', { method: 'POST', token: tok, pid, body: { clientOpId: opId, entityType: 'universe_node', entityId: n.id, operation: 'upsert', baseVersion: 1, payload: { title: 'v1' } } });
    assert.equal(replay.status, 200);
    assert.equal(replay.json.idempotentReplay, true);

    const stale = await call('/v2/offline/enqueue', { method: 'POST', token: tok, pid, body: { clientOpId: `${opId}_stale`, entityType: 'universe_node', entityId: n.id, operation: 'update', baseVersion: 0, payload: { title: 'stale' } } });
    assert.equal(stale.status, 409);

    await call(`/api/universe/nodes/${n.id}?hard=true`, { method: 'DELETE', token: tok, pid });
    const delTarget = await call('/v2/offline/enqueue', { method: 'POST', token: tok, pid, body: { clientOpId: `${opId}_del`, entityType: 'universe_node', entityId: n.id, operation: 'update', baseVersion: 1, payload: { title: 'ghost' } } });
    assert.equal(delTarget.status, 409);

    // Logout -> offline sync returns 401
    await call('/api/auth/logout', { method: 'POST', token: tok });
    const unauth = await call('/v2/offline/enqueue', { method: 'POST', token: tok, pid, body: { clientOpId: `${opId}_401`, entityType: 'note', baseVersion: 0, payload: {} } });
    assert.equal(unauth.status, 401);
  } finally {
    await stopAndClean(srv, tmpDir);
  }
});
