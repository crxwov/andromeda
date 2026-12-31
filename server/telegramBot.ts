import crypto from 'node:crypto';
import type { CheckinCadence, TelegramLinkStatus } from '../shared/types';
import { blindIndex, decryptSensitive, encryptSensitive } from './crypto';
import {
  isNotificationsSuppressedForProfile,
  resolveConsentGranted,
  runInSqliteTx,
} from './security/core';
import {
  db,
  deleteServerSetting,
  getReminderSettings,
  getServerSetting,
  listCalendarEvents,
  logAudit,
  saveReminderSettings,
  setServerSetting,
  upsertCalendarEvent,
} from './db';

const TG_TOKEN_KEY = 'telegram_bot_token';
const TG_USERNAME_KEY = 'telegram_bot_username';

let pollingActive = false;
let pollAbort: AbortController | null = null;
let updateOffset = 0;

export function getTelegramToken(): string | null {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() || getServerSetting(TG_TOKEN_KEY);
}

export function getTelegramAppUrl(): string {
  return (process.env.DEEP_PROFILE_PUBLIC_URL || 'http://127.0.0.1:3001').replace(/\/+$/, '');
}

export function saveTelegramBotToken(token: string, botUsername?: string): void {
  const clean = token.trim();
  if (!clean) {
    deleteServerSetting(TG_TOKEN_KEY);
    deleteServerSetting(TG_USERNAME_KEY);
    stopTelegramBotPolling();
    return;
  }
  setServerSetting(TG_TOKEN_KEY, clean);
  if (botUsername) {
    setServerSetting(TG_USERNAME_KEY, botUsername.replace(/^@/, '').trim());
  }
  restartTelegramBotPolling();
}

export async function verifyAndSaveTelegramToken(token: string): Promise<{ ok: boolean; username?: string; error?: string }> {
  const clean = token.trim();
  if (!clean) {
    saveTelegramBotToken('');
    return { ok: true };
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${clean}/getMe`, {
      signal: AbortSignal.timeout(10000),
    });
    const data = (await res.json()) as { ok: boolean; result?: { username?: string }; description?: string };
    if (!data.ok || !data.result) {
      return { ok: false, error: data.description || 'Токен отклонён Telegram Bot API.' };
    }
    saveTelegramBotToken(clean, data.result.username);
    return { ok: true, username: data.result.username };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Telegram API недоступен.' };
  }
}

export function createTelegramLinkCode(profileId: string): { code: string; expiresAt: string } {
  const code = `DP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  runInSqliteTx(() => {
    db.prepare('DELETE FROM telegram_link_codes WHERE profile_id = ?').run(profileId);
    db.prepare('INSERT INTO telegram_link_codes (code, profile_id, expires_at) VALUES (?, ?, ?)').run(
      code,
      profileId,
      expiresAt
    );
  });
  logAudit(profileId, 'telegram', 'TG_LINK_CODE_CREATED', 'Сгенерирован одноразовый код привязки Telegram');
  return { code, expiresAt };
}

export function getTelegramLinkStatus(profileId: string): TelegramLinkStatus {
  const token = getTelegramToken();
  const botUsername = getServerSetting(TG_USERNAME_KEY);
  const link = db
    .prepare('SELECT chat_id, username FROM telegram_links WHERE profile_id = ?')
    .get(profileId) as { chat_id: string; username?: string } | undefined;

  const pending = db
    .prepare('SELECT code, expires_at FROM telegram_link_codes WHERE profile_id = ?')
    .get(profileId) as { code: string; expires_at: string } | undefined;

  const isPendingValid = pending && Date.parse(pending.expires_at) > Date.now();
  const decChat = link ? decryptSensitive(link.chat_id) || link.chat_id : null;
  const decUsername = link?.username ? decryptSensitive(link.username) || link.username : null;

  return {
    botConfigured: Boolean(token),
    botUsername: botUsername || null,
    linked: Boolean(link),
    chatMasked: decChat ? (decUsername ? `@${decUsername}` : `Chat ***${decChat.slice(-4)}`) : null,
    pendingCode: isPendingValid ? pending.code : null,
    pendingExpiresAt: isPendingValid ? pending.expires_at : null,
  };
}

export function unlinkTelegramProfile(profileId: string): void {
  db.prepare('DELETE FROM telegram_links WHERE profile_id = ?').run(profileId);
  db.prepare('DELETE FROM telegram_link_codes WHERE profile_id = ?').run(profileId);
  logAudit(profileId, 'telegram', 'TG_UNLINKED', 'Привязка Telegram-аккаунта отключена');
}

export async function sendTelegramNeutralMessage(
  profileId: string,
  text: string,
  replyMarkup?: Record<string, unknown>
): Promise<boolean> {
  if (!resolveConsentGranted(profileId, 'proactive_checkin') || isNotificationsSuppressedForProfile(profileId)) {
    return false;
  }
  const token = getTelegramToken();
  if (!token) return false;
  const link = db.prepare('SELECT chat_id FROM telegram_links WHERE profile_id = ?').get(profileId) as
    | { chat_id: string }
    | undefined;
  if (!link) return false;
  const decChatId = decryptSensitive(link.chat_id) || link.chat_id;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        chat_id: decChatId,
        text,
        reply_markup: replyMarkup,
      }),
    });
    if (res.status === 403) {
      db.prepare('DELETE FROM telegram_links WHERE profile_id = ?').run(profileId);
      logAudit(profileId, 'telegram', 'TG_UNLINKED_BLOCKED', 'Telegram-бот заблокирован пользователем (HTTP 403); привязка удалена');
      return false;
    }
    if (!res.ok) return false;
    const data = (await res.json().catch(() => ({ ok: false }))) as { ok?: boolean };
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

