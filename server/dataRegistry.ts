import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { decryptSensitive, encryptSensitive } from './crypto';
import {
  appendDeletionTombstonesToJournal,
  readDeletionJournal,
  type DeletionTombstone,
} from './migrations/dataHygiene';

export type DataTableCategory = 'personal' | 'duo_shared' | 'excluded';

export interface TableRegistryEntry {
  table: string;
  category: DataTableCategory;
  ownerColumn?: string;
  exportRule: string;
  wipeRule: string;
  reason?: string;
}

/**
 * Canonical registry of EVERY table in ANDROMEDA SQLite schema (97 tables).
 * Verified by schema invariant test in tests/stage2_security_data.test.mjs:
 * any new table added to migrations without an entry here fails the test.
 */
export const DATA_TABLE_REGISTRY: TableRegistryEntry[] = [
  // --- Personal profile-owned tables (full export for owner, full delete on wipe) ---
  { table: 'ai_conversations', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'ai_messages', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'assessment_answers', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'assessment_studio_sessions', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'astrocortex_edge_meta', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'astrocortex_node_meta', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'audit_logs', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'calendar_events', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'care_help_requests', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'care_support_plans', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'care_timeline', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'clinical_alerts', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'consents', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'data_provenance', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'decision_lab', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'disclosure_grants', category: 'personal', ownerColumn: 'owner_profile_id', exportRule: 'WHERE owner_profile_id = ?', wipeRule: 'DELETE WHERE owner_profile_id = ?' },
  { table: 'dt_dimensions', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'dt_revisions', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'dt_settings', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'dt_snapshots', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'fear_entries', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'goals', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'granular_consents', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'habit_cravings', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'habit_plans', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'habits_answers', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'idempotency_keys', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'life_chapters', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'life_events', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'memory_capsules', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'mind_nodes', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'period_reviews', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'personal_dna', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'push_subscriptions', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (endpoint metadata only)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'device_push_tokens', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (masked metadata only; raw tokens never exported)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'reminder_settings', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'reports', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'skill_progress', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'state_checkins', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'telegram_link_codes', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'telegram_links', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'universe_antinomies', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'universe_edges', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'universe_nodes', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'universe_preferences', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'universe_proposals', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v1_consent_grants', category: 'personal', ownerColumn: 'owner_profile_id', exportRule: 'WHERE owner_profile_id = ?', wipeRule: 'DELETE WHERE owner_profile_id = ?' },
  { table: 'v1_hypotheses', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v2_adaptive_ui_prefs', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v2_agent_approvals', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v2_agent_tasks', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v2_anticipations', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v2_bridge_executions', category: 'personal', ownerColumn: 'owner_profile_id', exportRule: 'WHERE owner_profile_id = ?', wipeRule: 'DELETE WHERE owner_profile_id = ?' },
  { table: 'v2_bridge_transfers', category: 'personal', ownerColumn: 'owner_profile_id', exportRule: 'WHERE owner_profile_id = ?', wipeRule: 'DELETE WHERE owner_profile_id = ?' },
  { table: 'v2_care_cases', category: 'personal', ownerColumn: 'ward_profile_id', exportRule: 'WHERE ward_profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE ward_profile_id = ?' },
  { table: 'v2_creative_projects', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v2_dreams', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v2_experiments', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v2_extensions', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v2_life_simulations', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v2_memory_items', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v2_memory_media', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (metadata only, raw encrypted blob omitted)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v2_narratives', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v2_offline_sync_queue', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v2_research_projects', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v2_scenarios', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'v2_social_contacts', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'voice_entries', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ? + queue voice dir deletion after commit' },
  { table: 'wear_consents', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'wear_metrics', category: 'personal', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ? (decrypt payload_enc)', wipeRule: 'DELETE WHERE profile_id = ?' },
  { table: 'account_blocks', category: 'personal', ownerColumn: 'blocker_profile_id', exportRule: 'WHERE blocker_profile_id = ?', wipeRule: 'DELETE WHERE blocker_profile_id = ?' },
  { table: 'notification_outbox', category: 'personal', ownerColumn: 'recipient_profile_id', exportRule: 'WHERE recipient_profile_id = ? (neutral metadata only)', wipeRule: 'DELETE WHERE recipient_profile_id = ?' },

  // --- Shared DUO tables (strict own-authored export; wipe NEVER deletes partner-authored rows) ---
  { table: 'bridge_shares', category: 'duo_shared', ownerColumn: 'author_profile_id', exportRule: 'WHERE author_profile_id = ? ONLY (never partner drafts/content)', wipeRule: 'DELETE WHERE author_profile_id = ? (keeps partner shares)' },
  { table: 'v1_threads', category: 'duo_shared', ownerColumn: 'author_profile_id', exportRule: 'WHERE author_profile_id = ? ONLY (partner thread payloads excluded)', wipeRule: 'DELETE own authored messages; keep thread shell if partner wrote replies; delete own thread if no partner messages' },
  { table: 'v1_thread_messages', category: 'duo_shared', ownerColumn: 'sender_profile_id', exportRule: 'WHERE sender_profile_id = ? ONLY (never partner messages)', wipeRule: 'DELETE WHERE sender_profile_id = ? (keeps partner messages)' },
  { table: 'v1_moments', category: 'duo_shared', ownerColumn: 'author_profile_id', exportRule: 'WHERE author_profile_id = ? ONLY (never partner moments)', wipeRule: 'DELETE WHERE author_profile_id = ? (keeps partner moments)' },
  { table: 'v1_meetups', category: 'duo_shared', ownerColumn: 'creator_profile_id', exportRule: 'WHERE creator_profile_id = ? ONLY (never partner meetup drafts)', wipeRule: 'DELETE WHERE creator_profile_id = ? (keeps partner meetups)' },
  { table: 'v1_pair_invites', category: 'duo_shared', ownerColumn: 'creator_profile_id', exportRule: 'WHERE creator_profile_id = ? (hash omitted)', wipeRule: 'DELETE WHERE creator_profile_id = ?; CLEAR accepted_by_profile_id = NULL where accepted_by_profile_id = ?' },
  { table: 'v1_pairs', category: 'duo_shared', exportRule: 'Own pair membership metadata only (status, relationship_type, timestamps)', wipeRule: 'SET status = terminated if active; preserve partner record' },
  { table: 'pair_deletion_jobs', category: 'duo_shared', ownerColumn: 'initiated_by_profile_id', exportRule: 'WHERE initiated_by_profile_id = ?', wipeRule: 'DELETE WHERE initiated_by_profile_id = ?' },
  { table: 'v2_duo_initiatives', category: 'duo_shared', ownerColumn: 'proposer_profile_id', exportRule: 'WHERE proposer_profile_id = ? ONLY', wipeRule: 'DELETE WHERE proposer_profile_id = ? (keeps partner initiatives)' },
  { table: 'relationship_members', category: 'duo_shared', ownerColumn: 'profile_id', exportRule: 'WHERE profile_id = ?', wipeRule: 'DELETE WHERE profile_id = ? (keeps partner membership)' },
  { table: 'relationship_messages', category: 'duo_shared', exportRule: 'Decrypt rows in own relationships; include ONLY where senderProfileId/authorProfileId/profileId == self', wipeRule: 'Delete ONLY rows authored by self; preserve partner messages' },
  { table: 'relationship_shared_items', category: 'duo_shared', exportRule: 'Decrypt rows in own relationships; include ONLY where authorProfileId/profileId == self', wipeRule: 'Delete ONLY rows authored by self; preserve partner items' },
  { table: 'relationship_cases', category: 'duo_shared', exportRule: 'Excluded from personal export unless single author matches self (never partner notes)', wipeRule: 'Delete ONLY if owner/author matches self; preserve partner case data' },
  { table: 'relationships', category: 'duo_shared', exportRule: 'Membership metadata only (id, created_at)', wipeRule: 'Preserve row while partner membership exists' },

  // --- Excluded system / auth / internal tables ---
  { table: 'profiles', category: 'excluded', exportRule: 'Exported separately as top-level profile object', wipeRule: 'Preserved unless deleteAccount is requested for non-default profile', reason: 'Top-level entity' },
  { table: 'auth_accounts', category: 'excluded', exportRule: 'Never exported (password hashes & multi-user bindings)', wipeRule: 'Deleted only on explicit deleteAccount=true (blocks last owner if other users exist)', reason: 'Authentication credentials' },
  { table: 'auth_sessions', category: 'excluded', exportRule: 'Never exported (session token hashes)', wipeRule: 'Revoked on deleteAccount=true', reason: 'Ephemeral session security' },
  { table: 'auth_invites', category: 'excluded', exportRule: 'Never exported (invite code hashes)', wipeRule: 'Deleted created_by_account_id rows on deleteAccount=true', reason: 'System invite hashes' },
  { table: 'profile_bind_consents', category: 'excluded', exportRule: 'Never exported (internal authorization grants)', wipeRule: 'Deleted WHERE profile_id = ? on wipe', reason: 'Internal authorization state' },
  { table: 'server_settings', category: 'excluded', exportRule: 'Never exported (AI keys, Telegram token, specialist internal notes)', wipeRule: 'Delete only per-profile keys (sec_consent_epoch:<pid>, sec_care_internal_notes_v1:<pid>) and filter sec_care_delegations_v1', reason: 'Global secrets & specialist internal notes' },
  { table: 'migration_history', category: 'excluded', exportRule: 'Never exported', wipeRule: 'Never deleted', reason: 'Schema migration ledger' },
  { table: 'backup_audit_log', category: 'excluded', exportRule: 'Never exported', wipeRule: 'Never deleted', reason: 'Ops backup metadata' },
  { table: 'email_otp_challenges', category: 'excluded', exportRule: 'Never exported', wipeRule: 'Never deleted by profile wipe', reason: 'OTP security table' },
  { table: 'outbox_delivery_state', category: 'excluded', exportRule: 'Never exported', wipeRule: 'Orphaned rows cleaned on notification_outbox delete', reason: 'Internal worker lock state' },
  { table: 'pending_file_deletions', category: 'excluded', exportRule: 'Never exported', wipeRule: 'Written during wipe and cleared after file unlink succeeds', reason: 'Internal durable file cleanup queue' },
  { table: 'deletion_tombstones', category: 'excluded', exportRule: 'Never exported (internal deletion replay ledger)', wipeRule: 'Appended on wipe (metadata only, zero personal text)', reason: 'Post-restore deletion replay journal' },
  { table: 'guide_state_sync', category: 'excluded', exportRule: 'Allowlisted onboarding metadata only (never diary/messages); accessible via GET /api/guide/state', wipeRule: 'Deleted on account wipe (profile:/account: metadata only)', reason: 'Cross-device UI onboarding state' },
  { table: 'telegram_processed_updates', category: 'excluded', exportRule: 'Never exported (Telegram update ID dedup ledger)', wipeRule: 'Never deleted by profile wipe; pruned by TTL/row cap', reason: 'Persistent webhook/polling idempotency table' },
];

export const DATA_REGISTRY_TABLE_NAMES = new Set(DATA_TABLE_REGISTRY.map((e) => e.table));

function tableExists(db: DatabaseSync, table: string): boolean {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name = ?").get(table));
}

function safeDecryptJson(enc: unknown): Record<string, unknown> {
  if (typeof enc !== 'string' || !enc) return {};
  try {
    const plain = decryptSensitive(enc);
    if (!plain) return {};
    const parsed = JSON.parse(plain);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function extractOwnerId(payload: Record<string, unknown>): string | null {
  for (const key of ['senderProfileId', 'sender_profile_id', 'authorProfileId', 'author_profile_id', 'ownerProfileId', 'owner_profile_id', 'createdByProfileId', 'profileId', 'profile_id']) {
    if (typeof payload[key] === 'string' && payload[key]) return String(payload[key]);
  }
  return null;
}

function sanitizeExportRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === 'payload_enc') {
      out.payload = safeDecryptJson(v);
    } else if (k === 'media_bytes_enc' || k === 'token_hash' || k === 'code_hash') {
      // Omit raw encrypted media blobs and secret hashes from JSON export
      continue;
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function exportPersonalAndOwnDuoFromRegistry(
  db: DatabaseSync,
  profileId: string
): { tables: Record<string, unknown[]>; duoSharedOwnOnly: Record<string, unknown[]>; duoRules: Record<string, string> } {
  const tables: Record<string, unknown[]> = {};
  const duoSharedOwnOnly: Record<string, unknown[]> = {};
  const duoRules: Record<string, string> = {};

  for (const entry of DATA_TABLE_REGISTRY) {
    if (entry.category === 'personal' && entry.ownerColumn && tableExists(db, entry.table)) {
      const rows = db
        .prepare(`SELECT * FROM "${entry.table}" WHERE "${entry.ownerColumn}" = ?`)
        .all(profileId) as Array<Record<string, unknown>>;
      tables[entry.table] = rows.map(sanitizeExportRow);
    }
  }

  for (const entry of DATA_TABLE_REGISTRY) {
    if (entry.category !== 'duo_shared' || !tableExists(db, entry.table)) continue;
    duoRules[entry.table] = entry.exportRule;

    if (entry.ownerColumn) {
      const rows = db
        .prepare(`SELECT * FROM "${entry.table}" WHERE "${entry.ownerColumn}" = ?`)
        .all(profileId) as Array<Record<string, unknown>>;
      duoSharedOwnOnly[entry.table] = rows.map(sanitizeExportRow);
    } else if (entry.table === 'v1_pairs') {
      const rows = db
        .prepare(
          'SELECT id, relationship_type, status, created_at, updated_at FROM v1_pairs WHERE participant_a_id = ? OR participant_b_id = ?'
        )
        .all(profileId, profileId) as Array<Record<string, unknown>>;
      duoSharedOwnOnly[entry.table] = rows;
    } else if (entry.table === 'relationships' && tableExists(db, 'relationship_members')) {
      const relIds = (
        db.prepare('SELECT relationship_id FROM relationship_members WHERE profile_id = ?').all(profileId) as Array<{ relationship_id: string }>
      ).map((r) => r.relationship_id);
      duoSharedOwnOnly.relationships = relIds.map((id) =>
        db.prepare('SELECT id, created_at FROM relationships WHERE id = ?').get(id)
      ).filter(Boolean) as unknown[];
    } else if (
      (entry.table === 'relationship_messages' ||
        entry.table === 'relationship_shared_items' ||
        entry.table === 'relationship_cases') &&
      tableExists(db, 'relationship_members')
    ) {
      const relIds = (
        db.prepare('SELECT relationship_id FROM relationship_members WHERE profile_id = ?').all(profileId) as Array<{ relationship_id: string }>
      ).map((r) => r.relationship_id);
      const ownRows: unknown[] = [];
      for (const relId of relIds) {
        const rows = db
          .prepare(`SELECT * FROM "${entry.table}" WHERE relationship_id = ?`)
          .all(relId) as Array<Record<string, unknown>>;
        for (const row of rows) {
          const payload = safeDecryptJson(row.payload_enc);
          if (extractOwnerId(payload) === profileId) {
            ownRows.push({ ...sanitizeExportRow(row), payload });
          }
        }
      }
      duoSharedOwnOnly[entry.table] = ownRows;
    }
  }

  return { tables, duoSharedOwnOnly, duoRules };
}

export interface WipeResult {
  deletedRows: number;
  tombstones: DeletionTombstone[];
  queuedFilePaths: string[];
}

function recordTombstone(
  db: DatabaseSync,
  tombstones: DeletionTombstone[],
  profileId: string,
  entityType: string,
  entityId: string,
  now: string,
  reason = 'profile_wipe'
): void {
  const ts: DeletionTombstone = {
    id: `tmb_${crypto.randomBytes(8).toString('hex')}`,
    profileId,
    entityType,
    entityId,
    deletedAt: now,
    reason,
  };
  tombstones.push(ts);
  if (tableExists(db, 'deletion_tombstones')) {
    db.prepare(
      'INSERT INTO deletion_tombstones (id, profile_id, entity_type, entity_id, deleted_at, reason) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(ts.id, ts.profileId, ts.entityType, ts.entityId, ts.deletedAt, ts.reason);
  }
}

/**
 * Atomic wipe inside an active SQLite transaction (caller must wrap in runInSqliteTx).
 * - Zero empty catch blocks: any unexpected DB error aborts and rolls back cleanly.
 * - Preserves partner-authored rows across ALL shared DUO tables.
 * - Queues filesystem paths into pending_file_deletions for post-commit removal.
 */
export function wipeProfileDataInTx(
  db: DatabaseSync,
  profileId: string,
  opts?: { voiceDirPath?: string; reason?: string }
): WipeResult {
  const now = new Date().toISOString();
  const reason = opts?.reason || 'profile_wipe';
  const tombstones: DeletionTombstone[] = [];
  const queuedFilePaths: string[] = [];
  let deletedRows = 0;

  // Record a top-level profile wipe tombstone so replay clears everything after backup restore
  recordTombstone(db, tombstones, profileId, 'profile_wipe', profileId, now, reason);

  // Queue voice directory for post-commit deletion (never delete files before SQLite COMMIT!)
  if (opts?.voiceDirPath) {
    queuedFilePaths.push(opts.voiceDirPath);
    if (tableExists(db, 'pending_file_deletions')) {
      db.prepare(
        'INSERT INTO pending_file_deletions (id, profile_id, file_path, attempts, last_error, created_at, updated_at) VALUES (?, ?, ?, 0, NULL, ?, ?)'
      ).run(`pfd_${crypto.randomBytes(8).toString('hex')}`, profileId, opts.voiceDirPath, now, now);
    }
  }

  // 1. Clean outbox_delivery_state rows tied to recipient's notification_outbox before deleting outbox
  if (tableExists(db, 'notification_outbox') && tableExists(db, 'outbox_delivery_state')) {
    const res = db
      .prepare('DELETE FROM outbox_delivery_state WHERE outbox_id IN (SELECT id FROM notification_outbox WHERE recipient_profile_id = ?)')
      .run(profileId);
    deletedRows += Number(res.changes || 0);
  }

  // 2. Delete all personal profile-owned tables
  for (const entry of DATA_TABLE_REGISTRY) {
    if (entry.category !== 'personal' || !entry.ownerColumn || !tableExists(db, entry.table)) continue;
    const res = db.prepare(`DELETE FROM "${entry.table}" WHERE "${entry.ownerColumn}" = ?`).run(profileId);
    deletedRows += Number(res.changes || 0);
  }

  // 3. Shared DUO tables: STRICTLY delete/redact ONLY rows authored by profileId (never partner's content!)
  if (tableExists(db, 'bridge_shares')) {
    deletedRows += Number(db.prepare('DELETE FROM bridge_shares WHERE author_profile_id = ?').run(profileId).changes || 0);
  }
  if (tableExists(db, 'v1_thread_messages')) {
    deletedRows += Number(db.prepare('DELETE FROM v1_thread_messages WHERE sender_profile_id = ?').run(profileId).changes || 0);
  }
  if (tableExists(db, 'v1_threads')) {
    // Only delete threads authored by profileId that have NO remaining messages from anyone else
    const ownThreads = db
      .prepare('SELECT id FROM v1_threads WHERE author_profile_id = ?')
      .all(profileId) as Array<{ id: string }>;
    for (const t of ownThreads) {
      const otherMsgs = tableExists(db, 'v1_thread_messages')
        ? (db.prepare('SELECT COUNT(*) AS c FROM v1_thread_messages WHERE thread_id = ? AND sender_profile_id != ?').get(t.id, profileId) as { c: number }).c
        : 0;
      if (otherMsgs === 0) {
        deletedRows += Number(db.prepare('DELETE FROM v1_threads WHERE id = ?').run(t.id).changes || 0);
      } else {
        // Redact own payload while keeping the thread container so partner's replies stay intact
        db.prepare("UPDATE v1_threads SET payload_enc = '{}', updated_at = ? WHERE id = ?").run(now, t.id);
      }
    }
    db.prepare('UPDATE v1_threads SET confirm_a_profile_id = NULL WHERE confirm_a_profile_id = ?').run(profileId);
    db.prepare('UPDATE v1_threads SET confirm_b_profile_id = NULL WHERE confirm_b_profile_id = ?').run(profileId);
  }
  if (tableExists(db, 'v1_moments')) {
    deletedRows += Number(db.prepare('DELETE FROM v1_moments WHERE author_profile_id = ?').run(profileId).changes || 0);
  }
  if (tableExists(db, 'v1_meetups')) {
    deletedRows += Number(db.prepare('DELETE FROM v1_meetups WHERE creator_profile_id = ?').run(profileId).changes || 0);
  }
  if (tableExists(db, 'v1_pair_invites')) {
    deletedRows += Number(db.prepare('DELETE FROM v1_pair_invites WHERE creator_profile_id = ?').run(profileId).changes || 0);
    db.prepare('UPDATE v1_pair_invites SET accepted_by_profile_id = NULL WHERE accepted_by_profile_id = ?').run(profileId);
  }
  if (tableExists(db, 'v1_pairs')) {
    db.prepare("UPDATE v1_pairs SET status = 'terminated', updated_at = ? WHERE (participant_a_id = ? OR participant_b_id = ?) AND status = 'active'").run(now, profileId, profileId);
  }
  if (tableExists(db, 'pair_deletion_jobs')) {
    deletedRows += Number(db.prepare('DELETE FROM pair_deletion_jobs WHERE initiated_by_profile_id = ?').run(profileId).changes || 0);
  }
  if (tableExists(db, 'v2_duo_initiatives')) {
    deletedRows += Number(db.prepare('DELETE FROM v2_duo_initiatives WHERE proposer_profile_id = ?').run(profileId).changes || 0);
  }
  // Legacy encrypted relationships tables: inspect owner inside payload_enc so partner items are untouched
  if (tableExists(db, 'relationship_members')) {
    const relIds = (
      db.prepare('SELECT relationship_id FROM relationship_members WHERE profile_id = ?').all(profileId) as Array<{ relationship_id: string }>
    ).map((r) => r.relationship_id);
    for (const relId of relIds) {
      for (const tbl of ['relationship_messages', 'relationship_shared_items', 'relationship_cases']) {
        if (!tableExists(db, tbl)) continue;
        const rows = db
          .prepare(`SELECT id, payload_enc FROM "${tbl}" WHERE relationship_id = ?`)
          .all(relId) as Array<{ id: string; payload_enc: string }>;
        for (const r of rows) {
          const payload = safeDecryptJson(r.payload_enc);
          if (extractOwnerId(payload) === profileId) {
            deletedRows += Number(db.prepare(`DELETE FROM "${tbl}" WHERE id = ?`).run(r.id).changes || 0);
          }
        }
      }
    }
    deletedRows += Number(db.prepare('DELETE FROM relationship_members WHERE profile_id = ?').run(profileId).changes || 0);
  }

  // 4. Clean per-profile bind consents, guide sync metadata, and settings (never delete global secrets!)
  if (tableExists(db, 'guide_state_sync')) {
    deletedRows += Number(db.prepare('DELETE FROM guide_state_sync WHERE owner_key = ?').run(`profile:${profileId}`).changes || 0);
  }
  if (tableExists(db, 'profile_bind_consents')) {
    deletedRows += Number(db.prepare('DELETE FROM profile_bind_consents WHERE profile_id = ?').run(profileId).changes || 0);
  }
  if (tableExists(db, 'server_settings')) {
    db.prepare('DELETE FROM server_settings WHERE key = ? OR key = ?').run(
      `sec_consent_epoch:${profileId}`,
      `sec_care_internal_notes_v1:${profileId}`
    );
    const delRow = db.prepare('SELECT value FROM server_settings WHERE key = ?').get('sec_care_delegations_v1') as { value?: string } | undefined;
    if (delRow?.value) {
      const plain = decryptSensitive(delRow.value);
      if (plain) {
        const list = JSON.parse(plain) as Array<{ wardProfileId?: string }>;
        if (Array.isArray(list)) {
          const filtered = JSON.stringify(list.filter((d) => d.wardProfileId !== profileId));
          const nextVal = encryptSensitive(filtered) || filtered;
          db.prepare('UPDATE server_settings SET value = ? WHERE key = ?').run(nextVal, 'sec_care_delegations_v1');
        }
      }
    }
  }

  return { deletedRows, tombstones, queuedFilePaths };
}

/**
 * Post-commit durable file deletion runner with retry tracking (Amendment #3).
 * Safe to call repeatedly from background worker or right after wipe COMMIT.
 */
export function flushPendingFileDeletions(db: DatabaseSync): { removed: number; failed: number } {
  if (!tableExists(db, 'pending_file_deletions')) return { removed: 0, failed: 0 };
  const rows = db
    .prepare('SELECT id, file_path, attempts FROM pending_file_deletions ORDER BY created_at ASC LIMIT 50')
    .all() as Array<{ id: string; file_path: string; attempts: number }>;

  let removed = 0;
  let failed = 0;
  const now = new Date().toISOString();

  for (const row of rows) {
    try {
      const resolved = path.resolve(row.file_path);
      if (fs.existsSync(resolved)) {
        fs.rmSync(resolved, { recursive: true, force: true });
      }
      db.prepare('DELETE FROM pending_file_deletions WHERE id = ?').run(row.id);
      removed += 1;
    } catch (err) {
      failed += 1;
      const msg = err instanceof Error ? err.message : String(err);
      db.prepare('UPDATE pending_file_deletions SET attempts = attempts + 1, last_error = ?, updated_at = ? WHERE id = ?').run(
        msg.slice(0, 300),
        now,
        row.id
      );
    }
  }

  return { removed, failed };
}

/**
 * Persist tombstones to the external append-only journal AND replay them after restoring a backup (Amendment #5).
 */
export function persistDeletionTombstones(tombstones: DeletionTombstone[], journalPath?: string): void {
  appendDeletionTombstonesToJournal(tombstones, journalPath);
}

export function replayDeletionJournal(
  db: DatabaseSync,
  journalPath?: string
): { replayedProfiles: string[]; deletedRows: number } {
  const entries = readDeletionJournal(journalPath);
  const wipedProfiles = Array.from(
    new Set(entries.filter((e) => e.entityType === 'profile_wipe').map((e) => e.profileId))
  );
  let deletedRows = 0;
  for (const pid of wipedProfiles) {
    const res = wipeProfileDataInTx(db, pid, { reason: 'journal_replay' });
    deletedRows += res.deletedRows;
  }
  return { replayedProfiles: wipedProfiles, deletedRows };
}
