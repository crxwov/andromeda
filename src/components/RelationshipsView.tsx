import React, { useEffect, useState } from 'react';
import type {
  BridgeMode,
  BridgeShareItem,
  CoupleAssessmentEntry,
  CoupleStoryItem,
  DailyConnectionEntry,
  PerspectivesTopic,
  RelationshipCase,
  RelationshipMessage,
  RelationshipWorkspace,
  SharedCalendarGoalItem,
  TwoPerspectivesEntry,
  UserProfile,
} from '../../shared/types';
import { apiRequest } from '../utils/api';
import { toLocalIsoDate } from '../utils/date';
import { PlusIcon, ShieldAlertIcon } from './Icons';

interface RelationshipsViewProps {
  profile: UserProfile;
  consentGranted: boolean;
  onRequestConsent: () => void;
  onCrisisDetected: (source: string) => void;
}

const PERSPECTIVE_TOPICS: Array<{ id: PerspectivesTopic; label: string }> = [
  { id: 'work', label: 'Работа и нагрузка' },
  { id: 'finances', label: 'Финансы' },
  { id: 'leisure', label: 'Свободное время и отдых' },
  { id: 'family', label: 'Семья и близкие' },
  { id: 'boundaries', label: 'Личные границы' },
  { id: 'future', label: 'Планы и будущее' },
  { id: 'chores', label: 'Бытовые обязанности' },
  { id: 'emotional_support', label: 'Эмоциональная поддержка' },
];

const BRIDGE_MODES: Array<{ id: BridgeMode; label: string }> = [
  { id: 'hard_to_say', label: '«Мне сложно это сказать»' },
  { id: 'explain_self', label: '«Помоги мне объяснить себя»' },
  { id: 'understand_partner', label: '«Помоги мне понять партнёра»' },
  { id: 'emotion_translator', label: '«Переводчик эмоционального языка»' },
  { id: 'what_hard_to_explain', label: '«Что я не умею объяснить?»' },
  { id: 'hear_each_other', label: '«Услышать друг друга»' },
];

