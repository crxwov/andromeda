import type { DatabaseSync } from 'node:sqlite';

export const PHASE10_MIGRATION_ID = 'phase10_hardening';

/**
 * Additive, idempotent, reversible migration for Phase 10:
 * - dt_revisions: immutable Digital Twin revision history
 * - v2_agent_approvals: one-time payload/target-bound approval tokens preventing replay & substitution
 * - v2_memory_media: real AES-256-GCM encrypted EXIF-stripped image storage for Multimodal Memory
 * - v2_bridge_executions: BRIDGE 2.0 execution & revocation audit records
 */
export function migratePhase10(db: DatabaseSync): { applied: boolean; version: string } {
  db.exec(`
    CREATE TABLE IF NOT EXISTS dt_revisions (
      id TEXT PRIMARY KEY,
      dimension_id TEXT NOT NULL,
      profile_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      change_reason TEXT NOT NULL,
      verification_status TEXT NOT NULL,
      state_class TEXT NOT NULL,
      snapshot_enc TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_dt_rev_dim ON dt_revisions(dimension_id, version DESC);

    CREATE TABLE IF NOT EXISTS v2_agent_approvals (
      approval_id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      profile_id TEXT NOT NULL,
      account_id TEXT,
      action_type TEXT NOT NULL,
      target_module TEXT NOT NULL,
      payload_sha256 TEXT NOT NULL,
      required_scope TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_agent_app_task ON v2_agent_approvals(task_id, consumed_at);

    CREATE TABLE IF NOT EXISTS v2_memory_media (
      memory_id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      byte_size INTEGER NOT NULL,
      original_sha256 TEXT NOT NULL,
      stripped_sha256 TEXT NOT NULL,
      exif_stripped INTEGER NOT NULL DEFAULT 1,
      media_bytes_enc TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_mem_media_prof ON v2_memory_media(profile_id);

    CREATE TABLE IF NOT EXISTS v2_bridge_executions (
      id TEXT PRIMARY KEY,
      transfer_id TEXT NOT NULL,
      owner_profile_id TEXT NOT NULL,
      destination_space TEXT NOT NULL,
      object_count INTEGER NOT NULL,
      status TEXT NOT NULL,
      note TEXT,
      executed_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_br_exec_tr ON v2_bridge_executions(transfer_id, executed_at DESC);
  `);

  const existing = db.prepare('SELECT id FROM migration_history WHERE id = ?').get(PHASE10_MIGRATION_ID) as
    | { id: string }
    | undefined;
  if (!existing) {
    db.prepare('INSERT INTO migration_history (id, applied_at, notes) VALUES (?, ?, ?)').run(
      PHASE10_MIGRATION_ID,
      new Date().toISOString(),
      'Phase 10 hardening: dt_revisions, v2_agent_approvals (one-time payload binding), v2_memory_media (EXIF-stripped encrypted blobs), v2_bridge_executions'
    );
    return { applied: true, version: PHASE10_MIGRATION_ID };
  }
  return { applied: false, version: PHASE10_MIGRATION_ID };
}

export function rollbackPhase10(db: DatabaseSync): { rolledBack: boolean; version: string } {
  db.exec(`
    DROP TABLE IF EXISTS v2_bridge_executions;
    DROP TABLE IF EXISTS v2_memory_media;
    DROP TABLE IF EXISTS v2_agent_approvals;
    DROP TABLE IF EXISTS dt_revisions;
    DELETE FROM migration_history WHERE id = 'phase10_hardening';
  `);
  return { rolledBack: true, version: PHASE10_MIGRATION_ID };
}
