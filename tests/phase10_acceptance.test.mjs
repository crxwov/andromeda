import { stopProcessAndRemoveDir } from './helpers/stopAndClean.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { migrateEcosystemV2, rollbackEcosystemV2 } from '../server/migrations/ecosystemV2.ts';
import { migratePhase10, rollbackPhase10 } from '../server/migrations/phase10.ts';
import { buildAstrocortexIndex, extractLocalNeighborhood, querySpatialViewport } from '../src/utils/astrocortexEngine.ts';

function freePort() {
  return 5300 + Math.floor(Math.random() * 500);
}

// Minimal valid 1x1 PNG with an embedded tEXt chunk (GPS/secret metadata)
function makePngWithTextChunk() {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4); // simplified test crc (stripper inspects chunk types)
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 2;
  const text = Buffer.from('Location\0SecretGPS:55.75,37.61', 'latin1');
  const idat = Buffer.from([0x78, 0x9c, 0x63, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('tEXt', text), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

test('Migration phase10_hardening: additive apply (4 tables), idempotency & lossless rollback', () => {
  const backupPath = path.resolve('server/backups/deep-profile-pre-phase10.sqlite');
  const useRealBackup = fs.existsSync(backupPath);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-p10-mig-'));
  const dbPath = path.join(dir, 'test.sqlite');
  const d = useRealBackup ? (fs.copyFileSync(backupPath, dbPath), new DatabaseSync(dbPath)) : new DatabaseSync(dbPath);
  try {
    if (!useRealBackup) {
      d.exec(`
        CREATE TABLE migration_history (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL, notes TEXT NOT NULL);
        CREATE TABLE legacy_canary (id TEXT PRIMARY KEY, val TEXT NOT NULL);
        INSERT INTO legacy_canary VALUES ('p10_c1', 'intact');
      `);
      assert.equal(migrateEcosystemV2(d).applied, true);
    }
    const before = d.prepare("SELECT count(*) AS c FROM sqlite_master WHERE type='table'").get().c;
    if (useRealBackup) assert.equal(before, 89);

    assert.equal(migratePhase10(d).applied, true);
    assert.equal(d.prepare("SELECT count(*) AS c FROM sqlite_master WHERE type='table'").get().c, before + 4);
    assert.equal(migratePhase10(d).applied, false);

    assert.equal(rollbackPhase10(d).rolledBack, true);
    assert.equal(d.prepare("SELECT count(*) AS c FROM sqlite_master WHERE type='table'").get().c, before);
    if (!useRealBackup) {
      assert.equal(d.prepare('SELECT val FROM legacy_canary WHERE id = ?').get('p10_c1')?.val, 'intact');
    }
    assert.equal(d.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  } finally {
    d.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
  }
});

test('Production mode blocks unauthenticated /v2/* requests (403 DEMO_MODE_DISABLED_IN_PRODUCTION)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-p10-prod-'));
  const dbPath = path.join(dir, 'prod.sqlite');
  const port = freePort();
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: { ...process.env, PORT: String(port), NODE_ENV: 'production', DEEP_PROFILE_DB_PATH: dbPath, DEEP_PROFILE_ALLOW_NEW_DB: '1', DISABLE_BG_WORKERS: '1', DEEP_PROFILE_DISABLE_RATE_LIMIT: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    let up = false;
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/api/health`);
        if (r.status === 200) { up = true; break; }
      } catch { /* wait */ }
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.equal(up, true);
    for (const p of ['/v2/twin', '/v2/knowledge/search', '/v2/memory', '/v2/agent/tasks']) {
      const r = await fetch(`http://127.0.0.1:${port}${p}`);
      assert.equal(r.status, 403, `prod must block ${p}`);
      const j = await r.json();
      assert.equal(j.code, 'DEMO_MODE_DISABLED_IN_PRODUCTION');
    }
  } finally {
    await stopProcessAndRemoveDir(proc, dir);
  }
});

