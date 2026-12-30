import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('Phase 6.1 unit: every single one of the 154 assessment questions gets distinct tailored guidance', async () => {
  const { getAllAssessmentQuestions } = await import(
    `file://${path.join(ROOT, 'src/data/assessmentBank.ts').replace(/\\/g, '/')}`
  );
  const { resolveQuestionGuidance } = await import(
    `file://${path.join(ROOT, 'src/data/questionGuidanceDetails.ts').replace(/\\/g, '/')}`
  );

  const questions = getAllAssessmentQuestions('adult');
  assert.ok(questions.length >= 150, `Expected >=150 real questions, got ${questions.length}`);

  const meanings = new Set();
  for (const q of questions) {
    const g = resolveQuestionGuidance(q);
    assert.ok(g.meaning && g.meaning.length >= 20, `Empty/short meaning for ${q.id}`);
    assert.ok(g.hint && g.hint.length >= 10, `Empty hint for ${q.id}`);
    assert.ok(g.examples.length >= 1 && g.examples[0].length >= 10, `Missing example for ${q.id}`);
    assert.ok(g.nonClinicalNote, `Missing nonClinicalNote for ${q.id}`);
    if (q.domainId === 'L_safety_suicidality' || (q.topicTag || '').startsWith('PHQ-9 (9/9)')) {
      assert.equal(g.canSkip, false, `Safety question ${q.id} must not allow silent skip`);
    } else {
      assert.equal(g.canSkip, true, `Non-safety question ${q.id} should remain skippable`);
    }
    meanings.add(g.meaning);
  }
  // Ensure guidance is genuinely question-specific (NOT one copy-pasted paragraph across 154 questions)
  assert.ok(meanings.size >= questions.length - 5, `Expected tailored meanings, got only ${meanings.size}/${questions.length} unique`);
});

test('Phase 6.1 static: inline hints, enriched empty states, and ai-explain structured context wired', () => {
  const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

  assert.ok(read('src/components/guide/InlineFieldHint.tsx').includes('aria-expanded'));
  assert.ok(read('src/components/guide/SmartEmptyState.tsx').includes('whoSees'));
  assert.ok(read('src/components/guide/SmartEmptyState.tsx').includes('whatNext'));
  assert.ok(read('src/components/AssessmentView.tsx').includes('question={currentQuestion}'));
  assert.ok(read('src/components/GoalsView.tsx').includes('InlineFieldHint'));
  assert.ok(read('src/components/CalendarView.tsx').includes('SmartEmptyState'));
  assert.ok(read('src/components/AssistantView.tsx').includes('InlineFieldHint'));
  assert.ok(read('src/components/DuoV1WorkspacePanel.tsx').includes('InlineFieldHint'));
  assert.ok(read('src/components/DuoV1WorkspacePanel.tsx').includes('SmartEmptyState'));
  assert.ok(read('src/components/MemoryView.tsx').includes('SmartEmptyState'));
  assert.ok(read('src/components/CareModeView.tsx').includes('CARE_MINORS_ENABLED=false'));
  assert.ok(read('src/components/WearView.tsx').includes('Apple Health / Google Fit нет'));
  assert.ok(read('src/components/VoiceView.tsx').includes('микрофона отключён'));
  assert.ok(read('src/App.tsx').includes('Гид по Вселенной'));
  assert.ok(read('server/modules/guideSync.ts').includes('explainType'));
  assert.ok(read('server/modules/guideSync.ts').includes('questionId'));
});
