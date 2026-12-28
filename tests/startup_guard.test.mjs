import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

function runServerShort(envOverrides = {}) {
  return new Promise((resolve) => {
    const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
      env: {
        ...process.env,
        PORT: String(5300 + Math.floor(Math.random() * 200)),
        DISABLE_BG_WORKERS: '1',
        DEEP_PROFILE_DISABLE_RATE_LIMIT: '1',
        ...envOverrides,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    let stdout = '';
    proc.stdout.on('data', (d) => { stdout += d; });
    proc.stderr.on('data', (d) => { stderr += d; });
    const timer = setTimeout(() => {
      proc.kill('SIGTERM');
    }, 3500);
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

test('startup-guard: invalid DEEP_PROFILE_ENCRYPTION_KEY fails fast without leaking key', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-guard-inv-'));
  const badKey = 'not-a-valid-hex-secret-value-12345';
  try {
    const res = await runServerShort({
      DEEP_PROFILE_DB_PATH: path.join(dir, 'db.sqlite'),
      DEEP_PROFILE_ENCRYPTION_KEY: badKey,
      DEEP_PROFILE_ALLOW_NEW_DB: '1',
    });
    assert.notEqual(res.code, 0);
    assert.ok(res.stderr.includes('[startup-guard]'));
    assert.ok(!res.stderr.includes(badKey), 'stderr must never leak key material');
    assert.ok(!res.stdout.includes(badKey), 'stdout must never leak key material');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('startup-guard: wrong key for existing encrypted DB fails before migrations/writes without leaking key', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-guard-key-'));
  const dbPath = path.join(dir, 'existing.sqlite');
  const realKey = crypto.randomBytes(32);
  const wrongKeyHex = crypto.randomBytes(32).toString('hex');
  try {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', realKey, iv);
    const ct = Buffer.concat([cipher.update('SENSITIVE_VALUE', 'utf8'), cipher.final()]);
    const encVal = `enc:v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${ct.toString('base64')}`;

    const db = new DatabaseSync(dbPath);
    db.exec('CREATE TABLE server_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);');
    db.prepare('INSERT INTO server_settings VALUES (?, ?)').run('sample_secret', encVal);
    db.close();

    const beforeTables = (() => {
      const ro = new DatabaseSync(dbPath, { readOnly: true });
      const list = ro.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
      ro.close();
      return list;
    })();

    const res = await runServerShort({
      DEEP_PROFILE_DB_PATH: dbPath,
      DEEP_PROFILE_ENCRYPTION_KEY: wrongKeyHex,
      DEEP_PROFILE_ALLOW_NEW_DB: '1',
    });
    assert.notEqual(res.code, 0);
    assert.ok(res.stderr.includes('cannot decrypt existing encrypted data'));
    assert.ok(!res.stderr.includes(wrongKeyHex), 'stderr must never leak wrong key');
    assert.ok(!res.stderr.includes('SENSITIVE_VALUE'), 'stderr must never leak plaintext');

    // Verify NO migrations or extra tables were written!
    const afterRo = new DatabaseSync(dbPath, { readOnly: true });
    const afterTables = afterRo.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
    afterRo.close();
    assert.deepEqual(afterTables, beforeTables);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('startup-guard: new empty DEEP_PROFILE_DB_PATH next to existing default DB fails unless DEEP_PROFILE_ALLOW_NEW_DB=1', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-guard-db-'));
  const prevDev = process.env.DEEP_PROFILE_DEV_MODE;
  try {
    // Runs against repo's existing server/data/deep-profile.sqlite when present
    if (!fs.existsSync(path.resolve('server', 'data', 'deep-profile.sqlite'))) return;
    const res = await runServerShort({
      DEEP_PROFILE_DB_PATH: path.join(dir, 'accidental-empty.sqlite'),
      DEEP_PROFILE_DEV_MODE: '0',
      DEEP_PROFILE_ALLOW_NEW_DB: '0',
    });
    assert.notEqual(res.code, 0);
    assert.ok(res.stderr.includes('points to a new/empty database'));
    assert.equal(fs.existsSync(path.join(dir, 'accidental-empty.sqlite')), false, 'must not create empty DB file');
  } finally {
    if (prevDev !== undefined) process.env.DEEP_PROFILE_DEV_MODE = prevDev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
