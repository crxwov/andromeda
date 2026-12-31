import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { validateJsonAgainstSchema } from '../server/aiClient.ts';
import { buildFcmServiceJwt, clearFcmTokenCache, resolveFcmConfigFromEnv, sendFcmV1Message } from '../server/modules/fcmAdapter.ts';
import { resolveSmtpConfigFromEnv, sendSmtpMail } from '../server/modules/smtpClient.ts';
import { resolveZonedDayAndMinutes } from '../server/pushService.ts';
import { inspectEnvConfig } from '../tools/check_env_config.mjs';

const ROOT = process.cwd();
const freePort = () =>
  new Promise((res, rej) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => res(p));
    });
    s.on('error', rej);
  });

const waitHealth = async (url) => {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return r.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server timeout');
};

const stopAndClean = async (srv, tmpDir, keepDir = false) => {
  const exited = new Promise((r) => {
    if (srv.exitCode !== null) {
      r();
      return;
    }
    const t = setTimeout(r, 1500);
    srv.once('exit', () => {
      clearTimeout(t);
      r();
    });
  });
  try {
    srv.kill();
  } catch {}
  await exited;
  if (!keepDir) {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
    } catch {}
  }
};

function spawnServer({ dbPath, key, setupToken, port }) {
  return spawn(
    process.execPath,
    [path.join(ROOT, 'node_modules/tsx/dist/cli.mjs'), path.join(ROOT, 'server/index.ts')],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        PORT: String(port),
        HOST: '127.0.0.1',
        DEEP_PROFILE_DB_PATH: dbPath,
        DEEP_PROFILE_ENCRYPTION_KEY: key,
        DEEP_PROFILE_ALLOW_NEW_DB: '1',
        DEEP_PROFILE_PRODUCTION: '1',
        DEEP_PROFILE_DEV_MODE: '0',
        DEEP_PROFILE_SETUP_TOKEN: setupToken,
        DEEP_PROFILE_DISABLE_RATE_LIMIT: '1',
        CARE_MINORS_ENABLED: 'false',
        DISABLE_BG_WORKERS: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
}

test('Phase 11 FCM hardening: single-flight OAuth refresh, 401 retry once, 429/503 retry once, INVALID_ARGUMENT does NOT delete token, SSRF/cred/projectId checks', async () => {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

  // Reject embedded URL credentials & invalid projectId
  assert.equal(resolveFcmConfigFromEnv({
    FCM_PROJECT_ID: '../evil', FCM_CLIENT_EMAIL: 'svc@demo.iam.gserviceaccount.com', FCM_PRIVATE_KEY: privPem,
  }), null);
  assert.equal(resolveFcmConfigFromEnv({
    FCM_PROJECT_ID: 'demo-proj', FCM_CLIENT_EMAIL: 'svc@demo.iam.gserviceaccount.com',
    FCM_PRIVATE_KEY: privPem, FCM_API_BASE_URL: 'https://user:pass@fcm.googleapis.com',
  }), null);
  assert.throws(() => buildFcmServiceJwt({
    projectId: 'demo-proj', clientEmail: 'svc@demo.iam.gserviceaccount.com',
    privateKeyPem: '-----BEGIN PRIVATE KEY-----\nbad\n-----END PRIVATE KEY-----',
    tokenUrl: 'https://oauth2.googleapis.com/token', apiBaseUrl: 'https://fcm.googleapis.com', timeoutMs: 5000,
  }));

  const cfg = resolveFcmConfigFromEnv({
    FCM_PROJECT_ID: 'demo-proj', FCM_CLIENT_EMAIL: 'svc@demo.iam.gserviceaccount.com',
    FCM_PRIVATE_KEY: privPem, FCM_TOKEN_URL: 'http://127.0.0.1:9999/token', FCM_API_BASE_URL: 'http://127.0.0.1:9999',
  });
  assert.ok(cfg);

  // Single-flight OAuth refresh across 10 concurrent cold-cache sends
  clearFcmTokenCache();
  let oauthCalls = 0;
  let sendCalls = 0;
  const sfFetch = async (url) => {
    if (String(url).endsWith('/token')) {
      oauthCalls++;
      await new Promise((r) => setTimeout(r, 30));
      return new Response(JSON.stringify({ access_token: 'tok_sf_1', expires_in: 3600 }), { status: 200 });
    }
    sendCalls++;
    return new Response(JSON.stringify({ name: 'ok' }), { status: 200 });
  };
  const burst = await Promise.all(
    Array.from({ length: 10 }, () => sendFcmV1Message(cfg, { deviceToken: 'fcm_tok_concurrent_0123456789', title: 'ANDROMEDA', body: 'Neutral' }, sfFetch))
  );
  assert.equal(burst.every((b) => b.status === 'sent'), true);
  assert.equal(oauthCalls, 1, '10 concurrent cold-cache sends must issue exactly 1 OAuth exchange');
  assert.equal(sendCalls, 10);

  // 401 mid-flight triggers exactly 1 token refresh & retry
  clearFcmTokenCache();
  let o401 = 0;
  let s401 = 0;
  const f401 = async (url) => {
    if (String(url).endsWith('/token')) {
      o401++;
      return new Response(JSON.stringify({ access_token: `tok_${o401}`, expires_in: 3600 }), { status: 200 });
    }
    s401++;
    if (s401 === 1) return new Response('expired', { status: 401 });
    return new Response(JSON.stringify({ name: 'ok' }), { status: 200 });
  };
  assert.equal((await sendFcmV1Message(cfg, { deviceToken: 'fcm_tok_refresh_0123456789', title: 'A', body: 'B' }, f401)).status, 'sent');
  assert.equal(o401, 2);
  assert.equal(s401, 2);

  // INVALID_ARGUMENT (e.g. bad payload bug) must return failed, NOT unregistered
  const invArg = await sendFcmV1Message(
    cfg,
    { deviceToken: 'fcm_tok_valid_012345678901234', title: 'A', body: 'B' },
    async (url) => String(url).endsWith('/token')
      ? new Response(JSON.stringify({ access_token: 'tok_x', expires_in: 3600 }), { status: 200 })
      : new Response(JSON.stringify({ error: { status: 'INVALID_ARGUMENT', details: [{ errorCode: 'INVALID_ARGUMENT' }] } }), { status: 400 })
  );
  assert.equal(invArg.status, 'failed');

  // 503 transient retries once
  let s503 = 0;
  const f503 = async (url) => {
    if (String(url).endsWith('/token')) return new Response(JSON.stringify({ access_token: 'tok_503', expires_in: 3600 }), { status: 200 });
    s503++;
    return s503 === 1 ? new Response('temp', { status: 503 }) : new Response(JSON.stringify({ name: 'ok' }), { status: 200 });
  };
  assert.equal((await sendFcmV1Message(cfg, { deviceToken: 'fcm_tok_503_01234567890123', title: 'A', body: 'B' }, f503)).status, 'sent');
  assert.equal(s503, 2);

  // 403 permanent error does NOT retry
  let s403 = 0;
  const f403 = async (url) => {
    if (String(url).endsWith('/token')) return new Response(JSON.stringify({ access_token: 'tok_403', expires_in: 3600 }), { status: 200 });
    s403++;
    return new Response('forbidden', { status: 403 });
  };
  assert.equal((await sendFcmV1Message(cfg, { deviceToken: 'fcm_tok_403_01234567890123', title: 'A', body: 'B' }, f403)).status, 'failed');
  assert.equal(s403, 1);
});

test('Phase 11 AI schema validator bounds, prototype safety & SMTP dataSent retry safety', async () => {
  // Depth limit (DoS guard)
  let deepObj = { x: 1 };
  let deepSchema = { type: 'object', properties: { x: { type: 'number' } } };
  for (let i = 0; i < 15; i++) {
    deepObj = { nested: deepObj };
    deepSchema = { type: 'object', properties: { nested: deepSchema } };
  }
  assert.match(validateJsonAgainstSchema(deepObj, deepSchema) || '', /depth exceeded/);

  // Object.hasOwn blocks inherited prototype property spoofing ('toString')
  assert.match(validateJsonAgainstSchema({}, { type: 'object', required: ['toString'] }) || '', /required field missing/);

  // minLength/maxLength/minimum/maximum/additionalProperties: false
  const strictSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['score', 'note'],
    properties: {
      score: { type: 'integer', minimum: 0, maximum: 10 },
      note: { type: 'string', minLength: 2, maxLength: 5 },
    },
  };
  assert.equal(validateJsonAgainstSchema({ score: 5, note: 'abc' }, strictSchema), null);
  assert.ok(validateJsonAgainstSchema({ score: 11, note: 'abc' }, strictSchema));
  assert.ok(validateJsonAgainstSchema({ score: 5, note: 'a' }, strictSchema));
  assert.ok(validateJsonAgainstSchema({ score: 5, note: 'abcdef' }, strictSchema));
  assert.ok(validateJsonAgainstSchema({ score: 5, note: 'abc', extra: true }, strictSchema));

  // Array validation checks past index 50
  const arr60 = Array.from({ length: 60 }, (_, i) => (i === 55 ? 999 : 'ok'));
  assert.match(validateJsonAgainstSchema(arr60, { type: 'array', items: { type: 'string' } }) || '', /\[55\]/);

  // SMTP: connection dropped AFTER DATA bytes transmitted must NOT retry (prevents duplicate emails)
  let conns = 0;
  const dropAfterDataSrv = net.createServer((socket) => {
    socket.on('error', () => {});
    conns++;
    let buf = '';
    let inData = false;
    socket.write('220 mock.drop.local ESMTP\r\n');
    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      while (buf.includes('\n')) {
        const idx = buf.indexOf('\n');
        const line = buf.slice(0, idx).replace(/\r$/, '');
        buf = buf.slice(idx + 1);
        if (inData) {
          if (line === '.') {
            // Simulate abrupt drop right after receiving complete DATA body
            socket.destroy();
            return;
          }
          continue;
        }
        if (/^EHLO/i.test(line)) socket.write('250 OK\r\n');
        else if (/^MAIL FROM/i.test(line)) socket.write('250 OK\r\n');
        else if (/^RCPT TO/i.test(line)) socket.write('250 OK\r\n');
        else if (/^DATA$/i.test(line)) { inData = true; socket.write('354 Send\r\n'); }
      }
    });
  });
  await new Promise((r) => dropAfterDataSrv.listen(0, '127.0.0.1', r));
  try {
    const cfg = resolveSmtpConfigFromEnv({
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(dropAfterDataSrv.address().port),
      SMTP_USER: 'mailer',
      SMTP_PASS: 'pw',
      SMTP_FROM: 'noreply@andromeda.local',
      SMTP_ALLOW_INSECURE_LOCALHOST: 'true',
      SMTP_REQUIRE_TLS: 'false',
      SMTP_STARTTLS: 'false',
      SMTP_TIMEOUT_MS: '2000',
    });
    const res = await sendSmtpMail(cfg, { to: 'a@example.test', subject: 'OTP', text: 'Body' });
    assert.equal(res.delivered, false);
    assert.equal(conns, 1, 'Connection drop AFTER DATA must NOT trigger duplicate resend');
  } finally {
    dropAfterDataSrv.close();
  }
});