async function tgCall(token: string, method: string, body: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(35000),
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({ ok: false }))) as { ok?: boolean };
  if (!res.ok || data.ok === false) {
    throw new Error(`TG_API_${res.status}`);
  }
  return data;
}

function getProfileByChatId(chatId: string): string | null {
  const hmac = blindIndex(chatId);
  const row = db
    .prepare('SELECT profile_id FROM telegram_links WHERE chat_id_hmac = ? OR chat_id = ?')
    .get(hmac, chatId) as { profile_id: string } | undefined;
  return row ? row.profile_id : null;
}

async function handleTelegramUpdate(token: string, update: Record<string, unknown>): Promise<void> {
  const cb = update.callback_query as
    | { id: string; data?: string; from?: { id: number }; message?: { chat?: { id: number } } }
    | undefined;
  if (cb && cb.message?.chat?.id) {
    const chatId = String(cb.message.chat.id);
    const profileId = getProfileByChatId(chatId);
    if (!profileId) {
      await tgCall(token, 'answerCallbackQuery', { callback_query_id: cb.id, text: 'Профиль не привязан.' });
      return;
    }

    const data = cb.data || '';
    if (data.startsWith('done:')) {
      const eventId = data.slice(5);
      const task = listCalendarEvents(profileId).find((e) => e.id === eventId);
      if (task) {
        upsertCalendarEvent({
          ...task,
          completed: true,
          completedAt: new Date().toISOString(),
        });
        logAudit(profileId, 'telegram', 'TASK_COMPLETED', `Задача выполнена через Telegram: ${task.title}`);
        await tgCall(token, 'answerCallbackQuery', { callback_query_id: cb.id, text: 'Отмечено как выполненное.' });
        await tgCall(token, 'sendMessage', {
          chat_id: chatId,
          text: `Задача отмечена выполненной и синхронизирована с приложением: «${task.title}».`,
        });
      }
      return;
    }

    if (data.startsWith('cadence:')) {
      const cadence = data.slice(8) as CheckinCadence;
      const cur = getReminderSettings(profileId);
      saveReminderSettings({ ...cur, cadence });
      logAudit(profileId, 'telegram', 'CADENCE_UPDATED', `Периодичность изменена через Telegram: ${cadence}`);
      await tgCall(token, 'answerCallbackQuery', { callback_query_id: cb.id, text: 'Периодичность обновлена.' });
      await tgCall(token, 'sendMessage', {
        chat_id: chatId,
        text: `Периодичность контрольных опросов синхронизирована с приложением: ${cadence}.`,
      });
      return;
    }
  }

  const msg = update.message as
    | { text?: string; chat?: { id: number }; from?: { username?: string } }
    | undefined;
  if (!msg?.text || !msg.chat?.id) return;

  const chatId = String(msg.chat.id);
  const text = msg.text.trim();
  const appUrl = getTelegramAppUrl();

  // Security: Telegram bot handles linking & neutral commands only, never storing clinical disclosures
  if (text.startsWith('/link')) {
    const code = text.replace('/link', '').trim().toUpperCase();
    const row = db.prepare('SELECT profile_id, expires_at FROM telegram_link_codes WHERE code = ?').get(code) as
      | { profile_id: string; expires_at: string }
      | undefined;
    if (!row || Date.parse(row.expires_at) < Date.now()) {
      await tgCall(token, 'sendMessage', {
        chat_id: chatId,
        text: 'Код привязки не найден или истёк. Сгенерируйте новый код в разделе «Напоминания и каналы» приложения ANDROMEDA.',
      });
      return;
    }
    const encChat = encryptSensitive(chatId) || chatId;
    const encUsername = msg.from?.username ? encryptSensitive(msg.from.username) : null;
    const chatHmac = blindIndex(chatId);
    const linked = runInSqliteTx(() => {
      const del = db.prepare('DELETE FROM telegram_link_codes WHERE code = ? AND profile_id = ?').run(code, row.profile_id);
      if (!del.changes) return false;
      db.prepare(`
        INSERT INTO telegram_links (profile_id, chat_id, username, chat_id_hmac, linked_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(profile_id) DO UPDATE SET
          chat_id = excluded.chat_id,
          username = excluded.username,
          chat_id_hmac = excluded.chat_id_hmac,
          linked_at = excluded.linked_at
      `).run(row.profile_id, encChat, encUsername, chatHmac, new Date().toISOString());
      return true;
    });
    if (!linked) return;
    logAudit(row.profile_id, 'telegram', 'TG_LINKED', 'Telegram-аккаунт безопасно привязан к профилю');

    await tgCall(token, 'sendMessage', {
      chat_id: chatId,
      text: 'ANDROMEDA подключена. В Telegram приходят только нейтральные напоминания без личных деталей.\n\nКоманды: /schedule, /cadence, /diary, /assistant, /mute, /resume',
    });
    return;
  }

  const profileId = getProfileByChatId(chatId);
  if (!profileId) {
    await tgCall(token, 'sendMessage', {
      chat_id: chatId,
      text: 'Канал ANDROMEDA. Откройте раздел «Напоминания и каналы» в веб/Android-приложении, получите одноразовый код и отправьте сюда: /link ВАШ_КОД',
    });
    return;
  }

  if (text === '/start' || text === '/help') {
    await tgCall(token, 'sendMessage', {
      chat_id: chatId,
      text: 'ANDROMEDA синхронизирована.\n\n/schedule — задачи на сегодня\n/cadence — частота контрольных опросов\n/diary — ссылка на дневник и трекер\n/assistant — ссылка на ИИ-помощника\n/mute — отключить уведомления в Telegram\n/resume — включить уведомления снова',
    });
    return;
  }

  if (text === '/schedule') {
    const today = new Date().toISOString().slice(0, 10);
    const tasks = listCalendarEvents(profileId).filter((e) => !e.completed && e.date === today);
    if (tasks.length === 0) {
      await tgCall(token, 'sendMessage', {
        chat_id: chatId,
        text: `На сегодня (${today}) активных незавершённых задач нет. Открыть календарь: ${appUrl}/?tab=calendar`,
      });
      return;
    }
    const inline_keyboard = tasks.slice(0, 6).map((t) => [
      { text: `Выполнено: ${t.title.slice(0, 34)}`, callback_data: `done:${t.id}` },
    ]);
    await tgCall(token, 'sendMessage', {
      chat_id: chatId,
      text: `Задачи на ${today} (${tasks.length}):\n${tasks.map((t, i) => `${i + 1}. ${t.title}`).join('\n')}`,
      reply_markup: { inline_keyboard },
    });
    return;
  }

  if (text === '/cadence') {
    await tgCall(token, 'sendMessage', {
      chat_id: chatId,
      text: 'Выберите частоту контрольных опросов (синхронизируется с веб-сайтом и Android):',
      reply_markup: {
        inline_keyboard: [
          [
            { text: 'Ежедневно', callback_data: 'cadence:daily' },
            { text: 'Раз в 2 дня', callback_data: 'cadence:every_two_days' },
          ],
          [
            { text: 'Раз в неделю', callback_data: 'cadence:weekly' },
            { text: 'Раз в месяц', callback_data: 'cadence:monthly' },
          ],
        ],
      },
    });
    return;
  }

  if (text === '/mute') {
    const cur = getReminderSettings(profileId);
    saveReminderSettings({ ...cur, telegramEnabled: false });
    await tgCall(token, 'sendMessage', {
      chat_id: chatId,
      text: 'Напоминания в Telegram отключены. Чтобы включить снова, отправьте /resume или включите в настройках приложения.',
    });
    return;
  }

  if (text === '/resume') {
    const cur = getReminderSettings(profileId);
    saveReminderSettings({ ...cur, telegramEnabled: true });
    await tgCall(token, 'sendMessage', { chat_id: chatId, text: 'Напоминания в Telegram снова включены.' });
    return;
  }

  if (text === '/diary') {
    await tgCall(token, 'sendMessage', {
      chat_id: chatId,
      text: `Защищённый дневник и трекер состояния: ${appUrl}/?tab=tracker`,
    });
    return;
  }

  if (text === '/assistant') {
    await tgCall(token, 'sendMessage', {
      chat_id: chatId,
      text: `Открыть персонального ИИ-помощника: ${appUrl}/?tab=assistant`,
    });
    return;
  }

  // Neutral boundary response: do not store sensitive free-text disclosures in Telegram
  await tgCall(token, 'sendMessage', {
    chat_id: chatId,
    text: `Для конфиденциального разбора переживаний используйте защищённый ИИ-помощник внутри приложения: ${appUrl}/?tab=assistant\nДоступные команды: /schedule, /cadence, /diary`,
  });
}

