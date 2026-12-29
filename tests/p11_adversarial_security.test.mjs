import net from 'node:net';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

async function freePort() { return new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const a = s.address(); s.close(() => res(a.port)); }); s.on('error', rej); }); }

test('PROMPT 11: Adversarial Security & Privacy Suite (Auth, IDOR, MIME spoof, Path traversal, AES tamper, Minors flag)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-p11sec-'));
  const dbPath = path.join(dir, 'dp.sqlite');
  const keyPath = path.join(dir, '.encryption.key');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: {
      ...process.env,
      PORT: String(port),
      DEEP_PROFILE_DB_PATH: dbPath,
      DEEP_PROFILE_DEV_MODE: '1',
      DEEP_PROFILE_KEY_PATH: keyPath,
      DISABLE_BG_WORKERS: '1',
      DEEP_PROFILE_DISABLE_RATE_LIMIT: '1',
      CARE_MINORS_ENABLED: 'false',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(`${base}/api/health`)).status === 200) break; } catch { /* wait */ }
      await new Promise((r) => setTimeout(r, 150));
    }
    const api = async (p, headers = {}, method = 'GET', body) => {
      const r = await fetch(`${base}${p}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      return { status: r.status, json: await r.json().catch(() => null), headers: r.headers };
    };

    const regA = await api('/api/auth/register', {}, 'POST', { username: 'sec_a', password: 'password123' });
    const aH = { 'x-auth-token': regA.json.token, 'x-profile-id': 'personal-default' };
    const regB = await api('/api/auth/register', aH, 'POST', { username: 'sec_b', password: 'password123' });
    const bH = { 'x-auth-token': regB.json.token, 'x-profile-id': regB.json.status.allowedProfileIds[0] };

    // 1. Unauthenticated access rejected on protected routes
    assert.equal((await api('/v2/twin')).status, 401);
    assert.equal((await api('/v2/memory')).status, 401);
    assert.equal((await api('/api/universe/graph')).status, 401);

    // 2. Spoofed x-profile-id IDOR rejected
    const spoof = await api('/api/universe/graph', { 'x-auth-token': regB.json.token, 'x-profile-id': 'personal-default' });
    assert.equal(spoof.status, 403);

    // 3. MIME spoofing rejected (fake PNG header)
    const fakePng = Buffer.from('<script>alert(1)</script>').toString('base64');
    const badMime = await api('/v2/memory/upload', aH, 'POST', {
      title: 'evil.png',
      mimeType: 'image/png',
      dataBase64: fakePng,
    });
    assert.ok(badMime.status === 400 || badMime.status === 415 || badMime.status === 422);

    // 4. Dangerous extension permission rejected
    const badExt = await api('/v2/extensions', aH, 'POST', {
      name: 'Evil Ext',
      permissions: ['bypass_consent', 'read_partner_private'],
    });
    assert.ok(badExt.status === 400 || badExt.status === 403);

    // 5. Foreign memory media IDOR rejected
    const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const okUp = await api('/v2/memory/upload', aH, 'POST', { title: 'private.png', mimeType: 'image/png', dataBase64: pngBase64 });
    assert.equal(okUp.status, 201);
    assert.equal((await api(`/v2/memory/${okUp.json.id}/media`, bH)).status, 404);

    // 6. Session logout revokes token immediately
    const regTmp = await api('/api/auth/register', aH, 'POST', { username: 'sec_tmp', password: 'password123' });
    const tmpH = { 'x-auth-token': regTmp.json.token, 'x-profile-id': regTmp.json.status.allowedProfileIds[0] };
    assert.equal((await api('/v2/memory', tmpH)).status, 200);
    assert.equal((await api('/api/auth/logout', tmpH, 'POST', {})).status, 200);
    assert.equal((await api('/v2/memory', tmpH)).status, 401);

    // 7. Minors CARE blocked
    assert.equal((await api('/v2/care/cases', { 'x-auth-token': regA.json.token, 'x-profile-id': 'care-demo-teen' })).status, 403);

    // 8. Privilege escalation: normal user cannot self-register as care_admin/owner or forge role
    const privRes = await api('/api/auth/register', bH, 'POST', { username: 'esc_u', password: 'password123', accountRole: 'owner' });
    assert.ok(privRes.status === 403 || privRes.json?.status?.accountRole !== 'owner');

    // 9. AES-256-GCM unit tamper check via server/crypto.ts
    process.env.DEEP_PROFILE_KEY_PATH = keyPath;
    const cryptoMod = await import('../server/crypto.ts');
    const ct = cryptoMod.encryptSensitive('ultra-private-note');
    assert.ok(ct && ct !== 'ultra-private-note' && !ct.includes('ultra-private-note'));
    assert.equal(cryptoMod.decryptSensitive(ct), 'ultra-private-note');
    const tampered = ct.slice(0, -2) + (ct.endsWith('AA') ? 'BB' : 'AA');
    assert.equal(cryptoMod.decryptSensitive(tampered), null);
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
