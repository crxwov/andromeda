import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AiConsentRecord,
  AnalyticalReport,
  AnswerEntry,
  AssistantConversation,
  AssistantMessage,
  AuditLogEntry,
  CalendarEventItem,
  CareHelpRequest,
  CareStaffRole,
  ClinicalAlertRecord,
  CountryCode,
  FearEntry,
  HabitActionPlan,
  HabitAnswer,
  HabitCategory,
  HabitCravingLog,
  PeriodReview,
  PersonalGoal,
  ProfileMode,
  ReminderSettings,
  StateCheckin,
  UserProfile,
} from '../shared/types';
import { decryptSensitive, encryptSensitive } from './crypto';

const dataDir = path.resolve(process.cwd(), 'server', 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = process.env.DEEP_PROFILE_DB_PATH
  ? path.resolve(process.env.DEEP_PROFILE_DB_PATH)
  : path.join(dataDir, 'deep-profile.sqlite');
if (!fs.existsSync(path.dirname(dbPath))) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
}
let dbConn = new DatabaseSync(dbPath);

// Migrate v2 profiles table safely (preserving child FK targets with legacy_alter_table = ON)
try {
  const tableInfo = dbConn
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='profiles'")
    .get() as { sql?: string } | undefined;
  if (tableInfo?.sql && tableInfo.sql.includes("'clinical'")) {
    dbConn.exec(`
      PRAGMA foreign_keys = OFF;
      PRAGMA legacy_alter_table = ON;
      ALTER TABLE profiles RENAME TO profiles_v2_old;
      CREATE TABLE profiles (
        id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        mode TEXT NOT NULL CHECK (mode IN ('personal', 'care')),
        age_group TEXT NOT NULL CHECK (age_group IN ('adult', 'teen', 'child')),
        care_role TEXT DEFAULT 'ward',
        guardian_consent INTEGER DEFAULT 0,
        institution_approved INTEGER DEFAULT 0,
        is_fictional_test INTEGER DEFAULT 0,
        preferred_style TEXT DEFAULT 'calm_concise',
        daily_available_minutes INTEGER DEFAULT 30,
        created_at TEXT NOT NULL
      );
      INSERT INTO profiles (id, display_name, mode, age_group, created_at)
      SELECT id, display_name,
        CASE WHEN mode = 'clinical' THEN 'care' ELSE 'personal' END,
        CASE WHEN age_group = 'minor' THEN 'teen' ELSE 'adult' END,
        created_at
      FROM profiles_v2_old;
      DROP TABLE profiles_v2_old;
      PRAGMA legacy_alter_table = OFF;
      PRAGMA foreign_keys = ON;
    `);
  }

  // Self-heal any DB previously migrated without legacy_alter_table where child FKs point to profiles_v2_old
  const brokenRows = dbConn
    .prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND sql LIKE '%profiles_v2_old%'")
    .all() as Array<{ name: string; sql: string }>;
  if (brokenRows.length > 0) {
    dbConn.exec('PRAGMA foreign_keys = OFF;');
    for (const row of brokenRows) {
      const cleanedSql = row.sql.replace(/"?profiles_v2_old"?/g, 'profiles');
      dbConn.exec(`
        CREATE TABLE "${row.name}__repair_bak" AS SELECT * FROM "${row.name}";
        DROP TABLE "${row.name}";
        ${cleanedSql};
        INSERT INTO "${row.name}" SELECT * FROM "${row.name}__repair_bak";
        DROP TABLE "${row.name}__repair_bak";
      `);
    }
    dbConn.exec('PRAGMA foreign_keys = ON;');
  }
} catch (err) {
  console.error('SQLite migration/repair error:', err);
}

