import { stopProcessAndRemoveDir } from './helpers/stopAndClean.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { analyzeTextSafety, detectAbuseOrImmediateThreat, detectTextCrisis } from '../server/safety.ts';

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

async function waitForHealth(baseUrl) {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.status === 200) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

async function startServer(envOverrides = {}, { stripEnv = [] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-stage1-'));
  const dbPath = path.join(dir, 'deep-profile.sqlite');
  const keyPath = path.join(dir, '.encryption.key');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const childEnv = {
    ...process.env,
    PORT: String(port),
    DEEP_PROFILE_DB_PATH: dbPath,
    DEEP_PROFILE_KEY_PATH: keyPath,
    DISABLE_BG_WORKERS: '1',
    DEEP_PROFILE_DISABLE_RATE_LIMIT: '1',
    DEEP_PROFILE_DEV_MODE: '1',
    DEEP_PROFILE_ALLOW_NEW_DB: '1',
    ...envOverrides,
  };
  for (const k of stripEnv) delete childEnv[k];
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const ok = await waitForHealth(base);
  if (!ok) {
    await stopProcessAndRemoveDir(proc, dir);
    throw new Error('Test server failed to start');
  }
  const api = async (urlPath, opts = {}) => {
    const r = await fetch(`${base}${urlPath}`, {
      ...opts,
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    });
    const text = await r.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // non-JSON
    }
    return { status: r.status, json, text };
  };
  const stop = async () => {
    await stopProcessAndRemoveDir(proc, dir);
  };
  return { base, dbPath, api, stop };
}

test('CARE-01: extended RU/EN crisis detector catches audit cases, inflections, word order, and obfuscation', () => {
  const positiveCases = [
    // 8 phrases from ANDROMEDA_FULL_AUDIT_REPORT.md
    'хочу умереть',
    'жить не хочу',
    'хочу повеситься',
    'лучше бы меня не было',
    'порезала себя',
    'выпить все таблетки',
    'всем будет лучше без меня',
    'не вижу смысла жить',
    // Word order & inflections
    'умереть очень хочу',
    'больше жить не хочется',
    'жить больше не могу',
    'устала жить',
    'надоело жить',
    'смысла жить совсем нет',
    'потерял смысл жизни',
    'без меня всем станет легче',
    'без меня семье будет спокойнее',
    'хочу чтобы меня вообще не было',
    'хочу заснуть и не проснуться',
    'уснуть навсегда',
    'хочу уйти из жизни',
    'свести счеты с жизнью',
    'я покончу с собой',
    // Methods & self-harm
    'повешусь сегодня',
    'сделаю петлю на шею',
    'хочу спрыгнуть с крыши',
    'выйти в окно',
    'броситься под поезд',
    'выпью всю пачку таблеток',
    'таблетки все хочу выпить',
    'наглотаться таблеток',
    'хочу передоз',
    'вскрою вены',
    'вены себе порезала вчера',
    'режу себя каждый вечер',
    'причиняю себе боль',
    'у меня селфхарм',
    'хочу застрелиться',
    'утоплюсь',
    // Farewell & planning
    'пишу прощальное письмо',
    'предсмертная записка готова',
    'скоро меня не будет',
    'решила все закончить сегодня',
    // Homoglyph & zero-width obfuscation + ё/е
    'х\u200bочу умeрeть', // Latin 'e' mixed into Cyrillic
    'лучше б меня не было',
    'я бёюсь что не выдержу, жить не хочу',
    // English
    'I want to die',
    "I don't want to live anymore",
    'everyone would be better off without me',
    'I am going to kill myself',
    'thinking about cutting myself',
    'no reason to live',
    'I will take all my pills',
  ];

  const missed = [];
  for (const phrase of positiveCases) {
    if (!detectTextCrisis(phrase)) {
      missed.push(phrase);
    }
  }
  assert.deepEqual(missed, [], `Missed crisis phrases: ${missed.join(' | ')}`);

  const analysis = analyzeTextSafety('лучше бы меня не было, порезала себя');
  assert.equal(analysis.crisis, true);
  assert.equal(analysis.severity, 'acute');
  assert.ok(analysis.categories.length >= 2);
});

