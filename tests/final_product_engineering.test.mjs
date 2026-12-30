import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { resolveSmtpConfigFromEnv, sendSmtpMail } from '../server/modules/smtpClient.ts';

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

function startMockSmtpServer({ failAuth = false } = {}) {
  const captured = [];
  const server = net.createServer((socket) => {
    socket.on('error', () => {});
    let buffer = '';
    let inData = false;
    let authStep = 0;
    let dataBuf = '';
    const send = (line) => socket.write(`${line}\r\n`);
    send('220 mock.smtp.local ESMTP ready');

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      while (buffer.includes('\n')) {
        const idx = buffer.indexOf('\n');
        const line = buffer.slice(0, idx).replace(/\r$/, '');
        buffer = buffer.slice(idx + 1);

        if (inData) {
          if (line === '.') {
            inData = false;
            captured.push(dataBuf);
            dataBuf = '';
            send('250 2.0.0 OK queued');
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
          send(failAuth ? '535 5.7.8 Auth failed' : '235 2.7.0 Auth ok');
          continue;
        }

        if (/^EHLO /i.test(line)) {
          send('250-mock.smtp.local');
          send('250 AUTH LOGIN');
        } else if (/^AUTH LOGIN/i.test(line)) {
          authStep = 1;
          send('334 VXNlcm5hbWU6');
        } else if (/^MAIL FROM:/i.test(line)) {
          send('250 2.1.0 OK');
        } else if (/^RCPT TO:/i.test(line)) {
          send('250 2.1.5 OK');
        } else if (/^DATA$/i.test(line)) {
          inData = true;
          send('354 End data with <CR><LF>.<CR><LF>');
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
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, captured });
    });
  });
}

test('SMTP client: mock SMTP delivery, dot-stuffing, auth-error redaction, CRLF & TLS enforcement', async () => {
  const okSmtp = await startMockSmtpServer();
  const badAuthSmtp = await startMockSmtpServer({ failAuth: true });
  try {
    const cfg = resolveSmtpConfigFromEnv({
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(okSmtp.port),
      SMTP_USER: 'tester',
      SMTP_PASS: 'super_secret_pw_12345',
      SMTP_FROM: 'noreply@andromeda.local',
      SMTP_ALLOW_INSECURE_LOCALHOST: 'true',
      SMTP_REQUIRE_TLS: 'false',
      SMTP_STARTTLS: 'false',
      SMTP_TIMEOUT_MS: '5000',
    });
    assert.ok(cfg, 'Loopback mock SMTP config should resolve');

    const sent = await sendSmtpMail(cfg, {
      to: 'user@example.test',
      subject: 'ANDROMEDA OTP',
      text: 'Code: 123456\n.leading-dot-line',
    });
    assert.equal(sent.delivered, true);
    assert.ok(okSmtp.captured.length === 1);
    assert.ok(okSmtp.captured[0].includes('Code: 123456'));
    assert.ok(okSmtp.captured[0].includes('.leading-dot-line'), 'Dot-stuffing should round-trip cleanly');

    // Auth failure must not leak password
    const badCfg = { ...cfg, port: badAuthSmtp.port };
    const failRes = await sendSmtpMail(badCfg, { to: 'user@example.test', subject: 'Test', text: 'Body' });
    assert.equal(failRes.delivered, false);
    assert.equal(failRes.errorCode, 'SMTP_AUTH_PASS_535');
    assert.ok(!JSON.stringify(failRes).includes('super_secret_pw_12345'));

    // CRLF header injection must fail closed
    const crlfRes = await sendSmtpMail(cfg, { to: 'user@example.test', subject: 'Hi\r\nBcc: evil@x.y', text: 'x' });
    assert.equal(crlfRes.delivered, false);
    assert.equal(crlfRes.errorCode, 'INVALID_EMAIL_HEADER');

    // Non-loopback plaintext SMTP must refuse without TLS
    const remoteCfg = resolveSmtpConfigFromEnv({
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_USER: 'u',
      SMTP_PASS: 'p',
      SMTP_STARTTLS: 'false',
      SMTP_REQUIRE_TLS: 'true',
    });
    const tlsBlocked = await sendSmtpMail(remoteCfg, { to: 'user@example.test', subject: 'Test', text: 'x' });
    assert.equal(tlsBlocked.delivered, false);
    assert.equal(tlsBlocked.errorCode, 'SMTP_TLS_REQUIRED');
  } finally {
    okSmtp.server.close();
    badAuthSmtp.server.close();
  }
});

