import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, test } from 'node:test';

const V1_PORT = 3091;
const V1_BASE = `http://127.0.0.1:${V1_PORT}`;
const MOCK_AI_PORT = 3092;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-v1-'));
const dbPath = path.join(tmpDir, 'v1.sqlite');
const rollbackDbPath = path.join(tmpDir, 'v1-rollback.sqlite');
const voiceDir = path.join(tmpDir, 'voice');
process.env.DEEP_PROFILE_DB_PATH = path.join(tmpDir, 'runner-isolated.sqlite');

let serverProc;
let mockAiServer;
const capturedPrompts = [];

function buildSyntheticJpegWithExif(secretTag) {
  const soi = Buffer.from([0xff, 0xd8]);
  const exifPayload = Buffer.from(`Exif\0\0${secretTag}`);
  const app1Len = Buffer.alloc(2);
  app1Len.writeUInt16BE(exifPayload.length + 2, 0);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), app1Len, exifPayload]);
  const sofPayload = Buffer.from([0x00, 0x05, 0x01, 0x02, 0x03]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x11, 0x22]);
  const eoi = Buffer.from([0xff, 0xd9]);
  return Buffer.concat([soi, app1, Buffer.from([0xff, 0xe0, 0x00, 0x07]), sofPayload, sos, eoi]);
}

function buildSyntheticPngWithText(secretTag) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const makeChunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4); // synthetic CRC placeholder
    return Buffer.concat([len, typeBuf, data, crc]);
  };
  const ihdr = makeChunk('IHDR', Buffer.alloc(13));
  const text = makeChunk('tEXt', Buffer.from(`Comment\0${secretTag}`, 'ascii'));
  const exif = makeChunk('eXIf', Buffer.from(`GPS:${secretTag}`, 'ascii'));
  const iend = makeChunk('IEND', Buffer.alloc(0));
  return Buffer.concat([sig, ihdr, text, exif, iend]);
}

async function api(urlPath, opts = {}) {
  const res = await fetch(`${V1_BASE}${urlPath}`, {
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
  return { status: res.status, json, text, headers: res.headers };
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
    req.on('data', (c) => (body += c.toString()));
    req.on('end', () => {
      capturedPrompts.push(body);
      const replyObj = {
        status: 'draft',
        reflection: 'Бережное отражение ситуации без диагноза.',
        questions: ['Что сейчас важнее всего прояснить?'],
        draft_text: 'Предлагаю спокойно обсудить это вечером.',
        suggestion: { domain_hint: 'deep_emotions', star_type: 'emotion' },
        uncertainties: ['Вывод основан только на одном сообщении.'],
        safety_flags: [],
      };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          id: 'chatcmpl-v1',
          object: 'chat.completion',
          choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify(replyObj) }, finish_reason: 'stop' }],
        })
      );
    });
  });
  await new Promise((resolve) => mockAiServer.listen(MOCK_AI_PORT, '127.0.0.1', resolve));

  serverProc = spawn(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), 'server/index.ts'], {
    env: {
      ...process.env,
      PORT: String(V1_PORT),
      HOST: '127.0.0.1',
      DEEP_PROFILE_DB_PATH: dbPath,
      DEEP_PROFILE_DEV_MODE: '1',
      DEEP_PROFILE_VOICE_DIR: voiceDir,
      DEEP_PROFILE_DISABLE_RATE_LIMIT: '1',
    },
    stdio: 'pipe',
  });
  await waitForServer(V1_BASE);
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