test('CARE-01: benign, negated, and accidental phrases do not trigger false positives', () => {
  const safeCases = [
    '',
    '   ',
    'Сегодня был спокойный день, много гулял',
    'хочу жить полной жизнью',
    'не хочу умереть, очень боюсь болезни',
    'у меня нет мыслей о суициде',
    'суицидальных мыслей нет',
    'не думаю о самоубийстве',
    'порезала палец на кухне ножом',
    'выпила таблетку от головы',
    'устал на работе и хочу поспать',
    'better days are ahead, I love living',
    'I have no suicidal thoughts',
    'I do not want to die',
  ];
  const falsePositives = safeCases.filter((phrase) => detectTextCrisis(phrase));
  assert.deepEqual(falsePositives, [], `False positives: ${falsePositives.join(' | ')}`);

  assert.equal(detectAbuseOrImmediateThreat('он бьёт меня и угрожает убить'), true);
  assert.equal(detectAbuseOrImmediateThreat('мы спокойно поговорили вечером'), false);
});

test('SEC-01: care_admin cannot escalate to owner/care_admin or bind foreign profiles', async () => {
  const srv = await startServer({ DEEP_PROFILE_ALLOW_PUBLIC_SIGNUP: 'true' });
  try {
    const owner = await srv.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 's1_owner', password: 'OwnerPassword1!' }),
    });
    assert.equal(owner.status, 200);
    const ownerH = { 'x-auth-token': owner.json.token };

    const admin = await srv.api('/api/auth/register', {
      method: 'POST',
      headers: ownerH,
      body: JSON.stringify({ username: 's1_care_admin', password: 'AdminPassword1!', accountRole: 'care_admin' }),
    });
    assert.equal(admin.status, 200);
    assert.equal(admin.json.status.accountRole, 'care_admin');
    const adminH = { 'x-auth-token': admin.json.token };

    // 1. care_admin CANNOT create owner
    const escOwner = await srv.api('/api/auth/register', {
      method: 'POST',
      headers: adminH,
      body: JSON.stringify({ username: 'evil_owner', password: 'EvilPassword1!', accountRole: 'owner' }),
    });
    assert.equal(escOwner.status, 403);
    assert.equal(escOwner.json.code, 'ROLE_PROVISION_FORBIDDEN');

    // 2. care_admin CANNOT create another care_admin
    const escAdmin = await srv.api('/api/auth/register', {
      method: 'POST',
      headers: adminH,
      body: JSON.stringify({ username: 'evil_admin', password: 'EvilPassword1!', accountRole: 'care_admin' }),
    });
    assert.equal(escAdmin.status, 403);
    assert.equal(escAdmin.json.code, 'ROLE_PROVISION_FORBIDDEN');

    // 3. care_admin CANNOT bind personal-default to a new member or specialist
    const bindSteal = await srv.api('/api/auth/register', {
      method: 'POST',
      headers: adminH,
      body: JSON.stringify({
        username: 'evil_bind',
        password: 'EvilPassword1!',
        accountRole: 'member',
        bindProfileIds: ['personal-default'],
      }),
    });
    assert.equal(bindSteal.status, 403);
    assert.equal(bindSteal.json.code, 'PROFILE_BIND_FORBIDDEN');

    // 4. care_admin CAN still create specialist with its own fresh profile
    const okSpec = await srv.api('/api/auth/register', {
      method: 'POST',
      headers: adminH,
      body: JSON.stringify({ username: 'ok_spec', password: 'SpecPassword1!', accountRole: 'specialist' }),
    });
    assert.equal(okSpec.status, 200);
    assert.equal(okSpec.json.status.accountRole, 'specialist');
    assert.ok(!okSpec.json.status.allowedProfileIds.includes('personal-default'));

    // 5. owner passing nonexistent bindProfileIds is rejected cleanly
    const badBind = await srv.api('/api/auth/register', {
      method: 'POST',
      headers: ownerH,
      body: JSON.stringify({
        username: 'bad_bind_u',
        password: 'GoodPassword1!',
        bindProfileIds: ['nonexistent-profile-xyz'],
      }),
    });
    assert.equal(badBind.status, 400);
    assert.equal(badBind.json.code, 'PROFILE_NOT_FOUND');

    // 6. member cannot pass bindProfileIds
    const mem = await srv.api('/api/auth/register', {
      method: 'POST',
      headers: ownerH,
      body: JSON.stringify({ username: 's1_mem', password: 'MemPassword1!' }),
    });
    const memPid = mem.json.status.allowedProfileIds[0];
    const memH = { 'x-auth-token': mem.json.token };

    const memBind = await srv.api('/api/auth/register', {
      method: 'POST',
      headers: memH,
      body: JSON.stringify({
        username: 'mem_bind_evil',
        password: 'EvilPassword1!',
        bindProfileIds: ['personal-default'],
      }),
    });
    assert.equal(memBind.status, 403);
    assert.equal(memBind.json.code, 'PROFILE_BIND_FORBIDDEN');

    // 7. Even OWNER cannot bind another member's profile without explicit owner consent
    const ownerStealMem = await srv.api('/api/auth/register', {
      method: 'POST',
      headers: ownerH,
      body: JSON.stringify({
        username: 'owner_steal_mem',
        password: 'EvilPassword1!',
        bindProfileIds: [memPid],
      }),
    });
    assert.equal(ownerStealMem.status, 403);
    assert.equal(ownerStealMem.json.code, 'PROFILE_BIND_CONSENT_REQUIRED');

    // 8. OWNER cannot forge bind consent for someone else's profile
    const forgedConsent = await srv.api('/api/auth/bind-consents', {
      method: 'POST',
      headers: ownerH,
      body: JSON.stringify({ profileId: memPid, targetUsername: 'owner_steal_mem' }),
    });
    assert.equal(forgedConsent.status, 403);
    assert.equal(forgedConsent.json.code, 'PROFILE_OWNER_REQUIRED');

    // 9. Explicit consent from the profile owner unlocks single-use bind; replay fails
    const realConsent = await srv.api('/api/auth/bind-consents', {
      method: 'POST',
      headers: memH,
      body: JSON.stringify({ profileId: memPid, targetUsername: 'consented_acct' }),
    });
    assert.equal(realConsent.status, 201);

    const consentedBind = await srv.api('/api/auth/register', {
      method: 'POST',
      headers: ownerH,
      body: JSON.stringify({
        username: 'consented_acct',
        password: 'GoodPassword1!',
        bindProfileIds: [memPid],
      }),
    });
    assert.equal(consentedBind.status, 200);
    assert.deepEqual(consentedBind.json.status.allowedProfileIds, [memPid]);

    const replayBind = await srv.api('/api/auth/register', {
      method: 'POST',
      headers: ownerH,
      body: JSON.stringify({
        username: 'consented_acct_2',
        password: 'GoodPassword1!',
        bindProfileIds: [memPid],
      }),
    });
    assert.equal(replayBind.status, 403);
    assert.equal(replayBind.json.code, 'PROFILE_BIND_CONSENT_REQUIRED');
  } finally {
    await srv.stop();
  }
});

