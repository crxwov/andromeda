import React, { useEffect, useState } from 'react';
import type { AssessmentStudioMode, StudioAssessmentSession } from '../../shared/types';
import { apiRequest } from '../utils/api';
import { CalendarIcon } from './Icons';

interface AssessmentStudioViewProps {
  profileId: string;
  consentGranted: boolean;
  onRequestConsent: () => void;
  onAddStepToCalendar: (title: string, notes: string) => void;
  onCrisisDetected: (source: string) => void;
}

const STUDIO_TOPIC_SUGGESTIONS = [
  'Прокрастинация',
  'Самооценка',
  'Потеря мотивации',
  'Страх ошибок',
  'Тревога в отношениях',
  'Личные границы',
  'Эмоциональная усталость',
  'Ощущение одиночества',
  'Трудности с учёбой или работой',
];

export const AssessmentStudioView: React.FC<AssessmentStudioViewProps> = ({
  profileId,
  consentGranted,
  onRequestConsent,
  onAddStepToCalendar,
  onCrisisDetected,
}) => {
  const [sessions, setSessions] = useState<StudioAssessmentSession[]>([]);
  const [activeSession, setActiveSession] = useState<StudioAssessmentSession | null>(null);
  const [mode, setMode] = useState<AssessmentStudioMode>('ai_mini');
  const [topic, setTopic] = useState('Потеря мотивации');
  const [useAiGen, setUseAiGen] = useState(false);
  const [answersDraft, setAnswersDraft] = useState<StudioAssessmentSession['answers']>({});
  const [useAiSynth, setUseAiSynth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSessions = async () => {
    const list = await apiRequest<StudioAssessmentSession[]>('/api/assessment-studio/sessions');
    setSessions(list);
  };

  useEffect(() => {
    void loadSessions().catch(() => {});
  }, [profileId]);

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (useAiGen && !consentGranted) {
      onRequestConsent();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const created = await apiRequest<StudioAssessmentSession>('/api/assessment-studio/sessions', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          topic: topic.trim() || 'Состояние и ресурсы',
          generateQuestionsWithAi: useAiGen,
        }),
      });
      setActiveSession(created);
      setAnswersDraft(created.answers || {});
      await loadSessions();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось создать мини-исследование.');
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async () => {
    if (!activeSession) return;
    if (useAiSynth && !consentGranted) {
      onRequestConsent();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ crisisTriggered: boolean; session: StudioAssessmentSession }>(
        `/api/assessment-studio/sessions/${activeSession.id}/complete`,
        {
          method: 'POST',
          body: JSON.stringify({
            answers: answersDraft,
            synthesizeWithAi: useAiSynth,
          }),
        }
      );
      if (res.crisisTriggered) {
        onCrisisDetected('Assessment Studio');
        return;
      }
      setActiveSession(res.session);
      await loadSessions();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка завершения исследования.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">Assessment Studio · Тематические и контрольные исследования</span>
          <h1 className="page-title">Студия мини-исследований</h1>
          <p className="page-subtitle">
            Строго разделяет валидированные шкалы основного блока (PHQ-9/A, GAD-7, PCL-5, DES-II) и авторские тематические опросы для повседневного самопонимания.
          </p>
        </div>
      </div>

      <section className="grid-2">
        <article className="surface-card surface-card--elevated">
          <span className="card-kicker">Запустить новое тематическое исследование</span>
          <form onSubmit={(e) => void handleStart(e)} style={{ display: 'grid', gap: '0.8rem', marginTop: '0.5rem' }}>
            <div className="field-group">
              <label className="field-label" htmlFor="studio-mode">Формат</label>
              <select id="studio-mode" className="field-select" value={mode} onChange={(e) => setMode(e.target.value as AssessmentStudioMode)}>
                <option value="weekly_checkin">Weekly Check-in (5–10 мин)</option>
                <option value="ai_mini">Мини-исследование по теме (2–5 мин)</option>
                <option value="deep_investigation">Глубокое исследование одной темы (10–20 мин)</option>
              </select>
            </div>

            {mode !== 'weekly_checkin' && (
              <div className="field-group">
                <label className="field-label" htmlFor="studio-topic">Тема исследования</label>
                <input
                  id="studio-topic"
                  className="field-input"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Опишите тему своими словами..."
                />
                <div className="fear-chip-grid" style={{ marginTop: '0.45rem' }}>
                  {STUDIO_TOPIC_SUGGESTIONS.map((s) => (
                    <button key={s} type="button" className="fear-chip" aria-pressed={topic === s} onClick={() => setTopic(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.9rem' }}>
              <input type="checkbox" checked={useAiGen} onChange={(e) => setUseAiGen(e.target.checked)} />
              <span>Сгенерировать вопросы индивидуально через ИИ (иначе — кураторский набор без ИИ)</span>
            </label>

            {errorMsg && <p className="error-message" style={{ color: 'var(--danger)' }}>{errorMsg}</p>}
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? 'Подготовка вопросов...' : 'Начать исследование'}
            </button>
          </form>
        </article>

        <article className="surface-card">
          <span className="card-kicker">История мини-исследований ({sessions.length})</span>
          {sessions.length === 0 ? (
            <p className="muted-text">Сессий в Студии пока нет.</p>
          ) : (
            <div style={{ display: 'grid', gap: '0.55rem' }}>
              {sessions.slice(0, 6).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="answer-review-item"
                  style={{ textAlign: 'left', cursor: 'pointer' }}
                  onClick={() => {
                    setActiveSession(s);
                    setAnswersDraft(s.answers || {});
                  }}
                >
                  <div className="answer-review-meta">
                    {s.mode} · {s.status === 'completed' ? 'Завершено' : 'В процессе'}
                  </div>
                  <div className="answer-review-q">{s.topic}</div>
                </button>
              ))}
            </div>
          )}
        </article>
      </section>

      {activeSession && (
        <section className="surface-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <span className="card-kicker">{activeSession.methodologyLabel}</span>
              <h2 className="card-heading">{activeSession.topic}</h2>
            </div>
            <span className="domain-count-badge">{activeSession.questions.length} вопросов</span>
          </div>

          {activeSession.status === 'in_progress' ? (
            <div style={{ display: 'grid', gap: '1rem', marginTop: '0.85rem' }}>
              {activeSession.questions.map((q, idx) => {
                const cur = answersDraft[q.id] || {};
                return (
                  <div key={q.id} className="answer-review-item">
                    <div className="answer-review-q">
                      {idx + 1}. {q.prompt}
                    </div>
                    {q.kind === 'choice' && q.options ? (
                      <div style={{ display: 'grid', gap: '0.4rem', marginTop: '0.45rem' }}>
                        {q.options.map((opt) => (
                          <label key={opt.id} className="option-card">
                            <input
                              type="radio"
                              className="option-radio"
                              name={`st-${q.id}`}
                              checked={cur.choiceId === opt.id}
                              onChange={() =>
                                setAnswersDraft((prev) => ({
                                  ...prev,
                                  [q.id]: { choiceId: opt.id, choiceLabel: opt.label },
                                }))
                              }
                            />
                            <span className="option-indicator" aria-hidden="true" />
                            <span className="option-label">{opt.label}</span>
                          </label>
                        ))}
                      </div>
                    ) : (
                      <textarea
                        className="open-textarea"
                        style={{ minBlockSize: '2.8lh', marginTop: '0.45rem' }}
                        value={cur.textValue || ''}
                        onChange={(e) =>
                          setAnswersDraft((prev) => ({
                            ...prev,
                            [q.id]: { textValue: e.target.value },
                          }))
                        }
                        placeholder="Можно пропустить любой вопрос или ответить кратко..."
                      />
                    )}
                  </div>
                );
              })}

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.9rem' }}>
                <input type="checkbox" checked={useAiSynth} onChange={(e) => setUseAiSynth(e.target.checked)} />
                <span>Подготовить развёрнутый итоговый разбор через ИИ</span>
              </label>

              <button type="button" className="btn-primary" disabled={busy} onClick={() => void handleComplete()}>
                {busy ? 'Подготовка отчёта...' : 'Завершить и получить отчёт'}
              </button>
            </div>
          ) : (
            activeSession.report && (
              <div style={{ display: 'grid', gap: '0.85rem', marginTop: '0.85rem' }}>
                <div className="ai-rationale-box">
                  <strong>Цель:</strong> {activeSession.report.purpose}
                </div>
                <div className="epistemic-grid">
                  <div className="epistemic-box">
                    <h4>Выявленные темы и наблюдения</h4>
                    <ul>
                      {activeSession.report.identifiedThemes.map((t, i) => <li key={i}>{t}</li>)}
                      {activeSession.report.possiblePatterns.map((p, i) => <li key={`p-${i}`}>{p}</li>)}
                    </ul>
                  </div>
                  <div className="epistemic-box">
                    <h4>Сильные стороны и рекомендации</h4>
                    <ul>
                      {activeSession.report.strengths.map((s, i) => <li key={i}>{s}</li>)}
                      {activeSession.report.practicalRecommendations.map((r, i) => <li key={`r-${i}`}>{r}</li>)}
                    </ul>
                  </div>
                </div>
                <p className="question-hint"><strong>Ограничения:</strong> {activeSession.report.limitations}</p>
                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span><strong>Следующий шаг:</strong> {activeSession.report.nextStep}</span>
                  <button
                    type="button"
                    className="icon-pill-btn"
                    onClick={() => onAddStepToCalendar(activeSession.report!.nextStep, `Из Assessment Studio: ${activeSession.topic}`)}
                  >
                    <CalendarIcon />
                    <span>В календарь</span>
                  </button>
                </div>
              </div>
            )
          )}
        </section>
      )}
    </main>
  );
};
