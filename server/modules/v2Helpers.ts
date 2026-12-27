import crypto from 'node:crypto';
import type express from 'express';
import { decryptSensitive, encryptSensitive } from '../crypto';
import { resolveProfile } from '../middleware';

export function v2Id(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function requireSoloProfile(req: express.Request, res: express.Response) {
  const profile = resolveProfile(req, res);
  if (profile.mode !== 'personal') {
    res.status(403).json({
      code: 'CARE_MODE_ISOLATED',
      message: 'Модуль личной экосистемы DEEP PROFILE 2.0 изолирован от режима CARE.',
    });
    return null;
  }
  return profile;
}

export function encJson(data: unknown): string {
  return encryptSensitive(JSON.stringify(data)) || '{}';
}

export function decJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    const dec = decryptSensitive(raw);
    return dec ? (JSON.parse(dec) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function strArr(value: unknown, maxItems = 40, maxLen = 400): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => (typeof v === 'string' ? v.trim().slice(0, maxLen) : ''))
    .filter(Boolean)
    .slice(0, maxItems);
}

export function strVal(value: unknown, maxLen = 2000): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}