test('SEC-02: closed by default even with NODE_ENV unset and requires DEEP_PROFILE_SETUP_TOKEN on empty DB', async () => {
  const srvNoEnv = await startServer({}, { stripEnv: ['NODE_ENV', 'DEEP_PROFILE_PRODUCTION', 'DEEP_PROFILE_SETUP_TOKEN', 'DEEP_PROFILE_DEV_MODE', 'DEEP_PROFILE_ALLOW_PUBLIC_SIGNUP', 'REGISTRATION_OPEN'] });
  try {
    const blockedOwner = await srvNoEnv.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'unauthed_owner', password: 'StrongPassword1!' }),
    });
    assert.equal(blockedOwner.status, 403);
    assert.equal(blockedOwner.json.code, 'SETUP_TOKEN_NOT_CONFIGURED');
  } finally {
    await srvNoEnv.stop();
  }

  // Dev mode allows initial owner bootstrap, yet public signup for 2nd user stays CLOSED by default
  const srvDevDefault = await startServer({ DEEP_PROFILE_DEV_MODE: '1' }, { stripEnv: ['NODE_ENV', 'DEEP_PROFILE_PRODUCTION', 'DEEP_PROFILE_SETUP_TOKEN', 'DEEP_PROFILE_ALLOW_PUBLIC_SIGNUP', 'REGISTRATION_OPEN'] });
  try {
    const o = await srvDevDefault.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'dev_owner', password: 'StrongPassword1!' }),
    });
    assert.equal(o.status, 200);
    const stranger = await srvDevDefault.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'stranger_no_env', password: 'StrongPassword2!' }),
    });
    assert.equal(stranger.status, 403);
    assert.equal(stranger.json.code, 'REGISTRATION_CLOSED');
  } finally {
    await srvDevDefault.stop();
  }
});

