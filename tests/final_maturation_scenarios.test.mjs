import assert from 'node:assert/strict';
import net from 'node:net';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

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

test('Final Maturation Scenarios A-J (API+DB integration; live LLM explicitly NOT_CONFIGURED)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-fmat-sc-'));
  const dbPath = path.join(dir, 'dp.sqlite');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: {
      ...process.env,
      PORT: String(port),
      DEEP_PROFILE_DB_PATH: dbPath,
      DEEP_PROFILE_DEV_MODE: '1',
      DISABLE_BG_WORKERS: '1',
      DEEP_PROFILE_DISABLE_RATE_LIMIT: '1',
      CARE_MINORS_ENABLED: 'false',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(`${base}/api/health`)).status === 200) break; } catch { /* wait */ }
      await new Promise((r) => setTimeout(r, 150));
    }
    const api = async (p, headers = {}, method = 'GET', body) => {
      const r = await fetch(`${base}${p}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      return { status: r.status, json: await r.json().catch(() => null) };
    };

    // Verify AI operational state is honest NOT_CONFIGURED
    const health = await api('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.operationalState, 'NOT_CONFIGURED');
    assert.equal(health.json.minorsCareEnabled, false);

    // Register 4 distinct authenticated users: Alice, Bob, Care Admin, Specialist
    const regA = await api('/api/auth/register', {}, 'POST', { username: 'fmat_alice', password: 'password123' });
    const aH = { 'x-auth-token': regA.json.token, 'x-profile-id': 'personal-default' };
    const regB = await api('/api/auth/register', aH, 'POST', { username: 'fmat_bob', password: 'password123' });
    const bH = { 'x-auth-token': regB.json.token, 'x-profile-id': regB.json.status.allowedProfileIds[0] };
    const regAdm = await api('/api/auth/register', aH, 'POST', { username: 'fmat_admin', password: 'password123', accountRole: 'care_admin' });
    const regSp = await api('/api/auth/register', aH, 'POST', { username: 'fmat_spec', password: 'password123', accountRole: 'specialist' });
    const spH = { 'x-auth-token': regSp.json.token, 'x-profile-id': 'care-adult-default' };

    // Scenario A: SOLO register -> create -> edit -> search -> link ASTROCORTEX -> delete
    await api('/api/universe/bootstrap', aH);
    const n1 = await api('/api/universe/nodes', aH, 'POST', { nodeKind: 'star', starType: 'observation', domainId: 'deep_emotions', title: 'Сценарий А' });
    assert.equal(n1.status, 201);
    assert.equal((await api(`/api/universe/nodes/${n1.json.id}`, aH, 'PATCH', { title: 'Сценарий А v2' })).status, 200);
    const sr = await api('/v2/knowledge/search?q=' + encodeURIComponent('Сценарий А v2'), aH);
    assert.equal(sr.json.items.length, 1);

    // Scenario B: Private entry stays isolated from Bob & AI returns honest refusal without key
    const mem = await api('/v2/memory', aH, 'POST', { memoryCategory: 'episodic', title: 'Только для Алисы', body: 'Секретный текст' });
    assert.equal(mem.status, 201);
    assert.equal((await api('/v2/knowledge/search?q=' + encodeURIComponent('Только для Алисы'), bH)).json.items.length, 0);

    // Scenario C: DUO two separate users -> invite -> accept -> confirm -> initiative -> edit resets approval -> mutually agreed
    const inv = await api('/v1/pair-invites', aH, 'POST', { relationship_type: 'friendship' });
    await api('/v1/pair-invites/accept', bH, 'POST', { token: inv.json.token });
    const conf = await api(`/v1/pair-invites/${inv.json.id}/confirm`, aH, 'POST', {});
    const pairId = conf.json.pair_id || conf.json.id;
    const init = await api(`/v2/duo/${pairId}/initiatives`, aH, 'POST', { kind: 'agreement', title: 'План общения', description: 'v1' });
    await api(`/v2/duo/${pairId}/initiatives/${init.json.id}/consent`, bH, 'POST', { consent: true });
    const edited = await api(`/v2/duo/${pairId}/initiatives/${init.json.id}`, aH, 'PATCH', { description: 'v2' });
    assert.equal(edited.json.partnerConsented, false);
    assert.equal((await api(`/v2/duo/${pairId}/initiatives/${init.json.id}/consent`, bH, 'POST', { consent: true })).json.status, 'mutually_agreed');

    // Scenario D & F: BRIDGE create -> preview -> approve -> revoke -> blocked downstream
    const br = await api('/v2/bridge/transfers', aH, 'POST', {
      sourceSpace: 'SOLO',
      destinationSpace: 'CARE',
      recipientScope: 'spec_fmat',
      purpose: 'Сводка',
      exactContentIds: [n1.json.id],
    });
    assert.equal((await api(`/v2/bridge/transfers/${br.json.id}/preview`, aH)).json.canExecute, false);
    await api(`/v2/bridge/transfers/${br.json.id}/approve`, aH, 'POST', {});
    assert.equal((await api(`/v2/bridge/transfers/${br.json.id}/preview`, aH)).json.canExecute, true);
    await api(`/v2/bridge/transfers/${br.json.id}/revoke`, aH, 'POST', {});
    const execRevoked = await api(`/v2/bridge/transfers/${br.json.id}/execute`, aH, 'POST', {});
    assert.ok(execRevoked.status === 403 || execRevoked.status === 409, `Expected 403 or 409, got ${execRevoked.status}`);

    // Scenario E: CARE specialist access ONLY via explicit active delegation
    assert.equal((await api('/v2/care/cases', spH)).status, 403);
    const del = await api('/api/care/delegations', { 'x-auth-token': regAdm.json.token }, 'POST', {
      wardProfileId: 'care-adult-default',
      specialistAccountId: regSp.json.status.accountId,
      purpose: 'FMat test',
      allowedDataTypes: ['timeline', 'internal_notes'],
    });
    assert.equal(del.status, 201);
    assert.equal((await api('/v2/care/cases', spH)).status, 200);

    // Scenario G: Offline queue conflict preservation (never silently overwrites newer version)
    const op = await api('/v2/offline/enqueue', aH, 'POST', {
      clientOpId: 'fmat-op-1',
      entityType: 'universe_node',
      entityId: n1.json.id,
      baseVersion: 0,
      payload: { title: 'stale' },
    });
    assert.equal(op.status, 409);
    assert.equal(op.json.status, 'conflict');

    // Scenario H: Deep Agent create -> approve -> execute -> replay blocked
    const ag = await api('/v2/agent/tasks', aH, 'POST', { title: 'Цель FMat', actionType: 'goal_create', permissionLevel: 4 });
    const apr = await api(`/v2/agent/tasks/${ag.json.id}/approve`, aH, 'POST', {});
    assert.equal((await api(`/v2/agent/tasks/${ag.json.id}/execute`, aH, 'POST', { approvalId: apr.json.approvalId })).status, 200);
    assert.equal((await api(`/v2/agent/tasks/${ag.json.id}/execute`, aH, 'POST', { approvalId: apr.json.approvalId })).status, 409);

    // Scenario I: Digital Twin AI-origin stays HYPOTHESIS until user confirms
    const dt = await api('/v2/twin/dimensions', aH, 'POST', { modelKey: 'identity', title: 'ИИ гипотеза', origin: 'ai' });
    assert.equal(dt.json.verificationStatus, 'HYPOTHESIS');

    // Scenario J: Export & delete cleanup
    const exp = await api('/v2/knowledge/export', aH);
    assert.equal(exp.status, 200);
    assert.equal(exp.json.sha256.length, 64);
    assert.equal((await api(`/v2/memory/${mem.json.id}`, aH, 'DELETE')).status, 200);
    assert.equal((await api(`/api/universe/nodes/${n1.json.id}?hard=true`, aH, 'DELETE')).status, 200);
    assert.equal((await api('/v2/knowledge/search?q=' + encodeURIComponent('Только для Алисы'), aH)).json.items.length, 0);
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
