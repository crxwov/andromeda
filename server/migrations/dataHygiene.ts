import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

export const DATA_HYGIENE_MIGRATION_ID = 'data_hygiene_v1';

export interface DeletionTombstone {
  id: string;
  profileId: string;
  entityType: string;
  entityId: string;
  deletedAt: string;
  reason: string;
}

/**
 * Additive migration for DATA-02 (durable post-commit file cleanup queue + deletion tombstone journal).
 *
 * Backup requirement before running on production:
 *   Stop write traffic/service, then run:
 *   sqlite3 "$DB_PATH" "VACUUM INTO '$DB_PATH.pre-data-hygiene.bak'"
 *
 * Rollback SQL (safe; does not modify user tables or encryption keys):
 *   DROP TABLE IF EXISTS pending_file_deletions;
 *   DROP TABLE IF EXISTS deletion_tombstones;
 *   DELETE FROM migration_history WHERE id = 'data_hygiene_v1';
 */
export function migrateDataHygiene(db: DatabaseSync): { applied: boolean } {
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS pending_file_deletions (
        id TEXT PRIMARY KEY,
        profile_id TEXT NOT NULL,
        file_path TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pending_file_deletions_profile ON pending_file_deletions(profile_id);

      CREATE TABLE IF NOT EXISTS deletion_tombstones (
        id TEXT PRIMARY KEY,
        profile_id TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        deleted_at TEXT NOT NULL,
        reason TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_deletion_tombstones_profile ON deletion_tombstones(profile_id);
      CREATE INDEX IF NOT EXISTS idx_deletion_tombstones_entity ON deletion_tombstones(entity_type, entity_id);
    `);

    let recorded = false;
    const hasHistory = Boolean(
      db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='migration_history'").get()
    );
    if (hasHistory) {
      const existing = db.prepare('SELECT id FROM migration_history WHERE id = ?').get(DATA_HYGIENE_MIGRATION_ID);
      if (!existing) {
        db.prepare('INSERT INTO migration_history (id, applied_at, notes) VALUES (?, ?, ?)').run(
          DATA_HYGIENE_MIGRATION_ID,
          new Date().toISOString(),
          'DATA-02: created pending_file_deletions queue and deletion_tombstones journal table'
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

export function getDeletionJournalPath(): string {
  if (process.env.DEEP_PROFILE_DELETION_JOURNAL_PATH?.trim()) {
    return path.resolve(process.env.DEEP_PROFILE_DELETION_JOURNAL_PATH.trim());
  }
  const dbPath = process.env.DEEP_PROFILE_DB_PATH?.trim();
  const baseDir = dbPath ? path.dirname(path.resolve(dbPath)) : path.resolve(process.cwd(), 'server', 'data');
  return path.join(baseDir, 'deletion-journal.jsonl');
}

/**
 * Append metadata-only deletion tombstones (NEVER deleted user text) to an external append-only JSONL file
 * so deleted records can be re-deleted after restoring an older SQLite backup.
 */
export function appendDeletionTombstonesToJournal(
  entries: DeletionTombstone[],
  journalPath = getDeletionJournalPath()
): void {
  if (!entries.length) return;
  const dir = path.dirname(journalPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const lines = entries.map((e) => JSON.stringify(e)).join('\n') + '\n';
  fs.appendFileSync(journalPath, lines, { encoding: 'utf8', mode: 0o600 });
}

export function readDeletionJournal(journalPath = getDeletionJournalPath()): DeletionTombstone[] {
  if (!fs.existsSync(journalPath)) return [];
  const raw = fs.readFileSync(journalPath, 'utf8');
  const out: DeletionTombstone[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as DeletionTombstone;
      if (parsed && parsed.entityType && parsed.entityId && parsed.profileId) {
        out.push(parsed);
      }
    } catch {
      // Skip malformed line without stopping replay of valid tombstones
    }
  }
  return out;
}
