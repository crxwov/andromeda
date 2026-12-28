import net from 'node:net';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

async function freePort() { return new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const a = s.address(); s.close(() => res(a.port)); }); s.on('error', rej); }); }

test('PROMPT 05: DEEP DUO full 3-user lifecycle (invite -> confirm -> thread -> agreement invalidation -> outsider 404 -> end pair -> re-invite isolation)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-p05-duo-'));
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

    const regA = await api('/api/auth/register', {}, 'POST', { username: 'duo_a', password: 'password123' });
    const aH = { 'x-auth-token': regA.json.token, 'x-profile-id': 'personal-default' };
    const regB = await api('/api/auth/register', aH, 'POST', { username: 'duo_b', password: 'password123' });
    const bH = { 'x-auth-token': regB.json.token, 'x-profile-id': regB.json.status.allowedProfileIds[0] };
    const regC = await api('/api/auth/register', aH, 'POST', { username: 'duo_outsider', password: 'password123' });
    const cH = { 'x-auth-token': regC.json.token, 'x-profile-id': regC.json.status.allowedProfileIds[0] };

    // 1. Invite -> accept -> replay rejected -> confirm
    const inv = await api('/v1/pair-invites', aH, 'POST', { relationship_type: 'romance' });
    assert.equal(inv.status, 201);
    const invToken = inv.json.token;
    const invId = inv.json.id;
    assert.ok(invToken && invId);

    const acc = await api('/v1/pair-invites/accept', bH, 'POST', { token: invToken });
    assert.equal(acc.status, 200);
    const replay = await api('/v1/pair-invites/accept', cH, 'POST', { token: invToken });
    assert.ok(replay.status >= 400, `Replay invite should be rejected, got ${replay.status}`);

    const conf = await api(`/v1/pair-invites/${invId}/confirm`, aH, 'POST', {});
    assert.ok(conf.status === 200 || conf.status === 201, `Unexpected confirm status ${conf.status}`);
    const pairId = conf.json.pair_id || conf.json.id;
    assert.ok(pairId);

    // 2. Outsider C cannot read pair threads or initiatives (404/403)
    const cInit = await api(`/v2/duo/${pairId}/initiatives`, cH);
    assert.equal(cInit.status, 404);

    // 3. Thread & message creation (with Idempotency-Key + canonical `text` field)
    const thr = await api(`/v1/pairs/${pairId}/threads`, { ...aH, 'Idempotency-Key': 'p05-thr-1' }, 'POST', {
      title: 'Разговор о ритме',
      text: 'Как нам удобнее отдыхать в выходные',
    });
    assert.equal(thr.status, 201);
    const thrId = thr.json.id;
    const msgB = await api(`/v1/threads/${thrId}/messages`, { ...bH, 'Idempotency-Key': 'p05-msg-1' }, 'POST', {
      text: 'Мне помогает спокойное утро без планов.',
    });
    assert.equal(msgB.status, 201);
    const cThr = await api(`/v1/threads/${thrId}`, cH);
    assert.ok(cThr.status === 404 || cThr.status === 403);

    // 4. Shared future scenario stays redacted before consent; agreement edit invalidates approval
    const sc = await api(`/v2/duo/${pairId}/initiatives`, aH, 'POST', {
      kind: 'shared_scenario',
      title: 'План на лето',
      description: 'Секретный черновик А до согласия',
    });
    assert.equal(sc.status, 201);
    const bViewBefore = await api(`/v2/duo/${pairId}/initiatives`, bH);
    assert.ok(bViewBefore.json.items.find((i) => i.id === sc.json.id).description.includes('Ожидает отдельного согласия'));

    const agr = await api(`/v2/duo/${pairId}/initiatives`, aH, 'POST', {
      kind: 'agreement',
      title: 'Вечерняя пауза',
      agreementTerms: 'Не решать споры после 23:00',
    });
    assert.equal(agr.status, 201);
    // Proposer cannot self-consent
    assert.equal((await api(`/v2/duo/${pairId}/initiatives/${agr.json.id}/consent`, aH, 'POST', { consent: true })).status, 409);
    // Partner B consents
    const bCons = await api(`/v2/duo/${pairId}/initiatives/${agr.json.id}/consent`, bH, 'POST', { consent: true });
    assert.equal(bCons.status, 200);
    assert.equal(bCons.json.status, 'mutually_agreed');
    // Author A edits -> approval INVALIDATED!
    const edit = await api(`/v2/duo/${pairId}/initiatives/${agr.json.id}`, aH, 'PATCH', {
      agreementTerms: 'Не решать споры после 22:00',
    });
    assert.equal(edit.status, 200);
    assert.equal(edit.json.approvalInvalidated, true);
    assert.equal(edit.json.partnerConsented, false);
    assert.equal(edit.json.status, 'proposed');
    // Re-approve -> terminate
    assert.equal((await api(`/v2/duo/${pairId}/initiatives/${agr.json.id}/consent`, bH, 'POST', { consent: true })).status, 200);
    const term = await api(`/v2/duo/${pairId}/initiatives/${agr.json.id}`, bH, 'DELETE');
    assert.equal(term.status, 200);
    assert.equal(term.json.status, 'terminated');

    // 5. End pair -> old access revoked -> new invite creates fresh isolated pair
    const delPair = await api(`/v1/pairs/${pairId}`, aH, 'DELETE');
    assert.ok(delPair.status === 200 || delPair.status === 202);
    assert.equal((await api(`/v2/duo/${pairId}/initiatives`, bH)).status, 404);
    assert.ok((await api(`/v1/threads/${thrId}`, bH)).status >= 400);

    const inv2 = await api('/v1/pair-invites', aH, 'POST', { relationship_type: 'friendship' });
    assert.equal(inv2.status, 201);
    const acc2 = await api('/v1/pair-invites/accept', bH, 'POST', { token: inv2.json.token });
    assert.equal(acc2.status, 200);
    const conf2 = await api(`/v1/pair-invites/${inv2.json.id}/confirm`, aH, 'POST', {});
    assert.ok(conf2.status === 200 || conf2.status === 201, `Unexpected confirm2 status ${conf2.status}`);
    const pair2Id = conf2.json.pair_id || conf2.json.id;
    assert.notEqual(pair2Id, pairId);
    const newList = await api(`/v2/duo/${pair2Id}/initiatives`, aH);
    assert.equal(newList.status, 200);
    assert.equal(newList.json.items.length, 0, 'New pair must NOT auto-restore old shared history');
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
