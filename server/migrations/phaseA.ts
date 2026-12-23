import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { blindIndex, decryptSensitive, encryptSensitive } from '../crypto';

export interface BackupVerificationResult {
  backupPath: string;
  sha256Path: string;
  metaPath: string;
  sha256: string;
  integrityCheck: string;
  rowCounts: Record<string, number>;
  createdAt: string;
}

export function collectTableCounts(db: DatabaseSync): Record<string, number> {
  const tbls = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all() as Array<{ name: string }>;
  const counts: Record<string, number> = {};
  for (const t of tbls) {
    counts[t.name] = (db.prepare(`SELECT COUNT(*) AS c FROM "${t.name}"`).get() as { c: number }).c;
  }
  return counts;
}

export function createVerifiedBackup(sourceDbPath: string, outBackupPath: string): BackupVerificationResult {
  const resolvedSrc = path.resolve(sourceDbPath);
  const resolvedOut = path.resolve(outBackupPath);
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  if (fs.existsSync(resolvedOut)) {
    fs.rmSync(resolvedOut, { force: true });
  }

  const srcDb = new DatabaseSync(resolvedSrc, { readOnly: true });
  try {
    const escaped = resolvedOut.replace(/'/g, "''");
    srcDb.exec(`VACUUM INTO '${escaped}'`);
  } finally {
    srcDb.close();
  }

  const checkDb = new DatabaseSync(resolvedOut, { readOnly: true });
  let integrityCheck = 'error';
  let rowCounts: Record<string, number> = {};
  try {
    const row = checkDb.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
    integrityCheck = row.integrity_check;
    if (integrityCheck !== 'ok') {
      throw new Error(`Backup integrity check failed: ${integrityCheck}`);
    }
    rowCounts = collectTableCounts(checkDb);
  } finally {
    checkDb.close();
  }

  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(resolvedOut)).digest('hex');
  const sha256Path = `${resolvedOut}.sha256`;
  const metaPath = `${resolvedOut}.meta.json`;
  const createdAt = new Date().toISOString();

  fs.writeFileSync(sha256Path, `${sha256}  ${path.basename(resolvedOut)}\n`, 'utf8');
  const result: BackupVerificationResult = {
    backupPath: resolvedOut,
    sha256Path,
    metaPath,
    sha256,
    integrityCheck,
    rowCounts,
    createdAt,
  };
  fs.writeFileSync(metaPath, JSON.stringify(result, null, 2), 'utf8');
  return result;
}

export function verifyBackupIntegrity(backupPath: string): { ok: boolean; sha256Matches: boolean; integrityCheck: string; rowCounts: Record<string, number> } {
  const resolved = path.resolve(backupPath);
  const shaPath = `${resolved}.sha256`;
  const actualSha = crypto.createHash('sha256').update(fs.readFileSync(resolved)).digest('hex');
  let sha256Matches = true;
  if (fs.existsSync(shaPath)) {
    const expected = fs.readFileSync(shaPath, 'utf8').trim().split(/\s+/)[0];
    sha256Matches = expected === actualSha;
  }
  const db = new DatabaseSync(resolved, { readOnly: true });
  try {
    const integrityCheck = (db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check;
    const rowCounts = collectTableCounts(db);
    return {
      ok: sha256Matches && integrityCheck === 'ok',
      sha256Matches,
      integrityCheck,
      rowCounts,
    };
  } finally {
    db.close();
  }
}

export function restoreFromBackup(backupPath: string, targetDbPath: string): void {
  const check = verifyBackupIntegrity(backupPath);
  if (!check.ok) {
    throw new Error(`Cannot restore invalid backup: integrity=${check.integrityCheck}, sha256=${check.sha256Matches}`);
  }
  const resolvedTarget = path.resolve(targetDbPath);
  fs.mkdirSync(path.dirname(resolvedTarget), { recursive: true });
  for (const suffix of ['', '-wal', '-shm']) {
    if (fs.existsSync(`${resolvedTarget}${suffix}`)) {
      fs.rmSync(`${resolvedTarget}${suffix}`, { force: true });
    }
  }
  fs.copyFileSync(path.resolve(backupPath), resolvedTarget);
}

function hasColumn(db: DatabaseSync, table: string, col: string): boolean {
  const cols = db.prepare(`PRAGMA table_info("${table}")`).all() as Array<{ name: string }>;
  return cols.some((c) => c.name === col);
}

function hasTable(db: DatabaseSync, table: string): boolean {
  const row = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);
  return Boolean(row);
}

function encryptIfNeeded(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  return encryptSensitive(v);
}

