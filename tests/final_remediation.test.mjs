import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { stopProcessAndRemoveDir } from './helpers/stopAndClean.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

async function waitForHealth(baseUrl, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`Server did not become healthy at ${baseUrl}`);
}

async function jsonReq(baseUrl, urlPath, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  const res = await fetch(`${baseUrl}${urlPath}`, { ...opts, headers });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

test('Stage C: invites and bind-consents RBAC, list, revoke, single-use, care_admin block', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-stagec-'));
  const dbPath = path.join(dir, 'test.sqlite');
  const setupToken = 'setup_' + crypto.randomBytes(12).toString('hex');
  const encKey = crypto.randomBytes(32).toString('hex');
  const port = await findFreePort();
  const base = `http://127.0.0.1:${port}`;
  const tsxCli = path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');

  const proc = spawn(process.execPath, [tsxCli, path.join(ROOT, 'server', 'index.ts')], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      DEEP_PROFILE_DB_PATH: dbPath,
      DEEP_PROFILE_ENCRYPTION_KEY: encKey,
      DEEP_PROFILE_ALLOW_NEW_DB: '1',
      DEEP_PROFILE_SETUP_TOKEN: setupToken,
      DEEP_PROFILE_DEV_MODE: '0',
      DISABLE_BG_WORKERS: '1',
    },
    stdio: 'pipe',
  });

  try {
    await waitForHealth(base);

    // 1. Register initial owner using setup token
    const ownerReg = await jsonReq(base, '/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'owner1', password: 'StrongPassword1!', setupToken }),
    });
    assert.equal(ownerReg.status, 200);
    const ownerTok = ownerReg.json.token;
    const ownerHdr = { 'x-auth-token': ownerTok };

    // 2. Owner creates two invites, lists them, revokes one
    const inv1 = await jsonReq(base, '/api/auth/invites', {
      method: 'POST',
      headers: ownerHdr,
      body: JSON.stringify({ label: 'Alice', ttlHours: 24 }),
    });
    assert.equal(inv1.status, 201);
    assert.ok(inv1.json.inviteCode);

    const inv2 = await jsonReq(base, '/api/auth/invites', {
      method: 'POST',
      headers: ownerHdr,
      body: JSON.stringify({ label: 'RevokedBob', ttlHours: 24 }),
    });
    assert.equal(inv2.status, 201);

    const listInv = await jsonReq(base, '/api/auth/invites', { headers: ownerHdr });
    assert.equal(listInv.status, 200);
    assert.equal(listInv.json.items.length, 2);

    const revInv = await jsonReq(base, `/api/auth/invites/${inv2.json.invite.id}`, {
      method: 'DELETE',
      headers: ownerHdr,
    });
    assert.equal(revInv.status, 200);

    // Revoked invite cannot register
    const revokedReg = await jsonReq(base, '/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'bob_revoked', password: 'StrongPassword1!', inviteCode: inv2.json.inviteCode }),
    });
    assert.equal(revokedReg.status, 403);
    assert.equal(revokedReg.json.code, 'INVALID_OR_EXPIRED_INVITE');

    // Valid invite registers member Alice
    const aliceReg = await jsonReq(base, '/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'alice', password: 'StrongPassword1!', inviteCode: inv1.json.inviteCode }),
    });
    assert.equal(aliceReg.status, 200);
    const aliceTok = aliceReg.json.token;
    const alicePid = aliceReg.json.status.allowedProfileIds[0];
    const aliceHdr = { 'x-auth-token': aliceTok };

    // Reusing consumed invite is rejected
    const replayInv = await jsonReq(base, '/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: 'charlie', password: 'StrongPassword1!', inviteCode: inv1.json.inviteCode }),
    });
    assert.equal(replayInv.status, 403);
    assert.equal(replayInv.json.code, 'INVALID_OR_EXPIRED_INVITE');

    // Member cannot create/list invites
    assert.equal((await jsonReq(base, '/api/auth/invites', { headers: aliceHdr })).status, 403);
    assert.equal(
      (await jsonReq(base, '/api/auth/invites', { method: 'POST', headers: aliceHdr, body: JSON.stringify({ label: 'bad' }) })).status,
      403
    );

    // Owner creates care_admin; care_admin CANNOT create invites or bind foreign profiles
    const caReg = await jsonReq(base, '/api/auth/register', {
      method: 'POST',
      headers: ownerHdr,
      body: JSON.stringify({ username: 'careadmin', password: 'StrongPassword1!', accountRole: 'care_admin' }),
    });
    assert.equal(caReg.status, 200);
    const caHdr = { 'x-auth-token': caReg.json.token };
    assert.equal((await jsonReq(base, '/api/auth/invites', { headers: caHdr })).status, 403);
    const caBind = await jsonReq(base, '/api/auth/register', {
      method: 'POST',
      headers: caHdr,
      body: JSON.stringify({ username: 'sneaky', password: 'StrongPassword1!', bindProfileIds: [alicePid] }),
    });
    assert.equal(caBind.status, 403);
    assert.equal(caBind.json.code, 'PROFILE_BIND_FORBIDDEN');

    // Even owner cannot bind Alice's profile without her consent
    const ownerNoConsent = await jsonReq(base, '/api/auth/register', {
      method: 'POST',
      headers: ownerHdr,
      body: JSON.stringify({ username: 'alice_alt', password: 'StrongPassword1!', bindProfileIds: [alicePid] }),
    });
    assert.equal(ownerNoConsent.status, 403);
    assert.equal(ownerNoConsent.json.code, 'PROFILE_BIND_CONSENT_REQUIRED');

    // Alice grants a consent for alice_alt, lists it, revokes it
    const cTemp = await jsonReq(base, '/api/auth/bind-consents', {
      method: 'POST',
      headers: aliceHdr,
      body: JSON.stringify({ profileId: alicePid, targetUsername: 'alice_alt', ttlHours: 24 }),
    });
    assert.equal(cTemp.status, 201);

    // Owner CANNOT see Alice's consent in GET /api/auth/bind-consents or delete it
    const ownerConsents = await jsonReq(base, '/api/auth/bind-consents', { headers: ownerHdr });
    assert.equal(ownerConsents.status, 200);
    assert.ok(!ownerConsents.json.items.some((x) => x.id === cTemp.json.id));
    const ownerDelAlice = await jsonReq(base, `/api/auth/bind-consents/${cTemp.json.id}`, {
      method: 'DELETE',
      headers: ownerHdr,
    });
    assert.equal(ownerDelAlice.status, 403);
    assert.equal(ownerDelAlice.json.code, 'PROFILE_OWNER_REQUIRED');

    // Alice sees & revokes her own consent
    const aliceConsents = await jsonReq(base, '/api/auth/bind-consents', { headers: aliceHdr });
    assert.equal(aliceConsents.status, 200);
    assert.equal(aliceConsents.json.items.length, 1);
    const aliceRev = await jsonReq(base, `/api/auth/bind-consents/${cTemp.json.id}`, {
      method: 'DELETE',
      headers: aliceHdr,
    });
    assert.equal(aliceRev.status, 200);

    // Revoked consent no longer works
    const afterRevokeBind = await jsonReq(base, '/api/auth/register', {
      method: 'POST',
      headers: ownerHdr,
      body: JSON.stringify({ username: 'alice_alt', password: 'StrongPassword1!', bindProfileIds: [alicePid] }),
    });
    assert.equal(afterRevokeBind.status, 403);
    assert.equal(afterRevokeBind.json.code, 'PROFILE_BIND_CONSENT_REQUIRED');

    // Alice grants fresh single-use consent -> owner binds once -> second bind rejected
    const cLive = await jsonReq(base, '/api/auth/bind-consents', {
      method: 'POST',
      headers: aliceHdr,
      body: JSON.stringify({ profileId: alicePid, targetUsername: 'alice_alt', ttlHours: 24 }),
    });
    assert.equal(cLive.status, 201);
    const boundOk = await jsonReq(base, '/api/auth/register', {
      method: 'POST',
      headers: ownerHdr,
      body: JSON.stringify({ username: 'alice_alt', password: 'StrongPassword1!', bindProfileIds: [alicePid] }),
    });
    assert.equal(boundOk.status, 200);

    // Consumed consent cannot be revoked or reused
    const revUsed = await jsonReq(base, `/api/auth/bind-consents/${cLive.json.id}`, {
      method: 'DELETE',
      headers: aliceHdr,
    });
    assert.equal(revUsed.status, 404);
    const reuseBind = await jsonReq(base, '/api/auth/register', {
      method: 'POST',
      headers: ownerHdr,
      body: JSON.stringify({ username: 'alice_alt2', password: 'StrongPassword1!', bindProfileIds: [alicePid] }),
    });
    assert.equal(reuseBind.status, 403);
    assert.equal(reuseBind.json.code, 'PROFILE_BIND_CONSENT_REQUIRED');
  } finally {
    await stopProcessAndRemoveDir(proc, dir);
  }
});