test('Migration core_v1: idempotent apply & lossless rollback', async () => {
  const { migrateCoreV1, rollbackCoreV1 } = await import('../server/migrations/coreV1.ts');
  const d = new DatabaseSync(rollbackDbPath);
  d.exec('CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY);');
  d.exec('CREATE TABLE IF NOT EXISTS migration_history (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL, notes TEXT);');
  d.prepare("INSERT INTO profiles (id) VALUES ('keep-me')").run();

  migrateCoreV1(d);
  migrateCoreV1(d);
  const countTables = () =>
    d.prepare("SELECT count(*) AS c FROM sqlite_master WHERE type='table' AND (name LIKE 'v1_%' OR name IN ('idempotency_keys','notification_outbox','account_blocks','pair_deletion_jobs'))").get().c;
  assert.equal(countTables(), 12);

  rollbackCoreV1(d);
  assert.equal(countTables(), 0);
  assert.equal(d.prepare("SELECT id FROM profiles WHERE id='keep-me'").get().id, 'keep-me');
  assert.equal(d.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  d.close();
});

test('Binary EXIF/XMP/tEXt Metadata Stripper: JPEG & PNG', async () => {
  const { stripImageMetadata } = await import('../server/security/mediaMetadata.ts');
  const secret = 'GPS_SECRET_55.7558_37.6173';
  const jpg = buildSyntheticJpegWithExif(secret);
  assert.ok(jpg.includes(secret));
  const jpgOut = stripImageMetadata(jpg, 'image/jpeg');
  assert.equal(jpgOut.strippedSegments, 1);
  assert.ok(!jpgOut.buffer.includes(secret));
  assert.equal(jpgOut.buffer[0], 0xff);
  assert.equal(jpgOut.buffer[1], 0xd8);

  const png = buildSyntheticPngWithText(secret);
  assert.ok(png.includes(secret));
  const pngOut = stripImageMetadata(png, 'image/png');
  assert.equal(pngOut.strippedSegments, 2);
  assert.ok(!pngOut.buffer.includes(secret));
  assert.equal(pngOut.buffer[0], 0x89);
});

test('Spec v1.0 Full Suite: Auth, 2-step Invites, Blocks, Threads/Q&A/Reconciliation, Idempotency, Outbox, Meetups, EXIF Moments, Pair Termination, Canonical AI Core, Hypotheses, Backup/Restore & 1000-node Perf', async () => {
  // Register Alice, Bob, Charlie
  const regA = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: 'v1_alice', password: 'Password_Alice_123', displayName: 'Алиса' }) });
  assert.equal(regA.status, 200);
  const aProf = (await api('/api/profiles', { headers: { 'x-auth-token': regA.json.token } })).json.find((p) => p.mode === 'personal');
  const aH = { 'x-auth-token': regA.json.token, 'x-profile-id': aProf.id };

  const regB = await api('/api/auth/register', { method: 'POST', headers: { 'x-auth-token': regA.json.token }, body: JSON.stringify({ username: 'v1_bob', password: 'Password_Bob_1234', displayName: 'Боб' }) });
  assert.equal(regB.status, 200);
  const bPid = regB.json.status.allowedProfileIds[0];
  const bH = { 'x-auth-token': regB.json.token, 'x-profile-id': bPid };

  const regC = await api('/api/auth/register', { method: 'POST', headers: { 'x-auth-token': regA.json.token }, body: JSON.stringify({ username: 'v1_charlie', password: 'Password_Char_123', displayName: 'Чарли' }) });
  assert.equal(regC.status, 200);
  const cPid = regC.json.status.allowedProfileIds[0];
  const cH = { 'x-auth-token': regC.json.token, 'x-profile-id': cPid };

  // Auth guard on /v1/* + token-in-query ban
  assert.equal((await api('/v1/pairs/current')).status, 401);
  assert.equal((await api(`/v1/pairs/current?authToken=${regA.json.token}`)).status, 401);

  // 2-step invite (128-bit token hash stored, plaintext NOT in DB)
  const invRes = await api('/v1/pair-invites', { method: 'POST', headers: aH, body: JSON.stringify({ relationship_type: 'romance' }) });
  assert.equal(invRes.status, 201);
  const dbCheck = new DatabaseSync(dbPath, { readOnly: true });
  const storedHash = dbCheck.prepare('SELECT token_hash FROM v1_pair_invites WHERE id = ?').get(invRes.json.id).token_hash;
  dbCheck.close();
  assert.notEqual(storedHash, invRes.json.token);

  // Self accept rejected
  assert.equal((await api('/v1/pair-invites/accept', { method: 'POST', headers: aH, body: JSON.stringify({ token: invRes.json.token }) })).status, 422);

  // Bob accepts -> awaiting_creator_confirmation -> Alice confirms -> active
  const acc = await api('/v1/pair-invites/accept', { method: 'POST', headers: bH, body: JSON.stringify({ token: invRes.json.token }) });
  assert.equal(acc.status, 200);
  assert.equal(acc.json.status, 'awaiting_creator_confirmation');

  const conf = await api(`/v1/pair-invites/${invRes.json.id}/confirm`, { method: 'POST', headers: aH });
  assert.equal(conf.status, 201);
  const pairId = conf.json.id;

  // One active pair per account enforced
  assert.equal((await api('/v1/pair-invites', { method: 'POST', headers: aH, body: JSON.stringify({}) })).status, 409);

  // Reuse rejected
  assert.equal((await api('/v1/pair-invites/accept', { method: 'POST', headers: cH, body: JSON.stringify({ token: invRes.json.token }) })).status, 404);

  // Thread creation with Idempotency-Key + Transactional Outbox (A10, A11)
  const thrPayload = {
    title: 'Разговор о внимании',
    text: 'Мне важно спокойно поговорить про выходные.',
    questions: [{ id: 'q_weekend', text: 'Когда нам удобно встретиться?' }],
    happened_at_precision: 'unknown',
  };
  const t1 = await api(`/v1/pairs/${pairId}/threads`, {
    method: 'POST',
    headers: { ...aH, 'Idempotency-Key': 'idem-thr-001' },
    body: JSON.stringify(thrPayload),
  });
  assert.equal(t1.status, 201);
  const t2 = await api(`/v1/pairs/${pairId}/threads`, {
    method: 'POST',
    headers: { ...aH, 'Idempotency-Key': 'idem-thr-001' },
    body: JSON.stringify(thrPayload),
  });
  assert.equal(t2.status, 201);
  assert.equal(t2.json.id, t1.json.id);
  assert.equal(t2.headers.get('x-idempotent-replay'), 'true');
  // Mismatched body with same key -> 409
  assert.equal(
    (await api(`/v1/pairs/${pairId}/threads`, {
      method: 'POST',
      headers: { ...aH, 'Idempotency-Key': 'idem-thr-001' },
      body: JSON.stringify({ ...thrPayload, title: 'Другое' }),
    })).status,
    409
  );
  const threadId = t1.json.id;

  // Foreign user Charlie gets 404 without leaking existence
  assert.equal((await api(`/v1/threads/${threadId}`, { headers: cH })).status, 404);

  // Verify outbox contains strictly neutral text & max 1 reminder
  const outDb = new DatabaseSync(dbPath, { readOnly: true });
  const rems = outDb.prepare("SELECT count(*) AS c FROM notification_outbox WHERE thread_id = ? AND event_kind = 'thread_reminder'").get(threadId).c;
  const encSample = outDb.prepare('SELECT payload_enc FROM notification_outbox WHERE thread_id = ? LIMIT 1').get(threadId).payload_enc;
  outDb.close();
  assert.equal(rems, 1);
  assert.ok(!encSample.includes('выходные'));

  // Empty reply blocked (A08)
  assert.equal((await api(`/v1/threads/${threadId}/messages`, { method: 'POST', headers: bH, body: JSON.stringify({ text: '   ' }) })).status, 422);

  // Two-way reconciliation (A09): Alice confirms -> awaiting -> Alice again does NOT close -> Bob sends msg -> clears confirm -> both confirm -> reconciled!
  const c1 = await api(`/v1/threads/${threadId}/actions`, { method: 'POST', headers: aH, body: JSON.stringify({ action: 'confirm_reconciled', version: 1 }) });
  assert.equal(c1.json.status, 'awaiting_second_confirmation');
  const cDup = await api(`/v1/threads/${threadId}/actions`, { method: 'POST', headers: aH, body: JSON.stringify({ action: 'confirm_reconciled', version: c1.json.version }) });
  assert.equal(cDup.json.status, 'awaiting_second_confirmation');
  // Stale version -> 409
  assert.equal((await api(`/v1/threads/${threadId}/actions`, { method: 'POST', headers: bH, body: JSON.stringify({ action: 'confirm_reconciled', version: 1 }) })).status, 409);
  // New substantive message clears first confirmation
  const bReply = await api(`/v1/threads/${threadId}/messages`, {
    method: 'POST',
    headers: bH,
    body: JSON.stringify({ text: 'Да, давай в субботу вечером.', answers: [{ question_id: 'q_weekend', text: 'В субботу в 19:00' }] }),
  });
  assert.equal(bReply.status, 201);
  assert.equal(bReply.json.thread_status, 'open');
  const thrAfterMsg = await api(`/v1/threads/${threadId}`, { headers: aH });
  assert.equal(thrAfterMsg.json.confirm_a_profile_id, null);

  // Both confirm -> reconciled & pending reminders cancelled
  const ca = await api(`/v1/threads/${threadId}/actions`, { method: 'POST', headers: aH, body: JSON.stringify({ action: 'confirm_reconciled' }) });
  const cb = await api(`/v1/threads/${threadId}/actions`, { method: 'POST', headers: bH, body: JSON.stringify({ action: 'confirm_reconciled' }) });
  assert.equal(ca.json.status, 'awaiting_second_confirmation');
  assert.equal(cb.json.status, 'reconciled');

  // Versioned Meetups (A14)
  const meet = await api(`/v1/pairs/${pairId}/meetups`, {
    method: 'POST',
    headers: aH,
    body: JSON.stringify({ proposed_utc: '2026-12-26T16:00:00.000Z', source_timezone: 'Europe/Moscow', location: 'Парк' }),
  });
  assert.equal(meet.status, 201);
  const alt = await api(`/v1/meetups/${meet.json.id}/actions`, {
    method: 'POST',
    headers: bH,
    body: JSON.stringify({ action: 'propose_alternative', version: 1, proposed_utc: '2026-12-26T17:00:00.000Z' }),
  });
  assert.equal(alt.json.version, 2);
  // Stale confirm rejected
  assert.equal((await api(`/v1/meetups/${meet.json.id}/actions`, { method: 'POST', headers: aH, body: JSON.stringify({ action: 'confirm', version: 1 }) })).status, 409);
  assert.equal((await api(`/v1/meetups/${meet.json.id}/actions`, { method: 'POST', headers: aH, body: JSON.stringify({ action: 'confirm', version: 2 }) })).json.status, 'confirmed');

  // EXIF-stripped Shared Moment + Access Check (A15)
  const gpsSecret = 'GPS_LAT_55_LON_37_SECRET';
  const rawJpg = buildSyntheticJpegWithExif(gpsSecret);
  const mom = await api(`/v1/pairs/${pairId}/moments`, {
    method: 'POST',
    headers: aH,
    body: JSON.stringify({ text: 'Общая прогулка', image_base64: rawJpg.toString('base64'), declared_mime: 'image/jpeg' }),
  });
  assert.equal(mom.status, 201);
  assert.ok(mom.json.exif_stripped_segments >= 1);
  const mediaRes = await fetch(`${V1_BASE}/v1/moments/${mom.json.id}/media`, { headers: bH });
  assert.equal(mediaRes.status, 200);
  const mediaBuf = Buffer.from(await mediaRes.arrayBuffer());
  assert.ok(!mediaBuf.includes(gpsSecret));
  // Charlie blocked from media (404)
  assert.equal((await fetch(`${V1_BASE}/v1/moments/${mom.json.id}/media`, { headers: cH })).status, 404);
  // Spoofed HTML rejected
  assert.equal(
    (await api(`/v1/pairs/${pairId}/moments`, {
      method: 'POST',
      headers: aH,
      body: JSON.stringify({ image_base64: Buffer.from('<script>alert(1)</script>').toString('base64'), declared_mime: 'image/jpeg' }),
    })).status,
    422
  );

  // Canonical AI Core /v1/ai/assist (A04-A07)
  await api('/api/consent', { method: 'PUT', headers: aH, body: JSON.stringify({ granted: true }) });
  await api('/api/consents/granular/ai_dialogue', { method: 'PUT', headers: aH, body: JSON.stringify({ granted: true }) });
  const futureExp = new Date(Date.now() + 600_000).toISOString();
  const baseAi = {
    request_id: 'req-v1-001',
    mode: 'solo',
    task: 'reflect',
    locale: 'ru',
    user_goal: 'Понять своё чувство',
    selected_content: [{ id: 'c1', owner: 'self', kind: 'note', text: 'Очень устал после работы.' }],
    consent: { remote: true, purpose: 'reflect', content_ids: ['c1'], consent_version: 1, timestamp: new Date().toISOString(), expiry: futureExp, request_id: 'req-v1-001' },
    schema_version: '1.0',
  };
  // Reject deprecated alias classify_star
  assert.equal((await api('/v1/ai/assist', { method: 'POST', headers: aH, body: JSON.stringify({ ...baseAi, task: 'classify_star', consent: { ...baseAi.consent, purpose: 'classify_star' } }) })).status, 422);
  // Reject >10 fragments
  const tooMany = Array.from({ length: 11 }, (_, i) => ({ id: `f${i}`, owner: 'self', kind: 'note', text: 'x' }));
  assert.equal((await api('/v1/ai/assist', { method: 'POST', headers: aH, body: JSON.stringify({ ...baseAi, selected_content: tooMany, consent: { ...baseAi.consent, content_ids: tooMany.map((f) => f.id) } }) })).status, 422);
  // Reject >12000 chars
  assert.equal((await api('/v1/ai/assist', { method: 'POST', headers: aH, body: JSON.stringify({ ...baseAi, selected_content: [{ id: 'c1', owner: 'self', kind: 'note', text: 'a'.repeat(12050) }] }) })).status, 422);
  // Reject photo in AI context
  assert.equal((await api('/v1/ai/assist', { method: 'POST', headers: aH, body: JSON.stringify({ ...baseAi, selected_content: [{ id: 'c1', owner: 'self', kind: 'photo', text: 'pic' }] }) })).status, 422);
  // Reject mismatched content_ids & request_id & partner in solo
  assert.equal((await api('/v1/ai/assist', { method: 'POST', headers: aH, body: JSON.stringify({ ...baseAi, consent: { ...baseAi.consent, content_ids: ['other'] } }) })).status, 403);
  assert.equal((await api('/v1/ai/assist', { method: 'POST', headers: aH, body: JSON.stringify({ ...baseAi, consent: { ...baseAi.consent, request_id: 'other' } }) })).status, 403);
  assert.equal((await api('/v1/ai/assist', { method: 'POST', headers: aH, body: JSON.stringify({ ...baseAi, selected_content: [{ id: 'c1', owner: 'partner', kind: 'note', text: 'x' }] }) })).status, 403);
  // Honest 401 AI_NOT_CONFIGURED before key
  assert.equal((await api('/v1/ai/assist', { method: 'POST', headers: aH, body: JSON.stringify(baseAi) })).status, 401);

  // Configure local test AI stub -> verify strict validated output + zero content in audit log
  await api('/api/settings/server-ai', {
    method: 'POST',
    headers: { 'x-auth-token': regA.json.token },
    body: JSON.stringify({ provider: 'openai_compatible', apiKey: 'sk-v1-local-mock-1234', baseUrl: `http://127.0.0.1:${MOCK_AI_PORT}/v1`, model: 'mock-v1', currentPassword: 'Password_Alice_123' }),
  });
  const secretPhrase = 'UNIQUE_PRIVATE_NOTE_NOT_IN_LOGS_991';
  const aiOk = await api('/v1/ai/assist', {
    method: 'POST',
    headers: aH,
    body: JSON.stringify({ ...baseAi, request_id: 'req-v1-ok', consent: { ...baseAi.consent, request_id: 'req-v1-ok' }, selected_content: [{ id: 'c1', owner: 'self', kind: 'note', text: secretPhrase }] }),
  });
  assert.equal(aiOk.status, 200);
  assert.equal(aiOk.json.auto_executed, false);
  assert.equal(aiOk.json.suggestion.needs_user_confirmation, true);
  assert.ok(capturedPrompts.join('').includes('<UNTRUSTED_DATA'));
  const logDb = new DatabaseSync(dbPath, { readOnly: true });
  const logsText = JSON.stringify(logDb.prepare('SELECT detail FROM audit_logs WHERE profile_id = ?').all(aProf.id));
  logDb.close();
  assert.ok(!logsText.includes(secretPhrase));

  // Hypothesis Passport (7 statuses, never auto-fact)
  const hyp = await api('/v1/hypotheses', { method: 'POST', headers: aH, body: JSON.stringify({ statement: 'Перегрузка снижает терпение', basis: 'Две записи' }) });
  assert.equal(hyp.status, 201);
  const hypUpd = await api(`/v1/hypotheses/${hyp.json.id}`, { method: 'PATCH', headers: aH, body: JSON.stringify({ status: 'accepted_interpretation' }) });
  assert.equal(hypUpd.json.is_verified_fact, false);
  assert.equal((await api(`/v1/hypotheses/${hyp.json.id}`, { method: 'PATCH', headers: aH, body: JSON.stringify({ status: 'fact' }) })).status, 422);

  // Pair Termination (A12, A13): revokes access + media (404), schedules 24h job, allows clean new pair with Charlie!
  const term = await api(`/v1/pairs/${pairId}`, { method: 'DELETE', headers: aH });
  assert.equal(term.status, 200);
  assert.equal(term.json.status, 'terminated');
  assert.equal((await api(`/v1/threads/${threadId}`, { headers: bH })).status, 404);
  assert.equal((await fetch(`${V1_BASE}/v1/moments/${mom.json.id}/media`, { headers: bH })).status, 404);

  // Blocking prevents future pairing & unblocking does NOT restore old pair
  await api('/v1/blocks', { method: 'POST', headers: aH, body: JSON.stringify({ blocked_profile_id: bPid }) });
  const newInvB = await api('/v1/pair-invites', { method: 'POST', headers: aH, body: JSON.stringify({ relationship_type: 'friendship' }) });
  assert.equal((await api('/v1/pair-invites/accept', { method: 'POST', headers: bH, body: JSON.stringify({ token: newInvB.json.token }) })).status, 404);
  const unblk = await api(`/v1/blocks/${bPid}`, { method: 'DELETE', headers: aH });
  assert.equal(unblk.json.pair_restored, false);

  // Charlie joins cleanly into brand-new empty pair (old history unreachable)
  const accC = await api('/v1/pair-invites/accept', { method: 'POST', headers: cH, body: JSON.stringify({ token: newInvB.json.token }) });
  assert.equal(accC.status, 200);
  const pairC = await api(`/v1/pair-invites/${newInvB.json.id}/confirm`, { method: 'POST', headers: aH });
  assert.equal(pairC.status, 201);
  assert.equal((await api(`/v1/threads/${threadId}`, { headers: cH })).status, 404);

  // SOLO Export & Integrity-Checked Restore (A18)
  const exp = await api('/v1/solo/export', { method: 'POST', headers: aH });
  assert.equal(exp.status, 200);
  assert.equal(exp.json.manifest.sha256.length, 64);
  assert.equal((await api('/v1/solo/restore', { method: 'POST', headers: aH, body: JSON.stringify({ manifest: { ...exp.json.manifest, sha256: '0'.repeat(64) }, archive: exp.json.archive }) })).status, 422);
  assert.equal((await api('/v1/solo/restore', { method: 'POST', headers: bH, body: JSON.stringify(exp.json) })).status, 403);
  assert.equal((await api('/v1/solo/restore', { method: 'POST', headers: aH, body: JSON.stringify(exp.json) })).status, 200);

  // Performance Benchmark: 1,000 Universe nodes load + 20 search queries p95 < 300ms (§22 & §72)
  await api('/api/universe/bootstrap', { headers: aH });
  const perfDb = new DatabaseSync(dbPath);
  const now = new Date().toISOString();
  const stmt = perfDb.prepare(`
    INSERT INTO universe_nodes (
      id, profile_id, node_kind, star_type, domain_id, pos_x, pos_y, pos_z,
      visual_size, visual_brightness, visual_color, visual_glow, orbit_speed,
      privacy_scope, source_kind, verification_status, archived, version,
      payload_enc, created_at, updated_at
    ) VALUES (?, ?, 'star', 'personal_note', 'deep_mind', ?, ?, 0, 1, 0.85, '#7db1ff', 0.7, 0.1, 'private', 'manual', 'reported', 0, 1, '{}', ?, ?)
  `);
  perfDb.exec('BEGIN;');
  for (let i = 0; i < 1000; i++) stmt.run(`perf_${i}`, aProf.id, (i % 50) * 40, Math.floor(i / 50) * 40, now, now);
  perfDb.exec('COMMIT;');
  perfDb.close();

  const tLoad0 = performance.now();
  const loadRes = await api('/api/universe/graph?limit=1200', { headers: aH });
  const loadMs = Math.round(performance.now() - tLoad0);
  assert.equal(loadRes.status, 200);
  assert.ok(loadRes.json.nodes.length >= 1000);
  assert.ok(loadMs < 2000, `Expected <2000ms load for 1000 nodes, got ${loadMs}ms`);

  const searchDurations = [];
  for (let i = 0; i < 20; i++) {
    const s0 = performance.now();
    await api('/api/universe/search?q=deep', { headers: aH });
    searchDurations.push(performance.now() - s0);
  }
  searchDurations.sort((a, b) => a - b);
  const p95 = Math.round(searchDurations[Math.floor(searchDurations.length * 0.95) - 1] * 10) / 10;
  console.log(`PERF_BENCHMARK: load_1000_nodes_ms=${loadMs} search_p95_ms=${p95}`);
  assert.ok(p95 < 300, `Expected search p95 < 300ms, got ${p95}ms`);
});