function decryptIfEnc(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null;
  const dec = decryptSensitive(v);
  return dec === null ? v : dec;
}

export function migrateUpPhaseA(db: DatabaseSync): void {
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS migration_history (
        id TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL,
        notes TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS auth_accounts (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        account_role TEXT NOT NULL DEFAULT 'owner' CHECK (account_role IN ('owner', 'member', 'specialist', 'care_admin')),
        allowed_profile_ids_json TEXT NOT NULL DEFAULT '[]',
        auto_lock_minutes INTEGER NOT NULL DEFAULT 30,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS granular_consents (
        profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        scope TEXT NOT NULL CHECK (
          scope IN (
            'ai_dialogue',
            'memory_extraction',
            'proactive_checkin',
            'solo_to_duo_bridge',
            'solo_to_care_bridge',
            'media_vault',
            'wear_telemetry'
          )
        ),
        granted INTEGER NOT NULL DEFAULT 0,
        purpose TEXT NOT NULL,
        recipient TEXT NOT NULL,
        retention_note TEXT NOT NULL,
        granted_at TEXT,
        revoked_at TEXT,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (profile_id, scope)
      );

      CREATE TABLE IF NOT EXISTS disclosure_grants (
        id TEXT PRIMARY KEY,
        relationship_id TEXT NOT NULL REFERENCES relationships(id) ON DELETE CASCADE,
        owner_profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        target_scope TEXT NOT NULL,
        item_ref_id TEXT NOT NULL DEFAULT '*',
        level INTEGER NOT NULL CHECK (level IN (1, 2, 3, 4, 5)),
        granted INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        revoked_at TEXT
      );

      CREATE TABLE IF NOT EXISTS data_provenance (
        id TEXT PRIMARY KEY,
        profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        source_kind TEXT NOT NULL CHECK (
          source_kind IN (
            'user_reported',
            'user_confirmed',
            'observed_metric',
            'screening_result',
            'ai_inferred',
            'ai_hypothesis',
            'unknown',
            'duo_shared'
          )
        ),
        confidence TEXT NOT NULL DEFAULT 'unspecified',
        user_confirmed INTEGER NOT NULL DEFAULT 0,
        disputed_by_user INTEGER NOT NULL DEFAULT 0,
        disputed_reason TEXT,
        valid_until TEXT,
        version INTEGER NOT NULL DEFAULT 1,
        payload_enc TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    if (!hasColumn(db, 'auth_sessions', 'account_id')) {
      db.exec('ALTER TABLE auth_sessions ADD COLUMN account_id TEXT');
    }
    if (!hasColumn(db, 'auth_sessions', 'bound_role')) {
      db.exec("ALTER TABLE auth_sessions ADD COLUMN bound_role TEXT DEFAULT 'owner'");
    }
    if (!hasColumn(db, 'telegram_links', 'chat_id_hmac')) {
      db.exec('ALTER TABLE telegram_links ADD COLUMN chat_id_hmac TEXT');
    }
    db.exec('CREATE INDEX IF NOT EXISTS idx_telegram_links_hmac ON telegram_links(chat_id_hmac)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_disclosure_rel_owner ON disclosure_grants(relationship_id, owner_profile_id)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_provenance_entity ON data_provenance(profile_id, entity_type, entity_id)');

    // Seed adult clinical CARE profile cleanly without disturbing existing profiles
    const now = new Date().toISOString();
    db.prepare(`
      INSERT OR IGNORE INTO profiles (
        id, display_name, mode, age_group, care_role, guardian_consent, institution_approved,
        is_fictional_test, preferred_style, daily_available_minutes, country_code, created_at
      ) VALUES (?, ?, 'care', 'adult', 'specialist', 1, 1, 0, 'detailed_analytical', 30, 'RU', ?)
    `).run('care-adult-default', 'Специалист / Консультант (CARE)', now);

    // Non-destructively upgrade legacy single-user auth in server_settings -> auth_accounts
    const uRow = db.prepare("SELECT value FROM server_settings WHERE key = 'auth_username'").get() as { value?: string } | undefined;
    const hRow = db.prepare("SELECT value FROM server_settings WHERE key = 'auth_password_hash'").get() as { value?: string } | undefined;
    const lRow = db.prepare("SELECT value FROM server_settings WHERE key = 'auth_auto_lock_minutes'").get() as { value?: string } | undefined;
    if (uRow?.value && hRow?.value) {
      const decUser = decryptIfEnc(uRow.value) || 'owner';
      const decHash = decryptIfEnc(hRow.value) || '';
      const lockMin = Number(decryptIfEnc(lRow?.value) || 30) || 30;
      const allProfileIds = (db.prepare('SELECT id FROM profiles').all() as Array<{ id: string }>).map((p) => p.id);
      if (decHash) {
        db.prepare(`
          INSERT OR IGNORE INTO auth_accounts (id, username, password_hash, account_role, allowed_profile_ids_json, auto_lock_minutes, created_at)
          VALUES (?, ?, ?, 'owner', ?, ?, ?)
        `).run('acct_legacy_owner', decUser, decHash, JSON.stringify(allProfileIds), lockMin, now);
      }
    }

    // Additively copy legacy consents & wear_consents into granular_consents
    const consentRows = db.prepare('SELECT * FROM consents').all() as Array<{
      profile_id: string;
      granted: number;
      granted_at: string | null;
      revoked_at: string | null;
    }>;
    for (const c of consentRows) {
      db.prepare(`
        INSERT OR IGNORE INTO granular_consents (
          profile_id, scope, granted, purpose, recipient, retention_note, granted_at, revoked_at, updated_at
        ) VALUES (?, 'ai_dialogue', ?, ?, ?, ?, ?, ?, ?)
      `).run(
        c.profile_id,
        c.granted,
        'Структурирование ответов и диалог с ИИ-ассистентом',
        'Настроенный ИИ-провайдер (без хранения на стороне провайдера)',
        'До отзыва пользователем или удаления профиля',
        c.granted_at,
        c.revoked_at,
        now
      );
    }

    if (hasTable(db, 'wear_consents')) {
      const wearRows = db.prepare('SELECT profile_id, payload_json FROM wear_consents').all() as Array<{
        profile_id: string;
        payload_json: string;
      }>;
      for (const w of wearRows) {
        try {
          const parsed = JSON.parse(w.payload_json) as { sleep?: boolean; activity?: boolean; heartRate?: boolean; recovery?: boolean };
          const anyWear = Boolean(parsed.sleep || parsed.activity || parsed.heartRate || parsed.recovery);
          db.prepare(`
            INSERT OR IGNORE INTO granular_consents (
              profile_id, scope, granted, purpose, recipient, retention_note, granted_at, revoked_at, updated_at
            ) VALUES (?, 'wear_telemetry', ?, ?, ?, ?, ?, ?, ?)
          `).run(
            w.profile_id,
            anyWear ? 1 : 0,
            'Контекстный учёт сна, активности и пульса',
            'Локальный расчётный модуль и ИИ при разрешении',
            'По выбранным категориям',
            anyWear ? now : null,
            anyWear ? null : now,
            now
          );
        } catch {
          // Ignore malformed wear_consents JSON
        }
      }
    }

    // Upgrade previously unencrypted columns in-place safely (idempotent)
    const fears = db.prepare('SELECT id, name FROM fear_entries').all() as Array<{ id: string; name: string }>;
    for (const f of fears) {
      if (f.name && !f.name.startsWith('enc:v1:')) {
        db.prepare('UPDATE fear_entries SET name = ? WHERE id = ?').run(encryptIfNeeded(f.name) || '', f.id);
      }
    }

    const ansRows = db
      .prepare('SELECT id, topic_tag, choice_label, rationale FROM assessment_answers')
      .all() as Array<{ id: string; topic_tag: string; choice_label: string | null; rationale: string | null }>;
    for (const a of ansRows) {
      const nextTag = a.topic_tag && !a.topic_tag.startsWith('enc:v1:') ? encryptIfNeeded(a.topic_tag) : a.topic_tag;
      const nextLabel = a.choice_label && !a.choice_label.startsWith('enc:v1:') ? encryptIfNeeded(a.choice_label) : a.choice_label;
      const nextRat = a.rationale && !a.rationale.startsWith('enc:v1:') ? encryptIfNeeded(a.rationale) : a.rationale;
      db.prepare('UPDATE assessment_answers SET topic_tag = ?, choice_label = ?, rationale = ? WHERE id = ?').run(
        nextTag,
        nextLabel,
        nextRat,
        a.id
      );
    }

    const convs = db.prepare('SELECT id, title FROM ai_conversations').all() as Array<{ id: string; title: string }>;
    for (const c of convs) {
      if (c.title && !c.title.startsWith('enc:v1:')) {
        db.prepare('UPDATE ai_conversations SET title = ? WHERE id = ?').run(encryptIfNeeded(c.title) || '', c.id);
      }
    }

    const goals = db.prepare('SELECT id, title, description, subtasks_json FROM goals').all() as Array<{
      id: string;
      title: string;
      description: string;
      subtasks_json: string;
    }>;
    for (const g of goals) {
      const t = g.title && !g.title.startsWith('enc:v1:') ? encryptIfNeeded(g.title) : g.title;
      const d = g.description !== undefined && g.description !== null && !g.description.startsWith('enc:v1:') ? encryptIfNeeded(g.description) : g.description;
      const s = g.subtasks_json && !g.subtasks_json.startsWith('enc:v1:') ? encryptIfNeeded(g.subtasks_json) : g.subtasks_json;
      db.prepare('UPDATE goals SET title = ?, description = ?, subtasks_json = ? WHERE id = ?').run(t || '', d || '', s || '[]', g.id);
    }

    const cals = db.prepare('SELECT id, title, notes, missed_support_note FROM calendar_events').all() as Array<{
      id: string;
      title: string;
      notes: string;
      missed_support_note: string | null;
    }>;
    for (const c of cals) {
      const t = c.title && !c.title.startsWith('enc:v1:') ? encryptIfNeeded(c.title) : c.title;
      const n = c.notes !== undefined && c.notes !== null && !c.notes.startsWith('enc:v1:') ? encryptIfNeeded(c.notes) : c.notes;
      const m = c.missed_support_note && !c.missed_support_note.startsWith('enc:v1:') ? encryptIfNeeded(c.missed_support_note) : c.missed_support_note;
      db.prepare('UPDATE calendar_events SET title = ?, notes = ?, missed_support_note = ? WHERE id = ?').run(t || '', n || '', m, c.id);
    }

    const audits = db.prepare('SELECT id, detail FROM audit_logs').all() as Array<{ id: string; detail: string }>;
    for (const al of audits) {
      if (al.detail && !al.detail.startsWith('enc:v1:')) {
        db.prepare('UPDATE audit_logs SET detail = ? WHERE id = ?').run(encryptIfNeeded(al.detail) || '', al.id);
      }
    }

    const tgLinks = db.prepare('SELECT profile_id, chat_id, username, chat_id_hmac FROM telegram_links').all() as Array<{
      profile_id: string;
      chat_id: string;
      username: string | null;
      chat_id_hmac: string | null;
    }>;
    for (const tg of tgLinks) {
      const rawChatId = decryptIfEnc(tg.chat_id) || tg.chat_id;
      const hmac = tg.chat_id_hmac || blindIndex(rawChatId);
      const encChat = tg.chat_id.startsWith('enc:v1:') ? tg.chat_id : encryptIfNeeded(rawChatId) || tg.chat_id;
      const encUser = tg.username && !tg.username.startsWith('enc:v1:') ? encryptIfNeeded(tg.username) : tg.username;
      db.prepare('UPDATE telegram_links SET chat_id = ?, username = ?, chat_id_hmac = ? WHERE profile_id = ?').run(
        encChat,
        encUser,
        hmac,
        tg.profile_id
      );
    }

    db.prepare(`
      INSERT OR IGNORE INTO migration_history (id, applied_at, notes)
      VALUES ('phaseA_v5', ?, 'Auth accounts/session binding, column encryption upgrade, granular_consents, disclosure_grants, data_provenance')
    `).run(now);

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function rollbackPhaseA(db: DatabaseSync): void {
  db.exec('BEGIN IMMEDIATE;');
  try {
    // Decrypt Phase A upgraded columns back to legacy plaintext cleanly without losing any data
    if (hasTable(db, 'fear_entries')) {
      for (const r of db.prepare('SELECT id, name FROM fear_entries').all() as Array<{ id: string; name: string }>) {
        if (r.name?.startsWith('enc:v1:')) {
          db.prepare('UPDATE fear_entries SET name = ? WHERE id = ?').run(decryptIfEnc(r.name) || '', r.id);
        }
      }
    }
    if (hasTable(db, 'assessment_answers')) {
      for (const r of db.prepare('SELECT id, topic_tag, choice_label, rationale FROM assessment_answers').all() as Array<{
        id: string;
        topic_tag: string;
        choice_label: string | null;
        rationale: string | null;
      }>) {
        db.prepare('UPDATE assessment_answers SET topic_tag = ?, choice_label = ?, rationale = ? WHERE id = ?').run(
          decryptIfEnc(r.topic_tag) || '',
          decryptIfEnc(r.choice_label),
          decryptIfEnc(r.rationale),
          r.id
        );
      }
    }
    if (hasTable(db, 'ai_conversations')) {
      for (const r of db.prepare('SELECT id, title FROM ai_conversations').all() as Array<{ id: string; title: string }>) {
        if (r.title?.startsWith('enc:v1:')) {
          db.prepare('UPDATE ai_conversations SET title = ? WHERE id = ?').run(decryptIfEnc(r.title) || '', r.id);
        }
      }
    }
    if (hasTable(db, 'goals')) {
      for (const r of db.prepare('SELECT id, title, description, subtasks_json FROM goals').all() as Array<{
        id: string;
        title: string;
        description: string;
        subtasks_json: string;
      }>) {
        db.prepare('UPDATE goals SET title = ?, description = ?, subtasks_json = ? WHERE id = ?').run(
          decryptIfEnc(r.title) || '',
          decryptIfEnc(r.description) || '',
          decryptIfEnc(r.subtasks_json) || '[]',
          r.id
        );
      }
    }
    if (hasTable(db, 'calendar_events')) {
      for (const r of db.prepare('SELECT id, title, notes, missed_support_note FROM calendar_events').all() as Array<{
        id: string;
        title: string;
        notes: string;
        missed_support_note: string | null;
      }>) {
        db.prepare('UPDATE calendar_events SET title = ?, notes = ?, missed_support_note = ? WHERE id = ?').run(
          decryptIfEnc(r.title) || '',
          decryptIfEnc(r.notes) || '',
          decryptIfEnc(r.missed_support_note),
          r.id
        );
      }
    }
    if (hasTable(db, 'audit_logs')) {
      for (const r of db.prepare('SELECT id, detail FROM audit_logs').all() as Array<{ id: string; detail: string }>) {
        if (r.detail?.startsWith('enc:v1:')) {
          db.prepare('UPDATE audit_logs SET detail = ? WHERE id = ?').run(decryptIfEnc(r.detail) || '', r.id);
        }
      }
    }
    if (hasTable(db, 'telegram_links')) {
      for (const r of db.prepare('SELECT profile_id, chat_id, username FROM telegram_links').all() as Array<{
        profile_id: string;
        chat_id: string;
        username: string | null;
      }>) {
        db.prepare('UPDATE telegram_links SET chat_id = ?, username = ? WHERE profile_id = ?').run(
          decryptIfEnc(r.chat_id) || r.chat_id,
          decryptIfEnc(r.username),
          r.profile_id
        );
      }
    }

    // Remove Phase A additive schema only (never dropping v3/v4 tables!)
    db.exec(`
      DROP TABLE IF EXISTS disclosure_grants;
      DROP TABLE IF EXISTS granular_consents;
      DROP TABLE IF EXISTS data_provenance;
      DROP TABLE IF EXISTS auth_accounts;
      DROP TABLE IF EXISTS migration_history;
    `);

    // Remove seeded default adult CARE profile only if it has no dependent user records
    const hasCareChildren =
      (db.prepare('SELECT COUNT(*) AS c FROM care_help_requests WHERE profile_id = ?').get('care-adult-default') as { c: number }).c > 0 ||
      (db.prepare('SELECT COUNT(*) AS c FROM assessment_answers WHERE profile_id = ?').get('care-adult-default') as { c: number }).c > 0;
    if (!hasCareChildren) {
      db.prepare('DELETE FROM profiles WHERE id = ?').run('care-adult-default');
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

// CLI execution when invoked directly
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const cmd = process.argv[2] || 'backup';
  const dbPath = path.resolve(process.env.DEEP_PROFILE_DB_PATH || path.join(process.cwd(), 'server', 'data', 'deep-profile.sqlite'));
  if (cmd === 'backup') {
    const out = process.argv[3] || path.join(process.cwd(), 'server', 'backups', `deep-profile-pre-phaseA-${Date.now()}.sqlite`);
    const info = createVerifiedBackup(dbPath, out);
    console.log(JSON.stringify(info, null, 2));
  } else if (cmd === 'verify') {
    const target = process.argv[3];
    if (!target) throw new Error('Specify backup path');
    console.log(JSON.stringify(verifyBackupIntegrity(target), null, 2));
  } else if (cmd === 'up') {
    const db = new DatabaseSync(dbPath);
    migrateUpPhaseA(db);
    db.close();
    console.log('Phase A migration applied cleanly.');
  } else if (cmd === 'rollback') {
    const db = new DatabaseSync(dbPath);
    rollbackPhaseA(db);
    db.close();
    console.log('Phase A rollback completed cleanly.');
  } else if (cmd === 'restore') {
    const bk = process.argv[3];
    if (!bk) throw new Error('Specify backup path');
    restoreFromBackup(bk, dbPath);
    console.log(`Restored ${dbPath} from ${bk}`);
  }
}
