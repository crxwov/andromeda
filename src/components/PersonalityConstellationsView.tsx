import React, { useEffect, useState } from 'react';
import type { PersonalityLayerId, UniverseNode } from '../../shared/types';
import { apiRequest } from '../utils/api';

interface LayerRecord {
  id: PersonalityLayerId;
  order: number;
  label: string;
  ruLabel: string;
  description: string;
  color: string;
  constellationNodeId: string | null;
  itemCount: number;
  confirmedCount: number;
  items: UniverseNode[];
}

interface PersonalityConstellationsViewProps {
  onFocusNodeInUniverse: (nodeId: string) => void;
  onAddStarToLayer: (layerId: PersonalityLayerId, title: string, description: string) => Promise<void>;
}

const TEST_STORAGE_KEY = 'dp:constellation-tests:v1';

const LAYER_QUESTIONS: Record<PersonalityLayerId, string[]> = {
  core_identity: [
    'Что в тебе почти не меняется последние годы?',
    'За какие 1–2 принципа ты держишься, даже когда тяжело?',
    'Когда ты чувствуешь «да, это настоящий я»?',
  ],
  contextual_self: [
    'Каким ты становишься рядом с близкими?',
    'Как ты меняешься на учёбе или работе?',
    'Что проявляется только когда ты один?',
  ],
  emotional_states: [
    'Какое чувство сейчас приходит чаще всего?',
    'Что быстрее всего выбивает из колеи?',
    'Что реально помогает немного выдохнуть?',
  ],
  hidden_public_self: [
    'Что ты чаще всего скрываешь от окружающих?',
    'Каким тебя обычно видят со стороны?',
    'Чего бы тебе хотелось не прятать?',
  ],
  inner_conflicts: [
    'Между какими двумя желаниями тебя чаще всего тянет в разные стороны?',
    'Что хочется сделать, но ты сам себя тормозишь?',
    'В каком выборе сейчас больше всего напряжения?',
  ],
  compensation_patterns: [
    'Что ты обычно делаешь автоматически, когда тревожно или устал?',
    'Это реально помогает или просто ненадолго отвлекает?',
    'Какой более бережный вариант мог бы сработать?',
  ],
  growth_potential: [
    'Что у тебя уже хорошо получается, даже если ты это обесцениваешь?',
    'Что сейчас даёт интерес и силы?',
    'Чему хочется научиться в ближайшее время?',
  ],
  stuckness_repetition: [
    'Какая ситуация повторяется снова и снова?',
    'В какой момент ты обычно замечаешь, что опять попал в этот круг?',
    'Какой самый маленький шаг мог бы чуть сдвинуть это?',
  ],
  personal_trajectory: [
    'Что изменилось в тебе за последний год?',
    'К какому ощущению жизни ты хочешь прийти?',
    'Что важно оставить в прошлом, а что забрать дальше?',
  ],
};

