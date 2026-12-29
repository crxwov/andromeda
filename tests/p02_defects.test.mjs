import net from 'node:net';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

async function freePort() { return new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const a = s.address(); s.close(() => res(a.port)); }); s.on('error', rej); }); }

test('PROMPT 02 Regression — DEF-P01-02 (JSON 404 for unknown API paths) & DEF-P01-06 (owner-scoped DELETE across all v2 modules)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-p02-'));
  const dbPath = path.join(dir, 'dp.sqlite');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: { ...process.env, PORT: String(port), DEEP_PROFILE_DB_PATH: dbPath, DEEP_PROFILE_DEV_MODE: '1', DISABLE_BG_WORKERS: '1', DEEP_PROFILE_DISABLE_RATE_LIMIT: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    for (let i = 0; i < 50; i++) {
      try { if ((await fetch(`${base}/api/health`)).status === 200) break; } catch { /* wait */ }
      await new Promise((r) => setTimeout(r, 150));
    }
    const api = async (p, opts = {}) => {
      const r = await fetch(`${base}${p}`, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
      return { status: r.status, ct: r.headers.get('content-type') || '', json: await r.json().catch(() => null) };
    };
    const regA = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: 'p02_a', password: 'password123' }) });
    const aH = { 'x-auth-token': regA.json.token, 'x-profile-id': 'personal-default' };
    const regB = await api('/api/auth/register', { method: 'POST', headers: aH, body: JSON.stringify({ username: 'p02_b', password: 'password123' }) });
    const bH = { 'x-auth-token': regB.json.token, 'x-profile-id': regB.json.status.allowedProfileIds[0] };

    // DEF-P01-02: Unknown /api/*, /v1/*, /v2/* MUST return JSON 404 (not index.html 200!)
    for (const badPath of ['/api/nonexistent-xyz', '/v1/nonexistent-xyz', '/v2/nonexistent-xyz']) {
      const res = await api(badPath, { headers: aH });
      assert.equal(res.status, 404, `Expected 404 for ${badPath}, got ${res.status}`);
      assert.ok(res.ct.includes('application/json'), `Expected JSON for ${badPath}, got ${res.ct}`);
      assert.equal(res.json.code, 'ROUTE_NOT_FOUND');
    }

    // DEF-P01-06: Owner-scoped DELETE on all 8 newly added v2 DELETE routes (foreign user gets 404!)
    const endpoints = [
      ['/v2/scenarios', { title: 'Del Scenario' }],
      ['/v2/anticipations', { title: 'Del Anticipation' }],
      ['/v2/dreams', { title: 'Del Dream' }],
      ['/v2/experiments', { title: 'Del Experiment' }],
      ['/v2/simulations', { title: 'Del Simulation', includedDomains: ['resources'] }],
      ['/v2/narratives', { title: 'Del Narrative' }],
      ['/v2/creative', { title: 'Del Creative' }],
      ['/v2/research', { title: 'Del Research' }],
    ];
    for (const [ep, body] of endpoints) {
      const created = await api(ep, { method: 'POST', headers: aH, body: JSON.stringify(body) });
      assert.equal(created.status, 201, `POST ${ep} failed`);
      const foreignDel = await api(`${ep}/${created.json.id}`, { method: 'DELETE', headers: bH });
      assert.equal(foreignDel.status, 404, `Foreign DELETE ${ep} must return 404`);
      const ownerDel = await api(`${ep}/${created.json.id}`, { method: 'DELETE', headers: aH });
      assert.equal(ownerDel.status, 200, `Owner DELETE ${ep} failed`);
      assert.equal(ownerDel.json.deleted, true);
      assert.equal((await api(`${ep}/${created.json.id}`, { method: 'DELETE', headers: aH })).status, 404);
    }
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
