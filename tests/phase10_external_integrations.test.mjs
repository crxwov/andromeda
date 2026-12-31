import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { generateStructuredJson, validateJsonAgainstSchema } from '../server/aiClient.ts';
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

const stopAndClean = async (srv, tmpDir) => {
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
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
  } catch {}
};

function startMockSmtp({ authMode = 'LOGIN', failAuth = false, rejectRcpt = false, failFirst451 = false, hangMs = 0 } = {}) {
  let connCount = 0;
  const captured = [];
  const server = net.createServer((socket) => {
    socket.on('error', () => {});
    const thisConn = ++connCount;
    let buf = '';
    let inData = false;
    let authStep = 0;
    let dataBuf = '';
    const send = (line) => socket.write(`${line}\r\n`);
    if (hangMs > 0) {
      setTimeout(() => {
        try { socket.end(); } catch {}
      }, hangMs).unref?.();
      return;
    }
    send('220 mock.phase10.local ESMTP ready');

    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      while (buf.includes('\n')) {
        const idx = buf.indexOf('\n');
        const line = buf.slice(0, idx).replace(/\r$/, '');
        buf = buf.slice(idx + 1);
        if (inData) {
          if (line === '.') {
            inData = false;
            if (failFirst451 && thisConn === 1) {
              send('451 4.3.0 Temporary local problem');
            } else {
              captured.push(dataBuf);
              send('250 2.0.0 OK queued');
            }
            dataBuf = '';
          } else {
            dataBuf += (line.startsWith('..') ? line.slice(1) : line) + '\n';
          }
          continue;
        }
        if (authStep === 1) {
          authStep = 2;
          send('334 UGFzc3dvcmQ6');
          continue;
        }
        if (authStep === 2) {
          authStep = 0;
          send(failAuth ? '535 Auth failed' : '235 Auth ok');
          continue;
        }
        if (/^EHLO /i.test(line)) {
          send('250-mock.phase10.local');
          send(`250 AUTH ${authMode}`);
        } else if (/^AUTH PLAIN /i.test(line)) {
          send(failAuth ? '535 Auth failed' : '235 Auth ok');
        } else if (/^AUTH LOGIN$/i.test(line)) {
          authStep = 1;
          send('334 VXNlcm5hbWU6');
        } else if (/^MAIL FROM:/i.test(line)) {
          send('250 OK');
        } else if (/^RCPT TO:/i.test(line)) {
          send(rejectRcpt ? '550 5.1.1 User unknown' : '250 OK');
        } else if (/^DATA$/i.test(line)) {
          inData = true;
          send('354 End with dot');
        } else if (/^QUIT$/i.test(line)) {
          send('221 Bye');
          socket.end();
        } else {
          send('250 OK');
        }
      }
    });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port, captured, getConns: () => connCount }));
  });
}

