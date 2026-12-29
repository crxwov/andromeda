import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, test } from 'node:test';

const V45_PORT = 3088;
const V45_BASE = `http://127.0.0.1:${V45_PORT}`;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-v45-'));
const dbPath = path.join(tmpDir, 'v45.sqlite');
const rollbackDbPath = path.join(tmpDir, 'v45-rollback.sqlite');
const backupTestDir = path.join(tmpDir, 'backups');
const voiceDir = path.join(tmpDir, 'voice');
process.env.DEEP_PROFILE_DB_PATH = dbPath;
process.env.DISABLE_BG_WORKERS = '1';

let serverProc;

async function api(urlPath, opts = {}) {
  const res = await fetch(`${V45_BASE}${urlPath}`, {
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
  serverProc = spawn(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), 'server/index.ts'], {
    env: {
      ...process.env,
      PORT: String(V45_PORT),
      HOST: '127.0.0.1',
      DEEP_PROFILE_DB_PATH: dbPath,
      DEEP_PROFILE_DEV_MODE: '1',
      DEEP_PROFILE_VOICE_DIR: voiceDir,
      DEEP_PROFILE_DISABLE_RATE_LIMIT: '1',
      DISABLE_BG_WORKERS: '1',
    },
    stdio: 'pipe',
  });
  await waitForServer(V45_BASE);
});

after(() => {
  if (serverProc && !serverProc.killed) serverProc.kill('SIGTERM');
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
  } catch {
    // Windows cleanup best effort
  }
});