test('Stage E: monochrome normalization preserves legacy localStorage user data without dropping fields', async () => {
  const modPath = path.join(ROOT, 'src', 'utils', 'lifeRingsMono.ts');
  const mod = await import(`file://${modPath.replace(/\\/g, '/')}`);
  const legacy = [
    {
      id: 'ring-1',
      name: 'Отношения',
      color: '#ff6b6b',
      serverNodeId: 'node_123',
      buckets: { good: [{ id: 'n1', text: 'Тёплый разговор', createdAt: '29.12' }], hard: [], problems: [], improve: [] },
      customMeta: 'keep-me',
    },
    { id: 'ring-2', name: 'Работа', color: '#5fa8ff', buckets: { good: [], hard: [], problems: [], improve: [] } },
    { id: 'ring-3', name: 'Здоровье', color: '#f5f7fa', buckets: { good: [], hard: [], problems: [], improve: [] } },
  ];
  const out = mod.normalizeLifeRingsList(legacy);
  assert.equal(out.length, 3);
  assert.equal(out[0].id, 'ring-1');
  assert.equal(out[0].name, 'Отношения');
  assert.equal(out[0].serverNodeId, 'node_123');
  assert.equal(out[0].buckets.good[0].text, 'Тёплый разговор');
  assert.equal(out[0].customMeta, 'keep-me');
  assert.equal(mod.isMonochromeColor(out[0].color), true);
  assert.equal(mod.isMonochromeColor(out[1].color), true);
  assert.equal(out[2].color, '#f5f7fa');
  assert.equal(mod.isMonochromeColor('#ffd166'), false);
  assert.equal(mod.isMonochromeColor('#6ee7b7'), false);
  assert.equal(mod.isMonochromeColor('#a78bfa'), false);
});
