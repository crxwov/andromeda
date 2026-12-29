import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const syncUrl = `file://${path.join(ROOT, 'src', 'utils', 'lifeRingsSync.ts').replace(/\\/g, '/')}`;
const guideUrl = `file://${path.join(ROOT, 'src', 'utils', 'andromedaGuide.ts').replace(/\\/g, '/')}`;
const migUrl = `file://${path.join(ROOT, 'server', 'migrations', 'guideState.ts').replace(/\\/g, '/')}`;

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
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server did not start in time: ' + url);
}

test('Stage 2 Data Integrity: concurrent 1-vs-1 Life Rings note edits merge as lossless union (zero silent drop)', async () => {
  const s = await import(syncUrl);

  const phoneBuckets = s.createEmptyBuckets();
  phoneBuckets.good.push({ id: 'p1', text: 'Утренняя пробежка', createdAt: '29.12' });
  const laptopBuckets = s.createEmptyBuckets();
  laptopBuckets.good.push({ id: 'l1', text: 'Вечерний разговор', createdAt: '29.12' });
  laptopBuckets.good.push({ id: 'l2', text: '  утренняя пробежка  ', createdAt: '29.12' }); // duplicate case/space

  const { merged, conflictAddedCount } = s.mergeBucketsPreservingBoth(phoneBuckets, laptopBuckets);
  assert.equal(merged.good.length, 2, 'Both unique concurrent notes must survive');
  assert.equal(conflictAddedCount, 1);
  assert.equal(merged.good[0].text, 'Утренняя пробежка');
  assert.equal(merged.good[1].text, 'Вечерний разговор');

  const res = s.mergeServerRingsWithLocalDetailed(
    [
      {
        id: 'local_r1',
        name: 'Отношения',
        color: '#ffffff',
        serverNodeId: 'srv_r1',
        buckets: phoneBuckets,
      },
    ],
    [
      {
        id: 'srv_r1',
        title: 'Отношения',
        nodeKind: 'branch',
        tags: ['life-ring'],
        notes: s.formatBucketsAsNotes(laptopBuckets),
      },
    ]
  );
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].buckets.good.length, 2);
  assert.equal(res.mergedConflicts, 1);
});

test('Stage 2 Data Integrity: Life Rings deletion tombstones block stale resurrection, allow re-add, survive corrupted inputs', async () => {
  const s = await import(syncUrl);

  // 1. Delete note X locally, keep concurrent edit Y; stale server still contains X + Z
  const localBuckets = s.createEmptyBuckets();
  localBuckets.good.push({ id: 'y1', text: 'Новая заметка Y', createdAt: '30.12' });
  const tombstones = s.recordDeletedNoteKey(undefined, 'good', '  Удалённая   заметка X ');

  const serverBuckets = s.createEmptyBuckets();
  serverBuckets.good.push({ id: 'x_old', text: 'удалённая заметка x', createdAt: '29.12' });
  serverBuckets.good.push({ id: 'z_new', text: 'Заметка с ноутбука Z', createdAt: '30.12' });

  const mergedRes = s.mergeBucketsPreservingBoth(localBuckets, serverBuckets, tombstones);
  assert.equal(mergedRes.resurrectedBlocked, 1, 'Deleted note X must not resurrect from stale server');
  assert.deepEqual(
    mergedRes.merged.good.map((n) => n.text),
    ['Новая заметка Y', 'Заметка с ноутбука Z'],
    'Concurrent edits Y and Z must both survive'
  );

  // 2. Explicit re-add clears tombstone so note X can return intentionally
  const cleared = s.clearDeletedNoteKey(tombstones, 'good', 'Удалённая заметка X');
  const readdedLocal = s.createEmptyBuckets();
  readdedLocal.good.push({ id: 'x_readd', text: 'Удалённая заметка X', createdAt: '30.12' });
  const afterReadd = s.mergeBucketsPreservingBoth(readdedLocal, serverBuckets, cleared);
  assert.equal(afterReadd.resurrectedBlocked, 0);
  assert.equal(afterReadd.merged.good.length, 2);

  // 3. Deleted server ring ID never resurrects while offline DELETE is pending
  const ringMerge = s.mergeServerRingsWithLocalDetailed(
    [],
    [
      { id: 'srv_deleted', title: 'Удалённая сфера', nodeKind: 'branch', tags: ['life-ring'], notes: '' },
      { id: 'srv_live', title: 'Работа', nodeKind: 'branch', tags: ['life-ring'], notes: '' },
    ],
    ['srv_deleted']
  );
  assert.deepEqual(ringMerge.items.map((r) => r.serverNodeId), ['srv_live']);

  // 4. Empty / null / corrupted payloads never throw or lose valid data
  assert.equal(s.formatBucketsAsNotes(null), '');
  assert.deepEqual(s.parseBucketsFromNotes(null, 'n1'), s.createEmptyBuckets());
  const safeRes = s.mergeServerRingsWithLocalDetailed(
    [null, { id: 'ok', name: 'Опора', color: '#fff', buckets: null }],
    [null, { id: 'srv_ok', title: 'Опора', nodeKind: 'branch', tags: ['life-ring'], notes: 'Хорошие моменты:\n- Чай' }]
  );
  assert.equal(safeRes.items.length, 1);
  assert.equal(safeRes.items[0].buckets.good[0].text, 'Чай');
});

