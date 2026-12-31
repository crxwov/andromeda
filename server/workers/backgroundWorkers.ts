import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { decryptSensitive } from '../crypto';
import { db, logAudit } from '../db';
import { sendPushToProfile } from '../pushService';
import { isNotificationsSuppressedForProfile, runInSqliteTx } from '../security/core';

const WORKER_ID = `wrk_${process.pid}_${crypto.randomBytes(2).toString('hex')}`;
let notificationTimer: NodeJS.Timeout | null = null;
let deletionTimer: NodeJS.Timeout | null = null;
let lastWorkerStats = {
  lastNotificationTickAt: null as string | null,
  lastDeletionTickAt: null as string | null,
  notificationsProcessed: 0,
  notificationsCancelled: 0,
  notificationsRetried: 0,
  pairsDeleted: 0,
};

export function getWorkerStats() {
  const pendingOutbox = (
    db.prepare("SELECT count(*) AS c FROM notification_outbox WHERE status = 'pending'").get() as { c: number }
  ).c;
  const scheduledDeletions = (
    db.prepare("SELECT count(*) AS c FROM pair_deletion_jobs WHERE status = 'scheduled'").get() as { c: number }
  ).c;
  const completedDeletions = (
    db.prepare("SELECT count(*) AS c FROM pair_deletion_jobs WHERE status = 'completed'").get() as { c: number }
  ).c;
  const sentOutbox = (
    db.prepare("SELECT count(*) AS c FROM notification_outbox WHERE status = 'sent'").get() as { c: number }
  ).c;
  return {
    workerId: WORKER_ID,
    running: Boolean(notificationTimer || deletionTimer),
    pendingOutbox,
    sentOutbox,
    scheduledDeletions,
    completedDeletions,
    ...lastWorkerStats,
  };
}

/**
 * Transactional Outbox Notification Worker:
 * - Atomic row claim via outbox_delivery_state.locked_by/locked_until
 * - Exponential backoff retry (max 5 attempts)
 * - Cancels notifications automatically if pair is terminated, blocked, thread reconciled, or consent revoked
 * - Guarantees strictly neutral lock-screen text (never decrypts sensitive contents into logs)
 */
