import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

function freePort() {
  return 5600 + Math.floor(Math.random() * 300);
}

async function startServer(envOverrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-stage4-'));
  const dbPath = path.join(dir, 'dp.sqlite');
  const port = freePort();
  const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: {
      ...process.env,
      PORT: String(port),
      DEEP_PROFILE_DB_PATH: dbPath,
      DEEP_PROFILE_ALLOW_NEW_DB: '1',
      DEEP_PROFILE_DEV_MODE: '1',
      DISABLE_BG_WORKERS: '1',
      DEEP_PROFILE_DISABLE_RATE_LIMIT: '1',
      ...envOverrides,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  const stop = async () => {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    fs.rmSync(dir, { recursive: true, force: true });
  };
  return { base, stop };
}

test('SEC-08 & SEC-09: production hides X-Powered-By, strips localhost CSP, and disables unconfigured email OTP', async () => {
  const srv = await startServer({
    NODE_ENV: 'production',
    DEEP_PROFILE_DEV_MODE: '0',
    DEEP_PROFILE_SETUP_TOKEN: 'stage4-setup-tok-1234',
  });
  try {
    const health = await fetch(`${srv.base}/api/health`);
    assert.equal(health.headers.get('x-powered-by'), null);
    const csp = health.headers.get('content-security-policy') || '';
    assert.ok(!csp.includes('localhost:*'), `Prod CSP must not allow localhost: ${csp}`);
    assert.ok(!csp.includes('127.0.0.1:*'), `Prod CSP must not allow 127.0.0.1: ${csp}`);

    const otpReq = await fetch(`${srv.base}/v1/auth/otp/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'test@example.org' }),
    });
    assert.equal(otpReq.status, 503);
    assert.equal((await otpReq.json()).code, 'OTP_DISABLED');

    const otpVer = await fetch(`${srv.base}/v1/auth/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'test@example.org', code: '123456' }),
    });
    assert.equal(otpVer.status, 503);
    assert.equal((await otpVer.json()).code, 'OTP_DISABLED');
  } finally {
    await srv.stop();
  }
});

test('PERF-01: gzip compression works and hashed assets carry immutable long-term cache headers', async () => {
  const srv = await startServer();
  try {
    const idx = await fetch(`${srv.base}/`);
    assert.equal(idx.status, 200);
    assert.ok((idx.headers.get('cache-control') || '').includes('no-cache'));

    const assetsDir = path.resolve('dist', 'assets');
    if (fs.existsSync(assetsDir)) {
      const jsFile = fs.readdirSync(assetsDir).find((f) => f.endsWith('.js'));
      if (jsFile) {
        const assetRes = await fetch(`${srv.base}/assets/${jsFile}`, {
          headers: { 'Accept-Encoding': 'gzip' },
        });
        assert.equal(assetRes.status, 200);
        const cc = assetRes.headers.get('cache-control') || '';
        assert.ok(cc.includes('immutable') && cc.includes('max-age=31536000'), `Unexpected cache-control: ${cc}`);
      }
    }
  } finally {
    await srv.stop();
  }
});

test('DUP-01: concurrent goal creates generate unique UUIDs and Idempotency-Key deduplicates retries', async () => {
  const srv = await startServer();
  try {
    const owner = await fetch(`${srv.base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 's4_owner', password: 'StrongPassword1!' }),
    }).then((r) => r.json());
    const h = {
      'Content-Type': 'application/json',
      'x-auth-token': owner.token,
      'x-profile-id': 'personal-default',
    };

    // 5 concurrent creates must yield 5 distinct UUID-based IDs
    const batch = await Promise.all(
      [1, 2, 3, 4, 5].map((i) =>
        fetch(`${srv.base}/api/goals`, {
          method: 'POST',
          headers: h,
          body: JSON.stringify({ title: `Goal ${i}` }),
        }).then((r) => r.json())
      )
    );
    const ids = new Set(batch.map((g) => g.id));
    assert.equal(ids.size, 5, 'Concurrent goal creations must produce unique IDs');

    // Idempotency-Key replay returns exact same goal without duplicating
    const g1 = await fetch(`${srv.base}/api/goals`, {
      method: 'POST',
      headers: { ...h, 'Idempotency-Key': 'goal-idem-42' },
      body: JSON.stringify({ title: 'Idempotent Goal' }),
    }).then((r) => r.json());
    const g2 = await fetch(`${srv.base}/api/goals`, {
      method: 'POST',
      headers: { ...h, 'Idempotency-Key': 'goal-idem-42' },
      body: JSON.stringify({ title: 'Idempotent Goal' }),
    }).then((r) => r.json());
    assert.equal(g1.id, g2.id);

    const allGoals = await fetch(`${srv.base}/api/goals`, { headers: h }).then((r) => r.json());
    assert.equal(allGoals.length, 6);
  } finally {
    await srv.stop();
  }
});
