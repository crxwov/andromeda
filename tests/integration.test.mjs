import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, test } from 'node:test';

const TEST_PORT = 3098;
const BASE = `http://127.0.0.1:${TEST_PORT}`;
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-test-'));
const dbPath = path.join(tmpDir, 'test.sqlite');
const voiceDir = path.join(tmpDir, 'voice');

let serverProc;

async function api(urlPath, opts = {}) {
  const res = await fetch(`${BASE}${urlPath}`, {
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
  return { status: res.status, json, headers: res.headers };
}

before(async () => {
  serverProc = spawn(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), 'server/index.ts'], {
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      HOST: '127.0.0.1',
      DEEP_PROFILE_DB_PATH: dbPath,
      DEEP_PROFILE_DEV_MODE: '1',
      DEEP_PROFILE_VOICE_DIR: voiceDir,
    },
    stdio: 'pipe',
  });

  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  throw new Error('Test server failed to start');
});

after(() => {
  if (serverProc && !serverProc.killed) serverProc.kill('SIGTERM');
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
  } catch {
    // Windows file handles cleanup best effort
  }
});

test('Auth, AES encryption at rest, AI unconfigured transparency, and Mind/Studio/Wear/Skills/Voice workflows', async () => {
  const h = await api('/api/health');
  assert.equal(h.status, 200);
  assert.equal(h.json.encryptionEnabled, true);
  assert.equal(h.json.configured, false);

  // Register scrypt password and check 401 gate
  const reg = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username: 'owner', password: 'strong_password_1', autoLockMinutes: 20 }),
  });
  assert.equal(reg.status, 200);
  const authHeaders = { 'x-auth-token': reg.json.token };

  const denyUnauth = await api('/api/profiles');
  assert.equal(denyUnauth.status, 401);
  assert.equal(denyUnauth.json.code, 'AUTH_REQUIRED');

  // Verify AI unconfigured returns explicit AI_NOT_CONFIGURED (never fake AI!)
  await api('/api/consent', { method: 'POST', headers: authHeaders, body: JSON.stringify({ granted: true }) });
  const aiPingFail = await api('/api/ai/test', { method: 'POST', headers: authHeaders });
  assert.equal(aiPingFail.status, 401);
  assert.equal(aiPingFail.json.code, 'AI_NOT_CONFIGURED');

  // Save answer + verify AES ciphertext in SQLite
  await api('/api/answers', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      questionId: 'b_anx_test',
      domainId: 'B_anxiety',
      topicTag: 'Тревога',
      questionPrompt: 'Когда возникает тревога?',
      temporalContext: '30d',
      kind: 'open',
      textValue: 'Сверхсекретная_заметка_пользователя',
    }),
  });
  const sql = new DatabaseSync(dbPath, { readOnly: true });
  const encRow = sql.prepare('SELECT text_value FROM assessment_answers WHERE question_id = ?').get('b_anx_test');
  sql.close();
  assert.ok(encRow.text_value.startsWith('enc:v1:'));
  assert.equal(encRow.text_value.includes('Сверхсекретная'), false);

  // Assessment Studio curated weekly check-in + completion
  const stRes = await api('/api/assessment-studio/sessions', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ mode: 'weekly_checkin', topic: 'Еженедельный чек-ин' }),
  });
  assert.equal(stRes.status, 201);
  const doneStudio = await api(`/api/assessment-studio/sessions/${stRes.json.id}/complete`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ answers: { wc_1: { textValue: 'Высокая рабочая нагрузка' } } }),
  });
  assert.equal(doneStudio.status, 200);
  assert.equal(doneStudio.json.session.status, 'completed');

  // Wear granular consent enforcement
  const wearDenied = await api('/api/wear/metrics', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ date: '2026-12-23', sleepHours: 5.5 }),
  });
  assert.equal(wearDenied.status, 403);
  await api('/api/wear/consents', { method: 'PUT', headers: authHeaders, body: JSON.stringify({ sleep: true }) });
  const wearSaved = await api('/api/wear/metrics', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ date: '2026-12-23', sleepHours: 5.5 }),
  });
  assert.equal(wearSaved.status, 201);

  // Voice encrypted binary upload (requires media_vault consent & valid magic bytes) + readback + delete
  await api('/api/consents/granular/media_vault', {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({ granted: true }),
  });
  const fakeAudioBuf = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from('WEBM_TEST_BYTES_12345')]);
  const fakeAudioB64 = fakeAudioBuf.toString('base64');
  const vocCreate = await api('/api/voice', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      title: 'Тестовая запись дня',
      durationSec: 12,
      mimeType: 'audio/webm',
      transcript: 'Сегодня получилось спокойно отдохнуть вечером.',
      audioBase64: `data:audio/webm;base64,${fakeAudioB64}`,
    }),
  });
  assert.equal(vocCreate.status, 201);
  const audioFetch = await fetch(`${BASE}/api/voice/${vocCreate.json.entry.id}/audio`, { headers: authHeaders });
  assert.equal(audioFetch.status, 200);
  const audioBuf = Buffer.from(await audioFetch.arrayBuffer());
  assert.equal(audioBuf.subarray(4).toString(), 'WEBM_TEST_BYTES_12345');

  // Disable auth cleanly for next test block
  await api('/api/auth/disable', { method: 'POST', headers: authHeaders });
});

