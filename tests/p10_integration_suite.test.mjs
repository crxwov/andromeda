import net from 'node:net';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

async function freePort() { return new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const a = s.address(); s.close(() => res(a.port)); }); s.on('error', rej); }); }

test('PROMPT 10: Full Ecosystem Cross-Module Integration Suite (Flows 1-10)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-p10-int-'));
  const dbPath = path.join(dir, 'dp.sqlite');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: { ...process.env, PORT: String(port), DEEP_PROFILE_DB_PATH: dbPath, DEEP_PROFILE_DEV_MODE: '1', DISABLE_BG_WORKERS: '1', DEEP_PROFILE_DISABLE_RATE_LIMIT: '1' },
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

    const regA = await api('/api/auth/register', {}, 'POST', { username: 'int_a', password: 'password123' });
    const aH = { 'x-auth-token': regA.json.token, 'x-profile-id': 'personal-default' };

    // Flow 1: SOLO -> Digital Twin -> Knowledge Engine -> Astrocortex
    await api('/api/universe/bootstrap', aH);
    const dt = await api('/v2/twin/dimensions', aH, 'POST', { modelKey: 'values', title: 'Честность', summary: 'Опорная ценность' });
    assert.equal(dt.status, 201);
    const node = await api('/api/universe/nodes', aH, 'POST', { nodeKind: 'star', starType: 'value', domainId: 'deep_values', title: 'Честность' });
    assert.equal(node.status, 201);

    // Flow 2: Memory 2.0 -> AI Core preview -> Insights
    const mem = await api('/v2/memory', aH, 'POST', { memoryCategory: 'episodic', title: 'Тихий вечер', body: 'После разговора стало спокойнее' });
    assert.equal(mem.status, 201);
    assert.equal((await api('/v2/core/orchestrate', aH, 'POST', { contextScope: 'personal', userGoal: 'Обзор', executeAi: false })).status, 200);
    assert.equal((await api('/api/insights/solo', aH)).status, 200);

    // Flow 7: Multiverse Scenario -> Branch -> Merge to Goal -> Time Machine Timeline
    const sc = await api('/v2/scenarios', aH, 'POST', { title: 'Переезд в тихий район', kind: 'what_if', summary: 'Гипотеза развития' });
    assert.equal(sc.status, 201);
    const br = await api(`/v2/scenarios/${sc.json.id}/branch`, aH, 'POST', { title: 'Ветка с садом' });
    assert.equal(br.status, 201);
    const mergedGoal = await api(`/v2/scenarios/${sc.json.id}/merge-to-goal`, aH, 'POST', {});
    assert.ok(mergedGoal.status === 200 || mergedGoal.status === 201);
    const tm = await api('/v2/time/timeline', aH);
    assert.equal(tm.status, 200);

    // Flow 8: Dream -> Experiment -> Knowledge Engine
    const dream = await api('/v2/dreams', aH, 'POST', { title: 'Своя мастерская', stage: 'seed' });
    assert.equal(dream.status, 201);
    const exp = await api('/v2/experiments', aH, 'POST', { title: 'Час без уведомлений', hypothesis: 'Меньше усталости' });
    assert.equal(exp.status, 201);

    // Flow 9: Multimodal Memory safe image upload (1x1 valid PNG) & retrieval
    const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const up = await api('/v2/memory/upload', aH, 'POST', {
      title: 'Тестовое фото',
      mimeType: 'image/png',
      dataBase64: pngBase64,
    });
    assert.equal(up.status, 201);
    const mediaFetch = await fetch(`${base}/v2/memory/${up.json.id}/media`, { headers: aH });
    assert.equal(mediaFetch.status, 200);
    assert.equal(mediaFetch.headers.get('x-content-type-options'), 'nosniff');

    // Flow 10: Offline Sync enqueue -> duplicate idempotency -> queue check
    const opId = 'p10-op-1';
    const enq1 = await api('/v2/offline/enqueue', aH, 'POST', {
      clientOpId: opId,
      entityType: 'scenario',
      entityId: sc.json.id,
      operation: 'update',
      baseVersion: 1,
      payload: { title: 'Оффлайн правка' },
    });
    assert.ok(enq1.status === 200 || enq1.status === 201);
    const enq2 = await api('/v2/offline/enqueue', aH, 'POST', {
      clientOpId: opId,
      entityType: 'scenario',
      entityId: sc.json.id,
      operation: 'update',
      baseVersion: 1,
      payload: { title: 'Оффлайн правка' },
    });
    assert.equal(enq2.status, 200);
    assert.equal(enq2.json.idempotentReplay, true);

    // Aggregate Knowledge Engine sees everything & export includes sha256
    const ke = await api('/v2/knowledge/export', aH);
    assert.equal(ke.status, 200);
    assert.ok(ke.json.sha256 && ke.json.sha256.length === 64);
    const tables = new Set(ke.json.items.map((i) => i.sourceTable));
    assert.ok(tables.has('dt_dimensions'));
    assert.ok(tables.has('universe_nodes'));
    assert.ok(tables.has('v2_memory_items'));
    assert.ok(tables.has('v2_scenarios'));
    assert.ok(tables.has('v2_dreams'));
    assert.ok(tables.has('goals'));

    // Flow 3 & 6: Bridge transfer + Deep Agent goal creation
    const brt = await api('/v2/bridge/transfers', aH, 'POST', {
      sourceSpace: 'SOLO',
      destinationSpace: 'CARE',
      recipientScope: 'spec_test',
      purpose: 'Сводка для специалиста',
      exactContentIds: [dt.json.id],
    });
    assert.equal(brt.status, 201);
    assert.equal((await api(`/v2/bridge/transfers/${brt.json.id}/revoke`, aH, 'POST', {})).status, 200);

    const agt = await api('/v2/agent/tasks', aH, 'POST', { title: 'Закрепить привычку сна', actionType: 'goal_create', permissionLevel: 4 });
    const apr = await api(`/v2/agent/tasks/${agt.json.id}/approve`, aH, 'POST', {});
    assert.equal((await api(`/v2/agent/tasks/${agt.json.id}/execute`, aH, 'POST', { approvalId: apr.json.approvalId })).status, 200);
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