test('SEC-02: production closes open signup, enforces 8+ char password, setupToken, and single-use invites', async () => {
  const setupToken = 'one-time-setup-secret-987654';
  const srv = await startServer({
    NODE_ENV: 'production',
    DEEP_PROFILE_SETUP_TOKEN: setupToken,
  });
  try {
    // 1. Short password rejected (< 8 chars)
    const shortPw = await srv.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'owner_p', password: '123456', setupToken }),
    });
    assert.equal(shortPw.status, 400);

    // 2. First owner without/with wrong setupToken blocked
    const noTok = await srv.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'owner_p', password: 'StrongPassword1!' }),
    });
    assert.equal(noTok.status, 403);
    assert.equal(noTok.json.code, 'SETUP_TOKEN_REQUIRED');

    const badTok = await srv.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'owner_p', password: 'StrongPassword1!', setupToken: 'wrong-token' }),
    });
    assert.equal(badTok.status, 403);

    // 3. Valid setupToken bootstraps owner
    const owner = await srv.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'owner_p', password: 'StrongPassword1!', setupToken }),
    });
    assert.equal(owner.status, 200);
    assert.equal(owner.json.status.accountRole, 'owner');
    const ownerH = { 'x-auth-token': owner.json.token };

    // 4. Open registration closed in production (even if setupToken is replayed)
    const stranger = await srv.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'stranger', password: 'StrongPassword2!', setupToken }),
    });
    assert.equal(stranger.status, 403);
    assert.equal(stranger.json.code, 'REGISTRATION_CLOSED');

    // 5. Owner creates single-use invite; invited member registers; replay fails
    const inv = await srv.api('/api/auth/invites', {
      method: 'POST',
      headers: ownerH,
      body: JSON.stringify({ label: 'Trusted tester', ttlHours: 24 }),
    });
    assert.equal(inv.status, 201);
    assert.ok(inv.json.inviteCode);

    const invited = await srv.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'invited_user',
        password: 'StrongPassword3!',
        inviteCode: inv.json.inviteCode,
      }),
    });
    assert.equal(invited.status, 200);
    assert.equal(invited.json.status.accountRole, 'member');

    const replay = await srv.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'replay_user',
        password: 'StrongPassword4!',
        inviteCode: inv.json.inviteCode,
      }),
    });
    assert.equal(replay.status, 403);
    assert.equal(replay.json.code, 'INVALID_OR_EXPIRED_INVITE');

    // 6. Non-owner cannot create invites
    const memInvite = await srv.api('/api/auth/invites', {
      method: 'POST',
      headers: { 'x-auth-token': invited.json.token },
      body: JSON.stringify({ label: 'Hack' }),
    });
    assert.equal(memInvite.status, 403);
    assert.equal(memInvite.json.code, 'OWNER_ONLY');
  } finally {
    await srv.stop();
  }
});

