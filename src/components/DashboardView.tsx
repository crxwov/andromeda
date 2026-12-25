import React, { useMemo, useState } from 'react';
import type {
  AnalyticalReport,
  CalendarEventItem,
  HabitAnswer,
  HabitCravingLog,
  PeriodReview,
  PersonalGoal,
  ReminderSettings,
  StateCheckin,
} from '../../shared/types';
import { shiftLocalIsoDate, toLocalIsoDate } from '../utils/date';
import { CosmicCard } from './CosmicCard';
import { ArrowRightIcon } from './Icons';

interface DashboardViewProps {
  checkins: StateCheckin[];
  events: CalendarEventItem[];
  goals: PersonalGoal[];
  reviews: PeriodReview[];
  reports: AnalyticalReport[];
  reminders: ReminderSettings;
  habitAnswers: HabitAnswer[];
  habitCravings: HabitCravingLog[];
  answeredCount: number;
  totalQuestions: number;
  onNavigate: (
    tab:
      | 'assessment'
      | 'habits'
      | 'assistant'
      | 'goals'
      | 'calendar'
      | 'tracker'
      | 'analytics'
      | 'reports'
  ) => void;
}

const CADENCE_LABELS: Record<ReminderSettings['cadence'], string> = {
  daily: 'ежедневно',
  every_two_days: 'раз в 2 дня',
  weekly: 'раз в неделю',
  monthly: 'раз в месяц',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  checkins,
  events,
  goals,
  reviews,
  reports,
  reminders,
  habitAnswers,
  habitCravings,
  answeredCount,
  totalQuestions,
  onNavigate,
}) => {
  const today = toLocalIsoDate();
  const latestCheckin = checkins[0];
  const latestReport = reports[0];
  const latestWeekly = reviews.find((r) => r.periodType === 'weekly');
  const latestMonthly = reviews.find((r) => r.periodType === 'monthly');
  const activeGoals = goals.filter((g) => g.status === 'active');
  const upcomingEvents = events.filter((e) => !e.completed && e.date >= today).slice(0, 5);

  const [periodADays, setPeriodADays] = useState<'prev14' | 'prev30'>('prev14');
  const [periodBDays, setPeriodBDays] = useState<'last7' | 'last14'>('last7');

  const chronological = useMemo(
    () => [...checkins].sort((a, b) => a.date.localeCompare(b.date)).slice(-14),
    [checkins]
  );

  const periodStats = useMemo(() => {
    const calcWindow = (fromDaysAgo: number, toDaysAgo: number) => {
      const fromDate = shiftLocalIsoDate(fromDaysAgo);
      const toDate = shiftLocalIsoDate(toDaysAgo);
      const slice = checkins.filter((c) => c.date >= fromDate && c.date <= toDate);
      if (slice.length === 0) return null;
      const avgMood = (slice.reduce((s, c) => s + c.moodLevel, 0) / slice.length).toFixed(1);
      const avgSleep = (slice.reduce((s, c) => s + c.sleepQuality, 0) / slice.length).toFixed(1);
      const anxCount = slice.filter((c) => c.anxietyPresent).length;
      const apCount = slice.filter((c) => c.apathyPresent).length;
      return { count: slice.length, avgMood, avgSleep, anxCount, apCount };
    };

    const pA = periodADays === 'prev14' ? calcWindow(21, 8) : calcWindow(60, 31);
    const pB = periodBDays === 'last7' ? calcWindow(7, 0) : calcWindow(14, 0);
    return { pA, pB };
  }, [checkins, periodADays, periodBDays]);

  const svgW = 640;
  const svgH = 220;
  const padX = 32;
  const padY = 24;
  const moodPoints = chronological.map((c, idx) => {
    const x =
      chronological.length === 1
        ? svgW / 2
        : padX + (idx / (chronological.length - 1)) * (svgW - padX * 2);
    const y = svgH - padY - ((c.moodLevel - 1) / 4) * (svgH - padY * 2);
    return { x, y, c };
  });
  const areaPoints =
    moodPoints.length > 1
      ? `${moodPoints[0].x.toFixed(1)},${svgH - padY} ${moodPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} ${moodPoints[moodPoints.length - 1].x.toFixed(1)},${svgH - padY}`
      : '';

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="cosmos-eyebrow-mono">{today} · обсерватория</span>
          <h1 className="section-display-title dashboard-title">обзор</h1>
          <p className="page-subtitle">
            только фактические записи состояния, задачи и ориентиры
          </p>
        </div>

        <button type="button" className="btn-orbital-primary" onClick={() => onNavigate('tracker')}>
          <span>записать состояние</span>
          <ArrowRightIcon />
        </button>
      </div>

      <section className="stat-strip" aria-label="ключевые показатели">
        <div className="stat-cell">
          <span className="stat-label">настроение</span>
          <span className="stat-value">
            {latestCheckin ? `${latestCheckin.moodLevel}/5` : '—'}
          </span>
          <span className="stat-meta">
            {latestCheckin ? latestCheckin.moodLabel : 'нет записей'}
          </span>
        </div>

        <div className="stat-cell">
          <span className="stat-label">сон</span>
          <span className="stat-value">
            {latestCheckin ? `${latestCheckin.sleepQuality}/5` : '—'}
          </span>
          <span className="stat-meta">
            {latestCheckin ? latestCheckin.date : 'после первой записи'}
          </span>
        </div>

        <div className="stat-cell">
          <span className="stat-label">активные цели</span>
          <span className="stat-value">{activeGoals.length}</span>
          <span className="stat-meta">
            {activeGoals[0]?.title || 'пока не заданы'}
          </span>
        </div>

        <div className="stat-cell">
          <span className="stat-label">исследование</span>
          <span className="stat-value">
            {answeredCount}/{totalQuestions}
          </span>
          <span className="stat-meta">
            {CADENCE_LABELS[reminders.cadence]} · {reminders.timeOfDay}
          </span>
        </div>
      </section>

      <section className="dashboard-main-grid">
        <CosmicCard
          motif="orbit"
          tilt={false}
          className="surface-card chart-panel cosmos-chart-aura"
        >
          <div className="panel-head-row">
            <div>
              <h2 className="card-heading">динамика настроения</h2>
              <p className="panel-meta">
                последние {chronological.length} записей трекера
              </p>
            </div>
            <button type="button" className="text-action-link" onClick={() => onNavigate('analytics')}>
              вся аналитика →
            </button>
          </div>

          {chronological.length === 0 ? (
            <div className="empty-state-block">
              <p className="muted-text">
                линия появится после первой записи в трекере состояния
              </p>
              <button type="button" className="btn-secondary" onClick={() => onNavigate('tracker')}>
                открыть трекер
              </button>
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              width="100%"
              className="dashboard-chart-svg"
              role="img"
              aria-label="график субъективного состояния от 1 до 5"
            >
              <defs>
                <linearGradient id="dashAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--nebula)" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="var(--nebula)" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[1, 2, 3, 4, 5].map((lvl) => {
                const y = svgH - padY - ((lvl - 1) / 4) * (svgH - padY * 2);
                return (
                  <g key={lvl}>
                    <line
                      x1={padX}
                      y1={y}
                      x2={svgW - padX}
                      y2={y}
                      stroke="var(--border-hairline)"
                      strokeWidth="1"
                    />
                    <text
                      x="8"
                      y={y + 4}
                      fontSize="11"
                      fontFamily="var(--font-mono)"
                      fill="var(--text-tertiary)"
                    >
                      {lvl}
                    </text>
                  </g>
                );
              })}

              {areaPoints && <polygon points={areaPoints} fill="url(#dashAreaGrad)" />}

              {moodPoints.length > 1 && (
                <polyline
                  fill="none"
                  stroke="var(--text-primary)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={moodPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                />
              )}

              {moodPoints.map((p) => (
                <circle
                  key={p.c.id}
                  cx={p.x}
                  cy={p.y}
                  r="3.5"
                  fill="var(--bg-canvas)"
                  stroke="var(--nebula)"
                  strokeWidth="2"
                >
                  <title>{`${p.c.date}: ${p.c.moodLabel} (${p.c.moodLevel}/5)`}</title>
                </circle>
              ))}

              {moodPoints.length > 0 && (
                <>
                  <text
                    x={padX}
                    y={svgH - 4}
                    fontSize="11"
                    fontFamily="var(--font-mono)"
                    fill="var(--text-tertiary)"
                  >
                    {moodPoints[0].c.date}
                  </text>
                  {moodPoints.length > 1 && (
                    <text
                      x={svgW - padX}
                      y={svgH - 4}
                      textAnchor="end"
                      fontSize="11"
                      fontFamily="var(--font-mono)"
                      fill="var(--text-tertiary)"
                    >
                      {moodPoints[moodPoints.length - 1].c.date}
                    </text>
                  )}
                </>
              )}
            </svg>
          )}
        </CosmicCard>

        <CosmicCard as="aside" motif="constellation" tilt={false} className="surface-card agenda-panel">
          <div className="panel-head-row">
            <h2 className="card-heading">дальше и рядом</h2>
            <span className="mono-meta">{upcomingEvents.length}</span>
          </div>

          {upcomingEvents.length === 0 ? (
            <p className="muted-text">запланированных задач на ближайшие дни нет</p>
          ) : (
            <ul className="clean-list">
              {upcomingEvents.map((ev) => (
                <li key={ev.id} className="clean-list-row">
                  <span className="clean-list-title">{ev.title}</span>
                  <span className="mono-meta">{ev.date}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="quick-links-block">
            <button type="button" className="quick-link-row" onClick={() => onNavigate('assistant')}>
              <span>диалог с ии-помощником</span>
              <ArrowRightIcon />
            </button>
            <button type="button" className="quick-link-row" onClick={() => onNavigate('calendar')}>
              <span>календарь и задачи</span>
              <ArrowRightIcon />
            </button>
            <button type="button" className="quick-link-row" onClick={() => onNavigate('habits')}>
              <span>привычки ({habitAnswers.length} · тяга {habitCravings.length})</span>
              <ArrowRightIcon />
            </button>
            <button type="button" className="quick-link-row" onClick={() => onNavigate('goals')}>
              <span>личные цели ({activeGoals.length})</span>
              <ArrowRightIcon />
            </button>
          </div>
        </CosmicCard>
      </section>

      <section className="grid-2">
        <CosmicCard motif="meridian" tilt={false} className="surface-card">
          <div className="panel-head-row">
            <h2 className="card-heading">сравнение периодов</h2>
          </div>

          <div className="grid-2">
            <select
              className="field-select"
              aria-label="период а"
              value={periodADays}
              onChange={(e) => setPeriodADays(e.target.value as 'prev14' | 'prev30')}
            >
              <option value="prev14">8–21 дней назад</option>
              <option value="prev30">31–60 дней назад</option>
            </select>
            <select
              className="field-select"
              aria-label="период б"
              value={periodBDays}
              onChange={(e) => setPeriodBDays(e.target.value as 'last7' | 'last14')}
            >
              <option value="last7">последние 7 дней</option>
              <option value="last14">последние 14 дней</option>
            </select>
          </div>

          <div className="compare-table">
            <div className="compare-row compare-head">
              <span>показатель</span>
              <span>период а</span>
              <span>период б</span>
            </div>
            <div className="compare-row">
              <span>записей</span>
              <span className="mono-num">{periodStats.pA?.count ?? '—'}</span>
              <span className="mono-num">{periodStats.pB?.count ?? '—'}</span>
            </div>
            <div className="compare-row">
              <span>средний фон</span>
              <span className="mono-num">{periodStats.pA ? `${periodStats.pA.avgMood}/5` : '—'}</span>
              <span className="mono-num">{periodStats.pB ? `${periodStats.pB.avgMood}/5` : '—'}</span>
            </div>
            <div className="compare-row">
              <span>средний сон</span>
              <span className="mono-num">{periodStats.pA ? `${periodStats.pA.avgSleep}/5` : '—'}</span>
              <span className="mono-num">{periodStats.pB ? `${periodStats.pB.avgSleep}/5` : '—'}</span>
            </div>
            <div className="compare-row">
              <span>тревога отмечена</span>
              <span className="mono-num">{periodStats.pA?.anxCount ?? '—'}</span>
              <span className="mono-num">{periodStats.pB?.anxCount ?? '—'}</span>
            </div>
            <div className="compare-row">
              <span>апатия отмечена</span>
              <span className="mono-num">{periodStats.pA?.apCount ?? '—'}</span>
              <span className="mono-num">{periodStats.pB?.apCount ?? '—'}</span>
            </div>
          </div>
        </CosmicCard>

        <CosmicCard motif="eclipse" tilt={false} className="surface-card">
          <div className="panel-head-row">
            <h2 className="card-heading">сводки и отчёты</h2>
            <button type="button" className="text-action-link" onClick={() => onNavigate('reports')}>
              к отчётам →
            </button>
          </div>

          <div className="summary-stack">
            <div className="summary-item">
              <span className="stat-label">последний отчёт ии</span>
              <div className="summary-title">{latestReport?.headline || 'пока не сформирован'}</div>
              <p className="muted-text">
                {latestReport
                  ? `${latestReport.periodLabel} · ${latestReport.answerCount} ответов`
                  : 'формируется добровольно после прохождения нужных блоков исследования'}
              </p>
            </div>

            <div className="summary-item">
              <span className="stat-label">итоги периода</span>
              <p className="muted-text">
                {latestWeekly?.summary ||
                  latestMonthly?.summary ||
                  'недельные и месячные обзоры доступны в разделе трекера'}
              </p>
            </div>
          </div>
        </CosmicCard>
      </section>
    </main>
  );
};
