import net from 'node:net';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

async function freePort() { return new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const a = s.address(); s.close(() => res(a.port)); }); s.on('error', rej); }); }

test('CI Cycle 1 Maturation: Offline conflicts (universe_node/digital_twin), CARE PATCH/DELETE & ward draft redaction, Agent recovery/DELETE, Extensions DELETE, Research/Social PATCH, AI epistemic helper', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-ci1-'));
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

    const owner = await api('/api/auth/register', {}, 'POST', { username: 'ci_owner', password: 'password123' });
    const oH = { 'x-auth-token': owner.json.token, 'x-profile-id': 'personal-default' };
    const admin = await api('/api/auth/register', oH, 'POST', { username: 'ci_admin', password: 'password123', accountRole: 'care_admin' });
    const spec = await api('/api/auth/register', oH, 'POST', { username: 'ci_spec', password: 'password123', accountRole: 'specialist' });
    const sH = { 'x-auth-token': spec.json.token, 'x-profile-id': 'care-adult-default' };
    const wardH = { 'x-auth-token': owner.json.token, 'x-profile-id': 'care-adult-default' };

    // 1. DEF-CI-02: Offline conflict detection for universe_node and digital_twin + queue DELETE
    await api('/api/universe/bootstrap', oH);
    const node = await api('/api/universe/nodes', oH, 'POST', { nodeKind: 'star', starType: 'observation', domainId: 'deep_mind', title: 'CI Star' });
    assert.equal(node.status, 201);
    const dt = await api('/v2/twin/dimensions', oH, 'POST', { modelKey: 'cognitive', title: 'CI Twin', summary: 'v1' });
    assert.equal(dt.status, 201);
    await api(`/v2/twin/dimensions/${dt.json.id}`, oH, 'PATCH', { summary: 'v2' });

    const confNode = await api('/v2/offline/enqueue', oH, 'POST', {
      clientOpId: 'ci-op-node',
      entityType: 'universe_node',
      entityId: node.json.id,
      operation: 'update',
      baseVersion: 0,
      payload: { title: 'stale' },
    });
    assert.equal(confNode.status, 409);
    assert.equal(confNode.json.status, 'conflict');

    const confDt = await api('/v2/offline/enqueue', oH, 'POST', {
      clientOpId: 'ci-op-dt',
      entityType: 'digital_twin',
      entityId: dt.json.id,
      operation: 'update',
      baseVersion: 1,
      payload: { summary: 'stale' },
    });
    assert.equal(confDt.status, 409);
    assert.equal(confDt.json.status, 'conflict');
    assert.equal((await api(`/v2/offline/queue/${confDt.json.id}`, oH, 'DELETE')).status, 200);

    // 2. DEF-CI-04: CARE cases PATCH (optimistic version), ward AI-draft redaction, DELETE
    const del = await api('/api/care/delegations', { 'x-auth-token': admin.json.token }, 'POST', {
      wardProfileId: 'care-adult-default',
      specialistAccountId: spec.json.status.accountId,
      purpose: 'CI Care Test',
      allowedDataTypes: ['timeline', 'internal_notes'],
    });
    assert.equal(del.status, 201);
    const cc = await api('/v2/care/cases', sH, 'POST', {
      title: 'Кейс CI',
      aiAssistedDraft: 'Внутренний AI-черновик специалиста',
      professionalConclusion: 'Начальный план',
    });
    assert.equal(cc.status, 201);
    assert.equal(cc.json.version, 1);

    // Ward sees signed conclusion but NOT unsigned specialist AI draft!
    const wardView = await api('/v2/care/cases', wardH);
    assert.equal(wardView.status, 200);
    const wardCase = wardView.json.items.find((i) => i.id === cc.json.id);
    assert.equal(wardCase.aiAssistedDraft, null);
    assert.ok(wardCase.professionalConclusion);

    // Specialist sees AI draft
    const specView = await api('/v2/care/cases', sH);
    assert.ok(specView.json.items.find((i) => i.id === cc.json.id).aiAssistedDraft);

    // Optimistic version conflict rejected, valid PATCH increments version
    assert.equal((await api(`/v2/care/cases/${cc.json.id}`, sH, 'PATCH', { status: 'closed', expectedVersion: 99 })).status, 409);
    const upd = await api(`/v2/care/cases/${cc.json.id}`, sH, 'PATCH', { status: 'in_progress', expectedVersion: 1 });
    assert.equal(upd.status, 200);
    assert.equal(upd.json.version, 2);
    assert.equal(upd.json.status, 'in_progress');
    assert.equal((await api(`/v2/care/cases/${cc.json.id}`, sH, 'DELETE')).status, 200);

    // 3. DEF-CI-05: Deep Agent DELETE + Extension DELETE
    const agt = await api('/v2/agent/tasks', oH, 'POST', { title: 'Временная задача CI', permissionLevel: 1 });
    assert.equal(agt.status, 201);
    assert.equal((await api(`/v2/agent/tasks/${agt.json.id}`, oH, 'DELETE')).status, 200);

    const ext = await api('/v2/extensions', oH, 'POST', { extKey: 'ci.sandbox.ext', name: 'CI Sandbox Ext', permissions: ['read_solo_summary'] });
    assert.equal(ext.status, 201);
    assert.equal((await api(`/v2/extensions/${ext.json.id}`, oH, 'DELETE')).status, 200);

    // 4. DEF-CI-08: Research & Social PATCH symmetry
    const resP = await api('/v2/research', oH, 'POST', { title: 'Сон и фокус' });
    assert.equal(resP.status, 201);
    const resUpd = await api(`/v2/research/${resP.json.id}`, oH, 'PATCH', { status: 'active', findings: 'Первые наблюдения' });
    assert.equal(resUpd.status, 200);
    assert.equal(resUpd.json.version, 2);
    assert.equal(resUpd.json.status, 'active');

    const soc = await api('/v2/social', oH, 'POST', { displayLabel: 'Коллега М.' });
    assert.equal(soc.status, 201);
    const socUpd = await api(`/v2/social/${soc.json.id}`, oH, 'PATCH', { communicationPreferences: 'Текстом заранее' });
    assert.equal(socUpd.status, 200);
    assert.equal(socUpd.json.communicationPreferences, 'Текстом заранее');

    // 5. DEF-CI-06: AI Core epistemic helper & hypothesis passport invariant (isolated DB env + clean close)
    process.env.DEEP_PROFILE_DB_PATH = dbPath;
    const { EPISTEMIC_TYPES, buildHypothesisPassport } = await import('../server/aiOrchestrator.ts');
    assert.equal(EPISTEMIC_TYPES.length, 7);
    const hp = buildHypothesisPassport({ statement: 'Связь с ритмом сна', origin: 'ai' });
    assert.equal(hp.is_verified_fact, false);
    assert.equal(hp.verificationStatus, 'HYPOTHESIS');
    assert.equal(hp.uncertaintyNotes.length, 2);
    const dbMod = await import('../server/db.ts');
    dbMod.db.close();

    // 6. Verify stuck executing agent task recovery in SQLite directly on isolated dbPath
    const tmpDb = new DatabaseSync(dbPath);
    tmpDb.prepare("INSERT INTO v2_agent_tasks (id, profile_id, title, action_type, target_module, permission_level, required_scope, status, payload_enc, audit_trail_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'executing', ?, '[]', ?, ?)").run(
      'agt_stuck_ci', 'personal-default', 'Stuck task', 'draft_create', 'solo', 2, 'solo_draft', '', new Date().toISOString(), new Date().toISOString()
    );
    tmpDb.close();
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
  }
  // Restart briefly with same DB to verify startup recovery runs cleanly (poll health instead of fixed 900ms sleep)
  const port2 = await freePort();
  const proc2 = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: { ...process.env, PORT: String(port2), DEEP_PROFILE_DB_PATH: dbPath, DEEP_PROFILE_DEV_MODE: '1', DISABLE_BG_WORKERS: '1', DEEP_PROFILE_DISABLE_RATE_LIMIT: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(`http://127.0.0.1:${port2}/api/health`)).status === 200) break; } catch { /* wait */ }
      await new Promise((r) => setTimeout(r, 150));
    }
    const checkDb = new DatabaseSync(dbPath, { readOnly: true });
    const row = checkDb.prepare("SELECT status FROM v2_agent_tasks WHERE id = 'agt_stuck_ci'").get();
    checkDb.close();
    assert.equal(row.status, 'failed_needs_review');
  } finally {
    proc2.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
  }
});
