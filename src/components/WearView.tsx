import React, { useEffect, useState } from 'react';
import type { StateCheckin, WearConsents, WearMetricEntry } from '../../shared/types';
import { apiRequest } from '../utils/api';
import { InlineFieldHint } from './guide/InlineFieldHint';
import { toLocalIsoDate } from '../utils/date';
import { isNativeMobile } from '../utils/nativeMobile';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';

interface WearViewProps {
  profileId: string;
  checkins: StateCheckin[];
}

export const WearView: React.FC<WearViewProps> = ({ profileId, checkins }) => {
  const [consents, setConsents] = useState<WearConsents>({
    profileId,
    sleep: false,
    activity: false,
    heartRate: false,
    recovery: false,
    sourceLabel: '',
    updatedAt: '',
  });
  const [metrics, setMetrics] = useState<WearMetricEntry[]>([]);
  const [date, setDate] = useState(() => toLocalIsoDate());
  const [sleepHours, setSleepHours] = useState('');
  const [steps, setSteps] = useState('');
  const [restingHeartRate, setRestingHeartRate] = useState('');
  const [recoveryNote, setRecoveryNote] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const loadWear = async () => {
    const [c, m] = await Promise.all([
      apiRequest<WearConsents>('/api/wear/consents'),
      apiRequest<WearMetricEntry[]>('/api/wear/metrics'),
    ]);
    setConsents(c);
    setMetrics(m);
  };

  useEffect(() => {
    void loadWear().catch(() => {});
  }, [profileId]);

  const toggleConsent = async (key: 'sleep' | 'activity' | 'heartRate' | 'recovery', val: boolean) => {
    const next = await apiRequest<WearConsents>('/api/wear/consents', {
      method: 'PUT',
      body: JSON.stringify({ [key]: val }),
    });
    setConsents(next);
  };

  const handleAddMetric = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    try {
      await apiRequest('/api/wear/metrics', {
        method: 'POST',
        body: JSON.stringify({
          date,
          sleepHours: sleepHours ? Number(sleepHours) : undefined,
          steps: steps ? Number(steps) : undefined,
          restingHeartRate: restingHeartRate ? Number(restingHeartRate) : undefined,
          recoveryNote: recoveryNote || undefined,
          source: isNativeMobile() ? 'health_connect_sync' : 'manual_import',
        }),
      });
      setSleepHours(''); setSteps(''); setRestingHeartRate(''); setRecoveryNote('');
      await loadWear();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Ошибка добавления метрик.');
    }
  };

  const shortSleepNotes = metrics
    .filter((m) => typeof m.sleepHours === 'number' && m.sleepHours < 6.2)
    .map((m) => {
      const match = checkins.find((c) => c.date === m.date && c.energyLevel <= 2);
      return match ? `${m.date}: сон ${m.sleepHours} ч + отмечена усталость/низкая энергия` : null;
    })
    .filter(Boolean);

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">DEEP WEAR · Контекст здоровья и сна</span>
          <h1 className="page-title">Носимые устройства и физиология</h1>
          <p className="page-subtitle">
            Физические данные используются строго как дополнительный контекст по вашему разрешению. Система не ставит медицинских диагнозов по пульсу, шагам или сну.
          </p>
        </div>
      </div>

      <section className="grid-2">
        <article className="surface-card surface-card--elevated">
          <span className="card-kicker">Статус интеграции и гранулярные разрешения</span>
          <h2 className="card-heading">Какие категории данных разрешено сохранять</h2>
          <p className="muted-text">
            Состояние платформы:{' '}
            <strong>
              {isNativeMobile()
                ? 'Android Capacitor (адаптер Android Health Connect)'
                : 'Веб-браузер (доступен ручной и JSON-импорт; прямое чтение Health Connect / HealthKit требует нативного мобильного плагина)'}
            </strong>
          </p>

          <div style={{ display: 'grid', gap: '0.55rem', marginTop: '0.75rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={consents.sleep} onChange={(e) => void toggleConsent('sleep', e.target.checked)} />
              <span>Разрешить данные о длительности и режиме сна</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={consents.activity} onChange={(e) => void toggleConsent('activity', e.target.checked)} />
              <span>Разрешить данные об активности (шаги, движение)</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={consents.heartRate} onChange={(e) => void toggleConsent('heartRate', e.target.checked)} />
              <span>Разрешить данные пульса в покое</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={consents.recovery} onChange={(e) => void toggleConsent('recovery', e.target.checked)} />
              <span>Разрешить заметки о физическом восстановлении</span>
            </label>
          </div>
        </article>

        <article className="surface-card">
          <span className="card-kicker">Добавить контекстную запись за день</span>
          <InlineFieldHint
            text="Здесь работает ручной ввод сна, шагов и пульса (автоматической синхронизации с Apple Health / Google Fit нет)."
            privacy="Сохраняются только те категории, для которых ты включил галочку согласия слева."
          />
          <form onSubmit={(e) => void handleAddMetric(e)} style={{ display: 'grid', gap: '0.65rem', marginTop: '0.5rem' }}>
            <div className="grid-2">
              <div className="field-group">
                <label className="field-label">Дата</label>
                <input aria-label="Дата измерения" type="date" className="field-input" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="field-group">
                <label className="field-label">Сон (часы) {consents.sleep ? '' : '· выключено'}</label>
                <input type="number" step="0.5" min="0" max="24" className="field-input" disabled={!consents.sleep} value={sleepHours} onChange={(e) => setSleepHours(e.target.value)} placeholder="Напр. 6.5" />
              </div>
            </div>
            <div className="grid-2">
              <div className="field-group">
                <label className="field-label">Шаги {consents.activity ? '' : '· выключено'}</label>
                <input type="number" min="0" className="field-input" disabled={!consents.activity} value={steps} onChange={(e) => setSteps(e.target.value)} placeholder="Напр. 7200" />
              </div>
              <div className="field-group">
                <label className="field-label">Пульс покоя (уд/мин) {consents.heartRate ? '' : '· выключено'}</label>
                <input type="number" min="30" max="220" className="field-input" disabled={!consents.heartRate} value={restingHeartRate} onChange={(e) => setRestingHeartRate(e.target.value)} placeholder="Напр. 68" />
              </div>
            </div>
            <input type="text" className="field-input" disabled={!consents.recovery} value={recoveryNote} onChange={(e) => setRecoveryNote(e.target.value)} placeholder={consents.recovery ? 'Ощущение физического восстановления...' : 'Разрешение «Восстановление» выключено'} />
            {errMsg && <p className="error-message" style={{ color: 'var(--danger)' }}>{errMsg}</p>}
            <button type="submit" className="btn-primary">Сохранить разрешённые метрики</button>
          </form>
        </article>
      </section>

      {shortSleepNotes.length > 0 && (
        <section className="surface-card" style={{ borderColor: 'var(--accent)' }}>
          <span className="card-kicker">Контекстная связь сна и самочувствия (не диагноз)</span>
          <ul style={{ margin: 0, paddingLeft: '1.15rem' }}>
            {shortSleepNotes.map((s, i) => <li key={i} className="muted-text">{s}</li>)}
          </ul>
        </section>
      )}

      <section className="surface-card">
        <h2 className="card-heading">История записей устройств ({metrics.length})</h2>
        {metrics.length === 0 ? (
          <p className="muted-text">Данных пока нет. Включите нужные категории разрешений выше.</p>
        ) : (
          <div style={{ display: 'grid', gap: '0.5rem' }}>
            {metrics.map((m) => (
              <div key={m.id} className="answer-review-item" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="answer-review-meta">
                  {m.date} · {m.sleepHours !== undefined ? `Сон: ${m.sleepHours} ч · ` : ''}
                  {m.steps !== undefined ? `Шаги: ${m.steps} · ` : ''}
                  {m.restingHeartRate !== undefined ? `Пульс: ${m.restingHeartRate} · ` : ''}
                  {m.recoveryNote || ''}
                </span>
                <ConfirmDeleteButton
                  ariaLabel="Удалить метрику"
                  onConfirm={async () => {
                    await apiRequest(`/api/wear/metrics/${m.id}`, { method: 'DELETE' });
                    await loadWear();
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
};
