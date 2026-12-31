import * as webpush from 'web-push';
import { blindIndex, decryptSensitive, encryptSensitive } from './crypto';
import {
  db,
  deletePushSubscription,
  getReminderSettings,
  getServerSetting,
  listAllReminderSettings,
  listPushSubscriptions,
  saveReminderSettings,
  setServerSetting,
} from './db';
import { resolveFcmConfigFromEnv, sendFcmV1Message } from './modules/fcmAdapter';
import { isNotificationsSuppressedForProfile, resolveConsentGranted, runInSqliteTx } from './security/core';
import { getTelegramAppUrl, sendTelegramNeutralMessage } from './telegramBot';

const VAPID_PUBLIC_KEY_SETTING = 'vapid_public_key';
const VAPID_PRIVATE_KEY_SETTING = 'vapid_private_key';

let initialized = false;

export function ensureVapidKeys(): { publicKey: string; privateKey: string } {
  let publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || getServerSetting(VAPID_PUBLIC_KEY_SETTING);
  let privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || getServerSetting(VAPID_PRIVATE_KEY_SETTING);

  if (!publicKey || !privateKey) {
    const keys = webpush.generateVAPIDKeys();
    publicKey = keys.publicKey;
    privateKey = keys.privateKey;
    setServerSetting(VAPID_PUBLIC_KEY_SETTING, publicKey);
    setServerSetting(VAPID_PRIVATE_KEY_SETTING, privateKey);
  }

  if (!initialized) {
    webpush.setVapidDetails('mailto:support@deep-profile.local', publicKey, privateKey);
    initialized = true;
  }

  return { publicKey, privateKey };
}

export function getPublicVapidKey(): string {
  return ensureVapidKeys().publicKey;
}

export function buildNeutralPushPayload(
  tagPrefix: string,
  dateStr: string,
  customBody?: string
): { title: string; body: string; url: string; tag: string } {
  return {
    title: 'ANDROMEDA · Напоминание',
    body: customBody || 'Спокойная пауза для личной отметки состояния.',
    url: '/',
    tag: `${tagPrefix}-${dateStr}`,
  };
}

export async function sendPushToProfile(
  profileId: string,
  payload: { title: string; body: string; url?: string; tag?: string }
): Promise<{
  sent: number;
  failed: number;
  fcmSent?: number;
  fcmFailed?: number;
  fcmConfigured?: boolean;
  apnsSkipped?: number;
  suppressed?: boolean;
}> {
  if (!resolveConsentGranted(profileId, 'proactive_checkin') || isNotificationsSuppressedForProfile(profileId)) {
    return { sent: 0, failed: 0, suppressed: true };
  }
  ensureVapidKeys();
  const subs = listPushSubscriptions(profileId);
  let sent = 0;
  let failed = 0;

  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        sub.subscription as unknown as webpush.PushSubscription,
        JSON.stringify(payload)
      );
      sent += 1;
    } catch (err) {
      failed += 1;
      const statusCode = (err as { statusCode?: number })?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        deletePushSubscription(profileId, sub.endpoint);
      }
    }
  }

  // Native Android FCM HTTP v1 tokens (strictly neutral payload; deletes unregistered tokens)
  const fcmCfg = resolveFcmConfigFromEnv();
  let fcmSent = 0;
  let fcmFailed = 0;
  let apnsSkipped = 0;
  let deviceRows: Array<{ id: string; platform: string; token_enc: string }> = [];
  try {
    deviceRows = db
      .prepare('SELECT id, platform, token_enc FROM device_push_tokens WHERE profile_id = ?')
      .all(profileId) as Array<{ id: string; platform: string; token_enc: string }>;
  } catch {
    deviceRows = [];
  }
  for (const row of deviceRows) {
    if (row.platform === 'ios_apns') {
      // No native iOS target exists (Safari PWA uses Web Push); keep honest count.
      apnsSkipped += 1;
      continue;
    }
    const rawToken = decryptSensitive(row.token_enc);
    if (!rawToken) {
      db.prepare('DELETE FROM device_push_tokens WHERE id = ? AND profile_id = ?').run(row.id, profileId);
      fcmFailed += 1;
      continue;
    }
    const res = await sendFcmV1Message(fcmCfg, {
      deviceToken: rawToken,
      title: payload.title,
      body: payload.body,
      url: payload.url,
      tag: payload.tag,
    });
    if (res.delivered) {
      fcmSent += 1;
    } else if (res.status === 'unregistered') {
      db.prepare('DELETE FROM device_push_tokens WHERE id = ? AND profile_id = ?').run(row.id, profileId);
      fcmFailed += 1;
    } else if (res.status === 'failed') {
      fcmFailed += 1;
    }
  }

  return {
    sent: sent + fcmSent,
    failed: failed + fcmFailed,
    fcmSent,
    fcmFailed,
    fcmConfigured: Boolean(fcmCfg),
    apnsSkipped,
  };
}

export function resolveZonedDayAndMinutes(
  now: Date,
  timeZone?: string | null
): { dayStr: string; isoWeekday: number; minutes: number } {
  if (timeZone && timeZone.trim()) {
    try {
      const fmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: timeZone.trim(),
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        weekday: 'short',
        hour12: false,
      });
      const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
      const dayMap: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
      const hourNum = Number(parts.hour) % 24;
      return {
        dayStr: `${parts.year}-${parts.month}-${parts.day}`,
        isoWeekday: dayMap[parts.weekday] || (now.getDay() === 0 ? 7 : now.getDay()),
        minutes: hourNum * 60 + Number(parts.minute),
      };
    } catch {
      // Fallback safely to server local time for invalid TZ string
    }
  }
  return {
    dayStr: toIsoDay(now),
    isoWeekday: now.getDay() === 0 ? 7 : now.getDay(),
    minutes: now.getHours() * 60 + now.getMinutes(),
  };
}

