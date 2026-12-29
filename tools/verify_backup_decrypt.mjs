import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

/**
 * OPS-01 & SEC-05 verification script:
 * 1) `--check <backup.sqlite> [keyFile]`: STRICTLY READ-ONLY integrity + AES-256-GCM decryption check
 *    using keyFile (or DEEP_PROFILE_ENCRYPTION_KEY env var). Never writes to DB, never prints keys/plaintext.
 * 2) `--replay-only <dbPath> <journalPath>`: replays deletion tombstones onto a restored DB.
 * 3) Default (no args): self-test in temp dir verifying VACUUM INTO backup,
 *    PRAGMA integrity_check, AES-256-GCM decryption using a separate key file
 *    (never touching any real prod key), and deletion journal replay after restore.
 */
const ENCRYPTED_PREFIX = 'enc:v1:';
const CANDIDATE_ENCRYPTED_COLUMNS = [
  { table: 'server_settings', column: 'value' },
  { table: 'mind_nodes', column: 'payload_enc' },
  { table: 'universe_nodes', column: 'payload_enc' },
  { table: 'v2_memory_items', column: 'payload_enc' },
  { table: 'v1_threads', column: 'payload_enc' },
  { table: 'v1_moments', column: 'payload_enc' },
  { table: 'clinical_alerts', column: 'summary' },
  { table: 'voice_entries', column: 'payload_enc' },
  { table: 'life_events', column: 'payload_enc' },
];

function parseHexKey(raw, label) {
  const s = String(raw || '').trim();
  if (!/^[0-9a-fA-F]{64}$/.test(s)) {
    throw new Error(`Invalid encryption key format in ${label} (expected exactly 64 hex characters).`);
  }
  return Buffer.from(s, 'hex');
}

function canDecryptEncV1(blob, keys) {
  if (!blob.startsWith(ENCRYPTED_PREFIX)) return true;
  const parts = blob.slice(ENCRYPTED_PREFIX.length).split(':');
  if (parts.length !== 3) return false;
  const [ivB, tagB, ctB] = parts;
  if (!ivB || !tagB || !ctB) return false;
  let iv;
  let tag;
  let ct;
  try {
    iv = Buffer.from(ivB, 'base64');
    tag = Buffer.from(tagB, 'base64');
    ct = Buffer.from(ctB, 'base64');
  } catch {
    return false;
  }
  for (const key of keys) {
    try {
      const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
      d.setAuthTag(tag);
      d.update(ct);
      d.final();
      return true;
    } catch {
      // Try next key candidate
    }
  }
  return false;
}

const args = process.argv.slice(2);

if (args[0] === '--check') {
  const dbArg = args[1];
  const keyArg = args[2];
  if (!dbArg) {
    console.error('Usage: verify_backup_decrypt.mjs --check <backup.sqlite> [keyFile]');
    process.exit(1);
  }
  const dbFile = path.resolve(dbArg);
  if (!fs.existsSync(dbFile)) {
    console.error('Backup DB file not found:', dbFile);
    process.exit(1);
  }

  const keys = [];
  try {
    if (keyArg) {
      const keyFile = path.resolve(keyArg);
      if (!fs.existsSync(keyFile)) {
        console.error('Key file not found:', keyFile);
        process.exit(1);
      }
      keys.push(parseHexKey(fs.readFileSync(keyFile, 'utf8'), 'key file'));
    } else if (process.env.DEEP_PROFILE_ENCRYPTION_KEY?.trim()) {
      keys.push(parseHexKey(process.env.DEEP_PROFILE_ENCRYPTION_KEY, 'DEEP_PROFILE_ENCRYPTION_KEY'));
    }
    const prevRaw = process.env.DEEP_PROFILE_PREVIOUS_KEYS?.trim();
    if (prevRaw) {
      for (const part of prevRaw.split(',')) {
        if (part.trim()) keys.push(parseHexKey(part, 'DEEP_PROFILE_PREVIOUS_KEYS'));
      }
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : 'Invalid key configuration.');
    process.exit(1);
  }

  const ro = new DatabaseSync(dbFile, { readOnly: true });
  try {
    const ic = ro.prepare('PRAGMA integrity_check;').get();
    if (ic?.integrity_check !== 'ok') {
      console.error('Integrity check failed.');
      process.exit(1);
    }

    let tablesChecked = 0;
    let encryptedRowsChecked = 0;
    let decryptedOk = 0;

    for (const target of CANDIDATE_ENCRYPTED_COLUMNS) {
      const exists = ro
        .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name = ?")
        .get(target.table);
      if (!exists) continue;
      tablesChecked += 1;
      const rows = ro
        .prepare(
          `SELECT "${target.column}" AS val FROM "${target.table}" WHERE "${target.column}" LIKE 'enc:v1:%' LIMIT 500`
        )
        .all();
      for (const row of rows) {
        encryptedRowsChecked += 1;
        if (keys.length === 0) {
          console.error(`Table "${target.table}" has encrypted rows, but no key was provided.`);
          process.exit(1);
        }
        if (!canDecryptEncV1(String(row.val), keys)) {
          console.error(`Decryption failed in table "${target.table}" (wrong or corrupted key).`);
          process.exit(1);
        }
        decryptedOk += 1;
      }
    }

    console.log(
      JSON.stringify({
        ok: true,
        mode: 'check',
        readOnly: true,
        integrity: 'ok',
        tablesChecked,
        encryptedRowsChecked,
        decryptedOk,
      })
    );
    process.exit(0);
  } finally {
    ro.close();
  }
}

