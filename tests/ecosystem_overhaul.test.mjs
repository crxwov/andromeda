import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const syncUrl = `file://${path.join(ROOT, 'src', 'utils', 'lifeRingsSync.ts').replace(/\\/g, '/')}`;

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test('lifeRingsSync: round-trips bucket notes cleanly and merges server rings without losing unsynced offline data', async () => {
  const s = await import(syncUrl);

  const buckets = s.createEmptyBuckets();
  buckets.good.push({ id: 'n1', text: 'Спокойная прогулка', createdAt: '29.12' });
  buckets.hard.push({ id: 'n2', text: 'Тяжёлый разговор', createdAt: '29.12' });
  buckets.improve.push({ id: 'n3', text: 'Лечь спать до 23:30', createdAt: '29.12' });

  const formatted = s.formatBucketsAsNotes(buckets);
  assert.match(formatted, /Хорошие моменты:/);
  assert.match(formatted, /- Спокойная прогулка/);

  const parsed = s.parseBucketsFromNotes(formatted, 'unode_1');
  assert.equal(parsed.good.length, 1);
  assert.equal(parsed.good[0].text, 'Спокойная прогулка');
  assert.equal(parsed.hard[0].text, 'Тяжёлый разговор');
  assert.equal(parsed.improve[0].text, 'Лечь спать до 23:30');
  assert.equal(parsed.problems.length, 0);

  // Hydrate onto empty second device (Android / fresh browser)
  const hydrated = s.mergeServerRingsWithLocal([], [
    {
      id: 'srv_1',
      title: 'Отношения',
      nodeKind: 'branch',
      tags: ['life-ring'],
      notes: formatted,
      visualColor: '#e5e7eb',
    },
    {
      id: 'srv_ignored',
      title: 'Обычная звезда',
      nodeKind: 'star',
      tags: ['life-ring'],
    },
  ]);
  assert.equal(hydrated.length, 1);
  assert.equal(hydrated[0].name, 'Отношения');
  assert.equal(hydrated[0].serverNodeId, 'srv_1');
  assert.equal(hydrated[0].buckets.good[0].text, 'Спокойная прогулка');

  // Preserve unsynced local ring and richer local edits
  const richerLocal = [
    {
      id: 'local_1',
      name: 'Отношения',
      color: '#ffffff',
      serverNodeId: 'srv_1',
      buckets: {
        ...buckets,
        problems: [{ id: 'p1', text: 'Локальная несинхронизированная заметка', createdAt: '29.12' }],
      },
    },
    {
      id: 'local_offline',
      name: 'Работа',
      color: '#d4d4d8',
      buckets: s.createEmptyBuckets(),
    },
  ];
  const merged = s.mergeServerRingsWithLocal(richerLocal, [
    {
      id: 'srv_1',
      title: 'Отношения',
      nodeKind: 'branch',
      tags: ['life-ring'],
      notes: formatted,
    },
  ]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].buckets.problems.length, 1);
  assert.equal(merged[1].name, 'Работа');
});

test('Ecosystem hygiene: zero innerHTML, dangerouslySetInnerHTML, or eval sinks across src/', () => {
  const files = walkFiles(path.join(ROOT, 'src'));
  const offenders = [];
  for (const f of files) {
    const content = fs.readFileSync(f, 'utf8');
    if (/\b(innerHTML|outerHTML|dangerouslySetInnerHTML|document\.write)\b|\beval\s*\(|new\s+Function\s*\(/.test(content)) {
      offenders.push(path.relative(ROOT, f));
    }
  }
  assert.deepEqual(offenders, []);
});

test('Ecosystem UX & governance invariants: Tracker discoverable, safe ring delete, calm Inspector, DUO friendship, consentEpoch guards', () => {
  const header = fs.readFileSync(path.join(ROOT, 'src/components/Header.tsx'), 'utf8');
  assert.match(header, /\{\s*id:\s*'tracker',\s*label:\s*'Трекер'\s*\}/);

  const rings = fs.readFileSync(path.join(ROOT, 'src/components/LifeRingsOverlay.tsx'), 'utf8');
  assert.match(rings, /ConfirmDeleteButton/);
  assert.match(rings, /\/api\/universe\/graph/);

  const inspector = fs.readFileSync(path.join(ROOT, 'src/components/StudioHudInspector.tsx'), 'utf8');
  assert.match(inspector, /showAdvanced/);
  assert.match(inspector, /Расширенные настройки/);

  const duo = fs.readFileSync(path.join(ROOT, 'src/components/DuoV1WorkspacePanel.tsx'), 'utf8');
  assert.match(duo, /setRelType\('friendship'\)/);
  assert.match(duo, /setRelType\('romance'\)/);
  assert.ok(!/relationship_type.*(parent|child|family)/i.test(duo));

  const bridge = fs.readFileSync(path.join(ROOT, 'server/modules/duoCareBridgeV2.ts'), 'utf8');
  const epochChecks = (bridge.match(/getConsentEpoch\(profile\.id\)/g) || []).length;
  assert.ok(epochChecks >= 3, `Expected >=3 consentEpoch checks in duoCareBridgeV2.ts, got ${epochChecks}`);
});
