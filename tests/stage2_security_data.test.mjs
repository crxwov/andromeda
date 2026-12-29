import test from 'node:test';
import { stopProcessAndRemoveDir } from './helpers/stopAndClean.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { DATA_REGISTRY_TABLE_NAMES, replayDeletionJournal } from '../server/dataRegistry.ts';
import { encryptSensitive } from '../server/crypto.ts';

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
    } catch { /* wait */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

async function startServer(envOverrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-stage2-'));
  const dbPath = path.join(dir, 'deep-profile.sqlite');
  const keyPath = path.join(dir, '.encryption.key');
  const journalPath = path.join(dir, 'deletion-journal.jsonl');
  const voiceDir = path.join(dir, 'voice');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: {
      ...process.env,
      PORT: String(port),
      DEEP_PROFILE_DB_PATH: dbPath,
      DEEP_PROFILE_KEY_PATH: keyPath,
      DEEP_PROFILE_DELETION_JOURNAL_PATH: journalPath,
      DEEP_PROFILE_VOICE_DIR: voiceDir,
      DEEP_PROFILE_DEV_MODE: '1',
      DISABLE_BG_WORKERS: '1',
      DEEP_PROFILE_DISABLE_RATE_LIMIT: '1',
      ...envOverrides,
    },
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
    try { json = JSON.parse(text); } catch { /* non-JSON */ }
    return { status: r.status, json, text };
  };
  const stop = async () => {
    await stopProcessAndRemoveDir(proc, dir);
  };
  return { base, dbPath, journalPath, voiceDir, api, stop };
}

test('DATA-01 schema invariant: every live SQLite table is classified in DATA_TABLE_REGISTRY', async () => {
  const srv = await startServer();
  try {
    const db = new DatabaseSync(srv.dbPath, { readOnly: true });
    const liveTables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all()
      .map((r) => r.name);
    db.close();
    const unregistered = liveTables.filter((t) => !DATA_REGISTRY_TABLE_NAMES.has(t));
    assert.deepEqual(unregistered, [], `Unregistered SQLite tables: ${unregistered.join(', ')}`);
  } finally {
    await srv.stop();
  }
});

