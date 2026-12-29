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

test('CI Cycles 3-8: Simulations/Narratives PATCH + approval reset, Knowledge pagination, Hypotheses filter/expiry, Twin summary, Bridge preview, Provider registry, Agent GET/:id', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-cic38-'));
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

    const regA = await api('/api/auth/register', {}, 'POST', { username: 'c38_a', password: 'password123' });
    const aH = { 'x-auth-token': regA.json.token, 'x-profile-id': 'personal-default' };
    const regB = await api('/api/auth/register', aH, 'POST', { username: 'c38_b', password: 'password123' });
    const bH = { 'x-auth-token': regB.json.token, 'x-profile-id': regB.json.status.allowedProfileIds[0] };

    // 1. Cycle 3C: universeMappers refactor regression
    assert.equal((await api('/api/universe/bootstrap', aH)).status, 200);
    const g = await api('/api/universe/graph', aH);
    assert.equal(g.status, 200);
    assert.ok(g.json.nodes.length >= 24);
    assert.equal((await api('/api/universe/preferences', aH)).status, 200);

    // 2. Cycle 4: simulations & narratives PATCH (+ narrative approval reset on edit)
    const sim = await api('/v2/simulations', aH, 'POST', { title: 'Смена графика', includedDomains: ['health_wellbeing'] });
    assert.equal(sim.status, 201);
    const simP = await api(`/v2/simulations/${sim.json.id}`, aH, 'PATCH', { title: 'Гибкий график', tradeOffs: ['Меньше встреч'] });
    assert.equal(simP.status, 200);
    assert.equal(simP.json.title, 'Гибкий график');

    const nar = await api('/v2/narratives', aH, 'POST', { title: 'Глава 1', narrativeText: 'Черновик' });
    assert.equal(nar.status, 201);
    assert.equal((await api(`/v2/narratives/${nar.json.id}/approve`, aH, 'POST', {})).status, 200);
    const narP = await api(`/v2/narratives/${nar.json.id}`, aH, 'PATCH', { narrativeText: 'Правка после утверждения', origin: 'ai' });
    assert.equal(narP.status, 200);
    assert.equal(narP.json.approvalState, 'ai_draft_unapproved');

    // 3. Cycle 4: Knowledge Engine pagination
    const k1 = await api('/v2/knowledge/search?limit=2&offset=0', aH);
    assert.equal(k1.status, 200);
    assert.equal(k1.json.items.length, 2);
    assert.equal(k1.json.hasMore, true);
    assert.ok(k1.json.totalMatched > 2);

    // 4. Cycle 4: Hypotheses status & expiry filtering
    const hLive = await api('/v1/hypotheses', aH, 'POST', { statement: 'Актуальная', valid_until: new Date(Date.now() + 86400_000).toISOString() });
    const hExp = await api('/v1/hypotheses', aH, 'POST', { statement: 'Истекшая', valid_until: '2020-01-01T00:00:00.000Z' });
    assert.equal(hLive.status, 201);
    assert.equal(hExp.status, 201);
    const hFiltered = await api('/v1/hypotheses?status=proposed&includeExpired=false', aH);
    assert.equal(hFiltered.status, 200);
    assert.ok(hFiltered.json.items.some((i) => i.id === hLive.json.id));
    assert.ok(!hFiltered.json.items.some((i) => i.id === hExp.json.id));

    // 5. Cycle 5: Digital Twin factual summary counts
    await api('/v2/twin/dimensions', aH, 'POST', {
      modelKey: 'values',
      title: 'Свобода',
      origin: 'ai',
      contradictingEvidence: ['Иногда комфортнее структура'],
      reviewAfter: '2020-01-01T00:00:00.000Z',
    });
    const tw = await api('/v2/twin', aH);
    assert.equal(tw.status, 200);
    assert.ok(tw.json.summary.totalDimensions >= 1);
    assert.ok(tw.json.summary.hypothesisCount >= 1);
    assert.ok(tw.json.summary.contradictionCount >= 1);
    assert.ok(tw.json.summary.staleReviewCount >= 1);

    // 6. Cycle 7: BRIDGE preview (owner ok, foreign 404, reflects approval & revoke)
    const br = await api('/v2/bridge/transfers', aH, 'POST', {
      sourceSpace: 'SOLO',
      destinationSpace: 'CARE',
      recipientScope: 'spec_preview',
      purpose: 'Предпросмотр',
      exactContentIds: ['obj_1'],
    });
    assert.equal(br.status, 201);
    assert.equal((await api(`/v2/bridge/transfers/${br.json.id}/preview`, bH)).status, 404);
    const pv1 = await api(`/v2/bridge/transfers/${br.json.id}/preview`, aH);
    assert.equal(pv1.status, 200);
    assert.equal(pv1.json.canExecute, false);
    assert.equal(pv1.json.isEpochValid, true);
    await api(`/v2/bridge/transfers/${br.json.id}/approve`, aH, 'POST', {});
    const pv2 = await api(`/v2/bridge/transfers/${br.json.id}/preview`, aH);
    assert.equal(pv2.json.canExecute, true);
    await api(`/v2/bridge/transfers/${br.json.id}/revoke`, aH, 'POST', {});
    const pv3 = await api(`/v2/bridge/transfers/${br.json.id}/preview`, aH);
    assert.equal(pv3.json.canExecute, false);
    assert.equal(pv3.json.isEpochValid, false);

    // 7. Cycle 8: AI provider registry & Deep Agent GET/:id
    const caps = await api('/v2/core/capabilities', aH);
    assert.equal(caps.status, 200);
    assert.equal(caps.json.providerRegistry.length, 3);

    const agt = await api('/v2/agent/tasks', aH, 'POST', { title: 'Инспекция задачи', permissionLevel: 2 });
    assert.equal(agt.status, 201);
    assert.equal((await api(`/v2/agent/tasks/${agt.json.id}`, bH)).status, 404);
    const agtGet = await api(`/v2/agent/tasks/${agt.json.id}`, aH);
    assert.equal(agtGet.status, 200);
    assert.ok(Array.isArray(agtGet.json.auditTrail));
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 180 });
    } catch {
      // Windows SQLite handle may linger briefly after server shutdown
    }
  }
});