if (args[0] === '--replay-only') {
  const { replayDeletionJournal } = await import('../server/dataRegistry');
  const dbFile = path.resolve(args[1] || '');
  const journalFile = path.resolve(args[2] || '');
  if (!dbFile || !fs.existsSync(dbFile)) {
    console.error('DB file missing:', dbFile);
    process.exit(1);
  }
  const conn = new DatabaseSync(dbFile);
  const out = replayDeletionJournal(conn, journalFile);
  conn.close();
  console.log(JSON.stringify({ ok: true, mode: 'replay-only', ...out }));
  process.exit(0);
}

const { persistDeletionTombstones, replayDeletionJournal } = await import('../server/dataRegistry');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-bk-verify-'));
try {
  const liveDbPath = path.join(tmpDir, 'live.sqlite');
  const bkDbPath = path.join(tmpDir, 'backup.sqlite');
  const restoredDbPath = path.join(tmpDir, 'restored.sqlite');
  const keyFile = path.join(tmpDir, 'separate-key.hex');
  const journalPath = path.join(tmpDir, 'deletion-journal.jsonl');

  const key = crypto.randomBytes(32);
  fs.writeFileSync(keyFile, key.toString('hex'), { mode: 0o600 });

  const enc = (plain) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return `enc:v1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${ct.toString('base64')}`;
  };
  const dec = (blob, k) => {
    const [, , ivB, tagB, ctB] = blob.split(':');
    const d = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(ivB, 'base64'));
    d.setAuthTag(Buffer.from(tagB, 'base64'));
    return Buffer.concat([d.update(Buffer.from(ctB, 'base64')), d.final()]).toString('utf8');
  };

  // Seed live DB with encrypted rows for Alice and Bob
  const live = new DatabaseSync(liveDbPath);
  live.exec(`
    CREATE TABLE goals (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, title TEXT NOT NULL);
    CREATE TABLE mind_nodes (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, payload_enc TEXT NOT NULL);
    CREATE TABLE deletion_tombstones (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, deleted_at TEXT NOT NULL, reason TEXT NOT NULL);
  `);
  live.prepare('INSERT INTO goals VALUES (?, ?, ?)').run('g_a', 'prof_alice', 'Alice Goal');
  live.prepare('INSERT INTO goals VALUES (?, ?, ?)').run('g_b', 'prof_bob', 'Bob Goal');
  live.prepare('INSERT INTO mind_nodes VALUES (?, ?, ?)').run('m_a', 'prof_alice', enc('ALICE_SECRET_TEXT'));
  live.prepare('INSERT INTO mind_nodes VALUES (?, ?, ?)').run('m_b', 'prof_bob', enc('BOB_SECRET_TEXT'));

  // Take consistent backup via VACUUM INTO + verify integrity
  live.exec(`VACUUM INTO '${bkDbPath.replace(/'/g, "''")}'`);
  live.close();

  const check = new DatabaseSync(bkDbPath, { readOnly: true });
  const integrity = check.prepare('PRAGMA integrity_check;').get();
  if (integrity?.integrity_check !== 'ok') throw new Error('Backup integrity check failed');
  const bobCipher = check.prepare('SELECT payload_enc FROM mind_nodes WHERE id = ?').get('m_b').payload_enc;
  check.close();

  // Verify decryption with separate key copy
  const loadedKey = Buffer.from(fs.readFileSync(keyFile, 'utf8').trim(), 'hex');
  if (dec(bobCipher, loadedKey) !== 'BOB_SECRET_TEXT') throw new Error('Decrypt check failed');

  // Simulate Alice deleting her data AFTER backup was taken -> journal records tombstone
  persistDeletionTombstones(
    [
      {
        id: 'tmb_test_1',
        profileId: 'prof_alice',
        entityType: 'profile_wipe',
        entityId: 'prof_alice',
        deletedAt: new Date().toISOString(),
        reason: 'profile_wipe',
      },
    ],
    journalPath
  );

  // Restore backup and replay deletion journal -> Alice stays deleted, Bob stays intact & decryptable
  fs.copyFileSync(bkDbPath, restoredDbPath);
  const restored = new DatabaseSync(restoredDbPath);
  const replayed = replayDeletionJournal(restored, journalPath);
  const aliceCount = restored.prepare('SELECT COUNT(*) AS c FROM goals WHERE profile_id = ?').get('prof_alice').c;
  const bobCount = restored.prepare('SELECT COUNT(*) AS c FROM goals WHERE profile_id = ?').get('prof_bob').c;
  const bobAfter = restored.prepare('SELECT payload_enc FROM mind_nodes WHERE id = ?').get('m_b').payload_enc;
  restored.close();

  if (aliceCount !== 0 || bobCount !== 1 || dec(bobAfter, loadedKey) !== 'BOB_SECRET_TEXT') {
    throw new Error(`Post-restore invariant failed: alice=${aliceCount}, bob=${bobCount}`);
  }

  console.log(JSON.stringify({ ok: true, integrity: 'ok', decrypted: true, replayed, aliceCount, bobCount }));
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
