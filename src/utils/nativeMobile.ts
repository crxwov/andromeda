import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';
import type { ReminderSettings } from '../../shared/types';

export function isNativeMobile(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function syncNativeReminderSchedule(settings: ReminderSettings): Promise<{ ok: boolean; note: string }> {
  if (!isNativeMobile()) {
    return { ok: false, note: 'Доступно в Android-приложении Capacitor.' };
  }
  try {
    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') {
      return { ok: false, note: 'Разрешение на локальные уведомления Android не выдано.' };
    }
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel(pending);
    }
    if (!settings.enabled) {
      return { ok: true, note: 'Локальные уведомления Android отключены.' };
    }
    const [hourStr, minStr] = settings.timeOfDay.split(':');
    const hour = Math.max(0, Math.min(23, Number(hourStr || 20)));
    const minute = Math.max(0, Math.min(59, Number(minStr || 0)));

    await LocalNotifications.schedule({
      notifications: [
        {
          id: 1001,
          title: 'ANDROMEDA',
          body: 'Время для короткой отметки дня, если сейчас удобно.',
          schedule: {
            on: { hour, minute },
            repeats: true,
            allowWhileIdle: true,
          },
        },
      ],
    });
    return { ok: true, note: `Локальное уведомление Android запланировано на ${settings.timeOfDay}.` };
  } catch (err) {
    return {
      ok: false,
      note: err instanceof Error ? err.message : 'Ошибка планирования локальных уведомлений Android.',
    };
  }
}

export async function registerAndroidFcmPush(): Promise<{ ok: boolean; note: string }> {
  if (!isNativeMobile()) {
    return { ok: false, note: 'FCM Push доступен внутри собранного Android-приложения.' };
  }
  try {
    const perm = await PushNotifications.requestPermissions();
    if (perm.receive !== 'granted') {
      return { ok: false, note: 'Разрешение PushNotifications Android не выдано.' };
    }
    await PushNotifications.register();
    return { ok: true, note: 'Регистрация Android PushNotifications запущена.' };
  } catch (err) {
    return {
      ok: false,
      note: err instanceof Error ? err.message : 'Ошибка регистрации Android Push.',
    };
  }
}

export function initNativeBackHandler(onBack: () => boolean): () => void {
  if (!isNativeMobile() || typeof document === 'undefined') {
    return () => {};
  }
  const listener = (ev: Event) => {
    const handled = onBack();
    if (handled) {
      ev.preventDefault();
    }
  };
  document.addEventListener('backbutton', listener);
  return () => document.removeEventListener('backbutton', listener);
}
