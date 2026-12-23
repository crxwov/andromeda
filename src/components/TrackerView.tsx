import React, { useState } from 'react';
import type { CheckinCadence, PeriodReview, ReminderSettings, StateCheckin } from '../../shared/types';
import { apiRequest } from '../utils/api';
import { toLocalIsoDate } from '../utils/date';
import { TrashIcon } from './Icons';

interface TrackerViewProps {
  checkins: StateCheckin[];
  reviews: PeriodReview[];
  reminderSettings: ReminderSettings;
  consentGranted: boolean;
  onCheckinsChanged: () => void;
  onReviewsChanged: () => void;
  onCadenceChanged: (cadence: CheckinCadence) => void;
  onCrisisDetected: (source: string) => void;
  onRequestConsent: () => void;
}

const MOOD_CHOICES: Array<{ level: 1 | 2 | 3 | 4 | 5; label: string }> = [
  { level: 1, label: 'Тяжёлое / подавленное' },
  { level: 2, label: 'Сниженное / усталое' },
  { level: 3, label: 'Ровное / нейтральное' },
  { level: 4, label: 'Спокойное / устойчивое' },
  { level: 5, label: 'Ресурсное / ясное' },
];

const SLEEP_CHOICES: Array<{ level: 1 | 2 | 3 | 4 | 5; label: string }> = [
  { level: 1, label: 'Бессонница / без отдыха' },
  { level: 2, label: 'Поверхностный, прерывистый' },
  { level: 3, label: 'Средний' },
  { level: 4, label: 'Достаточный' },
  { level: 5, label: 'Глубокий и восстановительный' },
];

const CADENCE_LABELS: Record<CheckinCadence, string> = {
  daily: 'Ежедневно',
  every_two_days: 'Раз в два дня',
  weekly: 'Раз в неделю',
  monthly: 'Раз в месяц',
};

