import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const ROOT = process.cwd();

function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => res(p));
    });
    s.on('error', rej);
  });
}

async function waitHealth(url) {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return r.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server health check timed out');
}

function startServer({ port, dbPath, key, setupToken, devMode = false, aiAllowed = '' }) {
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
        DEEP_PROFILE_PRODUCTION: devMode ? '0' : '1',
        DEEP_PROFILE_DEV_MODE: devMode ? '1' : '0',
        DEEP_PROFILE_SETUP_TOKEN: setupToken,
        DEEP_PROFILE_DISABLE_RATE_LIMIT: '1',
        CARE_MINORS_ENABLED: 'false',
        DISABLE_BG_WORKERS: '1',
        ...(aiAllowed ? { AI_ALLOWED_BASE_URLS: aiAllowed } : {}),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
}

function makeCall(base) {
  return async (url, { method = 'GET', token, pid, body } = {}) => {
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
    try { json = txt ? JSON.parse(txt) : null; } catch {}
    return { status: r.status, json, txt };
  };
}

test('Phase 4: static hardening invariants (offline client 401/409, push re-entrancy & branding, tx wrappers)', () => {
  const v2Api = fs.readFileSync(path.join(ROOT, 'src/utils/v2Api.ts'), 'utf8');
  assert.ok(v2Api.includes('ApiClientError'), 'v2Api must inspect typed ApiClientError');
  assert.ok(v2Api.includes('status === 409'), 'v2Api must check HTTP 409 directly');
  assert.ok(v2Api.includes('status === 401'), 'v2Api must stop offline flush on HTTP 401');
  assert.ok(!/\/409\|/.test(v2Api), 'v2Api must not rely on fragile regex over err.message');

  const pushSrc = fs.readFileSync(path.join(ROOT, 'server/pushService.ts'), 'utf8');
  assert.ok(pushSrc.includes('tickInFlight'), 'scheduler must prevent overlapping reminder ticks');
  assert.ok(pushSrc.includes('ANDROMEDA · Напоминание'));
  assert.ok(!pushSrc.includes('DEEP PROFILE · Напоминание'));

  const agentSrc = fs.readFileSync(path.join(ROOT, 'server/modules/agentAndPlatform.ts'), 'utf8');
  assert.ok(agentSrc.includes('missingTargetConflict'), 'offline enqueue must reject deleted/missing targets');

  const tgSrc = fs.readFileSync(path.join(ROOT, 'server/telegramBot.ts'), 'utf8');
  assert.ok(tgSrc.includes('runInSqliteTx'), 'telegram link code rotation must be transactional');

  const apiV1Src = fs.readFileSync(path.join(ROOT, 'server/modules/apiV1.ts'), 'utf8');
  assert.ok(apiV1Src.includes('UPDATE v2_duo_initiatives'), 'terminatePairTx must terminate v2 duo initiatives');
  assert.ok(apiV1Src.includes('UPDATE v2_bridge_transfers'), 'terminatePairTx must revoke v2 bridge transfers');
});

