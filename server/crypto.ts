import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve(process.cwd(), 'server', 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const keyFilePath = path.join(dataDir, '.encryption.key');

let KEY_SOURCE: 'env' | 'file' | 'generated' = 'file';

function loadOrGenerateKey(): Buffer {
  const envHex = process.env.DEEP_PROFILE_ENCRYPTION_KEY?.trim();
  if (envHex) {
    if (!/^[0-9a-fA-F]{64}$/.test(envHex)) {
      throw new Error('DEEP_PROFILE_ENCRYPTION_KEY must be exactly 64 hex characters.');
    }
    KEY_SOURCE = 'env';
    return Buffer.from(envHex, 'hex');
  }

  if (fs.existsSync(keyFilePath)) {
    const raw = fs.readFileSync(keyFilePath, 'utf8').trim();
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      KEY_SOURCE = 'file';
      return Buffer.from(raw, 'hex');
    }
  }

  KEY_SOURCE = 'generated';
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(keyFilePath, generated.toString('hex'), { mode: 0o600 });
  return generated;
}

function loadPreviousKeys(): Buffer[] {
  const raw = process.env.DEEP_PROFILE_PREVIOUS_KEYS?.trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^[0-9a-fA-F]{64}$/.test(s))
    .map((s) => Buffer.from(s, 'hex'));
}

const MASTER_KEY = loadOrGenerateKey();
const PREVIOUS_KEYS = loadPreviousKeys();
const PREFIX = 'enc:v1:';

export function getEncryptionKeyStatus() {
  return {
    algorithm: 'aes-256-gcm' as const,
    source: KEY_SOURCE,
    previousKeysConfigured: PREVIOUS_KEYS.length,
    autoRotationEnabled: false,
    kmsConfigured: false,
  };
}

export function encryptSensitive(plaintext: string | null | undefined): string | null {
  if (plaintext === null || plaintext === undefined) return null;
  if (plaintext.startsWith(PREFIX)) return plaintext;

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', MASTER_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSensitive(ciphertext: string | null | undefined): string | null {
  if (ciphertext === null || ciphertext === undefined) return null;
  if (!ciphertext.startsWith(PREFIX)) return ciphertext;

  const body = ciphertext.slice(PREFIX.length);
  const [ivB64, tagB64, dataB64] = body.split(':');
  if (!ivB64 || !tagB64 || !dataB64) return null;

  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const data = Buffer.from(dataB64, 'base64');
  for (const key of [MASTER_KEY, ...PREVIOUS_KEYS]) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    } catch {
      // Try next previous key during manual rotation window
    }
  }
  return null;
}

export function rotateCiphertext(ciphertext: string | null | undefined): string | null {
  const plain = decryptSensitive(ciphertext);
  if (plain === null) return null;
  return encryptSensitive(plain);
}

export function blindIndex(value: string): string {
  return crypto.createHmac('sha256', MASTER_KEY).update(value.trim()).digest('hex');
}
