import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const guideUrl = `file://${path.join(ROOT, 'src', 'utils', 'andromedaGuide.ts').replace(/\\/g, '/')}`;
const regUrl = `file://${path.join(ROOT, 'src', 'data', 'guidanceRegistry.ts').replace(/\\/g, '/')}`;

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
      if (r.ok) return r.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server health check timed out');
}

function startServer({ port, dbPath, key, setupToken, devMode = false, aiAllowed = '' }) {
  return spawn(
    process.execPath,
    [path.join(ROOT, 'node_modules/tsx/dist/cli.mjs'), path.join(ROOT, 'server/index.ts')],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        PORT: String(port),
        HOST: '127.0.0.1',
        DEEP_PROFILE_DB_PATH: dbPath,
        DEEP_PROFILE_ENCRYPTION_KEY: key,
        DEEP_PROFILE_ALLOW_NEW_DB: '1',
        DEEP_PROFILE_PRODUCTION: devMode ? '0' : '1',
        DEEP_PROFILE_DEV_MODE: devMode ? '1' : '0',
        DEEP_PROFILE_SETUP_TOKEN: setupToken,
        DEEP_PROFILE_DISABLE_RATE_LIMIT: '1',
        CARE_MINORS_ENABLED: 'false',
        DISABLE_BG_WORKERS: '1',
        ...(aiAllowed ? { AI_ALLOWED_BASE_URLS: aiAllowed } : {}),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
}

test('Phase 6 unit: Guidance Registry covers 12 modules & all 13 assessment domains safely', async () => {
  const reg = await import(regUrl);
  assert.equal(reg.GUIDANCE_SCENARIOS.length, 12);
  const ids = new Set(reg.GUIDANCE_SCENARIOS.map((s) => s.id));
  assert.equal(ids.size, 12, 'scenario IDs must be unique');

  for (const sc of reg.GUIDANCE_SCENARIOS) {
    assert.ok(sc.title && sc.summary && sc.privacyNote && sc.version >= 1);
    assert.ok(sc.steps.length >= 1);
    for (const st of sc.steps) {
      assert.ok(st.whatWeDo && st.whatIsRequired && st.howToFill && st.whatNext && st.checkLabel);
      assert.ok(Array.isArray(st.examples));
    }
  }

  // Verify every real assessment domain A..M has neutral non-clinical guidance
  const domains = [
    'A_depression', 'B_anxiety', 'C_fears', 'D_dissociation', 'E_mood_energy',
    'F_reality_perception', 'G_self_esteem', 'H_relationships', 'I_trauma',
    'J_sleep_physiology', 'K_cognition', 'L_safety_suicidality', 'M_daily_functioning',
    'S_screeners',
  ];
  for (const d of domains) {
    const q = reg.getQuestionGuidance(d);
    assert.ok(q.meaning && q.whyAsked && q.whatToWrite && q.hint && q.nonClinicalNote);
    assert.ok(q.examples.length >= 1);
    if (d === 'L_safety_suicidality') assert.equal(q.canSkip, false);
    else assert.equal(q.canSkip, true);
  }
  assert.equal(reg.getScenarioForTab('universe')?.id, 'solo_first_space');
  assert.equal(reg.getScenarioForTab('relationships')?.id, 'duo_shared_space');
  assert.equal(reg.getScenarioForTab('assessment')?.id, 'mind_reflection');
  assert.equal(reg.getScenarioForTab('care')?.id, 'care_mode_guide');
  assert.ok(reg.MODULE_EMPTY_GUIDES.diary.whoSees.includes('DUO'));
});

test('Phase 6 unit: Guidance Engine transitions, percent, adaptive levels, skip, back & merge', async () => {
  const g = await import(guideUrl);
  let s = g.createDefaultGuideState();
  assert.equal(g.getEffectiveGuidanceLevel(s), 'STANDARD');
  assert.equal(g.shouldAutoExpandGuidance('BEGINNER', 'NOT_STARTED'), true);
  assert.equal(g.shouldAutoExpandGuidance('STANDARD', 'NOT_STARTED'), false);
  assert.equal(g.shouldAutoExpandGuidance('ADVANCED', 'IN_PROGRESS'), false);
  assert.equal(g.shouldAutoExpandGuidance('BEGINNER', 'COMPLETED'), false);

  s = g.setGuidanceLevel(s, 'BEGINNER');
  assert.equal(g.getEffectiveGuidanceLevel(s), 'BEGINNER');

  s = g.startScenario(s, 'solo_first_space', 1);
  assert.equal(s.scenarioProgress.solo_first_space.status, 'IN_PROGRESS');
  assert.equal(g.getScenarioPercent(s.scenarioProgress.solo_first_space, 3), 0);

  s = g.advanceScenarioStep(s, 'solo_first_space', 0, 1, 3);
  assert.equal(s.scenarioProgress.solo_first_space.currentStep, 1);
  assert.equal(g.getScenarioPercent(s.scenarioProgress.solo_first_space, 3), 33);

  // Skip optional step 1
  s = g.skipScenarioStep(s, 'solo_first_space', 1, 1, 3);
  assert.equal(s.scenarioProgress.solo_first_space.currentStep, 2);
  assert.deepEqual(s.scenarioProgress.solo_first_space.skippedSteps, [1]);
  assert.equal(g.getScenarioPercent(s.scenarioProgress.solo_first_space, 3), 67);

  // Back to step 0
  s = g.setScenarioStep(s, 'solo_first_space', 0, 1, 3);
  assert.equal(s.scenarioProgress.solo_first_space.currentStep, 0);

  // Complete last step
  s = g.advanceScenarioStep(s, 'solo_first_space', 2, 1, 3);
  assert.equal(s.scenarioProgress.solo_first_space.status, 'COMPLETED');
  assert.equal(g.getScenarioPercent(s.scenarioProgress.solo_first_space, 3), 100);

  // Replay resets cleanly
  s = g.resetScenario(s, 'solo_first_space', 1);
  assert.equal(s.scenarioProgress.solo_first_space.status, 'IN_PROGRESS');
  assert.equal(s.scenarioProgress.solo_first_space.currentStep, 0);
  assert.deepEqual(s.scenarioProgress.solo_first_space.completedSteps, []);

  // Merge preserves union of completed steps & newer level
  const remote = {
    version: 1,
    status: 'IN_PROGRESS',
    tourStep: 1,
    hintsEnabled: true,
    guidanceLevel: 'ADVANCED',
    hintsDismissed: { ai_intro: true },
    milestonesCompleted: { first_sphere: true },
    featuresVisited: { universe: true },
    scenarioProgress: {
      solo_first_space: {
        version: 1,
        status: 'IN_PROGRESS',
        currentStep: 2,
        completedSteps: [0, 1],
        skippedSteps: [],
        updatedAt: new Date(Date.now() + 5000).toISOString(),
      },
    },
    updatedAt: new Date(Date.now() + 5000).toISOString(),
  };
  const merged = g.mergeGuideStates(s, remote);
  assert.equal(merged.guidanceLevel, 'ADVANCED');
  assert.deepEqual(merged.scenarioProgress.solo_first_space.completedSteps, [0, 1]);
  assert.equal(merged.scenarioProgress.solo_first_space.currentStep, 2);
});

test('Phase 6 integration: guide_state_v2 migration, isolation, allowlist & honest AI explain', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'andromeda-p6-int-'));
  const dbPath = path.join(tmpDir, 'p6.sqlite');
  const key = crypto.randomBytes(32).toString('hex');
  const setupToken = 'st_' + crypto.randomBytes(10).toString('hex');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const srv = startServer({ port, dbPath, key, setupToken, devMode: false });

  try {
    await waitHealth(`${base}/api/health`);

    const aReg = await fetch(`${base}/api/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'p6_alice', password: 'StrongPasswordA1!', setupToken }),
    }).then((r) => r.json());
    const aH = { 'Content-Type': 'application/json', 'x-auth-token': aReg.token, 'x-profile-id': aReg.status.allowedProfileIds[0] };

    const invB = await fetch(`${base}/api/auth/invites`, { method: 'POST', headers: aH, body: JSON.stringify({ label: 'B', ttlHours: 24 }) }).then((r) => r.json());
    const bReg = await fetch(`${base}/api/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'p6_bob', password: 'StrongPasswordB2!', inviteCode: invB.inviteCode }),
    }).then((r) => r.json());
    const bH = { 'Content-Type': 'application/json', 'x-auth-token': bReg.token, 'x-profile-id': bReg.status.allowedProfileIds[0] };

    // Save Alice guidance state including attempt to smuggle private diary text & unknown scenario ID
    const putA = await fetch(`${base}/api/guide/state`, {
      method: 'PUT',
      headers: aH,
      body: JSON.stringify({
        clientOpId: 'p6_op_1',
        status: 'IN_PROGRESS',
        tourStep: 1,
        hintsEnabled: true,
        guidanceLevel: 'BEGINNER',
        scenarioProgress: {
          solo_first_space: { version: 1, status: 'IN_PROGRESS', currentStep: 1, completedSteps: [0], skippedSteps: [], privateNote: 'DIARY_LEAK_BLOCK_ME', updatedAt: new Date().toISOString() },
          evil_unknown_scenario: { version: 1, status: 'COMPLETED', currentStep: 0, completedSteps: [0], skippedSteps: [], updatedAt: new Date().toISOString() },
        },
        updatedAt: new Date().toISOString(),
      }),
    });
    assert.equal(putA.status, 200);
    const putJson = await putA.json();
    assert.equal(putJson.state.guidanceLevel, 'BEGINNER');
    assert.ok(!JSON.stringify(putJson).includes('DIARY_LEAK_BLOCK_ME'), 'private fields must be stripped');
    assert.ok(!putJson.state.scenarioProgress.evil_unknown_scenario, 'unknown scenario ID must be dropped');

    // Idempotent replay
    const putReplay = await fetch(`${base}/api/guide/state`, {
      method: 'PUT', headers: aH,
      body: JSON.stringify({ clientOpId: 'p6_op_1', status: 'SKIPPED', guidanceLevel: 'ADVANCED', updatedAt: new Date().toISOString() }),
    }).then((r) => r.json());
    assert.equal(putReplay.idempotentReplay, true);
    assert.equal(putReplay.state.guidanceLevel, 'BEGINNER');

    // Bob cannot see Alice's guidance progress
    const bobGet = await fetch(`${base}/api/guide/state`, { headers: bH }).then((r) => r.json());
    assert.equal(bobGet.exists, false);

    // Honest AI guidance gates: missing consent -> 403; consent granted without AI key -> 401 AI_NOT_CONFIGURED
    const noConsent = await fetch(`${base}/api/guide/ai-explain`, {
      method: 'POST', headers: aH,
      body: JSON.stringify({ currentModule: 'assessment', questionTitle: 'Test', userIntent: 'Объясни проще' }),
    });
    assert.equal(noConsent.status, 403);
    assert.equal((await noConsent.json()).code, 'CONSENT_REQUIRED');

    await fetch(`${base}/api/consent`, { method: 'POST', headers: aH, body: JSON.stringify({ granted: true, scopes: ['ai_dialogue'] }) });
    const noAi = await fetch(`${base}/api/guide/ai-explain`, {
      method: 'POST', headers: aH,
      body: JSON.stringify({ currentModule: 'assessment', questionTitle: 'Test', userIntent: 'Объясни проще' }),
    });
    assert.equal(noAi.status, 401);
    const noAiJson = await noAi.json();
    assert.equal(noAiJson.code, 'AI_NOT_CONFIGURED');
    assert.equal(noAiJson.staticFallbackAvailable, true);

    // Confirm guide_state_v2 migration recorded & integrity ok
    const roDb = new DatabaseSync(dbPath, { readOnly: true });
    const mig = roDb.prepare("SELECT id FROM migration_history WHERE id = 'guide_state_v2'").get();
    assert.ok(mig, 'guide_state_v2 migration must be recorded');
    const rawRow = roDb.prepare('SELECT guidance_level, scenarios_json FROM guide_state_sync WHERE owner_key = ?').get(`account:${aReg.status.accountId}`);
    assert.equal(rawRow.guidance_level, 'BEGINNER');
    assert.ok(!rawRow.scenarios_json.includes('DIARY_LEAK_BLOCK_ME'));
    assert.equal(roDb.prepare('PRAGMA integrity_check;').get().integrity_check, 'ok');
    roDb.close();
  } finally {
    try { srv.kill(); } catch {}
    await new Promise((r) => setTimeout(r, 300));
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
});

