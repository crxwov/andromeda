import type { DatabaseSync } from 'node:sqlite';

export const GUIDE_STATE_MIGRATION_ID = 'guide_state_v1';

/**
 * Additive migration for cross-device ANDROMEDA GUIDE sync.
 * Stores ONLY strict allowlisted UI onboarding flags (never diary text, messages, or secrets).
 *
 * Backup requirement before running on production:
 *   VACUUM INTO '$BACKUP_PATH';
 *
 * Rollback SQL (lossless for user profiles, diaries, spheres, DUO, and encrypted payloads):
 *   DROP TABLE IF EXISTS guide_state_sync;
 *   DELETE FROM migration_history WHERE id = 'guide_state_v1';
 */
export function migrateGuideState(db: DatabaseSync): { applied: boolean } {
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS guide_state_sync (
        owner_key TEXT PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'NOT_STARTED',
        tour_step INTEGER NOT NULL DEFAULT 0,
        hints_enabled INTEGER NOT NULL DEFAULT 1,
        hints_dismissed_json TEXT NOT NULL DEFAULT '{}',
        milestones_json TEXT NOT NULL DEFAULT '{}',
        features_visited_json TEXT NOT NULL DEFAULT '{}',
        last_client_op_id TEXT,
        revision INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_guide_state_updated ON guide_state_sync(updated_at);
    `);

    let recorded = false;
    const hasHistory = Boolean(
      db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='migration_history'").get()
    );
    if (hasHistory) {
      const existing = db.prepare('SELECT id FROM migration_history WHERE id = ?').get(GUIDE_STATE_MIGRATION_ID);
      if (!existing) {
        db.prepare('INSERT INTO migration_history (id, applied_at, notes) VALUES (?, ?, ?)').run(
          GUIDE_STATE_MIGRATION_ID,
          new Date().toISOString(),
          'Cross-device ANDROMEDA GUIDE sync table (allowlisted onboarding metadata only)'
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