test('Phase 10 SMTP matrix: AUTH PLAIN, transient 451 retry, 535 redaction, 550 no-retry, timeout, unreachable, CRLF, TLS', async () => {
  const plainSrv = await startMockSmtp({ authMode: 'PLAIN' });
  const retrySrv = await startMockSmtp({ authMode: 'LOGIN', failFirst451: true });
  const badAuthSrv = await startMockSmtp({ failAuth: true });
  const badRcptSrv = await startMockSmtp({ rejectRcpt: true });
  const hangSrv = await startMockSmtp({ hangMs: 2500 });
  const deadPort = await freePort();
  try {
    const baseCfg = (port, timeoutMs = 4000) =>
      resolveSmtpConfigFromEnv({
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: String(port),
        SMTP_USER: 'mailer',
        SMTP_PASS: 'top_secret_smtp_pass_987',
        SMTP_FROM: 'noreply@andromeda.local',
        SMTP_ALLOW_INSECURE_LOCALHOST: 'true',
        SMTP_REQUIRE_TLS: 'false',
        SMTP_STARTTLS: 'false',
        SMTP_TIMEOUT_MS: String(timeoutMs),
      });

    const pRes = await sendSmtpMail(baseCfg(plainSrv.port), { to: 'a@example.test', subject: 'OTP', text: 'Code 654321' });
    assert.equal(pRes.delivered, true);
    assert.equal(plainSrv.captured.length, 1);

    const rRes = await sendSmtpMail(baseCfg(retrySrv.port), { to: 'a@example.test', subject: 'OTP', text: 'Retry ok' });
    assert.equal(rRes.delivered, true);
    assert.equal(retrySrv.getConns(), 2, 'Transient 451 must trigger exactly 1 retry');

    const aRes = await sendSmtpMail(baseCfg(badAuthSrv.port), { to: 'a@example.test', subject: 'OTP', text: 'x' });
    assert.equal(aRes.delivered, false);
    assert.equal(aRes.errorCode, 'SMTP_AUTH_PASS_535');
    assert.ok(!JSON.stringify(aRes).includes('top_secret_smtp_pass_987'));

    const rcRes = await sendSmtpMail(baseCfg(badRcptSrv.port), { to: 'bad@example.test', subject: 'OTP', text: 'x' });
    assert.equal(rcRes.delivered, false);
    assert.equal(rcRes.errorCode, 'SMTP_RCPT_TO_550');
    assert.equal(badRcptSrv.getConns(), 1, 'Permanent 550 must NOT retry');

    const tRes = await sendSmtpMail(baseCfg(hangSrv.port, 500), { to: 'a@example.test', subject: 'OTP', text: 'x' });
    assert.equal(tRes.delivered, false);

    const uRes = await sendSmtpMail(baseCfg(deadPort, 500), { to: 'a@example.test', subject: 'OTP', text: 'x' });
    assert.equal(uRes.delivered, false);

    const cRes = await sendSmtpMail(baseCfg(plainSrv.port), { to: 'a@example.test', subject: 'Bad\r\nHeader', text: 'x' });
    assert.equal(cRes.errorCode, 'INVALID_EMAIL_HEADER');

    const remoteCfg = resolveSmtpConfigFromEnv({
      SMTP_HOST: 'smtp.provider.example',
      SMTP_PORT: '587',
      SMTP_USER: 'u',
      SMTP_PASS: 'p',
      SMTP_STARTTLS: 'false',
      SMTP_REQUIRE_TLS: 'true',
    });
    assert.equal((await sendSmtpMail(remoteCfg, { to: 'a@example.test', subject: 'OTP', text: 'x' })).errorCode, 'SMTP_TLS_REQUIRED');
  } finally {
    plainSrv.server.close();
    retrySrv.server.close();
    badAuthSrv.server.close();
    badRcptSrv.server.close();
    hangSrv.server.close();
  }
});

