import React, { useEffect, useMemo, useState } from 'react';
import type { PersonalGoal } from '../../shared/types';
import { apiRequest, getApiProfileId } from '../utils/api';
import { clearProfileDraft, loadProfileDraft, saveProfileDraft } from '../utils/draftStore';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { SmartEmptyState } from './guide/SmartEmptyState';
import { InlineFieldHint } from './guide/InlineFieldHint';
import { CalendarIcon, PlusIcon } from './Icons';

interface GoalsViewProps {
  goals: PersonalGoal[];
  consentGranted: boolean;
  onGoalsChanged: () => void;
  onAddStepToCalendar: (title: string, goalId: string) => void;
  onRequestConsent: () => void;
}

const GOAL_TEMPLATES = [
  { category: 'Сон', title: 'Улучшить сон', description: 'Стабилизировать отход ко сну и вечернее расслабление.' },
  { category: 'Тревога', title: 'Снизить тревожность', description: 'Научиться замечать тревожные циклы и снижать напряжение.' },
  { category: 'Самооценка', title: 'Улучшить самооценку', description: 'Отделять факты от жёсткой самокритики.' },
  { category: 'Страхи', title: 'Научиться справляться со страхами', description: 'Постепенно уменьшать избегание в безопасных шагах.' },
  { category: 'Режим', title: 'Восстановить режим', description: 'Выстроить бережный ритм нагрузки и восстановления.' },
  { category: 'Отношения', title: 'Снизить эмоциональную зависимость', description: 'Укрепить внутреннюю опору в близких отношениях.' },
  { category: 'Активность', title: 'Стать активнее', description: 'Возвращать посильные действия при апатии и спаде.' },
  { category: 'Отношения', title: 'Улучшить отношения', description: 'Практиковать ясные границы и открытый разговор.' },
  { category: 'Стресс', title: 'Научиться контролировать стресс', description: 'Отслеживать перегрузку до стадии истощения.' },
];

