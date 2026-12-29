import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const unitTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-unit-'));
process.env.DEEP_PROFILE_DB_PATH = path.join(unitTmp, 'unit.sqlite');

const { hashPassword, verifyPassword } = await import('../server/auth.ts');
const { blindIndex, decryptSensitive, encryptSensitive } = await import('../server/crypto.ts');
const { buildCalendarIcs } = await import('../server/ics.ts');
const {
  createVerifiedBackup,
  migrateUpPhaseA,
  restoreFromBackup,
  rollbackPhaseA,
  verifyBackupIntegrity,
} = await import('../server/migrations/phaseA.ts');
const {
  detectAbuseOrImmediateThreat,
  detectAnswerCrisis,
  detectHabitMedicalEmergency,
  detectTextCrisis,
} = await import('../server/safety.ts');
const { computeScreenerResults } = await import('../src/data/screenings.ts');

test.after(() => {
  try {
    fs.rmSync(unitTmp, { recursive: true, force: true, maxRetries: 15, retryDelay: 200 });
  } catch {
    // Ignore file lock cleanup on Windows
  }
});

test('AES-256-GCM encryption round-trip, random IV, and tamper detection', () => {
  const secret = 'Личный дневник: тревога перед завтрашним днём';
  const enc1 = encryptSensitive(secret);
  const enc2 = encryptSensitive(secret);
  assert.ok(enc1 && enc1.startsWith('enc:v1:'));
  assert.ok(enc2 && enc2.startsWith('enc:v1:'));
  assert.notEqual(enc1, enc2, 'IV must be unique per encryption call');
  assert.equal(decryptSensitive(enc1), secret);

  const parts = enc1.split(':');
  parts[4] = `${parts[4].slice(0, -2)}aa`;
  assert.equal(decryptSensitive(parts.join(':')), null, 'Tampered ciphertext must fail verification');
});

test('scrypt password hashing & timing-safe check', () => {
  const hash = hashPassword('DeepProfile!2026');
  assert.equal(verifyPassword('DeepProfile!2026', hash), true);
  assert.equal(verifyPassword('WrongPassword', hash), false);
});

test('safety detectors flag suicide crisis, abuse threats, and medical emergencies', () => {
  assert.equal(detectTextCrisis('Я больше не хочу жить и думаю о самоубийстве'), true);
  assert.equal(detectTextCrisis('Сегодня гулял в парке и пил чай'), false);
  assert.equal(detectAbuseOrImmediateThreat('Он бьёт меня и угрожает убить'), true);

  assert.equal(
    detectAnswerCrisis({
      id: '1',
      profileId: 'personal-default',
      questionId: 'scr_phq_9',
      domainId: 'S_screeners',
      topicTag: 'PHQ-9',
      questionPrompt: 'Item 9',
      temporalContext: '14d',
      kind: 'choice',
      weight: 2,
      updatedAt: '',
    }),
    true
  );

  assert.equal(
    detectHabitMedicalEmergency({
      questionId: 'hab_alc_withdrawal',
      category: 'alcohol',
      prompt: 'withdrawal',
      weight: 4,
      updatedAt: '',
    }),
    'physical_alcohol_dependence'
  );

  assert.equal(
    detectHabitMedicalEmergency({
      questionId: 'hab_med_misuse',
      category: 'medications',
      prompt: 'med',
      weight: 4,
      updatedAt: '',
    }),
    'medication_stop_warning'
  );
});

test('validated screeners calculate PHQ-9 / PHQ-A accurately', () => {
  const answers = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((idx) => ({
    id: `a_${idx}`,
    profileId: 'personal-default',
    questionId: `scr_phq_${idx}`,
    domainId: 'S_screeners',
    topicTag: 'PHQ',
    questionPrompt: 'P',
    temporalContext: '14d',
    kind: 'choice',
    weight: idx === 9 ? 1 : 2,
    updatedAt: '',
  }));
  const adultRes = computeScreenerResults(answers, 'adult');
  const phq9 = adultRes.find((s) => s.id === 'PHQ9');
  assert.ok(phq9);
  assert.equal(phq9.rawScore, 17);
  assert.equal(phq9.flaggedSafetyItem, true);

  const teenRes = computeScreenerResults(answers, 'teen');
  assert.ok(teenRes.some((s) => s.id === 'PHQA'));
});

test('ICS calendar builder emits valid RFC5545 structure', () => {
  const ics = buildCalendarIcs(
    [
      {
        id: 'ev_1',
        profileId: 'personal-default',
        title: 'Вечерняя прогулка',
        notes: 'Спокойный шаг',
        kind: 'task',
        date: '2026-12-23',
        time: '19:30',
        recurrence: 'daily',
        completed: false,
        createdAt: '2026-12-23T00:00:00Z',
      },
    ],
    'Test User'
  );
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('BEGIN:VEVENT'));
  assert.ok(ics.includes('SUMMARY:Вечерняя прогулка'));
  assert.ok(ics.includes('RRULE:FREQ=DAILY'));
});