test('Phase 4: 3-user IDOR matrix, SOLO->DUO->SOLO lifecycle, pair-close cascade, offline sync & DB plans', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'andromeda-p4-test-'));
  const dbPath = path.join(tmpDir, 'p4.sqlite');
  const key = crypto.randomBytes(32).toString('hex');
  const setupToken = 'st_' + crypto.randomBytes(12).toString('hex');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const srv = startServer({ port, dbPath, key, setupToken, devMode: false });
  const call = makeCall(base);

  try {
    await waitHealth(`${base}/api/health`);

    const aReg = await call('/api/auth/register', { method: 'POST', body: { username: 'p4_alice', password: 'StrongPasswordA1!', setupToken } });
    assert.equal(aReg.status, 200);
    const aTok = aReg.json.token;
    const aPid = aReg.json.status.allowedProfileIds[0];

    const invB = await call('/api/auth/invites', { method: 'POST', token: aTok, body: { label: 'B', ttlHours: 24 } });
    const invC = await call('/api/auth/invites', { method: 'POST', token: aTok, body: { label: 'C', ttlHours: 24 } });
    const bReg = await call('/api/auth/register', { method: 'POST', body: { username: 'p4_bob', password: 'StrongPasswordB2!', inviteCode: invB.json.inviteCode } });
    const cReg = await call('/api/auth/register', { method: 'POST', body: { username: 'p4_charlie', password: 'StrongPasswordC3!', inviteCode: invC.json.inviteCode } });
    assert.equal(bReg.status, 200);
    assert.equal(cReg.status, 200);
    const bTok = bReg.json.token;
    const bPid = bReg.json.status.allowedProfileIds[0];
    const cTok = cReg.json.token;
    const cPid = cReg.json.status.allowedProfileIds[0];

    // Single-use invite replay blocked
    const replay = await call('/api/auth/register', { method: 'POST', body: { username: 'p4_evil', password: 'StrongPasswordE4!', inviteCode: invB.json.inviteCode } });
    assert.ok(replay.status >= 400);

    // Seed private Alice records
    const aGoal = (await call('/api/goals', { method: 'POST', token: aTok, pid: aPid, body: { title: 'ALICE_SECRET_GOAL', category: 'Сон' } })).json;
    const aCal = (await call('/api/calendar', { method: 'POST', token: aTok, pid: aPid, body: { title: 'ALICE_SECRET_EVENT', date: '2027-01-12', time: '10:00' } })).json;
    const aNode = (await call('/api/universe/nodes', { method: 'POST', token: aTok, pid: aPid, body: { title: 'ALICE_SECRET_STAR', nodeKind: 'star', domainId: 'deep_mind' } })).json;
    const aConv = (await call('/api/assistant/conversations', { method: 'POST', token: aTok, pid: aPid, body: { topic: 'free_dialog', title: 'ALICE_CHAT' } })).json;

    // Cross-user attacks must never leak or mutate Alice's data
    const attacks = [
      ['/api/goals', { token: bTok, pid: aPid }],
      ['/api/calendar', { token: cTok, pid: aPid }],
      ['/api/universe/graph', { token: bTok, pid: aPid }],
      [`/api/universe/nodes/${aNode.id}`, { token: bTok, pid: bPid }],
      [`/api/goals/${aGoal.id}`, { method: 'DELETE', token: bTok, pid: bPid }],
      [`/api/calendar/${aCal.id}`, { method: 'DELETE', token: bTok, pid: bPid }],
      [`/api/universe/nodes/${aNode.id}?hard=true`, { method: 'DELETE', token: bTok, pid: bPid }],
      [`/api/assistant/conversations/${aConv.id}/messages`, { token: bTok, pid: bPid }],
      ['/api/export', { token: bTok, pid: aPid }],
      [`/api/goals?authToken=${aTok}`, {}],
      ['/v1/ops/backup', { method: 'POST', token: bTok, pid: bPid }],
    ];
    for (const [url, opts] of attacks) {
      const r = await call(url, opts);
      assert.ok(!/ALICE_SECRET_|ALICE_CHAT/.test(r.txt || ''), `Data leak on ${url}`);
    }
    assert.ok((await call('/api/goals', { token: aTok, pid: aPid })).txt.includes(aGoal.id));
    assert.ok((await call('/api/universe/graph', { token: aTok, pid: aPid })).txt.includes(aNode.id));

    // Prod mode SSRF protection rejects http://127.0.0.1 for server-ai
    const ssrfRes = await call('/api/settings/server-ai', {
      method: 'POST',
      token: aTok,
      pid: aPid,
      body: { provider: 'openai_compatible', apiKey: 'sk-test', baseUrl: 'http://127.0.0.1:9', model: 'm', currentPassword: 'StrongPasswordA1!' },
    });
    assert.equal(ssrfRes.status, 400);

    // DUO invite race (B vs C), self-accept block, double-confirm race
    const inv = await call('/v1/pair-invites', { method: 'POST', token: aTok, pid: aPid, body: { relationship_type: 'romance' } });
    assert.equal(inv.status, 201);
    const selfAcc = await call('/v1/pair-invites/accept', { method: 'POST', token: aTok, pid: aPid, body: { token: inv.json.token } });
    assert.equal(selfAcc.status, 422);

    const [accB, accC] = await Promise.all([
      call('/v1/pair-invites/accept', { method: 'POST', token: bTok, pid: bPid, body: { token: inv.json.token } }),
      call('/v1/pair-invites/accept', { method: 'POST', token: cTok, pid: cPid, body: { token: inv.json.token } }),
    ]);
    assert.equal([accB, accC].filter((r) => r.status === 200).length, 1);
    const pTok = accB.status === 200 ? bTok : cTok;
    const pPid = accB.status === 200 ? bPid : cPid;
    const outTok = accB.status === 200 ? cTok : bTok;
    const outPid = accB.status === 200 ? cPid : bPid;

    const nonCreator = await call(`/v1/pair-invites/${inv.json.id}/confirm`, { method: 'POST', token: pTok, pid: pPid });
    assert.ok(nonCreator.status >= 400);

    const [conf1, conf2] = await Promise.all([
      call(`/v1/pair-invites/${inv.json.id}/confirm`, { method: 'POST', token: aTok, pid: aPid }),
      call(`/v1/pair-invites/${inv.json.id}/confirm`, { method: 'POST', token: aTok, pid: aPid }),
    ]);
    assert.equal([conf1, conf2].filter((r) => r.status === 201).length, 1);
    const pairId = (conf1.status === 201 ? conf1 : conf2).json.id;

    // Outsider blocked from pair thread
    assert.ok((await call(`/v1/pairs/${pairId}/threads`, { method: 'POST', token: outTok, pid: outPid, body: { title: 'Intrude' } })).status >= 400);

    // Seed a v2_duo_initiative and v2_bridge_transfer targeted at pairId, then terminate pair
    const duoInit = await call(`/v2/duo/${pairId}/initiatives`, {
      method: 'POST',
      token: aTok,
      pid: aPid,
      body: { kind: 'shared_ritual', title: 'Morning walk' },
    });
    const bridge = await call('/v2/bridge/transfers', {
      method: 'POST',
      token: aTok,
      pid: aPid,
      body: {
        recipientScope: `pair:${pairId}`,
        sourceSpace: 'SOLO',
        destinationSpace: 'DUO',
        purpose: 'Share one reflection',
        dataCategories: ['manual_note'],
        exactContentIds: ['ref_1'],
        operation: 'copy',
      },
    });
    assert.equal(duoInit.status, 201);
    assert.equal(bridge.status, 201);

    // Concurrent terminate + partner write
    const [termRes] = await Promise.all([
      call(`/v1/pairs/${pairId}`, { method: 'DELETE', token: aTok, pid: aPid }),
      call(`/v1/pairs/${pairId}/threads`, { method: 'POST', token: pTok, pid: pPid, body: { title: 'Race' } }),
    ]);
    assert.equal(termRes.status, 200);
    assert.equal((await call(`/v1/pairs/${pairId}/threads`, { method: 'POST', token: pTok, pid: pPid, body: { title: 'After' } })).status, 404);

    // Confirm v2_duo_initiatives and v2_bridge_transfers were revoked by terminatePairTx
    const roDb = new DatabaseSync(dbPath, { readOnly: true });
    const initRow = roDb.prepare('SELECT status, partner_consented FROM v2_duo_initiatives WHERE id = ?').get(duoInit.json.id);
    const brRow = roDb.prepare('SELECT status, revoked_at FROM v2_bridge_transfers WHERE id = ?').get(bridge.json.id);
    assert.equal(initRow.status, 'terminated');
    assert.equal(initRow.partner_consented, 0);
    assert.equal(brRow.status, 'revoked');
    assert.ok(brRow.revoked_at);

    // DB integrity & index usage
    assert.equal(roDb.prepare('PRAGMA integrity_check;').get().integrity_check, 'ok');
    assert.equal(roDb.prepare('PRAGMA foreign_key_check;').all().length, 0);
    const planDetails = roDb
      .prepare('EXPLAIN QUERY PLAN SELECT * FROM calendar_events WHERE profile_id = ? ORDER BY date ASC')
      .all(aPid)
      .map((r) => r.detail)
      .join(' | ');
    assert.ok(planDetails.includes('idx_calendar_events_profile_date'), `Expected index in plan: ${planDetails}`);
    roDb.close();

    // Alice SOLO survived termination
    assert.ok((await call('/api/goals', { token: aTok, pid: aPid })).txt.includes('ALICE_SECRET_GOAL'));

    // Offline sync: idempotent replay, stale version 409, deleted target 409, cross-user entityId 409
    const opId = `p4op_${crypto.randomBytes(5).toString('hex')}`;
    const s1 = await call('/v2/offline/enqueue', {
      method: 'POST', token: aTok, pid: aPid,
      body: { clientOpId: opId, entityType: 'universe_node', entityId: aNode.id, operation: 'upsert', baseVersion: 1, payload: { title: 'Sync' } },
    });
    assert.equal(s1.status, 201);
    const sDup = await call('/v2/offline/enqueue', {
      method: 'POST', token: aTok, pid: aPid,
      body: { clientOpId: opId, entityType: 'universe_node', entityId: aNode.id, operation: 'upsert', baseVersion: 1, payload: { title: 'Sync' } },
    });
    assert.equal(sDup.status, 200);
    assert.equal(sDup.json.idempotentReplay, true);

    const sConflict = await call('/v2/offline/enqueue', {
      method: 'POST', token: aTok, pid: aPid,
      body: { clientOpId: `${opId}_stale`, entityType: 'universe_node', entityId: aNode.id, operation: 'update', baseVersion: 0, payload: { title: 'Old' } },
    });
    assert.equal(sConflict.status, 409);

    const tmpNode = (await call('/api/universe/nodes', { method: 'POST', token: aTok, pid: aPid, body: { title: 'DelMe', nodeKind: 'star', domainId: 'deep_mind' } })).json;
    await call(`/api/universe/nodes/${tmpNode.id}?hard=true`, { method: 'DELETE', token: aTok, pid: aPid });
    const sDeleted = await call('/v2/offline/enqueue', {
      method: 'POST', token: aTok, pid: aPid,
      body: { clientOpId: `${opId}_del`, entityType: 'universe_node', entityId: tmpNode.id, operation: 'upsert', baseVersion: 1, payload: { title: 'Ghost' } },
    });
    assert.equal(sDeleted.status, 409);
    assert.equal(sDeleted.json.status, 'conflict');

    const bSync = await call('/v2/offline/enqueue', {
      method: 'POST', token: bTok, pid: bPid,
      body: { clientOpId: `${opId}_atk`, entityType: 'universe_node', entityId: aNode.id, operation: 'update', baseVersion: 1, payload: { title: 'HACK' } },
    });
    assert.equal(bSync.status, 409);
    assert.ok(!(await call(`/api/universe/nodes/${aNode.id}`, { token: aTok, pid: aPid })).txt.includes('HACK'));
  } finally {
    try { srv.kill(); } catch {}
    await new Promise((r) => setTimeout(r, 300));
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
});

