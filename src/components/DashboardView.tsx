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
import { toLocalIsoDate } from '../utils/date';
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

  // Two-period comparison state
  const [periodADays, setPeriodADays] = useState<'prev14' | 'prev30'>('prev14');
  const [periodBDays, setPeriodBDays] = useState<'last7' | 'last14'>('last7');

  const chronological = useMemo(
    () => [...checkins].sort((a, b) => a.date.localeCompare(b.date)).slice(-14),
    [checkins]
  );

  const periodStats = useMemo(() => {
    const calcWindow = (fromDaysAgo: number, toDaysAgo: number) => {
      const fromDate = new Date(Date.now() - fromDaysAgo * 86400000).toISOString().slice(0, 10);
      const toDate = new Date(Date.now() - toDaysAgo * 86400000).toISOString().slice(0, 10);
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

  // SVG Timeline coordinates
  const svgW = 540;
  const svgH = 160;
  const padX = 28;
  const padY = 20;
  const moodPoints = chronological
    .map((c, idx) => {
      const x =
        chronological.length === 1
          ? svgW / 2
          : padX + (idx / (chronological.length - 1)) * (svgW - padX * 2);
      const y = svgH - padY - ((c.moodLevel - 1) / 4) * (svgH - padY * 2);
      return { x, y, c };
    });

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">Панель самонаблюдения</span>
          <h1 className="page-title">Обзор и динамика состояния</h1>
          <p className="page-subtitle">
            Отражает только ваши фактические записи, задачи и отчёты за период наблюдения без вымышленных медицинских процентов.
          </p>
        </div>

        <button type="button" className="btn-primary" onClick={() => onNavigate('tracker')}>
          <span>Записать состояние сегодня</span>
          <ArrowRightIcon />
        </button>
      </div>

      <section className="grid-3">
        <article className="surface-card">
          <span className="card-kicker">Последняя запись</span>
          <h2 className="card-heading">
            {latestCheckin ? `${latestCheckin.moodLabel} (${latestCheckin.moodLevel}/5)` : 'Записей пока нет'}
          </h2>
          <p className="muted-text">
            {latestCheckin
              ? `${latestCheckin.date} · Сон ${latestCheckin.sleepQuality}/5`
              : 'Сделайте первую запись в трекере, чтобы начать график динамики.'}
          </p>
          <button type="button" className="text-action-link" onClick={() => onNavigate('tracker')}>
            Открыть трекер →
          </button>
        </article>

        <article className="surface-card">
          <span className="card-kicker">Следующий опрос и режим</span>
          <h2 className="card-heading">
            {reminders.cadence === 'daily'
              ? 'Ежедневно'
              : reminders.cadence === 'every_two_days'
              ? 'Раз в 2 дня'
              : reminders.cadence === 'weekly'
              ? 'Раз в неделю'
              : 'Раз в месяц'}{' '}
            · {reminders.timeOfDay}
          </h2>
          <p className="muted-text">
            Исследование заполнено на {answeredCount} из {totalQuestions} вопросов.
          </p>
          <button type="button" className="text-action-link" onClick={() => onNavigate('assessment')}>
            Продолжить исследование →
          </button>
        </article>

        <article className="surface-card">
          <span className="card-kicker">Активные цели ({activeGoals.length})</span>
          <h2 className="card-heading">
            {activeGoals[0]?.title || 'Цели ещё не заданы'}
          </h2>
          <p className="muted-text">
            {activeGoals.length > 1
              ? `Всего в работе ${activeGoals.length} персональных целей.`
              : 'Разбейте цель на посильные шаги вместе с ИИ.'}
          </p>
          <button type="button" className="text-action-link" onClick={() => onNavigate('goals')}>
            Управлять целями →
          </button>
        </article>
      </section>

      <section className="grid-2">
        <article className="surface-card">
          <span className="card-kicker">График субъективного состояния (фактические записи)</span>
          <h2 className="card-heading">Динамика за последние {chronological.length} записей</h2>

          {chronological.length === 0 ? (
            <p className="muted-text">График появится после первых записей в трекере состояния.</p>
          ) : (
            <svg viewBox={`0 0 ${svgW} ${svgH}`} width="100%" style={{ height: 'auto' }} role="img" aria-label="График субъективного состояния 1–5">
              {[1, 2, 3, 4, 5].map((lvl) => {
                const y = svgH - padY - ((lvl - 1) / 4) * (svgH - padY * 2);
                return (
                  <g key={lvl}>
                    <line x1={padX} y1={y} x2={svgW - padX} y2={y} stroke="var(--border-hairline)" strokeWidth="1" />
                    <text x="6" y={y + 4} fontSize="10" fill="var(--text-tertiary)">{lvl}</text>
                  </g>
                );
              })}

              {moodPoints.length > 1 && (
                <polyline
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                  points={moodPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                />
              )}

              {moodPoints.map((p) => (
                <circle key={p.c.id} cx={p.x} cy={p.y} r="4" fill="var(--bg-card)" stroke="var(--accent)" strokeWidth="2">
                  <title>{`${p.c.date}: ${p.c.moodLabel} (${p.c.moodLevel}/5)`}</title>
                </circle>
              ))}
            </svg>
          )}
        </article>

        <article className="surface-card">
          <span className="card-kicker">Сравнение двух периодов</span>
          <h2 className="card-heading">Сопоставление динамики и симптомов</h2>

          <div className="grid-2">
            <select className="field-select" value={periodADays} onChange={(e) => setPeriodADays(e.target.value as 'prev14' | 'prev30')}>
              <option value="prev14">Период А: 8–21 дней назад</option>
              <option value="prev30">Период А: 31–60 дней назад</option>
            </select>
            <select className="field-select" value={periodBDays} onChange={(e) => setPeriodBDays(e.target.value as 'last7' | 'last14')}>
              <option value="last7">Период Б: последние 7 дней</option>
              <option value="last14">Период Б: последние 14 дней</option>
            </select>
          </div>

          <div className="grid-2">
            <div className="epistemic-box">
              <h4>Период А</h4>
              {periodStats.pA ? (
                <div className="muted-text">
                  Записей: {periodStats.pA.count}<br />
                  Средний фон: {periodStats.pA.avgMood}/5<br />
                  Средний сон: {periodStats.pA.avgSleep}/5<br />
                  Отмечена тревога: {periodStats.pA.anxCount} раз(а)<br />
                  Отмечена апатия: {periodStats.pA.apCount} раз(а)
                </div>
              ) : (
                <div className="muted-text">Нет записей за этот период</div>
              )}
            </div>

            <div className="epistemic-box">
              <h4>Период Б</h4>
              {periodStats.pB ? (
                <div className="muted-text">
                  Записей: {periodStats.pB.count}<br />
                  Средний фон: {periodStats.pB.avgMood}/5<br />
                  Средний сон: {periodStats.pB.avgSleep}/5<br />
                  Отмечена тревога: {periodStats.pB.anxCount} раз(а)<br />
                  Отмечена апатия: {periodStats.pB.apCount} раз(а)
                </div>
              ) : (
                <div className="muted-text">Нет записей за этот период</div>
              )}
            </div>
          </div>
        </article>
      </section>

      <section className="grid-3">
        <article className="surface-card">
          <span className="card-kicker">Модуль привычек</span>
          <h2 className="card-heading">Ответов: {habitAnswers.length} · Дневник тяги: {habitCravings.length}</h2>
          <p className="muted-text">Никотин, алкоголь, вещества, препараты, поведенческие привычки и поиск причин.</p>
          <button type="button" className="text-action-link" onClick={() => onNavigate('habits')}>
            Открыть модуль привычек →
          </button>
        </article>

        <article className="surface-card">
          <span className="card-kicker">Аналитика динамики</span>
          <h2 className="card-heading">Периоды: 7д, 30д, 90д, 6м, всё время</h2>
          <p className="muted-text">Настроение, тревога, сон, стресс и привычки на основе фактических записей.</p>
          <button type="button" className="text-action-link" onClick={() => onNavigate('analytics')}>
            Открыть аналитику →
          </button>
        </article>

        <article className="surface-card">
          <span className="card-kicker">Ближайшие задачи ({upcomingEvents.length})</span>
          {upcomingEvents.length === 0 ? (
            <p className="muted-text">Запланированных задач пока нет.</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: '1.1rem', display: 'grid', gap: '0.35rem' }}>
              {upcomingEvents.map((ev) => (
                <li key={ev.id} className="muted-text">{ev.date}: {ev.title}</li>
              ))}
            </ul>
          )}
          <button type="button" className="text-action-link" onClick={() => onNavigate('calendar')}>
            Открыть календарь →
          </button>
        </article>

        <article className="surface-card">
          <span className="card-kicker">Итоги недели / месяца</span>
          <p className="muted-text">
            {latestWeekly?.summary || latestMonthly?.summary || 'Сформируйте недельный или месячный обзор в трекере.'}
          </p>
          <button type="button" className="text-action-link" onClick={() => onNavigate('tracker')}>
            К обзорам периода →
          </button>
        </article>

        <article className="surface-card">
          <span className="card-kicker">Последний отчёт ИИ</span>
          <h3 className="card-heading">{latestReport?.headline || 'Отчёт не сформирован'}</h3>
          <p className="muted-text">
            {latestReport ? `${latestReport.periodLabel} · ${latestReport.answerCount} ответов` : 'Доступен после прохождения исследования.'}
          </p>
          <button type="button" className="text-action-link" onClick={() => onNavigate('reports')}>
            Перейти к отчётам →
          </button>
        </article>
      </section>
    </main>
  );
};
