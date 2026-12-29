import type { DatabaseSync } from 'node:sqlite';

export const CORE_V2_MIGRATION_ID = 'core_v2';

/**
 * Additive, idempotent, reversible SQLite migration for v4.5.0:
 * - outbox_delivery_state: retry count, backoff timestamp, worker lock token, last error (zero plaintext leaks)
 * - email_otp_challenges: salted SHA-256 OTP hashes, 10m TTL, 60s resend cooldown, 5-attempt lockout
 * - astrocortex_node_meta: favorites, recent visits, epistemic confirmation flag per universe node
 * - astrocortex_edge_meta: canonical semantic relation kind & 6 epistemic statuses (never duplicates nodes)
 * - backup_audit_log: tracks automated backup creation, SHA-256 checksum, rotation & restore drills
 */
export function migrateCoreV2(db: DatabaseSync): { applied: boolean; version: string } {
  db.exec(`
    CREATE TABLE IF NOT EXISTS outbox_delivery_state (
      outbox_id TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      next_attempt_at TEXT NOT NULL,
      locked_by TEXT,
      locked_until TEXT,
      last_error_code TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_outbox_state_next ON outbox_delivery_state(next_attempt_at);

    CREATE TABLE IF NOT EXISTS email_otp_challenges (
      id TEXT PRIMARY KEY,
      email_hmac TEXT NOT NULL,
      code_salt TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      status TEXT NOT NULL DEFAULT 'active',
      expires_at TEXT NOT NULL,
      resend_after TEXT NOT NULL,
      consumed_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_otp_email ON email_otp_challenges(email_hmac, created_at DESC);

    CREATE TABLE IF NOT EXISTS astrocortex_node_meta (
      node_id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      is_favorite INTEGER NOT NULL DEFAULT 0,
      last_visited_at TEXT,
      visit_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ac_node_fav ON astrocortex_node_meta(profile_id, is_favorite);
    CREATE INDEX IF NOT EXISTS idx_ac_node_visit ON astrocortex_node_meta(profile_id, last_visited_at DESC);

    CREATE TABLE IF NOT EXISTS astrocortex_edge_meta (
      edge_id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      semantic_kind TEXT NOT NULL DEFAULT 'related_to',
      semantic_status TEXT NOT NULL DEFAULT 'OBSERVED',
      evidence_note_enc TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ac_edge_prof ON astrocortex_edge_meta(profile_id, semantic_status);

    CREATE TABLE IF NOT EXISTS backup_audit_log (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      byte_size INTEGER NOT NULL,
      action TEXT NOT NULL,
      verified_ok INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
  `);

  const existing = db.prepare('SELECT id FROM migration_history WHERE id = ?').get(CORE_V2_MIGRATION_ID) as
    | { id: string }
    | undefined;
  if (!existing) {
    db.prepare('INSERT INTO migration_history (id, applied_at, notes) VALUES (?, ?, ?)').run(
      CORE_V2_MIGRATION_ID,
      new Date().toISOString(),
      'Additive v4.5.0: outbox retry state, email OTP challenges, Astrocortex graph metadata, backup audit log'
    );
    return { applied: true, version: CORE_V2_MIGRATION_ID };
  }
  return { applied: false, version: CORE_V2_MIGRATION_ID };
}

export function rollbackCoreV2(db: DatabaseSync): { rolledBack: boolean; version: string } {
  db.exec(`
    DROP TABLE IF EXISTS backup_audit_log;
    DROP TABLE IF EXISTS astrocortex_edge_meta;
    DROP TABLE IF EXISTS astrocortex_node_meta;
    DROP TABLE IF EXISTS email_otp_challenges;
    DROP TABLE IF EXISTS outbox_delivery_state;
    DELETE FROM migration_history WHERE id = 'core_v2';
  `);
  return { rolledBack: true, version: CORE_V2_MIGRATION_ID };
}
