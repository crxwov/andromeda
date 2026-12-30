import * as webpush from 'web-push';
import {
  deletePushSubscription,
  getReminderSettings,
  getServerSetting,
  listAllReminderSettings,
  listPushSubscriptions,
  saveReminderSettings,
  setServerSetting,
} from './db';
import { isNotificationsSuppressedForProfile, resolveConsentGranted } from './security/core';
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
): Promise<{ sent: number; failed: number; suppressed?: boolean }> {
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

  return { sent, failed };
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
    const todayStr = toIsoDay(now);
    const isoWeekday = now.getDay() === 0 ? 7 : now.getDay();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const appUrl = getTelegramAppUrl();

    for (const cfg of allSettings) {
      if (!cfg.enabled) continue;
      if (!resolveConsentGranted(cfg.profileId, 'proactive_checkin')) continue;
      if (isNotificationsSuppressedForProfile(cfg.profileId)) continue;
      if (cfg.pausedUntil && todayStr <= cfg.pausedUntil) continue;
      if (!cfg.daysOfWeek.includes(isoWeekday)) continue;
      if (isWithinQuietHours(nowMinutes, cfg.quietHoursStart, cfg.quietHoursEnd)) continue;

      const [targetH, targetM] = cfg.timeOfDay.split(':').map(Number);
      if (Number.isNaN(targetH) || Number.isNaN(targetM)) continue;
      const targetMinutes = targetH * 60 + targetM;
      if (Math.abs(nowMinutes - targetMinutes) > 1) continue;

      const lastDate = cfg.lastNotifiedAt ? cfg.lastNotifiedAt.slice(0, 10) : null;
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