const TG_OFFSET_KEY = 'telegram_update_offset';
const TG_DEDUP_RETENTION_MS = 7 * 24 * 3600_000;
const TG_DEDUP_MAX_ROWS = 5000;

export function claimTelegramUpdate(updId: number): boolean {
  if (!Number.isInteger(updId) || updId <= 0) return false;
  const nowIso = new Date().toISOString();
  const res = db
    .prepare("INSERT OR IGNORE INTO telegram_processed_updates (update_id, status, processed_at) VALUES (?, 'processing', ?)")
    .run(updId, nowIso);
  return Boolean(res.changes);
}

export function completeTelegramUpdate(updId: number): void {
  db.prepare("UPDATE telegram_processed_updates SET status = 'done', processed_at = ? WHERE update_id = ?").run(
    new Date().toISOString(),
    updId
  );
  // Bounded retention: purge entries older than 7 days or excess oldest rows
  const cutoff = new Date(Date.now() - TG_DEDUP_RETENTION_MS).toISOString();
  db.prepare('DELETE FROM telegram_processed_updates WHERE processed_at < ?').run(cutoff);
  const count = (db.prepare('SELECT COUNT(*) AS c FROM telegram_processed_updates').get() as { c: number }).c;
  if (count > TG_DEDUP_MAX_ROWS) {
    db.prepare(
      'DELETE FROM telegram_processed_updates WHERE update_id IN (SELECT update_id FROM telegram_processed_updates ORDER BY update_id ASC LIMIT ?)'
    ).run(count - TG_DEDUP_MAX_ROWS);
  }
}