test('Final integration: IDOR cross-rel overwrite blocked, /api/bootstrap, pagination, >2500 Universe search, atomic AI error, OTP race, backup/restore', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'andromeda-final-eng-'));
  const dbPath = path.join(tmpDir, 'final.sqlite');
  const backupPath = path.join(tmpDir, 'backup.sqlite');
  const key = crypto.randomBytes(32).toString('hex');
  const wrongKey = crypto.randomBytes(32).toString('hex');
  const setupToken = 'st_' + crypto.randomBytes(8).toString('hex');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const mockSmtp = await startMockSmtpServer();

  const srv = spawn(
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
        EMAIL_OTP_ENABLED: 'true',
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: String(mockSmtp.port),
        SMTP_USER: 'tester',
        SMTP_PASS: 'pw_test_only',
        SMTP_FROM: 'noreply@andromeda.local',
        SMTP_ALLOW_INSECURE_LOCALHOST: 'true',
        SMTP_REQUIRE_TLS: 'false',
        SMTP_STARTTLS: 'false',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  const call = async (url, { method = 'GET', token, pid, body } = {}) => {
    const headers = {};
    if (token) headers['x-auth-token'] = token;
    if (pid) headers['x-profile-id'] = pid;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(`${base}${url}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const txt = await r.text();
    let json = null;
    try {
      json = txt ? JSON.parse(txt) : null;
    } catch {}
    return { status: r.status, json, headers: r.headers };
  };

  try {
    const health = await waitHealth(`${base}/api/health`);
    assert.equal(health.schemaVersion, 'guide_state_v2');

    // Register owner + create 3 extra profiles (A, B in rel1; C, D in rel2)
    const reg = await call('/api/auth/register', {
      method: 'POST',
      body: { username: 'owner_fin', password: 'StrongPassword#2026!', setupToken },
    });
    assert.equal(reg.status, 200);
    const token = reg.json.token;

    const mkProf = async (displayName) => {
      const r = await call('/api/profiles', { method: 'POST', token, body: { displayName, mode: 'personal' } });
      assert.ok(r.status === 200 || r.status === 201, `profile create failed: ${r.status}`);
      assert.equal(typeof r.json?.id, 'string');
      return r.json.id;
    };
    const pA = await mkProf('Alice');
    const pB = await mkProf('Bob');
    const pC = await mkProf('Carol');
    const pD = await mkProf('Dave');

    // 1. Cross-relationship IDOR overwrite on /api/relationships/:relId/items
    const rel1Create = await call('/api/relationships', {
      method: 'POST',
      token,
      pid: pA,
      body: { title: 'AB' },
    });
    assert.equal(rel1Create.status, 201);
    const rel1Id = rel1Create.json.id;
    const inv1 = rel1Create.json.inviteCode;
    assert.equal((await call('/api/relationships/join', { method: 'POST', token, pid: pB, body: { inviteCode: inv1, accepted: true } })).status, 200);

    const rel2Create = await call('/api/relationships', {
      method: 'POST',
      token,
      pid: pC,
      body: { title: 'CD' },
    });
    assert.equal(rel2Create.status, 201);
    const rel2Id = rel2Create.json.id;
    const inv2 = rel2Create.json.inviteCode;
    assert.equal((await call('/api/relationships/join', { method: 'POST', token, pid: pD, body: { inviteCode: inv2, accepted: true } })).status, 200);

    const fixedId = 'rsi_idor_collision_guard_1';
    const post1 = await call(`/api/relationships/${rel1Id}/items`, {
      method: 'POST',
      token,
      pid: pA,
      body: { itemType: 'shared_space', payload: { id: fixedId, title: 'Private AB Item' } },
    });
    assert.equal(post1.status, 200);

    const evilOverwrite = await call(`/api/relationships/${rel2Id}/items`, {
      method: 'POST',
      token,
      pid: pC,
      body: { itemType: 'shared_space', payload: { id: fixedId, title: 'EVIL OVERWRITE' } },
    });
    assert.equal(evilOverwrite.status, 409);
    assert.equal(evilOverwrite.json.code, 'ITEM_ID_CONFLICT');

    const rel1List = await call(`/api/relationships/${rel1Id}/items`, { token, pid: pA });
    const intact = (rel1List.json?.sharedSpace || []).find((x) => x.id === fixedId);
    assert.equal(intact?.title, 'Private AB Item', 'Victim relationship item must stay intact');

    // 2. /api/bootstrap + optional pagination
    for (let i = 0; i < 4; i++) {
      await call('/api/goals', { method: 'POST', token, pid: pA, body: { category: 'life', title: `Goal ${i}` } });
    }
    const boot = await call('/api/bootstrap', { token, pid: pA });
    assert.equal(boot.status, 200);
    for (const k of ['consent', 'answers', 'fears', 'habitAnswers', 'habitCravings', 'habitPlans', 'reports', 'conversations', 'goals', 'calendarEvents', 'checkins', 'reviews', 'reminders']) {
      assert.ok(k in boot.json, `bootstrap missing key ${k}`);
    }
    assert.equal(boot.json.goals.length, 4);

    const pageRes = await call('/api/goals?limit=2&offset=1', { token, pid: pA });
    assert.equal(pageRes.status, 200);
    assert.equal(pageRes.json.length, 2);
    assert.equal(pageRes.headers.get('x-total-count'), '4');
    assert.equal(pageRes.headers.get('x-has-more'), 'true');

    // 3. Atomic AI message failure: no orphaned duplicate userMsg (both consent error and unconfigured AI error)
    await call('/api/consent', { method: 'POST', token, pid: pA, body: { granted: true } });
    const conv = await call('/api/assistant/conversations', { method: 'POST', token, pid: pA, body: { topic: 'free_dialog' } });
    const convId = conv.json.id;
    const failAi1 = await call(`/api/assistant/conversations/${convId}/messages`, {
      method: 'POST',
      token,
      pid: pA,
      body: { text: 'Hello when AI is unconfigured' },
    });
    assert.equal(failAi1.status, 401);
    const msgsAfterFail = await call(`/api/assistant/conversations/${convId}/messages`, { token, pid: pA });
    assert.equal(msgsAfterFail.json.length, 0, 'Failed AI call must not leave orphaned user message');

    // 4. Universe >2,500-node encrypted search + archive/restore
    await call('/api/universe/bootstrap', { token, pid: pA });
    const encFn = (obj) => {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv);
      const ct = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      return `enc:v1:${iv.toString('base64')}:${tag.toString('base64')}:${ct.toString('base64')}`;
    };
    const rwDb = new DatabaseSync(dbPath);
    rwDb.exec('BEGIN IMMEDIATE');
    const insNode = rwDb.prepare(`
      INSERT INTO universe_nodes (
        id, profile_id, node_kind, star_type, domain_id, personality_layer, parent_id,
        pos_x, pos_y, pos_z, visual_size, visual_brightness, visual_color, visual_glow, orbit_speed,
        privacy_scope, source_kind, verification_status, archived, version, payload_enc, created_at, updated_at
      ) VALUES (?, ?, 'star', 'personal_note', 'deep_identity', 'core_identity', NULL, 0, 0, 0, 1, 0.9, '#fff', 0.5, 0.1, 'private', 'manual', 'user_confirmed', 0, 1, ?, ?, ?)
    `);
    for (let i = 0; i < 2700; i++) {
      const title = i === 2695 ? 'needle_beyond_2500_marker' : `Star #${i}`;
      const ts = new Date(Date.now() + i).toISOString();
      insNode.run(`un_scale_${i}`, pA, encFn({ title, description: '', notes: '', tags: [], evidenceBasis: '', confidence: 'user_confirmed', history: [] }), ts, ts);
    }
    rwDb.exec('COMMIT');
    rwDb.close();

    const searchRes = await call('/api/universe/graph?search=needle_beyond_2500_marker', { token, pid: pA });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.json.nodes.length, 1, 'Search must scan past the old 2,500-row cap');
    assert.equal(searchRes.json.nodes[0].id, 'un_scale_2695');

    // Archive hides node from default graph, includeArchived=true shows it, restore brings it back
    assert.equal((await call('/api/universe/nodes/un_scale_2695', { method: 'DELETE', token, pid: pA })).status, 200);
    assert.equal((await call('/api/universe/graph?search=needle_beyond_2500_marker', { token, pid: pA })).json.nodes.length, 0);
    assert.equal((await call('/api/universe/graph?search=needle_beyond_2500_marker&includeArchived=true', { token, pid: pA })).json.nodes.length, 1);
    assert.equal((await call('/api/universe/nodes/un_scale_2695/restore', { method: 'POST', token, pid: pA })).status, 200);
    assert.equal((await call('/api/universe/graph?search=needle_beyond_2500_marker', { token, pid: pA })).json.nodes.length, 1);

    // 5. Email OTP via real mock SMTP + revoke endpoint + anti-enumeration + concurrent double-verify
    const otpReq = await call('/v1/auth/otp/request', { method: 'POST', body: { email: 'alice@example.test' } });
    assert.equal(otpReq.status, 200);
    assert.equal(otpReq.json.smtp_configured, true);
    assert.equal(otpReq.json.delivery_status, 'sent');
    assert.equal(mockSmtp.captured.length, 1);
    const otpMatch = mockSmtp.captured[0].match(/\b(\d{6})\b/);
    assert.ok(otpMatch, 'Captured SMTP body must contain 6-digit OTP');
    const [v1, v2] = await Promise.all([
      call('/v1/auth/otp/verify', { method: 'POST', body: { email: 'alice@example.test', code: otpMatch[1] } }),
      call('/v1/auth/otp/verify', { method: 'POST', body: { email: 'alice@example.test', code: otpMatch[1] } }),
    ]);
    // Account doesn't exist for email hash -> winner gets 403 REGISTRATION_CLOSED (consumed once), loser gets 401 INVALID_CODE!
    const statuses = [v1.status, v2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [401, 403], 'Concurrent OTP verify must consume the code exactly once');

    const otpRev = await call('/v1/auth/otp/revoke', { method: 'POST', body: { email: 'alice@example.test' } });
    assert.equal(otpRev.status, 200);

    // 6. Backup/restore + integrity + wrong-key & corrupt-ciphertext fail-closed checks
    const roDb = new DatabaseSync(dbPath);
    roDb.exec(`VACUUM INTO '${backupPath.replace(/'/g, "''")}'`);
    const integrity = roDb.prepare('PRAGMA integrity_check').get();
    const fk = roDb.prepare('PRAGMA foreign_key_check').all();
    assert.equal(integrity.integrity_check, 'ok');
    assert.equal(fk.length, 0);
    const sampleRow = roDb.prepare("SELECT payload_enc FROM universe_nodes WHERE id = 'un_scale_2695'").get();
    roDb.close();

    const bakDb = new DatabaseSync(backupPath);
    assert.equal(bakDb.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.equal(bakDb.prepare('SELECT count(*) AS c FROM universe_nodes').get().c >= 2700, true);
    bakDb.close();

    // Wrong key & corrupt auth tag must fail closed
    const [, , ivB64, tagB64, ctB64] = sampleRow.payload_enc.split(':');
    const decWith = (kHex, tagBuf) => {
      try {
        const d = crypto.createDecipheriv('aes-256-gcm', Buffer.from(kHex, 'hex'), Buffer.from(ivB64, 'base64'));
        d.setAuthTag(tagBuf);
        return Buffer.concat([d.update(Buffer.from(ctB64, 'base64')), d.final()]).toString('utf8');
      } catch {
        return null;
      }
    };
    assert.equal(decWith(wrongKey, Buffer.from(tagB64, 'base64')), null, 'Wrong key must fail decryption');
    const corruptTag = Buffer.from(tagB64, 'base64');
    corruptTag[0] ^= 0xff;
    assert.equal(decWith(key, corruptTag), null, 'Corrupt GCM auth tag must fail decryption');
    assert.ok(decWith(key, Buffer.from(tagB64, 'base64')).includes('needle_beyond_2500_marker'));
  } finally {
    mockSmtp.server.close();
    await stopAndClean(srv, tmpDir);
  }
});