export const TrackerView: React.FC<TrackerViewProps> = ({
  checkins,
  reviews,
  reminderSettings,
  consentGranted,
  onCheckinsChanged,
  onReviewsChanged,
  onCadenceChanged,
  onCrisisDetected,
  onRequestConsent,
}) => {
  const [formMode, setFormMode] = useState<'daily' | 'every_two_days'>('daily');
  const [date, setDate] = useState(() => toLocalIsoDate());
  const [moodLevel, setMoodLevel] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [stressLevel, setStressLevel] = useState<1 | 2 | 3 | 4 | 5>(2);
  const [sleepQuality, setSleepQuality] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [energyLevel, setEnergyLevel] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [mainEvent, setMainEvent] = useState('');
  const [anxietyPresent, setAnxietyPresent] = useState(false);
  const [habitCravingStrong, setHabitCravingStrong] = useState(false);
  const [substanceChangeNote, setSubstanceChangeNote] = useState('');
  const [apathyPresent, setApathyPresent] = useState(false);
  const [lossOfControlEpisode, setLossOfControlEpisode] = useState(false);
  const [tasksCompletion, setTasksCompletion] = useState<StateCheckin['tasksCompletion']>('partial');
  const [whatHelped, setWhatHelped] = useState('');
  const [problemToDiscuss, setProblemToDiscuss] = useState('');
  const [extraNotes, setExtraNotes] = useState('');
  const [safetyThoughts, setSafetyThoughts] = useState<StateCheckin['safetyThoughtsToday']>('no');

  const [saving, setSaving] = useState(false);
  const [reviewBusy, setReviewBusy] = useState<'weekly' | 'monthly' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmitCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const moodLabel = MOOD_CHOICES.find((m) => m.level === moodLevel)?.label || 'Ровное';
      const saved = await apiRequest<StateCheckin>('/api/checkins', {
        method: 'POST',
        body: JSON.stringify({
          cadence: formMode,
          date,
          moodLevel,
          moodLabel,
          mainEvent,
          anxietyPresent,
          stressLevel,
          sleepQuality,
          energyLevel,
          habitCravingStrong,
          substanceChangeNote,
          apathyPresent,
          lossOfControlEpisode,
          tasksCompletion,
          whatHelped,
          problemToDiscuss,
          extraNotes,
          safetyThoughtsToday: safetyThoughts,
        }),
      });
      onCheckinsChanged();
      setMainEvent('');
      setSubstanceChangeNote('');
      setWhatHelped('');
      setProblemToDiscuss('');
      setExtraNotes('');
      setHabitCravingStrong(false);
      setLossOfControlEpisode(false);
      setSafetyThoughts('no');
      if (saved.crisisTriggered) {
        onCrisisDetected('Трекер состояния');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось сохранить запись.');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateReview = async (periodType: 'weekly' | 'monthly') => {
    if (!consentGranted) {
      onRequestConsent();
      return;
    }
    setReviewBusy(periodType);
    setErrorMsg(null);
    try {
      await apiRequest('/api/reviews/generate', {
        method: 'POST',
        body: JSON.stringify({ periodType }),
      });
      onReviewsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка формирования обзора.');
    } finally {
      setReviewBusy(null);
    }
  };

  const handleDeleteCheckin = async (id: string) => {
    await apiRequest(`/api/checkins/${id}`, { method: 'DELETE' });
    onCheckinsChanged();
  };

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">Регулярное самонаблюдение</span>
          <h1 className="page-title">Адаптивный трекер состояния</h1>
          <p className="page-subtitle">
            Фиксируйте состояние в удобном ритме. Вы в любой момент можете изменить периодичность опросов; ИИ предлагает интервал без навязывания.
          </p>
        </div>

        <div className="field-group" style={{ minWidth: '220px' }}>
          <label htmlFor="cadence-select" className="field-label">Предпочтительная периодичность</label>
          <select
            id="cadence-select"
            className="field-select"
            value={reminderSettings.cadence}
            onChange={(e) => onCadenceChanged(e.target.value as CheckinCadence)}
          >
            {Object.entries(CADENCE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </div>
      </div>

      <section className="surface-card">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
          <h2 className="card-heading">Новая контрольная запись</h2>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              className={formMode === 'daily' ? 'btn-accent' : 'btn-secondary'}
              onClick={() => setFormMode('daily')}
            >
              Короткий опрос (10 пунктов)
            </button>
            <button
              type="button"
              className={formMode === 'every_two_days' ? 'btn-accent' : 'btn-secondary'}
              onClick={() => setFormMode('every_two_days')}
            >
              Раз в 2 дня (развёрнутый)
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmitCheckin} style={{ display: 'grid', gap: '1.1rem' }}>
          <div className="grid-2">
            <div className="field-group">
              <label className="field-label">Дата записи</label>
              <input type="date" className="field-input" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="field-group">
              <label className="field-label">1. Эмоциональное состояние сегодня</label>
              <select
                className="field-select"
                value={moodLevel}
                onChange={(e) => setMoodLevel(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
              >
                {MOOD_CHOICES.map((m) => (
                  <option key={m.level} value={m.level}>{m.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid-2">
            <div className="field-group">
              <label className="field-label">2. Основное событие дня</label>
              <input
                type="text"
                className="field-input"
                value={mainEvent}
                onChange={(e) => setMainEvent(e.target.value)}
                placeholder="Что сегодня было главным или повлияло на состояние..."
              />
            </div>

            <div className="field-group">
              <label className="field-label">3 и 7. Тревожные переживания и тяга к привычкам</label>
              <div style={{ display: 'grid', gap: '0.45rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.90625rem' }}>
                  <input type="checkbox" checked={anxietyPresent} onChange={(e) => setAnxietyPresent(e.target.checked)} />
                  <span>3. Были тревожные переживания / страхи</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.90625rem' }}>
                  <input type="checkbox" checked={habitCravingStrong} onChange={(e) => setHabitCravingStrong(e.target.checked)} />
                  <span>7. Возникала сильная тяга к курению / алкоголю / привычкам</span>
                </label>
              </div>
            </div>
          </div>

          <div className="grid-3">
            <div className="field-group">
              <label className="field-label">4. Уровень стресса</label>
              <select
                className="field-select"
                value={stressLevel}
                onChange={(e) => setStressLevel(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
              >
                <option value={1}>1 — Почти не ощущался</option>
                <option value={2}>2 — Лёгкое напряжение</option>
                <option value={3}>3 — Умеренный стресс</option>
                <option value={4}>4 — Сильный стресс</option>
                <option value={5}>5 — Очень тяжёлое напряжение</option>
              </select>
            </div>

            <div className="field-group">
              <label className="field-label">5. Проблемы со сном</label>
              <select
                className="field-select"
                value={sleepQuality}
                onChange={(e) => setSleepQuality(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
              >
                {SLEEP_CHOICES.map((s) => (
                  <option key={s.level} value={s.level}>{s.label}</option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label className="field-label">6. Энергия и мотивация</label>
              <select
                className="field-select"
                value={energyLevel}
                onChange={(e) => setEnergyLevel(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
              >
                <option value={1}>1 — Полное истощение</option>
                <option value={2}>2 — Пониженная энергия</option>
                <option value={3}>3 — Достаточно для базовых дел</option>
                <option value={4}>4 — Устойчивая активность</option>
                <option value={5}>5 — Высокая энергия</option>
              </select>
            </div>
          </div>

          {formMode === 'every_two_days' && (
            <div className="surface-card" style={{ padding: '1rem' }}>
              <span className="card-kicker">Углубление опроса (раз в 2 дня)</span>
              <div className="grid-2" style={{ marginTop: '0.65rem' }}>
                <div style={{ display: 'grid', gap: '0.45rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.90625rem' }}>
                    <input type="checkbox" checked={apathyPresent} onChange={(e) => setApathyPresent(e.target.checked)} />
                    <span>Были эпизоды подавленности / апатии</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.90625rem' }}>
                    <input type="checkbox" checked={lossOfControlEpisode} onChange={(e) => setLossOfControlEpisode(e.target.checked)} />
                    <span>Были ситуации потери контроля</span>
                  </label>
                </div>

                <div className="field-group">
                  <label className="field-label">Изменилось ли употребление никотина, алкоголя или других веществ?</label>
                  <input
                    type="text"
                    className="field-input"
                    value={substanceChangeNote}
                    onChange={(e) => setSubstanceChangeNote(e.target.value)}
                    placeholder="Без изменений / удалось сократить / срыв на стрессе..."
                  />
                </div>
              </div>
            </div>
          )}

          <div className="grid-2">
            <div className="field-group">
              <label className="field-label">Что помогало справиться за этот период?</label>
              <input
                type="text"
                className="field-input"
                value={whatHelped}
                onChange={(e) => setWhatHelped(e.target.value)}
                placeholder="Прогулка, сон, разговор, дыхание, перерыв..."
              />
            </div>

            <div className="field-group">
              <label className="field-label">8. Выполнение запланированных дел и целей</label>
              <select
                className="field-select"
                value={tasksCompletion}
                onChange={(e) => setTasksCompletion(e.target.value as StateCheckin['tasksCompletion'])}
              >
                <option value="full">Удалось почти всё запланированное</option>
                <option value="mostly">Удалась большая часть</option>
                <option value="partial">Удалось частично</option>
                <option value="none">Не удалось — сил не хватило</option>
              </select>
            </div>
          </div>

          <div className="grid-2">
            <div className="field-group">
              <label className="field-label">9. Проблема или вопрос для ИИ-помощника</label>
              <input
                type="text"
                className="field-input"
                value={problemToDiscuss}
                onChange={(e) => setProblemToDiscuss(e.target.value)}
                placeholder="Тема для разбора с помощником..."
              />
            </div>

            <div className="field-group">
              <label className="field-label">10. Вопросы безопасности: возникали ли мысли о самоповреждении или смерти?</label>
              <select
                className="field-select"
                value={safetyThoughts}
                onChange={(e) => setSafetyThoughts(e.target.value as StateCheckin['safetyThoughtsToday'])}
              >
                <option value="no">Нет, таких мыслей не было</option>
                <option value="fleeting">Были мимолётные тяжёлые мысли</option>
                <option value="persistent">Да, такие мысли присутствуют сейчас</option>
                <option value="not_asked">Пропустить в этой записи</option>
              </select>
            </div>
          </div>

          <div className="field-group">
            <label className="field-label">Любые дополнительные пояснения</label>
            <textarea
              className="open-textarea"
              style={{ minBlockSize: '3.2lh', maxBlockSize: '9lh' }}
              value={extraNotes}
              onChange={(e) => setExtraNotes(e.target.value)}
              placeholder="Ваши наблюдения о дне и внутреннем состоянии..."
            />
          </div>

          <div>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Сохранение...' : 'Сохранить контрольную запись'}
            </button>
          </div>
        </form>
      </section>

      <section className="surface-card surface-card--elevated">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
          <div>
            <span className="card-kicker">ИИ-обзоры периодов</span>
            <h2 className="card-heading">Еженедельный и ежемесячный анализ динамики</h2>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
            <button
              type="button"
              className="btn-secondary"
              disabled={reviewBusy !== null}
              onClick={() => void handleGenerateReview('weekly')}
            >
              {reviewBusy === 'weekly' ? 'Анализ недели...' : 'Сформировать недельный обзор'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={reviewBusy !== null}
              onClick={() => void handleGenerateReview('monthly')}
            >
              {reviewBusy === 'monthly' ? 'Анализ месяца...' : 'Сформировать месячный обзор'}
            </button>
          </div>
        </div>

        {errorMsg && <p className="error-message" style={{ color: 'var(--danger)' }}>{errorMsg}</p>}

        {reviews.map((rev) => (
          <article key={rev.id} className="surface-card">
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0.5rem' }}>
              <span className="card-kicker">
                {rev.periodType === 'weekly' ? 'Недельный обзор' : 'Месячный обзор'} · {rev.startDate} — {rev.endDate}
              </span>
              {rev.suggestedCadence && (
                <button
                  type="button"
                  className="icon-pill-btn"
                  onClick={() => onCadenceChanged(rev.suggestedCadence!)}
                >
                  ИИ предлагает интервал: {CADENCE_LABELS[rev.suggestedCadence]} (Применить)
                </button>
              )}
            </div>
            <p className="muted-text" style={{ color: 'var(--text-primary)' }}>{rev.summary}</p>
            {rev.evidenceBasis && (
              <div className="ai-rationale-box">
                <strong>На основании каких данных сделан вывод:</strong> {rev.evidenceBasis}
              </div>
            )}
            {rev.habitsSummary && (
              <div className="muted-text"><strong>Динамика привычек:</strong> {rev.habitsSummary}</div>
            )}
            {rev.nextPeriodPlan.length > 0 && (
              <div>
                <strong>План на следующий период:</strong>
                <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.2rem' }}>
                  {rev.nextPeriodPlan.map((step, idx) => (
                    <li key={idx} className="muted-text">{step}</li>
                  ))}
                </ul>
              </div>
            )}
          </article>
        ))}
      </section>

      <section className="surface-card">
        <h2 className="card-heading">История записей трекера ({checkins.length})</h2>
        {checkins.length === 0 ? (
          <p className="muted-text">Записей пока нет.</p>
        ) : (
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {checkins.map((c) => (
              <article key={c.id} className="answer-review-item">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="answer-review-meta">
                    {c.date} · {c.moodLabel} ({c.moodLevel}/5) · Стресс: {c.stressLevel}/5 · Сон: {c.sleepQuality}/5 · Энергия: {c.energyLevel}/5
                  </span>
                  <button
                    type="button"
                    className="icon-pill-btn"
                    onClick={() => void handleDeleteCheckin(c.id)}
                    aria-label="Удалить запись"
                  >
                    <TrashIcon />
                  </button>
                </div>
                {c.mainEvent && <div className="muted-text"><strong>Событие дня:</strong> {c.mainEvent}</div>}
                {c.substanceChangeNote && <div className="muted-text"><strong>Привычки/вещества:</strong> {c.substanceChangeNote}</div>}
                {c.whatHelped && <div className="muted-text"><strong>Что помогло:</strong> {c.whatHelped}</div>}
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
};