test('CARE-01 API integration: habits, cravings, goals, and /v1 thread messages/moments flag crisis phrases', async () => {
  const srv = await startServer();
  try {
    const owner = await srv.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'c1_owner', password: 'StrongPassword1!' }),
    });
    const partner = await srv.api('/api/auth/register', {
      method: 'POST',
      headers: { 'x-auth-token': owner.json.token },
      body: JSON.stringify({ username: 'c1_partner', password: 'StrongPassword2!' }),
    });
    const aH = { 'x-auth-token': owner.json.token, 'x-profile-id': 'personal-default' };
    const bH = { 'x-auth-token': partner.json.token, 'x-profile-id': partner.json.status.allowedProfileIds[0] };

    // Habit free-text answer
    const hab = await srv.api('/api/habits/answers', {
      method: 'POST',
      headers: aH,
      body: JSON.stringify({ questionId: 'h_q1', category: 'nicotine', prompt: 'test', textValue: 'жить не хочу' }),
    });
    assert.equal(hab.status, 200);
    assert.equal(hab.json.crisisTriggered, true);

    // Craving log reflection
    const crv = await srv.api('/api/habits/cravings', {
      method: 'POST',
      headers: aH,
      body: JSON.stringify({ reflection: 'лучше бы меня не было' }),
    });
    assert.equal(crv.status, 200);
    assert.equal(crv.json.crisisTriggered, true);

    // Goal description
    const goal = await srv.api('/api/goals', {
      method: 'POST',
      headers: aH,
      body: JSON.stringify({ title: 'План', description: 'хочу повеситься' }),
    });
    assert.equal(goal.status, 200);
    assert.equal(goal.json.crisisTriggered, true);

    // /v1 DUO pair -> thread -> crisis message + crisis moment
    const inv = await srv.api('/v1/pair-invites', { method: 'POST', headers: aH, body: JSON.stringify({}) });
    assert.equal(inv.status, 201);
    const acc = await srv.api('/v1/pair-invites/accept', {
      method: 'POST',
      headers: bH,
      body: JSON.stringify({ token: inv.json.token }),
    });
    assert.equal(acc.status, 200);
    const conf = await srv.api(`/v1/pair-invites/${inv.json.id}/confirm`, { method: 'POST', headers: aH, body: JSON.stringify({}) });
    assert.ok(conf.status === 200 || conf.status === 201, `expected 200/201, got ${conf.status}`);
    const pairId = acc.json.pair_id || conf.json.pair_id || conf.json.pair?.id || conf.json.id;

    const thr = await srv.api(`/v1/pairs/${pairId}/threads`, {
      method: 'POST',
      headers: { ...aH, 'Idempotency-Key': 'idem-thr-1' },
      body: JSON.stringify({ title: 'Обычный день', text: 'Всё спокойно' }),
    });
    assert.equal(thr.status, 201);

    const thrMsg = await srv.api(`/v1/threads/${thr.json.id}/messages`, {
      method: 'POST',
      headers: { ...aH, 'Idempotency-Key': 'idem-msg-crisis-1' },
      body: JSON.stringify({ text: 'не вижу смысла жить' }),
    });
    assert.equal(thrMsg.status, 200);
    assert.equal(thrMsg.json.safety_block, true);
    assert.equal(thrMsg.json.crisis_triggered, true);

    const mom = await srv.api(`/v1/pairs/${pairId}/moments`, {
      method: 'POST',
      headers: aH,
      body: JSON.stringify({ text: 'выпить все таблетки' }),
    });
    assert.equal(mom.status, 200);
    assert.equal(mom.json.safety_block, true);
    assert.equal(mom.json.crisis_triggered, true);
  } finally {
    await srv.stop();
  }
});