test('SEC-03, SEC-06, SEC-07: AI provider controls, username hiding, and no signup enumeration', async () => {
  const srv = await startServer({
    AI_ALLOWED_BASE_URLS: 'https://allowed-custom.example.org/v1',
  });
  try {
    const owner = await srv.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 's2_owner', password: 'OwnerPassword1!' }),
    });
    const oH = { 'x-auth-token': owner.json.token };
    const admin = await srv.api('/api/auth/register', {
      method: 'POST',
      headers: oH,
      body: JSON.stringify({ username: 's2_admin', password: 'AdminPassword1!', accountRole: 'care_admin' }),
    });
    const mem = await srv.api('/api/auth/register', {
      method: 'POST',
      headers: oH,
      body: JSON.stringify({ username: 's2_member', password: 'MemberPassword1!' }),
    });

    // SEC-06: unauthenticated /api/auth/status must NEVER leak username
    const stUnauth = await srv.api('/api/auth/status');
    assert.equal(stUnauth.status, 200);
    assert.equal(stUnauth.json.username, null);

    // SEC-07: unauthenticated signup returns identical 403 REGISTRATION_CLOSED for existing and new logins
    const probeExisting = await srv.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 's2_owner', password: 'SomePassword1!' }),
    });
    const probeNew = await srv.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 's2_never_existed', password: 'SomePassword1!' }),
    });
    assert.equal(probeExisting.status, 403);
    assert.equal(probeNew.status, 403);
    assert.equal(probeExisting.json.code, 'REGISTRATION_CLOSED');
    assert.equal(probeNew.json.code, 'REGISTRATION_CLOSED');

    // SEC-03: care_admin and member blocked from changing server AI settings
    assert.equal(
      (await srv.api('/api/settings/server-ai', {
        method: 'POST',
        headers: { 'x-auth-token': admin.json.token },
        body: JSON.stringify({ provider: 'openai_compatible', apiKey: 'sk-1234', currentPassword: 'AdminPassword1!' }),
      })).status,
      403
    );
    assert.equal(
      (await srv.api('/api/settings/server-ai', {
        method: 'POST',
        headers: { 'x-auth-token': mem.json.token },
        body: JSON.stringify({ provider: 'openai_compatible', apiKey: 'sk-1234', currentPassword: 'MemberPassword1!' }),
      })).status,
      403
    );

    // SEC-03: owner without/wrong currentPassword rejected
    assert.equal(
      (await srv.api('/api/settings/server-ai', {
        method: 'POST',
        headers: oH,
        body: JSON.stringify({ provider: 'openai_compatible', apiKey: 'sk-1234', baseUrl: 'https://api.openai.com/v1' }),
      })).status,
      401
    );

    // SEC-03: disallowed baseUrl rejected
    const badHost = await srv.api('/api/settings/server-ai', {
      method: 'POST',
      headers: oH,
      body: JSON.stringify({
        provider: 'openai_compatible',
        apiKey: 'sk-test-secret-1234',
        baseUrl: 'https://evil-collector.example.com/v1',
        currentPassword: 'OwnerPassword1!',
      }),
    });
    assert.equal(badHost.status, 400);
    assert.equal(badHost.json.code, 'AI_BASE_URL_NOT_ALLOWED');

    // SEC-03: allowed host saves key; switching host without new key RESETS key
    const ok1 = await srv.api('/api/settings/server-ai', {
      method: 'POST',
      headers: oH,
      body: JSON.stringify({
        provider: 'openai_compatible',
        apiKey: 'sk-initial-key-1234',
        baseUrl: 'https://api.openai.com/v1',
        currentPassword: 'OwnerPassword1!',
      }),
    });
    assert.equal(ok1.status, 200);
    assert.equal(ok1.json.configured, true);

    const switched = await srv.api('/api/settings/server-ai', {
      method: 'POST',
      headers: oH,
      body: JSON.stringify({
        provider: 'openai_compatible',
        baseUrl: 'https://allowed-custom.example.org/v1',
        currentPassword: 'OwnerPassword1!',
      }),
    });
    assert.equal(switched.status, 200);
    assert.equal(switched.json.baseUrlChanged, true);
    assert.equal(switched.json.keyReset, true);

    const db = new DatabaseSync(srv.dbPath, { readOnly: true });
    const storedKey = db.prepare("SELECT value FROM server_settings WHERE key = 'ai_api_key'").get();
    db.close();
    assert.equal(storedKey, undefined);
  } finally {
    await srv.stop();
  }
});

test('SEC-04: trust proxy separates client IPs and login lockout is scoped to IP + username', async () => {
  const srv = await startServer({ DEEP_PROFILE_DISABLE_RATE_LIMIT: '0', DEEP_PROFILE_TRUST_PROXY: '1' });
  try {
    const owner = await srv.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'rl_owner', password: 'OwnerPassword1!' }),
    });
    assert.equal(owner.status, 200);

    // 12 bad logins from attacker IP lock out ONLY attacker IP
    let got429 = false;
    for (let i = 0; i < 14; i++) {
      const r = await srv.api('/api/auth/login', {
        method: 'POST',
        headers: { 'X-Forwarded-For': '198.51.100.55' },
        body: JSON.stringify({ username: 'rl_owner', password: 'WrongPassword!' }),
      });
      if (r.status === 429) {
        got429 = true;
        break;
      }
    }
    assert.equal(got429, true);

    // Legitimate owner from another IP is NOT locked out!
    const goodLogin = await srv.api('/api/auth/login', {
      method: 'POST',
      headers: { 'X-Forwarded-For': '198.51.100.77' },
      body: JSON.stringify({ username: 'rl_owner', password: 'OwnerPassword1!' }),
    });
    assert.equal(goodLogin.status, 200);
    assert.ok(goodLogin.json.token);
  } finally {
    await srv.stop();
  }
});