export function maskDeviceToken(token: string): string {
  if (token.length <= 8) return '****';
  return `${token.slice(0, 4)}...${token.slice(-4)}`;
}

export function saveDevicePushToken(
  profileId: string,
  platform: 'android_fcm' | 'ios_apns',
  rawToken: string,
  deviceLabel?: string
): { id: string; platform: string; maskedToken: string } {
  const token = rawToken.trim();
  const tokenHmac = blindIndex(`${platform}:${token}`);
  const now = new Date().toISOString();
  const newId = `dpt_${Date.now()}_${tokenHmac.slice(0, 8)}`;
  const enc = encryptSensitive(token) || '';
  const safeLabel = (deviceLabel || '').trim().slice(0, 80);
  // Atomic upsert keyed on UNIQUE(profile_id, token_hmac) prevents concurrent duplicate-registration 500s
  const id = runInSqliteTx(() => {
    db.prepare(`
      INSERT INTO device_push_tokens (id, profile_id, platform, token_enc, token_hmac, device_label, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(profile_id, token_hmac) DO UPDATE SET
        token_enc = excluded.token_enc,
        device_label = excluded.device_label,
        updated_at = excluded.updated_at
    `).run(newId, profileId, platform, enc, tokenHmac, safeLabel, now, now);
    const row = db
      .prepare('SELECT id FROM device_push_tokens WHERE profile_id = ? AND token_hmac = ?')
      .get(profileId, tokenHmac) as { id: string };
    return row.id;
  });
  return { id, platform, maskedToken: maskDeviceToken(token) };
}

function isWithinQuietHours(nowMinutes: number, startHHMM: string, endHHMM: string): boolean {
  const [sh, sm] = startHHMM.split(':').map(Number);
  const [eh, em] = endHHMM.split(':').map(Number);
  if ([sh, sm, eh, em].some(Number.isNaN)) return false;

  const start = sh * 60 + sm;
  const end = eh * 60 + em;
  if (start === end) return false;
  if (start < end) return nowMinutes >= start && nowMinutes < end;
  return nowMinutes >= start || nowMinutes < end;
}

function toIsoDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

let tickInFlight = false;

export async function runReminderSchedulerTick(now = new Date()): Promise<void> {
  if (tickInFlight) return;
  tickInFlight = true;
  try {
    const allSettings = listAllReminderSettings();
    const appUrl = getTelegramAppUrl();

    for (const cfg of allSettings) {
      if (!cfg.enabled) continue;
      if (!resolveConsentGranted(cfg.profileId, 'proactive_checkin')) continue;
      if (isNotificationsSuppressedForProfile(cfg.profileId)) continue;

      const tz = (cfg as { timezone?: string | null }).timezone || null;
      const localNow = resolveZonedDayAndMinutes(now, tz);
      const todayStr = localNow.dayStr;
      const isoWeekday = localNow.isoWeekday;
      const nowMinutes = localNow.minutes;

      if (cfg.pausedUntil && todayStr <= cfg.pausedUntil) continue;
      if (!cfg.daysOfWeek.includes(isoWeekday)) continue;
      if (isWithinQuietHours(nowMinutes, cfg.quietHoursStart, cfg.quietHoursEnd)) continue;

      const [targetH, targetM] = cfg.timeOfDay.split(':').map(Number);
      if (Number.isNaN(targetH) || Number.isNaN(targetM)) continue;
      const targetMinutes = targetH * 60 + targetM;
      const rawDiff = Math.abs(nowMinutes - targetMinutes);
      if (Math.min(rawDiff, 1440 - rawDiff) > 1) continue;

      // Compare last notification date in the SAME timezone so DST & UTC midnight never double-fire
      const lastDate = cfg.lastNotifiedAt ? resolveZonedDayAndMinutes(new Date(cfg.lastNotifiedAt), tz).dayStr : null;
      if (lastDate === todayStr) continue;

      if (cfg.cadence === 'every_two_days' && lastDate) {
        if (Date.parse(todayStr) - Date.parse(lastDate) < 2 * 24 * 60 * 60 * 1000) continue;
      } else if (cfg.cadence === 'weekly' && lastDate) {
        if (Date.parse(todayStr) - Date.parse(lastDate) < 7 * 24 * 60 * 60 * 1000) continue;
      } else if (cfg.cadence === 'monthly' && lastDate) {
        if (Date.parse(todayStr) - Date.parse(lastDate) < 28 * 24 * 60 * 60 * 1000) continue;
      }

      // Strictly neutral notification text (never exposes counts, diagnoses, or sensitive views)
      const neutralPayload = buildNeutralPushPayload('checkin', todayStr);
      const pushRes = await sendPushToProfile(cfg.profileId, neutralPayload);

      let tgSent = false;
      if (cfg.telegramEnabled) {
        tgSent = await sendTelegramNeutralMessage(
          cfg.profileId,
          `ANDROMEDA: спокойное напоминание для личной отметки.\nОткрыть приложение: ${appUrl}/`
        );
      }

      if (pushRes.sent > 0 || tgSent) {
        const latest = getReminderSettings(cfg.profileId);
        saveReminderSettings({ ...latest, lastNotifiedAt: now.toISOString() });
      }
    }
  } finally {
    tickInFlight = false;
  }
}

let schedulerTimer: NodeJS.Timeout | null = null;

export function startReminderScheduler(): void {
  ensureVapidKeys();
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    void runReminderSchedulerTick().catch(() => {});
  }, 30000);
  schedulerTimer.unref?.();
}

export function stopReminderScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
