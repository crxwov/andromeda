import React, { useMemo, useState } from 'react';
import type { CalendarEventItem, CalendarItemKind, PersonalGoal, RecurrenceRule } from '../../shared/types';
import { apiDownloadBlob, apiRequest } from '../utils/api';
import { addDays, startOfWeek, toLocalIsoDate } from '../utils/date';
import { ArrowLeftIcon, ArrowRightIcon, DownloadIcon, PlusIcon } from './Icons';
import { ContextualHint } from './guide/ContextualHint';
import { SmartEmptyState } from './guide/SmartEmptyState';
import { InlineFieldHint } from './guide/InlineFieldHint';
import type { GuideHintId } from '../utils/andromedaGuide';

interface CalendarViewProps {
  events: CalendarEventItem[];
  goals: PersonalGoal[];
  consentGranted: boolean;
  onEventsChanged: () => void;
  onRequestConsent: () => void;
  guideHintDismissed?: boolean;
  onDismissGuideHint?: (id: GuideHintId) => void;
}

function occursOnDate(item: CalendarEventItem, targetDate: string): boolean {
  if (item.date === targetDate) return true;
  if (targetDate < item.date || item.recurrence === 'none') return false;
  if (item.recurrence === 'daily') return true;
  const [y, m, d] = targetDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dayOfWeek = dt.getDay();
  if (item.recurrence === 'weekdays') return dayOfWeek >= 1 && dayOfWeek <= 5;
  if (item.recurrence === 'weekly') {
    const [sy, sm, sd] = item.date.split('-').map(Number);
    return new Date(sy, sm - 1, sd).getDay() === dayOfWeek;
  }
  return false;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  events,
  goals,
  consentGranted,
  onEventsChanged,
  onRequestConsent,
  guideHintDismissed,
  onDismissGuideHint,
}) => {
  const todayStr = useMemo(() => toLocalIsoDate(), []);
  const [viewMode, setViewMode] = useState<'day' | 'week' | 'month'>('week');
  const [anchorDate, setAnchorDate] = useState<string>(todayStr);

  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<CalendarItemKind>('task');
  const [date, setDate] = useState(todayStr);
  const [time, setTime] = useState('');
  const [recurrence, setRecurrence] = useState<RecurrenceRule>('none');
  const [goalId, setGoalId] = useState('');
  const [notes, setNotes] = useState('');

  const [missedModalTask, setMissedModalTask] = useState<CalendarEventItem | null>(null);
  const [missedReason, setMissedReason] = useState('');
  const [missedAdvice, setMissedAdvice] = useState<{
    reflection: string;
    adjustedTitle: string;
    suggestedDateOffsetDays: number;
  } | null>(null);
  const [busySupport, setBusySupport] = useState(false);

  const weekStart = useMemo(() => startOfWeek(anchorDate), [anchorDate]);
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );

  const monthDays = useMemo(() => {
    const [y, m] = anchorDate.split('-').map(Number);
    const first = new Date(y, m - 1, 1);
    const startOffset = first.getDay() === 0 ? 6 : first.getDay() - 1;
    const gridStart = new Date(y, m - 1, 1 - startOffset);
    return Array.from({ length: 35 }, (_, i) => {
      const dt = new Date(gridStart);
      dt.setDate(gridStart.getDate() + i);
      return {
        date: toLocalIsoDate(dt),
        inMonth: dt.getMonth() === m - 1,
        dayNum: dt.getDate(),
      };
    });
  }, [anchorDate]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await apiRequest('/api/calendar', {
      method: 'POST',
      body: JSON.stringify({
        title: title.trim(),
        kind,
        date,
        time: time || undefined,
        recurrence,
        goalId: goalId || undefined,
        notes,
      }),
    });
    setTitle('');
    setNotes('');
    onEventsChanged();
  };

  const toggleComplete = async (ev: CalendarEventItem) => {
    await apiRequest('/api/calendar', {
      method: 'POST',
      body: JSON.stringify({ ...ev, completed: !ev.completed }),
    });
    onEventsChanged();
  };

  const shiftDate = async (ev: CalendarEventItem, days: number) => {
    await apiRequest('/api/calendar', {
      method: 'POST',
      body: JSON.stringify({ ...ev, date: addDays(ev.date, days) }),
    });
    onEventsChanged();
  };

  const handleDelete = async (id: string) => {
    await apiRequest(`/api/calendar/${id}`, { method: 'DELETE' });
    onEventsChanged();
  };

  const handleMissedSupport = async () => {
    if (!missedModalTask) return;
    if (!consentGranted) {
      onRequestConsent();
      return;
    }
    setBusySupport(true);
    try {
      const res = await apiRequest<{
        reflection: string;
        adjustedTitle: string;
        suggestedDateOffsetDays: number;
      }>(`/api/calendar/${missedModalTask.id}/missed-support`, {
        method: 'POST',
        body: JSON.stringify({ reason: missedReason }),
      });
      setMissedAdvice(res);
    } finally {
      setBusySupport(false);
    }
  };

  const applyAdjustedTask = async () => {
    if (!missedModalTask || !missedAdvice) return;
    await apiRequest('/api/calendar', {
      method: 'POST',
      body: JSON.stringify({
        ...missedModalTask,
        title: missedAdvice.adjustedTitle,
        date: addDays(todayStr, missedAdvice.suggestedDateOffsetDays),
        missedSupportNote: missedAdvice.reflection,
      }),
    });
    setMissedModalTask(null);
    setMissedAdvice(null);
    setMissedReason('');
    onEventsChanged();
  };

  const formatDayHeader = (iso: string) =>
    new Intl.DateTimeFormat('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' }).format(
      new Date(`${iso}T12:00:00`)
    );

  const monthTitle = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(
    new Date(`${anchorDate}T12:00:00`)
  );

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">Планирование и бережная динамика</span>
          <h1 className="page-title">Мой календарь</h1>
          <p className="page-subtitle">
            Недельный и месячный календарь задач, упражнений ИИ, целей и записей состояния. Без штрафов за пропуски — при срыве плана система помогает адаптировать шаг.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', alignItems: 'center' }}>
          <button
            type="button"
            className={viewMode === 'day' ? 'btn-accent' : 'btn-secondary'}
            onClick={() => setViewMode('day')}
          >
            День
          </button>
          <button
            type="button"
            className={viewMode === 'week' ? 'btn-accent' : 'btn-secondary'}
            onClick={() => setViewMode('week')}
          >
            Неделя
          </button>
          <button
            type="button"
            className={viewMode === 'month' ? 'btn-accent' : 'btn-secondary'}
            onClick={() => setViewMode('month')}
          >
            Месяц
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void apiDownloadBlob('/api/calendar/export.ics', 'deep-profile-calendar.ics')}
          >
            <DownloadIcon />
            <span>Экспорт .ics</span>
          </button>
        </div>
      </div>

      {onDismissGuideHint && (
        <ContextualHint
          hintId="calendar_intro"
          dismissed={Boolean(guideHintDismissed)}
          onDismiss={onDismissGuideHint}
        />
      )}

      <section className="surface-card surface-card--elevated">
        <span className="card-kicker">Добавить задачу, упражнение или событие</span>
        <form onSubmit={handleCreate} style={{ display: 'grid', gap: '0.75rem' }}>
          <div className="grid-3">
            <input
              type="text"
              className="field-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например: выйти на прогулку на 15 минут"
            />
            <select aria-label="Тип события календаря" className="field-select" value={kind} onChange={(e) => setKind(e.target.value as CalendarItemKind)}>
              <option value="task">Задача</option>
              <option value="exercise">Упражнение ИИ</option>
              <option value="goal_step">Шаг к цели</option>
              <option value="habit_step">Работа над привычкой</option>
              <option value="event">Важное событие</option>
              <option value="checkin_marker">Контрольный опрос</option>
            </select>
            <select aria-label="Повторение события" className="field-select" value={recurrence} onChange={(e) => setRecurrence(e.target.value as RecurrenceRule)}>
              <option value="none">Без повторения</option>
              <option value="daily">Ежедневно</option>
              <option value="weekdays">По будням</option>
              <option value="weekly">Еженедельно</option>
            </select>
          </div>

          <div className="grid-3">
            <label className="field-group" style={{ gap: '0.25rem' }}>
              <span className="field-label" style={{ fontSize: '0.72rem' }}>Дата</span>
              <input aria-label="Дата события календаря" type="date" className="field-input" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="field-group" style={{ gap: '0.25rem' }}>
              <span className="field-label" style={{ fontSize: '0.72rem' }}>Время уведомления (во сколько напомнить)</span>
              <input aria-label="Время уведомления" type="time" className="field-input" value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
            <label className="field-group" style={{ gap: '0.25rem' }}>
              <span className="field-label" style={{ fontSize: '0.72rem' }}>Цель (если нужно)</span>
              <select aria-label="Связанная цель" className="field-select" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
                <option value="">Без привязки к цели</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>{g.title}</option>
                ))}
              </select>
            </label>
          </div>
          <InlineFieldHint
            text="Укажи короткий посильный шаг, дату и при желании повторение."
            example="«Прогулка 15 минут» · «По будням»"
            detail="Событие можно связать с личной целью; если цель потом удалишь, запись календаря останется."
            privacy="События личного календаря видны только тебе."
          />

          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="field-input"
              style={{ flex: '1 1 260px' }}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Заметка или ориентир..."
            />
            <button type="submit" className="btn-primary" disabled={!title.trim()}>
              <PlusIcon />
              <span>Добавить в календарь</span>
            </button>
          </div>
        </form>
      </section>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() =>
              setAnchorDate(
                addDays(anchorDate, viewMode === 'day' ? -1 : viewMode === 'week' ? -7 : -30)
              )
            }
            aria-label="Предыдущий период"
          >
            <ArrowLeftIcon />
          </button>
          <button type="button" className="btn-secondary" onClick={() => setAnchorDate(todayStr)}>
            Сегодня
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() =>
              setAnchorDate(
                addDays(anchorDate, viewMode === 'day' ? 1 : viewMode === 'week' ? 7 : 30)
              )
            }
            aria-label="Следующий период"
          >
            <ArrowRightIcon />
          </button>
        </div>

        <strong style={{ fontSize: '1.0625rem', textTransform: 'capitalize' }}>
          {viewMode === 'day'
            ? formatDayHeader(anchorDate)
            : viewMode === 'week'
            ? `${formatDayHeader(weekDays[0])} — ${formatDayHeader(weekDays[6])}`
            : monthTitle}
        </strong>
      </div>

      {viewMode === 'day' ? (
        (() => {
          const dayItems = events.filter((ev) => occursOnDate(ev, anchorDate));
          return (
            <section className="surface-card" aria-label="Дневной календарь">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <h2 className="card-heading">План на {formatDayHeader(anchorDate)}</h2>
                <span className="domain-count-badge">{dayItems.length}</span>
              </div>
              {dayItems.length >= 4 && (
                <div className="ai-rationale-box">
                  На этот день запланировано {dayItems.length} задач. Чтобы снизить перегрузку, часть шагов можно спокойно перенести на завтра.
                </div>
              )}
              {dayItems.length === 0 ? (
                <SmartEmptyState
                  kicker="Календарь"
                  title="На выбранный день задач пока нет"
                  body="Добавь шаг или событие, чтобы связать планы и наблюдения с конкретной датой."
                  purpose="Помогает распределять нагрузку без перегруза и возвращаться к событиям во времени."
                  example="Например: «Прогулка 20 минут» или «Спокойный вечер без экрана»."
                  whatNext="Выполненные шаги отмечаются галочкой; невыполненные можно перенести на завтра."
                  whoSees="Только ты."
                />
              ) : (
                <div style={{ display: 'grid', gap: '0.65rem' }}>
                  {dayItems.map((ev) => {
                    const isOverdue = !ev.completed && ev.date < todayStr;
                    return (
                      <article key={ev.id} className="cal-task-pill" data-done={ev.completed} data-overdue={isOverdue}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.65rem', flexWrap: 'wrap' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', flex: 1 }}>
                            <input type="checkbox" checked={ev.completed} onChange={() => void toggleComplete(ev)} />
                            <span>
                              <strong>{ev.time ? `${ev.time} · ` : ''}{ev.title}</strong>
                              {ev.notes && <span className="muted-text" style={{ display: 'block' }}>{ev.notes}</span>}
                            </span>
                          </label>
                          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                            {!ev.completed && (
                              <button type="button" className="text-action-link" onClick={() => void shiftDate(ev, 1)}>
                                Перенести (+1 дн.)
                              </button>
                            )}
                            {isOverdue && (
                              <button
                                type="button"
                                className="text-action-link"
                                onClick={() => {
                                  setMissedModalTask(ev);
                                  setMissedAdvice(null);
                                }}
                              >
                                Адаптировать
                              </button>
                            )}
                            <button
                              type="button"
                              className="text-action-link"
                              style={{ color: 'var(--text-tertiary)' }}
                              onClick={() => void handleDelete(ev.id)}
                            >
                              Удалить
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })()
      ) : viewMode === 'week' ? (
        <section className="week-grid" aria-label="Недельный календарь">
          {weekDays.map((day) => {
            const dayItems = events.filter((ev) => occursOnDate(ev, day));
            return (
              <div key={day} className="day-column" data-today={day === todayStr}>
                <div className="day-col-header">
                  <span>{formatDayHeader(day)}</span>
                  <span className="domain-count-badge">{dayItems.length}</span>
                </div>

                {dayItems.length === 0 ? (
                  <span className="question-hint">Свободный день</span>
                ) : (
                  dayItems.map((ev) => {
                    const isOverdue = !ev.completed && ev.date < todayStr;
                    return (
                      <div key={ev.id} className="cal-task-pill" data-done={ev.completed} data-overdue={isOverdue}>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.4rem', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={ev.completed}
                            onChange={() => void toggleComplete(ev)}
                          />
                          <span>
                            {ev.time ? `${ev.time} · ` : ''}{ev.title}
                          </span>
                        </label>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', fontSize: '0.75rem' }}>
                          {!ev.completed && (
                            <button type="button" className="text-action-link" style={{ fontSize: '0.75rem' }} onClick={() => void shiftDate(ev, 1)}>
                              +1 дн.
                            </button>
                          )}
                          {isOverdue && (
                            <button
                              type="button"
                              className="text-action-link"
                              style={{ fontSize: '0.75rem' }}
                              onClick={() => {
                                setMissedModalTask(ev);
                                setMissedAdvice(null);
                              }}
                            >
                              Адаптировать
                            </button>
                          )}
                          <button
                            type="button"
                            className="text-action-link"
                            style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}
                            onClick={() => void handleDelete(ev.id)}
                          >
                            Удал.
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}
        </section>
      ) : (
        <section className="month-grid" aria-label="Месячный календарь">
          {monthDays.map((cell) => {
            const cellItems = events.filter((ev) => occursOnDate(ev, cell.date));
            return (
              <div key={cell.date} className="month-cell" data-muted={!cell.inMonth} data-today={cell.date === todayStr}>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, display: 'flex', justifyContent: 'space-between' }}>
                  <span>{cell.dayNum}</span>
                  {cellItems.length > 0 && <span style={{ color: 'var(--accent)' }}>{cellItems.length}</span>}
                </div>
                {cellItems.slice(0, 3).map((ev) => (
                  <div
                    key={ev.id}
                    style={{
                      fontSize: '0.75rem',
                      padding: '0.18rem 0.35rem',
                      borderRadius: '4px',
                      backgroundColor: 'var(--bg-elevated)',
                      textDecoration: ev.completed ? 'line-through' : 'none',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={ev.title}
                  >
                    {ev.title}
                  </div>
                ))}
              </div>
            );
          })}
        </section>
      )}

      {missedModalTask && (
        <section
          className="surface-card surface-card--elevated"
          role="dialog"
          aria-modal="true"
          aria-label={`Корректировка шага: ${missedModalTask.title}`}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setMissedModalTask(null);
          }}
          style={{ borderColor: 'var(--accent)' }}
        >
          <span className="card-kicker">Бережная корректировка шага (без обвинений)</span>
          <h2 className="card-heading">Задача: «{missedModalTask.title}»</h2>
          <p className="muted-text">
            Если задача не была выполнена, это сигнал скорректировать масштаб или время, а не повод для самокритики. Расскажите коротко, что помешало:
          </p>
          <input
            type="text"
            className="field-input"
            aria-label="Что помешало выполнить задачу"
            value={missedReason}
            onChange={(e) => setMissedReason(e.target.value)}
            placeholder="Например: не хватило сил вечером, было слишком тревожно начать..."
          />
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn-accent" disabled={busySupport} onClick={() => void handleMissedSupport()}>
              {busySupport ? 'Подбор решения...' : 'Разобрать с ИИ и упростить шаг'}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setMissedModalTask(null)}>
              Закрыть
            </button>
          </div>

          {missedAdvice && (
            <div className="surface-card">
              <p className="muted-text" style={{ color: 'var(--text-primary)' }}>{missedAdvice.reflection}</p>
              <div><strong>Новый вариант шага:</strong> {missedAdvice.adjustedTitle}</div>
              <div>
                <button type="button" className="btn-primary" onClick={() => void applyAdjustedTask()}>
                  Перенести обновлённый шаг в календарь
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="surface-card">
        <span className="card-kicker">Интеграция календаря</span>
        <p className="muted-text">
          Вы можете экспортировать все события и повторяющиеся упражнения в стандартном формате <strong>.ics</strong> (кнопка «Экспорт .ics» выше) и импортировать файл в Google Calendar, Apple Calendar или Outlook. Для двусторонней OAuth-синхронизации с Google Calendar требуется явное подключение аккаунта и OAuth-конфигурации на сервере.
        </p>
      </section>
    </main>
  );
};
