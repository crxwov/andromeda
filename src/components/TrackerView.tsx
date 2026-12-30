import React, { useState } from 'react';
import type { CheckinCadence, PeriodReview, ReminderSettings, StateCheckin } from '../../shared/types';
import { apiRequest } from '../utils/api';
import { toLocalIsoDate } from '../utils/date';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { ContextualHint } from './guide/ContextualHint';
import { SmartEmptyState } from './guide/SmartEmptyState';
import type { GuideHintId } from '../utils/andromedaGuide';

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
  guideHintDismissed?: boolean;
  onDismissGuideHint?: (id: GuideHintId) => void;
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
  guideHintDismissed,
  onDismissGuideHint,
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

      {onDismissGuideHint && (
        <ContextualHint
          hintId="tracker_intro"
          dismissed={Boolean(guideHintDismissed)}
          onDismiss={onDismissGuideHint}
        />
      )}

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
              <input aria-label="Дата записи" type="date" className="field-input" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="field-group">
              <label className="field-label">1. Как ты себя чувствуешь сегодня?</label>
              <select
                aria-label="Как ты себя чувствуешь сегодня"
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
              <label className="field-label">2. Напряжение</label>
              <select
                aria-label="Уровень напряжения"
                className="field-select"
                value={stressLevel}
                onChange={(e) => setStressLevel(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
              >
                <option value={1}>1 — Спокойно</option>
                <option value={2}>2 — Лёгкое напряжение</option>
                <option value={3}>3 — Средний стресс</option>
                <option value={4}>4 — Сильный стресс</option>
                <option value={5}>5 — Очень тяжело</option>
              </select>
            </div>

            <div className="field-group">
              <label className="field-label">3. Сколько сил сегодня?</label>
              <select
                aria-label="Сколько сил сегодня"
                className="field-select"
                value={energyLevel}
                onChange={(e) => setEnergyLevel(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
              >
                <option value={1}>1 — Почти нет</option>
                <option value={2}>2 — Мало</option>
                <option value={3}>3 — Нормально</option>
                <option value={4}>4 — Хорошо</option>
                <option value={5}>5 — Много сил</option>
              </select>
            </div>
          </div>

          <div className="field-group">
            <label className="field-label">Коротко о дне (необязательно)</label>
            <input
              type="text"
              className="field-input"
              value={mainEvent}
              onChange={(e) => setMainEvent(e.target.value)}
              placeholder="Пара слов, что было главным сегодня..."
            />
          </div>

          <details style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '0.75rem' }}>
            <summary style={{ cursor: 'pointer', fontSize: '0.82rem', color: 'rgba(255,255,255,0.62)' }}>
              Ещё детали (сон, тревога, безопасность)
            </summary>
            <div style={{ display: 'grid', gap: '0.85rem', marginTop: '0.85rem' }}>
              <div className="grid-2">
                <div className="field-group">
                  <label className="field-label">Сон</label>
                  <select
                    aria-label="Качество сна"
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
                  <label className="field-label">Выполнение планов</label>
                  <select
                    aria-label="Выполнение запланированных дел"
                    className="field-select"
                    value={tasksCompletion}
                    onChange={(e) => setTasksCompletion(e.target.value as StateCheckin['tasksCompletion'])}
                  >
                    <option value="full">Удалось почти всё</option>
                    <option value="mostly">Удалась большая часть</option>
                    <option value="partial">Удалось частично</option>
                    <option value="none">Не хватило сил</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', fontSize: '0.86rem' }}>
                  <input type="checkbox" checked={anxietyPresent} onChange={(e) => setAnxietyPresent(e.target.checked)} />
                  <span>Была тревога</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', fontSize: '0.86rem' }}>
                  <input type="checkbox" checked={habitCravingStrong} onChange={(e) => setHabitCravingStrong(e.target.checked)} />
                  <span>Была сильная тяга к привычке</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', fontSize: '0.86rem' }}>
                  <input type="checkbox" checked={apathyPresent} onChange={(e) => setApathyPresent(e.target.checked)} />
                  <span>Подавленность / апатия</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', fontSize: '0.86rem' }}>
                  <input type="checkbox" checked={lossOfControlEpisode} onChange={(e) => setLossOfControlEpisode(e.target.checked)} />
                  <span>Потеря контроля</span>
                </label>
              </div>

              {formMode === 'every_two_days' && (
                <div className="field-group">
                  <label className="field-label">Изменения по привычкам</label>
                  <input
                    type="text"
                    className="field-input"
                    value={substanceChangeNote}
                    onChange={(e) => setSubstanceChangeNote(e.target.value)}
                    placeholder="Без изменений / удалось сократить / сорвался..."
                  />
                </div>
              )}

              <div className="grid-2">
                <div className="field-group">
                  <label className="field-label">Что помогло</label>
                  <input
                    type="text"
                    className="field-input"
                    value={whatHelped}
                    onChange={(e) => setWhatHelped(e.target.value)}
                    placeholder="Прогулка, сон, разговор..."
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Мысли о самоповреждении сегодня</label>
                  <select
                    aria-label="Вопросы безопасности"
                    className="field-select"
                    value={safetyThoughts}
                    onChange={(e) => setSafetyThoughts(e.target.value as StateCheckin['safetyThoughtsToday'])}
                  >
                    <option value="no">Нет, не было</option>
                    <option value="fleeting">Были мимолётные</option>
                    <option value="persistent">Да, присутствуют сейчас</option>
                    <option value="not_asked">Пропустить</option>
                  </select>
                </div>
              </div>

              <div className="field-group">
                <label className="field-label">Вопрос для помощника</label>
                <input
                  type="text"
                  className="field-input"
                  value={problemToDiscuss}
                  onChange={(e) => setProblemToDiscuss(e.target.value)}
                  placeholder="Если хочешь что-то разобрать..."
                />
              </div>

              <div className="field-group">
                <label className="field-label">Свободная заметка</label>
                <textarea
                  className="open-textarea"
                  style={{ minBlockSize: '2.8lh', maxBlockSize: '8lh' }}
                  value={extraNotes}
                  onChange={(e) => setExtraNotes(e.target.value)}
                  placeholder="Любые мысли о дне..."
                />
              </div>
            </div>
          </details>

          <div>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Сохранение...' : 'Сохранить'}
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
          <SmartEmptyState
            kicker="Трекер состояния"
            title="Пока нет записей состояния"
            body="Здесь появятся твои короткие отметки и мягкая динамика со временем. Пропущенный день не является неудачей."
            purpose="Помогает замечать, как сон, стресс и события дня связаны между собой."
            example="Достаточно выбрать настроение (1–5) и одну строчку о том, что повлияло на день."
            whatNext="После первой записи данные появятся в истории ниже и в разделе «Аналитика»."
            whoSees="Только ты. Личные отметки не передаются партнёру в DUO."
          />
        ) : (
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {checkins.map((c) => (
              <article key={c.id} className="answer-review-item">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="answer-review-meta">
                    {c.date} · {c.moodLabel} ({c.moodLevel}/5) · Стресс: {c.stressLevel}/5 · Сон: {c.sleepQuality}/5 · Энергия: {c.energyLevel}/5
                  </span>
                  <ConfirmDeleteButton
                    ariaLabel="Удалить запись"
                    onConfirm={() => handleDeleteCheckin(c.id)}
                  />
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
