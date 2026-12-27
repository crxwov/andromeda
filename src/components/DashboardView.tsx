import React from 'react';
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
      | 'wear'
  ) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  checkins,
  events,
  goals,
  reviews: _reviews,
  reports,
  reminders,
  habitAnswers: _habitAnswers,
  habitCravings,
  answeredCount,
  totalQuestions,
  onNavigate,
}) => {
  const today = toLocalIsoDate();
  const latestCheckin = checkins[0];
  const latestReport = reports[0];
  const activeGoals = goals.filter((g) => g.status === 'active');
  const upcomingEvents = events.filter((e) => !e.completed && e.date >= today).slice(0, 4);

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">Личный профиль</span>
          <h1 className="page-title">Профиль и состояние</h1>
          <p className="page-subtitle">
            Только главное — без перегруженных графиков и лишних таблиц.
          </p>
        </div>

        <button type="button" className="btn-primary" onClick={() => onNavigate('tracker')}>
          <span>Записать состояние сегодня</span>
          <ArrowRightIcon />
        </button>
      </div>

      <section className="grid-3">
        <article className="surface-card">
          <span className="card-kicker">Состояние сегодня</span>
          <h2 className="card-heading">
            {latestCheckin ? `${latestCheckin.moodLabel} (${latestCheckin.moodLevel}/5)` : 'Записей пока нет'}
          </h2>
          <p className="muted-text">
            {latestCheckin
              ? `${latestCheckin.date} · Напряжение ${latestCheckin.stressLevel}/5 · Сон ${latestCheckin.sleepQuality}/5`
              : `Напоминание: ${reminders.timeOfDay} · 3 простых вопроса за 15 секунд.`}
          </p>
          <button type="button" className="text-action-link" onClick={() => onNavigate('tracker')}>
            Открыть быстрый трекер →
          </button>
        </article>

        <article className="surface-card">
          <span className="card-kicker">Физиология и сон</span>
          <h2 className="card-heading">Контекст тела</h2>
          <p className="muted-text">
            Сон, шаги и пульс покоя — строго по твоему разрешению. Никаких диагнозов.
          </p>
          <button type="button" className="text-action-link" onClick={() => onNavigate('wear')}>
            Открыть данные тела →
          </button>
        </article>

        <article className="surface-card">
          <span className="card-kicker">Мои привычки</span>
          <h2 className="card-heading">
            {habitCravings.length > 0 ? `В списке: ${habitCravings.length}` : 'Список пока пуст'}
          </h2>
          <p className="muted-text">
            Добавляй привычки простым плюсом — и собирай бережный план прямо в списке.
          </p>
          <button type="button" className="text-action-link" onClick={() => onNavigate('habits')}>
            Открыть привычки →
          </button>
        </article>
      </section>

      <section className="grid-2">
        <article className="surface-card">
          <span className="card-kicker">Ближайшие дела ({upcomingEvents.length})</span>
          {upcomingEvents.length === 0 ? (
            <p className="muted-text">На ближайшие дни ничего не запланировано.</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: '1.1rem', display: 'grid', gap: '0.35rem' }}>
              {upcomingEvents.map((ev) => (
                <li key={ev.id} className="muted-text">{ev.date}: {ev.title}</li>
              ))}
            </ul>
          )}
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', marginTop: '0.4rem' }}>
            <button type="button" className="text-action-link" onClick={() => onNavigate('calendar')}>
              Календарь →
            </button>
            <button type="button" className="text-action-link" onClick={() => onNavigate('goals')}>
              Цели ({activeGoals.length}) →
            </button>
          </div>
        </article>

        <article className="surface-card">
          <span className="card-kicker">Последний отчёт</span>
          <h2 className="card-heading">{latestReport?.headline || 'Отчёт ещё не собран'}</h2>
          <p className="muted-text">
            {latestReport
              ? `${latestReport.periodLabel} · ${latestReport.answerCount} ответов`
              : `Исследование пройдено на ${answeredCount} из ${totalQuestions} вопросов.`}
          </p>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', marginTop: '0.4rem' }}>
            <button type="button" className="text-action-link" onClick={() => onNavigate('reports')}>
              Открыть отчёты →
            </button>
            <button type="button" className="text-action-link" onClick={() => onNavigate('assessment')}>
              К исследованию →
            </button>
          </div>
        </article>
      </section>
    </main>
  );
};
