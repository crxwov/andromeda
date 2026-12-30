import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('Phase 7 unit: draftStore isolates profiles and wipes cleanly on logout/401', async () => {
  const store = new Map();
  globalThis.window = {
    localStorage: {
      get length() { return store.size; },
      key: (i) => Array.from(store.keys())[i] ?? null,
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };
  try {
    const d = await import(`file://${path.join(ROOT, 'src/utils/draftStore.ts').replace(/\\/g, '/')}`);
    d.saveProfileDraft('alice', 'goal_title', 'ALICE_DRAFT');
    d.saveProfileDraft('bob', 'goal_title', 'BOB_DRAFT');
    assert.equal(d.loadProfileDraft('alice', 'goal_title'), 'ALICE_DRAFT');
    assert.equal(d.loadProfileDraft('bob', 'goal_title'), 'BOB_DRAFT');

    d.clearProfileDraft('alice', 'goal_title');
    assert.equal(d.loadProfileDraft('alice', 'goal_title'), '');
    assert.equal(d.loadProfileDraft('bob', 'goal_title'), 'BOB_DRAFT');

    d.saveProfileDraft('alice', 'assistant_input', 'UNSENT_CHAT');
    d.clearAllProfileDrafts();
    assert.equal(d.loadProfileDraft('alice', 'assistant_input'), '');
    assert.equal(d.loadProfileDraft('bob', 'goal_title'), '');
  } finally {
    delete globalThis.window;
  }
});

test('Phase 7 static: onboarding direction picker, Dashboard calm FUX strip, draft wipe on logout, reduced motion', () => {
  const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

  const welcome = read('src/components/guide/WelcomeExperience.tsx');
  assert.ok(welcome.includes('Личная вселенная'));
  assert.ok(welcome.includes('Записать состояние'));
  assert.ok(welcome.includes('Психологические опросники'));
  assert.ok(welcome.includes('AI-помощник'));
  assert.ok(welcome.includes('Обзор разделов'));
  assert.ok(welcome.includes('Не является медицинской диагностикой'));

  const dash = read('src/components/DashboardView.tsx');
  assert.ok(dash.includes('p7-fux-strip'));
  assert.ok(dash.includes('Незавершённое исследование'));
  assert.ok(dash.includes('С чего начать'));
  assert.ok(dash.includes('С возвращением'));

  const app = read('src/App.tsx');
  assert.ok(app.includes('clearAllProfileDrafts()'), 'logout/401 must wipe local drafts');
  assert.ok(app.includes('guideState={guideState}'));
  assert.ok(app.includes('onOpenScenario={handleOpenScenario}'));

  const css = read('src/styles/guide.css');
  assert.ok(css.includes('prefers-reduced-motion: reduce'));

  assert.ok(read('src/components/AssessmentView.tsx').includes("assessment_domain"));
  assert.ok(read('src/components/AssistantView.tsx').includes("assistant_input"));
  assert.ok(read('src/components/GoalsView.tsx').includes("goal_title"));
});