test('Migration core_v2: additive apply, idempotency & lossless rollback', async () => {
  const { migrateCoreV2, rollbackCoreV2 } = await import('../server/migrations/coreV2.ts');
  const d = new DatabaseSync(rollbackDbPath);
  d.exec('CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY);');
  d.exec('CREATE TABLE IF NOT EXISTS migration_history (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL, notes TEXT);');
  d.prepare("INSERT INTO profiles (id) VALUES ('keep-v45')").run();

  migrateCoreV2(d);
  migrateCoreV2(d);
  const cnt = () =>
    d
      .prepare(
        "SELECT count(*) AS c FROM sqlite_master WHERE type='table' AND name IN ('outbox_delivery_state','email_otp_challenges','astrocortex_node_meta','astrocortex_edge_meta','backup_audit_log')"
      )
      .get().c;
  assert.equal(cnt(), 5);

  rollbackCoreV2(d);
  assert.equal(cnt(), 0);
  assert.equal(d.prepare("SELECT id FROM profiles WHERE id='keep-v45'").get().id, 'keep-v45');
  assert.equal(d.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  d.close();
});

let sharedOwnerToken = '';

test('Background Workers (NotificationOutboxWorker, PairDeletionWorker, BackupRotation) & Email OTP', async () => {
  const {
    createVerifiedRotatedBackup,
    runNotificationOutboxTick,
    runPairDeletionTick,
  } = await import('../server/workers/backgroundWorkers.ts');
  const { issueEmailOtpChallenge } = await import('../server/modules/emailOtp.ts');

  // 1. Register Owner + Alice + Bob + Charlie via HTTP
  const regA = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: 'w_alice', password: 'Password_Alice_123', displayName: 'Алиса' }) });
  assert.equal(regA.status, 200);
  sharedOwnerToken = regA.json.token;
  const aProf = (await api('/api/profiles', { headers: { 'x-auth-token': regA.json.token } })).json.find((p) => p.mode === 'personal');
  const aH = { 'x-auth-token': regA.json.token, 'x-profile-id': aProf.id };

  const regB = await api('/api/auth/register', { method: 'POST', headers: { 'x-auth-token': regA.json.token }, body: JSON.stringify({ username: 'w_bob', password: 'Password_Bob_1234', displayName: 'Боб' }) });
  const bPid = regB.json.status.allowedProfileIds[0];
  const bH = { 'x-auth-token': regB.json.token, 'x-profile-id': bPid };

  const regC = await api('/api/auth/register', { method: 'POST', headers: { 'x-auth-token': regA.json.token }, body: JSON.stringify({ username: 'w_charlie', password: 'Password_Char_123', displayName: 'Чарли' }) });
  const cPid = regC.json.status.allowedProfileIds[0];
  const cH = { 'x-auth-token': regC.json.token, 'x-profile-id': cPid };

  // 2. Concurrent invite accept race: Bob and Charlie race on the exact same 128-bit invite!
  const raceInv = await api('/v1/pair-invites', { method: 'POST', headers: aH, body: JSON.stringify({ relationship_type: 'romance' }) });
  assert.equal(raceInv.status, 201);
  const [raceB, raceC] = await Promise.all([
    api('/v1/pair-invites/accept', { method: 'POST', headers: bH, body: JSON.stringify({ token: raceInv.json.token }) }),
    api('/v1/pair-invites/accept', { method: 'POST', headers: cH, body: JSON.stringify({ token: raceInv.json.token }) }),
  ]);
  const statuses = [raceB.status, raceC.status].sort();
  assert.equal(statuses[0], 200);
  assert.ok([404, 409].includes(statuses[1]), `Expected loser to get 404 or 409, got ${statuses[1]}`);

  const conf = await api(`/v1/pair-invites/${raceInv.json.id}/confirm`, { method: 'POST', headers: aH });
  assert.equal(conf.status, 201);
  const pairId = conf.json.id;
  const thr = await api(`/v1/pairs/${pairId}/threads`, { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Тест воркера', text: 'Сообщение пары' }) });
  assert.equal(thr.status, 201);

  // Create a SOLO node for Alice that MUST survive pair deletion!
  const soloNode = await api('/api/universe/nodes', {
    method: 'POST',
    headers: aH,
    body: JSON.stringify({ nodeKind: 'star', starType: 'value', title: 'SOLO ценность выживает', domainId: 'deep_values' }),
  });
  assert.equal(soloNode.status, 201);

  // 3. Test NotificationOutboxWorker retry backoff & neutral payload delivery
  const deliveredPayloads = [];
  const tickFail = await runNotificationOutboxTick(new Date(), async () => ({ sent: 0, failed: 1 }));
  assert.ok(tickFail.retried >= 1);

  const futureNow = new Date(Date.now() + 120_000);
  const tickOk = await runNotificationOutboxTick(futureNow, async (_pid, payload) => {
    deliveredPayloads.push(payload);
    return { sent: 1, failed: 0 };
  });
  assert.ok(tickOk.processed >= 1);
  assert.equal(deliveredPayloads[0].title, 'Андромеда');
  assert.equal(deliveredPayloads[0].body, 'В Андромеде новое событие');

  // 4. Test PairDeletionWorker physically deletes terminated pair data while keeping SOLO intact
  await api(`/v1/pairs/${pairId}`, { method: 'DELETE', headers: aH });
  // Fast-forward job schedule to past
  const wDb = new DatabaseSync(dbPath);
  wDb.prepare('UPDATE pair_deletion_jobs SET scheduled_delete_at = ? WHERE pair_id = ?').run('2020-01-01T00:00:00.000Z', pairId);
  wDb.close();
  const delRes = runPairDeletionTick(new Date());
  assert.equal(delRes.completed, 1);

  const chkDb = new DatabaseSync(dbPath, { readOnly: true });
  assert.equal(chkDb.prepare('SELECT count(*) AS c FROM v1_threads WHERE pair_id = ?').get(pairId).c, 0);
  assert.equal(chkDb.prepare('SELECT count(*) AS c FROM v1_thread_messages WHERE pair_id = ?').get(pairId).c, 0);
  assert.equal(chkDb.prepare('SELECT count(*) AS c FROM notification_outbox WHERE pair_id = ?').get(pairId).c, 0);
  assert.equal(chkDb.prepare('SELECT count(*) AS c FROM universe_nodes WHERE id = ?').get(soloNode.json.id).c, 1);
  chkDb.close();

  // 5. Workers status endpoint (owner only)
  assert.equal((await api('/v1/ops/workers-status', { headers: bH })).status, 403);
  const ws = await api('/v1/ops/workers-status', { headers: aH });
  assert.equal(ws.status, 200);
  assert.ok(ws.json.completedDeletions >= 1);
  assert.equal(ws.json.pendingOutbox, 0);

  // 6. Backup Rotation & Isolated Restore Check
  const b1 = createVerifiedRotatedBackup({ backupDir: backupTestDir, maxCount: 2, retentionDays: 30 });
  assert.equal(b1.integrityOk, true);
  await new Promise((r) => setTimeout(r, 20));
  const b2 = createVerifiedRotatedBackup({ backupDir: backupTestDir, maxCount: 2, retentionDays: 30 });
  assert.equal(b2.integrityOk, true);
  await new Promise((r) => setTimeout(r, 20));
  const b3 = createVerifiedRotatedBackup({ backupDir: backupTestDir, maxCount: 2, retentionDays: 30 });
  assert.equal(b3.rotatedDeleted, 1);
  const remaining = fs.readdirSync(backupTestDir).filter((f) => f.endsWith('.sqlite'));
  assert.equal(remaining.length, 2);

  // 7. Email OTP anti-enumeration, cooldown, lockout, hash storage & session issue
  const otpReq = await api('/v1/auth/otp/request', { method: 'POST', body: JSON.stringify({ email: 'user@example.org' }) });
  assert.equal(otpReq.status, 200);
  assert.equal(otpReq.json.delivery_status, 'adapter_unconfigured');
  // Cooldown active on immediate retry
  const otpRetry = await api('/v1/auth/otp/request', { method: 'POST', body: JSON.stringify({ email: 'user@example.org' }) });
  assert.equal(otpRetry.json.delivery_status, 'cooldown');

  // Issue test challenge for verification & brute-force lockout test
  const lockCh = issueEmailOtpChallenge('locktest@example.org');
  const otpDb = new DatabaseSync(dbPath, { readOnly: true });
  const storedHash = otpDb.prepare('SELECT code_hash FROM email_otp_challenges WHERE id = ?').get(lockCh.challengeId).code_hash;
  otpDb.close();
  assert.notEqual(storedHash, lockCh.code); // Never stored in plaintext!
  for (let i = 0; i < 4; i++) {
    assert.equal((await api('/v1/auth/otp/verify', { method: 'POST', body: JSON.stringify({ email: 'locktest@example.org', code: '000000' }) })).status, 401);
  }
  // 5th wrong attempt locks challenge (429)
  assert.equal((await api('/v1/auth/otp/verify', { method: 'POST', body: JSON.stringify({ email: 'locktest@example.org', code: '000000' }) })).status, 429);

  // Valid OTP for an UNKNOWN email MUST be blocked when registration is closed (no auto-provisioning!)
  const beforeAccounts = new DatabaseSync(dbPath, { readOnly: true });
  const countBeforeOtp = beforeAccounts.prepare('SELECT COUNT(*) AS c FROM auth_accounts').get().c;
  beforeAccounts.close();

  const unknownCh = issueEmailOtpChallenge('newcomer@example.org');
  const blockedOtp = await api('/v1/auth/otp/verify', { method: 'POST', body: JSON.stringify({ email: 'newcomer@example.org', code: unknownCh.code }) });
  assert.equal(blockedOtp.status, 403);
  assert.equal(blockedOtp.json.code, 'REGISTRATION_CLOSED');

  const afterAccounts = new DatabaseSync(dbPath, { readOnly: true });
  const countAfterOtp = afterAccounts.prepare('SELECT COUNT(*) AS c FROM auth_accounts').get().c;
  afterAccounts.close();
  assert.equal(countAfterOtp, countBeforeOtp, 'Email OTP must not create a new account when registration is closed');

  // Valid OTP for an EXISTING email-linked account issues a real authenticated session
  const { blindIndex } = await import('../server/crypto.ts');
  const { hashPassword } = await import('../server/auth.ts');
  const existingEmail = 'valid@example.org';
  const acctKey = `email_${blindIndex(existingEmail).slice(0, 16)}`;
  const seedDb = new DatabaseSync(dbPath);
  seedDb.prepare(`
    INSERT INTO auth_accounts (id, username, password_hash, account_role, allowed_profile_ids_json, auto_lock_minutes, created_at)
    VALUES (?, ?, ?, 'member', '["personal-default"]', 30, ?)
  `).run('acct_otp_existing_test', acctKey, hashPassword('UnusedRandomPass123!'), new Date().toISOString());
  seedDb.close();

  const validCh = issueEmailOtpChallenge(existingEmail);
  const okOtp = await api('/v1/auth/otp/verify', { method: 'POST', body: JSON.stringify({ email: existingEmail, code: validCh.code }) });
  assert.equal(okOtp.status, 200);
  assert.ok(okOtp.json.token);
  assert.equal(okOtp.json.status.authenticated, true);
});

