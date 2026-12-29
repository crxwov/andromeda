import React, { useEffect, useMemo, useState } from 'react';
import type {
  LifeChapter,
  LifeEventCategory,
  LifeEventEntry,
  MemoryCapsule,
  PersonalGoal,
  StateCheckin,
} from '../../shared/types';
import { apiRequest } from '../utils/api';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { toLocalIsoDate } from '../utils/date';
import { PlusIcon } from './Icons';

interface LifeViewProps {
  profileId: string;
  checkins: StateCheckin[];
  goals: PersonalGoal[];
}

export const LifeView: React.FC<LifeViewProps> = ({ profileId, checkins, goals }) => {
  const [subTab, setSubTab] = useState<'timeline' | 'capsules' | 'changed' | 'energy'>('timeline');
  const [chapters, setChapters] = useState<LifeChapter[]>([]);
  const [events, setEvents] = useState<LifeEventEntry[]>([]);
  const [capsules, setCapsules] = useState<MemoryCapsule[]>([]);
  const [energy, setEnergy] = useState<{ budgetMin: number; maxSuggestedTasksPerDay: number; pendingByDate: Record<string, number> } | null>(null);

  const [chTitle, setChTitle] = useState('');
  const [chYears, setChYears] = useState('');
  const [chSummary, setChSummary] = useState('');

  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(() => toLocalIsoDate());
  const [evCategory, setEvCategory] = useState<LifeEventCategory>('milestone');
  const [evChapterId, setEvChapterId] = useState('');
  const [evReflection, setEvReflection] = useState('');

  const [capTitle, setCapTitle] = useState('');
  const [capThought, setCapThought] = useState('');
  const [capLesson, setCapLesson] = useState('');

  const [fromDateA, setFromDateA] = useState(() => toLocalIsoDate(new Date(Date.now() - 60 * 86400000)));
  const [toDateA, setToDateA] = useState(() => toLocalIsoDate(new Date(Date.now() - 30 * 86400000)));
  const [fromDateB, setFromDateB] = useState(() => toLocalIsoDate(new Date(Date.now() - 29 * 86400000)));
  const [toDateB, setToDateB] = useState(() => toLocalIsoDate());

  const loadAll = async () => {
    const [ch, ev, cap, en] = await Promise.all([
      apiRequest<LifeChapter[]>('/api/life/chapters'),
      apiRequest<LifeEventEntry[]>('/api/life/events'),
      apiRequest<MemoryCapsule[]>('/api/life/capsules'),
      apiRequest<{ budgetMin: number; maxSuggestedTasksPerDay: number; pendingByDate: Record<string, number> }>('/api/life/energy-budget'),
    ]);
    setChapters(ch);
    setEvents(ev);
    setCapsules(cap);
    setEnergy(en);
  };

  useEffect(() => {
    void loadAll().catch(() => {});
  }, [profileId]);

  const compareMetrics = useMemo(() => {
    const summarize = (from: string, to: string) => {
      const chSlice = checkins.filter((c) => c.date >= from && c.date <= to);
      const evSlice = events.filter((e) => e.date >= from && e.date <= to);
      const avgMood = chSlice.length ? (chSlice.reduce((s, c) => s + c.moodLevel, 0) / chSlice.length).toFixed(1) : '—';
      const avgSleep = chSlice.length ? (chSlice.reduce((s, c) => s + c.sleepQuality, 0) / chSlice.length).toFixed(1) : '—';
      return { checkinsCount: chSlice.length, eventsCount: evSlice.length, avgMood, avgSleep };
    };
    return { A: summarize(fromDateA, toDateA), B: summarize(fromDateB, toDateB) };
  }, [checkins, events, fromDateA, toDateA, fromDateB, toDateB]);

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">DEEP LIFE · История жизни и распределение нагрузки</span>
          <h1 className="page-title">Хронология жизни и главы</h1>
          <p className="page-subtitle">
            Сохраняйте значимые события, делите путь на главы, сравнивайте периоды и бережно планируйте энергию дня.
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
          <button type="button" className={subTab === 'timeline' ? 'btn-accent' : 'btn-secondary'} onClick={() => setSubTab('timeline')}>События и главы</button>
          <button type="button" className={subTab === 'capsules' ? 'btn-accent' : 'btn-secondary'} onClick={() => setSubTab('capsules')}>Memory Capsule</button>
          <button type="button" className={subTab === 'changed' ? 'btn-accent' : 'btn-secondary'} onClick={() => setSubTab('changed')}>What Changed?</button>
          <button type="button" className={subTab === 'energy' ? 'btn-accent' : 'btn-secondary'} onClick={() => setSubTab('energy')}>Energy Planner</button>
        </div>
      </div>

      {subTab === 'timeline' && (
        <section className="grid-2">
          <article className="surface-card">
            <span className="card-kicker">Life Chapters</span>
            <h2 className="card-heading">Главы жизни ({chapters.length})</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!chTitle.trim()) return;
                const [sy, ey] = chYears.split('-').map((x) => x.trim());
                await apiRequest('/api/life/chapters', {
                  method: 'POST',
                  body: JSON.stringify({ title: chTitle, startYear: sy, endYear: ey, summary: chSummary }),
                });
                setChTitle(''); setChYears(''); setChSummary('');
                await loadAll();
              }}
              style={{ display: 'grid', gap: '0.6rem', marginTop: '0.5rem' }}
            >
              <div className="grid-2">
                <input className="field-input" value={chTitle} onChange={(e) => setChTitle(e.target.value)} placeholder="Название главы..." />
                <input className="field-input" value={chYears} onChange={(e) => setChYears(e.target.value)} placeholder="Годы (напр. 2024 - 2026)" />
              </div>
              <input className="field-input" value={chSummary} onChange={(e) => setChSummary(e.target.value)} placeholder="Главный смысл этого периода..." />
              <button type="submit" className="btn-secondary" disabled={!chTitle.trim()}><PlusIcon /><span>Добавить главу</span></button>
            </form>
            <div style={{ display: 'grid', gap: '0.55rem', marginTop: '0.75rem' }}>
              {chapters.map((ch) => (
                <div key={ch.id} className="answer-review-item">
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{ch.title} ({ch.startYear}–{ch.endYear})</strong>
                    <ConfirmDeleteButton
                      ariaLabel="Удалить главу"
                      onConfirm={async () => {
                        await apiRequest(`/api/life/chapters/${ch.id}`, { method: 'DELETE' });
                        await loadAll();
                      }}
                    />
                  </div>
                  {ch.summary && <div className="muted-text">{ch.summary}</div>}
                </div>
              ))}
            </div>
          </article>

          <article className="surface-card surface-card--elevated">
            <span className="card-kicker">Life Timeline</span>
            <h2 className="card-heading">Значимые события ({events.length})</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!evTitle.trim()) return;
                await apiRequest('/api/life/events', {
                  method: 'POST',
                  body: JSON.stringify({ title: evTitle, date: evDate, category: evCategory, chapterId: evChapterId, reflection: evReflection }),
                });
                setEvTitle(''); setEvReflection('');
                await loadAll();
              }}
              style={{ display: 'grid', gap: '0.6rem', marginTop: '0.5rem' }}
            >
              <div className="grid-2">
                <input className="field-input" value={evTitle} onChange={(e) => setEvTitle(e.target.value)} placeholder="Что произошло..." />
                <input aria-label="Дата события" type="date" className="field-input" value={evDate} onChange={(e) => setEvDate(e.target.value)} />
              </div>
              <div className="grid-2">
                <select aria-label="Категория события" className="field-select" value={evCategory} onChange={(e) => setEvCategory(e.target.value as LifeEventCategory)}>
                  <option value="milestone">Важный этап</option>
                  <option value="relationship">Отношения</option>
                  <option value="achievement">Достижение</option>
                  <option value="move">Переезд / перемена</option>
                  <option value="loss">Потеря</option>
                  <option value="study">Учёба</option>
                  <option value="work">Работа</option>
                  <option value="hardship">Трудный период</option>
                  <option value="recovery">Восстановление</option>
                </select>
                <select aria-label="Глава жизни" className="field-select" value={evChapterId} onChange={(e) => setEvChapterId(e.target.value)}>
                  <option value="">Без привязки к главе</option>
                  {chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </select>
              </div>
              <input className="field-input" value={evReflection} onChange={(e) => setEvReflection(e.target.value)} placeholder="Как это событие повлияло на вас?" />
              <button type="submit" className="btn-primary" disabled={!evTitle.trim()}><PlusIcon /><span>Добавить событие</span></button>
            </form>
            <div style={{ display: 'grid', gap: '0.55rem', marginTop: '0.75rem' }}>
              {events.map((ev) => (
                <div key={ev.id} className="answer-review-item">
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="answer-review-meta">{ev.date} · {ev.category}</span>
                    <ConfirmDeleteButton
                      ariaLabel="Удалить событие"
                      onConfirm={async () => {
                        await apiRequest(`/api/life/events/${ev.id}`, { method: 'DELETE' });
                        await loadAll();
                      }}
                    />
                  </div>
                  <div className="answer-review-q">{ev.title}</div>
                  {ev.reflection && <div className="muted-text">{ev.reflection}</div>}
                </div>
              ))}
            </div>
          </article>
        </section>
      )}

      {subTab === 'capsules' && (
        <section className="grid-2">
          <article className="surface-card">
            <span className="card-kicker">Memory Capsule</span>
            <h2 className="card-heading">Сохранить важный момент или мысль</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!capTitle.trim() || !capThought.trim()) return;
                await apiRequest('/api/life/capsules', {
                  method: 'POST',
                  body: JSON.stringify({ title: capTitle, thoughtText: capThought, lessonLearned: capLesson, momentDate: toLocalIsoDate() }),
                });
                setCapTitle(''); setCapThought(''); setCapLesson('');
                await loadAll();
              }}
              style={{ display: 'grid', gap: '0.65rem', marginTop: '0.5rem' }}
            >
              <input className="field-input" value={capTitle} onChange={(e) => setCapTitle(e.target.value)} placeholder="Заголовок момента..." />
              <textarea className="open-textarea" style={{ minBlockSize: '3lh' }} value={capThought} onChange={(e) => setCapThought(e.target.value)} placeholder="Что важно не забыть себе в будущем?" />
              <input className="field-input" value={capLesson} onChange={(e) => setCapLesson(e.target.value)} placeholder="Личное открытие или вывод..." />
              <button type="submit" className="btn-primary" disabled={!capTitle.trim() || !capThought.trim()}>Сохранить капсулу</button>
            </form>
          </article>
          <article className="surface-card">
            <h2 className="card-heading">Сохранённые капсулы ({capsules.length})</h2>
            <div style={{ display: 'grid', gap: '0.6rem', marginTop: '0.5rem' }}>
              {capsules.map((cap) => (
                <div key={cap.id} className="answer-review-item">
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="answer-review-meta">{cap.momentDate}</span>
                    <ConfirmDeleteButton
                      ariaLabel="Удалить капсулу"
                      onConfirm={async () => {
                        await apiRequest(`/api/life/capsules/${cap.id}`, { method: 'DELETE' });
                        await loadAll();
                      }}
                    />
                  </div>
                  <div className="answer-review-q">{cap.title}</div>
                  <div className="answer-review-a">{cap.thoughtText}</div>
                  {cap.lessonLearned && <div className="muted-text"><strong>Вывод:</strong> {cap.lessonLearned}</div>}
                </div>
              ))}
            </div>
          </article>
        </section>
      )}

      {subTab === 'changed' && (
        <section className="surface-card">
          <span className="card-kicker">What Changed?</span>
          <h2 className="card-heading">Сравнение двух жизненных периодов</h2>
          <div className="grid-2" style={{ marginTop: '0.75rem' }}>
            <div className="epistemic-box">
              <h4>Период А</h4>
              <div className="grid-2">
                <input type="date" className="field-input" value={fromDateA} onChange={(e) => setFromDateA(e.target.value)} />
                <input type="date" className="field-input" value={toDateA} onChange={(e) => setToDateA(e.target.value)} />
              </div>
              <div className="muted-text">Событий жизни: {compareMetrics.A.eventsCount} · Чекинов: {compareMetrics.A.checkinsCount}</div>
              <div className="muted-text">Среднее настроение: {compareMetrics.A.avgMood}/5 · Сон: {compareMetrics.A.avgSleep}/5</div>
            </div>
            <div className="epistemic-box">
              <h4>Период Б</h4>
              <div className="grid-2">
                <input type="date" className="field-input" value={fromDateB} onChange={(e) => setFromDateB(e.target.value)} />
                <input type="date" className="field-input" value={toDateB} onChange={(e) => setToDateB(e.target.value)} />
              </div>
              <div className="muted-text">Событий жизни: {compareMetrics.B.eventsCount} · Чекинов: {compareMetrics.B.checkinsCount}</div>
              <div className="muted-text">Среднее настроение: {compareMetrics.B.avgMood}/5 · Сон: {compareMetrics.B.avgSleep}/5</div>
            </div>
          </div>
          <div className="muted-text" style={{ marginTop: '0.75rem' }}>
            Активных целей сейчас: {goals.filter((g) => g.status === 'active').length} (завершённых: {goals.filter((g) => g.status === 'completed').length}).
          </div>
        </section>
      )}

      {subTab === 'energy' && (
        <section className="surface-card">
          <span className="card-kicker">Energy Planner</span>
          <h2 className="card-heading">Бережное распределение нагрузки и отдыха</h2>
          <p className="muted-text">
            Ваш ориентир доступного времени на работу над собой: <strong>{energy?.budgetMin || 30} мин/день</strong> (рекомендуемый предел — не более {energy?.maxSuggestedTasksPerDay || 2} целевых шагов в день без перегруза).
          </p>
          <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.75rem' }}>
            {energy && Object.entries(energy.pendingByDate).length === 0 ? (
              <p className="muted-text">Открытых календарных задач сейчас нет.</p>
            ) : (
              energy &&
              Object.entries(energy.pendingByDate).map(([dt, count]) => (
                <div key={dt} className="answer-review-item" style={count > energy.maxSuggestedTasksPerDay ? { borderColor: 'var(--warning)' } : undefined}>
                  <strong>{dt}:</strong> {count} открытых задач{' '}
                  {count > energy.maxSuggestedTasksPerDay && '— высокая плотность, рассмотрите перенос части дел для отдыха.'}
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </main>
  );
};
