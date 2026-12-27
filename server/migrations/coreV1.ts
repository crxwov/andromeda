import type { DatabaseSync } from 'node:sqlite';

export const CORE_V1_MIGRATION_ID = 'core_v1';

/**
 * Additive, idempotent, reversible SQLite migration implementing Spec v1.0 & Master Prompt core:
 * - Persistent Idempotency-Key deduplication
 * - Transactional notification outbox (max 1 reminder per thread+recipient)
 * - Account blocking list
 * - Pair deletion scheduling (24h operational SLA tracker)
 * - /v1 DUO Threads (two-way reconciliation, clearing first confirm on new message)
 * - /v1 DUO Meetups (UTC + source timezone, versioned updates -> 409 on stale)
 * - /v1 DUO Shared Moments (EXIF-stripped JPEG/PNG/WebP <=10MB, server-checked)
 * - /v1 Purpose-specific ConsentGrants (per-request content_ids + epoch + expiry)
 * - /v1 Hypotheses (13-field Hypothesis Passport with 7 canonical statuses)
 * - /v1 Pair Invites (128-bit token hash, explicit creator approval, atomic bind, 1 active pair)
 *
 * ZERO destructive changes to existing tables or profiles.
 */
export function migrateCoreV1(db: DatabaseSync): { applied: boolean; version: string } {
  db.exec(`
    CREATE TABLE IF NOT EXISTS idempotency_keys (
      key TEXT NOT NULL,
      profile_id TEXT NOT NULL,
      route TEXT NOT NULL,
      request_hash TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      response_enc TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      PRIMARY KEY (profile_id, route, key)
    );
    CREATE INDEX IF NOT EXISTS idx_idempotency_exp ON idempotency_keys(expires_at);

    CREATE TABLE IF NOT EXISTS notification_outbox (
      id TEXT PRIMARY KEY,
      recipient_profile_id TEXT NOT NULL,
      pair_id TEXT,
      thread_id TEXT,
      event_kind TEXT NOT NULL,
      payload_enc TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      dedup_key TEXT UNIQUE,
      created_at TEXT NOT NULL,
      deliver_after TEXT NOT NULL,
      sent_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_outbox_pending ON notification_outbox(status, deliver_after);
    CREATE INDEX IF NOT EXISTS idx_outbox_pair ON notification_outbox(pair_id);

    CREATE TABLE IF NOT EXISTS account_blocks (
      blocker_profile_id TEXT NOT NULL,
      blocked_profile_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (blocker_profile_id, blocked_profile_id)
    );

    CREATE TABLE IF NOT EXISTS pair_deletion_jobs (
      pair_id TEXT PRIMARY KEY,
      initiated_by_profile_id TEXT NOT NULL,
      scheduled_delete_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'scheduled',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS v1_pairs (
      id TEXT PRIMARY KEY,
      participant_a_id TEXT NOT NULL,
      participant_b_id TEXT,
      relationship_type TEXT NOT NULL DEFAULT 'romance',
      status TEXT NOT NULL DEFAULT 'pending',
      version INTEGER NOT NULL DEFAULT 1,
      terminated_at TEXT,
      terminated_by_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v1_pairs_a ON v1_pairs(participant_a_id, status);
    CREATE INDEX IF NOT EXISTS idx_v1_pairs_b ON v1_pairs(participant_b_id, status);

    CREATE TABLE IF NOT EXISTS v1_pair_invites (
      id TEXT PRIMARY KEY,
      pair_id TEXT,
      creator_profile_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      relationship_type TEXT NOT NULL DEFAULT 'romance',
      status TEXT NOT NULL DEFAULT 'pending',
      accepted_by_profile_id TEXT,
      accepted_at TEXT,
      confirmed_at TEXT,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v1_invites_creator ON v1_pair_invites(creator_profile_id, status);

    CREATE TABLE IF NOT EXISTS v1_threads (
      id TEXT PRIMARY KEY,
      pair_id TEXT NOT NULL,
      author_profile_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      version INTEGER NOT NULL DEFAULT 1,
      confirm_a_profile_id TEXT,
      confirm_a_at TEXT,
      confirm_b_profile_id TEXT,
      confirm_b_at TEXT,
      archived_by_json TEXT NOT NULL DEFAULT '[]',
      happened_at TEXT,
      happened_at_precision TEXT NOT NULL DEFAULT 'unknown',
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v1_threads_pair ON v1_threads(pair_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS v1_thread_messages (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL,
      pair_id TEXT NOT NULL,
      sender_profile_id TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      is_substantive INTEGER NOT NULL DEFAULT 1,
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v1_tmsg_thread ON v1_thread_messages(thread_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS v1_meetups (
      id TEXT PRIMARY KEY,
      pair_id TEXT NOT NULL,
      creator_profile_id TEXT NOT NULL,
      recipient_profile_id TEXT NOT NULL,
      proposed_utc TEXT,
      source_timezone TEXT NOT NULL DEFAULT 'UTC',
      status TEXT NOT NULL DEFAULT 'waiting_response',
      version INTEGER NOT NULL DEFAULT 1,
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v1_meetups_pair ON v1_meetups(pair_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS v1_moments (
      id TEXT PRIMARY KEY,
      pair_id TEXT NOT NULL,
      author_profile_id TEXT NOT NULL,
      hidden_by_json TEXT NOT NULL DEFAULT '[]',
      media_mime TEXT,
      media_bytes_enc TEXT,
      media_sha256 TEXT,
      visibility_status TEXT NOT NULL DEFAULT 'visible',
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v1_moments_pair ON v1_moments(pair_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS v1_consent_grants (
      id TEXT PRIMARY KEY,
      owner_profile_id TEXT NOT NULL,
      recipient_scope TEXT NOT NULL,
      purpose TEXT NOT NULL,
      content_ids_json TEXT NOT NULL,
      consent_version INTEGER NOT NULL DEFAULT 1,
      consent_epoch INTEGER NOT NULL DEFAULT 0,
      request_id TEXT,
      issued_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_v1_consents_owner ON v1_consent_grants(owner_profile_id, purpose);

    CREATE TABLE IF NOT EXISTS v1_hypotheses (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'proposed',
      confidence TEXT NOT NULL DEFAULT 'low',
      valid_until TEXT,
      payload_enc TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_v1_hypotheses_profile ON v1_hypotheses(profile_id, status);
  `);

  const existing = db.prepare('SELECT id FROM migration_history WHERE id = ?').get(CORE_V1_MIGRATION_ID) as
    | { id: string }
    | undefined;
  if (!existing) {
    db.prepare('INSERT INTO migration_history (id, applied_at, notes) VALUES (?, ?, ?)').run(
      CORE_V1_MIGRATION_ID,
      new Date().toISOString(),
      'Additive /v1 API core: idempotency, transactional outbox, blocks, pair deletion jobs, threads, meetups, moments, purpose consents, hypotheses'
    );
    return { applied: true, version: CORE_V1_MIGRATION_ID };
  }
  return { applied: false, version: CORE_V1_MIGRATION_ID };
}

export function rollbackCoreV1(db: DatabaseSync): { rolledBack: boolean; version: string } {
  db.exec(`
    DROP TABLE IF EXISTS v1_hypotheses;
    DROP TABLE IF EXISTS v1_consent_grants;
    DROP TABLE IF EXISTS v1_moments;
    DROP TABLE IF EXISTS v1_meetups;
    DROP TABLE IF EXISTS v1_thread_messages;
    DROP TABLE IF EXISTS v1_threads;
    DROP TABLE IF EXISTS v1_pair_invites;
    DROP TABLE IF EXISTS v1_pairs;
    DROP TABLE IF EXISTS pair_deletion_jobs;
    DROP TABLE IF EXISTS account_blocks;
    DROP TABLE IF EXISTS notification_outbox;
    DROP TABLE IF EXISTS idempotency_keys;
    DELETE FROM migration_history WHERE id = 'core_v1';
  `);
  return { rolledBack: true, version: CORE_V1_MIGRATION_ID };
}