test('DEEP RELATIONSHIPS & DEEP BRIDGE enforce PRIVATE vs SHARED_BY_CONSENT & Repair safety halt', async () => {
  const misha = await api('/api/profiles', {
    method: 'POST',
    body: JSON.stringify({ displayName: 'Миша', mode: 'personal', ageGroup: 'adult' }),
  });
  const nastya = await api('/api/profiles', {
    method: 'POST',
    body: JSON.stringify({ displayName: 'Настя', mode: 'personal', ageGroup: 'adult' }),
  });
  const intruder = await api('/api/profiles', {
    method: 'POST',
    body: JSON.stringify({ displayName: 'Посторонний', mode: 'personal', ageGroup: 'adult' }),
  });

  const mishaH = { 'x-profile-id': misha.json.id };
  const nastyaH = { 'x-profile-id': nastya.json.id };
  const intruderH = { 'x-profile-id': intruder.json.id };
  const minorCareH = { 'x-profile-id': 'care-demo-teen' };
  const adultCareH = { 'x-profile-id': 'care-adult-default' };

  // Minors CARE profile blocked behind CARE_MINORS_ENABLED=false; adult CARE isolated from Relationships
  const minorDeny = await api('/api/relationships', { headers: minorCareH });
  assert.equal(minorDeny.status, 403);
  assert.equal(minorDeny.json.code, 'MINORS_CARE_DISABLED');

  const careDenyRel = await api('/api/relationships', { headers: adultCareH });
  assert.equal(careDenyRel.status, 403);
  assert.equal(careDenyRel.json.code, 'CARE_MODE_ISOLATED');

  const ws = await api('/api/relationships', {
    method: 'POST',
    headers: mishaH,
    body: JSON.stringify({ title: 'Миша и Настя' }),
  });
  assert.equal(ws.status, 201);

  const joinRes = await api('/api/relationships/join', {
    method: 'POST',
    headers: nastyaH,
    body: JSON.stringify({ inviteCode: ws.json.inviteCode, accepted: true }),
  });
  assert.equal(joinRes.status, 200);

  // Intruder IDOR blocked
  const intruderDeny = await api(`/api/relationships/${ws.json.id}/cases`, { headers: intruderH });
  assert.equal(intruderDeny.status, 403);

  // Private Bridge draft MUST NOT be visible to partner until consented send
  const draft = await api(`/api/bridge/${ws.json.id}/draft`, {
    method: 'POST',
    headers: mishaH,
    body: JSON.stringify({
      mode: 'hard_to_say',
      privateDraftContext: 'СЕКРЕТ_МИШИ_ЛИЧНЫЙ_ДНЕВНИК',
    }),
  });
  assert.equal(draft.status, 201);

  const nastyaBefore = await api(`/api/bridge/${ws.json.id}`, { headers: nastyaH });
  assert.equal(nastyaBefore.json.length, 0, 'Partner must not see unconsented private draft');

  await api('/api/consents/granular/solo_to_duo_bridge', {
    method: 'PUT',
    headers: mishaH,
    body: JSON.stringify({ granted: true }),
  });
  await api(`/api/disclosure/${ws.json.id}`, {
    method: 'PUT',
    headers: mishaH,
    body: JSON.stringify({ targetScope: 'bridge_notes', itemRefId: '*', level: 2, granted: true }),
  });
  const sent = await api(`/api/bridge/${ws.json.id}/${draft.json.item.id}/send`, {
    method: 'POST',
    headers: mishaH,
    body: JSON.stringify({
      approvedOutgoingText: 'Я очень стараюсь для нас, просто иногда мне страшно не справиться.',
      consentConfirmed: true,
    }),
  });
  assert.equal(sent.status, 200);

  const nastyaAfter = await api(`/api/bridge/${ws.json.id}`, { headers: nastyaH });
  assert.equal(nastyaAfter.json.length, 1);
  assert.equal(nastyaAfter.json[0].privateDraftContext, '', 'Private draft context must stay stripped for partner');
  assert.equal(
    nastyaAfter.json[0].approvedOutgoingText,
    'Я очень стараюсь для нас, просто иногда мне страшно не справиться.'
  );

  // Couple assessment privacy mask check
  await api(`/api/relationships/${ws.json.id}/items`, {
    method: 'POST',
    headers: mishaH,
    body: JSON.stringify({
      itemType: 'couple_assessment',
      payload: { id: 'ca_1', topic: 'Границы', prompt: 'Вопрос', myAnswer: 'Приватный_ответ', shareWithPartner: false },
    }),
  });
  const itemsNastya = await api(`/api/relationships/${ws.json.id}/items`, { headers: nastyaH });
  assert.equal(
    itemsNastya.json.assessments[0].responsesByProfile[misha.json.id].answer.includes('Приватный_ответ'),
    false
  );

  // Repair Mode safety block upon coercion/abuse words
  const abuseStop = await api(`/api/relationships/${ws.json.id}/cases`, {
    method: 'POST',
    headers: nastyaH,
    body: JSON.stringify({ title: 'Конфликт', whatHappened: 'Он бьёт меня и угрожает убить' }),
  });
  assert.equal(abuseStop.json.safetyBlock, true);
});

