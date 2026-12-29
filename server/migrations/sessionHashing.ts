import type { DatabaseSync } from 'node:sqlite';

export const SESSION_HASHING_MIGRATION_ID = 'auth_session_hashing_v1';

interface TableInfoRow {
  name: string;
}

function getTableColumns(db: DatabaseSync, tableName: string): Set<string> {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as unknown as TableInfoRow[];
  return new Set(rows.map((r) => r.name));
}

function hasTable(db: DatabaseSync, tableName: string): boolean {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(tableName));
}

export interface SessionHashingMigrationResult {
  applied: boolean;
  rebuilt: boolean;
  revokedLegacyRows: number;
  version: string;
}

/**
 * Atomic, resumable migration fixing DEF-HW-01 (plaintext auth_sessions.token).
 * - Guarantees zero plaintext token column and zero plaintext compatibility fallback.
 * - If legacy `token` column exists (or mixed/interrupted schema with both `token` and `token_hash`),
 *   all pre-existing rows are revoked atomically rather than risking unverified/double-hashed sessions.
 */
export function migrateSessionHashing(db: DatabaseSync): SessionHashingMigrationResult {
  let rebuilt = false;
  let revokedLegacyRows = 0;

  db.exec('BEGIN IMMEDIATE;');
  try {
    // Clean up any leftover staging table from an interrupted external run
    if (hasTable(db, 'auth_sessions_next')) {
      db.exec('DROP TABLE auth_sessions_next;');
    }

    if (!hasTable(db, 'auth_sessions')) {
      db.exec(`
        CREATE TABLE auth_sessions (
          token_hash TEXT PRIMARY KEY,
          username TEXT NOT NULL,
          account_id TEXT,
          bound_role TEXT DEFAULT 'owner',
          last_activity_at TEXT NOT NULL,
          expires_at TEXT NOT NULL
        );
      `);
      rebuilt = true;
    } else {
      const cols = getTableColumns(db, 'auth_sessions');
      const hasPlaintextCol = cols.has('token');
      const hasHashCol = cols.has('token_hash');

      if (hasPlaintextCol || !hasHashCol) {
        const cntRow = db.prepare('SELECT COUNT(*) AS c FROM auth_sessions').get() as { c: number };
        revokedLegacyRows = Number(cntRow?.c || 0);

        // Rebuild cleanly without plaintext `token` column; revoke all unverified legacy/mixed sessions
        db.exec(`
          CREATE TABLE auth_sessions_next (
            token_hash TEXT PRIMARY KEY,
            username TEXT NOT NULL,
            account_id TEXT,
            bound_role TEXT DEFAULT 'owner',
            last_activity_at TEXT NOT NULL,
            expires_at TEXT NOT NULL
          );
          DROP TABLE auth_sessions;
          ALTER TABLE auth_sessions_next RENAME TO auth_sessions;
        `);
        rebuilt = true;
      }
    }

    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_auth_sessions_account ON auth_sessions(account_id);
      CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON auth_sessions(expires_at);
    `);

    let recorded = false;
    if (hasTable(db, 'migration_history')) {
      const existing = db.prepare('SELECT id FROM migration_history WHERE id = ?').get(SESSION_HASHING_MIGRATION_ID);
      if (!existing) {
        db.prepare('INSERT INTO migration_history (id, applied_at, notes) VALUES (?, ?, ?)').run(
          SESSION_HASHING_MIGRATION_ID,
          new Date().toISOString(),
          `DEF-HW-01 fix: replaced auth_sessions.token with SHA-256 token_hash PK + indexes; revokedLegacyRows=${revokedLegacyRows}`
        );
        recorded = true;
      }
    }

    db.exec('COMMIT;');
    return {
      applied: rebuilt || recorded,
      rebuilt,
      revokedLegacyRows,
      version: SESSION_HASHING_MIGRATION_ID,
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore secondary rollback failure
    }
    throw err;
  }
}