function loadCompletedTests(): Record<string, string> {
  try {
    const raw = localStorage.getItem(TEST_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, string>;
  } catch {
    return {};
  }
}

export const PersonalityConstellationsView: React.FC<PersonalityConstellationsViewProps> = ({
  onFocusNodeInUniverse,
  onAddStarToLayer,
}) => {
  const [layers, setLayers] = useState<LayerRecord[]>([]);
  const [activeLayer, setActiveLayer] = useState<PersonalityLayerId | null>(null);
  const [quizLayer, setQuizLayer] = useState<PersonalityLayerId | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<string[]>(['', '', '']);
  const [completedMap, setCompletedMap] = useState<Record<string, string>>(() => loadCompletedTests());
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [busy, setBusy] = useState(false);

  const loadData = async () => {
    const res = await apiRequest<{ layers: LayerRecord[] }>('/api/universe/personality');
    setLayers(res.layers || []);
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLayer || !newTitle.trim()) return;
    setBusy(true);
    try {
      await onAddStarToLayer(activeLayer, newTitle.trim(), newDesc.trim());
      setNewTitle('');
      setNewDesc('');
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleOpenQuiz = (layerId: PersonalityLayerId) => {
    if (quizLayer === layerId) {
      setQuizLayer(null);
      return;
    }
    setActiveLayer(null);
    setQuizLayer(layerId);
    setQuizAnswers(['', '', '']);
  };

  const handleSaveQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quizLayer) return;
    const layerMeta = layers.find((l) => l.id === quizLayer);
    const questions = LAYER_QUESTIONS[quizLayer] || [];
    const filled = questions
      .map((q, i) => ({ q, a: (quizAnswers[i] || '').trim() }))
      .filter((x) => x.a.length > 0);
    if (filled.length === 0) return;

    setBusy(true);
    try {
      const summary = filled.map((x) => `${x.q}\n— ${x.a}`).join('\n\n');
      const shortTitle = `${layerMeta?.ruLabel || 'Наблюдение'}: ${filled[0].a.slice(0, 42)}${filled[0].a.length > 42 ? '…' : ''}`;
      await onAddStarToLayer(quizLayer, shortTitle, summary);
      const nextMap = { ...completedMap, [quizLayer]: new Date().toLocaleDateString('ru-RU') };
      setCompletedMap(nextMap);
      try {
        localStorage.setItem(TEST_STORAGE_KEY, JSON.stringify(nextMap));
      } catch {}
      setQuizLayer(null);
      setQuizAnswers(['', '', '']);
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const activeQuizLayerMeta = quizLayer ? layers.find((l) => l.id === quizLayer) : null;
  const activeQuizQuestions = quizLayer ? LAYER_QUESTIONS[quizLayer] || [] : [];

  return (
    <div className="universe-panel-pad universe-enter">
      <div className="surface-card surface-card--elevated">
        <span className="card-kicker">Созвездия · 9 слоёв о тебе</span>
        <h2 className="card-heading">Отвечай на короткие вопросы — ИИ будет лучше тебя понимать</h2>
        <p className="muted-text" style={{ marginTop: '0.35rem', marginBottom: 0 }}>
          В каждом блоке можно пройти мини-тест из 3 вопросов или добавить своё наблюдение вручную. Всё сразу сохраняется в твою Вселенную и учитывается в диалоге.
        </p>
      </div>

      {quizLayer && activeQuizLayerMeta && (
        <form onSubmit={handleSaveQuiz} className="surface-card surface-card--elevated" style={{ display: 'grid', gap: '0.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
            <span className="card-kicker">
              Мини-тест · {activeQuizLayerMeta.ruLabel}
            </span>
            <button type="button" className="btn-secondary" style={{ padding: '0.28rem 0.6rem', fontSize: '0.74rem' }} onClick={() => setQuizLayer(null)}>
              Закрыть
            </button>
          </div>
          {activeQuizQuestions.map((question, idx) => (
            <label key={idx} style={{ display: 'grid', gap: '0.3rem', fontSize: '0.86rem' }}>
              <span style={{ color: 'rgba(255,255,255,0.88)' }}>{idx + 1}. {question}</span>
              <textarea
                className="open-textarea"
                rows={2}
                value={quizAnswers[idx] || ''}
                onChange={(e) => {
                  const next = [...quizAnswers];
                  next[idx] = e.target.value;
                  setQuizAnswers(next);
                }}
                placeholder="Напиши пару слов или как чувствуешь..."
              />
            </label>
          ))}
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="submit"
              className="btn-accent"
              disabled={busy || quizAnswers.every((a) => !a.trim())}
            >
              {busy ? 'Сохраняем...' : 'Сохранить ответы'}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setQuizLayer(null)}>
              Отмена
            </button>
          </div>
        </form>
      )}

      <div className="constellation-grid">
        {layers.map((layer) => {
          const doneDate = completedMap[layer.id];
          return (
            <article key={layer.id} className="constellation-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.72rem', letterSpacing: '0.06em', opacity: 0.8 }}>
                  <span style={{ inlineSize: 9, blockSize: 9, borderRadius: '50%', background: layer.color, boxShadow: `0 0 8px ${layer.color}` }} />
                  0{layer.order} · {layer.ruLabel}
                </span>
                <span className="question-hint">{doneDate ? `пройден ${doneDate}` : `${layer.itemCount} об.`}</span>
              </div>

              <h3 style={{ fontSize: '1.02rem', fontWeight: 600 }}>{layer.ruLabel}</h3>
              <p className="muted-text" style={{ fontSize: '0.84rem', margin: 0 }}>{layer.description}</p>

              {layer.items.length > 0 && (
                <ul style={{ margin: '0.2rem 0 0', paddingInlineStart: '1.1rem', fontSize: '0.82rem', display: 'grid', gap: '0.2rem' }}>
                  {layer.items.slice(0, 3).map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="universe-crumb-btn"
                        style={{ textAlign: 'left', padding: 0, textDecoration: 'underline', textUnderlineOffset: 3 }}
                        onClick={() => onFocusNodeInUniverse(item.id)}
                      >
                        {item.title}
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginTop: 'auto', paddingTop: '0.45rem' }}>
                <button
                  type="button"
                  className="btn-accent"
                  style={{ padding: '0.35rem 0.72rem', fontSize: '0.78rem' }}
                  onClick={() => handleOpenQuiz(layer.id)}
                >
                  Пройти тест
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem' }}
                  onClick={() => {
                    setQuizLayer(null);
                    setActiveLayer(activeLayer === layer.id ? null : layer.id);
                  }}
                >
                  + Запись
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {activeLayer && (
        <form onSubmit={handleQuickAdd} className="surface-card surface-card--elevated" style={{ display: 'grid', gap: '0.65rem' }}>
          <span className="card-kicker">
            Новое наблюдение: {layers.find((l) => l.id === activeLayer)?.ruLabel}
          </span>
          <input
            className="field-input"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Коротко: что заметил про себя..."
          />
          <textarea
            className="open-textarea"
            rows={2}
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Контекст, когда это проявляется..."
          />
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="submit" className="btn-accent" disabled={busy || !newTitle.trim()}>
              {busy ? 'Сохраняем...' : 'Сохранить'}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setActiveLayer(null)}>
              Отмена
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