test('Phase 10 Security Matrix & Integrated Journeys 1-7 + Real Multimodal Media Pipeline', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-p10-e2e-'));
  const dbPath = path.join(dir, 'deep-profile.sqlite');
  const port = freePort();
  const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: { ...process.env, PORT: String(port), DEEP_PROFILE_DB_PATH: dbPath, DEEP_PROFILE_DEV_MODE: '1', CARE_MINORS_ENABLED: 'false', DISABLE_BG_WORKERS: '1', DEEP_PROFILE_DISABLE_RATE_LIMIT: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const api = async (p, opts = {}) => {
    const r = await fetch(`${base}${p}`, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
    const ct = r.headers.get('content-type') || '';
    if (ct.startsWith('image/')) {
      return { status: r.status, buf: Buffer.from(await r.arrayBuffer()), ct };
    }
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* ignore */ }
    return { status: r.status, json, text };
  };

  try {
    let up = false;
    for (let i = 0; i < 40; i++) {
      try {
        if ((await api('/api/health')).status === 200) { up = true; break; }
      } catch { /* wait */ }
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.equal(up, true);

    const regA = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: 'a_p10', password: 'password123', displayName: 'Alice' }) });
    const aH = { 'x-auth-token': regA.json.token, 'x-profile-id': 'personal-default' };
    const regB = await api('/api/auth/register', { method: 'POST', headers: aH, body: JSON.stringify({ username: 'b_p10', password: 'password123', displayName: 'Bob' }) });
    const bH = { 'x-auth-token': regB.json.token, 'x-profile-id': regB.json.status.allowedProfileIds[0] };
    const regC = await api('/api/auth/register', { method: 'POST', headers: aH, body: JSON.stringify({ username: 'c_p10', password: 'password123', displayName: 'Charlie' }) });
    const cH = { 'x-auth-token': regC.json.token, 'x-profile-id': regC.json.status.allowedProfileIds[0] };
    const regAdmin = await api('/api/auth/register', { method: 'POST', headers: aH, body: JSON.stringify({ username: 'adm_p10', password: 'password123', accountRole: 'care_admin' }) });
    const regSpec = await api('/api/auth/register', { method: 'POST', headers: aH, body: JSON.stringify({ username: 'spc_p10', password: 'password123', accountRole: 'specialist' }) });

    // §4 Auth matrix: no token (401), invalid token (401), A accessing B's profile (403)
    assert.equal((await api('/v2/twin')).status, 401);
    assert.equal((await api('/v2/twin', { headers: { 'x-auth-token': 'invalid_token_xyz' } })).status, 401);
    assert.equal((await api('/v2/twin', { headers: { 'x-auth-token': regA.json.token, 'x-profile-id': regB.json.status.allowedProfileIds[0] } })).status, 403);
    assert.equal((await api('/v2/care/cases', { headers: { 'x-auth-token': regAdmin.json.token, 'x-profile-id': 'care-adult-default' } })).status, 403);
    assert.equal((await api('/v2/care/cases', { headers: { 'x-auth-token': regSpec.json.token, 'x-profile-id': 'care-adult-default' } })).status, 403);

    // Journey 1 — Digital Twin lifecycle + immutable dt_revisions + expiration
    const dt = await api('/v2/twin/dimensions', {
      method: 'POST',
      headers: aH,
      body: JSON.stringify({ modelKey: 'cognitive', title: 'Склонность к структуре', origin: 'ai', verificationStatus: 'USER_CONFIRMED', reviewAfter: '2020-01-01T00:00:00.000Z' }),
    });
    assert.equal(dt.json.verificationStatus, 'HYPOTHESIS');
    const expCheck = await api('/v2/twin/maintenance/expire', { method: 'POST', headers: aH });
    assert.ok(expCheck.json.expiredCount >= 1);
    await api(`/v2/twin/dimensions/${dt.json.id}`, { method: 'PATCH', headers: aH, body: JSON.stringify({ action: 'confirm' }) });
    await api(`/v2/twin/dimensions/${dt.json.id}`, { method: 'PATCH', headers: aH, body: JSON.stringify({ summary: 'Уточнено пользователем', changeReason: 'user_correction' }) });
    const revs = await api(`/v2/twin/dimensions/${dt.json.id}/revisions`, { headers: aH });
    assert.equal(revs.json.revisions.length, 3);
    assert.equal(revs.json.revisions[0].changeReason, 'user_correction');

    // Journey 5 — Deep Agent one-time approval binding (no replay, no cross-task reuse!)
    const t1 = await api('/v2/agent/tasks', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Задача 1', permissionLevel: 4, actionType: 'goal_create' }) });
    const t2 = await api('/v2/agent/tasks', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Задача 2', permissionLevel: 4, actionType: 'goal_create' }) });
    assert.equal((await api(`/v2/agent/tasks/${t1.json.id}/execute`, { method: 'POST', headers: aH, body: JSON.stringify({}) })).status, 403);
    const apr1 = await api(`/v2/agent/tasks/${t1.json.id}/approve`, { method: 'POST', headers: aH });
    assert.ok(apr1.json.approvalId && apr1.json.payloadSha256);
    // Cross-task substitution blocked!
    assert.equal((await api(`/v2/agent/tasks/${t2.json.id}/execute`, { method: 'POST', headers: aH, body: JSON.stringify({ approvalId: apr1.json.approvalId }) })).status, 403);
    // Legitimate execute succeeds once
    assert.equal((await api(`/v2/agent/tasks/${t1.json.id}/execute`, { method: 'POST', headers: aH, body: JSON.stringify({ approvalId: apr1.json.approvalId }) })).status, 200);
    // Replay blocked (409)!
    assert.equal((await api(`/v2/agent/tasks/${t1.json.id}/execute`, { method: 'POST', headers: aH, body: JSON.stringify({ approvalId: apr1.json.approvalId }) })).status, 409);

    // Journey 3 — DUO 2.0 edit invalidates prior approval + safe termination
    const inv = await api('/v1/pair-invites', { method: 'POST', headers: aH, body: JSON.stringify({ relationship_type: 'romance' }) });
    await api('/v1/pair-invites/accept', { method: 'POST', headers: bH, body: JSON.stringify({ token: inv.json.token }) });
    const conf = await api(`/v1/pair-invites/${inv.json.id}/confirm`, { method: 'POST', headers: aH });
    const pairId = conf.json.id;
    const init = await api(`/v2/duo/${pairId}/initiatives`, { method: 'POST', headers: aH, body: JSON.stringify({ kind: 'shared_scenario', title: 'План А', description: 'Версия 1' }) });
    await api(`/v2/duo/${pairId}/initiatives/${init.json.id}/consent`, { method: 'POST', headers: bH, body: JSON.stringify({ consent: true }) });
    const edited = await api(`/v2/duo/${pairId}/initiatives/${init.json.id}`, { method: 'PATCH', headers: aH, body: JSON.stringify({ description: 'Версия 2 после правки' }) });
    assert.equal(edited.json.partnerConsented, false);
    assert.equal(edited.json.approvalInvalidated, true);
    assert.equal((await api(`/v2/duo/${pairId}/initiatives`, { headers: cH })).status, 404);
    await api(`/v1/pairs/${pairId}`, { method: 'DELETE', headers: aH });
    assert.equal((await api(`/v2/duo/${pairId}/initiatives`, { headers: bH })).status, 404);

    // Journey 6 — BRIDGE 2.0 approve -> execute -> revoke
    const br = await api('/v2/bridge/transfers', { method: 'POST', headers: aH, body: JSON.stringify({ recipientScope: 'care', destinationSpace: 'CARE', purpose: 'Сессия', exactContentIds: [dt.json.id] }) });
    assert.equal((await api(`/v2/bridge/transfers/${br.json.id}/execute`, { method: 'POST', headers: aH })).status, 403);
    assert.equal((await api(`/v2/bridge/transfers/${br.json.id}/approve`, { method: 'POST', headers: aH })).status, 200);
    assert.equal((await api(`/v2/bridge/transfers/${br.json.id}/execute`, { method: 'POST', headers: aH })).status, 200);
    const rev = await api(`/v2/bridge/transfers/${br.json.id}/revoke`, { method: 'POST', headers: aH });
    assert.equal(rev.json.status, 'revoked');
    assert.ok(rev.json.limitation.length > 10);

    // §12 Real Multimodal Memory binary upload, EXIF/tEXt stripping, auth isolation & soft-delete 404
    const fakeUpload = await api('/v2/memory/upload', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Fake', mimeType: 'image/png', dataBase64: Buffer.from('not a png').toString('base64') }) });
    assert.equal(fakeUpload.status, 422);
    const realPng = makePngWithTextChunk();
    const upRes = await api('/v2/memory/upload', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Фото памяти', mimeType: 'image/png', dataBase64: realPng.toString('base64') }) });
    assert.equal(upRes.status, 201);
    assert.equal(upRes.json.exifStripped, true);
    assert.equal(upRes.json.aiProcessingConsent, false);
    const ownerImg = await api(`/v2/memory/${upRes.json.id}/media`, { headers: aH });
    assert.equal(ownerImg.status, 200);
    assert.equal(ownerImg.buf.includes(Buffer.from('SecretGPS')), false); // metadata gone!
    assert.equal((await api(`/v2/memory/${upRes.json.id}/media`, { headers: bH })).status, 404);
    await api(`/v2/memory/${upRes.json.id}`, { method: 'DELETE', headers: aH });
    assert.equal((await api(`/v2/memory/${upRes.json.id}/media`, { headers: aH })).status, 404);
  } finally {
    await stopProcessAndRemoveDir(proc, dir);
  }
});

test('Astrocortex 50,000-node scale benchmark', () => {
  const N = 50000;
  const nodes = Array.from({ length: N }, (_, i) => ({
    id: `n${i}`,
    nodeKind: 'star',
    title: `Node ${i}`,
    posX: (i % 250) * 20,
    posY: Math.floor(i / 250) * 20,
    posZ: 0,
  }));
  const edges = Array.from({ length: N }, (_, i) => ({
    id: `e${i}`,
    sourceId: `n${i}`,
    targetId: `n${(i + 1) % N}`,
    relationKind: 'related_to',
  }));
  const t0 = performance.now();
  const idx = buildAstrocortexIndex(nodes, edges);
  const t1 = performance.now();
  const culled = querySpatialViewport(idx, 0, 600, 0, 600);
  const t2 = performance.now();
  const bfs = extractLocalNeighborhood(idx, 'n0', 2);
  const t3 = performance.now();
  console.log(`ASTROCORTEX_BENCH_50000: index_ms=${(t1 - t0).toFixed(1)} cull_ms=${(t2 - t1).toFixed(1)} culled=${culled.length} bfs2_ms=${(t3 - t2).toFixed(1)} bfs2_nodes=${bfs.nodeIds.size}`);
  assert.ok(culled.length > 0 && bfs.nodeIds.size > 0);
});
