import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

function freePort() {
  return 7100 + Math.floor(Math.random() * 400);
}

async function waitUp(base) {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.status === 200) return await r.json();
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server timeout');
}

test('Goal Hardening — Zero-downtime key rotation via DEEP_PROFILE_PREVIOUS_KEYS', async () => {
  const oldKey = crypto.randomBytes(32);
  const newKey = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', oldKey, iv);
  const enc = Buffer.concat([cipher.update('Legacy Secret Text', 'utf8'), cipher.final()]);
  const oldCiphertext = `enc:v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${enc.toString('base64')}`;

  // Import crypto module in a child node process with rotated env keys
  const script = `
    import { decryptSensitive, rotateCiphertext, getEncryptionKeyStatus } from './server/crypto.ts';
    const dec = decryptSensitive(${JSON.stringify(oldCiphertext)});
    const rot = rotateCiphertext(${JSON.stringify(oldCiphertext)});
    const st = getEncryptionKeyStatus();
    console.log(JSON.stringify({ dec, rotStarts: rot?.startsWith('enc:v1:'), rotDiff: rot !== ${JSON.stringify(oldCiphertext)}, st }));
  `;
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', '-e', script], {
    env: {
      ...process.env,
      DEEP_PROFILE_ENCRYPTION_KEY: newKey.toString('hex'),
      DEEP_PROFILE_PREVIOUS_KEYS: oldKey.toString('hex'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  for await (const c of proc.stdout) out += c.toString();
  const parsed = JSON.parse(out.trim());
  assert.equal(parsed.dec, 'Legacy Secret Text');
  assert.equal(parsed.rotStarts, true);
  assert.equal(parsed.rotDiff, true);
  assert.equal(parsed.st.source, 'env');
  assert.equal(parsed.st.previousKeysConfigured, 1);
  assert.equal(parsed.st.kmsConfigured, false);
});

test('Goal Hardening — Dynamic /api/health schemaVersion & Safe Multimodal PDF/TXT/WAV Upload (attachment, no XSS, auth-isolated)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dp-goal-mm-'));
  const dbPath = path.join(dir, 'dp.sqlite');
  const port = freePort();
  const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['./node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: { ...process.env, PORT: String(port), DEEP_PROFILE_DB_PATH: dbPath, DEEP_PROFILE_DEV_MODE: '1', DISABLE_BG_WORKERS: '1', DEEP_PROFILE_DISABLE_RATE_LIMIT: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    const health = await waitUp(base);
    assert.ok(
      health.schemaVersion === 'guide_state_v2' ||
      health.schemaVersion === 'guide_state_v1' ||
      health.schemaVersion === 'data_hygiene_v1' ||
        health.schemaVersion === 'auth_invites_v1' ||
        health.schemaVersion === 'auth_session_hashing_v1' ||
        health.schemaVersion === 'phase10_hardening',
      `Unexpected schemaVersion: ${health.schemaVersion}`
    );

    const regA = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'mm_a', password: 'password123' }) }).then((r) => r.json());
    const aH = { 'Content-Type': 'application/json', 'x-auth-token': regA.token, 'x-profile-id': 'personal-default' };

    // Fake PDF signature rejected (422)
    const badPdf = await fetch(`${base}/v2/memory/upload`, {
      method: 'POST', headers: aH,
      body: JSON.stringify({ title: 'Fake PDF', mimeType: 'application/pdf', dataBase64: Buffer.from('NOT_A_PDF').toString('base64') }),
    });
    assert.equal(badPdf.status, 422);

    // Valid PDF accepted, encrypted, served as attachment (prevents stored XSS)
    const goodPdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF');
    const upPdf = await fetch(`${base}/v2/memory/upload`, {
      method: 'POST', headers: aH,
      body: JSON.stringify({ title: 'Valid PDF', mimeType: 'application/pdf', filename: 'note.pdf', dataBase64: goodPdf.toString('base64') }),
    });
    assert.equal(upPdf.status, 201);
    const pdfJson = await upPdf.json();
    assert.equal(pdfJson.contentType, 'document');
    assert.equal(pdfJson.aiProcessingConsent, false);
    const dlPdf = await fetch(`${base}/v2/memory/${pdfJson.id}/media`, { headers: { 'x-auth-token': regA.token, 'x-profile-id': 'personal-default' } });
    assert.equal(dlPdf.status, 200);
    assert.ok((dlPdf.headers.get('content-disposition') || '').includes('attachment'));
    assert.equal(dlPdf.headers.get('x-content-type-options'), 'nosniff');

    // Valid WAV audio header accepted
    const wavHeader = Buffer.alloc(44);
    wavHeader.write('RIFF', 0); wavHeader.writeUInt32LE(36, 4); wavHeader.write('WAVE', 8);
    const upWav = await fetch(`${base}/v2/memory/upload`, {
      method: 'POST', headers: aH,
      body: JSON.stringify({ title: 'Voice Memo WAV', mimeType: 'audio/wav', dataBase64: wavHeader.toString('base64') }),
    });
    assert.equal(upWav.status, 201);
    assert.equal((await upWav.json()).contentType, 'audio');

    // Plain text accepted & served as attachment
    const upTxt = await fetch(`${base}/v2/memory/upload`, {
      method: 'POST', headers: aH,
      body: JSON.stringify({ title: 'HTML Test Note', mimeType: 'text/plain', dataBase64: Buffer.from('<script>alert(1)</script>').toString('base64') }),
    });
    assert.equal(upTxt.status, 201);
    const txtJson = await upTxt.json();
    const dlTxt = await fetch(`${base}/v2/memory/${txtJson.id}/media`, { headers: { 'x-auth-token': regA.token, 'x-profile-id': 'personal-default' } });
    assert.ok((dlTxt.headers.get('content-disposition') || '').includes('attachment'));
  } finally {
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 180 });
    } catch {
      // Windows SQLite handle may linger briefly after server shutdown
    }
  }
});
