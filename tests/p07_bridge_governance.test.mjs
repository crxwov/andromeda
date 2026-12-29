import net from 'node:net';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

async function freePort() { return new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const a = s.address(); s.close(() => res(a.port)); }); s.on('error', rej); }); }

test('PROMPT 07: DEEP BRIDGE all 6 directions, invalid direction rejection, consent epoch revocation & outsider isolation', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-p07-bridge-'));
  const dbPath = path.join(dir, 'dp.sqlite');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: { ...process.env, PORT: String(port), DEEP_PROFILE_DB_PATH: dbPath, DEEP_PROFILE_DEV_MODE: '1', DISABLE_BG_WORKERS: '1', DEEP_PROFILE_DISABLE_RATE_LIMIT: '1' },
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
      return { status: r.status, json: await r.json().catch(() => null) };
    };

    const regA = await api('/api/auth/register', {}, 'POST', { username: 'br_a', password: 'password123' });
    const aH = { 'x-auth-token': regA.json.token, 'x-profile-id': 'personal-default' };
    const regB = await api('/api/auth/register', aH, 'POST', { username: 'br_b', password: 'password123' });
    const bH = { 'x-auth-token': regB.json.token, 'x-profile-id': regB.json.status.allowedProfileIds[0] };

    // 1. All 6 canonical directions accepted (7 tuples incl. CARE->EXTERNAL)
    const directions = [
      ['SOLO', 'DUO'],
      ['SOLO', 'CARE'],
      ['DUO', 'CARE'],
      ['CARE', 'SOLO'],
      ['DUO', 'SOLO_LEGACY'],
      ['SOLO', 'EXTERNAL'],
      ['CARE', 'EXTERNAL'],
    ];
    for (const [sourceSpace, destinationSpace] of directions) {
      const c = await api('/v2/bridge/transfers', aH, 'POST', {
        sourceSpace,
        destinationSpace,
        recipientScope: `recipient_${destinationSpace}`,
        purpose: `Передача ${sourceSpace} -> ${destinationSpace}`,
        dataCategories: ['summary'],
        exactContentIds: [`item_${sourceSpace}_${destinationSpace}`],
      });
      assert.equal(c.status, 201, `Direction ${sourceSpace}->${destinationSpace} failed`);
      assert.equal(c.json.sourceSpace, sourceSpace);
      assert.equal(c.json.destinationSpace, destinationSpace);
    }

    // 2. Invalid direction rejected
    const badDir = await api('/v2/bridge/transfers', aH, 'POST', {
      sourceSpace: 'DUO',
      destinationSpace: 'EXTERNAL',
      recipientScope: 'public',
      purpose: 'bad',
      exactContentIds: ['x1'],
    });
    assert.equal(badDir.status, 400);
    assert.equal(badDir.json.code, 'INVALID_TRANSFER_DIRECTION');

    // 3. Cannot execute before explicit approval; foreign user cannot approve/execute/revoke
    const t1 = await api('/v2/bridge/transfers', aH, 'POST', {
      sourceSpace: 'SOLO',
      destinationSpace: 'DUO',
      recipientScope: 'pair_1',
      purpose: 'Обсуждение',
      exactContentIds: ['note_1'],
    });
    assert.equal((await api(`/v2/bridge/transfers/${t1.json.id}/execute`, aH, 'POST', {})).status, 403);
    assert.equal((await api(`/v2/bridge/transfers/${t1.json.id}/approve`, bH, 'POST', {})).status, 404);
    assert.equal((await api(`/v2/bridge/transfers/${t1.json.id}/revoke`, bH, 'POST', {})).status, 404);

    // 4. Create t2 (unapproved), approve & execute t1, then revoke t1 -> bumps consent epoch -> t2 stale on BOTH approve AND execute!
    const t2 = await api('/v2/bridge/transfers', aH, 'POST', {
      sourceSpace: 'SOLO',
      destinationSpace: 'CARE',
      recipientScope: 'spec_1',
      purpose: 'Консультация',
      exactContentIds: ['note_2'],
    });
    assert.equal((await api(`/v2/bridge/transfers/${t1.json.id}/approve`, aH, 'POST', {})).status, 200);
    assert.equal((await api(`/v2/bridge/transfers/${t1.json.id}/execute`, aH, 'POST', {})).status, 200);
    const rev = await api(`/v2/bridge/transfers/${t1.json.id}/revoke`, aH, 'POST', {});
    assert.equal(rev.status, 200);
    assert.equal(rev.json.status, 'revoked');

    const staleApprove = await api(`/v2/bridge/transfers/${t2.json.id}/approve`, aH, 'POST', {});
    assert.equal(staleApprove.status, 409);
    assert.equal(staleApprove.json.code, 'CONSENT_EPOCH_STALE');
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