test('Phase 4: simulated AI stub failure modes (dev mode HTTP stub, NOT live LLM)', async () => {
  let mode = 'ok';
  let onHit = null;
  const stub = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      if (onHit) onHit();
      if (mode === '401') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'sk-secret-leak-test' } }));
        return;
      }
      if (mode === '429') {
        res.writeHead(429, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'rate limit' } }));
        return;
      }
      if (mode === '500') {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'UPSTREAM_INTERNAL_SECRET_DETAIL' } }));
        return;
      }
      if (mode === 'bad_json') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{broken-json');
        return;
      }
      if (mode === 'missing_field') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ wrong: 'shape' }) } }] }));
        return;
      }
      if (mode === 'empty') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: '' } }] }));
        return;
      }
      if (mode === 'drop') {
        req.socket.destroy();
        return;
      }
      if (mode === 'slow_ok') {
        setTimeout(() => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ replyText: 'Late', evidenceBasis: 'x', crisisDetected: false }) } }] }));
        }, 300);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ replyText: 'Гипотеза: возможно, стоит проверить уровень усталости.', evidenceBasis: 'Переданный фрагмент', crisisDetected: false }) } }] }));
    });
  });
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  const stubPort = stub.address().port;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'andromeda-p4-aistub-'));
  const dbPath = path.join(tmpDir, 'aistub.sqlite');
  const key = crypto.randomBytes(32).toString('hex');
  const setupToken = 'st_' + crypto.randomBytes(10).toString('hex');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const srv = startServer({ port, dbPath, key, setupToken, devMode: true, aiAllowed: `http://127.0.0.1:${stubPort}` });
  const call = makeCall(base);

  try {
    await waitHealth(`${base}/api/health`);
    const reg = await call('/api/auth/register', { method: 'POST', body: { username: 'ai_owner', password: 'StrongPasswordA1!', setupToken } });
    const tok = reg.json.token;
    const pid = reg.json.status.allowedProfileIds[0];
    const conv = (await call('/api/assistant/conversations', { method: 'POST', token: tok, pid, body: { topic: 'free_dialog', title: 'Stub' } })).json;

    assert.equal((await call('/api/settings/server-ai', {
      method: 'POST', token: tok, pid,
      body: { provider: 'openai_compatible', apiKey: 'sk-stub-local-only', baseUrl: `http://127.0.0.1:${stubPort}`, model: 'stub', currentPassword: 'StrongPasswordA1!' },
    })).status, 200);
    assert.equal((await call('/api/consent', { method: 'POST', token: tok, pid, body: { granted: true, scopes: ['ai_dialogue'] } })).status, 200);

    const expectMap = [
      ['401', 401, 'AI_AUTH_ERROR'],
      ['429', 429, 'AI_RATE_LIMIT'],
      ['500', 502, 'AI_PROVIDER_ERROR'],
      ['bad_json', 502, 'AI_INVALID_JSON'],
      ['missing_field', 502, 'AI_INVALID_JSON'],
      ['empty', 502, 'AI_EMPTY_RESPONSE'],
      ['drop', 504, 'AI_UNREACHABLE'],
    ];
    for (const [m, st, code] of expectMap) {
      mode = m;
      const r = await call(`/api/assistant/conversations/${conv.id}/messages`, { method: 'POST', token: tok, pid, body: { text: `m=${m}`, topic: 'free_dialog' } });
      assert.equal(r.status, st, `mode ${m} status`);
      assert.equal(r.json?.code, code, `mode ${m} code`);
      assert.ok(!r.txt.includes('sk-secret-leak-test'));
      assert.ok(!r.txt.includes('sk-stub-local-only'));
      assert.ok(!r.txt.includes('UPSTREAM_INTERNAL_SECRET_DETAIL'), '5xx upstream body must not leak');
    }

    mode = 'ok';
    const ok = await call(`/api/assistant/conversations/${conv.id}/messages`, { method: 'POST', token: tok, pid, body: { text: 'hello', topic: 'free_dialog' } });
    assert.equal(ok.status, 200);
    assert.ok(ok.json?.assistantMsg?.content);

    // Mid-flight consent revoke
    mode = 'slow_ok';
    let revP = null;
    onHit = () => {
      onHit = null;
      revP = call('/api/consent', { method: 'POST', token: tok, pid, body: { granted: false, scopes: [] } });
    };
    const mid = await call(`/api/assistant/conversations/${conv.id}/messages`, { method: 'POST', token: tok, pid, body: { text: 'mid', topic: 'free_dialog' } });
    if (revP) await revP;
    assert.equal(mid.status, 403);
    assert.equal(mid.json?.code, 'CONSENT_EPOCH_STALE');

    // Post-revoke blocked
    mode = 'ok';
    const post = await call(`/api/assistant/conversations/${conv.id}/messages`, { method: 'POST', token: tok, pid, body: { text: 'post', topic: 'free_dialog' } });
    assert.equal(post.status, 403);
    assert.equal(post.json?.code, 'CONSENT_REQUIRED');
  } finally {
    try { srv.kill(); } catch {}
    try { stub.close(); } catch {}
    await new Promise((r) => setTimeout(r, 300));
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
});
