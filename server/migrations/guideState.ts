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
export const GUIDE_STATE_V2_MIGRATION_ID = 'guide_state_v2';

/**
 * Additive idempotent migration adding adaptive guidance level and
 * allowlisted step-by-step scenario progress metadata (zero diary/answer text).
 * Safe on existing guide_state_v1 rows.
 */
export function migrateGuideStateV2(db: DatabaseSync): { applied: boolean } {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const cols = new Set(
      (db.prepare('PRAGMA table_info(guide_state_sync)').all() as Array<{ name: string }>).map((c) => c.name)
    );
    if (!cols.has('guidance_level')) {
      db.exec("ALTER TABLE guide_state_sync ADD COLUMN guidance_level TEXT NOT NULL DEFAULT 'STANDARD'");
    }
    if (!cols.has('scenarios_json')) {
      db.exec("ALTER TABLE guide_state_sync ADD COLUMN scenarios_json TEXT NOT NULL DEFAULT '{}'");
    }
    if (!cols.has('schema_version')) {
      db.exec('ALTER TABLE guide_state_sync ADD COLUMN schema_version INTEGER NOT NULL DEFAULT 2');
    }

    let recorded = false;
    const hasHistory = Boolean(
      db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='migration_history'").get()
    );
    if (hasHistory) {
      const existing = db.prepare('SELECT id FROM migration_history WHERE id = ?').get(GUIDE_STATE_V2_MIGRATION_ID);
      if (!existing) {
        db.prepare('INSERT INTO migration_history (id, applied_at, notes) VALUES (?, ?, ?)').run(
          GUIDE_STATE_V2_MIGRATION_ID,
          new Date().toISOString(),
          'Adaptive guidance level and allowlisted scenario progress metadata (no personal content)'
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
