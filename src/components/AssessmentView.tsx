import React, { useEffect, useMemo, useState } from 'react';
import type {
  AdaptiveProbe,
  AnswerEntry,
  AssessmentQuestion,
  ChoiceOption,
  DomainId,
  FearEntry,
  UserProfile,
} from '../../shared/types';
import { DOMAINS, FEAR_CATALOG, getAllAssessmentQuestions } from '../data/assessmentBank';
import { apiRequest } from '../utils/api';
import { loadProfileDraft, saveProfileDraft } from '../utils/draftStore';
import { ArrowLeftIcon, ArrowRightIcon, ListIcon, PlusIcon, TrashIcon } from './Icons';
import { QuestionHelpDrawer } from './guide/QuestionHelpDrawer';

interface AssessmentViewProps {
  profile: UserProfile;
  answers: AnswerEntry[];
  fears: FearEntry[];
  aiConfigured: boolean;
  consentGranted: boolean;
  onAnswerSaved: (entry: AnswerEntry) => void;
  onFearsSaved: (fears: FearEntry[]) => void;
  onRequestConsent: () => void;
  onCrisisDetected: (sourceLabel: string) => void;
  onStartReportAnalysis: () => void;
  onOpenAllAnswers: () => void;
  onPauseToDashboard: () => void;
}

const FEAR_FREQ_OPTS = ['Редко (раз в месяц)', 'Периодически (несколько раз в неделю)', 'Почти ежедневно', 'Постоянно фоном'];
const FEAR_INTENSITY_OPTS = ['Лёгкий дискомфорт', 'Умеренное беспокойство', 'Сильная тревога', 'Острый парализующий страх'];