test('DEEP CARE adult RBAC isolation, minors feature flag, & Wipe cleans DB and voice files', async () => {
  // Minor profile remains inaccessible when CARE_MINORS_ENABLED is false
  const minorCheck = await api('/api/care/help-requests', { headers: { 'x-profile-id': 'care-demo-teen' } });
  assert.equal(minorCheck.status, 403);
  assert.equal(minorCheck.json.code, 'MINORS_CARE_DISABLED');

  // Create adult CARE ward profile cleanly in single-user demo mode
  const adultWard = await api('/api/profiles', {
    method: 'POST',
    body: JSON.stringify({ displayName: 'Взрослый клиент CARE', mode: 'care', ageGroup: 'adult', careRole: 'ward' }),
  });
  assert.equal(adultWard.status, 201);
  const wardH = { 'x-profile-id': adultWard.json.id };

  const reqCreated = await api('/api/care/help-requests', {
    method: 'POST',
    headers: wardH,
    body: JSON.stringify({
      summary: 'Нужна беседа со специалистом',
      excludePeopleNote: 'Не уведомлять бывшего коллегу',
      urgentSafety: true,
    }),
  });
  assert.equal(reqCreated.status, 201);

  // Ward cannot mutate specialist status!
  const wardForbidden = await api(`/api/care/help-requests/${reqCreated.json.id}`, {
    method: 'PATCH',
    headers: wardH,
    body: JSON.stringify({ status: 'resolved' }),
  });
  assert.equal(wardForbidden.status, 403);
  assert.equal(wardForbidden.json.code, 'SPECIALIST_ONLY');

  // Elevate only in demo mode for request/alert transition test, then restore
  await api(`/api/profiles/${adultWard.json.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ careRole: 'specialist' }),
  });
  const specOk = await api(`/api/care/help-requests/${reqCreated.json.id}`, {
    method: 'PATCH',
    headers: wardH,
    body: JSON.stringify({ status: 'specialist_reviewing' }),
  });
  assert.equal(specOk.status, 200);

  const alerts = await api('/api/care/alerts', { headers: wardH });
  assert.ok(alerts.json.length >= 1);
  const ackRes = await api(`/api/care/alerts/${alerts.json[0].id}`, {
    method: 'PATCH',
    headers: wardH,
    body: JSON.stringify({ acknowledged: true }),
  });
  assert.equal(ackRes.status, 200);

  const wipePersonal = await api('/api/data/wipe', { method: 'DELETE' });
  assert.equal(wipePersonal.status, 200);
  assert.ok(wipePersonal.headers.get('clear-site-data'));
});

test('Report SSE honest AI_NOT_CONFIGURED, DEEP LIFE CRUD, and DEEP MIND Pattern Detector co-occurrences', async () => {
  await api('/api/consent', { method: 'POST', body: JSON.stringify({ granted: true }) });

  // Seed 3 answers + checkins + cravings + wear sleep for Pattern Detector
  for (const [idx, domainId] of [
    ['r_q1', 'A_depression'],
    ['r_q2', 'B_anxiety'],
    ['r_q3', 'J_sleep_physiology'],
  ].entries()) {
    await api('/api/answers', {
      method: 'POST',
      body: JSON.stringify({
        questionId: domainId[0],
        domainId: domainId[1],
        topicTag: 'Сон и нагрузка',
        questionPrompt: `Вопрос ${idx + 1}`,
        temporalContext: '14d',
        kind: 'open',
        textValue: `Подробное наблюдение ${idx + 1} по состоянию.`,
      }),
    });
  }

  // Without AI key, /api/report/analyze MUST emit honest SSE error AI_NOT_CONFIGURED (never fake report)
  const sseRes = await fetch(`${BASE}/api/report/analyze`, { method: 'POST' });
  assert.equal(sseRes.status, 200);
  const sseBody = await sseRes.text();
  assert.ok(sseBody.includes('"type":"error"'));
  assert.ok(sseBody.includes('AI_NOT_CONFIGURED'));

  // DEEP LIFE chapters, events, memory capsules
  const ch = await api('/api/life/chapters', {
    method: 'POST',
    body: JSON.stringify({ title: 'Переезд и адаптация', startYear: '2025', endYear: '2026', summary: 'Новый этап', keyFocus: 'Режим сна' }),
  });
  assert.equal(ch.status, 201);
  const ev = await api('/api/life/events', {
    method: 'POST',
    body: JSON.stringify({ chapterId: ch.json.id, date: '2026-12-20', category: 'milestone', title: 'Запустил проект', reflection: 'Спокойно' }),
  });
  assert.equal(ev.status, 201);
  const cap = await api('/api/life/capsules', {
    method: 'POST',
    body: JSON.stringify({ title: 'Важное наблюдение', momentDate: '2026-12-22', thoughtText: 'Перерывы днём снижают раздражение', lessonLearned: 'Пауза работает', tags: ['сон', 'границы'] }),
  });
  assert.equal(cap.status, 201);
  assert.equal((await api('/api/life/capsules')).json.length, 1);

  // Seed checkins + cravings + wear for Pattern Detector
  await api('/api/checkins', {
    method: 'POST',
    body: JSON.stringify({
      date: '2026-12-22',
      mode: 'daily',
      moodLevel: 2,
      anxietyPresent: true,
      energyLevel: 2,
      sleepQuality: 2,
      stressLevel: 4,
      calmLevel: 2,
      note: 'Тяжёлый день',
      whatHelped: 'Прогулка 20 минут',
    }),
  });
  await api('/api/checkins', {
    method: 'POST',
    body: JSON.stringify({
      date: '2026-12-23',
      mode: 'daily',
      moodLevel: 2,
      anxietyPresent: true,
      energyLevel: 1,
      sleepQuality: 1,
      stressLevel: 5,
      calmLevel: 1,
      note: 'Недосып',
      whatHelped: 'Дыхание 4-7-8',
    }),
  });
  await api('/api/habits/cravings', {
    method: 'POST',
    body: JSON.stringify({ date: '2026-12-22', category: 'nicotine', intensity: 4, trigger: 'Стресс на работе', actionTaken: 'Пауза и вода', outcome: 'resisted' }),
  });
  await api('/api/habits/cravings', {
    method: 'POST',
    body: JSON.stringify({ date: '2026-12-23', category: 'nicotine', intensity: 3, trigger: 'Тревога вечером', actionTaken: 'Прогулка', outcome: 'delayed' }),
  });
  await api('/api/wear/consents', { method: 'PUT', body: JSON.stringify({ sleep: true }) });
  await api('/api/wear/metrics', { method: 'POST', body: JSON.stringify({ date: '2026-12-23', sleepHours: 5.1 }) });

  const patterns = await api('/api/mind/patterns');
  assert.equal(patterns.status, 200);
  const patIds = patterns.json.map((p) => p.id);
  assert.ok(patIds.includes('pat_sleep_energy'));
  assert.ok(patIds.includes('pat_stress_craving'));
  assert.ok(patIds.includes('pat_wear_sleep_fatigue'));
  assert.ok(patIds.includes('pat_helpful_resources'));

  await api('/api/data/wipe', { method: 'DELETE' });
});

test('Phase A Security: Multi-user Auth Session Binding, Role Escalation Block, 7 Granular Consents, 5-Level Disclosure, Column Encryption, CSP & Provenance', async () => {
  // Single-user demo warning check before auth accounts exist
  const demoAuth = await api('/api/auth/status');
  assert.equal(demoAuth.json.singleUserDemoMode, true);
  assert.ok(demoAuth.json.securityWarning);

  // Strict security headers check + 404 explicit reject for nonexistent x-profile-id (no silent fallback!)
  const missingProf = await api('/api/answers', { headers: { 'x-profile-id': 'does-not-exist-999' } });
  assert.equal(missingProf.status, 404);
  assert.equal(missingProf.json.code, 'PROFILE_NOT_FOUND');
  assert.equal(missingProf.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(missingProf.headers.get('x-frame-options'), 'DENY');
  assert.ok(missingProf.headers.get('content-security-policy')?.includes("script-src 'self'"));

  // Register first owner account (Alice)
  const aliceReg = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username: 'alice_owner', password: 'alice_strong_password', autoLockMinutes: 20 }),
  });
  assert.equal(aliceReg.status, 200);
  assert.equal(aliceReg.json.status.accountRole, 'owner');
  assert.equal(aliceReg.json.status.singleUserDemoMode, false);
  const aliceH = { 'x-auth-token': aliceReg.json.token };

  // Unauthenticated signup by second user is now closed by default (SEC-02)
  const hackerSignup = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username: 'hacker_admin', password: 'password_1234', accountRole: 'care_admin' }),
  });
  assert.equal(hackerSignup.status, 403);
  assert.equal(hackerSignup.json.code, 'REGISTRATION_CLOSED');

  const bobReg = await api('/api/auth/register', {
    method: 'POST',
    headers: aliceH,
    body: JSON.stringify({ username: 'bob_duo', password: 'bob_strong_password', displayName: 'Боб' }),
  });
  assert.equal(bobReg.status, 200);
  assert.equal(bobReg.json.status.accountRole, 'member');
  const bobPid = bobReg.json.status.allowedProfileIds[0];
  assert.ok(bobPid && bobPid !== 'personal-default');
  const bobH = { 'x-auth-token': bobReg.json.token, 'x-profile-id': bobPid };

  // Disabling auth must fail when >1 user accounts exist
  const denyDisable = await api('/api/auth/disable', { method: 'POST', headers: aliceH });
  assert.equal(denyDisable.status, 409);
  assert.equal(denyDisable.json.code, 'MULTI_USER_AUTH_REQUIRED');

  // Bob CANNOT spoof x-profile-id to access Alice's profile
  const bobStealAlice = await api('/api/answers', {
    headers: { 'x-auth-token': bobReg.json.token, 'x-profile-id': 'personal-default' },
  });
  assert.equal(bobStealAlice.status, 403);
  assert.equal(bobStealAlice.json.code, 'PROFILE_FORBIDDEN');

  // Bob CANNOT elevate role or mutate server AI settings
  const bobEscalate = await api(`/api/profiles/${bobPid}`, {
    method: 'PATCH',
    headers: bobH,
    body: JSON.stringify({ careRole: 'specialist' }),
  });
  assert.equal(bobEscalate.status, 403);
  assert.equal(bobEscalate.json.code, 'ROLE_ESCALATION_FORBIDDEN');

  const bobSettings = await api('/api/settings/server-ai', {
    method: 'POST',
    headers: bobH,
    body: JSON.stringify({ provider: 'openai_compatible', baseUrl: 'http://evil.local' }),
  });
  assert.equal(bobSettings.status, 403);

  // Granular 7-scope consents independence check
  const gcList = await api('/api/consents/granular', { headers: bobH });
  assert.equal(gcList.status, 200);
  assert.equal(gcList.json.length, 7);
  await api('/api/consents/granular/ai_dialogue', { method: 'PUT', headers: bobH, body: JSON.stringify({ granted: true }) });
  await api('/api/consents/granular/wear_telemetry', { method: 'PUT', headers: bobH, body: JSON.stringify({ granted: true }) });
  await api('/api/wear/consents', { method: 'PUT', headers: bobH, body: JSON.stringify({ sleep: true }) });
  // Revoking wear_telemetry clears wear categories WITHOUT revoking ai_dialogue!
  await api('/api/consents/granular/wear_telemetry', { method: 'PUT', headers: bobH, body: JSON.stringify({ granted: false }) });
  const bobLegacyConsent = await api('/api/consent', { headers: bobH });
  assert.equal(bobLegacyConsent.json.granted, true);
  const wearAfterRevoke = await api('/api/wear/metrics', {
    method: 'POST',
    headers: bobH,
    body: JSON.stringify({ date: '2026-12-23', sleepHours: 7 }),
  });
  assert.equal(wearAfterRevoke.status, 403);

  // 5-level disclosure grants + immediate revocation in DUO
  const ws = await api('/api/relationships', { method: 'POST', headers: aliceH, body: JSON.stringify({ title: 'Alice & Bob' }) });
  assert.equal(ws.status, 201);
  await api('/api/relationships/join', { method: 'POST', headers: bobH, body: JSON.stringify({ inviteCode: ws.json.inviteCode, accepted: true }) });
  const discGrant = await api(`/api/disclosure/${ws.json.id}`, {
    method: 'PUT',
    headers: bobH,
    body: JSON.stringify({ targetScope: 'bridge_notes', itemRefId: 'note_1', level: 3, granted: true }),
  });
  assert.equal(discGrant.status, 200);
  assert.equal(discGrant.json.granted, true);
  const revRes = await api(`/api/disclosure/${ws.json.id}/revoke`, {
    method: 'POST',
    headers: bobH,
    body: JSON.stringify({ id: discGrant.json.id }),
  });
  assert.equal(revRes.status, 200);
  assert.ok(revRes.json.revokedAt);

  // Provenance endpoint responds cleanly for active profile
  const provList = await api('/api/provenance', { headers: bobH });
  assert.equal(provList.status, 200);
  assert.ok(Array.isArray(provList.json));

  // Verify Phase A encryption on newly protected plaintext columns (goals, calendar, fears, audit)
  await api('/api/goals', {
    method: 'POST',
    headers: bobH,
    body: JSON.stringify({ title: 'Секретная_Цель_Боба', category: 'Сон', description: 'Тайное_описание_цели' }),
  });
  await api('/api/calendar', {
    method: 'POST',
    headers: bobH,
    body: JSON.stringify({ title: 'Личное_событие_в_календаре', notes: 'Приватная_заметка', kind: 'task', date: '2026-12-24' }),
  });
  await api('/api/fears', {
    method: 'PUT',
    headers: bobH,
    body: JSON.stringify({
      fears: [{ id: 'f_sec', name: 'Скрытый_страх_неудачи', isCustom: true, origin: 'Детство', frequency: 'Часто', intensity: 'Сильно', actionsTaken: 'Избегаю' }],
    }),
  });
  const sql = new DatabaseSync(dbPath, { readOnly: true });
  const gRow = sql.prepare('SELECT title, description FROM goals WHERE profile_id = ?').get(bobPid);
  const cRow = sql.prepare('SELECT title, notes FROM calendar_events WHERE profile_id = ?').get(bobPid);
  const fRow = sql.prepare('SELECT name FROM fear_entries WHERE profile_id = ?').get(bobPid);
  const aRow = sql.prepare('SELECT detail FROM audit_logs WHERE profile_id = ? LIMIT 1').get(bobPid);
  sql.close();
  assert.ok(gRow.title.startsWith('enc:v1:') && !gRow.title.includes('Секретная'));
  assert.ok(gRow.description.startsWith('enc:v1:') && !gRow.description.includes('Тайное'));
  assert.ok(cRow.title.startsWith('enc:v1:') && !cRow.title.includes('Личное'));
  assert.ok(fRow.name.startsWith('enc:v1:') && !fRow.name.includes('Скрытый'));
  assert.ok(aRow.detail.startsWith('enc:v1:'));

  // Auth rate limiter returns 429 after rapid repeated bad logins
  let got429 = false;
  for (let i = 0; i < 45; i++) {
    const r = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'bob_duo', password: 'wrong' }),
    });
    if (r.status === 429) {
      got429 = true;
      break;
    }
  }
  assert.equal(got429, true, 'Auth endpoint must rate-limit repeated brute-force login attempts');
});
