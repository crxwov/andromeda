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

test('Phase 8 profile isolation: strict separation across accounts, profiles, memory, offline queue & guide state', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'andromeda-p8-iso-'));
  const dbPath = path.join(tmpDir, 'p8iso.sqlite');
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
    const txt = await r.text();
    let json = null;
    try { json = txt ? JSON.parse(txt) : null; } catch {}
    return { status: r.status, json, txt };
  };

  try {
    await waitHealth(`${base}/api/health`);
    const a = (await call('/api/auth/register', { method: 'POST', body: { username: 'iso_a', password: 'StrongPassword1!', setupToken } })).json;
    const inv = (await call('/api/auth/invites', { method: 'POST', token: a.token, body: { label: 'B', ttlHours: 24 } })).json;
    const b = (await call('/api/auth/register', { method: 'POST', body: { username: 'iso_b', password: 'StrongPassword2!', inviteCode: inv.inviteCode } })).json;
    const aPid = a.status.allowedProfileIds[0];
    const bPid = b.status.allowedProfileIds[0];

    await call('/api/goals', { method: 'POST', token: a.token, pid: aPid, body: { title: 'SECRET_GOAL_A', category: 'Сон' } });
    await call('/api/checkins', { method: 'POST', token: a.token, pid: aPid, body: { date: '2026-12-30', moodLevel: 3, sleepQuality: 3, stressLevel: 3, note: 'SECRET_DIARY_A' } });
    const memA = (await call('/v2/memory', { method: 'POST', token: a.token, pid: aPid, body: { kind: 'note', title: 'SECRET_MEM_A', content: 'PRIVATE', origin: 'user' } })).json;
    await call('/api/guide/state', { method: 'PUT', token: a.token, pid: aPid, body: { status: 'COMPLETED', guidanceLevel: 'BEGINNER', updatedAt: new Date().toISOString() } });

    // B attempts to access A via spoofed profile header & direct IDs
    for (const [u, opts] of [
      ['/api/goals', { token: b.token, pid: aPid }],
      ['/api/checkins', { token: b.token, pid: aPid }],
      ['/api/export', { token: b.token, pid: aPid }],
      ['/v2/memory', { token: b.token, pid: aPid }],
      [`/v2/memory/${memA.id}`, { method: 'PATCH', token: b.token, pid: bPid, body: { title: 'PWNED' } }],
      [`/v2/memory/${memA.id}`, { method: 'DELETE', token: b.token, pid: bPid }],
      ['/v2/offline/queue', { token: b.token, pid: aPid }],
    ]) {
      const r = await call(u, opts);
      assert.ok(!/SECRET_GOAL_A|SECRET_DIARY_A|SECRET_MEM_A/.test(r.txt), `Leak on ${u}`);
    }

    // B guide state is isolated from A
    const gB = await call('/api/guide/state', { token: b.token, pid: bPid });
    assert.equal(gB.json.exists, false);

    // Logout A revokes A token immediately without touching B
    await call('/api/auth/logout', { method: 'POST', token: a.token });
    const afterLogout = await call('/api/goals', { token: a.token, pid: aPid });
    assert.ok(afterLogout.status === 401 || afterLogout.status === 403);
    assert.equal((await call('/api/goals', { token: b.token, pid: bPid })).status, 200);
  } finally {
    await stopAndClean(srv, tmpDir);
  }
});