export const AssessmentView: React.FC<AssessmentViewProps> = ({
  profile,
  answers,
  fears,
  aiConfigured,
  consentGranted,
  onAnswerSaved,
  onFearsSaved,
  onRequestConsent,
  onCrisisDetected,
  onStartReportAnalysis,
  onOpenAllAnswers,
  onPauseToDashboard,
}) => {
  const allQuestions = useMemo(() => getAllAssessmentQuestions(profile.ageGroup), [profile.ageGroup]);
  const answerMap = useMemo(() => new Map(answers.map((a) => [a.questionId, a])), [answers]);

  const [activeDomainId, setActiveDomainId] = useState<DomainId>(() => {
    const saved = loadProfileDraft(profile.id, 'assessment_domain') as DomainId;
    return DOMAINS.some((d) => d.id === saved) ? saved : 'A_depression';
  });
  const [questionIndex, setQuestionIndex] = useState<number>(() => {
    const raw = Number(loadProfileDraft(profile.id, 'assessment_qidx'));
    return Number.isInteger(raw) && raw >= 0 ? raw : 0;
  });
  const [showDomainIntro, setShowDomainIntro] = useState<boolean>(true);
  const [showFearExplorer, setShowFearExplorer] = useState<boolean>(false);

  const [adaptiveEnabled, setAdaptiveEnabled] = useState<boolean>(true);
  const [probingBusy, setProbingBusy] = useState<boolean>(false);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [activeProbe, setActiveProbe] = useState<AdaptiveProbe | null>(null);
  const [probeText, setProbeText] = useState<string>('');
  const [askedProbePrompts, setAskedProbePrompts] = useState<string[]>([]);

  const [customFearInput, setCustomFearInput] = useState('');
  const [draftText, setDraftText] = useState('');
  const [savingChoice, setSavingChoice] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const activeDomain = DOMAINS.find((d) => d.id === activeDomainId) ?? DOMAINS[0];
  const domainQuestions = useMemo(
    () => allQuestions.filter((q) => q.domainId === activeDomainId),
    [allQuestions, activeDomainId]
  );
  const currentQuestion: AssessmentQuestion | undefined = domainQuestions[Math.min(questionIndex, Math.max(0, domainQuestions.length - 1))];

  // Persist position & open-text draft strictly scoped to this profile (wiped on logout/401)
  useEffect(() => {
    saveProfileDraft(profile.id, 'assessment_domain', activeDomainId);
    saveProfileDraft(profile.id, 'assessment_qidx', String(questionIndex));
  }, [profile.id, activeDomainId, questionIndex]);

  useEffect(() => {
    if (!currentQuestion || currentQuestion.kind === 'choice') return;
    saveProfileDraft(profile.id, `assessment_q:${currentQuestion.id}`, draftText);
  }, [profile.id, currentQuestion, draftText]);

  const coreAnsweredCount = useMemo(
    () => allQuestions.filter((q) => answerMap.has(q.id)).length,
    [allQuestions, answerMap]
  );

  const syncDraftForQuestion = (q: AssessmentQuestion | undefined) => {
    if (!q) return;
    const existing = answerMap.get(q.id);
    const localDraft = loadProfileDraft(profile.id, `assessment_q:${q.id}`);
    setDraftText(localDraft || existing?.textValue || '');
  };

  const selectDomain = (domainId: DomainId) => {
    setActiveDomainId(domainId);
    setQuestionIndex(0);
    setShowDomainIntro(true);
    setShowFearExplorer(false);
    setActiveProbe(null);
    setProbeError(null);
    const firstQ = allQuestions.find((q) => q.domainId === domainId);
    syncDraftForQuestion(firstQ);
  };

  const saveAnswerToServer = async (payload: Partial<AnswerEntry>): Promise<AnswerEntry | null> => {
    setSavingChoice(true);
    try {
      const res = await apiRequest<{ answer: AnswerEntry; crisisTriggered: boolean }>('/api/answers', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onAnswerSaved(res.answer);
      if (res.crisisTriggered) {
        onCrisisDetected(activeDomain.title);
        return null;
      }
      return res.answer;
    } catch (err) {
      setProbeError(err instanceof Error ? err.message : 'Не удалось сохранить ответ.');
      return null;
    } finally {
      setSavingChoice(false);
    }
  };

  const advancePointer = () => {
    setActiveProbe(null);
    setProbeText('');
    setProbeError(null);

    if (questionIndex + 1 < domainQuestions.length) {
      const nextIdx = questionIndex + 1;
      setQuestionIndex(nextIdx);
      syncDraftForQuestion(domainQuestions[nextIdx]);
      return;
    }

    const currDomainIdx = DOMAINS.findIndex((d) => d.id === activeDomainId);
    if (currDomainIdx + 1 < DOMAINS.length) {
      const nextDomain = DOMAINS[currDomainIdx + 1];
      setActiveDomainId(nextDomain.id);
      setQuestionIndex(0);
      setShowDomainIntro(true);
      setShowFearExplorer(false);
      const firstNextQ = allQuestions.find((q) => q.domainId === nextDomain.id);
      syncDraftForQuestion(firstNextQ);
      return;
    }

    onStartReportAnalysis();
  };

  const maybeProbeAndAdvance = async (saved: AnswerEntry) => {
    const shouldCheckProbe =
      adaptiveEnabled &&
      aiConfigured &&
      consentGranted &&
      (saved.kind === 'open' || (typeof saved.weight === 'number' && saved.weight >= 3));

    if (!shouldCheckProbe) {
      advancePointer();
      return;
    }

    setProbingBusy(true);
    setProbeError(null);
    try {
      const probeRes = await apiRequest<{
        needsClarification: boolean;
        probe?: AdaptiveProbe;
        crisisTriggered?: boolean;
      }>('/api/interview/probe', {
        method: 'POST',
        body: JSON.stringify({
          latestAnswer: saved,
          alreadyAskedPrompts: askedProbePrompts,
        }),
      });

      if (probeRes.crisisTriggered) {
        onCrisisDetected(activeDomain.title);
        return;
      }

      if (probeRes.needsClarification && probeRes.probe) {
        setActiveProbe(probeRes.probe);
        setProbeText('');
        setAskedProbePrompts((prev) => [...prev, probeRes.probe!.prompt]);
        return;
      }
      advancePointer();
    } catch (err) {
      setProbeError(
        err instanceof Error
          ? `${err.message} Вы можете продолжить исследование без ИИ-уточнения.`
          : 'ИИ-уточнение временно недоступно.'
      );
    } finally {
      setProbingBusy(false);
    }
  };

  const resolvePrompt = (q: AssessmentQuestion) =>
    profile.ageGroup === 'child' && q.childPrompt ? q.childPrompt : q.prompt;

  const handleSelectChoice = async (opt: ChoiceOption) => {
    if (!currentQuestion) return;
    setProbeError(null);
    const saved = await saveAnswerToServer({
      questionId: currentQuestion.id,
      domainId: currentQuestion.domainId,
      topicTag: currentQuestion.topicTag,
      questionPrompt: resolvePrompt(currentQuestion),
      temporalContext: currentQuestion.temporalContext,
      kind: 'choice',
      choiceId: opt.id,
      choiceLabel: opt.label,
      weight: opt.weight,
    });
    if (saved) {
      // Explicit "Далее" button confirms step progression
    }
  };

  const handleNextCurrent = async () => {
    if (!currentQuestion) return;
    if (currentQuestion.kind === 'choice') {
      const existing = answerMap.get(currentQuestion.id);
      if (!existing) return;
      await maybeProbeAndAdvance(existing);
      return;
    }

    const trimmed = draftText.trim();
    if (!trimmed && !currentQuestion.allowSkip) return;
    if (!trimmed && currentQuestion.allowSkip) {
      advancePointer();
      return;
    }

    const saved = await saveAnswerToServer({
      questionId: currentQuestion.id,
      domainId: currentQuestion.domainId,
      topicTag: currentQuestion.topicTag,
      questionPrompt: resolvePrompt(currentQuestion),
      temporalContext: currentQuestion.temporalContext,
      kind: 'open',
      textValue: trimmed,
    });
    if (saved) {
      await maybeProbeAndAdvance(saved);
    }
  };

  const handleSubmitProbe = async () => {
    if (!activeProbe || !probeText.trim()) return;
    const saved = await saveAnswerToServer({
      questionId: activeProbe.id,
      domainId: activeProbe.domainId,
      topicTag: 'Адаптивное уточнение ИИ',
      questionPrompt: activeProbe.prompt,
      temporalContext: 'Уточняющий вопрос ИИ-интервьюера',
      kind: 'adaptive_probe',
      textValue: probeText.trim(),
      rationale: activeProbe.rationale,
      parentQuestionId: activeProbe.parentQuestionId,
    });
    if (saved) {
      await maybeProbeAndAdvance(saved);
    }
  };

  const handleBack = () => {
    if (activeProbe) {
      setActiveProbe(null);
      return;
    }
    if (showFearExplorer) {
      setShowFearExplorer(false);
      setShowDomainIntro(true);
      return;
    }
    if (!showDomainIntro && questionIndex > 0) {
      const prevIdx = questionIndex - 1;
      setQuestionIndex(prevIdx);
      syncDraftForQuestion(domainQuestions[prevIdx]);
      return;
    }
    if (!showDomainIntro && questionIndex === 0) {
      if (activeDomainId === 'C_fears') {
        setShowFearExplorer(true);
      } else {
        setShowDomainIntro(true);
      }
      return;
    }
    const currDomainIdx = DOMAINS.findIndex((d) => d.id === activeDomainId);
    if (currDomainIdx > 0) {
      const prevDomain = DOMAINS[currDomainIdx - 1];
      const prevQs = allQuestions.filter((q) => q.domainId === prevDomain.id);
      setActiveDomainId(prevDomain.id);
      setShowDomainIntro(false);
      setShowFearExplorer(false);
      const lastIdx = Math.max(0, prevQs.length - 1);
      setQuestionIndex(lastIdx);
      syncDraftForQuestion(prevQs[lastIdx]);
      return;
    }
    onPauseToDashboard();
  };

  // Fear Explorer helpers
  const toggleFear = async (fearName: string, isCustom = false) => {
    const exists = fears.find((f) => f.name.toLowerCase() === fearName.toLowerCase());
    const next = exists
      ? fears.filter((f) => f.name.toLowerCase() !== fearName.toLowerCase())
      : [
          ...fears,
          {
            id: `fear_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: fearName,
            isCustom,
            origin: '',
            frequency: FEAR_FREQ_OPTS[1],
            intensity: FEAR_INTENSITY_OPTS[1],
            actionsTaken: '',
          },
        ];
    const prev = fears;
    onFearsSaved(next);
    setSaveError(null);
    try {
      await apiRequest('/api/fears', { method: 'PUT', body: JSON.stringify({ fears: next }) });
    } catch (err) {
      onFearsSaved(prev);
      setSaveError(err instanceof Error ? err.message : 'Не удалось сохранить изменения списка страхов.');
    }
  };

  const updateFearField = async (id: string, patch: Partial<FearEntry>) => {
    const prev = fears;
    const next = fears.map((f) => (f.id === id ? { ...f, ...patch } : f));
    onFearsSaved(next);
    setSaveError(null);
    try {
      await apiRequest('/api/fears', { method: 'PUT', body: JSON.stringify({ fears: next }) });
    } catch (err) {
      onFearsSaved(prev);
      setSaveError(err instanceof Error ? err.message : 'Не удалось сохранить описание страха.');
    }
  };

  const existingAnswer = currentQuestion ? answerMap.get(currentQuestion.id) : undefined;
  const canProceed = currentQuestion
    ? currentQuestion.kind === 'choice'
      ? Boolean(existingAnswer?.choiceId)
      : Boolean(draftText.trim().length >= 2 || currentQuestion.allowSkip)
    : false;

  const progressRatio = Math.max(0.01, coreAnsweredCount / Math.max(allQuestions.length, 1));

  return (
    <main className="stage-enter animate-enter">
      <div className="session-chrome">
        <div className="session-topbar">
          <button type="button" className="back-btn" onClick={handleBack}>
            <ArrowLeftIcon />
            <span>Назад</span>
          </button>

          <div className="session-meta-group">
            <span className="session-section-label">
              {activeDomain.code} / {activeDomain.title}
            </span>
            <span className="session-counter">
              Отвечено {coreAnsweredCount} из {allQuestions.length}
            </span>
          </div>
        </div>

        <div className="progress-track" role="progressbar" aria-label="Прогресс исследования" aria-valuenow={Math.round(progressRatio * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="progress-fill" style={{ transform: `scaleX(${progressRatio})` }} />
        </div>
        {saveError && (
          <p role="alert" style={{ color: 'var(--danger)', fontSize: '0.84rem', marginTop: '0.5rem', marginBottom: 0 }}>
            {saveError}
          </p>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.65rem', marginTop: '0.85rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8125rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={adaptiveEnabled}
                onChange={(e) => {
                  if (e.target.checked && !consentGranted) {
                    onRequestConsent();
                  }
                  setAdaptiveEnabled(e.target.checked);
                }}
              />
              <span>Адаптивные уточнения ИИ после ответов</span>
            </label>
            {!consentGranted && (
              <button type="button" className="text-action-link" onClick={onRequestConsent}>
                Дать согласие на ИИ
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
            <button type="button" className="icon-pill-btn" onClick={onOpenAllAnswers}>
              <ListIcon />
              <span>Ответы ({answers.length})</span>
            </button>
            <button type="button" className="icon-pill-btn" onClick={onPauseToDashboard}>
              Приостановить
            </button>
            {coreAnsweredCount >= 3 && (
              <button type="button" className="btn-accent" style={{ padding: '0.45rem 1rem', fontSize: '0.8125rem' }} onClick={onStartReportAnalysis}>
                Сформировать отчёт ({coreAnsweredCount})
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="assessment-layout">
        <aside className="domain-rail" aria-label="Навигация по разделам исследования">
          {DOMAINS.map((dom) => {
            const domQs = allQuestions.filter((q) => q.domainId === dom.id);
            const domAns = domQs.filter((q) => answerMap.has(q.id)).length;
            return (
              <button
                key={dom.id}
                type="button"
                className="domain-rail-item"
                aria-current={dom.id === activeDomainId ? 'step' : undefined}
                onClick={() => selectDomain(dom.id)}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {dom.code}. {dom.shortLabel}
                </span>
                <span className="domain-count-badge">
                  {domAns}/{domQs.length}
                </span>
              </button>
            );
          })}
        </aside>

        <div>
          {showDomainIntro && (
            <section className="surface-card" style={{ padding: 'clamp(1.75rem, 4vw, 2.75rem)' }}>
              <span className="section-intro-index">
                Раздел {activeDomain.code} · {domainQuestions.length} вопросов
              </span>
              <h1 className="section-intro-title" style={{ fontSize: 'clamp(1.75rem, 3.5vw, 2.65rem)' }}>
                {activeDomain.code} / {activeDomain.title}
              </h1>
              <p className="section-intro-subtitle">{activeDomain.description}</p>
              {activeDomain.safetyNotice && (
                <div className="ai-rationale-box">{activeDomain.safetyNotice}</div>
              )}
              <div className="hero-cta-row">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => {
                    setShowDomainIntro(false);
                    if (activeDomainId === 'C_fears') {
                      setShowFearExplorer(true);
                    } else {
                      syncDraftForQuestion(domainQuestions[questionIndex]);
                    }
                  }}
                >
                  <span>
                    {activeDomainId === 'C_fears'
                      ? 'Перейти к карте страхов'
                      : 'Перейти к вопросам раздела'}
                  </span>
                  <ArrowRightIcon />
                </button>
              </div>
            </section>
          )}

          {!showDomainIntro && showFearExplorer && activeDomainId === 'C_fears' && (
            <section className="surface-card" style={{ padding: 'clamp(1.5rem, 3.5vw, 2.25rem)' }}>
              <span className="card-kicker">Раздел C · Карта конкретных страхов</span>
              <h2 className="question-title">Отметьте страхи, которые реально присутствуют в вашей жизни</h2>
              <p className="muted-text">
                Выберите пункты из списка и при необходимости добавьте собственные страхи. Для каждого выбранного страха уточните происхождение, частоту, силу переживания и то, что вы делаете из-за него.
              </p>

              <div className="fear-chip-grid" role="group" aria-label="Каталог страхов">
                {FEAR_CATALOG.map((fearName) => {
                  const selected = fears.some((f) => f.name === fearName);
                  return (
                    <button
                      key={fearName}
                      type="button"
                      className="fear-chip"
                      aria-pressed={selected}
                      onClick={() => void toggleFear(fearName, false)}
                    >
                      {fearName}
                    </button>
                  );
                })}
                {fears
                  .filter((f) => f.isCustom)
                  .map((cf) => (
                    <button
                      key={cf.id}
                      type="button"
                      className="fear-chip"
                      aria-pressed="true"
                      onClick={() => void toggleFear(cf.name, true)}
                    >
                      {cf.name} ×
                    </button>
                  ))}
              </div>

              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="field-input"
                  style={{ flex: '1 1 240px' }}
                  value={customFearInput}
                  onChange={(e) => setCustomFearInput(e.target.value)}
                  placeholder="Добавить свой страх, которого нет в списке..."
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && customFearInput.trim()) {
                      e.preventDefault();
                      void toggleFear(customFearInput.trim(), true);
                      setCustomFearInput('');
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!customFearInput.trim()}
                  onClick={() => {
                    if (!customFearInput.trim()) return;
                    void toggleFear(customFearInput.trim(), true);
                    setCustomFearInput('');
                  }}
                >
                  <PlusIcon />
                  <span>Добавить страх</span>
                </button>
              </div>

              {fears.length > 0 && (
                <div style={{ display: 'grid', gap: '1rem', marginTop: '0.5rem' }}>
                  {fears.map((f) => (
                    <article key={f.id} className="fear-detail-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                        <strong>{f.name}</strong>
                        <button
                          type="button"
                          className="icon-pill-btn"
                          onClick={() => void toggleFear(f.name, f.isCustom)}
                          aria-label={`Удалить ${f.name}`}
                        >
                          <TrashIcon />
                        </button>
                      </div>

                      <div className="grid-2">
                        <div className="field-group">
                          <label className="field-label">Частота переживания</label>
                          <select
                            className="field-select"
                            value={f.frequency}
                            onChange={(e) => void updateFearField(f.id, { frequency: e.target.value })}
                          >
                            {FEAR_FREQ_OPTS.map((o) => (
                              <option key={o} value={o}>{o}</option>
                            ))}
                          </select>
                        </div>
                        <div className="field-group">
                          <label className="field-label">Интенсивность</label>
                          <select
                            className="field-select"
                            value={f.intensity}
                            onChange={(e) => void updateFearField(f.id, { intensity: e.target.value })}
                          >
                            {FEAR_INTENSITY_OPTS.map((o) => (
                              <option key={o} value={o}>{o}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="field-group">
                        <label className="field-label">Происхождение (когда и после чего появился)</label>
                        <input
                          type="text"
                          className="field-input"
                          value={f.origin}
                          onChange={(e) => void updateFearField(f.id, { origin: e.target.value })}
                          placeholder="Например: после разрыва отношений два года назад или с детства..."
                        />
                      </div>

                      <div className="field-group">
                        <label className="field-label">Какие действия вы совершаете из-за этого страха</label>
                        <input
                          type="text"
                          className="field-input"
                          value={f.actionsTaken}
                          onChange={(e) => void updateFearField(f.id, { actionsTaken: e.target.value })}
                          placeholder="Например: избегаю конфликтов, перепроверяю сообщения, не выхожу один..."
                        />
                      </div>
                    </article>
                  ))}
                </div>
              )}

              <div className="question-footer">
                <span className="question-hint">
                  Отмечено страхов: {fears.length}. Перейдите к вопросам раздела для уточнения тревоги.
                </span>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => {
                    setShowFearExplorer(false);
                    syncDraftForQuestion(domainQuestions[0]);
                  }}
                >
                  <span>К вопросам раздела C</span>
                  <ArrowRightIcon />
                </button>
              </div>
            </section>
          )}

          {!showDomainIntro && !showFearExplorer && activeProbe && (
            <section className="surface-card" style={{ padding: 'clamp(1.5rem, 3.5vw, 2.25rem)' }}>
              <div className="question-temporal">Адаптивный уточняющий вопрос ИИ</div>
              <h2 className="question-title">{activeProbe.prompt}</h2>
              <div className="ai-rationale-box">
                <strong>Почему система уточняет:</strong> {activeProbe.rationale}
                {activeProbe.focusAspects.length > 0 && (
                  <div style={{ marginTop: '0.35rem' }}>
                    Аспекты: {activeProbe.focusAspects.join(' · ')}
                  </div>
                )}
              </div>

              <div className="open-textarea-shell" data-replicated-value={probeText}>
                <textarea
                  className="open-textarea"
                  value={probeText}
                  onChange={(e) => setProbeText(e.target.value)}
                  placeholder={activeProbe.placeholder}
                  rows={5}
                  autoFocus
                />
              </div>

              {probeError && <p className="error-message" style={{ color: 'var(--danger)' }}>{probeError}</p>}

              <div className="question-footer">
                <button type="button" className="text-action-link" onClick={advancePointer}>
                  Достаточно, перейти к следующему вопросу
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!probeText.trim() || probingBusy || savingChoice}
                  onClick={() => void handleSubmitProbe()}
                >
                  <span>{probingBusy ? 'Оценка ответа...' : 'Ответить и продолжить'}</span>
                  <ArrowRightIcon />
                </button>
              </div>
            </section>
          )}

          {!showDomainIntro && !showFearExplorer && !activeProbe && currentQuestion && (
            <section key={currentQuestion.id} className="surface-card animate-enter" style={{ padding: 'clamp(1.5rem, 3.5vw, 2.25rem)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span className="question-temporal">{currentQuestion.temporalContext}</span>
                <span className="question-hint">
                  Вопрос {questionIndex + 1} из {domainQuestions.length} · {currentQuestion.topicTag}
                </span>
              </div>

              <h2 className="question-title">{resolvePrompt(currentQuestion)}</h2>

              <QuestionHelpDrawer
                key={`qhelp-${currentQuestion.id}`}
                domainId={currentQuestion.domainId}
                question={currentQuestion}
                questionTitle={resolvePrompt(currentQuestion)}
                aiConfigured={aiConfigured}
                consentGranted={consentGranted}
                onRequestConsent={onRequestConsent}
                onInsertExample={
                  currentQuestion.kind === 'choice'
                    ? undefined
                    : (example) => setDraftText((prev) => (prev.trim() ? prev : example))
                }
              />

              {currentQuestion.guidance && (
                <p className="question-guidance">{currentQuestion.guidance}</p>
              )}

              {currentQuestion.kind === 'choice' && currentQuestion.options ? (
                <fieldset className="options-stack">
                  {currentQuestion.options.map((opt) => (
                    <label key={opt.id} className="option-card">
                      <input
                        type="radio"
                        className="option-radio"
                        name={`q-${currentQuestion.id}`}
                        value={opt.id}
                        checked={existingAnswer?.choiceId === opt.id}
                        onChange={() => void handleSelectChoice(opt)}
                      />
                      <span className="option-indicator" aria-hidden="true" />
                      <span className="option-content">
                        <span className="option-label">{opt.label}</span>
                        {opt.detail && <span className="option-detail">{opt.detail}</span>}
                      </span>
                    </label>
                  ))}
                </fieldset>
              ) : (
                <div className="open-textarea-shell" data-replicated-value={draftText}>
                  <textarea
                    className="open-textarea"
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    placeholder={currentQuestion.placeholder || 'Опишите подробнее своими словами...'}
                    rows={5}
                    autoFocus
                  />
                </div>
              )}

              {probeError && (
                <div className="ai-rationale-box" style={{ borderLeftColor: 'var(--danger)' }}>
                  {probeError}
                </div>
              )}

              <div className="question-footer">
                <span className="question-hint">
                  {probingBusy
                    ? 'ИИ проверяет, нужно ли уточнить детали...'
                    : 'Каждый ответ сохраняется автоматически на сервере'}
                </span>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!canProceed || probingBusy || savingChoice}
                  onClick={() => void handleNextCurrent()}
                >
                  <span>
                    {probingBusy
                      ? 'Проверка ответа...'
                      : questionIndex + 1 === domainQuestions.length &&
                        activeDomainId === DOMAINS[DOMAINS.length - 1].id
                      ? 'Завершить и сформировать отчёт'
                      : 'Далее'}
                  </span>
                  <ArrowRightIcon />
                </button>
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
};
