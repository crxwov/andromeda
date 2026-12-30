import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('Phase 3 Product UX: GoalsView provides SmartEmptyState, status/search filtering, and inline ConfirmDeleteButton', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/GoalsView.tsx'), 'utf8');
  assert.match(src, /SmartEmptyState/);
  assert.match(src, /ConfirmDeleteButton/);
  assert.match(src, /Пока нет личных целей/);
  assert.match(src, /Сбросить фильтры/);
  assert.match(src, /Поиск по названию или сфере/);
  assert.match(src, /statusFilter/);
});

test('Phase 3 Product UX: AssistantView gives save feedback & duplicate guard on "В звезду", preserving draft on AI errors', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/AssistantView.tsx'), 'utf8');
  assert.match(src, /savingStarMsgId/);
  assert.match(src, /savedStarMsgIds/);
  assert.match(src, /Во Вселенной/);
  assert.match(src, /Сохранение\.\.\./);
  assert.ok(!src.includes('DEEP UNIVERSE'), 'AssistantView copy should not leak stale DEEP UNIVERSE label');
  assert.match(src, /if \(!textOverride\) setInputText\(''\)/);
});

test('Phase 3 Product UX: AnalyticsView keeps period selector compact on mobile, and Universe/Ecosystem branding is unified', () => {
  const ana = fs.readFileSync(path.join(ROOT, 'src/components/AnalyticsView.tsx'), 'utf8');
  assert.match(ana, /flex: '0 0 auto', inlineSize: 'auto'/);

  const uni = fs.readFileSync(path.join(ROOT, 'src/components/UniverseView.tsx'), 'utf8');
  assert.match(uni, /Личная вселенная ANDROMEDA/);
  assert.match(uni, /Режимы личной вселенной/);
  assert.ok(!uni.includes('DEEP UNIVERSE — ASTROCORTEX'));

  const eco = fs.readFileSync(path.join(ROOT, 'src/components/ecosystem/EcosystemHubView.tsx'), 'utf8');
  assert.match(eco, /aria-label="ANDROMEDA 2\.0 Экосистема"/);
  assert.ok(!eco.includes('DEEP PROFILE 2.0'));
});

test('Phase 3 DUO Ethics: zero compatibility score or relationship percentage UI', () => {
  const rel = fs.readFileSync(path.join(ROOT, 'src/components/RelationshipsView.tsx'), 'utf8');
  assert.match(rel, /без оценок совместимости/i);
  const duoV2 = fs.readFileSync(path.join(ROOT, 'server/modules/duoCareBridgeV2.ts'), 'utf8');
  assert.match(duoV2, /compatibilityScoresProvided:\s*false/);
});
