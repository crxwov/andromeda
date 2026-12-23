import React, { useMemo, useState } from 'react';
import type {
  AnswerEntry,
  HabitActionPlan,
  HabitAnswer,
  HabitCategory,
  HabitCravingLog,
} from '../../shared/types';
import { HABIT_CATEGORIES, HABIT_QUESTIONS } from '../data/habitsBank';
import { apiRequest } from '../utils/api';
import { toLocalIsoDate } from '../utils/date';
import { CalendarIcon, PlusIcon, ShieldAlertIcon, TrashIcon } from './Icons';

interface HabitsViewProps {
  habitAnswers: HabitAnswer[];
  cravings: HabitCravingLog[];
  plans: HabitActionPlan[];
  psychAnswers: AnswerEntry[];
  consentGranted: boolean;
  onHabitsChanged: () => void;
  onAddStepToCalendar: (title: string, notes: string) => void;
  onRequestConsent: () => void;
}

export const HabitsView: React.FC<HabitsViewProps> = ({
  habitAnswers,
  cravings,
  plans,
  psychAnswers,
  consentGranted,
  onHabitsChanged,
  onAddStepToCalendar,
  onRequestConsent,
}) => {
  const [subTab, setSubTab] = useState<'survey' | 'journal' | 'plans'>('survey');
  const [activeCategory, setActiveCategory] = useState<HabitCategory>('nicotine');
  const [medicalWarning, setMedicalWarning] = useState<string | null>(null);
  const [draftTexts, setDraftTexts] = useState<Record<string, string>>({});

  // Craving log form
  const [cravingCategory, setCravingCategory] = useState<Exclude<HabitCategory, 'reasons'>>('nicotine');
  const [substance, setSubstance] = useState('Никотин / сигареты');
  const [trigger, setTrigger] = useState('');
  const [intensity, setIntensity] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [outcome, setOutcome] = useState<HabitCravingLog['outcome']>('resisted');
  const [alternativeUsed, setAlternativeUsed] = useState('');
  const [reflection, setReflection] = useState('');

  const [planCategory, setPlanCategory] = useState<Exclude<HabitCategory, 'reasons'>>('nicotine');
  const [planBusy, setPlanBusy] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  const answerMap = useMemo(
    () => new Map(habitAnswers.map((a) => [a.questionId, a])),
    [habitAnswers]
  );

  const categoryQuestions = useMemo(
    () => HABIT_QUESTIONS.filter((q) => q.category === activeCategory),
    [activeCategory]
  );

  const saveHabitChoice = async (qId: string, prompt: string, opt: { id: string; label: string; weight?: number }) => {
    const res = await apiRequest<{
      answer: HabitAnswer;
      medicalWarning: 'physical_alcohol_dependence' | 'substance_emergency' | 'medication_stop_warning' | null;
    }>('/api/habits/answers', {
      method: 'POST',
      body: JSON.stringify({
        questionId: qId,
        category: activeCategory,
        prompt,
        choiceId: opt.id,
        choiceLabel: opt.label,
        weight: opt.weight,
      }),
    });

    if (res.medicalWarning === 'physical_alcohol_dependence') {
      setMedicalWarning(
        'Внимание: при признаках возможной физической зависимости от алкоголя не рекомендуется резко прекращать употребление самостоятельно — необходима очная оценка врача.'
      );
    } else if (res.medicalWarning === 'substance_emergency') {
      setMedicalWarning(
        'Важно: при симптомах выраженной отмены, интоксикации или риске передозировки немедленно обратитесь за очной медицинской помощью (112 / 103).'
      );
    } else if (res.medicalWarning === 'medication_stop_warning') {
      setMedicalWarning(
        'Важно: не изменяйте и не отменяйте назначенные врачом препараты самостоятельно — обсудите схему приёма со специалистом.'
      );
    }
    onHabitsChanged();
  };

  const saveHabitText = async (qId: string, prompt: string) => {
    const text = (draftTexts[qId] ?? answerMap.get(qId)?.textValue ?? '').trim();
    if (!text) return;
    await apiRequest('/api/habits/answers', {
      method: 'POST',
      body: JSON.stringify({
        questionId: qId,
        category: activeCategory,
        prompt,
        textValue: text,
      }),
    });
    onHabitsChanged();
  };

  const handleLogCraving = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/api/habits/cravings', {
      method: 'POST',
      body: JSON.stringify({
        category: cravingCategory,
        date: toLocalIsoDate(),
        substanceOrBehavior: substance,
        trigger,
        intensity,
        outcome,
        alternativeUsed,
        reflection,
      }),
    });
    setTrigger('');
    setAlternativeUsed('');
    setReflection('');
    onHabitsChanged();
  };

  const handleGeneratePlan = async () => {
    if (!consentGranted) {
      onRequestConsent();
      return;
    }
    setPlanBusy(true);
    setPlanError(null);
    try {
      await apiRequest('/api/habits/plans/generate', {
        method: 'POST',
        body: JSON.stringify({ category: planCategory }),
      });
      onHabitsChanged();
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Не удалось сформировать план.');
    } finally {
      setPlanBusy(false);
    }
  };

  // Non-dogmatic cross-observation between psychological answers & habit stress reasons
  const anxietyElevated = psychAnswers.some(
    (a) => a.domainId === 'B_anxiety' && typeof a.weight === 'number' && a.weight >= 4
  );
  const nicotineActive = habitAnswers.some(
    (a) => a.category === 'nicotine' && typeof a.weight === 'number' && a.weight >= 3
  );
  const alcoholActive = habitAnswers.some(
    (a) => a.category === 'alcohol' && typeof a.weight === 'number' && a.weight >= 3
  );

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">Спокойный и неосуждающий разбор (раздел 4)</span>
          <h1 className="page-title">Вредные привычки и зависимости</h1>
          <p className="page-subtitle">
            Исследование никотина, алкоголя, веществ, медикаментов и поведенческих привычек, их причин и постепенных шагов изменений.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button type="button" className={subTab === 'survey' ? 'btn-accent' : 'btn-secondary'} onClick={() => setSubTab('survey')}>
            Исследование (4.1–4.6)
          </button>
          <button type="button" className={subTab === 'journal' ? 'btn-accent' : 'btn-secondary'} onClick={() => setSubTab('journal')}>
            Журнал тяги ({cravings.length})
          </button>
          <button type="button" className={subTab === 'plans' ? 'btn-accent' : 'btn-secondary'} onClick={() => setSubTab('plans')}>
            Персональные планы ({plans.length})
          </button>
        </div>
      </div>

      {medicalWarning && (
        <div className="crisis-card" role="alert" style={{ padding: '1.15rem 1.35rem' }}>
          <div className="crisis-title" style={{ fontSize: '1.1rem' }}>
            <ShieldAlertIcon />
            <span>Медицинская осторожность</span>
          </div>
          <p className="error-message">{medicalWarning}</p>
        </div>
      )}

      {subTab === 'survey' && (
        <div className="assessment-layout" style={{ padding: 0 }}>
          <aside className="domain-rail" aria-label="Подразделы привычек">
            {HABIT_CATEGORIES.map((cat) => {
              const qs = HABIT_QUESTIONS.filter((q) => q.category === cat.id);
              const done = qs.filter((q) => answerMap.has(q.id)).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  className="domain-rail-item"
                  aria-current={activeCategory === cat.id ? 'step' : undefined}
                  onClick={() => setActiveCategory(cat.id)}
                >
                  <span>{cat.code}. {cat.title}</span>
                  <span className="domain-count-badge">{done}/{qs.length}</span>
                </button>
              );
            })}
          </aside>

          <div style={{ display: 'grid', gap: '1.15rem' }}>
            <div className="surface-card surface-card--elevated">
              <span className="card-kicker">
                {HABIT_CATEGORIES.find((c) => c.id === activeCategory)?.code} · {HABIT_CATEGORIES.find((c) => c.id === activeCategory)?.title}
              </span>
              <p className="muted-text">
                {HABIT_CATEGORIES.find((c) => c.id === activeCategory)?.description}
              </p>
            </div>

            {categoryQuestions.map((q) => {
              const existing = answerMap.get(q.id);
              const textVal = draftTexts[q.id] ?? existing?.textValue ?? '';
              return (
                <article key={q.id} className="surface-card">
                  <h2 className="card-heading">{q.prompt}</h2>
                  {q.guidance && <div className="ai-rationale-box">{q.guidance}</div>}

                  {q.kind === 'choice' && q.options ? (
                    <fieldset className="options-stack">
                      {q.options.map((opt) => (
                        <label key={opt.id} className="option-card">
                          <input
                            type="radio"
                            className="option-radio"
                            name={`hab-${q.id}`}
                            checked={existing?.choiceId === opt.id}
                            onChange={() => void saveHabitChoice(q.id, q.prompt, opt)}
                          />
                          <span className="option-indicator" aria-hidden="true" />
                          <span className="option-label">{opt.label}</span>
                        </label>
                      ))}
                    </fieldset>
                  ) : (
                    <div style={{ display: 'grid', gap: '0.6rem' }}>
                      <textarea
                        className="open-textarea"
                        style={{ minBlockSize: '3.2lh' }}
                        value={textVal}
                        onChange={(e) => setDraftTexts((p) => ({ ...p, [q.id]: e.target.value }))}
                        placeholder={q.placeholder}
                      />
                      <div>
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={!textVal.trim()}
                          onClick={() => void saveHabitText(q.id, q.prompt)}
                        >
                          {existing?.textValue === textVal.trim() && textVal.trim() ? 'Сохранено' : 'Сохранить ответ'}
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {subTab === 'journal' && (
        <div className="grid-2">
          <section className="surface-card">
            <h2 className="card-heading">Отслеживание тяги, попыток и срывов без обвинений</h2>
            <form onSubmit={handleLogCraving} style={{ display: 'grid', gap: '0.85rem' }}>
              <div className="grid-2">
                <div className="field-group">
                  <label className="field-label">Категория</label>
                  <select
                    className="field-select"
                    value={cravingCategory}
                    onChange={(e) => {
                      const cat = e.target.value as Exclude<HabitCategory, 'reasons'>;
                      setCravingCategory(cat);
                      const defaults: Record<Exclude<HabitCategory, 'reasons'>, string> = {
                        nicotine: 'Никотин / сигареты / вейп',
                        alcohol: 'Алкоголь',
                        substances: 'Психоактивные вещества',
                        medications: 'Препараты',
                        behavioral: 'Соцсети / игры / покупки',
                      };
                      setSubstance(defaults[cat]);
                    }}
                  >
                    <option value="nicotine">Курение и никотин</option>
                    <option value="alcohol">Алкоголь</option>
                    <option value="substances">Вещества</option>
                    <option value="medications">Препараты</option>
                    <option value="behavioral">Поведенческие привычки</option>
                  </select>
                </div>

                <div className="field-group">
                  <label className="field-label">Что именно вызвало тягу</label>
                  <input
                    type="text"
                    className="field-input"
                    value={substance}
                    onChange={(e) => setSubstance(e.target.value)}
                  />
                </div>
              </div>

              <div className="field-group">
                <label className="field-label">Триггер или ситуация</label>
                <input
                  type="text"
                  className="field-input"
                  value={trigger}
                  onChange={(e) => setTrigger(e.target.value)}
                  placeholder="Например: сильное раздражение после разговора или вечерняя скука..."
                />
              </div>

              <div className="grid-2">
                <div className="field-group">
                  <label className="field-label">Сила тяги (1–5)</label>
                  <select
                    className="field-select"
                    value={intensity}
                    onChange={(e) => setIntensity(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
                  >
                    <option value={1}>1 — Лёгкий импульс</option>
                    <option value={2}>2 — Заметное желание</option>
                    <option value={3}>3 — Умеренная тяга</option>
                    <option value={4}>4 — Сильная тяга</option>
                    <option value={5}>5 — Очень сильная тяга</option>
                  </select>
                </div>

                <div className="field-group">
                  <label className="field-label">Итог эпизода</label>
                  <select
                    className="field-select"
                    value={outcome}
                    onChange={(e) => setOutcome(e.target.value as HabitCravingLog['outcome'])}
                  >
                    <option value="resisted">Удалось удержаться / выбрать альтернативу</option>
                    <option value="reduced">Сократил(а) объём по сравнению с обычным</option>
                    <option value="used">Использовал(а) привычный способ</option>
                    <option value="relapse">Срыв после паузы (анализируем без вины)</option>
                  </select>
                </div>
              </div>

              <div className="field-group">
                <label className="field-label">Альтернативное действие (если пробовали)</label>
                <input
                  type="text"
                  className="field-input"
                  value={alternativeUsed}
                  onChange={(e) => setAlternativeUsed(e.target.value)}
                  placeholder="Например: стакан воды, прогулка 10 мин, звонок другу..."
                />
              </div>

              <div className="field-group">
                <label className="field-label">Наблюдение о причинах</label>
                <input
                  type="text"
                  className="field-input"
                  value={reflection}
                  onChange={(e) => setReflection(e.target.value)}
                  placeholder="Что помогло или что запустило импульс?"
                />
              </div>

              <div>
                <button type="submit" className="btn-primary">
                  <PlusIcon />
                  <span>Записать в журнал тяги</span>
                </button>
              </div>
            </form>
          </section>

          <section className="surface-card">
            <h2 className="card-heading">История записей ({cravings.length})</h2>
            {cravings.length === 0 ? (
              <p className="muted-text">Записей тяги и попыток пока нет.</p>
            ) : (
              <div style={{ display: 'grid', gap: '0.75rem' }}>
                {cravings.map((c) => (
                  <article key={c.id} className="answer-review-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="answer-review-meta">
                        {c.date} · {c.substanceOrBehavior} · Тяга {c.intensity}/5
                      </span>
                      <button
                        type="button"
                        className="icon-pill-btn"
                        onClick={() => void apiRequest(`/api/habits/cravings/${c.id}`, { method: 'DELETE' }).then(onHabitsChanged)}
                        aria-label="Удалить запись"
                      >
                        <TrashIcon />
                      </button>
                    </div>
                    {c.trigger && <div className="muted-text"><strong>Триггер:</strong> {c.trigger}</div>}
                    {c.alternativeUsed && <div className="muted-text"><strong>Альтернатива:</strong> {c.alternativeUsed}</div>}
                    {c.reflection && <div className="muted-text"><strong>Вывод:</strong> {c.reflection}</div>}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'plans' && (
        <div style={{ display: 'grid', gap: '1.25rem' }}>
          {(anxietyElevated && (nicotineActive || alcoholActive)) && (
            <div className="surface-card surface-card--elevated">
              <span className="card-kicker">Сопоставление с психологическим исследованием</span>
              <p className="muted-text" style={{ color: 'var(--text-primary)' }}>
                Замечено сочетание повышенной тревожности (раздел B) и регулярного употребления {nicotineActive ? 'никотина' : 'алкоголя'}. Это гипотеза для спокойного исследования возможной роли привычки в снятии тревоги — она не объявляется доказанной без дополнительных наблюдений.
              </p>
            </div>
          )}

          <section className="surface-card">
            <h2 className="card-heading">Сформировать отдельный план работы с привычкой</h2>
            <p className="muted-text">
              Для никотина, алкоголя, веществ и поведенческих привычек применяются разные подходы. Система не заставляет отказываться от всего одновременно.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
              <select
                className="field-select"
                style={{ width: 'auto', minWidth: '240px' }}
                value={planCategory}
                onChange={(e) => setPlanCategory(e.target.value as Exclude<HabitCategory, 'reasons'>)}
              >
                <option value="nicotine">Никотин (отдельный подход)</option>
                <option value="alcohol">Алкоголь (с оценкой безопасности)</option>
                <option value="substances">Психоактивные вещества (с оценкой специалиста)</option>
                <option value="medications">Препараты (только с врачом)</option>
                <option value="behavioral">Поведенческие привычки</option>
              </select>

              <button type="button" className="btn-primary" disabled={planBusy} onClick={() => void handleGeneratePlan()}>
                {planBusy ? 'Составление плана...' : 'Сформировать план с ИИ'}
              </button>
            </div>
            {planError && <p className="error-message" style={{ color: 'var(--danger)' }}>{planError}</p>}
          </section>

          <section className="grid-2">
            {plans.map((p) => (
              <article key={p.id} className="surface-card">
                <span className="card-kicker">{p.category}</span>
                <h3 className="card-heading">{p.title}</h3>

                {p.medicalEvaluationAdvice && (
                  <div className="ai-rationale-box" style={{ borderLeftColor: 'var(--danger)' }}>
                    <strong>Рекомендация безопасности:</strong> {p.medicalEvaluationAdvice}
                  </div>
                )}

                <div>
                  <strong>Выявленные триггеры:</strong>
                  <ul style={{ margin: '0.3rem 0', paddingLeft: '1.15rem' }}>
                    {p.triggersIdentified.map((t, i) => <li key={i} className="muted-text">{t}</li>)}
                  </ul>
                </div>

                <div>
                  <strong>Альтернативное поведение:</strong>
                  <ul style={{ margin: '0.3rem 0', paddingLeft: '1.15rem' }}>
                    {p.alternatives.map((a, i) => <li key={i} className="muted-text">{a}</li>)}
                  </ul>
                </div>

                <div>
                  <strong>Достижимые цели:</strong>
                  <ul style={{ margin: '0.3rem 0', paddingLeft: '1.15rem' }}>
                    {p.achievableGoals.map((g, i) => <li key={i} className="muted-text">{g}</li>)}
                  </ul>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', paddingTop: '0.45rem', borderTop: '1px solid var(--border-hairline)' }}>
                  <span className="muted-text"><strong>Ближайший шаг:</strong> {p.nextStep}</span>
                  <button
                    type="button"
                    className="icon-pill-btn"
                    onClick={() => onAddStepToCalendar(p.nextStep, `План привычки: ${p.title}`)}
                  >
                    <CalendarIcon />
                    <span>В календарь</span>
                  </button>
                </div>
              </article>
            ))}
          </section>
        </div>
      )}
    </main>
  );
};
