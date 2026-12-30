import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const ROOT = process.cwd();
const freePort = () => new Promise((res, rej) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
  s.on('error', rej);
});
const waitHealth = async (url) => {
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(url); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server timeout');
};
const stopAndClean = async (srv, tmpDir) => {
  const exited = new Promise((r) => {
    if (srv.exitCode !== null) { r(); return; }
    const t = setTimeout(r, 1500);
    srv.once('exit', () => { clearTimeout(t); r(); });
  });
  try { srv.kill(); } catch {}
  await exited;
  try { fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 }); } catch {}
};

test('Phase 8 concurrency: double BRIDGE execute race, parallel owner register, stale loadEpochRef & OTP tx', async () => {
  // Static guards verified in source
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  assert.ok(appSrc.includes('loadEpochRef'), 'App.tsx must guard loadAllProfileData against stale profile/logout responses');
  assert.ok(appSrc.includes('if (epoch !== loadEpochRef.current) return;'));
  const otpSrc = fs.readFileSync(path.join(ROOT, 'server/modules/emailOtp.ts'), 'utf8');
  assert.ok(otpSrc.includes('runInSqliteTx'), 'emailOtp challenge creation must be transactional');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'andromeda-p8-conc-'));
  const dbPath = path.join(tmpDir, 'p8conc.sqlite');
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
    const txt = await r.text();
    let json = null;
    try { json = txt ? JSON.parse(txt) : null; } catch {}
    return { status: r.status, json, txt };
  };

  try {
    await waitHealth(`${base}/api/health`);

    // 1. Two parallel initial owner registrations -> only 1 succeeds
    const [r1, r2] = await Promise.all([
      call('/api/auth/register', { method: 'POST', body: { username: 'race_a', password: 'StrongPassword1!', setupToken } }),
      call('/api/auth/register', { method: 'POST', body: { username: 'race_b', password: 'StrongPassword2!', setupToken } }),
    ]);
    const winner = r1.status === 200 ? r1.json : r2.json;
    assert.equal([r1, r2].filter((x) => x.status === 200).length, 1);
    const tok = winner.token;
    const pid = winner.status.allowedProfileIds[0];

    // 2. Double BRIDGE transfer execute race -> EXACTLY 1 execution row!
    const br = await call('/v2/bridge/transfers', {
      method: 'POST', token: tok, pid,
      body: {
        recipientScope: 'pair:test_race',
        sourceSpace: 'SOLO',
        destinationSpace: 'DUO',
        purpose: 'Race check',
        dataCategories: ['manual_note'],
        exactContentIds: ['note_1'],
        operation: 'copy',
      },
    });
    assert.equal(br.status, 201);
    assert.equal((await call(`/v2/bridge/transfers/${br.json.id}/approve`, { method: 'POST', token: tok, pid })).status, 200);
    const [ex1, ex2] = await Promise.all([
      call(`/v2/bridge/transfers/${br.json.id}/execute`, { method: 'POST', token: tok, pid }),
      call(`/v2/bridge/transfers/${br.json.id}/execute`, { method: 'POST', token: tok, pid }),
    ]);
    assert.equal([ex1, ex2].filter((x) => x.status === 200).length, 1, 'Only one parallel BRIDGE execute must succeed');
    const ro = new DatabaseSync(dbPath, { readOnly: true });
    const execCount = ro.prepare('SELECT COUNT(*) AS c FROM v2_bridge_executions WHERE transfer_id = ?').get(br.json.id).c;
    ro.close();
    assert.equal(execCount, 1, 'Duplicate execution row must NOT be inserted');
  } finally {
    await stopAndClean(srv, tmpDir);
  }
});
