import React, { useEffect, useMemo, useState } from 'react';
import type {
  DecisionLabEntry,
  MindCategory,
  MindNodeEntry,
  PatternObservation,
  PersonalDnaProfile,
  StateCheckin,
} from '../../shared/types';
import { apiRequest } from '../utils/api';
import { PlusIcon, TrashIcon } from './Icons';

interface MindMapViewProps {
  profileId: string;
  checkins: StateCheckin[];
  consentGranted: boolean;
  onRequestConsent: () => void;
}

const MIND_CATEGORIES: Array<{ id: MindCategory; label: string }> = [
  { id: 'emotions', label: 'Эмоции' },
  { id: 'fears', label: 'Страхи' },
  { id: 'anxieties', label: 'Тревоги' },
  { id: 'values', label: 'Ценности' },
  { id: 'interests', label: 'Интересы' },
  { id: 'motivation', label: 'Мотивация' },
  { id: 'self_esteem', label: 'Самооценка' },
  { id: 'relationships', label: 'Отношения' },
  { id: 'family', label: 'Семья' },
  { id: 'work', label: 'Работа' },
  { id: 'study', label: 'Учёба' },
  { id: 'habits', label: 'Привычки' },
  { id: 'goals', label: 'Цели' },
  { id: 'stressors', label: 'Стрессоры' },
  { id: 'strengths', label: 'Сильные стороны' },
  { id: 'resources', label: 'Ресурсы' },
  { id: 'life_events', label: 'События жизни' },
  { id: 'needs', label: 'Потребности' },
  { id: 'boundaries', label: 'Границы' },
  { id: 'recovery', label: 'Восстановление' },
];

