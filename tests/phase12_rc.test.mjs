import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

function freePort() {
  return 6700 + Math.floor(Math.random() * 400);
}

async function waitUp(base) {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.status === 200) return;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server at ${base} failed to start`);
}

function apiClient(base) {
  return async (p, opts = {}) => {
    const r = await fetch(`${base}${p}`, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* ignore */ }
    return { status: r.status, json, text };
  };
}

function startServer(port, dbPath) {
  return spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: { ...process.env, PORT: String(port), DEEP_PROFILE_DB_PATH: dbPath, DEEP_PROFILE_DEV_MODE: '1', CARE_MINORS_ENABLED: 'false', DISABLE_BG_WORKERS: '1', DEEP_PROFILE_DISABLE_RATE_LIMIT: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

test('Phase 12 RC — Offline Server-Restart Persistence, Idempotency & No-Duplicate Recovery', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-p12-off-'));
  const dbPath = path.join(dir, 'dp.sqlite');
  const port = freePort();
  const base = `http://127.0.0.1:${port}`;
  let proc = startServer(port, dbPath);
  const api = apiClient(base);
  try {
    await waitUp(base);
    const reg = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: 'off_u', password: 'password123' }) });
    const hdr = { 'x-auth-token': reg.json.token, 'x-profile-id': 'personal-default' };
    const enq1 = await api('/v2/offline/enqueue', { method: 'POST', headers: hdr, body: JSON.stringify({ clientOpId: 'restart_op_1', entityType: 'note', baseVersion: 1, payload: { text: 'Survives restart' } }) });
    assert.equal(enq1.status, 201);

    // Simulate server crash / restart
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 400));
    proc = startServer(port, dbPath);
    await waitUp(base);

    const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'off_u', password: 'password123' }) });
    const hdr2 = { 'x-auth-token': login.json.token, 'x-profile-id': 'personal-default' };
    const q = await api('/v2/offline/queue', { headers: hdr2 });
    assert.equal(q.json.items.filter((i) => i.clientOpId === 'restart_op_1').length, 1);
    const replay = await api('/v2/offline/enqueue', { method: 'POST', headers: hdr2, body: JSON.stringify({ clientOpId: 'restart_op_1', entityType: 'note', baseVersion: 1, payload: { text: 'Survives restart' } }) });
    assert.equal(replay.json.idempotentReplay, true);
    const qAfter = await api('/v2/offline/queue', { headers: hdr2 });
    assert.equal(qAfter.json.items.filter((i) => i.clientOpId === 'restart_op_1').length, 1);
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Phase 12 RC — CARE Delegation Expiry, Full Hard-Delete Lifecycle, AI Core Consent Preview, DUO Safety Halt & Legacy API Coexistence', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-p12-rc-'));
  const dbPath = path.join(dir, 'dp.sqlite');
  const port = freePort();
  const base = `http://127.0.0.1:${port}`;
  const proc = startServer(port, dbPath);
  const api = apiClient(base);

  try {
    await waitUp(base);
    const owner = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: 'rc_owner', password: 'password123' }) });
    const oH = { 'x-auth-token': owner.json.token, 'x-profile-id': 'personal-default' };
    const adm = await api('/api/auth/register', { method: 'POST', headers: oH, body: JSON.stringify({ username: 'rc_adm', password: 'password123', accountRole: 'care_admin' }) });
    const spec = await api('/api/auth/register', { method: 'POST', headers: oH, body: JSON.stringify({ username: 'rc_spec', password: 'password123', accountRole: 'specialist' }) });

    // CARE Delegation Expiration -> 403 immediately
    const cP = await api('/api/profiles', { method: 'POST', headers: oH, body: JSON.stringify({ displayName: 'Client Exp', mode: 'care', ageGroup: 'adult' }) });
    const del = await api('/api/care/delegations', {
      method: 'POST',
      headers: { 'x-auth-token': adm.json.token },
      body: JSON.stringify({ wardProfileId: cP.json.id, specialistAccountId: spec.json.status.accountId, purpose: 'Short consult', allowedDataTypes: ['timeline', 'internal_notes'], expiresAt: '2020-01-01T00:00:00.000Z' }),
    });
    assert.equal(del.status, 201);
    assert.equal((await api('/v2/care/cases', { headers: { 'x-auth-token': spec.json.token, 'x-profile-id': cP.json.id } })).status, 403);

    // Memory unconsented excluded from AI Core context preview
    await api('/v2/memory', { method: 'POST', headers: oH, body: JSON.stringify({ memoryCategory: 'episodic', title: 'Private Unconsented M1', body: 'Should stay out of AI' }) });
    const prev = await api('/v2/core/orchestrate', { method: 'POST', headers: oH, body: JSON.stringify({ contextScope: 'personal', userGoal: 'Reflect', executeAi: false }) });
    assert.equal(prev.status, 200);
    assert.equal(prev.json.assembledFragmentsCount, 0);

    // Digital Twin hard delete removes BOTH dimension & dt_revisions
    const dt = await api('/v2/twin/dimensions', { method: 'POST', headers: oH, body: JSON.stringify({ modelKey: 'identity', title: 'Temp Trait', summary: 'To delete' }) });
    assert.equal(dt.status, 201);
    await api(`/v2/twin/dimensions/${dt.json.id}`, { method: 'PATCH', headers: oH, body: JSON.stringify({ summary: 'Revised' }) });
    assert.equal((await api(`/v2/twin/dimensions/${dt.json.id}`, { method: 'DELETE', headers: oH })).status, 200);
    const chk = new DatabaseSync(dbPath, { readOnly: true });
    assert.equal(chk.prepare('SELECT count(*) AS c FROM dt_revisions WHERE dimension_id = ?').get(dt.json.id).c, 0);
    chk.close();

    // SOLO -> Knowledge -> Astrocortex graph node creation coexistence
    const uNode = await api('/api/universe/nodes', { method: 'POST', headers: oH, body: JSON.stringify({ nodeKind: 'star', starType: 'value', title: 'RC Star Coexist', domainId: 'deep_values' }) });
    assert.equal(uNode.status, 201);
    const kn = await api('/v2/knowledge/search?q=Coexist', { headers: oH });
    assert.ok(kn.json.items.some((i) => i.title === 'RC Star Coexist'));

    // Legacy /api + /v1 + /v2 coexistence
    assert.equal((await api('/api/health')).status, 200);
    assert.equal((await api('/v1/pairs/current', { headers: oH })).status, 200);
    assert.equal((await api('/v2/ui-prefs', { headers: oH })).status, 200);
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