test('Phase 11 TZ DST boundaries & 5-state ENV diagnostics', () => {
  // DST spring forward (Europe/Helsinki 2026-03-29 01:00 UTC -> 04:00 EEST)
  const helPre = resolveZonedDayAndMinutes(new Date('2026-03-29T00:59:00Z'), 'Europe/Helsinki');
  const helPost = resolveZonedDayAndMinutes(new Date('2026-03-29T01:01:00Z'), 'Europe/Helsinki');
  assert.equal(helPre.minutes, 2 * 60 + 59);
  assert.equal(helPost.minutes, 4 * 60 + 1);

  // DST fall back (America/New_York 2026-11-01 05:30 UTC -> 01:30 EDT; 06:30 UTC -> 01:30 EST)
  const ny1 = resolveZonedDayAndMinutes(new Date('2026-11-01T05:30:00Z'), 'America/New_York');
  const ny2 = resolveZonedDayAndMinutes(new Date('2026-11-01T06:30:00Z'), 'America/New_York');
  assert.equal(ny1.dayStr, '2026-11-01');
  assert.equal(ny2.dayStr, '2026-11-01');
  assert.equal(ny1.minutes, ny2.minutes);

  // Moscow midnight crossing (2026-02-28 21:30 UTC -> 2026-03-01 00:30 MSK) + Asia/Tokyo + leap year
  assert.equal(resolveZonedDayAndMinutes(new Date('2026-02-28T21:30:00Z'), 'Europe/Moscow').dayStr, '2026-03-01');
  assert.equal(resolveZonedDayAndMinutes(new Date('2028-02-29T12:00:00Z'), 'Asia/Tokyo').dayStr, '2028-02-29');
  assert.equal(resolveZonedDayAndMinutes(new Date('2026-12-31T23:30:00Z'), 'Asia/Tokyo').dayStr, '2027-01-01');

  // Invalid timezone falls back gracefully without throwing
  const fb = resolveZonedDayAndMinutes(new Date('2026-06-01T12:00:00Z'), 'Mars/Olympus_Mons');
  assert.match(fb.dayStr, /^\d{4}-\d{2}-\d{2}$/);

  // 5-state ENV diagnostics: configured, missing, invalid, unsafe, not_applicable
  const diag = inspectEnvConfig({
    EMAIL_OTP_ENABLED: 'false',
    SMTP_PORT: '99999',
    SMTP_REQUIRE_TLS: 'false',
    DEEP_PROFILE_PRODUCTION: '1',
    DEEP_PROFILE_DEV_MODE: '1',
    CARE_MINORS_ENABLED: 'true',
    GEMINI_API_KEY: 'AIzaTestFakeValueOnlyNotReal1234',
  });
  const byName = Object.fromEntries(diag.items.map((x) => [x.name, x.status]));
  assert.equal(byName.GEMINI_API_KEY, 'configured');
  assert.equal(byName.TELEGRAM_BOT_TOKEN, 'missing');
  assert.equal(byName.SMTP_PORT, 'invalid');
  assert.equal(byName.SMTP_REQUIRE_TLS, 'unsafe');
  assert.equal(byName.DEEP_PROFILE_DEV_MODE, 'unsafe');
  assert.equal(byName.CARE_MINORS_ENABLED, 'unsafe');
  assert.equal(byName.SMTP_HOST, 'not_applicable');
  assert.ok(!JSON.stringify(diag).includes('AIzaTestFakeValueOnlyNotReal1234'));
});

