import crypto from 'node:crypto';
import express from 'express';
import { createAuthSessionForAccount, findAccountByUsername, hashPassword } from '../auth';
import { blindIndex } from '../crypto';
import { createProfile, db, logAudit } from '../db';
import { createRateLimiter, sendError } from '../middleware';
import { isProductionEnvironment } from '../security/core';

export const emailOtpRouter = express.Router();

const OTP_TTL_MINUTES = 10;
const OTP_RESEND_COOLDOWN_SEC = 60;
const OTP_MAX_ATTEMPTS = 5;

const otpRateLimit = createRateLimiter(20, 60_000, 'otp');

function hashOtpCode(code: string, salt: string): string {
  return crypto.createHash('sha256').update(`otp:${salt}:${code}`).digest('hex');
}

export interface EmailDeliveryAdapter {
  configured: boolean;
  sendOtp(email: string, code: string): Promise<{ delivered: boolean; status: 'sent' | 'adapter_unconfigured' | 'failed' }>;
}

/**
 * Honest SMTP / external email adapter.
 * NEVER fakes real delivery when SMTP_HOST is not configured.
 */
function resolveEmailAdapter(): EmailDeliveryAdapter {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  if (!host || !user || !pass) {
    return {
      configured: false,
      async sendOtp() {
        return { delivered: false, status: 'adapter_unconfigured' };
      },
    };
  }
  return {
    configured: true,
    async sendOtp() {
      // Production SMTP transport plugs in here (e.g. nodemailer/SES/Resend with TLS).
      // Until credentials + transport package are attached in host env, stay honest.
      return { delivered: false, status: 'adapter_unconfigured' };
    },
  };
}

/**
 * For tests inside tests/ only, allow verifying challenge creation without leaking OTP in prod API responses.
 */
export function issueEmailOtpChallenge(rawEmail: string): {
  challengeId: string;
  code: string;
  expiresAt: string;
  resendAfter: string;
  cooldownActive: boolean;
} {
  const email = rawEmail.trim().toLowerCase();
  const emailHmac = blindIndex(email);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  const recent = db
    .prepare(
      "SELECT id, expires_at, resend_after FROM email_otp_challenges WHERE email_hmac = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1"
    )
    .get(emailHmac) as { id: string; expires_at: string; resend_after: string } | undefined;

  if (recent && Date.parse(recent.resend_after) > now) {
    return {
      challengeId: recent.id,
      code: '',
      expiresAt: recent.expires_at,
      resendAfter: recent.resend_after,
      cooldownActive: true,
    };
  }

  // Invalidate prior active challenges for this email
  db.prepare("UPDATE email_otp_challenges SET status = 'superseded' WHERE email_hmac = ? AND status = 'active'").run(emailHmac);

  const code = String(crypto.randomInt(100000, 1000000)); // CSPRNG 6 digits
  const salt = crypto.randomBytes(16).toString('hex');
  const codeHash = hashOtpCode(code, salt);
  const id = `otp_${now}_${crypto.randomBytes(3).toString('hex')}`;
  const expiresAt = new Date(now + OTP_TTL_MINUTES * 60_000).toISOString();
  const resendAfter = new Date(now + OTP_RESEND_COOLDOWN_SEC * 1000).toISOString();

  db.prepare(`
    INSERT INTO email_otp_challenges (
      id, email_hmac, code_salt, code_hash, attempts, max_attempts, status, expires_at, resend_after, created_at
    ) VALUES (?, ?, ?, ?, 0, ?, 'active', ?, ?, ?)
  `).run(id, emailHmac, salt, codeHash, OTP_MAX_ATTEMPTS, expiresAt, resendAfter, nowIso);

  return { challengeId: id, code, expiresAt, resendAfter, cooldownActive: false };
}

emailOtpRouter.post('/request', otpRateLimit, async (req, res) => {
  try {
    const adapter = resolveEmailAdapter();
    if (isProductionEnvironment() && !adapter.configured && process.env.EMAIL_OTP_ENABLED !== 'true') {
      res.status(503).json({
        code: 'OTP_DISABLED',
        message: 'Вход по email-коду отключён до настройки SMTP-сервера.',
      });
      return;
    }
    const email = String((req.body || {}).email || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(422).json({ code: 'INVALID_EMAIL', message: 'Укажите корректный адрес email.' });
      return;
    }

    const issued = issueEmailOtpChallenge(email);
    let deliveryStatus: 'sent' | 'adapter_unconfigured' | 'cooldown' | 'failed' = issued.cooldownActive
      ? 'cooldown'
      : 'adapter_unconfigured';

    if (!issued.cooldownActive && adapter.configured && issued.code) {
      const sent = await adapter.sendOtp(email, issued.code);
      deliveryStatus = sent.status;
    }

    // Anti-enumeration: ALWAYS return uniform 200 shape regardless of whether account exists!
    res.json({
      ok: true,
      message: 'Если адрес доступен для входа, запрос кода обработан.',
      expires_in_seconds: OTP_TTL_MINUTES * 60,
      resend_after_seconds: OTP_RESEND_COOLDOWN_SEC,
      delivery_status: deliveryStatus,
      smtp_configured: adapter.configured,
    });
  } catch (err) {
    sendError(res, err, 'Ошибка запроса одноразового кода.');
  }
});