export async function runNotificationOutboxTick(
  now = new Date(),
  deliverFn: (recipientProfileId: string, payload: { title: string; body: string; url: string; tag: string }) => Promise<{
    sent: number;
    failed: number;
    suppressed?: boolean;
  }> = (pid, payload) => sendPushToProfile(pid, payload)
): Promise<{ processed: number; cancelled: number; retried: number; failed: number }> {
  const nowIso = now.toISOString();
  const lockUntil = new Date(now.getTime() + 60_000).toISOString();
  let processed = 0;
  let cancelled = 0;
  let retried = 0;
  let failed = 0;

  const dueRows = db
    .prepare(`
      SELECT o.id, o.recipient_profile_id, o.pair_id, o.thread_id, o.event_kind, o.payload_enc,
             COALESCE(s.attempts, 0) AS attempts, COALESCE(s.max_attempts, 5) AS max_attempts,
             s.locked_until, s.next_attempt_at
      FROM notification_outbox o
      LEFT JOIN outbox_delivery_state s ON s.outbox_id = o.id
      WHERE o.status = 'pending'
        AND o.deliver_after <= ?
        AND (s.next_attempt_at IS NULL OR s.next_attempt_at <= ?)
        AND (s.locked_until IS NULL OR s.locked_until <= ?)
      ORDER BY o.deliver_after ASC
      LIMIT 30
    `)
    .all(nowIso, nowIso, nowIso) as Array<{
    id: string;
    recipient_profile_id: string;
    pair_id: string | null;
    thread_id: string | null;
    event_kind: string;
    payload_enc: string;
    attempts: number;
    max_attempts: number;
  }>;

  for (const row of dueRows) {
    // Atomic claim check
    const claimed = runInSqliteTx(() => {
      const curLock = db
        .prepare('SELECT locked_until FROM outbox_delivery_state WHERE outbox_id = ?')
        .get(row.id) as { locked_until: string | null } | undefined;
      if (curLock?.locked_until && curLock.locked_until > nowIso) return false;
      db.prepare(`
        INSERT INTO outbox_delivery_state (outbox_id, attempts, max_attempts, next_attempt_at, locked_by, locked_until, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(outbox_id) DO UPDATE SET locked_by = excluded.locked_by, locked_until = excluded.locked_until, updated_at = excluded.updated_at
      `).run(row.id, row.attempts, row.max_attempts, nowIso, WORKER_ID, lockUntil, nowIso);
      return true;
    });
    if (!claimed) continue;

    // Check cancellation conditions (terminated pair, safety suppression, closed/reconciled thread)
    // Note: revoked proactive_checkin consent is enforced by sendPushToProfile() returning { suppressed: true },
    // which immediately cancels the outbox row at line 164 below.
    let shouldCancel = isNotificationsSuppressedForProfile(row.recipient_profile_id);
    if (!shouldCancel && row.pair_id) {
      const v1Pair = db.prepare('SELECT status, participant_a_id, participant_b_id FROM v1_pairs WHERE id = ?').get(row.pair_id) as
        | { status: string; participant_a_id: string; participant_b_id: string | null }
        | undefined;
      if (v1Pair) {
        if (v1Pair.status !== 'active') shouldCancel = true;
        else if (v1Pair.participant_b_id) {
          const blk = db
            .prepare(
              'SELECT 1 FROM account_blocks WHERE (blocker_profile_id = ? AND blocked_profile_id = ?) OR (blocker_profile_id = ? AND blocked_profile_id = ?)'
            )
            .get(v1Pair.participant_a_id, v1Pair.participant_b_id, v1Pair.participant_b_id, v1Pair.participant_a_id);
          if (blk) shouldCancel = true;
        }
      }
    }
    if (!shouldCancel && row.thread_id && row.event_kind === 'thread_reminder') {
      const thr = db.prepare('SELECT status FROM v1_threads WHERE id = ?').get(row.thread_id) as { status: string } | undefined;
      if (!thr || thr.status === 'reconciled') shouldCancel = true;
    }

    if (shouldCancel) {
      runInSqliteTx(() => {
        db.prepare("UPDATE notification_outbox SET status = 'cancelled' WHERE id = ?").run(row.id);
        db.prepare('UPDATE outbox_delivery_state SET locked_by = NULL, locked_until = NULL, updated_at = ? WHERE outbox_id = ?').run(nowIso, row.id);
      });
      cancelled += 1;
      continue;
    }

    // Deliver strictly neutral lock-screen payload
    let neutralTitle = 'Андромеда';
    let neutralBody = 'В Андромеде новое событие';
    try {
      const parsed = JSON.parse(decryptSensitive(row.payload_enc) || '{}') as { title?: string; body?: string };
      if (parsed.title === 'Андромеда' && parsed.body === 'В Андромеде новое событие') {
        neutralTitle = parsed.title;
        neutralBody = parsed.body;
      }
    } catch {
      // Fall back to safe static neutral text
    }

    try {
      const res = await deliverFn(row.recipient_profile_id, {
        title: neutralTitle,
        body: neutralBody,
        url: '/',
        tag: `andromeda-${row.event_kind}-${row.id}`,
      });
      if (res.suppressed) {
        runInSqliteTx(() => {
          db.prepare("UPDATE notification_outbox SET status = 'cancelled' WHERE id = ?").run(row.id);
          db.prepare('UPDATE outbox_delivery_state SET locked_by = NULL, locked_until = NULL, updated_at = ? WHERE outbox_id = ?').run(nowIso, row.id);
        });
        cancelled += 1;
      } else if (res.failed > 0 && res.sent === 0) {
        throw new Error('DELIVERY_FAILED');
      } else {
        runInSqliteTx(() => {
          db.prepare("UPDATE notification_outbox SET status = 'sent', sent_at = ? WHERE id = ?").run(nowIso, row.id);
          db.prepare('UPDATE outbox_delivery_state SET locked_by = NULL, locked_until = NULL, updated_at = ? WHERE outbox_id = ?').run(nowIso, row.id);
        });
        processed += 1;
      }
    } catch {
      const nextAttempts = row.attempts + 1;
      if (nextAttempts >= row.max_attempts) {
        runInSqliteTx(() => {
          db.prepare("UPDATE notification_outbox SET status = 'failed' WHERE id = ?").run(row.id);
          db.prepare(
            "UPDATE outbox_delivery_state SET attempts = ?, locked_by = NULL, locked_until = NULL, last_error_code = 'MAX_RETRIES', updated_at = ? WHERE outbox_id = ?"
          ).run(nextAttempts, nowIso, row.id);
        });
        failed += 1;
      } else {
        // Exponential backoff: 30s * 2^attempt (capped 15m)
        const delayMs = Math.min(15 * 60_000, 30_000 * Math.pow(2, row.attempts));
        const nextIso = new Date(now.getTime() + delayMs).toISOString();
        runInSqliteTx(() => {
          db.prepare(
            "UPDATE outbox_delivery_state SET attempts = ?, next_attempt_at = ?, locked_by = NULL, locked_until = NULL, last_error_code = 'RETRY_SCHEDULED', updated_at = ? WHERE outbox_id = ?"
          ).run(nextAttempts, nextIso, nowIso, row.id);
        });
        retried += 1;
      }
    }
  }

  lastWorkerStats.lastNotificationTickAt = nowIso;
  lastWorkerStats.notificationsProcessed += processed;
  lastWorkerStats.notificationsCancelled += cancelled;
  lastWorkerStats.notificationsRetried += retried;
  return { processed, cancelled, retried, failed };
}