export function releaseTelegramUpdateClaim(updId: number): void {
  db.prepare("DELETE FROM telegram_processed_updates WHERE update_id = ? AND status = 'processing'").run(updId);
}

function loadPersistedOffset(): number {
  const raw = getServerSetting(TG_OFFSET_KEY);
  const parsed = Number(raw || '0');
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

function persistOffset(offset: number): void {
  if (Number.isInteger(offset) && offset > 0) {
    setServerSetting(TG_OFFSET_KEY, String(offset));
  }
}

async function pollLoop(): Promise<void> {
  updateOffset = Math.max(updateOffset, loadPersistedOffset());
  while (pollingActive) {
    const token = getTelegramToken();
    if (!token) {
      pollingActive = false;
      break;
    }
    pollAbort = new AbortController();
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${token}/getUpdates?timeout=25&offset=${updateOffset}`,
        { signal: pollAbort.signal }
      );
      if (res.status === 401) {
        pollingActive = false;
        break;
      }
      if (res.status === 429) {
        const retryBody = (await res.json().catch(() => ({}))) as { parameters?: { retry_after?: number } };
        const waitSec = Math.max(2, Math.min(15, Number(retryBody.parameters?.retry_after || 5)));
        await new Promise((r) => setTimeout(r, waitSec * 1000));
        continue;
      }
      if (!res.ok) {
        await new Promise((r) => setTimeout(r, 4000));
        continue;
      }
      const data = (await res.json().catch(() => ({ ok: false }))) as { ok: boolean; result?: Array<Record<string, unknown>> };
      if (data.ok && Array.isArray(data.result)) {
        for (const upd of data.result) {
          const updId = Number(upd.update_id || 0);
          if (updId >= updateOffset) {
            updateOffset = updId + 1;
            persistOffset(updateOffset);
          }
          if (updId > 0 && !claimTelegramUpdate(updId)) continue;
          try {
            await handleTelegramUpdate(token, upd);
            if (updId > 0) completeTelegramUpdate(updId);
          } catch {
            // Release claim so Telegram can redeliver transient failures without losing updates
            if (updId > 0) releaseTelegramUpdateClaim(updId);
          }
        }
      }
    } catch {
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
}

export function startTelegramBotPolling(): void {
  const token = getTelegramToken();
  if (!token || pollingActive) return;
  pollingActive = true;
  void pollLoop();
}

export function stopTelegramBotPolling(): void {
  pollingActive = false;
  pollAbort?.abort();
}

export function restartTelegramBotPolling(): void {
  stopTelegramBotPolling();
  startTelegramBotPolling();
}
