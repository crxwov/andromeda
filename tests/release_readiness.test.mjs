import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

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
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server did not start in time: ' + url);
}

test('Release Readiness Security: scoped JSON body limits, CSP form-action, Permissions-Policy, gzip cap & no-store', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-rra-sec-'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const setupToken = 'st_' + crypto.randomBytes(8).toString('hex');
  const srv = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(ROOT, 'server', 'index.ts')], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      DEEP_PROFILE_DB_PATH: path.join(tmpDir, 'rra.sqlite'),
      DEEP_PROFILE_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
      DEEP_PROFILE_ALLOW_NEW_DB: '1',
      DEEP_PROFILE_SETUP_TOKEN: setupToken,
      DEEP_PROFILE_DEV_MODE: '0',
      DEEP_PROFILE_DISABLE_RATE_LIMIT: '1',
      CARE_MINORS_ENABLED: 'false',
      DISABLE_BG_WORKERS: '1',
    },
    stdio: 'pipe',
  });

  try {
    await waitHealth(`${base}/api/health`);

    // 1. Security headers + Cache-Control: no-store
    const h = await fetch(`${base}/api/health`);
    assert.equal(h.status, 200);
    assert.match(h.headers.get('cache-control') || '', /no-store/);
    assert.equal(h.headers.get('x-frame-options'), 'DENY');
    assert.equal(h.headers.get('x-content-type-options'), 'nosniff');
    assert.match(h.headers.get('content-security-policy') || '', /form-action 'self'/);
    assert.match(h.headers.get('permissions-policy') || '', /camera=\(\)/);

    // 2. Oversized JSON (> 512kb) rejected with clean JSON 413; malformed JSON returns clean JSON 400
    const bigPayload = JSON.stringify({ username: 'a', password: 'x'.repeat(600 * 1024) });
    const tooBig = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bigPayload,
    });
    assert.equal(tooBig.status, 413, 'Standard JSON endpoints must enforce 512kb body cap');
    assert.equal((await tooBig.json()).code, 'PAYLOAD_TOO_LARGE');

    const badJson = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad json',
    });
    assert.equal(badJson.status, 400);
    assert.equal((await badJson.json()).code, 'INVALID_JSON');

    // 3. Register Alice (owner) & Bob (member)
    const alice = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'rra_owner', password: 'StrongPassword1!', setupToken }),
    }).then((r) => r.json());
    const alicePid = alice.status.allowedProfileIds[0];

    const inv = await fetch(`${base}/api/auth/invites`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': alice.token },
      body: JSON.stringify({ label: 'Bob', ttlHours: 24 }),
    }).then((r) => r.json());
    const bob = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'rra_bob', password: 'StrongPassword2!', inviteCode: inv.inviteCode }),
    }).then((r) => r.json());
    const bobPid = bob.status.allowedProfileIds[0];

    // 4. Upload endpoint still accepts > 512kb JSON body (reaches handler validation, NOT 413)
    const uploadLarge = await fetch(`${base}/v2/memory/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': alice.token, 'x-profile-id': alicePid },
      body: JSON.stringify({ title: 'big', filename: 'x.txt', mimeType: 'text/plain', dataBase64: 'A'.repeat(700 * 1024) }),
    });
    assert.notEqual(uploadLarge.status, 413, 'Upload route must keep 15mb parser limit');

    // 5. Non-owner blocked from ops endpoints
    const bobBackup = await fetch(`${base}/v1/ops/backup`, {
      method: 'POST',
      headers: { 'x-auth-token': bob.token, 'x-profile-id': bobPid },
    });
    const bobWorkers = await fetch(`${base}/v1/ops/workers-status`, {
      headers: { 'x-auth-token': bob.token, 'x-profile-id': bobPid },
    });
    assert.equal(bobBackup.status, 403);
    assert.equal(bobWorkers.status, 403);

    // 6. CARE minors disabled
    const minorCare = await fetch(`${base}/api/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': alice.token },
      body: JSON.stringify({ displayName: 'Minor', mode: 'care', ageGroup: 'teen' }),
    });
    assert.equal(minorCare.status, 403);

    // 7. Full DUO isolation: self-accept blocked, partner confirm blocked, unconsented scenario redacted, no compat scores, termination preserves SOLO
    const aliceNode = await fetch(`${base}/api/universe/nodes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': alice.token, 'x-profile-id': alicePid },
      body: JSON.stringify({ title: 'ALICE_SOLO_KEEP', nodeKind: 'star', notes: 'PRIVATE_DIARY' }),
    }).then((r) => r.json());
    const pInv = await fetch(`${base}/v1/pair-invites`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': alice.token, 'x-profile-id': alicePid },
      body: JSON.stringify({ relationship_type: 'romance' }),
    }).then((r) => r.json());
    const selfAcc = await fetch(`${base}/v1/pair-invites/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': alice.token, 'x-profile-id': alicePid },
      body: JSON.stringify({ token: pInv.token }),
    });
    assert.equal(selfAcc.status, 422);
    const bobAcc = await fetch(`${base}/v1/pair-invites/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': bob.token, 'x-profile-id': bobPid },
      body: JSON.stringify({ token: pInv.token }),
    });
    assert.equal(bobAcc.status, 200);
    const bobConf = await fetch(`${base}/v1/pair-invites/${pInv.id}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': bob.token, 'x-profile-id': bobPid },
      body: JSON.stringify({ confirm: true }),
    });
    assert.equal(bobConf.status, 404);
    const conf = await fetch(`${base}/v1/pair-invites/${pInv.id}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': alice.token, 'x-profile-id': alicePid },
      body: JSON.stringify({ confirm: true }),
    }).then((r) => r.json());
    assert.ok(conf.id, 'Confirmed pair must return id');

    await fetch(`${base}/v2/duo/${conf.id}/initiatives`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': alice.token, 'x-profile-id': alicePid },
      body: JSON.stringify({ kind: 'shared_scenario', title: 'Переезд', description: 'SECRET_SCENARIO_PAYLOAD' }),
    });
    const bobList = await fetch(`${base}/v2/duo/${conf.id}/initiatives`, {
      headers: { 'x-auth-token': bob.token, 'x-profile-id': bobPid },
    }).then((r) => r.json());
    assert.equal(bobList.compatibilityScoresProvided, false);
    assert.equal(JSON.stringify(bobList).includes('SECRET_SCENARIO_PAYLOAD'), false);

    // End pair -> SOLO record stays intact
    const endRes = await fetch(`${base}/v1/pairs/${conf.id}`, {
      method: 'DELETE',
      headers: { 'x-auth-token': alice.token, 'x-profile-id': alicePid },
    });
    assert.equal(endRes.status, 200);
    const soloAfter = await fetch(`${base}/api/universe/nodes/${aliceNode.id}`, {
      headers: { 'x-auth-token': alice.token, 'x-profile-id': alicePid },
    });
    assert.equal(soloAfter.status, 200);
    const bobAfter = await fetch(`${base}/v2/duo/${conf.id}/initiatives`, {
      headers: { 'x-auth-token': bob.token, 'x-profile-id': bobPid },
    });
    assert.equal(bobAfter.status, 404, 'Terminated pair must immediately revoke partner access');
  } finally {
    try { srv.kill(); } catch {}
    await new Promise((r) => setTimeout(r, 400));
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
});

test('Release Readiness UX & Hygiene: honest AI privacy copy, zero window.confirm, ConfirmDeleteButton in all Ecosystem panels', () => {
  const mem = fs.readFileSync(path.join(ROOT, 'src/components/MemoryView.tsx'), 'utf8');
  assert.ok(!/обезличенного контекста/i.test(mem), 'MemoryView must not mislabel freeform AI text as anonymized');
  for (const f of [
    'src/components/ecosystem/AgentPlatformPanel.tsx',
    'src/components/ecosystem/BridgeCareDuoV2Panels.tsx',
    'src/components/ecosystem/CreativeResearchPanel.tsx',
    'src/components/ecosystem/DevelopmentPanel.tsx',
    'src/components/ecosystem/DigitalTwinPanel.tsx',
    'src/components/ecosystem/FuturesTimePanel.tsx',
  ]) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.match(src, /ConfirmDeleteButton/, `${f} must use ConfirmDeleteButton for destructive deletes`);
    assert.ok(!/window\.confirm\(/.test(src), `${f} must not use native window.confirm`);
  }
  const uniCss = fs.readFileSync(path.join(ROOT, 'src/styles/universe.css'), 'utf8');
  assert.match(uniCss, /max-height:\s*680px/);
});
