import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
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
  throw new Error('Server failed to start: ' + url);
}

test('Phase 2 Integrity & Perf: antinomy cleanup on hard-delete, safe restore edges, goal delete clears calendar goal_id, hot indexes present', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-phase2-int-'));
  const dbPath = path.join(tmpDir, 'p2.sqlite');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const setupToken = 'st_' + crypto.randomBytes(8).toString('hex');

  const srv = spawn(
    process.execPath,
    [path.join(ROOT, 'node_modules/tsx/dist/cli.mjs'), path.join(ROOT, 'server/index.ts')],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        PORT: String(port),
        HOST: '127.0.0.1',
        DEEP_PROFILE_DB_PATH: dbPath,
        DEEP_PROFILE_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
        DEEP_PROFILE_ALLOW_NEW_DB: '1',
        DEEP_PROFILE_PRODUCTION: '1',
        DEEP_PROFILE_DEV_MODE: '0',
        DEEP_PROFILE_SETUP_TOKEN: setupToken,
        DEEP_PROFILE_DISABLE_RATE_LIMIT: '1',
        CARE_MINORS_ENABLED: 'false',
        DISABLE_BG_WORKERS: '1',
      },
      stdio: 'pipe',
    }
  );

  const call = async (url, { method = 'GET', token, pid, body } = {}) => {
    const headers = {};
    if (token) headers['x-auth-token'] = token;
    if (pid) headers['x-profile-id'] = pid;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(`${base}${url}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, json: await r.json().catch(() => null) };
  };

  try {
    await waitHealth(`${base}/api/health`);
    const owner = await call('/api/auth/register', {
      method: 'POST',
      body: { username: 'p2_owner', password: 'StrongPassword1!', setupToken },
    });
    assert.equal(owner.status, 200);
    const token = owner.json.token;
    const pid = owner.json.status.allowedProfileIds[0];

    // 1. Verify hot SQLite indexes exist
    const ro = new DatabaseSync(dbPath, { readOnly: true });
    const indexes = ro
      .prepare("SELECT name FROM sqlite_master WHERE type='index'")
      .all()
      .map((r) => r.name);
    ro.close();
    for (const expectedIdx of [
      'idx_audit_logs_profile_created',
      'idx_ai_conversations_profile_updated',
      'idx_ai_messages_profile_conv_created',
      'idx_goals_profile_updated',
      'idx_calendar_events_profile_date',
      'idx_state_checkins_profile_date',
    ]) {
      assert.ok(indexes.includes(expectedIdx), `Missing SQLite index ${expectedIdx}`);
    }

    // 2. Universe node archive + restore must NOT resurrect edges pointing to still-archived nodes
    const nA = await call('/api/universe/nodes', { method: 'POST', token, pid, body: { title: 'A', kind: 'star', domain: 'values' } });
    const nB = await call('/api/universe/nodes', { method: 'POST', token, pid, body: { title: 'B', kind: 'star', domain: 'growth' } });
    assert.equal(nA.status, 201);
    assert.equal(nB.status, 201);
    const edge = await call('/api/universe/edges', {
      method: 'POST', token, pid,
      body: { sourceId: nA.json.id, targetId: nB.json.id, relationKind: 'supports' },
    });
    assert.ok(edge.status === 200 || edge.status === 201);

    await call(`/api/universe/nodes/${nA.json.id}`, { method: 'DELETE', token, pid });
    await call(`/api/universe/nodes/${nB.json.id}`, { method: 'DELETE', token, pid });
    await call(`/api/universe/nodes/${nA.json.id}/restore`, { method: 'POST', token, pid });

    const ro2 = new DatabaseSync(dbPath, { readOnly: true });
    const edgeWhileBArchived = ro2.prepare('SELECT archived FROM universe_edges WHERE id = ?').get(edge.json.id);
    assert.equal(edgeWhileBArchived.archived, 1, 'Edge must stay archived while node B is still archived');
    ro2.close();

    // Restoring node B brings the edge back cleanly
    await call(`/api/universe/nodes/${nB.json.id}/restore`, { method: 'POST', token, pid });
    const ro3 = new DatabaseSync(dbPath, { readOnly: true });
    const edgeBothRestored = ro3.prepare('SELECT archived FROM universe_edges WHERE id = ?').get(edge.json.id);
    assert.equal(edgeBothRestored.archived, 0, 'Edge must restore once both nodes are unarchived');
    ro3.close();

    // 3. Hard-deleting a Universe node must NULL out pole_a_node_id / pole_b_node_id in universe_antinomies
    const wdb = new DatabaseSync(dbPath);
    const now = new Date().toISOString();
    wdb.prepare(
      'INSERT INTO universe_antinomies (id, profile_id, antinomy_type, pole_a_node_id, pole_b_node_id, status, archived, payload_enc, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)'
    ).run('anti_test_1', pid, 'autonomy_vs_closeness', nA.json.id, nB.json.id, 'exploring', '{}', now, now);
    wdb.close();

    const hardDelA = await call(`/api/universe/nodes/${nA.json.id}?hard=true`, { method: 'DELETE', token, pid });
    assert.equal(hardDelA.status, 200);
    const ro4 = new DatabaseSync(dbPath, { readOnly: true });
    const antiRow = ro4.prepare('SELECT pole_a_node_id, pole_b_node_id FROM universe_antinomies WHERE id = ?').get('anti_test_1');
    const orphanEdgeCount = ro4.prepare('SELECT COUNT(*) AS c FROM universe_edges WHERE source_id = ? OR target_id = ?').get(nA.json.id, nA.json.id).c;
    ro4.close();
    assert.equal(antiRow.pole_a_node_id, null, 'Hard-delete must clear dangling pole_a_node_id');
    assert.equal(antiRow.pole_b_node_id, nB.json.id, 'Surviving pole_b_node_id must stay intact');
    assert.equal(orphanEdgeCount, 0, 'Hard-delete must remove all incident edges');

    // 4. Deleting a Goal must clear dangling calendar_events.goal_id
    const goal = await call('/api/goals', { method: 'POST', token, pid, body: { title: 'Test Goal', category: 'Сон' } });
    assert.ok(goal.status === 200 || goal.status === 201);
    const ev = await call('/api/calendar', {
      method: 'POST', token, pid,
      body: { title: 'Goal Step', date: '2027-01-10', time: '09:00', goalId: goal.json.id },
    });
    assert.ok(ev.status === 200 || ev.status === 201);
    const delGoal = await call(`/api/goals/${goal.json.id}`, { method: 'DELETE', token, pid });
    assert.equal(delGoal.status, 200);

    const ro5 = new DatabaseSync(dbPath, { readOnly: true });
    const calRow = ro5.prepare('SELECT goal_id FROM calendar_events WHERE id = ?').get(ev.json.id);
    ro5.close();
    assert.equal(calRow.goal_id, null, 'Deleting a goal must clear dangling calendar_events.goal_id');
  } finally {
    const exited = new Promise((resolve) => {
      if (srv.exitCode !== null) { resolve(); return; }
      const t = setTimeout(resolve, 1500);
      srv.once('exit', () => { clearTimeout(t); resolve(); });
    });
    try { srv.kill(); } catch {}
    await exited;
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
    } catch {}
  }
});

test('Phase 2 Frontend State & Error Handling: logout clears React state, mutations surface errors without silent drops', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /const clearPrivateReactState = useCallback/);
  assert.match(appSrc, /localStorage\.removeItem\('deep-profile:active-profile'\)/);
  assert.match(appSrc, /setOnAuthRequired\(\(expired\) => \{\s*clearPrivateReactState\(Boolean\(expired\)\)/);
  assert.match(appSrc, /await clearSensitiveClientCacheOnLogout\(\);\s*clearPrivateReactState\(\)/);

  const goalsSrc = fs.readFileSync(path.join(ROOT, 'src/components/GoalsView.tsx'), 'utf8');
  assert.match(goalsSrc, /Не удалось сохранить цель/);
  assert.match(goalsSrc, /Не удалось обновить шаг цели/);
  assert.match(goalsSrc, /Не удалось изменить статус цели/);
  assert.match(goalsSrc, /Не удалось удалить цель/);

  const assessSrc = fs.readFileSync(path.join(ROOT, 'src/components/AssessmentView.tsx'), 'utf8');
  assert.match(assessSrc, /const \[saveError, setSaveError\]/);
  assert.match(assessSrc, /onFearsSaved\(prev\)/);
  assert.ok(!assessSrc.includes("apiRequest('/api/fears', { method: 'PUT', body: JSON.stringify({ fears: next }) }).catch(() => {})"));

  const remSrc = fs.readFileSync(path.join(ROOT, 'src/components/RemindersView.tsx'), 'utf8');
  assert.match(remSrc, /Не удалось создать код привязки/);
  assert.match(remSrc, /Не удалось отвязать Telegram/);
});
