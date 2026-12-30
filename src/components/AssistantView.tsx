import React, { useEffect, useState } from 'react';
import type {
  AssistantActionPlan,
  AssistantConversation,
  AssistantMessage,
  AssistantTopic,
  UserProfile,
} from '../../shared/types';
import { apiRequest } from '../utils/api';
import { clearProfileDraft, loadProfileDraft, saveProfileDraft } from '../utils/draftStore';
import { CalendarIcon, PlusIcon } from './Icons';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { ContextualHint } from './guide/ContextualHint';
import { SmartEmptyState } from './guide/SmartEmptyState';
import { InlineFieldHint } from './guide/InlineFieldHint';
import type { GuideHintId } from '../utils/andromedaGuide';

interface AssistantViewProps {
  profile: UserProfile;
  conversations: AssistantConversation[];
  answersCount: number;
  habitsCount: number;
  goalsCount: number;
  checkinsCount: number;
  aiConfigured: boolean;
  consentGranted: boolean;
  onConversationsChanged: () => void;
  onAddStepToCalendar: (title: string, notes: string) => void;
  onCreateGoalFromAssistant: (title: string, category: string) => void;
  onRequestConsent: () => void;
  onOpenAiSettings: () => void;
  onCrisisDetected: (source: string) => void;
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
  guideHintDismissed?: boolean;
  onDismissGuideHint?: (id: GuideHintId) => void;
  onOpenHelpTopic?: (topicId: string) => void;
}

const TOPICS: Array<{ id: AssistantTopic; label: string }> = [
  { id: 'problem_analysis', label: 'Разбор конкретной проблемы' },
  { id: 'fears_anxiety', label: 'Страхи и тревога' },
  { id: 'apathy_motivation', label: 'Апатия и мотивация' },
  { id: 'self_esteem', label: 'Самооценка и самокритика' },
  { id: 'habits_craving', label: 'Вредные привычки и тяга' },
  { id: 'sleep_routine', label: 'Сон и режим' },
  { id: 'relationships', label: 'Отношения и границы' },
  { id: 'free_dialog', label: 'Свободный диалог' },
];

const LEGACY_TOPIC_LABELS: Record<string, string> = {
  habits: 'Привычки и тяга',
  general: 'Общий разговор',
  mood: 'Состояние',
  goals: 'Цели',
  sleep: 'Сон и режим',
  anxiety: 'Страхи и тревога',
  duo: 'Отношения',
};

export function formatConversationTopicLabel(topic: string): string {
  return TOPICS.find((t) => t.id === topic)?.label || LEGACY_TOPIC_LABELS[topic] || 'Свободный диалог';
}

const STYLE_LABELS: Record<NonNullable<UserProfile['preferredStyle']>, string> = {
  calm_concise: 'Спокойный и краткий',
  detailed_analytical: 'Подробный аналитический',
  gentle_supportive: 'Мягкий поддерживающий',
};