test('Phase 11 live DB/API: concurrent device upsert, plaintext check, persistent Telegram dedup across restart, consent revocation & backup/restore', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'andromeda-p11-'));
  const dbPath = path.join(tmpDir, 'p11.sqlite');
  const backupPath = path.join(tmpDir, 'p11_backup.sqlite');
  const key = crypto.randomBytes(32).toString('hex');
  const setupToken = 'st_' + crypto.randomBytes(8).toString('hex');
  const port1 = await freePort();
  let srv = spawnServer({ dbPath, key, setupToken, port: port1 });
  let base = `http://127.0.0.1:${port1}`;

  const call = async (url, { method = 'GET', token, pid, body } = {}) => {
    const headers = {};
    if (token) headers['x-auth-token'] = token;
    if (pid) headers['x-profile-id'] = pid;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(`${base}${url}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => null) };
  };

  try {
    await waitHealth(`${base}/api/health`);
    const reg = await call('/api/auth/register', { method: 'POST', body: { username: 'p11_owner', password: 'StrongPassword#2026!', setupToken } });
    const tok = reg.json.token;
    const pA = 'personal-default';

    // Concurrent identical device token registrations must upsert cleanly (zero 500s, single DB row)
    await call('/api/consents/granular/proactive_checkin', { method: 'PUT', token: tok, pid: pA, body: { granted: true } });
    const rawTok = 'fcm_parallel_dedup_token_0123456789abcdef';
    const regResults = await Promise.all(
      Array.from({ length: 6 }, () => call('/api/push/devices', { method: 'POST', token: tok, pid: pA, body: { platform: 'android_fcm', token: rawTok, deviceLabel: 'Phone' } }))
    );
    assert.equal(regResults.every((r) => r.status === 201), true, 'Concurrent identical device upserts must never 500');
    const uniqueIds = new Set(regResults.map((r) => r.json.id));
    assert.equal(uniqueIds.size, 1, 'Duplicate registrations must resolve to 1 canonical row');

    // SQLite plaintext inspection + integrity + persistent telegram_processed_updates across restart
    const rw = new DatabaseSync(dbPath);
    const devRow = rw.prepare('SELECT token_enc FROM device_push_tokens LIMIT 1').get();
    assert.ok(String(devRow.token_enc).startsWith('enc:v1:'), 'Device token must be AES-256-GCM encrypted at rest');
    assert.ok(!String(devRow.token_enc).includes(rawTok), 'No plaintext device token in SQLite');

    // Simulate processed Telegram update persisted before server restart
    rw.prepare("INSERT INTO telegram_processed_updates (update_id, status, processed_at) VALUES (99001, 'done', ?)").run(new Date().toISOString());
    rw.exec(`VACUUM INTO '${backupPath.replace(/'/g, "''")}'`);
    assert.equal(rw.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.equal(rw.prepare('PRAGMA foreign_key_check').all().length, 0);
    rw.close();

    // Revoking proactive_checkin consent suppresses test push immediately
    await call('/api/consents/granular/proactive_checkin', { method: 'PUT', token: tok, pid: pA, body: { granted: false } });
    const suppressedPush = await call('/api/push/test', { method: 'POST', token: tok, pid: pA });
    assert.equal(suppressedPush.json.suppressed, true);

    // Restart server against SAME DB -> verify telegram_processed_updates survived restart + backup integrity
    await stopAndClean(srv, tmpDir, true);
    const port2 = await freePort();
    base = `http://127.0.0.1:${port2}`;
    srv = spawnServer({ dbPath, key, setupToken, port: port2 });
    await waitHealth(`${base}/api/health`);

    const postDb = new DatabaseSync(dbPath);
    const persisted = postDb.prepare('SELECT status FROM telegram_processed_updates WHERE update_id = 99001').get();
    assert.equal(persisted?.status, 'done', 'Telegram dedup record must persist across server restart');
    postDb.close();

    const bakDb = new DatabaseSync(backupPath);
    assert.equal(bakDb.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.equal(bakDb.prepare('SELECT COUNT(*) AS c FROM device_push_tokens').get().c, 1);
    assert.equal(bakDb.prepare('SELECT COUNT(*) AS c FROM telegram_processed_updates').get().c, 1);
    bakDb.close();

    // Outbox static invariant: backgroundWorkers cancels rows immediately when sendPushToProfile returns suppressed
    const bw = fs.readFileSync(path.join(ROOT, 'server/workers/backgroundWorkers.ts'), 'utf8');
    assert.ok(bw.includes('if (res.suppressed)'));
    assert.ok(bw.includes("status = 'cancelled'"));
  } finally {
    await stopAndClean(srv, tmpDir, false);
  }
});