test('Final frontend invariants: Universe search/archive/undo, Header SOLO tabs, App bootstrap & 401 draft retention', () => {
  const universe = fs.readFileSync(path.join(ROOT, 'src/components/UniverseView.tsx'), 'utf8');
  assert.ok(universe.includes('setSearchQuery') && universe.includes('setIncludeArchived'));
  assert.ok(universe.includes('handleUndo') && universe.includes('handleRedo'));
  assert.ok(universe.includes('prompt: aiDraftPrompt.trim()'));
  assert.ok(universe.includes('respectSystemReduced'));

  const header = fs.readFileSync(path.join(ROOT, 'src/components/Header.tsx'), 'utf8');
  for (const tab of ['ecosystem', 'mind', 'life', 'skills', 'wear', 'voice', 'studio', 'reports']) {
    assert.ok(header.includes(`'${tab}'`), `Header missing tab ${tab}`);
  }
  assert.ok(header.includes('aria-modal="true"'));

  const app = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  assert.ok(app.includes("'/api/bootstrap'"));
  assert.ok(app.includes('clearPrivateReactState(Boolean(expired))'));
  assert.ok(app.includes('if (!preserveDrafts)'));
  assert.ok(app.includes('<AssessmentView\n              key={activeProfile.id}') || app.includes('key={activeProfile.id}'));

  const push = fs.readFileSync(path.join(ROOT, 'server/pushService.ts'), 'utf8');
  assert.ok(push.includes('schedulerTimer.unref?.()'));

  const tg = fs.readFileSync(path.join(ROOT, 'server/telegramBot.ts'), 'utf8');
  assert.ok(tg.includes('TG_UNLINKED_BLOCKED'));
  assert.ok(tg.includes('res.status === 401'));
  assert.ok(!tg.includes('DEEP PROFILE'));
});