test('Phase 10 AI providers: valid, empty, bad JSON, schema mismatch, 401/403 no-retry, 429/503 retry, 500 redact, timeout, oversized, missing Gemini key', async () => {
  const schema = {
    type: 'object',
    required: ['reply', 'facts'],
    properties: { reply: { type: 'string' }, facts: { type: 'array', items: { type: 'string' } } },
  };
  const cfg = { provider: 'openai_compatible', apiKey: 'sk-test-secret-abcdef123456', baseUrl: 'https://mock.ai.local/v1', model: 'm1' };

  assert.equal(validateJsonAgainstSchema({ reply: 'ok', facts: ['a'] }, schema), null);
  assert.ok(validateJsonAgainstSchema({ reply: 123, facts: [] }, schema));

  // Missing Gemini key
  await assert.rejects(
    () => generateStructuredJson({ config: { provider: 'gemini', apiKey: '', baseUrl: '', model: 'm' }, systemInstruction: 's', userPrompt: 'u', jsonSchema: schema }),
    (err) => err.code === 'AI_NOT_CONFIGURED' && err.statusCode === 401
  );

  // Oversized context
  await assert.rejects(
    () => generateStructuredJson({ config: cfg, systemInstruction: 's', userPrompt: 'x'.repeat(125_000), jsonSchema: schema }),
    (err) => err.code === 'AI_CONTEXT_TOO_LARGE' && err.statusCode === 413
  );

  // Valid response
  const okOut = await generateStructuredJson({
    config: cfg, systemInstruction: 's', userPrompt: 'u', jsonSchema: schema,
    fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"reply":"hi","facts":["f1"]}' } }] }), { status: 200 }),
  });
  assert.deepEqual(okOut, { reply: 'hi', facts: ['f1'] });

  // Empty
  await assert.rejects(
    () => generateStructuredJson({ config: cfg, systemInstruction: 's', userPrompt: 'u', jsonSchema: schema, maxRetries: 0, fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: '  ' } }] }), { status: 200 }) }),
    (err) => err.code === 'AI_EMPTY_RESPONSE'
  );

  // Invalid JSON
  await assert.rejects(
    () => generateStructuredJson({ config: cfg, systemInstruction: 's', userPrompt: 'u', jsonSchema: schema, maxRetries: 0, fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: '{bad' } }] }), { status: 200 }) }),
    (err) => err.code === 'AI_INVALID_JSON'
  );

  // Schema mismatch (also verifies nullable: true accepted)
  assert.equal(
    validateJsonAgainstSchema({ reply: 'ok', facts: [], note: null }, {
      type: 'object',
      required: ['reply'],
      properties: { reply: { type: 'string' }, facts: { type: 'array', items: { type: 'string' } }, note: { type: 'string', nullable: true } },
    }),
    null
  );
  await assert.rejects(
    () => generateStructuredJson({ config: cfg, systemInstruction: 's', userPrompt: 'u', jsonSchema: schema, maxRetries: 0, fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"reply":"only"}' } }] }), { status: 200 }) }),
    (err) => err.code === 'AI_INVALID_JSON' && /схемы/.test(err.message)
  );

  // 401 & 403 must NOT retry
  for (const code of [401, 403]) {
    let calls = 0;
    await assert.rejects(
      () => generateStructuredJson({ config: cfg, systemInstruction: 's', userPrompt: 'u', jsonSchema: schema, fetchImpl: async () => { calls++; return new Response('unauthorized sk-test-secret-abcdef123456', { status: code }); } }),
      (err) => err.code === 'AI_AUTH_ERROR' && !err.message.includes('sk-test-secret')
    );
    assert.equal(calls, 1, `HTTP ${code} must not retry`);
  }

  // 429 transient retries and succeeds
  let calls429 = 0;
  const r429 = await generateStructuredJson({
    config: cfg, systemInstruction: 's', userPrompt: 'u', jsonSchema: schema,
    fetchImpl: async () => {
      calls429++;
      if (calls429 === 1) return new Response('rate limit', { status: 429 });
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"reply":"ok","facts":[]}' } }] }), { status: 200 });
    },
  });
  assert.equal(r429.reply, 'ok');
  assert.equal(calls429, 2);

  // 503 transient retries and succeeds
  let calls503 = 0;
  const r503 = await generateStructuredJson({
    config: cfg, systemInstruction: 's', userPrompt: 'u', jsonSchema: schema,
    fetchImpl: async () => {
      calls503++;
      if (calls503 === 1) return new Response('unavailable', { status: 503 });
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"reply":"back","facts":[]}' } }] }), { status: 200 });
    },
  });
  assert.equal(r503.reply, 'back');
  assert.equal(calls503, 2);

  // 500 does not leak raw secret body
  await assert.rejects(
    () => generateStructuredJson({ config: cfg, systemInstruction: 's', userPrompt: 'u', jsonSchema: schema, maxRetries: 0, fetchImpl: async () => new Response('boom sk-test-secret-abcdef123456', { status: 500 }) }),
    (err) => err.code === 'AI_PROVIDER_ERROR' && !err.message.includes('sk-test-secret')
  );

  // Timeout / Abort
  await assert.rejects(
    () => generateStructuredJson({
      config: cfg, systemInstruction: 's', userPrompt: 'u', jsonSchema: schema,
      fetchImpl: async () => { const e = new Error('aborted'); e.name = 'TimeoutError'; throw e; },
    }),
    (err) => err.code === 'AI_UNREACHABLE' && err.statusCode === 504
  );
});