/**
 * Scheduled Pair Deletion Worker (Spec §62 — 24h deletion SLA):
 * - Physically deletes ONLY terminated pair shared data (threads, messages, meetups, moments + media, outbox)
 * - NEVER deletes either user's private SOLO universe_nodes, goals, answers, or diary data!
 */
export function runPairDeletionTick(now = new Date()): { completed: number; skipped: number } {
  const nowIso = now.toISOString();
  const dueJobs = db
    .prepare("SELECT pair_id, initiated_by_profile_id FROM pair_deletion_jobs WHERE status = 'scheduled' AND scheduled_delete_at <= ?")
    .all(nowIso) as Array<{ pair_id: string; initiated_by_profile_id: string }>;

  let completed = 0;
  let skipped = 0;
  for (const job of dueJobs) {
    const v1Pair = db.prepare('SELECT status FROM v1_pairs WHERE id = ?').get(job.pair_id) as { status: string } | undefined;
    if (v1Pair && v1Pair.status === 'active') {
      skipped += 1;
      continue;
    }
    runInSqliteTx(() => {
      db.prepare('DELETE FROM v1_thread_messages WHERE pair_id = ?').run(job.pair_id);
      db.prepare('DELETE FROM v1_threads WHERE pair_id = ?').run(job.pair_id);
      db.prepare('DELETE FROM v1_meetups WHERE pair_id = ?').run(job.pair_id);
      db.prepare('DELETE FROM v1_moments WHERE pair_id = ?').run(job.pair_id);
      db.prepare('DELETE FROM notification_outbox WHERE pair_id = ?').run(job.pair_id);
      db.prepare("UPDATE pair_deletion_jobs SET status = 'completed' WHERE pair_id = ?").run(job.pair_id);
    });
    logAudit(job.initiated_by_profile_id, 'system', 'PAIR_DATA_PURGED', `pair=${job.pair_id} solo_preserved=true`);
    completed += 1;
  }

  lastWorkerStats.lastDeletionTickAt = nowIso;
  lastWorkerStats.pairsDeleted += completed;
  return { completed, skipped };
}

