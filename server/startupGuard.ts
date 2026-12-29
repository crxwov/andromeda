import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const ENCRYPTED_PREFIX = 'enc:v1:';
const CANDIDATE_ENCRYPTED_COLUMNS: Array<{ table: string; column: string }> = [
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

function resolveCandidateKeys(): Buffer[] {
  const keys: Buffer[] = [];
  const envHex = process.env.DEEP_PROFILE_ENCRYPTION_KEY?.trim();
  if (envHex) {
    if (!/^[0-9a-fA-F]{64}$/.test(envHex)) {
      throw new Error(
        '[startup-guard] DEEP_PROFILE_ENCRYPTION_KEY is set but invalid (expected exactly 64 hex characters). Refusing to start without exposing key material.'
      );
    }
    keys.push(Buffer.from(envHex, 'hex'));
  } else {
    const keyFilePath = path.resolve(process.cwd(), 'server', 'data', '.encryption.key');
    if (fs.existsSync(keyFilePath)) {
      const raw = fs.readFileSync(keyFilePath, 'utf8').trim();
      if (!/^[0-9a-fA-F]{64}$/.test(raw)) {
        throw new Error(
          `[startup-guard] Key file ${keyFilePath} is invalid (expected 64 hex characters). Refusing to start.`
        );
      }
      keys.push(Buffer.from(raw, 'hex'));
    }
  }

  const prevRaw = process.env.DEEP_PROFILE_PREVIOUS_KEYS?.trim();
  if (prevRaw) {
    for (const part of prevRaw.split(',')) {
      const s = part.trim();
      if (/^[0-9a-fA-F]{64}$/.test(s)) keys.push(Buffer.from(s, 'hex'));
    }
  }
  return keys;
}

function canDecryptSample(ciphertext: string, keys: Buffer[]): boolean {
  if (!ciphertext.startsWith(ENCRYPTED_PREFIX)) return true;
  const body = ciphertext.slice(ENCRYPTED_PREFIX.length);
  const parts = body.split(':');
  if (parts.length !== 3) return false;
  const [ivB64, tagB64, dataB64] = parts;
  if (!ivB64 || !tagB64 || !dataB64) return false;
  let iv: Buffer;
  let tag: Buffer;
  let data: Buffer;
  try {
    iv = Buffer.from(ivB64, 'base64');
    tag = Buffer.from(tagB64, 'base64');
    data = Buffer.from(dataB64, 'base64');
  } catch {
    return false;
  }
  for (const key of keys) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      decipher.update(data);
      decipher.final();
      return true;
    } catch {
      // Try next key candidate
    }
  }
  return false;
}

/**
 * Runs BEFORE db.ts opens/creates SQLite and BEFORE any migration or write.
 * Protects against accidental .env activation (loadEnv.ts) switching DB path or encryption key.
 * NEVER logs encryption keys or decrypted user contents.
 */
export function verifyStartupStorageAndKey(): void {
  const defaultDbPath = path.resolve(process.cwd(), 'server', 'data', 'deep-profile.sqlite');
  const selectedDbPath = process.env.DEEP_PROFILE_DB_PATH?.trim()
    ? path.resolve(process.env.DEEP_PROFILE_DB_PATH.trim())
    : defaultDbPath;

  const keys = resolveCandidateKeys();

  // 1. Refuse silently booting a brand-new empty DB when an existing default DB already sits on disk
  const allowNewDb =
    process.env.DEEP_PROFILE_ALLOW_NEW_DB === '1' || process.env.DEEP_PROFILE_DEV_MODE === '1';
  const defaultExistsWithData = fs.existsSync(defaultDbPath) && fs.statSync(defaultDbPath).size > 0;
  const selectedMissingOrEmpty = !fs.existsSync(selectedDbPath) || fs.statSync(selectedDbPath).size === 0;
  if (selectedDbPath !== defaultDbPath && selectedMissingOrEmpty && defaultExistsWithData && !allowNewDb) {
    throw new Error(
      `[startup-guard] Refusing to start: DEEP_PROFILE_DB_PATH (${selectedDbPath}) points to a new/empty database, ` +
        `while an existing database was found at ${defaultDbPath}. ` +
        'Check your .env file, or set DEEP_PROFILE_ALLOW_NEW_DB=1 only if you intentionally want a separate empty database.'
    );
  }

  // 2. If the selected DB already exists, verify active encryption key(s) can decrypt existing enc:v1: rows (read-only!)
  if (fs.existsSync(selectedDbPath) && fs.statSync(selectedDbPath).size > 0) {
    const ro = new DatabaseSync(selectedDbPath, { readOnly: true });
    try {
      let checked = 0;
      for (const target of CANDIDATE_ENCRYPTED_COLUMNS) {
        const exists = ro
          .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name = ?")
          .get(target.table);
        if (!exists) continue;
        const rows = ro
          .prepare(
            `SELECT "${target.column}" AS val FROM "${target.table}" WHERE "${target.column}" LIKE 'enc:v1:%' LIMIT 5`
          )
          .all() as Array<{ val: string }>;
        for (const row of rows) {
          checked += 1;
          if (keys.length === 0) {
            throw new Error(
              `[startup-guard] Refusing to start: table "${target.table}" contains encrypted data, ` +
                'but no encryption key was found in DEEP_PROFILE_ENCRYPTION_KEY or server/data/.encryption.key.'
            );
          }
          if (!canDecryptSample(String(row.val), keys)) {
            throw new Error(
              `[startup-guard] Refusing to start: active encryption key cannot decrypt existing encrypted data in table "${target.table}". ` +
                'Check DEEP_PROFILE_ENCRYPTION_KEY in .env (it now loads before crypto.ts), restore the original key, ' +
                'or provide the old key in DEEP_PROFILE_PREVIOUS_KEYS.'
            );
          }
        }
        if (checked >= 5) break;
      }
    } finally {
      ro.close();
    }
  }
}

// Execute immediately on module import (before db.ts / crypto.ts / migrations)
if (process.env.DEEP_PROFILE_SKIP_STARTUP_GUARD !== '1') {
  verifyStartupStorageAndKey();
}