test('Phase 10 FCM HTTP v1: RS256 JWT signature, neutral payload, token cache, UNREGISTERED cleanup, HTTPS guard', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

  // Rejects non-loopback HTTP override
  assert.equal(resolveFcmConfigFromEnv({
    FCM_PROJECT_ID: 'demo-proj', FCM_CLIENT_EMAIL: 'svc@demo.iam.gserviceaccount.com',
    FCM_PRIVATE_KEY: privPem, FCM_API_BASE_URL: 'http://evil.example.com',
  }), null);

  const cfg = resolveFcmConfigFromEnv({
    FCM_PROJECT_ID: 'demo-proj', FCM_CLIENT_EMAIL: 'svc@demo.iam.gserviceaccount.com',
    FCM_PRIVATE_KEY: privPem, FCM_TOKEN_URL: 'http://127.0.0.1:9999/token', FCM_API_BASE_URL: 'http://127.0.0.1:9999',
  });
  assert.ok(cfg);

  const jwt = buildFcmServiceJwt(cfg, 1700000000);
  const [h, p, s] = jwt.split('.');
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${h}.${p}`);
  verifier.end();
  assert.equal(verifier.verify(publicKey, Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')), true);

  clearFcmTokenCache();
  let tokenHits = 0;
  let capturedBody = null;
  const mockFetch = async (url, init) => {
    if (String(url).endsWith('/token')) {
      tokenHits++;
      return new Response(JSON.stringify({ access_token: 'mock_oauth_tok', expires_in: 3600 }), { status: 200 });
    }
    capturedBody = JSON.parse(init.body);
    return new Response(JSON.stringify({ name: 'projects/demo-proj/messages/1' }), { status: 200 });
  };
  assert.equal((await sendFcmV1Message(cfg, { deviceToken: 'fcm_tok_12345678901234567890', title: 'ANDROMEDA', body: 'Neutral' }, mockFetch)).status, 'sent');
  assert.equal((await sendFcmV1Message(cfg, { deviceToken: 'fcm_tok_12345678901234567890', title: 'ANDROMEDA', body: 'Neutral' }, mockFetch)).status, 'sent');
  assert.equal(tokenHits, 1, 'OAuth access token must be cached across sends');
  assert.equal(capturedBody.message.android.notification.visibility, 'private');

  // UNREGISTERED -> status unregistered
  const unreg = await sendFcmV1Message(
    cfg,
    { deviceToken: 'fcm_tok_12345678901234567890', title: 'ANDROMEDA', body: 'Neutral' },
    async () => new Response(JSON.stringify({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }), { status: 404 })
  );
  assert.equal(unreg.status, 'unregistered');

  // Unconfigured -> honest status
  assert.equal((await sendFcmV1Message(null, { deviceToken: 'fcm_tok_12345678901234567890', title: 'T', body: 'B' })).status, 'unconfigured');
});

test('Phase 10 server push/devices routes, consent gate, masking, APNs honesty, timezone & env diagnostics', async () => {
  // Env diagnostics: zero values leaked, detects invalid & prodFlagsUnsafe
  const diag = inspectEnvConfig({
    SMTP_PORT: '99999',
    GEMINI_API_KEY: 'AIzaSecretShouldNeverAppearHere12345',
    DEEP_PROFILE_PRODUCTION: '1',
    DEEP_PROFILE_DEV_MODE: '1',
  });
  const diagText = JSON.stringify(diag);
  assert.ok(!diagText.includes('AIzaSecretShouldNeverAppearHere12345'));
  assert.equal(diag.items.find((i) => i.name === 'SMTP_PORT').status, 'invalid');
  assert.equal(diag.items.find((i) => i.name === 'GEMINI_API_KEY').status, 'configured');
  assert.equal(diag.prodFlagsUnsafe, true);

  // Timezone helper
  const utc = resolveZonedDayAndMinutes(new Date('2026-06-15T22:30:00Z'), 'UTC');
  const msk = resolveZonedDayAndMinutes(new Date('2026-06-15T22:30:00Z'), 'Europe/Moscow');
  assert.equal(utc.dayStr, '2026-06-15');
  assert.equal(msk.dayStr, '2026-06-16');

  // Live server routes
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'andromeda-p10-'));
  const dbPath = path.join(tmpDir, 'p10.sqlite');
  const key = crypto.randomBytes(32).toString('hex');
  const setupToken = 'st_' + crypto.randomBytes(8).toString('hex');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const srv = spawn(process.execPath, [path.join(ROOT, 'node_modules/tsx/dist/cli.mjs'), path.join(ROOT, 'server/index.ts')], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(port), HOST: '127.0.0.1',
      DEEP_PROFILE_DB_PATH: dbPath, DEEP_PROFILE_ENCRYPTION_KEY: key,
      DEEP_PROFILE_ALLOW_NEW_DB: '1', DEEP_PROFILE_PRODUCTION: '1',
      DEEP_PROFILE_DEV_MODE: '0', DEEP_PROFILE_SETUP_TOKEN: setupToken,
      DEEP_PROFILE_DISABLE_RATE_LIMIT: '1', CARE_MINORS_ENABLED: 'false', DISABLE_BG_WORKERS: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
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
    const reg = await call('/api/auth/register', { method: 'POST', body: { username: 'p10_owner', password: 'StrongPassword#2026!', setupToken } });
    const tok = reg.json.token;
    const pA = 'personal-default';
    const pB = (await call('/api/profiles', { method: 'POST', token: tok, body: { displayName: 'Second', mode: 'personal' } })).json.id;

    // Blocked without proactive_checkin consent
    const rawFcmToken = 'fcm_android_raw_secret_token_9988776655';
    assert.equal((await call('/api/push/devices', { method: 'POST', token: tok, pid: pA, body: { platform: 'android_fcm', token: rawFcmToken } })).status, 403);

    // Grant granular consent -> register FCM & APNs tokens
    assert.equal((await call('/api/consents/granular/proactive_checkin', { method: 'PUT', token: tok, pid: pA, body: { granted: true } })).status, 200);
    assert.equal((await call('/api/push/devices', { method: 'POST', token: tok, pid: pA, body: { platform: 'windows_bad', token: rawFcmToken } })).status, 400);
    assert.equal((await call('/api/push/devices', { method: 'POST', token: tok, pid: pA, body: { platform: 'android_fcm', token: 'short' } })).status, 400);
    const d1 = await call('/api/push/devices', { method: 'POST', token: tok, pid: pA, body: { platform: 'android_fcm', token: rawFcmToken, deviceLabel: 'Pixel Test' } });
    assert.equal(d1.status, 201);
    const d2 = await call('/api/push/devices', { method: 'POST', token: tok, pid: pA, body: { platform: 'ios_apns', token: 'apns_raw_token_11223344556677889900' } });
    assert.equal(d2.status, 201);

    // Listing must mask raw tokens
    const list = await call('/api/push/devices', { token: tok, pid: pA });
    assert.equal(list.json.devices.length, 2);
    assert.equal(list.json.apnsSupported, false);
    assert.ok(!JSON.stringify(list.json).includes(rawFcmToken), 'Raw FCM token must never be returned');

    // Test push honestly reports fcmConfigured: false and apnsSkipped: 1
    const pushTest = await call('/api/push/test', { method: 'POST', token: tok, pid: pA });
    assert.equal(pushTest.json.fcmConfigured, false);
    assert.equal(pushTest.json.apnsSkipped, 1);

    // Cross-profile delete blocked
    assert.equal((await call(`/api/push/devices/${d1.json.id}`, { method: 'DELETE', token: tok, pid: pB })).status, 404);
    assert.equal((await call(`/api/push/devices/${d1.json.id}`, { method: 'DELETE', token: tok, pid: pA })).status, 200);
  } finally {
    await stopAndClean(srv, tmpDir);
  }

  // Telegram hardening invariants
  const tg = fs.readFileSync(path.join(ROOT, 'server/telegramBot.ts'), 'utf8');
  assert.ok(tg.includes('claimTelegramUpdate'));
  assert.ok(tg.includes('res.status === 429'));
  assert.ok(tg.includes('retry_after'));
  const idx = fs.readFileSync(path.join(ROOT, 'server/index.ts'), 'utf8');
  assert.ok(idx.includes("app.post('/api/settings/telegram', authRateLimit"));
});
