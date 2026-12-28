import net from 'node:net';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

async function freePort() { return new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const a = s.address(); s.close(() => res(a.port)); }); s.on('error', rej); }); }

test('PROMPT 06: DEEP CARE 5-account RBAC matrix (Client A/B, Specialist A/B, Care Admin, Minors disabled, Revocation)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-p06-care-'));
  const dbPath = path.join(dir, 'dp.sqlite');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: {
      ...process.env,
      PORT: String(port),
      DEEP_PROFILE_DB_PATH: dbPath,
      DEEP_PROFILE_DEV_MODE: '1',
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
      return { status: r.status, json: await r.json().catch(() => null) };
    };

    const owner = await api('/api/auth/register', {}, 'POST', { username: 'care_owner', password: 'password123' });
    assert.equal(owner.status, 200);
    const ownerH = { 'x-auth-token': owner.json.token, 'x-profile-id': 'care-adult-default' };

    const admin = await api('/api/auth/register', ownerH, 'POST', { username: 'care_admin_u', password: 'password123', accountRole: 'care_admin' });
    const adminH = { 'x-auth-token': admin.json.token, 'x-profile-id': 'care-adult-default' };

    const specA = await api('/api/auth/register', ownerH, 'POST', { username: 'spec_a', password: 'password123', accountRole: 'specialist' });
    const specAH = { 'x-auth-token': specA.json.token, 'x-profile-id': 'care-adult-default' };

    const specB = await api('/api/auth/register', ownerH, 'POST', { username: 'spec_b', password: 'password123', accountRole: 'specialist' });
    const specBH = { 'x-auth-token': specB.json.token, 'x-profile-id': 'care-adult-default' };

    const clientB = await api('/api/auth/register', ownerH, 'POST', { username: 'client_b', password: 'password123' });
    const clientBH = { 'x-auth-token': clientB.json.token, 'x-profile-id': 'care-adult-default' };

    // 1. Care Admin MUST be denied clinical access (cases & internal notes)
    assert.equal((await api('/v2/care/cases', adminH)).status, 403);
    assert.equal((await api('/v2/care/cases', adminH, 'POST', { title: 'Blocked' })).status, 403);
    assert.equal((await api('/api/care/internal-notes', adminH)).status, 403);

    // 2. Specialists & unrelated Client B denied before delegation
    assert.equal((await api('/v2/care/cases', specAH)).status, 403);
    assert.equal((await api('/v2/care/cases', specBH)).status, 403);
    assert.equal((await api('/v2/care/cases', clientBH)).status, 403);

    // 3. Minors profile blocked when CARE_MINORS_ENABLED=false
    const minorRes = await api('/v2/care/cases', { ...ownerH, 'x-profile-id': 'care-demo-child' });
    assert.equal(minorRes.status, 403);

    // 4. Care Admin delegates ONLY Specialist A on care-adult-default
    const delRes = await api('/api/care/delegations', { 'x-auth-token': admin.json.token }, 'POST', {
      wardProfileId: 'care-adult-default',
      specialistAccountId: specA.json.status.accountId,
      purpose: 'Клиническое сопровождение взрослого клиента',
      allowedDataTypes: ['timeline', 'internal_notes'],
      expiresAt: new Date(Date.now() + 86400_000).toISOString(),
    });
    assert.equal(delRes.status, 201);
    const delId = delRes.json.id;

    // 5. Specialist A CAN create & read case; Specialist B & Care Admin remain DENIED
    const cCreate = await api('/v2/care/cases', specAH, 'POST', {
      title: 'Рабочий кейс A',
      observations: 'Спокойный тон',
      aiAssistedDraft: 'Предположение ИИ (не диагноз)',
      professionalConclusion: 'Наблюдение специалиста',
    });
    assert.equal(cCreate.status, 201);
    assert.equal(cCreate.json.aiDiagnosesAllowed, false);

    assert.equal((await api('/v2/care/cases', specAH)).status, 200);
    assert.equal((await api('/v2/care/cases', specBH)).status, 403);
    assert.equal((await api('/v2/care/cases', adminH)).status, 403);

    // 6. Revoke delegation -> Specialist A immediately loses access!
    const rev = await api(`/api/care/delegations/${delId}`, { 'x-auth-token': admin.json.token }, 'DELETE');
    assert.equal(rev.status, 200);
    assert.equal((await api('/v2/care/cases', specAH)).status, 403);
    assert.equal((await api('/v2/care/cases', specAH, 'POST', { title: 'After revoke' })).status, 403);
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
