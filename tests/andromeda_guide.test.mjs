import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const guideUrl = `file://${path.join(ROOT, 'src', 'utils', 'andromedaGuide.ts').replace(/\\/g, '/')}`;

test('ANDROMEDA GUIDE: lifecycle states, adaptive milestones, hint dismissal & per-user key isolation', async () => {
  const g = await import(guideUrl);

  // Per-user storage keys must isolate different accounts cleanly
  assert.notEqual(g.buildGuideStorageKey('acct_alice'), g.buildGuideStorageKey('acct_bob'));
  assert.equal(g.buildGuideStorageKey('acct_alice'), 'dp:guide:v1:acct_alice');
  assert.equal(g.buildGuideStorageKey('bad/key:chars!'), 'dp:guide:v1:bad_key_chars_');

  // Lifecycle transitions
  const s0 = g.createDefaultGuideState();
  assert.equal(s0.status, 'NOT_STARTED');
  assert.equal(s0.tourStep, 0);

  const s1 = g.setGuideTourStatus(s0, 'IN_PROGRESS', 2);
  assert.equal(s1.status, 'IN_PROGRESS');
  assert.equal(s1.tourStep, 2);

  const s2 = g.setGuideTourStatus(s1, 'SKIPPED');
  assert.equal(s2.status, 'SKIPPED');
  assert.equal(s2.tourStep, 2);

  const s3 = g.setGuideTourStatus(s2, 'COMPLETED', 0);
  assert.equal(s3.status, 'COMPLETED');
  assert.equal(s3.tourStep, 0);

  // Adaptive auto-mastery from real signals (zero diary text stored)
  const adaptive = g.syncAdaptiveMilestones(s0, {
    spheresCount: 1,
    entriesCount: 2,
    conversationsCount: 1,
    visitedTabs: ['calendar', 'relationships', 'memory'],
    spaceCustomized: true,
  });
  assert.equal(adaptive.milestonesCompleted.first_sphere, true);
  assert.equal(adaptive.milestonesCompleted.first_entry, true);
  assert.equal(adaptive.milestonesCompleted.try_ai, true);
  assert.equal(adaptive.milestonesCompleted.explore_calendar, true);
  assert.equal(adaptive.milestonesCompleted.learn_duo, true);
  assert.equal(adaptive.milestonesCompleted.customize_space, true);
  assert.equal(g.syncAdaptiveMilestones(adaptive, { spheresCount: 1, entriesCount: 2, conversationsCount: 1, visitedTabs: ['calendar'] }), adaptive);

  // Hint dismissal & global hintsEnabled toggle
  assert.equal(s0.hintsEnabled, true);
  const h1 = g.dismissGuideHint(s0, 'ai_intro');
  assert.equal(h1.hintsDismissed.ai_intro, true);
  assert.equal(g.dismissGuideHint(h1, 'ai_intro'), h1);

  const disabled = g.setGuideHintsEnabled(h1, false);
  assert.equal(disabled.hintsEnabled, false);
  assert.equal(g.setGuideHintsEnabled(disabled, false), disabled);
  const reenabled = g.setGuideHintsEnabled(disabled, true);
  assert.equal(reenabled.hintsEnabled, true);

  // Per-account/profile life rings storage key isolation (prevents cross-user milestone bleed)
  assert.equal(g.resolveLifeRingsStorageKey('personal-default', null), 'dp:life-rings:v1:personal-default');
  assert.equal(g.resolveLifeRingsStorageKey('local', null), 'dp:life-rings:v1');
  const kAlice = g.resolveLifeRingsStorageKey('prof-1', 'acct_alice');
  const kBob = g.resolveLifeRingsStorageKey('prof-1', 'acct_bob');
  assert.notEqual(kAlice, kBob);
  assert.notEqual(kAlice, 'dp:life-rings:v1');

  // Ensure state schema contains zero personal-text keys
  const serialized = JSON.stringify(adaptive);
  assert.ok(!/diary|noteText|message|password|secret/i.test(serialized));
});

test('ANDROMEDA GUIDE: help catalog covers all 9 required sections, 10 hints and search works', async () => {
  const g = await import(guideUrl);
  assert.equal(g.HELP_TOPICS.length, 9);
  assert.equal(g.GUIDE_MILESTONES.length, 6);
  assert.equal(Object.keys(g.GUIDE_HINTS).length, 10);

  const aiMatches = g.searchHelpTopics('AI');
  assert.ok(aiMatches.some((t) => t.id === 'ai'));
  const duoMatches = g.searchHelpTopics('duo');
  assert.ok(duoMatches.some((t) => t.id === 'duo_privacy'));
  const replayMatches = g.searchHelpTopics('повторить');
  assert.ok(replayMatches.some((t) => t.startsTour === true));
  assert.equal(g.searchHelpTopics('абвгд_несуществует_123').length, 0);
  assert.equal(g.searchHelpTopics('').length, 9);
});