export const MindMapView: React.FC<MindMapViewProps> = ({
  profileId,
  checkins,
  consentGranted,
  onRequestConsent,
}) => {
  const [subTab, setSubTab] = useState<'map' | 'dna' | 'patterns' | 'decisions'>('map');
  const [nodes, setNodes] = useState<MindNodeEntry[]>([]);
  const [activeCat, setActiveCat] = useState<MindCategory | 'all'>('all');
  const [newCat, setNewCat] = useState<MindCategory>('values');
  const [newTitle, setNewTitle] = useState('');
  const [newDetail, setNewDetail] = useState('');
  const [sourceType, setSourceType] = useState<'user_confirmed' | 'knowledge_note'>('user_confirmed');

  const [dna, setDna] = useState<PersonalDnaProfile | null>(null);
  const [dnaInput, setDnaInput] = useState({
    values: '',
    interests: '',
    motivationDrivers: '',
    strengths: '',
    lifePriorities: '',
    decisionStyle: '',
    learningStyle: '',
    interactionStyle: '',
  });
  const [dnaSavedMsg, setDnaSavedMsg] = useState<string | null>(null);

  const [patterns, setPatterns] = useState<PatternObservation[]>([]);
  const [decisions, setDecisions] = useState<DecisionLabEntry[]>([]);
  const [decQuestion, setDecQuestion] = useState('');
  const [decOptA, setDecOptA] = useState('');
  const [decOptB, setDecOptB] = useState('');
  const [decValues, setDecValues] = useState('');
  const [useAiSim, setUseAiSim] = useState(false);
  const [decBusy, setDecBusy] = useState(false);
  const [decError, setDecError] = useState<string | null>(null);

  const loadAll = async () => {
    const [n, d, p, dec] = await Promise.all([
      apiRequest<MindNodeEntry[]>('/api/mind/nodes'),
      apiRequest<PersonalDnaProfile>('/api/mind/dna'),
      apiRequest<PatternObservation[]>('/api/mind/patterns'),
      apiRequest<DecisionLabEntry[]>('/api/mind/decisions'),
    ]);
    setNodes(n);
    setDna(d);
    setDnaInput({
      values: d.values.join(', '),
      interests: d.interests.join(', '),
      motivationDrivers: d.motivationDrivers.join(', '),
      strengths: d.strengths.join(', '),
      lifePriorities: d.lifePriorities.join(', '),
      decisionStyle: d.decisionStyle,
      learningStyle: d.learningStyle,
      interactionStyle: d.interactionStyle,
    });
    setPatterns(p);
    setDecisions(dec);
  };

  useEffect(() => {
    void loadAll().catch(() => {});
  }, [profileId]);

  const filteredNodes = useMemo(
    () => (activeCat === 'all' ? nodes : nodes.filter((n) => n.category === activeCat)),
    [nodes, activeCat]
  );

  const emotionalWeather = useMemo(() => {
    const recent = checkins.slice(0, 7);
    if (recent.length === 0) return 'Нет недавних записей трекера для оценки эмоциональной погоды.';
    const avgMood = recent.reduce((s, c) => s + c.moodLevel, 0) / recent.length;
    const avgStress = recent.reduce((s, c) => s + c.stressLevel, 0) / recent.length;
    if (avgMood >= 4 && avgStress <= 2.5) return 'Ясно и устойчиво: преобладает ресурсный фон и умеренная нагрузка.';
    if (avgStress >= 3.6 || recent.filter((c) => c.anxietyPresent).length >= 4) {
      return 'Повышенная облачность и напряжение: заметна частая тревога или стресс, важно беречь восстановление.';
    }
    return 'Переменная облачность: состояние колеблется в зависимости от сна, отдыха и событий дня.';
  }, [checkins]);

  const handleAddNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    await apiRequest('/api/mind/nodes', {
      method: 'POST',
      body: JSON.stringify({
        category: newCat,
        title: newTitle.trim(),
        detail: newDetail.trim(),
        sourceType,
      }),
    });
    setNewTitle('');
    setNewDetail('');
    await loadAll();
  };

  const handleSaveDna = async (e: React.FormEvent) => {
    e.preventDefault();
    const splitCsv = (v: string) =>
      v
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
    const saved = await apiRequest<PersonalDnaProfile>('/api/mind/dna', {
      method: 'PUT',
      body: JSON.stringify({
        values: splitCsv(dnaInput.values),
        interests: splitCsv(dnaInput.interests),
        motivationDrivers: splitCsv(dnaInput.motivationDrivers),
        strengths: splitCsv(dnaInput.strengths),
        lifePriorities: splitCsv(dnaInput.lifePriorities),
        decisionStyle: dnaInput.decisionStyle,
        learningStyle: dnaInput.learningStyle,
        interactionStyle: dnaInput.interactionStyle,
      }),
    });
    setDna(saved);
    setDnaSavedMsg('Personal DNA обновлён.');
  };

  const handleCreateDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decQuestion.trim() || !decOptA.trim() || !decOptB.trim()) return;
    if (useAiSim && !consentGranted) {
      onRequestConsent();
      return;
    }
    setDecBusy(true);
    setDecError(null);
    try {
      await apiRequest('/api/mind/decisions', {
        method: 'POST',
        body: JSON.stringify({
          question: decQuestion.trim(),
          options: [decOptA.trim(), decOptB.trim()],
          valuesAlignment: decValues.trim(),
          useAiSimulation: useAiSim,
        }),
      });
      setDecQuestion('');
      setDecOptA('');
      setDecOptB('');
      setDecValues('');
      await loadAll();
    } catch (err) {
      setDecError(err instanceof Error ? err.message : 'Ошибка разбора решения.');
    } finally {
      setDecBusy(false);
    }
  };

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">DEEP MIND · Карта внутреннего мира</span>
          <h1 className="page-title">Личная карта, Personal DNA и Decision Lab</h1>
          <p className="page-subtitle">
            Формируется исключительно из подтверждённых вами данных. Система не приписывает скрытых диагнозов и чётко отделяет совпадения от причин.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
          <button type="button" className={subTab === 'map' ? 'btn-accent' : 'btn-secondary'} onClick={() => setSubTab('map')}>
            Карта (20 сфер)
          </button>
          <button type="button" className={subTab === 'dna' ? 'btn-accent' : 'btn-secondary'} onClick={() => setSubTab('dna')}>
            Personal DNA
          </button>
          <button type="button" className={subTab === 'patterns' ? 'btn-accent' : 'btn-secondary'} onClick={() => setSubTab('patterns')}>
            Закономерности
          </button>
          <button type="button" className={subTab === 'decisions' ? 'btn-accent' : 'btn-secondary'} onClick={() => setSubTab('decisions')}>
            Decision Lab
          </button>
        </div>
      </div>

      {subTab === 'map' && (
        <>
          <section className="surface-card surface-card--elevated">
            <span className="card-kicker">Личная база знаний и подтверждённые заметки</span>
            <form onSubmit={(e) => void handleAddNode(e)} style={{ display: 'grid', gap: '0.75rem', marginTop: '0.5rem' }}>
              <div className="grid-3">
                <select aria-label="Категория узла мышления" className="field-select" value={newCat} onChange={(e) => setNewCat(e.target.value as MindCategory)}>
                  {MIND_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
                <input
                  type="text"
                  className="field-input"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Ключевой фактор, ценность или наблюдение..."
                />
                <select aria-label="Тип источника узла" className="field-select" value={sourceType} onChange={(e) => setSourceType(e.target.value as 'user_confirmed' | 'knowledge_note')}>
                  <option value="user_confirmed">Подтверждённый узел карты</option>
                  <option value="knowledge_note">Заметка базы знаний о себе</option>
                </select>
              </div>
              <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="field-input"
                  style={{ flex: '1 1 260px' }}
                  value={newDetail}
                  onChange={(e) => setNewDetail(e.target.value)}
                  placeholder="Контекст: что именно помогает или на что важно опираться..."
                />
                <button type="submit" className="btn-primary" disabled={!newTitle.trim()}>
                  <PlusIcon />
                  <span>Добавить на карту</span>
                </button>
              </div>
            </form>
          </section>

          <section className="surface-card">
            <div className="fear-chip-grid" role="group" aria-label="Фильтр категорий карты">
              <button type="button" className="fear-chip" aria-pressed={activeCat === 'all'} onClick={() => setActiveCat('all')}>
                Все ({nodes.length})
              </button>
              {MIND_CATEGORIES.map((c) => {
                const count = nodes.filter((n) => n.category === c.id).length;
                return (
                  <button
                    key={c.id}
                    type="button"
                    className="fear-chip"
                    aria-pressed={activeCat === c.id}
                    onClick={() => setActiveCat(c.id)}
                  >
                    {c.label} {count > 0 ? `(${count})` : ''}
                  </button>
                );
              })}
            </div>

            <div className="grid-2" style={{ marginTop: '1rem' }}>
              {filteredNodes.length === 0 ? (
                <p className="muted-text">В выбранной категории пока нет записей. Пройдите исследование или добавьте заметку выше.</p>
              ) : (
                filteredNodes.map((n) => (
                  <article key={n.id} className="answer-review-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <span className="answer-review-meta">
                        {MIND_CATEGORIES.find((c) => c.id === n.category)?.label || n.category} · {n.evidenceRef}
                      </span>
                      {!n.id.startsWith('derived_') && (
                        <button
                          type="button"
                          className="icon-pill-btn"
                          onClick={async () => {
                            await apiRequest(`/api/mind/nodes/${n.id}`, { method: 'DELETE' });
                            await loadAll();
                          }}
                          aria-label="Удалить узел"
                        >
                          <TrashIcon />
                        </button>
                      )}
                    </div>
                    <div className="answer-review-q">{n.title}</div>
                    {n.detail && <div className="answer-review-a">{n.detail}</div>}
                  </article>
                ))
              )}
            </div>
          </section>
        </>
      )}

      {subTab === 'dna' && (
        <section className="surface-card">
          <span className="card-kicker">Динамический профиль (не медицинский и не генетический тест)</span>
          <h2 className="card-heading">Personal DNA: ценности, сильные стороны и стиль решений</h2>
          <form onSubmit={(e) => void handleSaveDna(e)} style={{ display: 'grid', gap: '0.85rem', marginTop: '0.75rem' }}>
            <div className="grid-2">
              <div className="field-group">
                <label className="field-label" htmlFor="dna-values">Ключевые ценности (через запятую)</label>
                <input id="dna-values" className="field-input" value={dnaInput.values} onChange={(e) => setDnaInput({ ...dnaInput, values: e.target.value })} />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="dna-strengths">Сильные стороны</label>
                <input id="dna-strengths" className="field-input" value={dnaInput.strengths} onChange={(e) => setDnaInput({ ...dnaInput, strengths: e.target.value })} placeholder="Внимательность, упорство, эмпатия..." />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="dna-interests">Интересы и увлечения</label>
                <input id="dna-interests" className="field-input" value={dnaInput.interests} onChange={(e) => setDnaInput({ ...dnaInput, interests: e.target.value })} />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="dna-priorities">Жизненные приоритеты</label>
                <input id="dna-priorities" className="field-input" value={dnaInput.lifePriorities} onChange={(e) => setDnaInput({ ...dnaInput, lifePriorities: e.target.value })} />
              </div>
            </div>

            <div className="grid-3">
              <div className="field-group">
                <label className="field-label" htmlFor="dna-dec">Стиль принятия решений</label>
                <input id="dna-dec" className="field-input" value={dnaInput.decisionStyle} onChange={(e) => setDnaInput({ ...dnaInput, decisionStyle: e.target.value })} />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="dna-learn">Как лучше усваивается новое</label>
                <input id="dna-learn" className="field-input" value={dnaInput.learningStyle} onChange={(e) => setDnaInput({ ...dnaInput, learningStyle: e.target.value })} />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="dna-inter">Комфортный способ общения</label>
                <input id="dna-inter" className="field-input" value={dnaInput.interactionStyle} onChange={(e) => setDnaInput({ ...dnaInput, interactionStyle: e.target.value })} />
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button type="submit" className="btn-primary">Сохранить Personal DNA</button>
              {dnaSavedMsg && <span className="muted-text" style={{ color: 'var(--accent)' }}>{dnaSavedMsg}</span>}
              {dna?.updatedAt && <span className="question-hint">Обновлено: {new Date(dna.updatedAt).toLocaleDateString('ru-RU')}</span>}
            </div>
          </form>
        </section>
      )}

      {subTab === 'patterns' && (
        <section className="grid-2">
          <article className="surface-card surface-card--elevated">
            <span className="card-kicker">Emotional Weather</span>
            <h2 className="card-heading">Эмоциональная погода периода</h2>
            <p className="muted-text" style={{ color: 'var(--text-primary)' }}>{emotionalWeather}</p>
            <p className="question-hint">Отражает последние 7 записей трекера без медицинских прогнозов.</p>
          </article>

          <article className="surface-card">
            <span className="card-kicker">Pattern Detector</span>
            <h2 className="card-heading">Замеченные совпадения ({patterns.length})</h2>
            {patterns.length === 0 ? (
              <p className="muted-text">Накопите несколько записей трекера и дневника тяги, чтобы система показала повторяющиеся связи с указанием дат.</p>
            ) : (
              <div style={{ display: 'grid', gap: '0.6rem' }}>
                {patterns.map((p) => (
                  <div key={p.id} className="answer-review-item">
                    <div className="answer-review-q">{p.title}</div>
                    <div className="answer-review-a">{p.observation}</div>
                    <div className="answer-review-meta">{p.correlationNote} · Даты: {p.evidenceDates.join(', ')}</div>
                  </div>
                ))}
              </div>
            )}
          </article>
        </section>
      )}

      {subTab === 'decisions' && (
        <section className="grid-2">
          <article className="surface-card">
            <span className="card-kicker">Decision Lab & Future Simulator</span>
            <h2 className="card-heading">Разобрать важное решение</h2>
            <form onSubmit={(e) => void handleCreateDecision(e)} style={{ display: 'grid', gap: '0.75rem', marginTop: '0.5rem' }}>
              <input className="field-input" value={decQuestion} onChange={(e) => setDecQuestion(e.target.value)} placeholder="Какой выбор стоит перед вами сейчас?" required />
              <input className="field-input" value={decOptA} onChange={(e) => setDecOptA(e.target.value)} placeholder="Вариант А..." required />
              <input className="field-input" value={decOptB} onChange={(e) => setDecOptB(e.target.value)} placeholder="Вариант Б..." required />
              <input className="field-input" value={decValues} onChange={(e) => setDecValues(e.target.value)} placeholder="Какие ценности для вас важнее всего в этом решении?" />
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.9rem' }}>
                <input type="checkbox" checked={useAiSim} onChange={(e) => setUseAiSim(e.target.checked)} />
                <span>Смоделировать вероятные сценарии через ИИ (не прогноз судьбы)</span>
              </label>
              {decError && <p className="error-message" style={{ color: 'var(--danger)' }}>{decError}</p>}
              <button type="submit" className="btn-primary" disabled={decBusy}>
                {decBusy ? 'Моделирование...' : 'Построить сценарии решения'}
              </button>
            </form>
          </article>

          <article className="surface-card">
            <span className="card-kicker">История решений ({decisions.length})</span>
            {decisions.length === 0 ? (
              <p className="muted-text">Создайте разбор выбора слева, чтобы сравнить сценарии.</p>
            ) : (
              <div style={{ display: 'grid', gap: '0.75rem' }}>
                {decisions.map((d) => (
                  <div key={d.id} className="answer-review-item">
                    <div className="answer-review-q">{d.question}</div>
                    <div className="muted-text">Варианты: {d.options.join(' / ')}</div>
                    <div className="muted-text"><strong>Реалистично:</strong> {d.scenarioRealistic}</div>
                    <div className="muted-text"><strong>Зона осторожности:</strong> {d.scenarioCaution}</div>
                    <div className="answer-review-meta">Обратимый шаг: {d.chosenNextStep}</div>
                  </div>
                ))}
              </div>
            )}
          </article>
        </section>
      )}
    </main>
  );
};
