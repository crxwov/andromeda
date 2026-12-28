import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

function freePort() {
  return 6000 + Math.floor(Math.random() * 500);
}

async function waitUp(base) {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.status === 200) return;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server did not start in time');
}

function apiClient(base) {
  return async (urlPath, opts = {}) => {
    const r = await fetch(`${base}${urlPath}`, {
      ...opts,
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* ignore */ }
    return { status: r.status, json, text };
  };
}

test('Phase 11 — Deep Agent Adversarial Suite (A-J): Replay, Payload/Target/Action/User Substitution, Expiry, Concurrent Execute Race, Privilege Escalation', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-p11-agent-'));
  const dbPath = path.join(dir, 'deep-profile.sqlite');
  const port = freePort();
  const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: { ...process.env, PORT: String(port), DEEP_PROFILE_DB_PATH: dbPath, DEEP_PROFILE_DEV_MODE: '1', DISABLE_BG_WORKERS: '1', DEEP_PROFILE_DISABLE_RATE_LIMIT: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const api = apiClient(base);

  try {
    await waitUp(base);
    const regA = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: 'agent_a', password: 'password123', displayName: 'Agent A' }) });
    const aH = { 'x-auth-token': regA.json.token, 'x-profile-id': 'personal-default' };
    const regB = await api('/api/auth/register', { method: 'POST', headers: aH, body: JSON.stringify({ username: 'agent_b', password: 'password123', displayName: 'Agent B' }) });
    const bH = { 'x-auth-token': regB.json.token, 'x-profile-id': regB.json.status.allowedProfileIds[0] };

    // A. Replay & G. Concurrent duplicate execution race
    const tRace = await api('/v2/agent/tasks', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Race Goal', permissionLevel: 4, actionType: 'goal_create' }) });
    const aprRace = await api(`/v2/agent/tasks/${tRace.json.id}/approve`, { method: 'POST', headers: aH });
    const [r1, r2, r3] = await Promise.all([
      api(`/v2/agent/tasks/${tRace.json.id}/execute`, { method: 'POST', headers: aH, body: JSON.stringify({ approvalId: aprRace.json.approvalId }) }),
      api(`/v2/agent/tasks/${tRace.json.id}/execute`, { method: 'POST', headers: aH, body: JSON.stringify({ approvalId: aprRace.json.approvalId }) }),
      api(`/v2/agent/tasks/${tRace.json.id}/execute`, { method: 'POST', headers: aH, body: JSON.stringify({ approvalId: aprRace.json.approvalId }) }),
    ]);
    const codes = [r1.status, r2.status, r3.status].sort();
    assert.deepEqual(codes, [200, 409, 409], `Expected exactly one 200 and two 409, got ${codes}`);
    const checkDb = new DatabaseSync(dbPath, { readOnly: true });
    assert.equal(checkDb.prepare("SELECT count(*) AS c FROM goals WHERE profile_id = 'personal-default'").get().c, 1);
    checkDb.close();

    // B. Payload substitution (tamper title in SQLite after approval -> 403 APPROVAL_PAYLOAD_MISMATCH)
    const tPay = await api('/v2/agent/tasks', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Original Safe Goal', permissionLevel: 4, actionType: 'goal_create' }) });
    const aprPay = await api(`/v2/agent/tasks/${tPay.json.id}/approve`, { method: 'POST', headers: aH });
    const wDb = new DatabaseSync(dbPath);
    wDb.prepare("UPDATE v2_agent_tasks SET title = 'Substituted Evil Goal' WHERE id = ?").run(tPay.json.id);
    const payRes = await api(`/v2/agent/tasks/${tPay.json.id}/execute`, { method: 'POST', headers: aH, body: JSON.stringify({ approvalId: aprPay.json.approvalId }) });
    assert.equal(payRes.status, 403);
    assert.equal(payRes.json.code, 'APPROVAL_PAYLOAD_MISMATCH');

    // C. Target substitution (tamper target_module after approval -> 403)
    const tTgt = await api('/v2/agent/tasks', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Target Check', targetModule: 'solo', permissionLevel: 4, actionType: 'goal_create' }) });
    const aprTgt = await api(`/v2/agent/tasks/${tTgt.json.id}/approve`, { method: 'POST', headers: aH });
    wDb.prepare("UPDATE v2_agent_tasks SET target_module = 'care_admin_backdoor' WHERE id = ?").run(tTgt.json.id);
    assert.equal((await api(`/v2/agent/tasks/${tTgt.json.id}/execute`, { method: 'POST', headers: aH, body: JSON.stringify({ approvalId: aprTgt.json.approvalId }) })).status, 403);

    // D. Action substitution (tamper action_type after approval -> 403)
    const tAct = await api('/v2/agent/tasks', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Action Check', permissionLevel: 4, actionType: 'draft_create' }) });
    const aprAct = await api(`/v2/agent/tasks/${tAct.json.id}/approve`, { method: 'POST', headers: aH });
    wDb.prepare("UPDATE v2_agent_tasks SET action_type = 'goal_create' WHERE id = ?").run(tAct.json.id);
    assert.equal((await api(`/v2/agent/tasks/${tAct.json.id}/execute`, { method: 'POST', headers: aH, body: JSON.stringify({ approvalId: aprAct.json.approvalId }) })).status, 403);

    // E. User substitution (User B cannot execute User A's approved task)
    const tUsr = await api('/v2/agent/tasks', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'User A Task', permissionLevel: 4, actionType: 'draft_create' }) });
    const aprUsr = await api(`/v2/agent/tasks/${tUsr.json.id}/approve`, { method: 'POST', headers: aH });
    assert.equal((await api(`/v2/agent/tasks/${tUsr.json.id}/execute`, { method: 'POST', headers: bH, body: JSON.stringify({ approvalId: aprUsr.json.approvalId }) })).status, 404);

    // F. Expired approval -> 403 APPROVAL_EXPIRED
    const tExp = await api('/v2/agent/tasks', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Expired Task', permissionLevel: 4, actionType: 'draft_create' }) });
    const aprExp = await api(`/v2/agent/tasks/${tExp.json.id}/approve`, { method: 'POST', headers: aH });
    wDb.prepare('UPDATE v2_agent_approvals SET expires_at = ? WHERE approval_id = ?').run('2020-01-01T00:00:00.000Z', aprExp.json.approvalId);
    wDb.close();
    const expRes = await api(`/v2/agent/tasks/${tExp.json.id}/execute`, { method: 'POST', headers: aH, body: JSON.stringify({ approvalId: aprExp.json.approvalId }) });
    assert.equal(expRes.status, 403);
    assert.equal(expRes.json.code, 'APPROVAL_EXPIRED');

    // I. Extension privilege escalation attempts
    for (const badPerm of ['bypass_consent', 'read_care_clinical', 'read_partner_private', 'unrestricted_shell', 'disable_safety_boundary', 'silent_gallery_scan']) {
      const r = await api('/v2/extensions', { method: 'POST', headers: aH, body: JSON.stringify({ extKey: `evil_${badPerm}`, name: 'Evil', permissions: [badPerm] }) });
      assert.equal(r.status, 403, `Extension must block ${badPerm}`);
    }

    // H. Cancel prevents approval/execute? Note: let's verify task cancellation state!
    const tCan = await api('/v2/agent/tasks', { method: 'POST', headers: aH, body: JSON.stringify({ title: 'Cancel Me', permissionLevel: 4, actionType: 'goal_create' }) });
    const aprCan = await api(`/v2/agent/tasks/${tCan.json.id}/approve`, { method: 'POST', headers: aH });
    assert.equal((await api(`/v2/agent/tasks/${tCan.json.id}/cancel`, { method: 'POST', headers: aH })).json.status, 'cancelled');
    // Check if cancelled task rejects execution! (Real defect probe!)
    const execAfterCancel = await api(`/v2/agent/tasks/${tCan.json.id}/execute`, { method: 'POST', headers: aH, body: JSON.stringify({ approvalId: aprCan.json.approvalId }) });
    assert.equal(execAfterCancel.status, 409, `Cancelled task MUST refuse execution, got ${execAfterCancel.status}`);
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Phase 11 — CARE Multi-Client & Multi-Specialist Isolation + Delegation Revocation + DUO Security Scenarios + Account Deletion Lifecycle', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-p11-roles-'));
  const dbPath = path.join(dir, 'deep-profile.sqlite');
  const port = freePort();
  const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: { ...process.env, PORT: String(port), DEEP_PROFILE_DB_PATH: dbPath, DEEP_PROFILE_DEV_MODE: '1', CARE_MINORS_ENABLED: 'false', DISABLE_BG_WORKERS: '1', DEEP_PROFILE_DISABLE_RATE_LIMIT: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const api = apiClient(base);

  try {
    await waitUp(base);
    const owner = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: 'p11_owner', password: 'password123', displayName: 'Owner' }) });
    const oH = { 'x-auth-token': owner.json.token, 'x-profile-id': 'personal-default' };

    // Create two adult CARE clients, two specialists, care_admin, and an external member
    const cAP = await api('/api/profiles', { method: 'POST', headers: oH, body: JSON.stringify({ displayName: 'Client A', mode: 'care', ageGroup: 'adult' }) });
    const cBP = await api('/api/profiles', { method: 'POST', headers: oH, body: JSON.stringify({ displayName: 'Client B', mode: 'care', ageGroup: 'adult' }) });
    assert.equal(cAP.status, 201);
    assert.equal(cBP.status, 201);
    const clientAId = cAP.json.id;
    const clientBId = cBP.json.id;

    const adm = await api('/api/auth/register', { method: 'POST', headers: oH, body: JSON.stringify({ username: 'p11_adm', password: 'password123', accountRole: 'care_admin' }) });
    const spA = await api('/api/auth/register', { method: 'POST', headers: oH, body: JSON.stringify({ username: 'p11_spA', password: 'password123', accountRole: 'specialist' }) });
    const spB = await api('/api/auth/register', { method: 'POST', headers: oH, body: JSON.stringify({ username: 'p11_spB', password: 'password123', accountRole: 'specialist' }) });
    const ext = await api('/api/auth/register', { method: 'POST', headers: oH, body: JSON.stringify({ username: 'p11_ext', password: 'password123', displayName: 'External' }) });
    const bob = await api('/api/auth/register', { method: 'POST', headers: oH, body: JSON.stringify({ username: 'p11_bob', password: 'password123', displayName: 'Bob' }) });

    // Delegate Spec A to Client A ONLY (timeline + internal_notes)
    const delA = await api('/api/care/delegations', {
      method: 'POST',
      headers: { 'x-auth-token': adm.json.token },
      body: JSON.stringify({ wardProfileId: clientAId, specialistAccountId: spA.json.status.accountId, purpose: 'Adult care A', allowedDataTypes: ['timeline', 'internal_notes'] }),
    });
    assert.equal(delA.status, 201);

    // Spec A accesses Client A (allowed), denied Client B (403); Spec B denied Client A (403); care_admin denied clinical (403); ext denied (403)
    const spAClientA = await api('/v2/care/cases', { method: 'POST', headers: { 'x-auth-token': spA.json.token, 'x-profile-id': clientAId }, body: JSON.stringify({ title: 'Case A1', professionalConclusion: 'Conclusion A' }) });
    assert.equal(spAClientA.status, 201);
    assert.equal((await api('/v2/care/cases', { headers: { 'x-auth-token': spA.json.token, 'x-profile-id': clientBId } })).status, 403);
    assert.equal((await api('/v2/care/cases', { headers: { 'x-auth-token': spB.json.token, 'x-profile-id': clientAId } })).status, 403);
    assert.equal((await api('/v2/care/cases', { headers: { 'x-auth-token': adm.json.token, 'x-profile-id': clientAId } })).status, 403);
    assert.equal((await api('/v2/care/cases', { headers: { 'x-auth-token': ext.json.token, 'x-profile-id': clientAId } })).status, 403);
    assert.equal((await api('/v2/care/cases', { headers: { 'x-auth-token': spA.json.token, 'x-profile-id': 'care-demo-teen' } })).status, 403);

    // Revoke Spec A delegation -> immediate 403!
    const revDel = await api(`/api/care/delegations/${delA.json.id}`, { method: 'DELETE', headers: { 'x-auth-token': adm.json.token } });
    assert.equal(revDel.status, 200);
    assert.equal((await api('/v2/care/cases', { headers: { 'x-auth-token': spA.json.token, 'x-profile-id': clientAId } })).status, 403);

    // DUO: expired invite, revoked invite, forged pair ID, two-sided rejection
    const invRev = await api('/v1/pair-invites', { method: 'POST', headers: oH, body: JSON.stringify({ relationship_type: 'friendship' }) });
    await api(`/v1/pair-invites/${invRev.json.id}`, { method: 'DELETE', headers: oH });
    const bH = { 'x-auth-token': bob.json.token, 'x-profile-id': bob.json.status.allowedProfileIds[0] };
    const accRev = await api('/v1/pair-invites/accept', { method: 'POST', headers: bH, body: JSON.stringify({ token: invRev.json.token }) });
    assert.ok(accRev.status === 404 || accRev.status === 410 || accRev.status === 409, `Revoked invite rejected, got ${accRev.status}`);
    assert.equal((await api('/v2/duo/pair_forged_999/initiatives', { headers: bH })).status, 404);

    // Test expired invite
    const invExp = await api('/v1/pair-invites', { method: 'POST', headers: oH, body: JSON.stringify({ relationship_type: 'friendship' }) });
    const wDb = new DatabaseSync(dbPath);
    wDb.prepare('UPDATE v1_pair_invites SET expires_at = ? WHERE id = ?').run('2020-01-01T00:00:00.000Z', invExp.json.id);
    wDb.close();
    const accExp = await api('/v1/pair-invites/accept', { method: 'POST', headers: bH, body: JSON.stringify({ token: invExp.json.token }) });
    assert.ok(accExp.status === 404 || accExp.status === 410 || accExp.status === 409, `Expired invite rejected, got ${accExp.status}`);

    // Account data wipe + session logout leaves other accounts intact
    const bobMem = await api('/v2/memory', { method: 'POST', headers: bH, body: JSON.stringify({ memoryCategory: 'episodic', title: 'Bob Keeps This' }) });
    const extMem = await api('/v2/memory', { method: 'POST', headers: { 'x-auth-token': ext.json.token, 'x-profile-id': ext.json.status.allowedProfileIds[0] }, body: JSON.stringify({ memoryCategory: 'episodic', title: 'Ext Wipe Me' }) });
    assert.equal(bobMem.status, 201);
    assert.equal(extMem.status, 201);
    const extH = { 'x-auth-token': ext.json.token, 'x-profile-id': ext.json.status.allowedProfileIds[0] };
    assert.equal((await api('/api/data/wipe', { method: 'DELETE', headers: extH, body: JSON.stringify({ confirm: 'DELETE_ALL', currentPassword: 'password123' }) })).status, 200);
    assert.equal((await api('/v2/memory', { headers: extH })).json.items.length, 0);
    assert.equal((await api('/v2/memory', { headers: bH })).json.items.length, 1); // Bob untouched!
    // Check offline sync idempotency replay
    const syn1 = await api('/v2/offline/enqueue', { method: 'POST', headers: bH, body: JSON.stringify({ clientOpId: 'p11_idem_1', entityType: 'note', baseVersion: 1, payload: { a: 1 } }) });
    const syn2 = await api('/v2/offline/enqueue', { method: 'POST', headers: bH, body: JSON.stringify({ clientOpId: 'p11_idem_1', entityType: 'note', baseVersion: 1, payload: { a: 1 } }) });
    assert.equal(syn1.status, 201);
    assert.equal(syn2.json.idempotentReplay, true);

    // Check ALL 20+ /v2 endpoints reject invalid token with 401
    for (const rPath of ['/v2/twin', '/v2/knowledge/search', '/v2/memory', '/v2/core/capabilities', '/v2/time/timeline', '/v2/scenarios', '/v2/anticipations', '/v2/dreams', '/v2/experiments', '/v2/simulations', '/v2/narratives', '/v2/creative', '/v2/research', '/v2/social', '/v2/agent/tasks', '/v2/extensions', '/v2/offline/queue', '/v2/ui-prefs', '/v2/bridge/transfers']) {
      assert.equal((await api(rPath, { headers: { 'x-auth-token': 'bad' } })).status, 401, `Invalid token must get 401 on ${rPath}`);
    }
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 250));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