test('Phase 6 integration: /api/guide/ai-explain works with dev stub & tags hypothesis honestly', async () => {
  const stub = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{
          message: {
            content: JSON.stringify({
              explanation: 'Этот вопрос про ситуации, где появляется напряжение.',
              examples: ['Например, перед важным разговором.'],
              tip: 'Можно ответить коротко своими словами.',
            }),
          },
        }],
      }));
    });
  });
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  const stubPort = stub.address().port;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'andromeda-p6-ai-'));
  const dbPath = path.join(tmpDir, 'p6ai.sqlite');
  const key = crypto.randomBytes(32).toString('hex');
  const setupToken = 'st_' + crypto.randomBytes(10).toString('hex');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const srv = startServer({ port, dbPath, key, setupToken, devMode: true, aiAllowed: `http://127.0.0.1:${stubPort}` });

  try {
    await waitHealth(`${base}/api/health`);
    const reg = await fetch(`${base}/api/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'p6_ai_owner', password: 'StrongPassword1!', setupToken }),
    }).then((r) => r.json());
    const h = { 'Content-Type': 'application/json', 'x-auth-token': reg.token, 'x-profile-id': reg.status.allowedProfileIds[0] };
    await fetch(`${base}/api/settings/server-ai`, {
      method: 'POST', headers: h,
      body: JSON.stringify({ provider: 'openai_compatible', apiKey: 'sk-stub', baseUrl: `http://127.0.0.1:${stubPort}`, model: 'stub', currentPassword: 'StrongPassword1!' }),
    });
    await fetch(`${base}/api/consent`, { method: 'POST', headers: h, body: JSON.stringify({ granted: true, scopes: ['ai_dialogue'] }) });

    const r = await fetch(`${base}/api/guide/ai-explain`, {
      method: 'POST', headers: h,
      body: JSON.stringify({ currentModule: 'assessment', questionTitle: 'Что вызывает тревогу?', userIntent: 'Объясни проще' }),
    });
    assert.equal(r.status, 200);
    const json = await r.json();
    assert.equal(json.isAiHypothesis, true);
    assert.ok(json.explanation.length > 0);
    assert.ok(json.disclaimer.includes('AI'));
  } finally {
    try { srv.kill(); } catch {}
    try { stub.close(); } catch {}
    await new Promise((r) => setTimeout(r, 300));
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
});