test('blindIndex is deterministic and Phase A backup -> up -> rollback -> restore works losslessly', async () => {
  assert.equal(blindIndex('123456'), blindIndex(' 123456 '));
  assert.notEqual(blindIndex('123456'), '123456');

  const { DatabaseSync } = await import('node:sqlite');
  const testDbPath = path.join(unitTmp, 'mig-test.sqlite');
  const backupPath = path.join(unitTmp, 'mig-test.bak.sqlite');
  const db = new DatabaseSync(testDbPath);
  const now = new Date().toISOString();
  db.exec(`
    CREATE TABLE profiles (id TEXT PRIMARY KEY, display_name TEXT NOT NULL, mode TEXT NOT NULL, age_group TEXT NOT NULL, care_role TEXT DEFAULT 'ward', guardian_consent INTEGER DEFAULT 0, institution_approved INTEGER DEFAULT 0, is_fictional_test INTEGER DEFAULT 0, preferred_style TEXT DEFAULT 'calm_concise', daily_available_minutes INTEGER DEFAULT 30, country_code TEXT DEFAULT 'RU', created_at TEXT NOT NULL);
    CREATE TABLE server_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE auth_sessions (token TEXT PRIMARY KEY, username TEXT NOT NULL, last_activity_at TEXT NOT NULL, expires_at TEXT NOT NULL);
    CREATE TABLE consents (profile_id TEXT PRIMARY KEY, granted INTEGER NOT NULL DEFAULT 0, granted_at TEXT, revoked_at TEXT);
    CREATE TABLE wear_consents (profile_id TEXT PRIMARY KEY, payload_json TEXT NOT NULL);
    CREATE TABLE fear_entries (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, name TEXT NOT NULL, is_custom INTEGER NOT NULL DEFAULT 0, origin TEXT NOT NULL, frequency TEXT NOT NULL, intensity TEXT NOT NULL, actions_taken TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE assessment_answers (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, question_id TEXT NOT NULL, domain_id TEXT NOT NULL, topic_tag TEXT NOT NULL, question_prompt TEXT NOT NULL, temporal_context TEXT NOT NULL, kind TEXT NOT NULL, choice_id TEXT, choice_label TEXT, weight INTEGER, text_value TEXT, rationale TEXT, parent_question_id TEXT, updated_at TEXT NOT NULL);
    CREATE TABLE ai_conversations (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, topic TEXT NOT NULL, title TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE goals (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, category TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, status TEXT NOT NULL, subtasks_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE calendar_events (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, title TEXT NOT NULL, notes TEXT NOT NULL, kind TEXT NOT NULL, date TEXT NOT NULL, time TEXT, recurrence TEXT NOT NULL, goal_id TEXT, completed INTEGER NOT NULL DEFAULT 0, completed_at TEXT, missed_support_note TEXT, created_at TEXT NOT NULL);
    CREATE TABLE audit_logs (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, channel TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE telegram_links (profile_id TEXT PRIMARY KEY, chat_id TEXT NOT NULL UNIQUE, username TEXT, linked_at TEXT NOT NULL);
    CREATE TABLE care_help_requests (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, summary TEXT NOT NULL, exclude_people_note TEXT NOT NULL, urgent_safety INTEGER DEFAULT 0, status TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE relationships (id TEXT PRIMARY KEY, invite_code TEXT NOT NULL UNIQUE, payload_enc TEXT NOT NULL, created_at TEXT NOT NULL);
  `);
  db.prepare('INSERT INTO profiles (id, display_name, mode, age_group, created_at) VALUES (?, ?, ?, ?, ?)').run('p1', 'User 1', 'personal', 'adult', now);
  db.prepare('INSERT INTO goals (id, profile_id, category, title, description, status, subtasks_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run('g1', 'p1', 'Сон', 'Спать вовремя', 'Описание', 'active', '[]', now, now);
  db.close();

  const info = createVerifiedBackup(testDbPath, backupPath);
  assert.equal(info.integrityCheck, 'ok');
  assert.equal(verifyBackupIntegrity(backupPath).ok, true);

  const live = new DatabaseSync(testDbPath);
  migrateUpPhaseA(live);
  const encGoal = live.prepare('SELECT title FROM goals WHERE id=?').get('g1').title;
  assert.ok(encGoal.startsWith('enc:v1:'));
  assert.ok(live.prepare("SELECT 1 FROM sqlite_master WHERE name='auth_accounts'").get());

  rollbackPhaseA(live);
  const plainGoal = live.prepare('SELECT title FROM goals WHERE id=?').get('g1').title;
  assert.equal(plainGoal, 'Спать вовремя');
  assert.equal(live.prepare("SELECT 1 FROM sqlite_master WHERE name='auth_accounts'").get(), undefined);
  live.close();

  restoreFromBackup(backupPath, testDbPath);
  const restored = new DatabaseSync(testDbPath, { readOnly: true });
  assert.equal(restored.prepare('SELECT title FROM goals WHERE id=?').get('g1').title, 'Спать вовремя');
  restored.close();
});
