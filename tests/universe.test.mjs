import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, test } from 'node:test';

const UNI_PORT = 3094;
const UNI_BASE = `http://127.0.0.1:${UNI_PORT}`;
const MOCK_AI_PORT = 3093;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-uni-'));
const dbPath = path.join(tmpDir, 'uni.sqlite');
const rollbackDbPath = path.join(tmpDir, 'rollback.sqlite');
const voiceDir = path.join(tmpDir, 'voice');
process.env.DEEP_PROFILE_DB_PATH = path.join(tmpDir, 'runner-isolated.sqlite');

let serverProc;
let mockAiServer;
const capturedAiPrompts = [];

async function api(urlPath, opts = {}) {
  const res = await fetch(`${UNI_BASE}${urlPath}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, json, text };
}

async function waitForServer(base) {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return;
    } catch {
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  throw new Error(`Server at ${base} failed to start`);
}

before(async () => {
  mockAiServer = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk.toString();
    });
    req.on('end', () => {
      capturedAiPrompts.push(body);
      let contentObj;
      if (body.includes('universe_stars')) {
        contentObj = {
          proposals: [
            {
              proposalKind: 'star',
              title: 'Паттерн утомления после долгих созвонов',
              description: 'Возможная повторяющаяся реакция на перегрузку вниманием.',
              supportingEvidence: ['Указана усталость в ответах'],
              counterevidence: ['В спокойные дни энергия выше'],
              alternativeExplanations: ['Недостаток сна или перерывов'],
              confidence: 'low',
              domainId: 'deep_wellbeing',
              personalityLayer: 'compensation_patterns',
              starType: 'pattern',
            },
            {
              proposalKind: 'hypothesis',
              title: 'Гипотеза к отклонению',
              description: 'Будет отклонена пользователем.',
              supportingEvidence: ['Фрагмент контекста'],
              counterevidence: ['Недостаточно данных'],
              alternativeExplanations: ['Случайное совпадение'],
              confidence: 'low',
              domainId: 'deep_mind',
              starType: 'hypothesis',
            },
            {
              proposalKind: 'hypothesis',
              title: 'Гипотеза к оспариванию',
              description: 'Не должна попадать в долговременную память после оспаривания.',
              supportingEvidence: ['Разовая запись'],
              counterevidence: ['Противоречит другим наблюдениям'],
              alternativeExplanations: ['Временное настроение'],
              confidence: 'low',
              domainId: 'deep_self',
              starType: 'hypothesis',
            },
          ],
        };
      } else {
        contentObj = {
          replyText: 'Тестовый ответ помощника без диагнозов.',
          evidenceBasis: 'mock-test',
          crisisDetected: false,
          suggestedGoalTitle: null,
          structuredPlan: null,
        };
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          id: 'chatcmpl-uni',
          object: 'chat.completion',
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: JSON.stringify(contentObj) },
              finish_reason: 'stop',
            },
          ],
        })
      );
    });
  });
  await new Promise((resolve) => mockAiServer.listen(MOCK_AI_PORT, '127.0.0.1', resolve));

  serverProc = spawn(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), 'server/index.ts'], {
    env: {
      ...process.env,
      PORT: String(UNI_PORT),
      HOST: '127.0.0.1',
      DEEP_PROFILE_DB_PATH: dbPath,
      DEEP_PROFILE_DEV_MODE: '1',
      DEEP_PROFILE_VOICE_DIR: voiceDir,
      DEEP_PROFILE_DISABLE_RATE_LIMIT: '1',
    },
    stdio: 'pipe',
  });
  await waitForServer(UNI_BASE);
});

after(() => {
  if (serverProc && !serverProc.killed) serverProc.kill('SIGTERM');
  if (mockAiServer) mockAiServer.close();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
  } catch {
    // Windows cleanup best effort
  }
});

test('Migration universe_v1: additive apply, idempotency, and clean rollback', async () => {
  const { migrateUniverseV1, rollbackUniverseV1 } = await import('../server/migrations/universeV1.ts');
  const testDb = new DatabaseSync(rollbackDbPath);
  testDb.exec('PRAGMA foreign_keys = ON;');
  testDb.exec('CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY, name TEXT);');
  testDb.exec('CREATE TABLE IF NOT EXISTS migration_history (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL, notes TEXT);');
  testDb.prepare("INSERT INTO profiles (id, name) VALUES ('p-keep', 'Preserved')").run();

  const tablesBefore = () =>
    testDb
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'universe_%' ORDER BY name")
      .all()
      .map((r) => r.name);

  migrateUniverseV1(testDb);
  migrateUniverseV1(testDb); // idempotent
  assert.deepEqual(tablesBefore(), [
    'universe_antinomies',
    'universe_edges',
    'universe_nodes',
    'universe_preferences',
    'universe_proposals',
  ]);
  const hist = testDb.prepare("SELECT id FROM migration_history WHERE id='universe_v1'").get();
  assert.ok(hist);

  rollbackUniverseV1(testDb);
  assert.deepEqual(tablesBefore(), []);
  const kept = testDb.prepare("SELECT name FROM profiles WHERE id='p-keep'").get();
  assert.equal(kept.name, 'Preserved');
  assert.equal(testDb.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  testDb.close();
});

test('Universe End-to-End: bootstrap, CRUD, edges, merge, 500+ culling, antinomies, constellations, Insight Centers, AI proposals, isolation & wipe', async () => {
  // 1. Register Alice & Bob + create CARE ward
  const aliceReg = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username: 'uni_alice', password: 'Password_Alice_123', displayName: 'Алиса' }),
  });
  assert.equal(aliceReg.status, 200);
  const aliceH = { 'x-auth-token': aliceReg.json.token };
  const aliceProf = (await api('/api/profiles', { headers: aliceH })).json.find((p) => p.mode === 'personal');
  assert.ok(aliceProf);
  const alicePH = { ...aliceH, 'x-profile-id': aliceProf.id };

  const bobReg = await api('/api/auth/register', {
    method: 'POST',
    headers: aliceH,
    body: JSON.stringify({ username: 'uni_bob', password: 'Password_Bob_1234', displayName: 'Боб' }),
  });
  assert.equal(bobReg.status, 200);
  const bobH = { 'x-auth-token': bobReg.json.token };
  const bobPid = bobReg.json.status.allowedProfileIds[0];
  assert.ok(bobPid);
  const bobPH = { ...bobH, 'x-profile-id': bobPid };

  // 2. Bootstrap idempotency (6 galaxies, 18 domain systems, 9 personality constellations)
  const boot1 = await api('/api/universe/bootstrap', { headers: alicePH });
  assert.equal(boot1.status, 200);
  assert.equal(boot1.json.domains.length, 18);
  assert.equal(boot1.json.personalityLayers.length, 9);
  assert.equal(boot1.json.starTypes.length, 15);

  const graph1 = await api('/api/universe/graph', { headers: alicePH });
  assert.equal(graph1.status, 200);
  const bootNodes1 = graph1.json.nodes;
  assert.equal(bootNodes1.filter((n) => n.nodeKind === 'galaxy').length, 6);
  assert.equal(bootNodes1.filter((n) => n.nodeKind === 'system').length, 18);
  assert.equal(bootNodes1.filter((n) => n.nodeKind === 'constellation').length, 9);

  const boot2 = await api('/api/universe/bootstrap', { headers: alicePH });
  assert.equal(boot2.json.created, 0);
  assert.equal(boot2.json.totalNodes, boot1.json.totalNodes);

  // 3. Manual CRUD: star, branch, private folder, multi-context edge, PATCH, soft-delete, restore, merge
  const folder = await api('/api/universe/nodes', {
    method: 'POST',
    headers: alicePH,
    body: JSON.stringify({
      nodeKind: 'folder',
      title: 'Личный дневник перегрузок',
      domainId: 'deep_wellbeing',
      isPrivateFolder: true,
      privacyScope: 'private',
    }),
  });
  assert.equal(folder.status, 201);
  assert.equal(folder.json.isPrivateFolder, true);

  const branch = await api('/api/universe/nodes', {
    method: 'POST',
    headers: alicePH,
    body: JSON.stringify({
      nodeKind: 'branch',
      title: 'Ветвь осенних изменений',
      parentId: folder.json.id,
      domainId: 'deep_wellbeing',
    }),
  });
  assert.equal(branch.status, 201);

  const starA = await api('/api/universe/nodes', {
    method: 'POST',
    headers: alicePH,
    body: JSON.stringify({
      nodeKind: 'star',
      starType: 'pattern',
      title: 'Спокойная прогулка снижает напряжение',
      description: 'Замечаю разницу после 20 минут без экрана.',
      domainId: 'deep_emotions',
      personalityLayer: 'compensation_patterns',
      parentId: branch.json.id,
      verificationStatus: 'confirmed',
      posX: 120,
      posY: 80,
    }),
  });
  assert.equal(starA.status, 201);

  const starB = await api('/api/universe/nodes', {
    method: 'POST',
    headers: alicePH,
    body: JSON.stringify({
      nodeKind: 'star',
      starType: 'value',
      title: 'Тишина вечером как опора',
      domainId: 'deep_values',
      posX: 180,
      posY: 140,
    }),
  });
  assert.equal(starB.status, 201);

  const edgeAB = await api('/api/universe/edges', {
    method: 'POST',
    headers: alicePH,
    body: JSON.stringify({
      sourceId: starA.json.id,
      targetId: starB.json.id,
      relationKind: 'supports',
      label: 'Прогулка поддерживает ценность тишины',
    }),
  });
  assert.equal(edgeAB.status, 201);

  const patched = await api(`/api/universe/nodes/${starA.json.id}`, {
    method: 'PATCH',
    headers: alicePH,
    body: JSON.stringify({ posX: 250, posY: -40, notes: 'Обновлено в тесте' }),
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.json.posX, 250);
  assert.equal(patched.json.version, 2);

  // Soft delete -> archived -> restore
  const softDel = await api(`/api/universe/nodes/${starB.json.id}`, { method: 'DELETE', headers: alicePH });
  assert.equal(softDel.status, 200);
  assert.equal(softDel.json.archived, true);
  assert.equal((await api(`/api/universe/nodes/${starB.json.id}`, { headers: alicePH })).json.node.archived, true);
  const restored = await api(`/api/universe/nodes/${starB.json.id}/restore`, { method: 'POST', headers: alicePH });
  assert.equal(restored.status, 200);
  assert.equal(restored.json.archived, false);

  // Merge starB into starA
  const merged = await api(`/api/universe/nodes/${starB.json.id}/merge`, {
    method: 'POST',
    headers: alicePH,
    body: JSON.stringify({ targetNodeId: starA.json.id }),
  });
  assert.equal(merged.status, 200);
  assert.equal(merged.json.archivedSourceId, starB.json.id);

  // 4. Sync existing records (add goal & checkin first)
  await api('/api/goals', {
    method: 'POST',
    headers: alicePH,
    body: JSON.stringify({ category: 'Привычки', title: 'Ложиться до полуночи', description: 'Сон 7.5 часов', subtasks: [] }),
  });
  await api('/api/checkins', {
    method: 'POST',
    headers: alicePH,
    body: JSON.stringify({
      date: new Date().toISOString().slice(0, 10),
      mood: 7,
      energy: 6,
      anxiety: 3,
      sleepQuality: 7,
      note: 'Спокойный день',
      tags: ['test'],
    }),
  });
  const sync1 = await api('/api/universe/sync-existing', { method: 'POST', headers: alicePH });
  assert.equal(sync1.status, 200);
  assert.ok(sync1.json.synced >= 1);
  const sync2 = await api('/api/universe/sync-existing', { method: 'POST', headers: alicePH });
  assert.equal(sync2.json.synced, 0);

  // 5. All 5 Antinomy types + timeline evolution
  const antTypes = ['internal', 'behavioral', 'contextual', 'temporal', 'value'];
  for (const t of antTypes) {
    const aRes = await api('/api/universe/antinomies', {
      method: 'POST',
      headers: alicePH,
      body: JSON.stringify({
        antinomyType: t,
        title: `Антиномия ${t}`,
        poleALabel: `Стремление A (${t})`,
        poleBLabel: `Потребность B (${t})`,
        summary: 'Исследовательское наблюдение без ярлыков.',
        contexts: ['работа', 'отдых'],
        evidence: ['Собственное наблюдение'],
      }),
    });
    assert.equal(aRes.status, 201);
    if (t === 'internal') {
      const upd = await api(`/api/universe/antinomies/${aRes.json.id}`, {
        method: 'PATCH',
        headers: alicePH,
        body: JSON.stringify({ status: 'balanced', timelineNote: 'Нашлась рабочая договорённость с собой' }),
      });
      assert.equal(upd.status, 200);
      assert.equal(upd.json.status, 'balanced');
      assert.equal(upd.json.timeline.length, 2);
    }
  }
  const ants = await api('/api/universe/antinomies', { headers: alicePH });
  assert.equal(ants.json.length, 5);

  // 6. Personality Constellations (9 layers + 8 mechanisms, no ratings/types)
  const pers = await api('/api/universe/personality', { headers: alicePH });
  assert.equal(pers.status, 200);
  assert.equal(pers.json.layers.length, 9);
  assert.equal(pers.json.mechanisms.length, 8);
  assert.ok(!JSON.stringify(pers.json).toLowerCase().includes('compatibilityscore'));

  // 7. Cross-user IDOR isolation (Bob cannot access Alice's Universe) & CARE mode isolation
  const idor = await api(`/api/universe/nodes/${starA.json.id}`, { headers: bobPH });
  assert.equal(idor.status, 404);
  const crossProfile = await api('/api/universe/bootstrap', {
    headers: { ...bobH, 'x-profile-id': aliceProf.id },
  });
  assert.equal(crossProfile.status, 403);
  assert.equal(crossProfile.json.code, 'PROFILE_FORBIDDEN');

  // Create CARE profile via Alice (owner) -> verify Universe blocked with CARE_MODE_ISOLATED
  const careProf = await api('/api/profiles', {
    method: 'POST',
    headers: aliceH,
    body: JSON.stringify({ displayName: 'CARE Adult Test', mode: 'care', ageGroup: 'adult', careRole: 'ward' }),
  });
  assert.equal(careProf.status, 201);
  const careCheck = await api('/api/universe/bootstrap', {
    headers: { ...aliceH, 'x-profile-id': careProf.json.id },
  });
  assert.equal(careCheck.status, 403);
  assert.equal(careCheck.json.code, 'CARE_MODE_ISOLATED');

  // 8. Honest 401 AI_NOT_CONFIGURED before setting AI key
  await api('/api/consent', { method: 'PUT', headers: alicePH, body: JSON.stringify({ granted: true }) });
  await api('/api/consents/granular/ai_dialogue', {
    method: 'PUT',
    headers: alicePH,
    body: JSON.stringify({ granted: true }),
  });
  await api('/api/consents/granular/memory_extraction', {
    method: 'PUT',
    headers: alicePH,
    body: JSON.stringify({ granted: true }),
  });
  const noAiRes = await api('/api/universe/proposals/generate', { method: 'POST', headers: alicePH });
  assert.equal(noAiRes.status, 401);
  assert.equal(noAiRes.json.code, 'AI_NOT_CONFIGURED');

  // 9. Configure local test AI stub -> generate proposals -> accept / reject / dispute
  const aiCfg = await api('/api/settings/server-ai', {
    method: 'POST',
    headers: aliceH,
    body: JSON.stringify({
      provider: 'openai_compatible',
      apiKey: 'sk-uni-local-mock-key-1234',
      baseUrl: `http://127.0.0.1:${MOCK_AI_PORT}/v1`,
      model: 'mock-uni-model',
      currentPassword: 'Password_Alice_123',
    }),
  });
  assert.equal(aiCfg.status, 200);

  const genRes = await api('/api/universe/proposals/generate', { method: 'POST', headers: alicePH });
  assert.equal(genRes.status, 201);
  assert.equal(genRes.json.length, 3);
  const [pAccept, pReject, pDispute] = genRes.json;

  const decAccept = await api(`/api/universe/proposals/${pAccept.id}/decide`, {
    method: 'POST',
    headers: alicePH,
    body: JSON.stringify({ decision: 'accept' }),
  });
  assert.equal(decAccept.status, 200);
  const decReject = await api(`/api/universe/proposals/${pReject.id}/decide`, {
    method: 'POST',
    headers: alicePH,
    body: JSON.stringify({ decision: 'reject' }),
  });
  assert.equal(decReject.status, 200);
  const decDispute = await api(`/api/universe/proposals/${pDispute.id}/decide`, {
    method: 'POST',
    headers: alicePH,
    body: JSON.stringify({ decision: 'dispute', userNote: 'Не согласна с этим выводом' }),
  });
  assert.equal(decDispute.status, 200);

  // Verify buildProfileMemorySnapshot end-to-end via assistant prompt:
  // with memory_extraction=true -> confirmed/accepted star included; rejected/disputed excluded!
  const convRes = await api('/api/assistant/conversations', {
    method: 'POST',
    headers: alicePH,
    body: JSON.stringify({ topic: 'free_dialog', title: 'Проверка памяти вселенной' }),
  });
  assert.equal(convRes.status, 201);
  const beforeIdx = capturedAiPrompts.length;
  const msgWithMem = await api(`/api/assistant/conversations/${convRes.json.id}/messages`, {
    method: 'POST',
    headers: alicePH,
    body: JSON.stringify({ text: 'Расскажи, что ты знаешь из моих наблюдений?' }),
  });
  assert.equal(msgWithMem.status, 200);
  const promptWithMem = capturedAiPrompts.slice(beforeIdx).join('\n');
  assert.ok(promptWithMem.includes('Спокойная прогулка снижает напряжение'));
  assert.ok(!promptWithMem.includes('Гипотеза к оспариванию'));
  assert.ok(!promptWithMem.includes('Гипотеза к отклонению'));

  // Revoke memory_extraction -> Universe stars must be excluded from prompt!
  await api('/api/consents/granular/memory_extraction', {
    method: 'PUT',
    headers: alicePH,
    body: JSON.stringify({ granted: false }),
  });
  const beforeRevokedIdx = capturedAiPrompts.length;
  const msgNoMem = await api(`/api/assistant/conversations/${convRes.json.id}/messages`, {
    method: 'POST',
    headers: alicePH,
    body: JSON.stringify({ text: 'А теперь без долгосрочной памяти?' }),
  });
  assert.equal(msgNoMem.status, 200);
  const promptRevoked = capturedAiPrompts.slice(beforeRevokedIdx).join('\n');
  assert.ok(!promptRevoked.includes('Спокойная прогулка снижает напряжение'));

  // 10. SOLO Insight Center (11 sections)
  const soloIns = await api('/api/insights/solo?periodDays=30', { headers: alicePH });
  assert.equal(soloIns.status, 200);
  assert.ok(soloIns.json.overview);
  assert.ok(soloIns.json.emotionalDynamics);
  assert.ok(soloIns.json.personalityEvolution);
  assert.ok(soloIns.json.patterns);
  assert.ok(soloIns.json.antinomies);
  assert.ok(soloIns.json.lifeTimeline);
  assert.ok(soloIns.json.goalsAndChanges);
  assert.ok(soloIns.json.resourcesAndRecovery);
  assert.ok(soloIns.json.evidenceAndHypotheses);
  assert.ok(soloIns.json.universeActivity);
  assert.ok(soloIns.json.historyOfChanges);

  // 11. DUO Insight Center (12 sections, no private draft leaks, no compatibility %)
  const ws = await api('/api/relationships', {
    method: 'POST',
    headers: alicePH,
    body: JSON.stringify({ title: 'Пара Алисы и Боба' }),
  });
  assert.equal(ws.status, 201);
  const joinRes = await api('/api/relationships/join', {
    method: 'POST',
    headers: bobPH,
    body: JSON.stringify({ inviteCode: ws.json.inviteCode, accepted: true }),
  });
  assert.equal(joinRes.status, 200);

  await api(`/api/bridge/${ws.json.id}/draft`, {
    method: 'POST',
    headers: alicePH,
    body: JSON.stringify({ mode: 'hard_to_say', privateDraftContext: 'SUPER_SECRET_DRAFT_DO_NOT_LEAK_777', useAiHelper: false }),
  });

  const duoIns = await api(`/api/insights/duo/${ws.json.id}`, { headers: bobPH });
  assert.equal(duoIns.status, 200);
  assert.ok(duoIns.json.overview && duoIns.json.overview.metrics.length > 0);
  assert.ok(duoIns.json.emotionalCloseness);
  assert.ok(duoIns.json.communication);
  assert.ok(duoIns.json.trust);
  assert.ok(duoIns.json.boundaries);
  assert.ok(duoIns.json.reciprocity);
  assert.ok(duoIns.json.care);
  assert.ok(duoIns.json.conflictDynamics);
  assert.ok(duoIns.json.agreements);
  assert.ok(duoIns.json.sharedFuture);
  assert.ok(duoIns.json.timeline);
  assert.ok(duoIns.json.development);
  assert.ok(!duoIns.text.includes('SUPER_SECRET_DRAFT_DO_NOT_LEAK_777'));
  assert.ok(!duoIns.text.toLowerCase().includes('compatibility'));

  // 12. Large graph (500+ nodes) viewport culling + search
  const bulkDb = new DatabaseSync(dbPath);
  const now = new Date().toISOString();
  const insStmt = bulkDb.prepare(`
    INSERT INTO universe_nodes (
      id, profile_id, node_kind, star_type, domain_id, pos_x, pos_y, pos_z,
      visual_size, visual_brightness, visual_color, visual_glow, orbit_speed,
      privacy_scope, source_kind, verification_status, archived, version,
      payload_enc, created_at, updated_at
    ) VALUES (?, ?, 'star', 'event', 'deep_wellbeing', ?, ?, 0, 1, 0.8, '#7db1ff', 0.6, 0.1, 'private', 'manual', 'reported', 0, 1, '{}', ?, ?)
  `);
  bulkDb.exec('BEGIN;');
  for (let i = 0; i < 520; i++) {
    insStmt.run(`bulk_${i}`, aliceProf.id, i < 10 ? 50 + i * 2 : 5000 + i * 10, i < 10 ? 50 + i : 5000, now, now);
  }
  bulkDb.exec('COMMIT;');
  bulkDb.close();

  const culled = await api('/api/universe/graph?minX=0&maxX=100&minY=0&maxY=100', { headers: alicePH });
  assert.equal(culled.status, 200);
  assert.ok(culled.json.nodes.length >= 10 && culled.json.nodes.length < 30);

  const searchHit = await api('/api/universe/search?q=прогулка', { headers: alicePH });
  assert.equal(searchHit.status, 200);
  assert.ok(searchHit.json.some((n) => n.id === starA.json.id));

  // 13. Export inclusion + Wipe cleanup of all 5 universe tables
  const exp = await api('/api/data/export', { headers: alicePH });
  assert.equal(exp.status, 200);
  assert.ok(exp.json.universe && Array.isArray(exp.json.universe.nodes));

  const wipe = await api('/api/data/wipe', { method: 'DELETE', headers: alicePH, body: JSON.stringify({ currentPassword: 'Password_Alice_123' }) });
  assert.equal(wipe.status, 200);
  const verifyDb = new DatabaseSync(dbPath);
  for (const tbl of ['universe_nodes', 'universe_edges', 'universe_antinomies', 'universe_proposals', 'universe_preferences']) {
    const cnt = verifyDb.prepare(`SELECT count(*) AS c FROM ${tbl} WHERE profile_id = ?`).get(aliceProf.id).c;
    assert.equal(cnt, 0, `${tbl} must be wiped`);
  }
  verifyDb.close();
});
