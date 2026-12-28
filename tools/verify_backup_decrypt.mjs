import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { replayDeletionJournal } from '../server/dataRegistry';
import { persistDeletionTombstones } from '../server/dataRegistry';

/**
 * OPS-01 & SEC-05 verification script:
 * 1) `--replay-only <dbPath> <journalPath>`: replays deletion tombstones onto a restored DB.
 * 2) Default (no args): self-test in temp dir verifying VACUUM INTO backup,
 *    PRAGMA integrity_check, AES-256-GCM decryption using a separate key file
 *    (never touching any real prod key), and deletion journal replay after restore.
 */
const args = process.argv.slice(2);
if (args[0] === '--replay-only') {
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