export const AssistantView: React.FC<AssistantViewProps> = ({
  profile,
  conversations,
  answersCount,
  habitsCount,
  goalsCount,
  checkinsCount,
  aiConfigured,
  consentGranted,
  onConversationsChanged,
  onAddStepToCalendar,
  onCreateGoalFromAssistant,
  onRequestConsent,
  onOpenAiSettings,
  onCrisisDetected,
  initialPrompt,
  onConsumeInitialPrompt,
  guideHintDismissed,
  onDismissGuideHint,
  onOpenHelpTopic,
}) => {
  const [activeConvId, setActiveConvId] = useState<string>(() => conversations[0]?.id || '');
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<AssistantTopic>('problem_analysis');
  const [inputText, setInputText] = useState(() => loadProfileDraft(profile.id, 'assistant_input'));
  useEffect(() => {
    saveProfileDraft(profile.id, 'assistant_input', inputText);
  }, [profile.id, inputText]);
  useEffect(() => {
    if (!inputText) clearProfileDraft(profile.id, 'assistant_input');
  }, [profile.id, inputText]);
  const [requestPlan, setRequestPlan] = useState(false);
  const [sending, setSending] = useState(false);
  const [creatingConv, setCreatingConv] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadMsgsError, setLoadMsgsError] = useState<string | null>(null);
  const [savingStarMsgId, setSavingStarMsgId] = useState<string | null>(null);
  const [savedStarMsgIds, setSavedStarMsgIds] = useState<Record<string, boolean>>({});
  const [reloadSeq, setReloadSeq] = useState(0);
  const skipFetchConvRef = React.useRef<string | null>(null);

  useEffect(() => {
    if (!activeConvId && conversations[0]) {
      setActiveConvId(conversations[0].id);
    }
  }, [conversations, activeConvId]);

  useEffect(() => {
    const seeded = initialPrompt?.trim();
    if (!seeded) return;
    setInputText(seeded);
    setSelectedTopic('free_dialog');
    onConsumeInitialPrompt?.();
    if (consentGranted) {
      void handleSend(seeded);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    if (skipFetchConvRef.current === activeConvId) {
      skipFetchConvRef.current = null;
      return;
    }
    setLoadMsgsError(null);
    apiRequest<AssistantMessage[]>(`/api/assistant/conversations/${activeConvId}/messages`)
      .then(setMessages)
      .catch((err) => {
        setMessages([]);
        setLoadMsgsError(err instanceof Error ? err.message : 'Не удалось загрузить сообщения.');
      });
  }, [activeConvId, reloadSeq]);

  const handleNewConversation = async (topicOverride?: AssistantTopic) => {
    if (creatingConv) return;
    setCreatingConv(true);
    setErrorMsg(null);
    try {
      const topic = topicOverride || selectedTopic;
      const topicLabel = formatConversationTopicLabel(topic);
      const created = await apiRequest<AssistantConversation>('/api/assistant/conversations', {
        method: 'POST',
        body: JSON.stringify({ topic, title: topicLabel }),
      });
      setActiveConvId(created.id);
      setMessages([]);
      setLoadMsgsError(null);
      onConversationsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось создать диалог.');
    } finally {
      setCreatingConv(false);
    }
  };

  const handleDeleteConversation = async (id: string) => {
    setErrorMsg(null);
    try {
      await apiRequest(`/api/assistant/conversations/${id}`, { method: 'DELETE' });
      if (activeConvId === id) {
        setActiveConvId('');
        setMessages([]);
      }
      onConversationsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось удалить диалог.');
    }
  };

  const handleSend = async (textOverride?: string) => {
    const text = (textOverride ?? inputText).trim();
    if (!text || sending) return;

    if (!consentGranted) {
      onRequestConsent();
      return;
    }

    setErrorMsg(null);
    setSending(true);
    try {
      let targetConvId = activeConvId;
      if (!targetConvId) {
        const topicLabel = TOPICS.find((t) => t.id === selectedTopic)?.label || 'Диалог';
        const created = await apiRequest<AssistantConversation>('/api/assistant/conversations', {
          method: 'POST',
          body: JSON.stringify({ topic: selectedTopic, title: text.slice(0, 42) || topicLabel }),
        });
        targetConvId = created.id;
        skipFetchConvRef.current = created.id;
        setActiveConvId(created.id);
        onConversationsChanged();
      }

      const res = await apiRequest<{ userMsg: AssistantMessage; assistantMsg: AssistantMessage }>(
        `/api/assistant/conversations/${targetConvId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            text,
            topic: selectedTopic,
            createActionPlan: requestPlan,
          }),
        }
      );

      setMessages((prev) => {
        const map = new Map(prev.map((m) => [m.id, m]));
        map.set(res.userMsg.id, res.userMsg);
        map.set(res.assistantMsg.id, res.assistantMsg);
        return Array.from(map.values());
      });
      if (!textOverride) setInputText('');
      setRequestPlan(false);

      if (res.assistantMsg.crisisTriggered) {
        onCrisisDetected('Мой персональный помощник');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка обращения к помощнику.');
    } finally {
      setSending(false);
    }
  };

  const renderPlan = (plan: AssistantActionPlan) => (
    <div className="structured-plan-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
        <strong>План действий: {plan.title}</strong>
        <span className="card-kicker">{plan.targetArea}</span>
      </div>

      {plan.situations.length > 0 && (
        <div>
          <strong>Ситуации и триггеры:</strong> {plan.situations.join('; ')}
        </div>
      )}
      {plan.characteristicThoughts.length > 0 && (
        <div>
          <strong>Характерные мысли:</strong> {plan.characteristicThoughts.join('; ')}
        </div>
      )}
      <div>
        <strong>Факты vs предположения:</strong> {plan.realityVsAssumptions}
      </div>

      {plan.exercises.length > 0 && (
        <div style={{ display: 'grid', gap: '0.4rem' }}>
          <strong>Безопасные практические упражнения:</strong>
          {plan.exercises.map((ex, i) => (
            <div key={i} style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', backgroundColor: 'var(--bg-elevated)' }}>
              <div><strong>{ex.title}</strong> ({ex.frequency})</div>
              <div className="muted-text">{ex.description}</div>
            </div>
          ))}
        </div>
      )}

      <div style={{ paddingTop: '0.35rem', borderTop: '1px solid var(--border-hairline)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
        <span><strong>Следующий шаг:</strong> {plan.nextSingleStep}</span>
        <button
          type="button"
          className="icon-pill-btn"
          onClick={() => onAddStepToCalendar(plan.nextSingleStep, `Из плана: ${plan.title}`)}
        >
          <CalendarIcon />
          <span>В календарь</span>
        </button>
      </div>
    </div>
  );

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="card-kicker">Разбор трудностей и доказательные техники</span>
          <h1 className="page-title">Мой персональный помощник</h1>
          <details style={{ marginTop: '0.45rem' }}>
            <summary className="muted-text" style={{ cursor: 'pointer', fontSize: '0.82rem' }}>
              О контексте диалога
            </summary>
            <p className="page-subtitle" style={{ marginTop: '0.3rem', fontSize: '0.82rem' }}>
              Учитываются только данные, на которые дано согласие: исследование ({answersCount}), привычки ({habitsCount}), цели ({goalsCount}), трекер ({checkinsCount}). Стиль: {STYLE_LABELS[profile.preferredStyle || 'calm_concise']} · шаг ~{profile.dailyAvailableMinutes || 20} мин/день.
            </p>
          </details>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
          <button type="button" className="btn-accent" disabled={creatingConv} onClick={() => void handleNewConversation('free_dialog')}>
            <PlusIcon />
            <span>{creatingConv ? 'Создание…' : 'Новый диалог'}</span>
          </button>
        </div>
      </div>

      <div className="assistant-layout">
        <aside className="threads-panel" aria-label="История диалогов">
          <span className="card-kicker">Диалоги ({conversations.length})</span>
          {conversations.length === 0 ? (
            <SmartEmptyState
              kicker="Личный AI-диалог"
              title="Пока нет диалогов"
              body="Здесь можно продолжить размышления или начать новый разговор."
              purpose="Помогает структурировать мысли, отделять факты от догадок и выбирать посильный шаг."
              example="Например: «Хочу разобраться в ситуации» или «Сформулировать небольшую цель»."
              whatNext="Сохрани удачную мысль в звезду Вселенной кнопкой «В звезду»."
              whoSees="Только ты; текст уходит выбранному AI-провайдеру только при согласии."
              primaryLabel="Начать диалог"
              onPrimaryAction={() => void handleNewConversation('free_dialog')}
              secondaryLabel="Как работает AI"
              onSecondaryAction={onOpenHelpTopic ? () => onOpenHelpTopic('ai') : undefined}
            />
          ) : (
            conversations.map((conv) => (
              <div
                key={conv.id}
                className="thread-item"
                data-active={conv.id === activeConvId}
              >
                <button
                  type="button"
                  style={{ flex: 1, background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', padding: 0 }}
                  onClick={() => setActiveConvId(conv.id)}
                >
                  <div style={{ fontWeight: 500 }}>{conv.title}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                    {formatConversationTopicLabel(conv.topic)}
                  </div>
                </button>
                <ConfirmDeleteButton
                  ariaLabel="Удалить диалог"
                  className="dialog-close-btn"
                  onConfirm={() => handleDeleteConversation(conv.id)}
                />
              </div>
            ))
          )}
        </aside>

        <section className="chat-panel" aria-label="Окно диалога с помощником">
          <div className="chat-messages">
            {onDismissGuideHint && (
              <ContextualHint
                hintId="ai_intro"
                dismissed={Boolean(guideHintDismissed)}
                onDismiss={onDismissGuideHint}
              />
            )}
            {loadMsgsError && (
              <div className="answer-review-item" role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <span style={{ color: 'var(--danger)', fontSize: '0.85rem' }}>{loadMsgsError}</span>
                <button type="button" className="icon-pill-btn" onClick={() => setReloadSeq((n) => n + 1)}>
                  Повторить
                </button>
              </div>
            )}
            {messages.length === 0 && !loadMsgsError && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: '1rem 0' }}>
                <p className="muted-text" style={{ margin: 0, lineHeight: 1.6 }}>
                  Просто напиши своими словами, что происходит прямо сейчас — без выбора тем и шаблонов. Помощник сам разберётся, поможет разложить мысли и предложит, куда это сохранить.
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                  {[
                    'Хочу разобраться в своих мыслях',
                    'Обсудить произошедшее сегодня',
                    'Сформулировать небольшую цель',
                    'Разобрать привычку или тягу',
                  ].map((starter) => (
                    <button
                      key={starter}
                      type="button"
                      className="icon-pill-btn"
                      onClick={() => setInputText(starter)}
                    >
                      <span>{starter}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`chat-bubble ${
                  msg.role === 'user'
                    ? 'chat-bubble--user'
                    : msg.role === 'system_crisis'
                    ? 'chat-bubble--crisis'
                    : 'chat-bubble--assistant'
                }`}
              >
                <div>{msg.content}</div>
                {msg.evidenceBasis && (
                  <div
                    style={{
                      marginTop: '0.5rem',
                      fontSize: '0.78rem',
                      color: 'var(--text-secondary)',
                      borderLeft: '2px solid var(--accent)',
                      paddingLeft: '0.55rem',
                    }}
                  >
                    <strong>Основание ответа:</strong> {msg.evidenceBasis}
                  </div>
                )}
                {msg.structuredPlan && renderPlan(msg.structuredPlan)}
                {msg.suggestedGoalTitle && (
                  <div style={{ marginTop: '0.7rem', display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                    <button
                      type="button"
                      className="icon-pill-btn"
                      onClick={() => onCreateGoalFromAssistant(msg.suggestedGoalTitle!, 'Рекомендация ИИ')}
                    >
                      <PlusIcon />
                      <span>Добавить цель: «{msg.suggestedGoalTitle}»</span>
                    </button>
                  </div>
                )}
                {msg.role !== 'system_crisis' && (
                  <div style={{ marginTop: '0.45rem', display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="icon-pill-btn"
                      disabled={savingStarMsgId === msg.id || Boolean(savedStarMsgIds[msg.id])}
                      onClick={() => {
                        if (savingStarMsgId === msg.id || savedStarMsgIds[msg.id]) return;
                        const rawTitle = (msg.content || '').replace(/\s+/g, ' ').trim();
                        const title = rawTitle.slice(0, 72) || 'Заметка из диалога';
                        setSavingStarMsgId(msg.id);
                        setErrorMsg(null);
                        void apiRequest('/api/universe/nodes', {
                          method: 'POST',
                          body: JSON.stringify({
                            title,
                            description: rawTitle.slice(0, 600),
                            domainId: 'deep_mind',
                            nodeKind: 'star',
                            starType: msg.role === 'user' ? 'event' : 'hypothesis',
                            sourceKind: 'dialogue',
                            sourceRefId: msg.id,
                            verificationStatus: msg.role === 'user' ? 'reported' : 'hypothesized',
                            evidenceBasis: 'Создано вручную из диалога с ИИ-помощником',
                          }),
                        })
                          .then(() => {
                            setSavedStarMsgIds((prev) => ({ ...prev, [msg.id]: true }));
                            setErrorMsg(null);
                          })
                          .catch(() => setErrorMsg('Не удалось сохранить звезду в Личную вселенную.'))
                          .finally(() => setSavingStarMsgId((curr) => (curr === msg.id ? null : curr)));
                      }}
                    >
                      <span>
                        {savedStarMsgIds[msg.id]
                          ? 'Во Вселенной'
                          : savingStarMsgId === msg.id
                          ? 'Сохранение...'
                          : 'В звезду'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="chat-composer">
            {!aiConfigured && (
              <div
                role="status"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  fontSize: '0.82rem',
                  color: 'var(--text-secondary)',
                  padding: '0.55rem 0.7rem',
                  borderRadius: '10px',
                  border: '1px solid var(--border-hairline)',
                  background: 'rgba(255,255,255,0.03)',
                }}
              >
                <span>Помощник пока не подключён. Ответы появятся после настройки доступа к ИИ на сервере.</span>
                <button type="button" className="text-action-link" onClick={onOpenAiSettings}>
                  Настроить
                </button>
              </div>
            )}
            {errorMsg && (
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', color: 'var(--danger)', fontSize: '0.875rem' }}>
                <span>{errorMsg}</span>
                {!aiConfigured && (
                  <button type="button" className="text-action-link" onClick={onOpenAiSettings}>
                    Настроить серверный ИИ
                  </button>
                )}
              </div>
            )}

            <textarea
              className="open-textarea"
              style={{ minBlockSize: '3.2lh', maxBlockSize: '10lh', padding: '0.85rem 1rem' }}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Опишите трудность, мысль или ситуацию, которую хотите разобрать..."
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleSend();
                }
              }}
            />
            <InlineFieldHint
              text="Опиши ситуацию в 2–3 предложениях и скажи, какой формат нужен (разбор, варианты или один шаг)."
              example="«Помоги отделить факты от тревожных догадок в этой ситуации.»"
              detail="Ответы AI — это гипотезы и ориентиры, а не факты или диагнозы. Отправляй только то, чем комфортно делиться."
              privacy="В DUO личный диалог не виден. При настроенном AI текст уходит выбранному провайдеру по твоему согласию."
            />

            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.84375rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={requestPlan}
                  onChange={(e) => setRequestPlan(e.target.checked)}
                />
                <span>Сформировать пошаговый план действий</span>
              </label>

              <button
                type="button"
                className="btn-primary"
                style={{ padding: '0.68rem 1.4rem' }}
                disabled={!inputText.trim() || sending}
                onClick={() => void handleSend()}
              >
                {sending ? 'Анализ...' : 'Отправить'}
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
};
