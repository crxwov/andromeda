import { stopProcessAndRemoveDir } from './helpers/stopAndClean.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { migrateCoreV1 } from '../server/migrations/coreV1.ts';
import { migrateCoreV2 } from '../server/migrations/coreV2.ts';
import { migrateEcosystemV2, rollbackEcosystemV2 } from '../server/migrations/ecosystemV2.ts';
import { migrateUpPhaseA } from '../server/migrations/phaseA.ts';
import { migrateUniverseV1 } from '../server/migrations/universeV1.ts';
import { initSchemaV4 } from '../server/modules/schemaV4.ts';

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

test('Migration ecosystem_v20: additive apply (20 tables), idempotency & lossless rollback', () => {
  const backupPath = path.resolve('server/backups/deep-profile-pre-v2.0.sqlite');
  const useRealBackup = fs.existsSync(backupPath);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-v20-mig-'));
  const dbPath = path.join(dir, 'test.sqlite');
  const d = useRealBackup ? (fs.copyFileSync(backupPath, dbPath), new DatabaseSync(dbPath)) : new DatabaseSync(dbPath);
  try {
    if (!useRealBackup) {
      d.exec(`
        CREATE TABLE migration_history (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL, notes TEXT NOT NULL);
        CREATE TABLE legacy_canary (id TEXT PRIMARY KEY, val TEXT NOT NULL);
        INSERT INTO legacy_canary VALUES ('v20_c1', 'intact');
      `);
    }
    const before = d.prepare("SELECT count(*) AS c FROM sqlite_master WHERE type='table'").get().c;
    if (useRealBackup) assert.equal(before, 69);

    const first = migrateEcosystemV2(d);
    assert.equal(first.applied, true);
    const after = d.prepare("SELECT count(*) AS c FROM sqlite_master WHERE type='table'").get().c;
    assert.equal(after, before + 20);

    const second = migrateEcosystemV2(d);
    assert.equal(second.applied, false);

    const rb = rollbackEcosystemV2(d);
    assert.equal(rb.rolledBack, true);
    const afterRb = d.prepare("SELECT count(*) AS c FROM sqlite_master WHERE type='table'").get().c;
    assert.equal(afterRb, before);
    if (!useRealBackup) {
      assert.equal(d.prepare('SELECT val FROM legacy_canary WHERE id = ?').get('v20_c1')?.val, 'intact');
    }
    assert.equal(d.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  } finally {
    d.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
  }
});

test('DEEP PROFILE 2.0 Full Acceptance Suite (A-V): Twin, Time, WhatIf/Multiverse, Dreams, SelfLab, Agent L0-L5, Studio, Research, Knowledge, Memory 2.0, Social, Extensions, Offline, AdaptiveUI, DUO/CARE/BRIDGE 2.0', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-v20-e2e-'));
  const dbPath = path.join(dir, 'deep-profile.sqlite');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: {
      ...process.env,
      PORT: String(port),
      DEEP_PROFILE_DB_PATH: dbPath,
      DEEP_PROFILE_DEV_MODE: '1',
      CARE_MINORS_ENABLED: 'false',
      DEEP_PROFILE_DISABLE_RATE_LIMIT: '1',
      DISABLE_BG_WORKERS: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const api = async (urlPath, opts = {}) => {
    const r = await fetch(`${base}${urlPath}`, {
      ...opts,
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* ignore */ }
    return { status: r.status, json, text };
  };

  try {
    // Wait for server startup
    let up = false;
    for (let i = 0; i < 40; i++) {
      try {
        const h = await api('/api/health');
        if (h.status === 200) { up = true; break; }
      } catch { /* wait */ }
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.equal(up, true, 'Server must start cleanly');

    // Setup owner (Alice), second user (Bob), and care_admin
    const regA = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: 'alice_v2', password: 'password123', displayName: 'Alice V2' }) });
    assert.equal(regA.status, 200);
    const aH = { 'x-auth-token': regA.json.token, 'x-profile-id': 'personal-default' };

    // Unauthenticated /v2 access MUST be rejected (401)
    assert.equal((await api('/v2/twin')).status, 401);

    // CARE profile MUST be isolated from SOLO /v2/twin; owner creates care_admin & specialist
    const regAdmin = await api('/api/auth/register', { method: 'POST', headers: aH, body: JSON.stringify({ username: 'admin_v2', password: 'password123', accountRole: 'care_admin' }) });
    assert.equal(regAdmin.status, 200);
    const adminH = { 'x-auth-token': regAdmin.json.token, 'x-profile-id': 'care-adult-default' };
    assert.equal((await api('/v2/care/cases', { headers: adminH })).status, 403);

    // Minors CARE profile MUST remain blocked; delegated specialist allowed on adult CARE only
    const specReg = await api('/api/auth/register', { method: 'POST', headers: aH, body: JSON.stringify({ username: 'spec_v2', password: 'password123', accountRole: 'specialist' }) });
    assert.equal(specReg.status, 200);
    const specAccountId = specReg.json.status.accountId;
    const delRes = await api('/api/care/delegations', {
      method: 'POST',
      headers: { 'x-auth-token': regAdmin.json.token },
      body: JSON.stringify({ wardProfileId: 'care-adult-default', specialistAccountId: specAccountId, purpose: 'Adult care v2', allowedDataTypes: ['timeline', 'internal_notes'] }),
    });
    assert.equal(delRes.status, 201);
    const specAdultH = { 'x-auth-token': specReg.json.token, 'x-profile-id': 'care-adult-default' };
    const specMinorH = { 'x-auth-token': specReg.json.token, 'x-profile-id': 'care-demo-teen' };
    assert.equal((await api('/v2/care/cases', { headers: specMinorH })).status, 403);
    assert.equal((await api('/v2/twin', { headers: specAdultH })).status, 403);

    // U: CARE 2.0 adult specialist case (AI draft strictly distinct from professional conclusion)
    const careCase = await api('/v2/care/cases', {
      method: 'POST',
      headers: specAdultH,
      body: JSON.stringify({ title: 'Вводная встреча', aiAssistedDraft: 'Черновик резюме', professionalConclusion: 'Оценка специалиста' }),
    });
    assert.equal(careCase.status, 201);
    assert.equal(careCase.json.aiDiagnosesAllowed, false);

    // A: Digital Twin (17 models, AI cannot auto-confirm, freeze works, snapshot diff, export)
    const dtAi = await api('/v2/twin/dimensions', {
      method: 'POST',
      headers: aH,
      body: JSON.stringify({ modelKey: 'values', title: 'Автономия', origin: 'ai', verificationStatus: 'USER_CONFIRMED', supportingEvidence: ['Выбор самостоятельных проектов'] }),
    });
    assert.equal(dtAi.status, 201);
    assert.equal(dtAi.json.verificationStatus, 'HYPOTHESIS'); // AI downgraded!

    const snap1 = await api('/v2/twin/snapshots', { method: 'POST', headers: aH, body: JSON.stringify({ label: 'База' }) });
    assert.equal(snap1.status, 201);

    const confirmed = await api(`/v2/twin/dimensions/${dtAi.json.id}`, { method: 'PATCH', headers: aH, body: JSON.stringify({ action: 'confirm' }) });
    assert.equal(confirmed.json.verificationStatus, 'USER_CONFIRMED');

    const diff = await api(`/v2/twin/compare?from=${snap1.json.id}`, { headers: aH });
    assert.equal(diff.json.changed.length, 1);

    await api('/v2/twin/settings', { method: 'PUT', headers: aH, body: JSON.stringify({ updatesFrozen: true }) });
    assert.equal((await api('/v2/twin/dimensions', { method: 'POST', headers: aH, body: JSON.stringify({ modelKey: 'goals', title: 'Заблокировано' }) })).status, 409);
    await api('/v2/twin/settings', { method: 'PUT', headers: aH, body: JSON.stringify({ updatesFrozen: false }) });
    const dtExp = await api('/v2/twin/export', { headers: aH });
    assert.equal(typeof dtExp.json.sha256, 'string');

    // B & D: What-If & Multiverse (branch, compare without best score, outcome review, merge to goal)
    const sc1 = await api('/v2/scenarios', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Смена направления', risks: ['Снижение дохода'], uncertainties: ['Рынок'], milestones: ['Тестовый проект'] }) });
    assert.equal(sc1.status, 201);
    const br1 = await api(`/v2/scenarios/${sc1.json.id}/branch`, { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Плавный переход' }) });
    assert.equal(br1.status, 201);
    assert.equal(br1.json.kind, 'multiverse_branch');
    const cmp = await api(`/v2/scenarios/compare?ids=${sc1.json.id},${br1.json.id}`, { headers: aH });
    assert.equal(cmp.json.autoBestScenarioDeclared, false);
    const merged = await api(`/v2/scenarios/${sc1.json.id}/merge-to-goal`, { method: 'POST', headers: aH, body: JSON.stringify({}) });
    assert.equal(merged.status, 201);

    // C: Time Machine (separates recorded vs hypothetical)
    const tm = await api('/v2/time/timeline?mode=ALL', { headers: aH });
    assert.equal(tm.status, 200);
    assert.ok(tm.json.items.some((i) => i.provenance === 'hypothetical'));

    // E: Dream to Reality
    const drm = await api('/v2/dreams', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Записать альбом', stage: 'DREAM' }) });
    assert.equal(drm.status, 201);
    const drmArch = await api(`/v2/dreams/${drm.json.id}`, { method: 'PATCH', headers: aH, body: JSON.stringify({ status: 'archived_without_shame', promoteToGoal: true }) });
    assert.equal(drmArch.json.status, 'archived_without_shame');
    assert.ok(drmArch.json.linkedGoalId);

    // F: Self Lab (unsafe blocked 422, safe allowed & stoppable)
    assert.equal((await api('/v2/experiments', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Не спать 48 часов', question: 'Депривация сна' }) })).status, 422);
    const expOk = await api('/v2/experiments', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Утренняя прогулка 15 мин', question: 'Как влияет на ясность' }) });
    assert.equal(expOk.status, 201);
    const expStop = await api(`/v2/experiments/${expOk.json.id}`, { method: 'PATCH', headers: aH, body: JSON.stringify({ decision: 'stop', addObservation: 'Стало спокойнее' }) });
    assert.equal(expStop.json.decision, 'stop');

    // G: Deep Agent L0-L5 (unapproved execution MUST return 403)
    const agTask = await api('/v2/agent/tasks', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Создать цель отдыха', permissionLevel: 4, actionType: 'goal_create' }) });
    assert.equal(agTask.status, 201);
    assert.equal((await api(`/v2/agent/tasks/${agTask.json.id}/execute`, { method: 'POST', headers: aH })).status, 403);
    const agApr = await api(`/v2/agent/tasks/${agTask.json.id}/approve`, { method: 'POST', headers: aH });
    assert.ok(agApr.json.approvalId);
    const agDone = await api(`/v2/agent/tasks/${agTask.json.id}/execute`, { method: 'POST', headers: aH, body: JSON.stringify({ approvalId: agApr.json.approvalId }) });
    assert.equal(agDone.json.status, 'completed');

    // H, I, K, N, O, Q: Simulator, Creative, Narrative, Anticipation, Social, Research
    assert.equal((await api('/v2/simulations', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Переезд', includedDomains: ['living_environment', 'relationships'] }) })).status, 201);
    const crt = await api('/v2/creative', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Фотоэссе', kind: 'visual' }) });
    assert.equal(crt.json.mediaGenerationAvailable, false);
    const nar = await api('/v2/narratives', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Новая глава', origin: 'ai', narrativeText: 'Черновик' }) });
    assert.equal(nar.json.approvalState, 'ai_draft_unapproved');
    assert.equal((await api(`/v2/narratives/${nar.json.id}/approve`, { method: 'POST', headers: aH })).json.approvalState, 'user_approved');
    const ant = await api('/v2/anticipations', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Сложный разговор' }) });
    assert.equal((await api(`/v2/anticipations/${ant.json.id}/reflect`, { method: 'POST', headers: aH, body: JSON.stringify({ whatHappened: 'Поговорили спокойно' }) })).json.status, 'reflected');
    const soc = await api('/v2/social', { method: 'POST', headers: aH, body: JSON.stringify({ displayLabel: 'Алексей' }) });
    assert.equal(soc.status, 201);
    assert.equal((await api('/v2/research', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Исследование сна', sources: [{ title: 'Источник пользователя', url: 'https://example.org', origin: 'user_source' }] }) })).status, 201);

    // M & J: Memory 2.0 (ai consent false by default; soft delete excluded from Knowledge Engine!)
    const mem = await api('/v2/memory', { method: 'POST', headers: aH, body: JSON.stringify({ memoryCategory: 'episodic', title: 'Секретный эпизод X99', body: 'Личный контекст' }) });
    assert.equal(mem.json.aiProcessingConsent, false);
    assert.ok((await api('/v2/knowledge/search?q=X99', { headers: aH })).json.items.length === 1);
    await api(`/v2/memory/${mem.json.id}`, { method: 'DELETE', headers: aH });
    assert.equal((await api('/v2/knowledge/search?q=X99', { headers: aH })).json.items.length, 0);

    // P: Extensions least privilege (blocks privilege escalation!)
    assert.equal((await api('/v2/extensions', { method: 'POST', headers: aH, body: JSON.stringify({ extKey: 'bad.ext', name: 'Bad', permissions: ['bypass_consent'] }) })).status, 403);
    const goodExt = await api('/v2/extensions', { method: 'POST', headers: aH, body: JSON.stringify({ extKey: 'good.ext', name: 'Notes Export', permissions: ['read_notes'] }) });
    assert.equal(goodExt.status, 201);
    assert.equal(goodExt.json.enabled, false);

    // R: Offline sync conflict detection (baseVersion < serverVersion -> 409!)
    await api(`/v2/scenarios/${sc1.json.id}`, { method: 'PATCH', headers: aH, body: JSON.stringify({ title: 'Смена направления v2' }) });
    const conflict = await api('/v2/offline/enqueue', {
      method: 'POST',
      headers: aH,
      body: JSON.stringify({ clientOpId: 'op_stale_1', entityType: 'scenario', entityId: sc1.json.id, baseVersion: 1, payload: { title: 'stale' } }),
    });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.json.status, 'conflict');
    assert.equal((await api(`/v2/offline/resolve/${conflict.json.id}`, { method: 'POST', headers: aH, body: JSON.stringify({ resolution: 'keep_server' }) })).json.status, 'synced');

    // S: Adaptive UI
    const uiRes = await api('/v2/ui-prefs', { method: 'PUT', headers: aH, body: JSON.stringify({ preset: 'analytical', density: 'compact', highContrast: true, fontScale: 1.15 }) });
    assert.equal(uiRes.json.preset, 'analytical');

    // T: DUO 2.0 (dual consent & non-member 404)
    const regB = await api('/api/auth/register', { method: 'POST', headers: aH, body: JSON.stringify({ username: 'bob_v2', password: 'password123', displayName: 'Bob V2' }) });
    assert.equal(regB.status, 200);
    const bProf = regB.json.status.allowedProfileIds[0];
    const bH = { 'x-auth-token': regB.json.token, 'x-profile-id': bProf };
    const inv = await api('/v1/pair-invites', { method: 'POST', headers: aH, body: JSON.stringify({ relationship_type: 'romance' }) });
    assert.equal(inv.status, 201);
    const acc = await api('/v1/pair-invites/accept', { method: 'POST', headers: bH, body: JSON.stringify({ token: inv.json.token }) });
    assert.equal(acc.status, 200);
    const conf = await api(`/v1/pair-invites/${inv.json.id}/confirm`, { method: 'POST', headers: aH });
    assert.equal(conf.status, 201);
    const pairId = conf.json.id;
    const init = await api(`/v2/duo/${pairId}/initiatives`, { method: 'POST', headers: aH, body: JSON.stringify({ kind: 'shared_scenario', title: 'Переезд вместе', description: 'Приватное предложение до согласия' }) });
    assert.equal(init.status, 201);
    assert.equal((await api(`/v2/duo/${pairId}/initiatives/${init.json.id}/consent`, { method: 'POST', headers: aH, body: JSON.stringify({ consent: true }) })).status, 409); // self cannot consent
    const bobListBefore = await api(`/v2/duo/${pairId}/initiatives`, { headers: bH });
    assert.ok(bobListBefore.json.items[0].description.includes('Ожидает отдельного согласия'));
    await api(`/v2/duo/${pairId}/initiatives/${init.json.id}/consent`, { method: 'POST', headers: bH, body: JSON.stringify({ consent: true }) });
    const bobListAfter = await api(`/v2/duo/${pairId}/initiatives`, { headers: bH });
    assert.equal(bobListAfter.json.items[0].description, 'Приватное предложение до согласия');
    const regC = await api('/api/auth/register', { method: 'POST', headers: aH, body: JSON.stringify({ username: 'charlie_v2', password: 'password123', displayName: 'Charlie V2' }) });
    const cH = { 'x-auth-token': regC.json.token, 'x-profile-id': regC.json.status.allowedProfileIds[0] };
    assert.equal((await api(`/v2/duo/${pairId}/initiatives`, { headers: cH })).status, 404);
    assert.equal((await api(`/v2/duo/${pairId}/initiatives`, { headers: specAdultH })).status, 403);

    // V: BRIDGE 2.0 (purpose-limited contract & epoch revocation)
    const br = await api('/v2/bridge/transfers', { method: 'POST', headers: aH, body: JSON.stringify({ recipientScope: 'care_spec', destinationSpace: 'CARE', purpose: 'Подготовка к сессии', exactContentIds: [dtAi.json.id] }) });
    assert.equal(br.status, 201);
    const rev = await api(`/v2/bridge/transfers/${br.json.id}/revoke`, { method: 'POST', headers: aH });
    assert.equal(rev.json.status, 'revoked');
    assert.ok(rev.json.consentEpoch > br.json.consentEpoch);
  } finally {
    await stopProcessAndRemoveDir(proc, dir);
  }
});