export const db = dbConn;

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('personal', 'care')),
    age_group TEXT NOT NULL CHECK (age_group IN ('adult', 'teen', 'child')),
    care_role TEXT DEFAULT 'ward',
    guardian_consent INTEGER DEFAULT 0,
    institution_approved INTEGER DEFAULT 0,
    is_fictional_test INTEGER DEFAULT 0,
    preferred_style TEXT DEFAULT 'calm_concise',
    daily_available_minutes INTEGER DEFAULT 30,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS server_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    account_id TEXT,
    bound_role TEXT DEFAULT 'owner',
    last_activity_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_auth_sessions_account ON auth_sessions(account_id);
  CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON auth_sessions(expires_at);

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    channel TEXT NOT NULL,
    action TEXT NOT NULL,
    detail TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS consents (
    profile_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
    granted INTEGER NOT NULL DEFAULT 0,
    granted_at TEXT,
    revoked_at TEXT
  );

  CREATE TABLE IF NOT EXISTS assessment_answers (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    question_id TEXT NOT NULL,
    domain_id TEXT NOT NULL,
    topic_tag TEXT NOT NULL,
    question_prompt TEXT NOT NULL,
    temporal_context TEXT NOT NULL,
    kind TEXT NOT NULL,
    choice_id TEXT,
    choice_label TEXT,
    weight INTEGER,
    text_value TEXT,
    rationale TEXT,
    parent_question_id TEXT,
    updated_at TEXT NOT NULL,
    UNIQUE(profile_id, question_id)
  );

  CREATE TABLE IF NOT EXISTS fear_entries (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    is_custom INTEGER NOT NULL DEFAULT 0,
    origin TEXT NOT NULL,
    frequency TEXT NOT NULL,
    intensity TEXT NOT NULL,
    actions_taken TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS habits_answers (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    question_id TEXT NOT NULL,
    category TEXT NOT NULL,
    prompt TEXT NOT NULL,
    choice_id TEXT,
    choice_label TEXT,
    weight INTEGER,
    text_value TEXT,
    updated_at TEXT NOT NULL,
    UNIQUE(profile_id, question_id)
  );

  CREATE TABLE IF NOT EXISTS habit_cravings (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS habit_plans (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    payload_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ai_conversations (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    topic TEXT NOT NULL,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ai_messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    structured_plan_json TEXT,
    suggested_goal_title TEXT,
    evidence_basis TEXT,
    crisis_triggered INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS goals (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL,
    subtasks_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS calendar_events (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    notes TEXT NOT NULL,
    kind TEXT NOT NULL,
    date TEXT NOT NULL,
    time TEXT,
    recurrence TEXT NOT NULL,
    goal_id TEXT,
    completed INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    missed_support_note TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS state_checkins (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    cadence TEXT NOT NULL,
    date TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS period_reviews (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    period_type TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reminder_settings (
    profile_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
    payload_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    subscription_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS telegram_links (
    profile_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
    chat_id TEXT NOT NULL UNIQUE,
    username TEXT,
    linked_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS telegram_link_codes (
    code TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS care_help_requests (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    summary TEXT NOT NULL,
    exclude_people_note TEXT NOT NULL,
    urgent_safety INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS clinical_alerts (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    source TEXT NOT NULL,
    summary TEXT NOT NULL,
    created_at TEXT NOT NULL,
    acknowledged INTEGER NOT NULL DEFAULT 0
  );
`);

function ensureColumn(tableName: string, columnName: string, columnDef: string): void {
  const cols = db.prepare(`PRAGMA table_info("${tableName}")`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE "${tableName}" ADD COLUMN ${columnName} ${columnDef}`);
  }
}

ensureColumn('ai_messages', 'evidence_basis', 'TEXT');
ensureColumn('profiles', 'care_role', "TEXT DEFAULT 'ward'");
ensureColumn('profiles', 'guardian_consent', 'INTEGER DEFAULT 0');
ensureColumn('profiles', 'institution_approved', 'INTEGER DEFAULT 0');
ensureColumn('profiles', 'is_fictional_test', 'INTEGER DEFAULT 0');
ensureColumn('profiles', 'preferred_style', "TEXT DEFAULT 'calm_concise'");
ensureColumn('profiles', 'daily_available_minutes', 'INTEGER DEFAULT 30');

export function ensureDefaultProfiles(): void {
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO profiles (
      id, display_name, mode, age_group, care_role,
      guardian_consent, institution_approved, is_fictional_test,
      preferred_style, daily_available_minutes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run('personal-default', 'Личный профиль', 'personal', 'adult', 'ward', 1, 1, 0, 'calm_concise', 30, now);
  stmt.run('care-demo-teen', 'Тестовый подопечный (15 лет, вымышленный)', 'care', 'teen', 'ward', 1, 1, 1, 'gentle_supportive', 20, now);
  stmt.run('care-demo-child', 'Тестовый подопечный (10 лет, вымышленный)', 'care', 'child', 'ward', 1, 1, 1, 'gentle_supportive', 15, now);
}

ensureDefaultProfiles();

export function logAudit(
  profileId: string,
  channel: AuditLogEntry['channel'],
  action: string,
  detail: string
): void {
  db.prepare(
    'INSERT INTO audit_logs (id, profile_id, channel, action, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(
    `aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    profileId,
    channel,
    action,
    encryptSensitive(detail) || '',
    new Date().toISOString()
  );
}

export function listAuditLogs(profileId: string): AuditLogEntry[] {
  const rows = db
    .prepare('SELECT * FROM audit_logs WHERE profile_id = ? ORDER BY created_at DESC LIMIT 80')
    .all(profileId) as Array<Record<string, string>>;
  return rows.map((r) => ({
    id: r.id,
    profileId: r.profile_id,
    channel: r.channel as AuditLogEntry['channel'],
    action: r.action,
    detail: decryptSensitive(r.detail) ?? '',
    createdAt: r.created_at,
  }));
}

export function getServerSetting(key: string): string | null {
  const row = db.prepare('SELECT value FROM server_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? decryptSensitive(row.value) : null;
}

export function setServerSetting(key: string, value: string): void {
  const encrypted = encryptSensitive(value) ?? value;
  db.prepare(`
    INSERT INTO server_settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(key, encrypted, new Date().toISOString());
}

export function deleteServerSetting(key: string): void {
  db.prepare('DELETE FROM server_settings WHERE key = ?').run(key);
}

function mapProfileRow(r: Record<string, unknown>): UserProfile {
  return {
    id: String(r.id),
    displayName: String(r.display_name),
    mode: String(r.mode) as ProfileMode,
    ageGroup: String(r.age_group) as UserProfile['ageGroup'],
    countryCode: (r.country_code ? String(r.country_code) : 'RU') as CountryCode,
    careRole: (r.care_role ? String(r.care_role) : 'ward') as CareStaffRole,
    guardianConsent: Boolean(r.guardian_consent),
    institutionApproved: Boolean(r.institution_approved),
    isFictionalTest: Boolean(r.is_fictional_test),
    preferredStyle: (r.preferred_style ? String(r.preferred_style) : 'calm_concise') as UserProfile['preferredStyle'],
    dailyAvailableMinutes: typeof r.daily_available_minutes === 'number' ? r.daily_available_minutes : 30,
    createdAt: String(r.created_at),
  };
}

export function listProfiles(mode?: ProfileMode): UserProfile[] {
  const rows = mode
    ? (db.prepare('SELECT * FROM profiles WHERE mode = ? ORDER BY created_at ASC').all(mode) as Array<Record<string, unknown>>)
    : (db.prepare('SELECT * FROM profiles ORDER BY created_at ASC').all() as Array<Record<string, unknown>>);
  return rows.map(mapProfileRow);
}

export function getProfile(profileId: string): UserProfile | null {
  const row = db.prepare('SELECT * FROM profiles WHERE id = ?').get(profileId) as Record<string, unknown> | undefined;
  return row ? mapProfileRow(row) : null;
}

export function createProfile(input: {
  displayName: string;
  mode: ProfileMode;
  ageGroup: UserProfile['ageGroup'];
  careRole?: CareStaffRole;
  guardianConsent?: boolean;
  institutionApproved?: boolean;
  isFictionalTest?: boolean;
}): UserProfile {
  const id = `${input.mode}_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO profiles (
      id, display_name, mode, age_group, care_role,
      guardian_consent, institution_approved, is_fictional_test,
      preferred_style, daily_available_minutes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.displayName.trim() || 'Профиль',
    input.mode,
    input.ageGroup,
    input.careRole || 'ward',
    input.guardianConsent ? 1 : 0,
    input.institutionApproved ? 1 : 0,
    input.isFictionalTest ? 1 : 0,
    input.ageGroup === 'child' || input.ageGroup === 'teen' ? 'gentle_supportive' : 'calm_concise',
    30,
    now
  );
  return getProfile(id)!;
}

export function updateProfilePreferences(
  profileId: string,
  patch: Partial<
    Pick<
      UserProfile,
      'preferredStyle' | 'dailyAvailableMinutes' | 'careRole' | 'guardianConsent' | 'institutionApproved' | 'countryCode'
    >
  >
): UserProfile | null {
  const current = getProfile(profileId);
  if (!current) return null;
  db.prepare(`
    UPDATE profiles SET
      preferred_style = ?,
      daily_available_minutes = ?,
      care_role = ?,
      guardian_consent = ?,
      institution_approved = ?,
      country_code = ?
    WHERE id = ?
  `).run(
    patch.preferredStyle ?? current.preferredStyle ?? 'calm_concise',
    patch.dailyAvailableMinutes ?? current.dailyAvailableMinutes ?? 30,
    patch.careRole ?? current.careRole ?? 'ward',
    (patch.guardianConsent ?? current.guardianConsent) ? 1 : 0,
    (patch.institutionApproved ?? current.institutionApproved) ? 1 : 0,
    patch.countryCode ?? current.countryCode ?? 'RU',
    profileId
  );
  return getProfile(profileId);
}

export function getConsent(profileId: string): AiConsentRecord {
  const row = db.prepare('SELECT * FROM consents WHERE profile_id = ?').get(profileId) as
    | { granted: number; granted_at: string | null; revoked_at: string | null }
    | undefined;
  if (!row) return { granted: false, grantedAt: null, revokedAt: null };
  return { granted: Boolean(row.granted), grantedAt: row.granted_at, revokedAt: row.revoked_at };
}

export function setConsent(profileId: string, granted: boolean): AiConsentRecord {
  const now = new Date().toISOString();
  const existing = getConsent(profileId);
  const grantedAt = granted ? now : existing.grantedAt;
  const revokedAt = granted ? null : now;
  db.prepare(`
    INSERT INTO consents (profile_id, granted, granted_at, revoked_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(profile_id) DO UPDATE SET
      granted = excluded.granted,
      granted_at = excluded.granted_at,
      revoked_at = excluded.revoked_at
  `).run(profileId, granted ? 1 : 0, grantedAt, revokedAt);
  logAudit(profileId, 'web', 'CONSENT_UPDATED', granted ? 'ИИ-согласие выдано' : 'ИИ-согласие отозвано');
  try {
    db.prepare(`
      INSERT INTO granular_consents (
        profile_id, scope, granted, purpose, recipient, retention_note, granted_at, revoked_at, updated_at
      ) VALUES (?, 'ai_dialogue', ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(profile_id, scope) DO UPDATE SET
        granted = excluded.granted,
        granted_at = excluded.granted_at,
        revoked_at = excluded.revoked_at,
        updated_at = excluded.updated_at
    `).run(
      profileId,
      granted ? 1 : 0,
      'Структурирование ответов и диалог с ИИ-ассистентом',
      'Настроенный ИИ-провайдер (без хранения на стороне провайдера)',
      'До отзыва пользователем или удаления профиля',
      grantedAt,
      revokedAt,
      now
    );
  } catch {
    // Ignore if called prior to Phase A migration
  }
  try {
    const curEpoch = Number(getServerSetting(`sec_consent_epoch:${profileId}`) || 1);
    setServerSetting(`sec_consent_epoch:${profileId}`, String((Number.isFinite(curEpoch) && curEpoch >= 1 ? curEpoch : 1) + 1));
  } catch {
    // Best effort consent epoch bump
  }
  return { granted, grantedAt, revokedAt };
}

export function listAnswers(profileId: string): AnswerEntry[] {
  const rows = db
    .prepare('SELECT * FROM assessment_answers WHERE profile_id = ? ORDER BY updated_at ASC')
    .all(profileId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    profileId: String(r.profile_id),
    questionId: String(r.question_id),
    domainId: String(r.domain_id) as AnswerEntry['domainId'],
    topicTag: decryptSensitive(String(r.topic_tag)) ?? '',
    questionPrompt: String(r.question_prompt),
    temporalContext: String(r.temporal_context),
    kind: String(r.kind) as AnswerEntry['kind'],
    choiceId: r.choice_id ? String(r.choice_id) : undefined,
    choiceLabel: r.choice_label ? decryptSensitive(String(r.choice_label)) || undefined : undefined,
    weight: typeof r.weight === 'number' ? r.weight : undefined,
    textValue: r.text_value ? decryptSensitive(String(r.text_value)) || undefined : undefined,
    rationale: r.rationale ? decryptSensitive(String(r.rationale)) || undefined : undefined,
    parentQuestionId: r.parent_question_id ? String(r.parent_question_id) : undefined,
    updatedAt: String(r.updated_at),
  }));
}

export function upsertAnswer(entry: Omit<AnswerEntry, 'id'>): AnswerEntry {
  const id = `${entry.profileId}:${entry.questionId}`;
  const encryptedText = entry.textValue ? encryptSensitive(entry.textValue) : null;
  const encryptedTag = encryptSensitive(entry.topicTag) ?? '';
  const encryptedLabel = entry.choiceLabel ? encryptSensitive(entry.choiceLabel) : null;
  const encryptedRat = entry.rationale ? encryptSensitive(entry.rationale) : null;
  db.prepare(`
    INSERT INTO assessment_answers (
      id, profile_id, question_id, domain_id, topic_tag, question_prompt,
      temporal_context, kind, choice_id, choice_label, weight, text_value,
      rationale, parent_question_id, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(profile_id, question_id) DO UPDATE SET
      domain_id = excluded.domain_id,
      topic_tag = excluded.topic_tag,
      question_prompt = excluded.question_prompt,
      temporal_context = excluded.temporal_context,
      kind = excluded.kind,
      choice_id = excluded.choice_id,
      choice_label = excluded.choice_label,
      weight = excluded.weight,
      text_value = excluded.text_value,
      rationale = excluded.rationale,
      parent_question_id = excluded.parent_question_id,
      updated_at = excluded.updated_at
  `).run(
    id,
    entry.profileId,
    entry.questionId,
    entry.domainId,
    encryptedTag,
    entry.questionPrompt,
    entry.temporalContext,
    entry.kind,
    entry.choiceId ?? null,
    encryptedLabel,
    typeof entry.weight === 'number' ? entry.weight : null,
    encryptedText,
    encryptedRat,
    entry.parentQuestionId ?? null,
    entry.updatedAt
  );
  return { id, ...entry };
}

export function deleteAnswer(profileId: string, questionId: string): void {
  db.prepare('DELETE FROM assessment_answers WHERE profile_id = ? AND question_id = ?').run(profileId, questionId);
}

export function listFears(profileId: string): FearEntry[] {
  const rows = db.prepare('SELECT * FROM fear_entries WHERE profile_id = ? ORDER BY updated_at ASC').all(profileId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    name: decryptSensitive(String(r.name)) ?? '',
    isCustom: Boolean(r.is_custom),
    origin: decryptSensitive(String(r.origin)) || '',
    frequency: String(r.frequency),
    intensity: String(r.intensity),
    actionsTaken: decryptSensitive(String(r.actions_taken)) || '',
  }));
}

export function saveFears(profileId: string, fears: FearEntry[]): FearEntry[] {
  const now = new Date().toISOString();
  db.prepare('DELETE FROM fear_entries WHERE profile_id = ?').run(profileId);
  const stmt = db.prepare(`
    INSERT INTO fear_entries (id, profile_id, name, is_custom, origin, frequency, intensity, actions_taken, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const f of fears) {
    stmt.run(
      f.id,
      profileId,
      encryptSensitive(f.name) || '',
      f.isCustom ? 1 : 0,
      encryptSensitive(f.origin) || '',
      f.frequency,
      f.intensity,
      encryptSensitive(f.actionsTaken) || '',
      now
    );
  }
  return fears;
}

// Habits & Addictions Storage
export function listHabitAnswers(profileId: string): HabitAnswer[] {
  const rows = db
    .prepare('SELECT * FROM habits_answers WHERE profile_id = ? ORDER BY updated_at ASC')
    .all(profileId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    questionId: String(r.question_id),
    category: String(r.category) as HabitCategory,
    prompt: String(r.prompt),
    choiceId: r.choice_id ? String(r.choice_id) : undefined,
    choiceLabel: r.choice_label ? String(r.choice_label) : undefined,
    weight: typeof r.weight === 'number' ? r.weight : undefined,
    textValue: r.text_value ? decryptSensitive(String(r.text_value)) || undefined : undefined,
    updatedAt: String(r.updated_at),
  }));
}

export function upsertHabitAnswer(profileId: string, ans: HabitAnswer): HabitAnswer {
  const id = `${profileId}:${ans.questionId}`;
  db.prepare(`
    INSERT INTO habits_answers (id, profile_id, question_id, category, prompt, choice_id, choice_label, weight, text_value, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(profile_id, question_id) DO UPDATE SET
      choice_id = excluded.choice_id,
      choice_label = excluded.choice_label,
      weight = excluded.weight,
      text_value = excluded.text_value,
      updated_at = excluded.updated_at
  `).run(
    id,
    profileId,
    ans.questionId,
    ans.category,
    ans.prompt,
    ans.choiceId ?? null,
    ans.choiceLabel ?? null,
    typeof ans.weight === 'number' ? ans.weight : null,
    ans.textValue ? encryptSensitive(ans.textValue) : null,
    ans.updatedAt
  );
  return ans;
}

export function listHabitCravings(profileId: string): HabitCravingLog[] {
  const rows = db
    .prepare('SELECT payload_json FROM habit_cravings WHERE profile_id = ? ORDER BY date DESC, created_at DESC')
    .all(profileId) as Array<{ payload_json: string }>;
  return rows.map((r) => JSON.parse(decryptSensitive(r.payload_json) || '{}') as HabitCravingLog);
}

export function saveHabitCraving(log: HabitCravingLog): HabitCravingLog {
  db.prepare('INSERT OR REPLACE INTO habit_cravings (id, profile_id, date, payload_json, created_at) VALUES (?, ?, ?, ?, ?)').run(
    log.id,
    log.profileId,
    log.date,
    encryptSensitive(JSON.stringify(log)) || '{}',
    log.createdAt
  );
  return log;
}

export function deleteHabitCraving(profileId: string, id: string): void {
  db.prepare('DELETE FROM habit_cravings WHERE profile_id = ? AND id = ?').run(profileId, id);
}

export function listHabitPlans(profileId: string): HabitActionPlan[] {
  const rows = db
    .prepare('SELECT payload_json FROM habit_plans WHERE profile_id = ? ORDER BY created_at DESC')
    .all(profileId) as Array<{ payload_json: string }>;
  return rows.map((r) => JSON.parse(decryptSensitive(r.payload_json) || '{}') as HabitActionPlan);
}

export function saveHabitPlan(profileId: string, plan: HabitActionPlan): HabitActionPlan {
  db.prepare('INSERT OR REPLACE INTO habit_plans (id, profile_id, category, payload_json, created_at) VALUES (?, ?, ?, ?, ?)').run(
    plan.id,
    profileId,
    plan.category,
    encryptSensitive(JSON.stringify(plan)) || '{}',
    plan.createdAt
  );
  return plan;
}

export function listReports(profileId: string): AnalyticalReport[] {
  const rows = db.prepare('SELECT payload_json FROM reports WHERE profile_id = ? ORDER BY created_at DESC').all(profileId) as Array<{ payload_json: string }>;
  return rows.map((r) => JSON.parse(decryptSensitive(r.payload_json) || '{}') as AnalyticalReport);
}

export function saveReport(report: AnalyticalReport): void {
  db.prepare('INSERT OR REPLACE INTO reports (id, profile_id, created_at, payload_json) VALUES (?, ?, ?, ?)').run(
    report.id,
    report.profileId,
    report.createdAt,
    encryptSensitive(JSON.stringify(report)) || '{}'
  );
}

export function listConversations(profileId: string): AssistantConversation[] {
  const rows = db.prepare('SELECT * FROM ai_conversations WHERE profile_id = ? ORDER BY updated_at DESC').all(profileId) as Array<Record<string, string>>;
  return rows.map((r) => ({
    id: r.id,
    profileId: r.profile_id,
    topic: r.topic as AssistantConversation['topic'],
    title: decryptSensitive(r.title) ?? '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export function createConversation(conv: AssistantConversation): AssistantConversation {
  db.prepare('INSERT INTO ai_conversations (id, profile_id, topic, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    conv.id,
    conv.profileId,
    conv.topic,
    encryptSensitive(conv.title) || '',
    conv.createdAt,
    conv.updatedAt
  );
  return conv;
}

export function deleteConversation(profileId: string, conversationId: string): void {
  db.prepare('DELETE FROM ai_conversations WHERE profile_id = ? AND id = ?').run(profileId, conversationId);
}

export function listMessages(profileId: string, conversationId: string): AssistantMessage[] {
  const rows = db
    .prepare('SELECT * FROM ai_messages WHERE profile_id = ? AND conversation_id = ? ORDER BY created_at ASC')
    .all(profileId, conversationId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    conversationId: String(r.conversation_id),
    role: String(r.role) as AssistantMessage['role'],
    content: decryptSensitive(String(r.content)) || '',
    structuredPlan: r.structured_plan_json
      ? (JSON.parse(decryptSensitive(String(r.structured_plan_json)) || 'null') as AssistantMessage['structuredPlan'])
      : null,
    suggestedGoalTitle: r.suggested_goal_title ? String(r.suggested_goal_title) : null,
    evidenceBasis: r.evidence_basis ? String(r.evidence_basis) : null,
    crisisTriggered: Boolean(r.crisis_triggered),
    createdAt: String(r.created_at),
  }));
}

export function appendMessage(profileId: string, msg: AssistantMessage): AssistantMessage {
  db.prepare(`
    INSERT INTO ai_messages (
      id, conversation_id, profile_id, role, content, structured_plan_json,
      suggested_goal_title, evidence_basis, crisis_triggered, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    msg.id,
    msg.conversationId,
    profileId,
    msg.role,
    encryptSensitive(msg.content) || '',
    msg.structuredPlan ? encryptSensitive(JSON.stringify(msg.structuredPlan)) : null,
    msg.suggestedGoalTitle ?? null,
    msg.evidenceBasis ?? null,
    msg.crisisTriggered ? 1 : 0,
    msg.createdAt
  );
  db.prepare('UPDATE ai_conversations SET updated_at = ? WHERE id = ?').run(new Date().toISOString(), msg.conversationId);
  return msg;
}

export function listGoals(profileId: string): PersonalGoal[] {
  const rows = db.prepare('SELECT * FROM goals WHERE profile_id = ? ORDER BY updated_at DESC').all(profileId) as Array<Record<string, string>>;
  return rows.map((r) => {
    const rawSub = decryptSensitive(r.subtasks_json);
    let subtasks: PersonalGoal['subtasks'] = [];
    if (rawSub) {
      try {
        subtasks = JSON.parse(rawSub) as PersonalGoal['subtasks'];
      } catch {
        subtasks = [];
      }
    }
    return {
      id: r.id,
      profileId: r.profile_id,
      category: r.category,
      title: decryptSensitive(r.title) ?? '',
      description: decryptSensitive(r.description) ?? '',
      status: r.status as PersonalGoal['status'],
      subtasks,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  });
}

export function upsertGoal(goal: PersonalGoal): PersonalGoal {
  db.prepare(`
    INSERT INTO goals (id, profile_id, category, title, description, status, subtasks_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      category = excluded.category,
      title = excluded.title,
      description = excluded.description,
      status = excluded.status,
      subtasks_json = excluded.subtasks_json,
      updated_at = excluded.updated_at
  `).run(
    goal.id,
    goal.profileId,
    goal.category,
    encryptSensitive(goal.title) || '',
    encryptSensitive(goal.description) || '',
    goal.status,
    encryptSensitive(JSON.stringify(goal.subtasks)) || '[]',
    goal.createdAt,
    goal.updatedAt
  );
  return goal;
}

export function deleteGoal(profileId: string, goalId: string): void {
  db.prepare('DELETE FROM goals WHERE profile_id = ? AND id = ?').run(profileId, goalId);
}

export function listCalendarEvents(profileId: string): CalendarEventItem[] {
  const rows = db.prepare('SELECT * FROM calendar_events WHERE profile_id = ? ORDER BY date ASC, time ASC').all(profileId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    profileId: String(r.profile_id),
    title: decryptSensitive(String(r.title)) ?? '',
    notes: decryptSensitive(String(r.notes)) ?? '',
    kind: String(r.kind) as CalendarEventItem['kind'],
    date: String(r.date),
    time: r.time ? String(r.time) : undefined,
    recurrence: String(r.recurrence) as CalendarEventItem['recurrence'],
    goalId: r.goal_id ? String(r.goal_id) : undefined,
    completed: Boolean(r.completed),
    completedAt: r.completed_at ? String(r.completed_at) : undefined,
    missedSupportNote: r.missed_support_note ? decryptSensitive(String(r.missed_support_note)) || undefined : undefined,
    createdAt: String(r.created_at),
  }));
}

export function upsertCalendarEvent(item: CalendarEventItem): CalendarEventItem {
  db.prepare(`
    INSERT INTO calendar_events (
      id, profile_id, title, notes, kind, date, time, recurrence,
      goal_id, completed, completed_at, missed_support_note, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      notes = excluded.notes,
      kind = excluded.kind,
      date = excluded.date,
      time = excluded.time,
      recurrence = excluded.recurrence,
      goal_id = excluded.goal_id,
      completed = excluded.completed,
      completed_at = excluded.completed_at,
      missed_support_note = excluded.missed_support_note
  `).run(
    item.id,
    item.profileId,
    encryptSensitive(item.title) || '',
    encryptSensitive(item.notes) || '',
    item.kind,
    item.date,
    item.time ?? null,
    item.recurrence,
    item.goalId ?? null,
    item.completed ? 1 : 0,
    item.completedAt ?? null,
    item.missedSupportNote ? encryptSensitive(item.missedSupportNote) : null,
    item.createdAt
  );
  return item;
}

export function deleteCalendarEvent(profileId: string, eventId: string): void {
  db.prepare('DELETE FROM calendar_events WHERE profile_id = ? AND id = ?').run(profileId, eventId);
}

export function listCheckins(profileId: string): StateCheckin[] {
  const rows = db
    .prepare('SELECT payload_json FROM state_checkins WHERE profile_id = ? ORDER BY date DESC, created_at DESC')
    .all(profileId) as Array<{ payload_json: string }>;
  return rows.map((r) => JSON.parse(decryptSensitive(r.payload_json) || '{}') as StateCheckin);
}

export function saveCheckin(checkin: StateCheckin): StateCheckin {
  db.prepare(
    'INSERT OR REPLACE INTO state_checkins (id, profile_id, cadence, date, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(
    checkin.id,
    checkin.profileId,
    checkin.cadence,
    checkin.date,
    encryptSensitive(JSON.stringify(checkin)) || '{}',
    checkin.createdAt
  );
  return checkin;
}

export function deleteCheckin(profileId: string, checkinId: string): void {
  db.prepare('DELETE FROM state_checkins WHERE profile_id = ? AND id = ?').run(profileId, checkinId);
}

export function listPeriodReviews(profileId: string): PeriodReview[] {
  const rows = db.prepare('SELECT payload_json FROM period_reviews WHERE profile_id = ? ORDER BY created_at DESC').all(profileId) as Array<{ payload_json: string }>;
  return rows.map((r) => JSON.parse(decryptSensitive(r.payload_json) || '{}') as PeriodReview);
}

export function savePeriodReview(review: PeriodReview): PeriodReview {
  db.prepare(
    'INSERT OR REPLACE INTO period_reviews (id, profile_id, period_type, start_date, end_date, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(
    review.id,
    review.profileId,
    review.periodType,
    review.startDate,
    review.endDate,
    encryptSensitive(JSON.stringify(review)) || '{}',
    review.createdAt
  );
  return review;
}

export function getReminderSettings(profileId: string): ReminderSettings {
  const row = db.prepare('SELECT payload_json FROM reminder_settings WHERE profile_id = ?').get(profileId) as
    | { payload_json: string }
    | undefined;
  if (row) {
    const parsed = JSON.parse(row.payload_json) as Partial<ReminderSettings>;
    return {
      profileId,
      enabled: false,
      cadence: 'daily',
      timeOfDay: '20:00',
      daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
      quietHoursStart: '23:00',
      quietHoursEnd: '08:00',
      pausedUntil: null,
      telegramEnabled: true,
      lastNotifiedAt: null,
      ...parsed,
    };
  }
  return {
    profileId,
    enabled: false,
    cadence: 'daily',
    timeOfDay: '20:00',
    daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
    quietHoursStart: '23:00',
    quietHoursEnd: '08:00',
    pausedUntil: null,
    telegramEnabled: true,
    lastNotifiedAt: null,
  };
}

export function saveReminderSettings(settings: ReminderSettings): ReminderSettings {
  db.prepare(`
    INSERT INTO reminder_settings (profile_id, payload_json)
    VALUES (?, ?)
    ON CONFLICT(profile_id) DO UPDATE SET payload_json = excluded.payload_json
  `).run(settings.profileId, JSON.stringify(settings));
  return settings;
}

export function listAllReminderSettings(): ReminderSettings[] {
  const rows = db.prepare('SELECT payload_json FROM reminder_settings').all() as Array<{ payload_json: string }>;
  return rows.map((r) => JSON.parse(r.payload_json) as ReminderSettings);
}

export function savePushSubscription(profileId: string, sub: { endpoint: string } & Record<string, unknown>): void {
  db.prepare(`
    INSERT INTO push_subscriptions (id, profile_id, endpoint, subscription_json, created_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET
      profile_id = excluded.profile_id,
      subscription_json = excluded.subscription_json
  `).run(`push_${Date.now()}`, profileId, sub.endpoint, JSON.stringify(sub), new Date().toISOString());
}

export function listPushSubscriptions(profileId: string): Array<{ id: string; endpoint: string; subscription: Record<string, unknown> }> {
  const rows = db.prepare('SELECT id, endpoint, subscription_json FROM push_subscriptions WHERE profile_id = ?').all(profileId) as Array<{
    id: string;
    endpoint: string;
    subscription_json: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    endpoint: r.endpoint,
    subscription: JSON.parse(r.subscription_json) as Record<string, unknown>,
  }));
}

export function deletePushSubscription(profileId: string, endpoint?: string): void {
  if (endpoint) {
    db.prepare('DELETE FROM push_subscriptions WHERE profile_id = ? AND endpoint = ?').run(profileId, endpoint);
  } else {
    db.prepare('DELETE FROM push_subscriptions WHERE profile_id = ?').run(profileId);
  }
}

// Care Mode Help Requests & Alerts (strictly isolated to mode = 'care')
export function addCareHelpRequest(req: CareHelpRequest): CareHelpRequest {
  db.prepare(`
    INSERT INTO care_help_requests (id, profile_id, summary, exclude_people_note, urgent_safety, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.id,
    req.profileId,
    encryptSensitive(req.summary) || '',
    encryptSensitive(req.excludePeopleNote) || '',
    req.urgentSafety ? 1 : 0,
    req.status,
    req.createdAt
  );
  return req;
}

export function listCareHelpRequests(profileId: string): CareHelpRequest[] {
  const rows = db
    .prepare('SELECT * FROM care_help_requests WHERE profile_id = ? ORDER BY created_at DESC')
    .all(profileId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    profileId: String(r.profile_id),
    summary: decryptSensitive(String(r.summary)) || '',
    excludePeopleNote: decryptSensitive(String(r.exclude_people_note)) || '',
    urgentSafety: Boolean(r.urgent_safety),
    status: String(r.status) as CareHelpRequest['status'],
    createdAt: String(r.created_at),
  }));
}

export function addClinicalAlert(profileId: string, source: string, summary: string): void {
  db.prepare(
    'INSERT INTO clinical_alerts (id, profile_id, source, summary, created_at, acknowledged) VALUES (?, ?, ?, ?, ?, 0)'
  ).run(`alert_${Date.now()}`, profileId, source, encryptSensitive(summary) || '', new Date().toISOString());
}

export function listClinicalAlerts(profileId: string): ClinicalAlertRecord[] {
  const rows = db
    .prepare('SELECT * FROM clinical_alerts WHERE profile_id = ? ORDER BY created_at DESC')
    .all(profileId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    profileId: String(r.profile_id),
    source: String(r.source),
    summary: decryptSensitive(String(r.summary)) || '',
    createdAt: String(r.created_at),
    acknowledged: Boolean(r.acknowledged),
  }));
}

export function wipeProfileData(profileId: string): void {
  const tables = [
    'assessment_answers',
    'fear_entries',
    'habits_answers',
    'habit_cravings',
    'habit_plans',
    'reports',
    'ai_messages',
    'ai_conversations',
    'goals',
    'calendar_events',
    'state_checkins',
    'period_reviews',
    'reminder_settings',
    'push_subscriptions',
    'telegram_links',
    'telegram_link_codes',
    'care_help_requests',
    'clinical_alerts',
    'mind_nodes',
    'personal_dna',
    'decision_lab',
    'assessment_studio_sessions',
    'voice_entries',
    'life_chapters',
    'life_events',
    'memory_capsules',
    'skill_progress',
    'wear_consents',
    'wear_metrics',
    'relationship_members',
    'care_timeline',
    'care_support_plans',
    'granular_consents',
    'data_provenance',
    'consents',
    'universe_edges',
    'universe_antinomies',
    'universe_proposals',
    'universe_preferences',
    'universe_nodes',
    'audit_logs',
  ];
  for (const tbl of tables) {
    try {
      db.prepare(`DELETE FROM ${tbl} WHERE profile_id = ?`).run(profileId);
    } catch {
      // Ignore if table not yet initialized
    }
  }
  try {
    db.prepare('DELETE FROM bridge_shares WHERE author_profile_id = ?').run(profileId);
    db.prepare('DELETE FROM disclosure_grants WHERE owner_profile_id = ?').run(profileId);
    db.prepare('DELETE FROM idempotency_keys WHERE profile_id = ?').run(profileId);
    db.prepare('DELETE FROM v1_hypotheses WHERE profile_id = ?').run(profileId);
    db.prepare('DELETE FROM v1_consent_grants WHERE owner_profile_id = ?').run(profileId);
    db.prepare('DELETE FROM notification_outbox WHERE recipient_profile_id = ?').run(profileId);
    db.prepare('DELETE FROM account_blocks WHERE blocker_profile_id = ?').run(profileId);
    db.prepare('DELETE FROM astrocortex_node_meta WHERE profile_id = ?').run(profileId);
    db.prepare('DELETE FROM astrocortex_edge_meta WHERE profile_id = ?').run(profileId);
    for (const v2Tbl of [
      'dt_dimensions',
      'dt_snapshots',
      'dt_settings',
      'v2_scenarios',
      'v2_dreams',
      'v2_experiments',
      'v2_agent_tasks',
      'v2_life_simulations',
      'v2_creative_projects',
      'v2_narratives',
      'v2_anticipations',
      'v2_social_contacts',
      'v2_research_projects',
      'v2_memory_items',
      'v2_extensions',
      'v2_offline_sync_queue',
      'v2_adaptive_ui_prefs',
      'dt_revisions',
      'v2_agent_approvals',
      'v2_memory_media',
    ]) {
      try {
        db.prepare(`DELETE FROM ${v2Tbl} WHERE profile_id = ?`).run(profileId);
      } catch {
        // Ignore if table not initialized
      }
    }
    try {
      db.prepare('DELETE FROM v2_bridge_transfers WHERE owner_profile_id = ?').run(profileId);
      db.prepare('DELETE FROM v2_bridge_executions WHERE owner_profile_id = ?').run(profileId);
      db.prepare('DELETE FROM v2_duo_initiatives WHERE proposer_profile_id = ?').run(profileId);
      db.prepare('DELETE FROM v2_care_cases WHERE ward_profile_id = ?').run(profileId);
      db.prepare('DELETE FROM v1_pair_invites WHERE creator_profile_id = ?').run(profileId);
    } catch {
      // Ignore
    }
    db.prepare('DELETE FROM server_settings WHERE key = ? OR key = ?').run(
      `sec_consent_epoch:${profileId}`,
      `sec_care_internal_notes_v1:${profileId}`
    );
    const delRow = getServerSetting('sec_care_delegations_v1');
    if (delRow) {
      try {
        const list = JSON.parse(delRow) as Array<{ wardProfileId?: string }>;
        if (Array.isArray(list)) {
          setServerSetting('sec_care_delegations_v1', JSON.stringify(list.filter((d) => d.wardProfileId !== profileId)));
        }
      } catch {
        // Ignore parse error
      }
    }
  } catch {
    // Ignore
  }
}

export function exportProfileData(profileId: string): Record<string, unknown> {
  logAudit(profileId, 'web', 'DATA_EXPORTED', 'Экспорт полного JSON-архива профиля');
  let universeNodes: unknown[] = [];
  let universeAntinomies: unknown[] = [];
  let universeEdges: unknown[] = [];
  try {
    universeNodes = (db.prepare('SELECT id, node_kind, star_type, domain_id, personality_layer, parent_id, privacy_scope, source_kind, verification_status, archived, payload_enc, created_at, updated_at FROM universe_nodes WHERE profile_id = ?').all(profileId) as Array<Record<string, unknown>>).map((r) => ({
      ...r,
      payload: JSON.parse(decryptSensitive(String(r.payload_enc || '')) || '{}'),
      payload_enc: undefined,
    }));
    universeEdges = db.prepare('SELECT id, source_id, target_id, relation_kind, weight, verification_status, archived, created_at FROM universe_edges WHERE profile_id = ?').all(profileId);
    universeAntinomies = (db.prepare('SELECT id, antinomy_type, status, archived, payload_enc, created_at, updated_at FROM universe_antinomies WHERE profile_id = ?').all(profileId) as Array<Record<string, unknown>>).map((r) => ({
      ...r,
      payload: JSON.parse(decryptSensitive(String(r.payload_enc || '')) || '{}'),
      payload_enc: undefined,
    }));
  } catch {
    // Universe tables optional before migration
  }
  // InternalClinicalNote and non-consented partner data are NEVER stored in these tables and remain excluded
  return {
    exportedAt: new Date().toISOString(),
    profile: getProfile(profileId),
    consent: getConsent(profileId),
    answers: listAnswers(profileId),
    fears: listFears(profileId),
    habitsAnswers: listHabitAnswers(profileId),
    habitCravings: listHabitCravings(profileId),
    habitPlans: listHabitPlans(profileId),
    reports: listReports(profileId),
    goals: listGoals(profileId),
    calendarEvents: listCalendarEvents(profileId),
    checkins: listCheckins(profileId),
    periodReviews: listPeriodReviews(profileId),
    conversations: listConversations(profileId).map((c) => ({
      ...c,
      messages: listMessages(profileId, c.id),
    })),
    universe: {
      nodes: universeNodes,
      edges: universeEdges,
      antinomies: universeAntinomies,
    },
    reminderSettings: getReminderSettings(profileId),
    auditLogs: listAuditLogs(profileId),
  };
}