/**
 * Backup & Rotation Service:
 * - Creates VACUUM INTO SQLite snapshot + SHA-256 checksum
 * - Verifies snapshot integrity via isolated read-only open
 * - Rotates backups older than retentionDays (default 30) or exceeding maxCount (default 10)
 */
export function createVerifiedRotatedBackup(options?: {
  backupDir?: string;
  retentionDays?: number;
  maxCount?: number;
}): { filename: string; sha256: string; byteSize: number; integrityOk: boolean; rotatedDeleted: number } {
  const backupDir = options?.backupDir || path.resolve(process.cwd(), 'server', 'backups');
  const retentionDays = options?.retentionDays ?? 30;
  const maxCount = options?.maxCount ?? 10;
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `dp-auto-${stamp}.sqlite`;
  const dst = path.join(backupDir, filename);

  db.exec(`VACUUM INTO '${dst.replace(/\\/g, '/').replace(/'/g, "''")}'`);
  const bytes = fs.readFileSync(dst);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  fs.writeFileSync(`${dst}.sha256`, `${sha256}  ${filename}\n`);

  // Isolated verification open
  const checkPath = path.join(os.tmpdir(), `dp-verify-${Date.now()}.sqlite`);
  let integrityOk = false;
  try {
    fs.copyFileSync(dst, checkPath);
    const vDb = new DatabaseSync(checkPath, { readOnly: true });
    integrityOk = vDb.prepare('PRAGMA integrity_check').get()?.integrity_check === 'ok';
    vDb.close();
  } finally {
    try {
      fs.unlinkSync(checkPath);
    } catch {
      // Best-effort cleanup
    }
  }

  db.prepare(`
    INSERT INTO backup_audit_log (id, filename, sha256, byte_size, action, verified_ok, created_at)
    VALUES (?, ?, ?, ?, 'auto_backup', ?, ?)
  `).run(`bak_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`, filename, sha256, bytes.length, integrityOk ? 1 : 0, new Date().toISOString());

  // Rotate ONLY dp-auto-*.sqlite backups (NEVER touch manual pre-migration snapshots!)
  const autoFiles = fs
    .readdirSync(backupDir)
    .filter((f) => f.startsWith('dp-auto-') && f.endsWith('.sqlite'))
    .map((f) => ({ name: f, full: path.join(backupDir, f), mtimeMs: fs.statSync(path.join(backupDir, f)).mtimeMs }))
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  const cutoffMs = Date.now() - retentionDays * 86400_000;
  let rotatedDeleted = 0;
  autoFiles.forEach((f, idx) => {
    if (idx >= maxCount || f.mtimeMs < cutoffMs) {
      try {
        fs.unlinkSync(f.full);
        if (fs.existsSync(`${f.full}.sha256`)) fs.unlinkSync(`${f.full}.sha256`);
        rotatedDeleted += 1;
      } catch {
        // Ignore locked file
      }
    }
  });

  return { filename, sha256, byteSize: bytes.length, integrityOk, rotatedDeleted };
}

export function startBackgroundWorkers(): void {
  if (process.env.DISABLE_BG_WORKERS === '1') return;
  if (notificationTimer || deletionTimer) return;
  notificationTimer = setInterval(() => {
    void runNotificationOutboxTick().catch(() => {});
  }, 30_000);
  deletionTimer = setInterval(() => {
    try {
      runPairDeletionTick();
    } catch {
      // Swallow transient tick errors; retried next interval
    }
  }, 15 * 60_000);
  notificationTimer.unref();
  deletionTimer.unref();
}

export function stopBackgroundWorkers(): void {
  if (notificationTimer) {
    clearInterval(notificationTimer);
    notificationTimer = null;
  }
  if (deletionTimer) {
    clearInterval(deletionTimer);
    deletionTimer = null;
  }
}