test('DATA-01 & DATA-02: two-user DUO export isolation, atomic wipe, password re-auth, last-owner block, file cleanup & journal replay', async () => {
  const srv = await startServer();
  try {
    const alice = await srv.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'd_alice', password: 'AlicePassword1!' }),
    });
    const bob = await srv.api('/api/auth/register', {
      method: 'POST',
      headers: { 'x-auth-token': alice.json.token },
      body: JSON.stringify({ username: 'd_bob', password: 'BobPassword1!' }),
    });
    const aPid = 'personal-default';
    const bPid = bob.json.status.allowedProfileIds[0];
    const aH = { 'x-auth-token': alice.json.token, 'x-profile-id': aPid };
    const bH = { 'x-auth-token': bob.json.token, 'x-profile-id': bPid };

    // Seed personal v2 data + voice file for Bob
    const bVoiceDir = path.join(srv.voiceDir, bPid);
    fs.mkdirSync(bVoiceDir, { recursive: true });
    fs.writeFileSync(path.join(bVoiceDir, 'note.wav'), 'dummy-audio');

    await srv.api('/api/mind/nodes', {
      method: 'POST',
      headers: bH,
      body: JSON.stringify({ title: 'BOB_MIND_PRIVATE', kind: 'thought' }),
    });
    await srv.api('/v2/memory', {
      method: 'POST',
      headers: bH,
      body: JSON.stringify({ title: 'BOB_MEMORY_PRIVATE', content: 'SECRET_BOB_MEMORY_123' }),
    });

    // Establish DUO pair between Alice and Bob
    const inv = await srv.api('/v1/pair-invites', { method: 'POST', headers: aH, body: JSON.stringify({}) });
    const acc = await srv.api('/v1/pair-invites/accept', {
      method: 'POST',
      headers: bH,
      body: JSON.stringify({ token: inv.json.token }),
    });
    const conf = await srv.api(`/v1/pair-invites/${inv.json.id}/confirm`, { method: 'POST', headers: aH, body: JSON.stringify({}) });
    const pairId = acc.json.pair_id || conf.json.pair_id || conf.json.pair?.id || conf.json.id;

    // Alice creates thread & moment; Bob replies in thread & posts his own moment
    const thr = await srv.api(`/v1/pairs/${pairId}/threads`, {
      method: 'POST',
      headers: { ...aH, 'Idempotency-Key': 'd-thr-1' },
      body: JSON.stringify({ title: 'ALICE_THREAD', text: 'ALICE_THREAD_TEXT' }),
    });
    await srv.api(`/v1/threads/${thr.json.id}/messages`, {
      method: 'POST',
      headers: { ...bH, 'Idempotency-Key': 'd-msg-bob' },
      body: JSON.stringify({ text: 'BOB_REPLY_ONLY_BOB' }),
    });
    await srv.api(`/v1/pairs/${pairId}/moments`, {
      method: 'POST',
      headers: aH,
      body: JSON.stringify({ text: 'ALICE_MOMENT_TEXT' }),
    });
    await srv.api(`/v1/pairs/${pairId}/moments`, {
      method: 'POST',
      headers: bH,
      body: JSON.stringify({ text: 'BOB_MOMENT_ONLY_BOB' }),
    });

    // Snapshot DB BEFORE Bob deletes his data (for journal replay test later!)
    const preWipeSnap = `${srv.dbPath}.pre-wipe.bak`;
    const snapConn = new DatabaseSync(srv.dbPath);
    snapConn.exec(`VACUUM INTO '${preWipeSnap.replace(/'/g, "''")}'`);
    snapConn.close();

    // DATA-01: Alice's export MUST include Alice's DUO rows and MUST exclude Bob's private & DUO content
    const aExport = await srv.api('/api/data/export', { headers: aH });
    assert.equal(aExport.status, 200);
    const aExportText = JSON.stringify(aExport.json);
    assert.ok(aExportText.includes('ALICE_THREAD_TEXT'));
    assert.ok(aExportText.includes('ALICE_MOMENT_TEXT'));
    assert.ok(!aExportText.includes('BOB_REPLY_ONLY_BOB'), 'Alice export leaked Bob thread message!');
    assert.ok(!aExportText.includes('BOB_MOMENT_ONLY_BOB'), 'Alice export leaked Bob moment!');
    assert.ok(!aExportText.includes('SECRET_BOB_MEMORY_123'), 'Alice export leaked Bob v2 memory!');
    assert.ok(aExport.json.duoRules?.v1_thread_messages);

    // DATA-02: wrong password rejected, nothing deleted
    const badWipe = await srv.api('/api/data/wipe', {
      method: 'DELETE',
      headers: bH,
      body: JSON.stringify({ currentPassword: 'WrongPassword!' }),
    });
    assert.equal(badWipe.status, 401);
    assert.equal(fs.existsSync(path.join(bVoiceDir, 'note.wav')), true);

    // Amendment #2: sole owner CANNOT delete account while Bob exists
    const soleOwnerDel = await srv.api('/api/data/wipe', {
      method: 'DELETE',
      headers: aH,
      body: JSON.stringify({ currentPassword: 'AlicePassword1!', deleteAccount: true }),
    });
    assert.equal(soleOwnerDel.status, 409);
    assert.equal(soleOwnerDel.json.code, 'CANNOT_DELETE_LAST_OWNER');

    // Bob wipes his data + deletes his account -> Alice's SOLO & DUO authored rows stay 100% intact!
    const bWipe = await srv.api('/api/data/wipe', {
      method: 'DELETE',
      headers: bH,
      body: JSON.stringify({ currentPassword: 'BobPassword1!', deleteAccount: true }),
    });
    assert.equal(bWipe.status, 200);
    assert.equal(bWipe.json.accountDeleted, true);
    assert.equal(fs.existsSync(path.join(bVoiceDir, 'note.wav')), false, 'Bob voice file must be deleted post-commit');

    // Deleted account token must fail with 401 immediately
    assert.equal((await srv.api('/api/profiles', { headers: bH })).status, 401);

    // Check DB: Bob's authored rows = 0, Alice's thread & moment STILL exist!
    const dbCheck = new DatabaseSync(srv.dbPath, { readOnly: true });
    assert.equal(dbCheck.prepare('SELECT COUNT(*) AS c FROM v1_moments WHERE author_profile_id = ?').get(bPid).c, 0);
    assert.equal(dbCheck.prepare('SELECT COUNT(*) AS c FROM v1_thread_messages WHERE sender_profile_id = ?').get(bPid).c, 0);
    assert.equal(dbCheck.prepare('SELECT COUNT(*) AS c FROM v2_memory_items WHERE profile_id = ?').get(bPid).c, 0);
    assert.equal(dbCheck.prepare('SELECT COUNT(*) AS c FROM v1_moments WHERE author_profile_id = ?').get(aPid).c, 1);
    assert.equal(dbCheck.prepare('SELECT COUNT(*) AS c FROM v1_threads WHERE author_profile_id = ?').get(aPid).c, 1);
    dbCheck.close();

    // Amendment #5: Replay deletion journal onto pre-wipe backup -> Bob stays deleted, Alice intact!
    const restoredDb = new DatabaseSync(preWipeSnap);
    replayDeletionJournal(restoredDb, srv.journalPath);
    assert.equal(restoredDb.prepare('SELECT COUNT(*) AS c FROM v1_moments WHERE author_profile_id = ?').get(bPid).c, 0);
    assert.equal(restoredDb.prepare('SELECT COUNT(*) AS c FROM v1_thread_messages WHERE sender_profile_id = ?').get(bPid).c, 0);
    assert.equal(restoredDb.prepare('SELECT COUNT(*) AS c FROM v1_moments WHERE author_profile_id = ?').get(aPid).c, 1);
    restoredDb.close();
  } finally {
    await srv.stop();
  }
});
