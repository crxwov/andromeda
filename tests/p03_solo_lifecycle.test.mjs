import net from 'node:net';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

async function freePort() { return new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const a = s.address(); s.close(() => res(a.port)); }); s.on('error', rej); }); }

test('PROMPT 03: DEEP SOLO 18-domain lifecycle, hypothesis non-promotion, Knowledge Graph & deletion', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-p03-solo-'));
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

    const { SOLO_DOMAINS_18 } = await import('../shared/types.ts');
    const reg = await api('/api/auth/register', {}, 'POST', { username: 'p03_solo', password: 'password123' });
    assert.equal(reg.status, 200);
    const hdr = { 'x-auth-token': reg.json.token, 'x-profile-id': 'personal-default' };

    // 1. Bootstrap universe & confirm all 18 SOLO domains exist
    const boot = await api('/api/universe/bootstrap', hdr);
    assert.equal(boot.status, 200);
    const graph = await api('/api/universe/graph', hdr);
    assert.equal(graph.status, 200);
    const seededDomains = new Set(graph.json.nodes.map((n) => n.domainId).filter(Boolean));
    assert.equal(SOLO_DOMAINS_18.length, 18);
    for (const d of SOLO_DOMAINS_18) {
      assert.ok(seededDomains.has(d.id), `Missing seeded domain: ${d.id}`);
    }

    // 2. Create manual entries & link them
    const nodeA = await api('/api/universe/nodes', hdr, 'POST', {
      nodeKind: 'star',
      starType: 'observation',
      domainId: 'deep_emotions',
      title: 'Утренняя ясность',
      description: 'Запись наблюдения после сна',
      verificationStatus: 'user_confirmed',
    });
    assert.equal(nodeA.status, 201);
    const nodeB = await api('/api/universe/nodes', hdr, 'POST', {
      nodeKind: 'star',
      starType: 'goal',
      domainId: 'deep_goals',
      title: 'Ритм отдыха',
      description: 'Цель на месяц',
    });
    assert.equal(nodeB.status, 201);
    const edge = await api('/api/universe/edges', hdr, 'POST', {
      sourceId: nodeA.json.id,
      targetId: nodeB.json.id,
      relationKind: 'resonates',
    });
    assert.equal(edge.status, 201);

    // 3. Memory 2.0 create
    const mem = await api('/v2/memory', hdr, 'POST', {
      memoryCategory: 'episodic',
      title: 'Спокойная прогулка',
      body: 'Личный дневник без принуждения',
      tags: ['walk', 'solo'],
    });
    assert.equal(mem.status, 201);

    // 4. Digital Twin: AI origin must NEVER self-promote on POST or PATCH
    const dt = await api('/v2/twin/dimensions', hdr, 'POST', {
      modelKey: 'emotional',
      title: 'Гипотеза о восстановлении',
      summary: 'ИИ предположил связь с тишиной',
      origin: 'ai',
      verificationStatus: 'USER_CONFIRMED',
    });
    assert.equal(dt.status, 201);
    assert.equal(dt.json.verificationStatus, 'HYPOTHESIS');

    const dtAiPatch = await api(`/v2/twin/dimensions/${dt.json.id}`, hdr, 'PATCH', {
      origin: 'ai',
      action: 'confirm',
    });
    assert.equal(dtAiPatch.status, 200);
    assert.equal(dtAiPatch.json.verificationStatus, 'HYPOTHESIS');

    const dtUserPatch = await api(`/v2/twin/dimensions/${dt.json.id}`, hdr, 'PATCH', { action: 'confirm' });
    assert.equal(dtUserPatch.status, 200);
    assert.equal(dtUserPatch.json.verificationStatus, 'USER_CONFIRMED');

    // 5. v1 Hypothesis lifecycle: POST -> GET -> PATCH -> Knowledge Graph -> DELETE
    const hyp = await api('/v1/hypotheses', hdr, 'POST', {
      statement: 'Вечерняя тишина снижает напряжение',
      basis: 'Три личные записи подряд',
      counterevidence: ['В шумный вторник тоже было спокойно'],
      alternative_explanations: ['Меньше рабочих задач'],
    });
    assert.equal(hyp.status, 201);
    assert.equal(hyp.json.status, 'proposed');

    const hypList = await api('/v1/hypotheses', hdr);
    assert.equal(hypList.status, 200);
    assert.equal(hypList.json.items.length, 1);

    const hypPatch = await api(`/v1/hypotheses/${hyp.json.id}`, hdr, 'PATCH', {
      status: 'needs_more_evidence',
      user_reaction: 'Проверю ещё неделю',
    });
    assert.equal(hypPatch.status, 200);
    assert.equal(hypPatch.json.status, 'needs_more_evidence');
    assert.equal(hypPatch.json.is_verified_fact, false);

    // 6. Verify Knowledge Engine aggregates node, memory, twin, hypothesis
    const kSearch = await api('/v2/knowledge/search', hdr);
    assert.equal(kSearch.status, 200);
    const tables = new Set(kSearch.json.items.map((i) => i.sourceTable));
    assert.ok(tables.has('universe_nodes'));
    assert.ok(tables.has('v2_memory_items'));
    assert.ok(tables.has('dt_dimensions'));
    assert.ok(tables.has('v1_hypotheses'));

    // 7. Solo Insights & Core isolation preview
    const ins = await api('/api/insights/solo', hdr);
    assert.equal(ins.status, 200);
    const core = await api('/v2/core/orchestrate', hdr, 'POST', {
      contextScope: 'relationship',
      userGoal: 'Проверка изоляции',
      executeAi: false,
    });
    assert.equal(core.status, 200);
    assert.equal(core.json.contextIsolationEnforced, true);
    assert.equal(core.json.autoExecuted, false);
    assert.equal(core.json.assembledFragmentsCount, 0);

    // 8. Edit & Delete cleanup; deleted memory & hypothesis disappear from Knowledge Engine
    const nodePatch = await api(`/api/universe/nodes/${nodeA.json.id}`, hdr, 'PATCH', { title: 'Утренняя ясность (обновлено)' });
    assert.equal(nodePatch.status, 200);
    assert.equal(nodePatch.json.title, 'Утренняя ясность (обновлено)');

    assert.equal((await api(`/v2/memory/${mem.json.id}`, hdr, 'DELETE')).status, 200);
    assert.equal((await api(`/v1/hypotheses/${hyp.json.id}`, hdr, 'DELETE')).status, 200);
    assert.equal((await api(`/v2/twin/dimensions/${dt.json.id}`, hdr, 'DELETE')).status, 200);
    assert.equal((await api(`/api/universe/nodes/${nodeA.json.id}?hard=true`, hdr, 'DELETE')).status, 200);
    assert.equal((await api(`/api/universe/nodes/${nodeB.json.id}?hard=true`, hdr, 'DELETE')).status, 200);

    const kAfter = await api('/v2/knowledge/search?q=' + encodeURIComponent('Вечерняя тишина'), hdr);
    assert.equal(kAfter.json.items.length, 0);
    const kMemAfter = await api('/v2/knowledge/search?q=' + encodeURIComponent('Спокойная прогулка'), hdr);
    assert.equal(kMemAfter.json.items.length, 0);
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
