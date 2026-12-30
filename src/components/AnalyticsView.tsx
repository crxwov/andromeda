import React, { useMemo, useState } from 'react';
import { shiftLocalIsoDate } from '../utils/date';
import { SmartEmptyState } from './guide/SmartEmptyState';
import type {
  AnalyticalReport,
  CalendarEventItem,
  HabitAnswer,
  HabitCravingLog,
  PeriodReview,
  PersonalGoal,
  StateCheckin,
} from '../../shared/types';

interface AnalyticsViewProps {
  checkins: StateCheckin[];
  goals: PersonalGoal[];
  events: CalendarEventItem[];
  habitAnswers: HabitAnswer[];
  habitCravings: HabitCravingLog[];
  reports: AnalyticalReport[];
  reviews: PeriodReview[];
  onOpenTracker?: () => void;
}

type AnalyticsPeriod = '7d' | '30d' | '90d' | '6m' | 'all';

const PERIOD_LABELS: Array<{ id: AnalyticsPeriod; label: string; days: number | null }> = [
  { id: '7d', label: '7 дней', days: 7 },
  { id: '30d', label: '30 дней', days: 30 },
  { id: '90d', label: '90 дней', days: 90 },
  { id: '6m', label: '6 месяцев', days: 180 },
  { id: 'all', label: 'За всё время', days: null },
];

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  checkins,
  goals,
  events,
  habitAnswers,
  habitCravings,
  reports,
  reviews,
  onOpenTracker,
}) => {
  const [period, setPeriod] = useState<AnalyticsPeriod>('30d');

  const cutoffDate = useMemo(() => {
    const meta = PERIOD_LABELS.find((p) => p.id === period);
    if (!meta?.days) return '';
    return shiftLocalIsoDate(meta.days);
  }, [period]);

  const filteredCheckins = useMemo(
    () =>
      [...checkins]
        .filter((c) => !cutoffDate || c.date >= cutoffDate)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [checkins, cutoffDate]
  );

  const filteredCravings = useMemo(
    () =>
      habitCravings.filter((c) => !cutoffDate || c.date >= cutoffDate),
    [habitCravings, cutoffDate]
  );

  const filteredEvents = useMemo(
    () => events.filter((e) => !cutoffDate || e.date >= cutoffDate),
    [events, cutoffDate]
  );

  const metrics = useMemo(() => {
    const total = filteredCheckins.length;
    const avgMood = total > 0 ? (filteredCheckins.reduce((s, c) => s + c.moodLevel, 0) / total).toFixed(1) : '—';
    const avgSleep = total > 0 ? (filteredCheckins.reduce((s, c) => s + c.sleepQuality, 0) / total).toFixed(1) : '—';
    const avgStress = total > 0 ? (filteredCheckins.reduce((s, c) => s + c.stressLevel, 0) / total).toFixed(1) : '—';
    const anxietyCount = filteredCheckins.filter((c) => c.anxietyPresent).length;
    const cravingEpisodes = filteredCravings.length;
    const nicotineCravings = filteredCravings.filter((c) => c.category === 'nicotine').length;
    const resistedCount = filteredCravings.filter((c) => c.outcome === 'resisted' || c.outcome === 'reduced').length;
    const calDone = filteredEvents.filter((e) => e.completed).length;

    const subtasksAll = goals.flatMap((g) => g.subtasks);
    const subtasksDone = subtasksAll.filter((s) => s.done).length;

    return {
      total,
      avgMood,
      avgSleep,
      avgStress,
      anxietyCount,
      cravingEpisodes,
      nicotineCravings,
      resistedCount,
      calDone,
      calTotal: filteredEvents.length,
      subtasksDone,
      subtasksTotal: subtasksAll.length,
    };
  }, [filteredCheckins, filteredCravings, filteredEvents, goals]);

  const svgW = 560;
  const svgH = 168;
  const padX = 28;
  const padY = 20;

  const toCoords = (vals: number[]) =>
    vals.map((val, idx) => {
      const x = vals.length === 1 ? svgW / 2 : padX + (idx / (vals.length - 1)) * (svgW - padX * 2);
      const y = svgH - padY - ((val - 1) / 4) * (svgH - padY * 2);
      return { x, y, val };
    });

  const moodPts = toCoords(filteredCheckins.map((c) => c.moodLevel));
  const sleepPts = toCoords(filteredCheckins.map((c) => c.sleepQuality));
  const stressPts = toCoords(filteredCheckins.map((c) => c.stressLevel));

  const latestReport = reports[0];
  const latestReview = reviews[0];
  const nicotineCurrentAns =
    habitAnswers.find((a) => a.questionId === 'hab_nic_cigs') ||
    habitAnswers.find((a) => a.questionId === 'hab_nic_vape') ||
    habitAnswers.find((a) => a.questionId === 'hab_nic_pouches');

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">Раздел 9 · Реальные данные без вымышленных процентов</span>
          <h1 className="page-title">Аналитика динамики</h1>
          <p className="page-subtitle">
            Отображает фактические записи вашего состояния, сна, тревожных эпизодов, выполнения целей и привычек. Каждый вывод ИИ сопровождается основанием по конкретным ответам.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }} role="group" aria-label="Период анализа">
          {PERIOD_LABELS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={period === p.id ? 'btn-accent' : 'btn-secondary'}
              style={{ flex: '0 0 auto', inlineSize: 'auto', padding: '0.45rem 0.85rem', fontSize: '0.82rem', minBlockSize: '40px' }}
              onClick={() => setPeriod(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <section className="grid-3">
        <article className="surface-card">
          <span className="card-kicker">Субъективное настроение и сон</span>
          <h2 className="card-heading">Фон: {metrics.avgMood}/5 · Сон: {metrics.avgSleep}/5</h2>
          <p className="muted-text">На основании {metrics.total} фактических записей трекера за выбранный период.</p>
        </article>

        <article className="surface-card">
          <span className="card-kicker">Тревога и стресс</span>
          <h2 className="card-heading">Эпизодов тревоги: {metrics.anxietyCount} · Стресс: {metrics.avgStress}/5</h2>
          <p className="muted-text">Фиксируются только дни, где вы явно отметили тревожные переживания.</p>
        </article>

        <article className="surface-card">
          <span className="card-kicker">Цели, задачи и привычки</span>
          <h2 className="card-heading">Задачи: {metrics.calDone}/{metrics.calTotal} · Шаги целей: {metrics.subtasksDone}/{metrics.subtasksTotal}</h2>
          <p className="muted-text">
            Никотин (оценка): {nicotineCurrentAns?.choiceLabel || 'не заполнено'} · Тяга за период: {metrics.cravingEpisodes} (справились/снизили: {metrics.resistedCount}).
          </p>
        </article>
      </section>

      <section className="grid-2">
        <article className="surface-card">
          <span className="card-kicker">Линии: настроение (синий), сон (зелёный), стресс (янтарный)</span>
          <h2 className="card-heading">График за период ({PERIOD_LABELS.find((p) => p.id === period)?.label})</h2>

          {filteredCheckins.length === 0 ? (
            <SmartEmptyState
              kicker="Динамика"
              title="Пока нет записей за этот период"
              body="Отметки состояния появляются здесь по мере заполнения трекера. Пропущенные дни не оцениваются."
              purpose="Показывает твои собственные тенденции — без диагнозов и без вывода, что одно точно вызывает другое."
              example="Сделай 3–5 коротких отметок в трекере, чтобы на графике появилась линия."
              whatNext="Переключи период (7 / 30 / 90 дней) для сравнения разных отрезков."
              whoSees="Только ты."
              primaryLabel={onOpenTracker ? 'Открыть трекер' : undefined}
              onPrimaryAction={onOpenTracker}
            />
          ) : (
            <>
              <svg viewBox={`0 0 ${svgW} ${svgH}`} width="100%" style={{ height: 'auto' }} role="img" aria-label="Динамика настроения, сна и стресса от 1 до 5">
                {[1, 2, 3, 4, 5].map((lvl) => {
                  const y = svgH - padY - ((lvl - 1) / 4) * (svgH - padY * 2);
                  return (
                    <g key={lvl}>
                      <line x1={padX} y1={y} x2={svgW - padX} y2={y} stroke="var(--border-hairline)" strokeWidth="1" />
                      <text x="6" y={y + 4} fontSize="10" fill="var(--text-tertiary)">{lvl}</text>
                    </g>
                  );
                })}
                {moodPts.length > 1 && (
                  <polyline fill="none" stroke="var(--accent)" strokeWidth="2.4" points={moodPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} />
                )}
                {sleepPts.length > 1 && (
                  <polyline fill="none" stroke="var(--success)" strokeWidth="2" strokeDasharray="4 3" points={sleepPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} />
                )}
                {stressPts.length > 1 && (
                  <polyline fill="none" stroke="var(--warning)" strokeWidth="1.8" points={stressPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} />
                )}
                {moodPts.map((p, idx) => (
                  <circle key={`m-${idx}`} cx={p.x} cy={p.y} r="4.5" fill="var(--bg-card)" stroke="var(--accent)" strokeWidth="2.2">
                    <title>{`${filteredCheckins[idx]?.date}: Настроение ${p.val}/5`}</title>
                  </circle>
                ))}
                {sleepPts.map((p, idx) => (
                  <circle key={`s-${idx}`} cx={p.x} cy={p.y} r="3.8" fill="var(--bg-card)" stroke="var(--success)" strokeWidth="2">
                    <title>{`${filteredCheckins[idx]?.date}: Сон ${p.val}/5`}</title>
                  </circle>
                ))}
                {stressPts.map((p, idx) => (
                  <circle key={`t-${idx}`} cx={p.x} cy={p.y} r="3.2" fill="var(--bg-card)" stroke="var(--warning)" strokeWidth="1.8">
                    <title>{`${filteredCheckins[idx]?.date}: Стресс ${p.val}/5`}</title>
                  </circle>
                ))}
              </svg>
              <div className="question-hint" style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                <span style={{ color: 'var(--accent)' }}>— Настроение</span>
                <span style={{ color: 'var(--success)' }}>-- Сон</span>
                <span style={{ color: 'var(--warning)' }}>— Стресс</span>
              </div>
            </>
          )}
        </article>

        <article className="surface-card surface-card--elevated">
          <span className="card-kicker">Привычки и зависимое поведение</span>
          <h2 className="card-heading">Никотин и эпизоды тяги за период</h2>
          <p className="muted-text">
            Ответов в модуле привычек: <strong>{habitAnswers.length}</strong>. Эпизодов тяги за период:{' '}
            <strong>{metrics.cravingEpisodes}</strong> (из них по никотину: <strong>{metrics.nicotineCravings}</strong>).
          </p>
          {filteredCravings.length === 0 ? (
            <p className="muted-text">За этот период записей в дневнике тяги нет.</p>
          ) : (
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              {filteredCravings.slice(0, 6).map((c) => (
                <div key={c.id} className="answer-review-item">
                  <div className="answer-review-meta">
                    {c.date} · {c.substanceOrBehavior} · Сила {c.intensity}/5 · Итог: {c.outcome}
                  </div>
                  {c.trigger && <div className="muted-text">Триггер: {c.trigger}</div>}
                </div>
              ))}
            </div>
          )}
        </article>
      </section>

      <section className="surface-card">
        <span className="card-kicker">Прозрачность выводов ИИ</span>
        <h2 className="card-heading">На основании каких ответов сформированы выводы</h2>
        {latestReview?.evidenceBasis ? (
          <div className="ai-rationale-box">
            <strong>Последний обзор ({latestReview.periodType === 'weekly' ? 'неделя' : 'месяц'}):</strong>{' '}
            {latestReview.evidenceBasis}
          </div>
        ) : null}
        {latestReport ? (
          <div style={{ display: 'grid', gap: '0.6rem', marginTop: '0.75rem' }}>
            <div className="muted-text">
              <strong>Отчёт от {new Date(latestReport.createdAt).toLocaleDateString('ru-RU')}:</strong> опирается на {latestReport.answerCount} фактических ответов исследования и зафиксированные цитаты пользователя.
            </div>
            {latestReport.verbatimQuotes.slice(0, 3).map((q) => (
              <div key={q.id} className="answer-review-item">
                <div className="answer-review-q">«{q.quote}»</div>
                <div className="answer-review-meta">{q.sourceLabel} — {q.commentary}</div>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted-text">Когда будет сформирован первый 16-раздельный отчёт или обзор трекера, здесь отобразятся конкретные основания и цитаты из ваших ответов.</p>
        )}
      </section>
    </main>
  );
};
