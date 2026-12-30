import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const ROOT = process.cwd();
const freePort = () => new Promise((res, rej) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
  s.on('error', rej);
});
const waitHealth = async (url) => {
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(url); if (r.ok) return r.json(); } catch {}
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

test('Phase 8 API integrity: full CRUD lifecycle across Universe/Goals/Calendar/Tracker/Memory/Assistant + DB checks', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'andromeda-p8-api-'));
  const dbPath = path.join(tmpDir, 'p8api.sqlite');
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
    const health = await waitHealth(`${base}/api/health`);
    assert.equal(health.schemaVersion, 'guide_state_v2');
    assert.equal(health.minorsCareEnabled, false);

    const reg = await call('/api/auth/register', { method: 'POST', body: { username: 'p8_owner', password: 'StrongPassword1!', setupToken } });
    assert.equal(reg.status, 200);
    const tok = reg.json.token;
    const pid = reg.json.status.allowedProfileIds[0];

    // Goals + Calendar link + delete clears goal_id
    const g = await call('/api/goals', { method: 'POST', token: tok, pid, body: { title: 'P8 Goal', category: 'Сон' } });
    assert.ok(g.status === 200 || g.status === 201);
    const cal = await call('/api/calendar', { method: 'POST', token: tok, pid, body: { title: 'P8 Step', date: '2027-02-10', time: '08:30', goalId: g.json.id } });
    assert.ok(cal.status === 200 || cal.status === 201);
    assert.equal((await call(`/api/goals/${g.json.id}`, { method: 'DELETE', token: tok, pid })).status, 200);
    const calAfter = (await call('/api/calendar', { token: tok, pid })).json.find((x) => x.id === cal.json.id);
    assert.equal(calAfter.goalId || null, null);

    // Tracker CRUD
    const ci = await call('/api/checkins', { method: 'POST', token: tok, pid, body: { date: '2026-12-30', moodLevel: 4, sleepQuality: 4, stressLevel: 2, note: 'PRIVATE_TRACKER_NOTE_P8' } });
    assert.ok(ci.status === 200 || ci.status === 201);
    assert.ok((await call('/api/checkins', { token: tok, pid })).txt.includes(ci.json.id));
    assert.equal((await call(`/api/checkins/${ci.json.id}`, { method: 'DELETE', token: tok, pid })).status, 200);

    // Universe CRUD + archive + restore + hard delete
    const n1 = await call('/api/universe/nodes', { method: 'POST', token: tok, pid, body: { title: 'P8 Star', nodeKind: 'star', domainId: 'deep_mind', description: 'PRIVATE_UNIVERSE_P8' } });
    assert.equal(n1.status, 201);
    assert.equal((await call(`/api/universe/nodes/${n1.json.id}`, { method: 'DELETE', token: tok, pid })).status, 200);
    assert.equal((await call(`/api/universe/nodes/${n1.json.id}/restore`, { method: 'POST', token: tok, pid })).status, 200);
    assert.equal((await call(`/api/universe/nodes/${n1.json.id}?hard=true`, { method: 'DELETE', token: tok, pid })).status, 200);

    // Memory CRUD
    const mem = await call('/v2/memory', { method: 'POST', token: tok, pid, body: { kind: 'note', title: 'P8 Mem', content: 'PRIVATE_MEMORY_P8', origin: 'user' } });
    assert.equal(mem.status, 201);
    assert.equal((await call(`/v2/memory/${mem.json.id}`, { method: 'PATCH', token: tok, pid, body: { title: 'P8 Mem Edited' } })).status, 200);
    assert.equal((await call(`/v2/memory/${mem.json.id}`, { method: 'DELETE', token: tok, pid })).status, 200);

    // Assistant unconfigured honest failure
    const conv = await call('/api/assistant/conversations', { method: 'POST', token: tok, pid, body: { topic: 'free_dialog', title: 'P8 Chat' } });
    assert.ok(conv.status === 200 || conv.status === 201);
    await call('/api/consent', { method: 'POST', token: tok, pid, body: { granted: true, scopes: ['ai_dialogue'] } });
    const msg = await call(`/api/assistant/conversations/${conv.json.id}/messages`, { method: 'POST', token: tok, pid, body: { text: 'Hello' } });
    assert.equal(msg.status, 401);
    assert.equal(msg.json.code, 'AI_NOT_CONFIGURED');

    // Malformed JSON rejected safely (not 5xx)
    const badJson = await fetch(`${base}/api/goals`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-auth-token': tok, 'x-profile-id': pid }, body: '{bad-json',
    });
    assert.ok(badJson.status >= 400 && badJson.status < 500);

    // SQLite integrity & FK check
    const ro = new DatabaseSync(dbPath, { readOnly: true });
    assert.equal(ro.prepare('PRAGMA integrity_check;').get().integrity_check, 'ok');
    assert.equal(ro.prepare('PRAGMA foreign_key_check;').all().length, 0);
    ro.close();
  } finally {
    await stopAndClean(srv, tmpDir);
  }
});