export const RelationshipsView: React.FC<RelationshipsViewProps> = ({
  profile,
  consentGranted,
  onRequestConsent,
  onCrisisDetected,
}) => {
  const [workspaces, setWorkspaces] = useState<RelationshipWorkspace[]>([]);
  const [activeRelId, setActiveRelId] = useState('');
  const [subTab, setSubTab] = useState<'bridge' | 'cases' | 'messenger' | 'perspectives' | 'shared'>('bridge');
  const [newTitle, setNewTitle] = useState('Наше пространство пары');
  const [joinCode, setJoinCode] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Bridge state
  const [bridges, setBridges] = useState<BridgeShareItem[]>([]);
  const [bridgeMode, setBridgeMode] = useState<BridgeMode>('hard_to_say');
  const [privateDraft, setPrivateDraft] = useState('');
  const [useBridgeAi, setUseBridgeAi] = useState(false);
  const [editedOutgoing, setEditedOutgoing] = useState<Record<string, string>>({});
  const [consentChecks, setConsentChecks] = useState<Record<string, boolean>>({});
  const [bridgeReplyDraft, setBridgeReplyDraft] = useState<Record<string, string>>({});

  // Cases & Repair state
  const [cases, setCases] = useState<RelationshipCase[]>([]);
  const [caseForm, setCaseForm] = useState({ title: '', whatHappened: '', whatFelt: '', whatWorries: '', whatIsMissing: '', requestedChange: '' });
  const [caseReplyDraft, setCaseReplyDraft] = useState<Record<string, string>>({});

  // Messenger
  const [messages, setMessages] = useState<RelationshipMessage[]>([]);
  const [msgText, setMsgText] = useState('');
  const [askSharedAi, setAskSharedAi] = useState(false);

  // Shared items
  const [sharedSpace, setSharedSpace] = useState<SharedCalendarGoalItem[]>([]);
  const [dailyConn, setDailyConn] = useState<DailyConnectionEntry[]>([]);
  const [perspectives, setPerspectives] = useState<TwoPerspectivesEntry[]>([]);
  const [stories, setStories] = useState<CoupleStoryItem[]>([]);
  const [coupleAssess, setCoupleAssess] = useState<CoupleAssessmentEntry[]>([]);

  const [sharedItemTitle, setSharedItemTitle] = useState('');
  const [sharedItemKind, setSharedItemKind] = useState<SharedCalendarGoalItem['kind']>('agreement');
  const [perspTopic, setPerspTopic] = useState<PerspectivesTopic>('work');
  const [perspNote, setPerspNote] = useState('');
  const [assessPrompt, setAssessPrompt] = useState('Как мы переносим усталость и чего ждём друг от друга в напряжённые недели?');
  const [assessAnswer, setAssessAnswer] = useState('');
  const [assessShareConsent, setAssessShareConsent] = useState(false);

  const loadWorkspaces = async () => {
    if (profile.mode !== 'personal') return;
    const list = await apiRequest<RelationshipWorkspace[]>('/api/relationships');
    setWorkspaces(list);
    if (!activeRelId && list[0]) setActiveRelId(list[0].id);
  };

  const loadRelDetails = async (relId: string) => {
    if (!relId || profile.mode !== 'personal') return;
    const [b, c, m, items] = await Promise.all([
      apiRequest<BridgeShareItem[]>(`/api/bridge/${relId}`),
      apiRequest<RelationshipCase[]>(`/api/relationships/${relId}/cases`),
      apiRequest<RelationshipMessage[]>(`/api/relationships/${relId}/messages`),
      apiRequest<{
        sharedSpace: SharedCalendarGoalItem[];
        dailyConnection: DailyConnectionEntry[];
        perspectives: TwoPerspectivesEntry[];
        stories: CoupleStoryItem[];
        assessments: CoupleAssessmentEntry[];
      }>(`/api/relationships/${relId}/items`),
    ]);
    setBridges(b);
    setCases(c);
    setMessages(m);
    setSharedSpace(items.sharedSpace);
    setDailyConn(items.dailyConnection);
    setPerspectives(items.perspectives);
    setStories(items.stories);
    setCoupleAssess(items.assessments);
  };

  useEffect(() => {
    void loadWorkspaces().catch(() => {});
  }, [profile.id, profile.mode]);

  useEffect(() => {
    if (activeRelId) void loadRelDetails(activeRelId).catch(() => {});
  }, [activeRelId, profile.id]);

  if (profile.mode !== 'personal') {
    return (
      <main className="page-shell stage-enter animate-enter">
        <div className="surface-card" style={{ borderColor: 'var(--accent)' }}>
          <span className="card-kicker">Строгая изоляция пространств</span>
          <h1 className="page-title">DEEP RELATIONSHIPS недоступно в CARE MODE</h1>
          <p className="muted-text">
            Взрослое парное пространство DEEP RELATIONSHIPS и DEEP BRIDGE полностью изолированы от режима сопровождения несовершеннолетних DEEP CARE.
          </p>
        </div>
      </main>
    );
  }

  const activeWs = workspaces.find((w) => w.id === activeRelId);

  return (
    <main className="page-shell stage-enter animate-enter">
      <div className="page-header-row">
        <div>
          <span className="cosmos-eyebrow-mono">duo · личное ≠ совместное</span>
          <h1 className="page-title" style={{ textTransform: 'lowercase' }}>отношения</h1>
          <p className="page-subtitle">
            личный дневник и переписка с ии всегда закрыты. партнёр видит только то, что ты проверил и отправил сам.
          </p>
        </div>

        {workspaces.length > 0 && (
          <select className="field-select" style={{ width: 'auto' }} value={activeRelId} onChange={(e) => setActiveRelId(e.target.value)} aria-label="Активное пространство пары">
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.title}{w.inviteCode ? ` (${w.inviteCode})` : ''}
              </option>
            ))}
          </select>
        )}
      </div>

      {errMsg && <div className="ai-rationale-box" style={{ borderLeftColor: 'var(--danger)' }}>{errMsg}</div>}

      {activeWs?.repairPausedForSafety && (
        <section className="surface-card" style={{ borderColor: 'var(--danger)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--danger)' }}>
            <ShieldAlertIcon />
            <strong>Совместная медиация приостановлена протоколом безопасности</strong>
          </div>
          <p className="muted-text" style={{ marginTop: '0.4rem' }}>
            При признаках угрозы, насилия или принуждения система не принуждает к примирению. Пожалуйста, используйте личную поддержку и контакты экстренной помощи.
          </p>
        </section>
      )}

      <section className="grid-2 duo-setup-grid">
        <article className="surface-card duo-setup-card">
          <span className="cosmos-eyebrow-mono">01 · новое пространство</span>
          <h2 className="duo-card-title">создать пару</h2>
          <p className="muted-text duo-card-copy">появится одноразовый код приглашения на 48 часов. до взаимного подтверждения никто ничего не видит.</p>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: 'auto' }}>
            <input className="field-input" style={{ flex: '1 1 190px' }} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="название пространства..." />
            <button
              type="button"
              className="btn-orbital-primary"
              onClick={async () => {
                const ws = await apiRequest<RelationshipWorkspace>('/api/relationships', {
                  method: 'POST',
                  body: JSON.stringify({ title: newTitle }),
                });
                setWorkspaces((prev) => [ws, ...prev]);
                setActiveRelId(ws.id);
              }}
            >
              <PlusIcon /><span>создать</span>
            </button>
          </div>
        </article>

        <article className="surface-card duo-setup-card">
          <span className="cosmos-eyebrow-mono">02 · вход по приглашению</span>
          <h2 className="duo-card-title">войти по коду пары</h2>
          <p className="muted-text duo-card-copy">если партнёр уже создал пространство, введи код ниже и подтверди связь.</p>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: 'auto' }}>
            <input className="field-input" style={{ flex: '1 1 180px' }} value={joinCode} onChange={(e) => setJoinCode(e.target.value)} placeholder="PAIR-XXXXXX..." />
            <button
              type="button"
              className="btn-orbital-ghost"
              onClick={async () => {
                setErrMsg(null);
                try {
                  const ws = await apiRequest<RelationshipWorkspace>('/api/relationships/join', {
                    method: 'POST',
                    body: JSON.stringify({ inviteCode: joinCode, accepted: true }),
                  });
                  setJoinCode('');
                  await loadWorkspaces();
                  setActiveRelId(ws.id);
                } catch (err) {
                  setErrMsg(err instanceof Error ? err.message : 'Код приглашения не найден.');
                }
              }}
            >
              подключиться
            </button>
          </div>
        </article>
      </section>

      {!activeWs && (
        <section className="duo-pillars-grid" aria-label="как устроено пространство пары">
          <article className="surface-card duo-pillar-card">
            <span className="cosmos-eyebrow-mono">s08 · s11–s13</span>
            <h3 className="duo-card-title">мост и разговоры</h3>
            <p className="muted-text duo-card-copy">
              приватные черновики обращений, бережная помощь ии без оценок и закрытие спора только после подтверждения обоими.
            </p>
          </article>

          <article className="surface-card duo-pillar-card">
            <span className="cosmos-eyebrow-mono">s16–s19</span>
            <h3 className="duo-card-title">приятности: прогулки и моменты</h3>
            <p className="muted-text duo-card-copy">
              приглашения погулять с выбором удобного времени и общая лента тёплых фотографий и историй без лишнего шума.
            </p>
          </article>

          <article className="surface-card duo-pillar-card">
            <span className="cosmos-eyebrow-mono">s04 · s15</span>
            <h3 className="duo-card-title">изоляция solo ≠ duo</h3>
            <p className="muted-text duo-card-copy">
              личный дневник, черновики и заметки о настроении остаются у тебя. в duo попадает лишь явно одобренный текст.
            </p>
          </article>
        </section>
      )}

      {activeWs && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
            <div className="subtab-row" role="tablist" aria-label="Разделы отношений">
              <button type="button" role="tab" aria-selected={subTab === 'bridge'} className="subtab-pill" onClick={() => setSubTab('bridge')}>DEEP BRIDGE (Мост)</button>
              <button type="button" role="tab" aria-selected={subTab === 'cases'} className="subtab-pill" onClick={() => setSubTab('cases')}>Обращения и Repair</button>
              <button type="button" role="tab" aria-selected={subTab === 'messenger'} className="subtab-pill" onClick={() => setSubTab('messenger')}>Мессенджер и Shared AI</button>
              <button type="button" role="tab" aria-selected={subTab === 'perspectives'} className="subtab-pill" onClick={() => setSubTab('perspectives')}>Two Perspectives & Оценка</button>
              <button type="button" role="tab" aria-selected={subTab === 'shared'} className="subtab-pill" onClick={() => setSubTab('shared')}>Shared Space & Story</button>
            </div>
            <span className="question-hint">
              Участники: {Object.values(activeWs.memberNames).join(' ↔ ')}
              {activeWs.inviteCode ? (
                <> · Код приглашения: <strong>{activeWs.inviteCode}</strong></>
              ) : null}
            </span>
          </div>

          {subTab === 'bridge' && (
            <section className="grid-2">
              <article className="surface-card surface-card--elevated">
                <span className="card-kicker">PRIVATE CONTEXT · Видите только вы</span>
                <h2 className="card-heading">Подготовить бережное сообщение партнёру</h2>
                <div style={{ display: 'grid', gap: '0.75rem', marginTop: '0.5rem' }}>
                  <select className="field-select" value={bridgeMode} onChange={(e) => setBridgeMode(e.target.value as BridgeMode)}>
                    {BRIDGE_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                  <textarea
                    className="open-textarea"
                    style={{ minBlockSize: '3.6lh' }}
                    value={privateDraft}
                    onChange={(e) => setPrivateDraft(e.target.value)}
                    placeholder="Напишите своими словами, что вы боитесь неверно донести или как хотите понять фразу партнёра..."
                  />
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.9rem' }}>
                    <input type="checkbox" checked={useBridgeAi} onChange={(e) => setUseBridgeAi(e.target.checked)} />
                    <span>Помочь структурировать через личный ИИ перед предпросмотром</span>
                  </label>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={!privateDraft.trim()}
                    onClick={async () => {
                      if (useBridgeAi && !consentGranted) { onRequestConsent(); return; }
                      setErrMsg(null);
                      try {
                        const r = await apiRequest<{ safetyBlock?: boolean; message?: string }>(`/api/bridge/${activeWs.id}/draft`, {
                          method: 'POST',
                          body: JSON.stringify({ mode: bridgeMode, privateDraftContext: privateDraft, useAiHelper: useBridgeAi }),
                        });
                        if (r.safetyBlock) {
                          setErrMsg(r.message || 'Сработала проверка безопасности.');
                          onCrisisDetected('DEEP BRIDGE');
                          return;
                        }
                        setPrivateDraft('');
                        await loadRelDetails(activeWs.id);
                      } catch (err) {
                        setErrMsg(err instanceof Error ? err.message : 'Ошибка подготовки моста.');
                      }
                    }}
                  >
                    Создать черновик для проверки
                  </button>
                </div>
              </article>

              <article className="surface-card">
                <span className="card-kicker">SHARED BY CONSENT ({bridges.length})</span>
                <h2 className="card-heading">Предпросмотр, подтверждение и диалог</h2>
                {bridges.length === 0 ? (
                  <p className="muted-text">Здесь появятся ваши личные черновики перед отправкой и подтверждённые сообщения от партнёра.</p>
                ) : (
                  <div style={{ display: 'grid', gap: '0.75rem', marginTop: '0.5rem' }}>
                    {bridges.map((b) => {
                      const isMine = b.authorProfileId === profile.id;
                      const outDraft = editedOutgoing[b.id] ?? b.approvedOutgoingText;
                      const checked = consentChecks[b.id] ?? b.consentConfirmed;
                      return (
                        <div key={b.id} className="answer-review-item">
                          <div className="answer-review-meta">
                            {BRIDGE_MODES.find((m) => m.id === b.mode)?.label} · {b.status === 'draft_private' ? 'ПРИВАТНЫЙ ЧЕРНОВИК (партнёру скрыт)' : 'ПЕРЕДАНО ПО СОГЛАСИЮ'}
                          </div>
                          {b.status === 'draft_private' && isMine ? (
                            <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.45rem' }}>
                              <textarea
                                className="open-textarea"
                                style={{ minBlockSize: '2.8lh' }}
                                value={outDraft}
                                onChange={(e) => setEditedOutgoing((p) => ({ ...p, [b.id]: e.target.value }))}
                              />
                              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', fontSize: '0.85rem' }}>
                                <input type="checkbox" checked={checked} onChange={(e) => setConsentChecks((p) => ({ ...p, [b.id]: e.target.checked }))} />
                                <span>Я проверил(а) формулировку и разрешаю передать партнёру ТОЛЬКО этот текст</span>
                              </label>
                              <button
                                type="button"
                                className="btn-accent"
                                disabled={!checked}
                                onClick={async () => {
                                  await apiRequest(`/api/bridge/${activeWs.id}/${b.id}/send`, {
                                    method: 'POST',
                                    body: JSON.stringify({ approvedOutgoingText: outDraft, consentConfirmed: true }),
                                  });
                                  await loadRelDetails(activeWs.id);
                                }}
                              >
                                Отправить утверждённое сообщение
                              </button>
                            </div>
                          ) : (
                            <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.4rem' }}>
                              <div className="answer-review-q">{b.approvedOutgoingText}</div>
                              {b.partnerUnderstandingNote && <div className="muted-text"><em>Возможный смысл:</em> {b.partnerUnderstandingNote}</div>}
                              {b.partnerReply ? (
                                <div className="ai-rationale-box"><strong>Ответ:</strong> {b.partnerReply}</div>
                              ) : !isMine ? (
                                <div style={{ display: 'flex', gap: '0.45rem' }}>
                                  <input
                                    className="field-input"
                                    value={bridgeReplyDraft[b.id] || ''}
                                    onChange={(e) => setBridgeReplyDraft((p) => ({ ...p, [b.id]: e.target.value }))}
                                    placeholder="Ответить бережно..."
                                  />
                                  <button
                                    type="button"
                                    className="btn-secondary"
                                    onClick={async () => {
                                      await apiRequest(`/api/bridge/${activeWs.id}/${b.id}/reply`, {
                                        method: 'POST',
                                        body: JSON.stringify({ partnerReply: bridgeReplyDraft[b.id] }),
                                      });
                                      await loadRelDetails(activeWs.id);
                                    }}
                                  >
                                    Ответить
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>
            </section>
          )}

          {subTab === 'cases' && (
            <section className="grid-2">
              <article className="surface-card">
                <span className="card-kicker">Relationship Case & Repair Mode</span>
                <h2 className="card-heading">Создать обращение в паре</h2>
                <div style={{ display: 'grid', gap: '0.6rem', marginTop: '0.5rem' }}>
                  <input className="field-input" value={caseForm.title} onChange={(e) => setCaseForm({ ...caseForm, title: e.target.value })} placeholder="Тема (напр. Нехватка времени вдвоём)" />
                  <textarea className="open-textarea" style={{ minBlockSize: '2.5lh' }} value={caseForm.whatHappened} onChange={(e) => setCaseForm({ ...caseForm, whatHappened: e.target.value })} placeholder="Что произошло (факты без обвинений)..." />
                  <input className="field-input" value={caseForm.whatFelt} onChange={(e) => setCaseForm({ ...caseForm, whatFelt: e.target.value })} placeholder="Что я почувствовал(а)..." />
                  <input className="field-input" value={caseForm.requestedChange} onChange={(e) => setCaseForm({ ...caseForm, requestedChange: e.target.value })} placeholder="Что хотелось бы обсудить или изменить..." />
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={!caseForm.title.trim() || !caseForm.whatHappened.trim()}
                      onClick={async () => {
                        const r = await apiRequest<{ safetyBlock: boolean; message?: string }>(`/api/relationships/${activeWs.id}/cases`, {
                          method: 'POST',
                          body: JSON.stringify({ ...caseForm, status: 'sent' }),
                        });
                        if (r.safetyBlock) { setErrMsg(r.message || 'Остановка медиации'); await loadWorkspaces(); return; }
                        setCaseForm({ title: '', whatHappened: '', whatFelt: '', whatWorries: '', whatIsMissing: '', requestedChange: '' });
                        await loadRelDetails(activeWs.id);
                      }}
                    >
                      Подтвердить и отправить партнёру
                    </button>
                  </div>
                </div>
              </article>

              <article className="surface-card">
                <h2 className="card-heading">Обращения ({cases.length})</h2>
                <div style={{ display: 'grid', gap: '0.65rem', marginTop: '0.5rem' }}>
                  {cases.map((c) => (
                    <div key={c.id} className="answer-review-item">
                      <div className="answer-review-meta">Статус: {c.status} · История шагов: {c.history.length}</div>
                      <div className="answer-review-q">{c.title}</div>
                      <div className="muted-text">{c.whatHappened}</div>
                      {c.partnerResponse && (
                        <div className="ai-rationale-box">
                          <strong>Позиция партнёра:</strong> {c.partnerResponse.declined ? 'Отказался от участия' : c.partnerResponse.needsMoreTime ? 'Взял время на размышление' : c.partnerResponse.freeText}
                        </div>
                      )}
                      {!c.partnerResponse && (
                        <div style={{ display: 'grid', gap: '0.4rem', marginTop: '0.45rem' }}>
                          <input
                            className="field-input"
                            value={caseReplyDraft[c.id] || ''}
                            onChange={(e) => setCaseReplyDraft((p) => ({ ...p, [c.id]: e.target.value }))}
                            placeholder="Ответить партнёру..."
                          />
                          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="icon-pill-btn"
                              onClick={async () => {
                                await apiRequest(`/api/relationships/${activeWs.id}/cases/${c.id}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ partnerFreeText: caseReplyDraft[c.id] || '' }),
                                });
                                await loadRelDetails(activeWs.id);
                              }}
                            >
                              Отправить ответ
                            </button>
                            <button
                              type="button"
                              className="icon-pill-btn"
                              onClick={async () => {
                                await apiRequest(`/api/relationships/${activeWs.id}/cases/${c.id}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ needsMoreTime: true }),
                                });
                                await loadRelDetails(activeWs.id);
                              }}
                            >
                              Взять паузу
                            </button>
                          </div>
                        </div>
                      )}
                      {c.partnerResponse && !c.aiSynthesis && (
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ marginTop: '0.4rem' }}
                          onClick={async () => {
                            if (!consentGranted) { onRequestConsent(); return; }
                            await apiRequest(`/api/relationships/${activeWs.id}/cases/${c.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ requestSynthesis: true }),
                            });
                            await loadRelDetails(activeWs.id);
                          }}
                        >
                          Сопоставить обе позиции (без поиска виноватых)
                        </button>
                      )}
                      {c.aiSynthesis && (
                        <div className="structured-plan-card" style={{ marginTop: '0.45rem' }}>
                          <div><strong>Общие потребности:</strong> {c.aiSynthesis.sharedNeeds.join('; ')}</div>
                          <div><strong>Варианты договорённостей:</strong> {c.aiSynthesis.agreementOptions.join('; ')}</div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </article>
            </section>
          )}

          {subTab === 'messenger' && (
            <section className="surface-card">
              <span className="card-kicker">Relationship Messenger & Shared AI</span>
              <div style={{ display: 'grid', gap: '0.55rem', maxHeight: 360, overflowY: 'auto', margin: '0.75rem 0' }}>
                {messages.length === 0 ? <p className="muted-text">Начните общий диалог пары.</p> : messages.map((m) => (
                  <div key={m.id} className={`chat-bubble ${m.role === 'shared_ai' ? 'chat-bubble--assistant' : m.senderProfileId === profile.id ? 'chat-bubble--user' : 'chat-bubble--assistant'}`}>
                    <div className="answer-review-meta">{m.senderName}</div>
                    <div>{m.content}</div>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <input className="field-input" style={{ flex: '1 1 240px' }} value={msgText} onChange={(e) => setMsgText(e.target.value)} placeholder="Сообщение партнёру..." />
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem' }}>
                  <input type="checkbox" checked={askSharedAi} onChange={(e) => setAskSharedAi(e.target.checked)} />
                  <span>Пригласить Shared AI</span>
                </label>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!msgText.trim()}
                  onClick={async () => {
                    if (askSharedAi && !consentGranted) { onRequestConsent(); return; }
                    const r = await apiRequest<{ safetyBlock?: boolean; message?: string }>(`/api/relationships/${activeWs.id}/messages`, {
                      method: 'POST',
                      body: JSON.stringify({ content: msgText, askSharedAi }),
                    });
                    if (r.safetyBlock) { setErrMsg(r.message || 'Остановка чата'); await loadWorkspaces(); return; }
                    setMsgText('');
                    await loadRelDetails(activeWs.id);
                  }}
                >
                  Отправить
                </button>
              </div>
            </section>
          )}

          {subTab === 'perspectives' && (
            <section className="grid-2">
              <article className="surface-card">
                <span className="card-kicker">Two Perspectives (без оценок совместимости)</span>
                <div style={{ display: 'grid', gap: '0.65rem', marginTop: '0.5rem' }}>
                  <select className="field-select" value={perspTopic} onChange={(e) => setPerspTopic(e.target.value as PerspectivesTopic)}>
                    {PERSPECTIVE_TOPICS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </select>
                  <textarea className="open-textarea" style={{ minBlockSize: '2.8lh' }} value={perspNote} onChange={(e) => setPerspNote(e.target.value)} placeholder="Ваш взгляд по этой теме..." />
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={!perspNote.trim()}
                    onClick={async () => {
                      await apiRequest(`/api/relationships/${activeWs.id}/items`, {
                        method: 'POST',
                        body: JSON.stringify({
                          itemType: 'two_perspectives',
                          payload: { id: `persp_${perspTopic}`, topic: perspTopic, myNote: perspNote },
                        }),
                      });
                      setPerspNote('');
                      await loadRelDetails(activeWs.id);
                    }}
                  >
                    Сохранить свою позицию
                  </button>
                </div>
                <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.75rem' }}>
                  {perspectives.map((p) => (
                    <div key={p.id} className="answer-review-item">
                      <div className="answer-review-q">{PERSPECTIVE_TOPICS.find((t) => t.id === p.topic)?.label || p.topic}</div>
                      {Object.entries(p.notesByProfile).map(([pid, txt]) => (
                        <div key={pid} className="muted-text"><strong>{activeWs.memberNames[pid] || pid}:</strong> {txt}</div>
                      ))}
                    </div>
                  ))}
                </div>
              </article>

              <article className="surface-card">
                <span className="card-kicker">Couple Assessment (сравнение только по согласию)</span>
                <div style={{ display: 'grid', gap: '0.65rem', marginTop: '0.5rem' }}>
                  <input className="field-input" value={assessPrompt} onChange={(e) => setAssessPrompt(e.target.value)} />
                  <textarea className="open-textarea" style={{ minBlockSize: '2.5lh' }} value={assessAnswer} onChange={(e) => setAssessAnswer(e.target.value)} placeholder="Ваш ответ (приватный, если не поставить галочку ниже)..." />
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.85rem' }}>
                    <input type="checkbox" checked={assessShareConsent} onChange={(e) => setAssessShareConsent(e.target.checked)} />
                    <span>Готов(а) сравнить этот ответ с партнёром</span>
                  </label>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={!assessAnswer.trim()}
                    onClick={async () => {
                      await apiRequest(`/api/relationships/${activeWs.id}/items`, {
                        method: 'POST',
                        body: JSON.stringify({
                          itemType: 'couple_assessment',
                          payload: { id: 'ca_default', topic: 'Отношения', prompt: assessPrompt, myAnswer: assessAnswer, shareWithPartner: assessShareConsent },
                        }),
                      });
                      setAssessAnswer('');
                      await loadRelDetails(activeWs.id);
                    }}
                  >
                    Сохранить ответ
                  </button>
                </div>
                <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.75rem' }}>
                  {coupleAssess.map((ca) => (
                    <div key={ca.id} className="answer-review-item">
                      <div className="answer-review-q">{ca.prompt}</div>
                      {Object.entries(ca.responsesByProfile).map(([pid, r]) => (
                        <div key={pid} className="muted-text"><strong>{activeWs.memberNames[pid] || pid}:</strong> {r.answer}</div>
                      ))}
                    </div>
                  ))}
                </div>
              </article>
            </section>
          )}

          {subTab === 'shared' && (
            <section className="grid-2">
              <article className="surface-card">
                <span className="card-kicker">Shared Space (Цели, договорённости, календарь пары)</span>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                  <select className="field-select" style={{ width: 'auto' }} value={sharedItemKind} onChange={(e) => setSharedItemKind(e.target.value as SharedCalendarGoalItem['kind'])}>
                    <option value="agreement">Договорённость</option>
                    <option value="goal">Совместная цель</option>
                    <option value="event">Общее событие</option>
                    <option value="date">Важная дата</option>
                  </select>
                  <input className="field-input" style={{ flex: '1 1 180px' }} value={sharedItemTitle} onChange={(e) => setSharedItemTitle(e.target.value)} placeholder="Запись..." />
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={!sharedItemTitle.trim()}
                    onClick={async () => {
                      await apiRequest(`/api/relationships/${activeWs.id}/items`, {
                        method: 'POST',
                        body: JSON.stringify({
                          itemType: 'shared_space',
                          payload: { kind: sharedItemKind, title: sharedItemTitle, date: toLocalIsoDate(), completed: false },
                        }),
                      });
                      setSharedItemTitle('');
                      await loadRelDetails(activeWs.id);
                    }}
                  >
                    Добавить
                  </button>
                </div>
                <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.75rem' }}>
                  {sharedSpace.map((s) => (
                    <div key={s.id} className="answer-review-item">{s.date} · [{s.kind}] {s.title}</div>
                  ))}
                </div>
              </article>

              <article className="surface-card">
                <span className="card-kicker">Daily Connection & Our Story</span>
                <p className="muted-text">Ежедневные вопросы друг другу и общая история отношений ({dailyConn.length + stories.length} записей).</p>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ marginTop: '0.5rem' }}
                  onClick={async () => {
                    await apiRequest(`/api/relationships/${activeWs.id}/items`, {
                      method: 'POST',
                      body: JSON.stringify({
                        itemType: 'daily_connection',
                        payload: { id: `dc_${toLocalIsoDate()}`, date: toLocalIsoDate(), prompt: 'Чем я могу тебя поддержать сегодня?', myAnswer: 'Готов(а) спокойно поговорить вечером без телефонов.' },
                      }),
                    });
                    await loadRelDetails(activeWs.id);
                  }}
                >
                  Ответить на Daily Connection сегодня
                </button>
                <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.65rem' }}>
                  {dailyConn.map((dc) => (
                    <div key={dc.id} className="answer-review-item">
                      <div className="answer-review-q">{dc.prompt} ({dc.date})</div>
                      {Object.entries(dc.answersByProfile).map(([pid, a]) => (
                        <div key={pid} className="muted-text"><strong>{activeWs.memberNames[pid] || pid}:</strong> {a}</div>
                      ))}
                    </div>
                  ))}
                </div>
              </article>
            </section>
          )}
        </>
      )}
    </main>
  );
};
