import type { DatabaseSync } from 'node:sqlite';

export const AUTH_INVITES_MIGRATION_ID = 'auth_invites_v1';

/**
 * Additive migration for SEC-02 (single-use invite codes for closed public registration).
 *
 * Backup requirement before running on production:
 *   sqlite3 "$DB_PATH" ".backup '$DB_PATH.pre-auth-invites.bak'"
 *
 * Rollback SQL (safe; does not affect existing user accounts or encrypted data):
 *   DROP TABLE IF EXISTS auth_invites;
 *   DELETE FROM migration_history WHERE id = 'auth_invites_v1';
 */
export function migrateAuthInvites(db: DatabaseSync): { applied: boolean } {
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS auth_invites (
        id TEXT PRIMARY KEY,
        code_hash TEXT NOT NULL UNIQUE,
        created_by_account_id TEXT,
        label TEXT NOT NULL DEFAULT '',
        intended_role TEXT NOT NULL DEFAULT 'member',
        expires_at TEXT NOT NULL,
        consumed_at TEXT,
        consumed_by_account_id TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_auth_invites_expires ON auth_invites(expires_at);
      CREATE INDEX IF NOT EXISTS idx_auth_invites_consumed ON auth_invites(consumed_at);

      CREATE TABLE IF NOT EXISTS profile_bind_consents (
        id TEXT PRIMARY KEY,
        profile_id TEXT NOT NULL,
        granted_by_account_id TEXT NOT NULL,
        target_username TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        consumed_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_profile_bind_consents_pid ON profile_bind_consents(profile_id);
    `);

    let recorded = false;
    const hasHistory = Boolean(
      db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='migration_history'").get()
    );
    if (hasHistory) {
      const existing = db.prepare('SELECT id FROM migration_history WHERE id = ?').get(AUTH_INVITES_MIGRATION_ID);
      if (!existing) {
        db.prepare('INSERT INTO migration_history (id, applied_at, notes) VALUES (?, ?, ?)').run(
          AUTH_INVITES_MIGRATION_ID,
          new Date().toISOString(),
          'SEC-02: created auth_invites table for hashed single-use registration invites'
        );
        recorded = true;
      }
    }

    db.exec('COMMIT;');
    return { applied: recorded };
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore secondary rollback failure
    }
    throw err;
  }
}