test('Stage 3 Migration: guide_state_v1 applies additively, is idempotent, and rolls back cleanly', async () => {
  const { migrateGuideState, GUIDE_STATE_MIGRATION_ID } = await import(migUrl);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-guide-mig-'));
  const db = new DatabaseSync(path.join(tmpDir, 'test.sqlite'));
  try {
    db.exec(`
      CREATE TABLE migration_history (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL, notes TEXT NOT NULL);
      CREATE TABLE user_data_canary (id TEXT PRIMARY KEY, val TEXT NOT NULL);
      INSERT INTO user_data_canary VALUES ('c1', 'intact');
    `);
    const first = migrateGuideState(db);
    assert.equal(first.applied, true);
    const second = migrateGuideState(db);
    assert.equal(second.applied, false, 'Re-running migration must be idempotent');

    // Rollback SQL preserves unrelated user data
    db.exec(`DROP TABLE IF EXISTS guide_state_sync; DELETE FROM migration_history WHERE id = '${GUIDE_STATE_MIGRATION_ID}';`);
    const canary = db.prepare('SELECT val FROM user_data_canary WHERE id = ?').get('c1');
    assert.equal(canary?.val, 'intact');
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Stage 3 Client Merge: untouched default state (epoch 0) never overrides completed server state', async () => {
  const g = await import(guideUrl);
  const freshDefault = g.createDefaultGuideState();
  assert.equal(Date.parse(freshDefault.updatedAt), 0);

  const serverDone = {
    version: 1,
    status: 'COMPLETED',
    tourStep: 0,
    hintsEnabled: false,
    hintsDismissed: { ai_intro: true },
    milestonesCompleted: { first_sphere: true },
    featuresVisited: { universe: true },
    updatedAt: '2026-12-29T10:00:00.000Z',
  };
  const merged = g.mergeGuideStates(freshDefault, serverDone);
  assert.equal(merged.status, 'COMPLETED');
  assert.equal(merged.hintsEnabled, false);
  assert.equal(merged.hintsDismissed.ai_intro, true);
  assert.equal(merged.milestonesCompleted.first_sphere, true);
});

test('Stage 3+5 Live HTTP: /api/guide/state enforces auth isolation, allowlist stripping, idempotency & union merge', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-guide-api-'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const setupToken = 'st_' + crypto.randomBytes(8).toString('hex');
  const srv = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(ROOT, 'server', 'index.ts')], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      DEEP_PROFILE_DB_PATH: path.join(tmpDir, 'api.sqlite'),
      DEEP_PROFILE_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
      DEEP_PROFILE_ALLOW_NEW_DB: '1',
      DEEP_PROFILE_SETUP_TOKEN: setupToken,
      DEEP_PROFILE_DEV_MODE: '0',
      DEEP_PROFILE_DISABLE_RATE_LIMIT: '1',
      DISABLE_BG_WORKERS: '1',
    },
    stdio: 'pipe',
  });

  try {
    await waitHealth(`${base}/api/health`);
    const aliceReg = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'sync_alice', password: 'StrongPassword1!', setupToken }),
    }).then((r) => r.json());
    const inv = await fetch(`${base}/api/auth/invites`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': aliceReg.token },
      body: JSON.stringify({ label: 'Sync Bob', ttlHours: 24 }),
    }).then((r) => r.json());
    const bobReg = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'sync_bob', password: 'StrongPassword2!', inviteCode: inv.inviteCode }),
    }).then((r) => r.json());

    // 1. Unauthenticated blocked
    const unauth = await fetch(`${base}/api/guide/state`);
    assert.equal(unauth.status, 401);

    // 2. Alice device A writes progress + smuggled unknown fields (must be stripped!)
    const putA = await fetch(`${base}/api/guide/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': aliceReg.token },
      body: JSON.stringify({
        status: 'COMPLETED',
        tourStep: 0,
        hintsEnabled: true,
        hintsDismissed: { ai_intro: true, evil_key: true },
        milestonesCompleted: { first_sphere: true },
        featuresVisited: { universe: true },
        diaryLeak: 'SECRET_SHOULD_NOT_BE_STORED',
        clientOpId: 'op-alice-1',
        updatedAt: '2026-12-29T12:00:00.000Z',
      }),
    }).then((r) => r.json());
    assert.equal(putA.idempotentReplay, false);
    assert.equal(putA.state.revision, 1);
    assert.equal(putA.state.hintsDismissed.ai_intro, true);
    assert.equal(putA.state.hintsDismissed.evil_key, undefined);
    assert.equal(putA.state.diaryLeak, undefined);

    // 3. Duplicate retry with same clientOpId replays cleanly without bumping revision
    const retryA = await fetch(`${base}/api/guide/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': aliceReg.token },
      body: JSON.stringify({
        status: 'SKIPPED',
        clientOpId: 'op-alice-1',
        updatedAt: '2026-12-29T12:01:00.000Z',
      }),
    }).then((r) => r.json());
    assert.equal(retryA.idempotentReplay, true);
    assert.equal(retryA.state.revision, 1);
    assert.equal(retryA.state.status, 'COMPLETED');

    // 4. Stale Alice device B adds calendar milestone with older timestamp -> union preserves BOTH, status stays COMPLETED!
    const putB = await fetch(`${base}/api/guide/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': aliceReg.token },
      body: JSON.stringify({
        status: 'IN_PROGRESS',
        tourStep: 2,
        hintsEnabled: false,
        hintsDismissed: { tracker_intro: true },
        milestonesCompleted: { explore_calendar: true },
        clientOpId: 'op-alice-2',
        updatedAt: '2026-12-29T11:00:00.000Z',
      }),
    }).then((r) => r.json());
    assert.equal(putB.state.status, 'COMPLETED', 'Older timestamp must not revert newer COMPLETED status');
    assert.equal(putB.state.hintsEnabled, true);
    assert.equal(putB.state.hintsDismissed.ai_intro, true);
    assert.equal(putB.state.hintsDismissed.tracker_intro, true);
    assert.equal(putB.state.milestonesCompleted.first_sphere, true);
    assert.equal(putB.state.milestonesCompleted.explore_calendar, true);

    // 5. Parallel PUTs inside BEGIN IMMEDIATE preserve BOTH disjoint updates
    const [p1, p2] = await Promise.all([
      fetch(`${base}/api/guide/state`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-auth-token': aliceReg.token },
        body: JSON.stringify({
          status: 'COMPLETED',
          hintsDismissed: { calendar_intro: true },
          clientOpId: 'op-alice-par-1',
          updatedAt: '2026-12-29T12:05:00.000Z',
        }),
      }).then((r) => r.json()),
      fetch(`${base}/api/guide/state`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-auth-token': aliceReg.token },
        body: JSON.stringify({
          status: 'COMPLETED',
          milestonesCompleted: { try_ai: true },
          featuresVisited: { assistant: true },
          clientOpId: 'op-alice-par-2',
          updatedAt: '2026-12-29T12:06:00.000Z',
        }),
      }).then((r) => r.json()),
    ]);
    assert.ok(p1.state && p2.state);
    const afterPar = await fetch(`${base}/api/guide/state`, {
      headers: { 'x-auth-token': aliceReg.token },
    }).then((r) => r.json());
    assert.equal(afterPar.state.hintsDismissed.calendar_intro, true);
    assert.equal(afterPar.state.milestonesCompleted.try_ai, true);
    assert.equal(afterPar.state.featuresVisited.assistant, true);

    // 6. Malformed bodies and invalid tokens fail loudly
    const badArr = await fetch(`${base}/api/guide/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': aliceReg.token },
      body: JSON.stringify(['not', 'an', 'object']),
    });
    assert.equal(badArr.status, 400);
    assert.equal((await badArr.json()).code, 'INVALID_BODY');

    const badTok = await fetch(`${base}/api/guide/state`, {
      headers: { 'x-auth-token': 'invalid_expired_token_123' },
    });
    assert.equal(badTok.status, 401);

    // 7. Bob spoofing Alice's profile id is rejected with 403, and Bob's own view sees zero Alice state
    const bobSpoof = await fetch(`${base}/api/guide/state`, {
      headers: { 'x-auth-token': bobReg.token, 'x-profile-id': 'personal-default' },
    });
    assert.equal(bobSpoof.status, 403);

    const bobGet = await fetch(`${base}/api/guide/state`, {
      headers: { 'x-auth-token': bobReg.token },
    }).then((r) => r.json());
    assert.equal(bobGet.exists, false);

    // 8. Account deletion cleans up guide_state_sync row for account:<id>
    const bobPut = await fetch(`${base}/api/guide/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': bobReg.token },
      body: JSON.stringify({
        status: 'SKIPPED',
        milestonesCompleted: { first_sphere: true },
        clientOpId: 'op-bob-1',
        updatedAt: '2026-12-29T12:10:00.000Z',
      }),
    });
    assert.equal(bobPut.status, 200);
    const bobId = bobReg.status?.accountId || bobReg.account?.id || bobReg.accountId;
    assert.ok(bobId, 'Bob registration response must include status.accountId');
    const delBob = await fetch(`${base}/api/data/wipe`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': bobReg.token },
      body: JSON.stringify({ currentPassword: 'StrongPassword2!', deleteAccount: true }),
    });
    assert.equal(delBob.status, 200, 'Bob account wipe must succeed');
    const delBody = await delBob.json();
    assert.equal(delBody.accountDeleted, true);
    const dbCheck = new DatabaseSync(path.join(tmpDir, 'api.sqlite'), { readOnly: true });
    try {
      const bobRow = dbCheck
        .prepare('SELECT owner_key FROM guide_state_sync WHERE owner_key = ?')
        .get(`account:${bobId}`);
      assert.equal(bobRow, undefined, 'Deleted account guide_state_sync row must be removed');
    } finally {
      dbCheck.close();
    }
  } finally {
    try { srv.kill(); } catch {}
    await new Promise((r) => setTimeout(r, 400));
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
});

test('Stage 8 CI/CD hardening: android-build.yml uses setup-java@v5 and runs tests + APK SHA-256', () => {
  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/android-build.yml'), 'utf8');
  assert.match(wf, /actions\/setup-java@v5/);
  assert.ok(!/actions\/setup-java@v4/.test(wf));
  assert.match(wf, /npm test/);
  assert.match(wf, /sha256sum/);
  assert.match(wf, /retention-days:\s*14/);
});
