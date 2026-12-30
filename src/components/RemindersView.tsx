import React, { useEffect, useState } from 'react';
import type { CheckinCadence, ReminderSettings, TelegramLinkStatus } from '../../shared/types';
import { apiRequest } from '../utils/api';
import { isNativeMobile, syncNativeReminderSchedule } from '../utils/nativeMobile';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface RemindersViewProps {
  profileId: string;
  settings: ReminderSettings;
  onSettingsChanged: (next: ReminderSettings) => void;
}

const WEEKDAYS = [
  { id: 1, label: 'Пн' },
  { id: 2, label: 'Вт' },
  { id: 3, label: 'Ср' },
  { id: 4, label: 'Чт' },
  { id: 5, label: 'Пт' },
  { id: 6, label: 'Сб' },
  { id: 7, label: 'Вс' },
];

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export const RemindersView: React.FC<RemindersViewProps> = ({
  profileId,
  settings,
  onSettingsChanged,
}) => {
  const [form, setForm] = useState<ReminderSettings>(settings);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIosBrowser, setIsIosBrowser] = useState(false);

  const [tgStatus, setTgStatus] = useState<TelegramLinkStatus | null>(null);
  const [botTokenDraft, setBotTokenDraft] = useState('');
  const [tgMsg, setTgMsg] = useState<string | null>(null);
  const [tgBusy, setTgBusy] = useState(false);

  const refreshTelegram = async () => {
    try {
      const st = await apiRequest<TelegramLinkStatus>('/api/telegram/status');
      setTgStatus(st);
    } catch {
      setTgStatus(null);
    }
  };

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    void refreshTelegram();
  }, [profileId]);

  useEffect(() => {
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches === true ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);
    const ua = window.navigator.userAgent || '';
    const isAppleTouch = /iPhone|iPad|iPod/i.test(ua) || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    setIsIosBrowser(isAppleTouch && !isNativeMobile());

    if (!isNativeMobile() && 'serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => setPushSubscribed(Boolean(sub)))
        .catch(() => {});
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const saveForm = async (next: ReminderSettings) => {
    setForm(next);
    const saved = await apiRequest<ReminderSettings>('/api/reminders', {
      method: 'PUT',
      body: JSON.stringify(next),
    });
    onSettingsChanged(saved);
    if (isNativeMobile()) {
      const nativeRes = await syncNativeReminderSchedule(saved);
      setStatusMsg(`Настройки сохранены. ${nativeRes.note}`);
    } else {
      setStatusMsg('Настройки расписания сохранены на сервере.');
    }
  };

  const toggleDay = (dayId: number) => {
    const exists = form.daysOfWeek.includes(dayId);
    const days = exists
      ? form.daysOfWeek.filter((d) => d !== dayId)
      : [...form.daysOfWeek, dayId].sort();
    void saveForm({ ...form, daysOfWeek: days });
  };

  const handleEnablePush = async () => {
    if (isNativeMobile()) {
      setStatusMsg('В Android-приложении используются нативные локальные напоминания.');
      return;
    }
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      setStatusMsg('Браузер не поддерживает Web Push уведомления. На iPhone они доступны в iOS 16.4+ после установки на экран «Домой».');
      return;
    }

    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      setStatusMsg('Разрешение на уведомления не выдано.');
      return;
    }

    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
      await navigator.serviceWorker.ready;
      const { publicKey } = await apiRequest<{ publicKey: string }>('/api/push/vapid-public-key');
      const keyBytes = urlBase64ToUint8Array(publicKey);
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes.buffer as ArrayBuffer,
      });

      await apiRequest('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });

      setPushSubscribed(true);
      await saveForm({ ...form, enabled: true });
      setStatusMsg('Push-подписка зарегистрирована на сервере с VAPID.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Не удалось активировать Push-подписку.');
    }
  };

  const handleDisablePush = async () => {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await apiRequest('/api/push/subscribe', {
          method: 'DELETE',
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setPushSubscribed(false);
      await saveForm({ ...form, enabled: false });
      setStatusMsg('Push-уведомления полностью отключены.');
    } catch {
      await saveForm({ ...form, enabled: false });
    }
  };

  const handleTestPush = async () => {
    const res = await apiRequest<{ sent: number; failed: number }>('/api/push/test', { method: 'POST' });
    setStatusMsg(
      res.sent > 0
        ? `Сервер отправил тестовое push-уведомление (${res.sent}).`
        : 'Активной push-подписки не найдено. Сначала включите push-уведомления.'
    );
  };

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">Серверный планировщик и PWA</span>
          <h1 className="page-title">Система напоминаний</h1>
          <p className="page-subtitle">
            Настройте время, дни недели, тихие часы, временную паузу или полное отключение. Уведомления работают через Service Worker и серверный VAPID Web Push даже при закрытой вкладке.
          </p>
        </div>

        {installPrompt && (
          <button
            type="button"
            className="btn-accent"
            onClick={async () => {
              await installPrompt.prompt();
              await installPrompt.userChoice;
              setInstallPrompt(null);
            }}
          >
            Установить как приложение (PWA)
          </button>
        )}
      </div>

      <section className="grid-2">
        <article className="surface-card">
          <h2 className="card-heading">Расписание и тихие часы</h2>

          <div className="grid-2">
            <div className="field-group">
              <label className="field-label">Время напоминания</label>
              <input
                aria-label="Время напоминания"
                type="time"
                className="field-input"
                value={form.timeOfDay}
                onChange={(e) => void saveForm({ ...form, timeOfDay: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label className="field-label">Частота</label>
              <select
                aria-label="Частота напоминаний"
                className="field-select"
                value={form.cadence}
                onChange={(e) => void saveForm({ ...form, cadence: e.target.value as CheckinCadence })}
              >
                <option value="daily">Ежедневно</option>
                <option value="every_two_days">Один раз в два дня</option>
                <option value="weekly">Один раз в неделю</option>
                <option value="monthly">Один раз в месяц</option>
              </select>
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">Дни недели</span>
            <div className="fear-chip-grid">
              {WEEKDAYS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className="fear-chip"
                  aria-pressed={form.daysOfWeek.includes(d.id)}
                  onClick={() => toggleDay(d.id)}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid-2">
            <div className="field-group">
              <label className="field-label">Тихие часы (начало)</label>
              <input
                aria-label="Начало тихих часов"
                type="time"
                className="field-input"
                value={form.quietHoursStart}
                onChange={(e) => void saveForm({ ...form, quietHoursStart: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label className="field-label">Тихие часы (окончание)</label>
              <input
                aria-label="Окончание тихих часов"
                type="time"
                className="field-input"
                value={form.quietHoursEnd}
                onChange={(e) => void saveForm({ ...form, quietHoursEnd: e.target.value })}
              />
            </div>
          </div>

          <div className="field-group">
            <label className="field-label">Временная пауза до даты (необязательно)</label>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                aria-label="Пауза напоминаний до даты"
                type="date"
                className="field-input"
                value={form.pausedUntil || ''}
                onChange={(e) => void saveForm({ ...form, pausedUntil: e.target.value || null })}
              />
              {form.pausedUntil && (
                <button type="button" className="btn-secondary" onClick={() => void saveForm({ ...form, pausedUntil: null })}>
                  Снять паузу
                </button>
              )}
            </div>
          </div>
        </article>

        <article className="surface-card surface-card--elevated">
          <h2 className="card-heading">Web Push и установка PWA</h2>
          <p className="muted-text">
            Статус серверных напоминаний: <strong>{form.enabled ? 'Включены' : 'Отключены'}</strong>
            <br />
            Push-подписка браузера: <strong>{pushSubscribed ? 'Активна (VAPID)' : 'Не оформлена'}</strong>
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
            {!pushSubscribed ? (
              <button type="button" className="btn-primary" onClick={() => void handleEnablePush()}>
                Включить Push-уведомления
              </button>
            ) : (
              <>
                <button type="button" className="btn-accent" onClick={() => void handleTestPush()}>
                  Отправить тестовое уведомление
                </button>
                <button type="button" className="btn-danger-ghost" onClick={() => void handleDisablePush()}>
                  Отключить уведомления
                </button>
              </>
            )}
          </div>

          {statusMsg && <p className="muted-text" style={{ color: 'var(--accent)' }}>{statusMsg}</p>}

          <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: '0.85rem' }}>
            <span className="card-kicker">Примечание о закрытом браузере</span>
            <p className="muted-text">
              Серверный планировщик отправляет нейтральные VAPID Web Push уведомления и сообщения без раскрытия чувствительных ответов.
            </p>
          </div>

          {!isNativeMobile() && (
            <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: '0.85rem' }}>
              <span className="card-kicker">iPhone / iPad (Safari PWA)</span>
              {isStandalone ? (
                <p className="muted-text">
                  Приложение открыто в standalone-режиме с экрана «Домой». Это веб-приложение (PWA), а не нативная сборка iOS: фоновая работа и Push зависят от ограничений Safari (Web Push поддерживается в iOS 16.4+).
                </p>
              ) : isIosBrowser ? (
                <p className="muted-text">
                  Чтобы установить ANDROMEDA на главный экран iPhone: открой сайт в <strong>Safari</strong> → нажми <strong>«Поделиться»</strong> → выбери <strong>«На экран «Домой»»</strong>. После установки откроется standalone-режим без панели браузера. Ограничение PWA: без нативного iOS-приложения нет доступа к системным фоновым службам; Push работает только в iOS 16.4+ из установленной иконки.
                </p>
              ) : (
                <p className="muted-text">
                  На iPhone открой сайт в Safari, нажми «Поделиться» и выбери «На экран «Домой»» для standalone-режима. На Android доступна установка PWA или отдельный APK.
                </p>
              )}
            </div>
          )}
        </article>
      </section>

      <section className="surface-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <span className="card-kicker">Раздел 10 · Telegram Bot ↔ Core Backend</span>
            <h2 className="card-heading">Синхронизация и привязка Telegram-бота</h2>
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.90625rem' }}>
            <input
              type="checkbox"
              checked={form.telegramEnabled}
              onChange={(e) => void saveForm({ ...form, telegramEnabled: e.target.checked })}
            />
            <span>Отправлять нейтральные напоминания в Telegram</span>
          </label>
        </div>

        <p className="muted-text" style={{ marginTop: '0.4rem' }}>
          Бот использует единый календарь и цели: отметка задачи в Telegram сразу обновляет веб-приложение и Android. Психологические анкеты и кризисные тексты никогда не сохраняются в Telegram.
        </p>

        <div className="grid-2" style={{ marginTop: '0.85rem' }}>
          <div className="surface-card" style={{ padding: '1rem' }}>
            <span className="card-kicker">1. Настройка токена бота на сервере</span>
            <p className="muted-text">
              Статус сервера:{' '}
              <strong>
                {tgStatus?.botConfigured ? `Подключён (@${tgStatus.botUsername || 'bot'})` : 'Токен не задан'}
              </strong>
            </p>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
              <input
                type="password"
                className="field-input"
                style={{ flex: '1 1 200px' }}
                value={botTokenDraft}
                onChange={(e) => setBotTokenDraft(e.target.value)}
                placeholder="Токен BotFather (сохраняется на сервере)..."
              />
              <button
                type="button"
                className="btn-secondary"
                disabled={tgBusy || !botTokenDraft.trim()}
                onClick={async () => {
                  setTgBusy(true);
                  setTgMsg(null);
                  try {
                    const res = await apiRequest<{ username: string | null }>('/api/settings/telegram', {
                      method: 'POST',
                      body: JSON.stringify({ token: botTokenDraft.trim() }),
                    });
                    setBotTokenDraft('');
                    setTgMsg(`Бот @${res.username || 'bot'} проверен и запущен в режиме long-polling.`);
                    await refreshTelegram();
                  } catch (err) {
                    setTgMsg(err instanceof Error ? err.message : 'Ошибка подключения токена.');
                  } finally {
                    setTgBusy(false);
                  }
                }}
              >
                Проверить и сохранить
              </button>
            </div>
          </div>

          <div className="surface-card" style={{ padding: '1rem' }}>
            <span className="card-kicker">2. Одноразовая привязка профиля</span>
            <p className="muted-text">
              Привязка профиля: <strong>{tgStatus?.linked ? `Привязан (${tgStatus.chatMasked})` : 'Не привязан'}</strong>
            </p>

            {tgStatus?.pendingCode && (
              <div className="ai-rationale-box" style={{ marginTop: '0.5rem' }}>
                Отправьте боту <strong>{tgStatus.botUsername ? `@${tgStatus.botUsername}` : ''}</strong> команду:{' '}
                <code>/link {tgStatus.pendingCode}</code>
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', marginTop: '0.6rem' }}>
              <button
                type="button"
                className="btn-primary"
                disabled={tgBusy}
                onClick={async () => {
                  setTgBusy(true);
                  setTgMsg(null);
                  try {
                    const out = await apiRequest<{ code: string }>('/api/telegram/link-code', { method: 'POST' });
                    setTgMsg(`Одноразовый код /link ${out.code} создан (действует 15 минут).`);
                    await refreshTelegram();
                  } catch (err) {
                    setTgMsg(err instanceof Error ? err.message : 'Не удалось создать код привязки.');
                  } finally {
                    setTgBusy(false);
                  }
                }}
              >
                Создать код привязки
              </button>

              {tgStatus?.linked && (
                <button
                  type="button"
                  className="btn-danger-ghost"
                  onClick={async () => {
                    setTgMsg(null);
                    try {
                      await apiRequest('/api/telegram/link', { method: 'DELETE' });
                      setTgMsg('Привязка Telegram удалена.');
                      await refreshTelegram();
                    } catch (err) {
                      setTgMsg(err instanceof Error ? err.message : 'Не удалось отвязать Telegram.');
                    }
                  }}
                >
                  Отвязать
                </button>
              )}
            </div>
          </div>
        </div>

        {tgMsg && <p className="muted-text" style={{ color: 'var(--accent)', marginTop: '0.65rem' }}>{tgMsg}</p>}
      </section>
    </main>
  );
};