test('Astrocortex Graph Engine (Server + Client) & Scale Performance Benchmarks (1k / 5k / 10k nodes)', async () => {
  const { buildAstrocortexIndex, extractLocalNeighborhood, querySpatialViewport } = await import('../src/utils/astrocortexEngine.ts');

  const regA = await api('/api/auth/register', { method: 'POST', headers: { 'x-auth-token': sharedOwnerToken }, body: JSON.stringify({ username: 'ac_alice', password: 'Password_Alice_123', displayName: 'Алиса AC' }) });
  const aProf = (await api('/api/profiles', { headers: { 'x-auth-token': regA.json.token } })).json.find((p) => p.mode === 'personal');
  const aH = { 'x-auth-token': regA.json.token, 'x-profile-id': aProf.id };

  await api('/api/universe/bootstrap', { headers: aH });
  const n1 = (await api('/api/universe/nodes', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Страх неудачи', nodeKind: 'star', starType: 'emotion', domainId: 'deep_emotions', posX: 100, posY: 100 }) })).json;
  const n2 = (await api('/api/universe/nodes', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Откладывание задачи', nodeKind: 'star', starType: 'behavior', domainId: 'deep_behavior', posX: 180, posY: 120 }) })).json;
  const edge = (await api('/api/universe/edges', { method: 'POST', headers: aH, body: JSON.stringify({ sourceId: n1.id, targetId: n2.id, relationKind: 'co_occurs' }) })).json;

  // Favorite, Visit, Semantic Metadata
  assert.equal((await api(`/v1/graph/nodes/${n1.id}/favorite`, { method: 'POST', headers: aH, body: JSON.stringify({ favorite: true }) })).json.favorite, true);
  assert.equal((await api(`/v1/graph/nodes/${n1.id}/visit`, { method: 'POST', headers: aH })).status, 200);
  const sem = await api(`/v1/graph/edges/${edge.id}/semantic`, { method: 'PUT', headers: aH, body: JSON.stringify({ semanticKind: 'co_occurs_with', semanticStatus: 'HYPOTHETICAL', evidenceNote: 'Наблюдение из 2 записей' }) });
  assert.equal(sem.json.causalClaimAutoApproved, false);

  const meta = await api('/v1/graph/meta', { headers: aH });
  assert.ok(meta.json.favorites.includes(n1.id));
  assert.ok(meta.json.recentVisits.some((v) => v.nodeId === n1.id));

  const hood = await api(`/v1/graph/neighborhood/${n1.id}?depth=2`, { headers: aH });
  assert.equal(hood.status, 200);
  assert.ok(hood.json.nodes.some((n) => n.id === n2.id));

  // Client-side pure TS Astrocortex benchmark across 1k, 5k, and 10k nodes
  for (const scale of [1000, 5000, 10000]) {
    const fakeNodes = Array.from({ length: scale }, (_, i) => ({
      id: `n_${i}`,
      profileId: 'bench',
      nodeKind: 'star',
      domainId: 'deep_mind',
      posX: (i % 100) * 50,
      posY: Math.floor(i / 100) * 50,
      posZ: 0,
      visualSize: 1,
      visualBrightness: 0.8,
      visualColor: '#7db1ff',
      visualGlow: 0.6,
      orbitSpeed: 0.1,
      privacyScope: 'private',
      sourceKind: 'manual',
      verificationStatus: 'reported',
      archived: false,
      version: 1,
      title: `Узел ${i}`,
      description: '',
      notes: '',
      tags: [],
      evidenceBasis: '',
      confidence: 'unspecified',
      validUntil: null,
      isPrivateFolder: false,
      history: [],
      createdAt: '',
      updatedAt: '',
    }));
    const fakeEdges = Array.from({ length: Math.floor(scale * 1.5) }, (_, i) => ({
      id: `e_${i}`,
      profileId: 'bench',
      sourceId: `n_${i % scale}`,
      targetId: `n_${(i * 7 + 3) % scale}`,
      relationKind: 'resonates',
      weight: 1,
      label: '',
      verificationStatus: 'observed',
      sourceKind: 'manual',
      archived: false,
      createdAt: '',
      updatedAt: '',
    }));
    const t0 = performance.now();
    const idx = buildAstrocortexIndex(fakeNodes, fakeEdges);
    const indexMs = Math.round((performance.now() - t0) * 10) / 10;
    const t1 = performance.now();
    const culled = querySpatialViewport(idx, 0, 600, 0, 600);
    const cullMs = Math.round((performance.now() - t1) * 10) / 10;
    const t2 = performance.now();
    const local = extractLocalNeighborhood(idx, 'n_0', 2);
    const bfsMs = Math.round((performance.now() - t2) * 10) / 10;
    console.log(`ASTROCORTEX_BENCH_${scale}: index_ms=${indexMs} cull_ms=${cullMs} culled=${culled.length} bfs2_ms=${bfsMs} bfs2_nodes=${local.nodeIds.size}`);
    assert.ok(culled.length > 0 && local.nodeIds.size > 0);
    assert.ok(indexMs < 2000);
    assert.ok(cullMs < 300);
  }
});