export const GoalsView: React.FC<GoalsViewProps> = ({
  goals,
  consentGranted,
  onGoalsChanged,
  onAddStepToCalendar,
  onRequestConsent,
}) => {
  const draftScope = getApiProfileId();
  const [title, setTitle] = useState(() => loadProfileDraft(draftScope, 'goal_title'));
  const [category, setCategory] = useState('Личная цель');
  const [description, setDescription] = useState(() => loadProfileDraft(draftScope, 'goal_desc'));
  useEffect(() => {
    saveProfileDraft(draftScope, 'goal_title', title);
  }, [draftScope, title]);
  useEffect(() => {
    saveProfileDraft(draftScope, 'goal_desc', description);
  }, [draftScope, description]);
  const [busyGoalId, setBusyGoalId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const visibleGoals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return goals.filter((g) => {
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q) ||
        (g.description || '').toLowerCase().includes(q)
      );
    });
  }, [goals, statusFilter, searchQuery]);

  const createGoal = async (t: string, cat: string, desc: string) => {
    if (!t.trim()) return;
    setErrorMsg(null);
    try {
      await apiRequest('/api/goals', {
        method: 'POST',
        body: JSON.stringify({ title: t.trim(), category: cat, description: desc.trim() }),
      });
      onGoalsChanged();
      clearProfileDraft(draftScope, 'goal_title');
      clearProfileDraft(draftScope, 'goal_desc');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось сохранить цель.');
    }
  };

  const handleDecompose = async (goalId: string) => {
    if (!consentGranted) {
      onRequestConsent();
      return;
    }
    setBusyGoalId(goalId);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/goals/${goalId}/decompose`, { method: 'POST' });
      onGoalsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка разбиения цели.');
    } finally {
      setBusyGoalId(null);
    }
  };

  const toggleSubtask = async (goal: PersonalGoal, subId: string) => {
    setErrorMsg(null);
    try {
      const updatedSubtasks = goal.subtasks.map((s) => (s.id === subId ? { ...s, done: !s.done } : s));
      await apiRequest('/api/goals', {
        method: 'POST',
        body: JSON.stringify({ ...goal, subtasks: updatedSubtasks }),
      });
      onGoalsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось обновить шаг цели.');
    }
  };

  const toggleGoalStatus = async (goal: PersonalGoal) => {
    setErrorMsg(null);
    try {
      const next = goal.status === 'active' ? 'completed' : 'active';
      await apiRequest('/api/goals', {
        method: 'POST',
        body: JSON.stringify({ ...goal, status: next }),
      });
      onGoalsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось изменить статус цели.');
    }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/goals/${id}`, { method: 'DELETE' });
      onGoalsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось удалить цель.');
    }
  };

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">Постепенная работа над собой</span>
          <h1 className="page-title">Персональные цели</h1>
          <p className="page-subtitle">
            Создавайте цели из шаблонов или формулируйте свои. ИИ помогает разбить большую цель на маленькие реалистичные шаги и перенести их в календарь.
          </p>
        </div>
      </div>

      <section className="surface-card surface-card--elevated">
        <span className="card-kicker">Быстрый выбор направления</span>
        <div className="fear-chip-grid">
          {GOAL_TEMPLATES.map((tpl) => (
            <button
              key={tpl.title}
              type="button"
              className="fear-chip"
              onClick={() => void createGoal(tpl.title, tpl.category, tpl.description)}
            >
              + {tpl.title}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void createGoal(title, category, description).then(() => {
              setTitle('');
              setDescription('');
            });
          }}
          style={{ display: 'grid', gap: '0.75rem', marginTop: '0.5rem' }}
        >
          <div className="grid-2">
            <input
              type="text"
              className="field-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Своя цель (например: спать не менее 7 часов)"
            />
            <input
              type="text"
              className="field-input"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Сфера (Сон, Границы, Стресс...)"
            />
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="field-input"
              style={{ flex: '1 1 260px' }}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Кратко: почему это важно сейчас?"
            />
            <button type="submit" className="btn-primary" disabled={!title.trim()}>
              <PlusIcon />
              <span>Создать цель</span>
            </button>
          </div>
          <InlineFieldHint
            text="Формулируй цель как один посильный шаг — например, конкретное действие на ближайшую неделю."
            example="«Гулять 20 минут без телефона три раза в неделю»"
            detail="После создания цель можно отметить завершённой, возобновить или связать с задачами календаря."
            consequence="При удалении цели события календаря сохраняются (ссылка на цель просто снимается)."
            privacy="Цели видны только в твоём личном профиле."
          />
        </form>
      </section>

      {errorMsg && <div className="error-panel">{errorMsg}</div>}

      {goals.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', marginBottom: '0.85rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }} role="group" aria-label="Фильтр целей">
            {([
              ['all', 'Все'],
              ['active', 'Активные'],
              ['completed', 'Завершённые'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={statusFilter === id ? 'btn-accent' : 'btn-secondary'}
                style={{ flex: '0 0 auto', inlineSize: 'auto', padding: '0.4rem 0.85rem', fontSize: '0.82rem', minBlockSize: '40px' }}
                onClick={() => setStatusFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            type="search"
            className="field-input"
            aria-label="Поиск по целям"
            placeholder="Поиск по названию или сфере..."
            style={{ flex: '1 1 220px', minInlineSize: 0 }}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      )}

      {goals.length === 0 ? (
        <SmartEmptyState
          kicker="Личные цели"
          title="Пока нет личных целей"
          body="Выбери одно из направлений выше или сформулируй свою цель — её можно разбить на маленькие шаги."
          purpose="Помогает удерживать 1–3 посильных ориентира без перегрузки."
          example="Например: «Ложиться до 23:30 три дня подряд»."
          whatNext="Цель появится в списке ниже — сможешь фильтровать по статусу и связывать с календарём."
          whoSees="Только ты (не видно в DUO)."
        />
      ) : visibleGoals.length === 0 ? (
        <SmartEmptyState
          title="Ничего не нашлось"
          body="По текущему фильтру целей нет."
          primaryLabel="Сбросить фильтры"
          onPrimaryAction={() => {
            setStatusFilter('all');
            setSearchQuery('');
          }}
        />
      ) : (
      <section className="grid-2" aria-label="Список личных целей">
        {visibleGoals.map((g) => (
          <article key={g.id} className="surface-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
              <span className="card-kicker">{g.category}</span>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <button type="button" className="icon-pill-btn" onClick={() => void toggleGoalStatus(g)}>
                  {g.status === 'completed' ? 'Возобновить' : 'Завершить'}
                </button>
                <ConfirmDeleteButton
                  ariaLabel="Удалить цель"
                  onConfirm={() => handleDelete(g.id)}
                />
              </div>
            </div>

            <h2 className="card-heading" style={{ textDecoration: g.status === 'completed' ? 'line-through' : 'none' }}>
              {g.title}
            </h2>
            {g.description && <p className="muted-text">{g.description}</p>}

            {g.subtasks.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {g.subtasks.map((st) => (
                  <div key={st.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', padding: '0.4rem 0', borderBottom: '1px solid var(--border-hairline)' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', cursor: 'pointer', fontSize: '0.90625rem', textDecoration: st.done ? 'line-through' : 'none', opacity: st.done ? 0.65 : 1 }}>
                      <input type="checkbox" checked={st.done} onChange={() => void toggleSubtask(g, st.id)} />
                      <span>{st.title}</span>
                    </label>
                    <button
                      type="button"
                      className="icon-pill-btn"
                      onClick={() => onAddStepToCalendar(st.title, g.id)}
                      title="Запланировать шаг в календарь"
                    >
                      <CalendarIcon />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ marginTop: 'auto', paddingTop: '0.4rem' }}>
              <button
                type="button"
                className="btn-secondary"
                disabled={busyGoalId === g.id}
                onClick={() => void handleDecompose(g.id)}
              >
                {busyGoalId === g.id ? 'Подбор шагов...' : 'Разбить на маленькие шаги с ИИ'}
              </button>
            </div>
          </article>
        ))}
      </section>
      )}
    </main>
  );
};