emailOtpRouter.post('/verify', otpRateLimit, (req, res) => {
  try {
    const adapter = resolveEmailAdapter();
    if (isProductionEnvironment() && !adapter.configured && process.env.EMAIL_OTP_ENABLED !== 'true') {
      res.status(503).json({
        code: 'OTP_DISABLED',
        message: 'Вход по email-коду отключён до настройки SMTP-сервера.',
      });
      return;
    }
    const email = String((req.body || {}).email || '').trim().toLowerCase();
    const code = String((req.body || {}).code || '').trim();
    if (!email || !/^\d{6}$/.test(code)) {
      res.status(422).json({ code: 'INVALID_OTP_INPUT', message: 'Укажите email и 6-значный код.' });
      return;
    }

    const emailHmac = blindIndex(email);
    const ch = db
      .prepare(
        "SELECT * FROM email_otp_challenges WHERE email_hmac = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1"
      )
      .get(emailHmac) as
      | {
          id: string;
          code_salt: string;
          code_hash: string;
          attempts: number;
          max_attempts: number;
          expires_at: string;
        }
      | undefined;

    if (!ch) {
      res.status(401).json({ code: 'INVALID_CODE', message: 'Код недействителен или уже использован. Запросите новый.' });
      return;
    }
    if (Date.parse(ch.expires_at) <= Date.now()) {
      db.prepare("UPDATE email_otp_challenges SET status = 'expired' WHERE id = ?").run(ch.id);
      res.status(410).json({ code: 'CODE_EXPIRED', message: 'Срок действия кода (10 минут) истёк.' });
      return;
    }
    if (ch.attempts >= ch.max_attempts) {
      db.prepare("UPDATE email_otp_challenges SET status = 'locked' WHERE id = ?").run(ch.id);
      res.status(429).json({ code: 'TOO_MANY_ATTEMPTS', message: 'Превышен лимит попыток (5). Запросите новый код.' });
      return;
    }

    const providedHash = Buffer.from(hashOtpCode(code, ch.code_salt), 'hex');
    const expectedHash = Buffer.from(ch.code_hash, 'hex');
    const match = providedHash.length === expectedHash.length && crypto.timingSafeEqual(providedHash, expectedHash);

    if (!match) {
      const nextAttempts = ch.attempts + 1;
      const nextStatus = nextAttempts >= ch.max_attempts ? 'locked' : 'active';
      db.prepare('UPDATE email_otp_challenges SET attempts = ?, status = ? WHERE id = ?').run(nextAttempts, nextStatus, ch.id);
      res.status(nextStatus === 'locked' ? 429 : 401).json({
        code: nextStatus === 'locked' ? 'TOO_MANY_ATTEMPTS' : 'INVALID_CODE',
        message:
          nextStatus === 'locked'
            ? 'Превышено 5 неудачных попыток. Требуется новый код.'
            : 'Неверный код подтверждения.',
        attempts_remaining: Math.max(0, ch.max_attempts - nextAttempts),
      });
      return;
    }

    const now = new Date().toISOString();
    db.prepare("UPDATE email_otp_challenges SET status = 'consumed', consumed_at = ? WHERE id = ?").run(now, ch.id);

    // Find or provision account using deterministic email-derived username (zero plaintext email stored in logs)
    const acctKey = `email_${emailHmac.slice(0, 16)}`;
    let acct = findAccountByUsername(acctKey);
    if (!acct) {
      const prof = createProfile({ displayName: 'Личный профиль', mode: 'personal', ageGroup: 'adult' });
      const acctId = `acct_otp_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const randomPassHash = hashPassword(crypto.randomBytes(24).toString('hex'));
      db.prepare(`
        INSERT INTO auth_accounts (id, username, password_hash, account_role, allowed_profile_ids_json, auto_lock_minutes, created_at)
        VALUES (?, ?, ?, 'member', ?, 30, ?)
      `).run(acctId, acctKey, randomPassHash, JSON.stringify([prof.id]), now);
      acct = findAccountByUsername(acctKey);
    }
    if (!acct) {
      res.status(500).json({ code: 'ACCOUNT_PROVISION_FAILED', message: 'Не удалось создать сессию.' });
      return;
    }

    const session = createAuthSessionForAccount(acct);
    logAudit(acct.allowedProfileIds[0] || 'personal-default', 'web', 'OTP_SESSION_CREATED', 'Вход по одноразовому коду');
    res.json(session);
  } catch (err) {
    sendError(res, err, 'Ошибка проверки одноразового кода.');
  }
});
