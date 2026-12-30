import React, { useCallback, useEffect, useState } from 'react';
import {
  makeIdempotencyKey,
  v1FetchAuthBlobUrl,
  v1Request,
  type V1AiAssistResponse,
  type V1Meetup,
  type V1Moment,
  type V1Pair,
  type V1Thread,
  type V1ThreadMessage,
} from '../utils/v1Api';
import { DuoV2InitiativesPanel } from './ecosystem/BridgeCareDuoV2Panels';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { InlineFieldHint } from './guide/InlineFieldHint';
import { SmartEmptyState } from './guide/SmartEmptyState';

interface DuoV1WorkspacePanelProps {
  profileId: string;
  aiConfigured: boolean;
  onCrisisOrSafety?: () => void;
  onPairChange?: (pair: V1Pair | null) => void;
}

const MomentImage: React.FC<{ momentId: string }> = ({ momentId }) => {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    let url: string | null = null;
    void v1FetchAuthBlobUrl(`/v1/moments/${momentId}/media`).then((u) => {
      if (!active) {
        if (u) URL.revokeObjectURL(u);
        return;
      }
      url = u;
      setSrc(u);
    });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [momentId]);
  if (!src) return <span className="muted-text">Изображение недоступно или отозвано.</span>;
  return <img src={src} alt="Общий момент" style={{ maxWidth: '100%', maxHeight: 240, borderRadius: 10, objectFit: 'cover' }} />;
};

export const DuoV1WorkspacePanel: React.FC<DuoV1WorkspacePanelProps> = ({
  profileId,
  aiConfigured,
  onCrisisOrSafety,
  onPairChange,
}) => {
  const [pair, setPair] = useState<V1Pair | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // 2-step Invites
  const [relType, setRelType] = useState<'romance' | 'friendship'>('romance');
  const [linkCopied, setLinkCopied] = useState(false);

  // Auto-pick ?invite=TOKEN from shareable URL
  useEffect(() => {
    try {
      const token = new URLSearchParams(window.location.search).get('invite');
      if (token) {
        setAcceptToken(token);
      }
    } catch {}
  }, []);

  useEffect(() => {
    onPairChange?.(pair);
  }, [pair, onPairChange]);

  const extractToken = (raw: string): string => {
    const trimmed = raw.trim();
    try {
      if (trimmed.includes('invite=')) {
        const u = new URL(trimmed, window.location.origin);
        return u.searchParams.get('invite') || trimmed;
      }
    } catch {}
    return trimmed;
  };
  const [createdInvite, setCreatedInvite] = useState<{ id: string; token: string; expires_at: string } | null>(null);
  const [acceptToken, setAcceptToken] = useState('');
  const [, setPendingConfirmId] = useState('');

  // Threads
  const [threads, setThreads] = useState<Array<{ id: string; status: string; version: number; updated_at: string }>>([]);
  const [activeThread, setActiveThread] = useState<V1Thread | null>(null);
  const [messages, setMessages] = useState<V1ThreadMessage[]>([]);
  const [threadTitle, setThreadTitle] = useState('');
  const [threadText, setThreadText] = useState('');
  const [threadQuestion, setThreadQuestion] = useState('');
  const [replyText, setReplyText] = useState('');
  const [aiConsentChecked, setAiConsentChecked] = useState(false);
  const [aiDraftResult, setAiDraftResult] = useState<V1AiAssistResponse | null>(null);

  // Meetups
  const [meetups, setMeetups] = useState<V1Meetup[]>([]);
  const [meetupTime, setMeetupTime] = useState('');
  const [meetupLocation, setMeetupLocation] = useState('');
  const [altTimes, setAltTimes] = useState<Record<string, string>>({});

  // Moments (EXIF-stripped JPEG/PNG/WebP <= 10MB)
  const [moments, setMoments] = useState<V1Moment[]>([]);
  const [momentText, setMomentText] = useState('');
  const [momentFile, setMomentFile] = useState<{ base64: string; mime: string; name: string } | null>(null);

  const loadState = useCallback(async () => {
    try {
      const pRes = await v1Request<{ pair: V1Pair | null }>('/pairs/current');
      setPair(pRes.pair);
      if (pRes.pair) {
        const ch = await v1Request<{ items: Array<{ kind: string; id: string; status: string; version: number; updated_at: string }> }>(
          `/pairs/${pRes.pair.id}/changes?limit=30`
        );
        setThreads(ch.items.filter((i) => i.kind === 'thread'));
      } else {
        setThreads([]);
        setActiveThread(null);
        setMessages([]);
      }
    } catch {
      // Ignore transient initial load errors
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [profileId, loadState]);

  const openThread = async (threadId: string) => {
    try {
      const [t, m] = await Promise.all([
        v1Request<V1Thread>(`/threads/${threadId}`),
        v1Request<{ items: V1ThreadMessage[] }>(`/threads/${threadId}/messages?limit=30`),
      ]);
      setActiveThread(t);
      setMessages(m.items);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Тема недоступна.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setMomentFile(null);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrMsg('Размер изображения превышает лимит 10 МБ.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setMomentFile({ base64: String(reader.result || ''), mime: file.type || 'image/jpeg', name: file.name });
      setErrMsg(null);
    };
    reader.readAsDataURL(file);
  };

  const runAiSoftenDraft = async () => {
    if (!threadText.trim()) return;
    if (!aiConsentChecked) {
      setErrMsg('Подтвердите одноразовое согласие на отправку выбранного фрагмента ИИ.');
      return;
    }
    setErrMsg(null);
    const reqId = makeIdempotencyKey('ai');
    try {
      const out = await v1Request<V1AiAssistResponse>('/ai/assist', {
        method: 'POST',
        body: JSON.stringify({
          request_id: reqId,
          mode: 'duo_private',
          task: 'soften',
          locale: 'ru',
          user_goal: 'Бережно сформулировать черновик сообщения без обвинений',
          selected_content: [{ id: 'draft_1', owner: 'self', kind: 'note', text: threadText.trim() }],
          consent: {
            remote: true,
            purpose: 'soften',
            content_ids: ['draft_1'],
            consent_version: 1,
            timestamp: new Date().toISOString(),
            expiry: new Date(Date.now() + 10 * 60_000).toISOString(),
            request_id: reqId,
          },
          schema_version: '1.0',
        }),
      });
      setAiDraftResult(out);
      if (out.safety_flags?.length) onCrisisOrSafety?.();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Серверный ИИ не настроен. Черновик сохранён локально.');
    }
  };

  return (
    <section style={{ display: 'grid', gap: '1rem' }}>
      <article className="surface-card surface-card--elevated">
        <span className="card-kicker">ДЛЯ ДВОИХ · ПАРА ИЛИ ДРУЖБА</span>
        <h2 className="card-heading">{pair ? 'Вы связаны' : 'Пригласить близкого по ссылке'}</h2>
        {statusMsg && <p style={{ color: 'var(--accent)', fontSize: '0.88rem' }}>{statusMsg}</p>}
        {errMsg && <p style={{ color: 'var(--danger)', fontSize: '0.88rem' }}>{errMsg}</p>}

        {!pair ? (
          <div style={{ display: 'grid', gap: '1rem', marginTop: '0.5rem' }}>
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }} role="group" aria-label="Тип пространства DUO">
              <button
                type="button"
                className={relType === 'romance' ? 'btn-accent' : 'btn-secondary'}
                aria-pressed={relType === 'romance'}
                onClick={() => setRelType('romance')}
              >
                Романтическая пара
              </button>
              <button
                type="button"
                className={relType === 'friendship' ? 'btn-accent' : 'btn-secondary'}
                aria-pressed={relType === 'friendship'}
                onClick={() => setRelType('friendship')}
              >
                Дружба
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
              <button
                type="button"
                className="btn-primary"
                onClick={async () => {
                  setErrMsg(null);
                  setLinkCopied(false);
                  try {
                    const inv = await v1Request<{ id: string; token: string; expires_at: string }>('/pair-invites', {
                      method: 'POST',
                      body: JSON.stringify({ relationship_type: relType }),
                    });
                    setCreatedInvite(inv);
                    setPendingConfirmId(inv.id);
                    const url = `${window.location.origin}/?tab=relationships&invite=${encodeURIComponent(inv.token)}`;
                    try { await navigator.clipboard.writeText(url); setLinkCopied(true); } catch {}
                    setStatusMsg('Ссылка-приглашение готова (действует 15 минут). Отправь её партнёру.');
                  } catch (err) {
                    setErrMsg(err instanceof Error ? err.message : 'Ошибка создания ссылки.');
                  }
                }}
              >
                + Создать ссылку для партнёра
              </button>

              {createdInvite && (
                <>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={async () => {
                      const url = `${window.location.origin}/?tab=relationships&invite=${encodeURIComponent(createdInvite.token)}`;
                      try {
                        await navigator.clipboard.writeText(url);
                        setLinkCopied(true);
                        setStatusMsg('Ссылка скопирована — отправь партнёру.');
                      } catch {
                        setStatusMsg(url);
                      }
                    }}
                  >
                    {linkCopied ? 'Ссылка скопирована' : 'Скопировать ссылку'}
                  </button>
                  <button
                    type="button"
                    className="btn-accent"
                    onClick={async () => {
                      try {
                        const p = await v1Request<V1Pair>(`/pair-invites/${createdInvite.id}/confirm`, { method: 'POST' });
                        setPair(p);
                        setCreatedInvite(null);
                        setStatusMsg('Готово! Ваши вселенные связаны.');
                        await loadState();
                      } catch (err) {
                        setErrMsg(err instanceof Error ? err.message : 'Партнёр ещё не перешёл по ссылке.');
                      }
                    }}
                  >
                    Подтвердить связь
                  </button>
                </>
              )}
            </div>

            {createdInvite && (
              <div className="answer-review-item" style={{ fontSize: '0.8rem', wordBreak: 'break-all' }}>
                {`${window.location.origin}/?tab=relationships&invite=${createdInvite.token}`}
              </div>
            )}
            <InlineFieldHint
              tone="caution"
              text="Личный дневник, личный AI-чат и заметки SOLO НЕ становятся видны партнёру автоматически."
              detail="Ссылка одноразовая и действует 15 минут. После того как партнёр примет её, создатель нажимает «Подтвердить связь»."
              consequence="Закрытие DUO немедленно отзывает общие инициативы и передачи, но сохраняет твои личные данные SOLO."
              privacy="В общую ленту попадают только материалы, которыми ты сам явно поделился."
            />

            <details open={Boolean(acceptToken)} style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '0.7rem' }}>
              <summary style={{ cursor: 'pointer', fontSize: '0.82rem', color: 'rgba(255,255,255,0.68)' }}>
                Тебя пригласили? Вставь ссылку
              </summary>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.6rem' }}>
                <input
                  className="field-input"
                  style={{ flex: '1 1 240px' }}
                  value={acceptToken}
                  onChange={(e) => setAcceptToken(e.target.value)}
                  placeholder="Вставь ссылку-приглашение от партнёра..."
                />
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!acceptToken.trim()}
                  onClick={async () => {
                    setErrMsg(null);
                    try {
                      await v1Request<{ id: string; status: string }>('/pair-invites/accept', {
                        method: 'POST',
                        body: JSON.stringify({ token: extractToken(acceptToken) }),
                      });
                      setStatusMsg('Принято! Когда партнёр подтвердит связь, обе вселенные соединятся.');
                      setAcceptToken('');
                    } catch (err) {
                      setErrMsg(err instanceof Error ? err.message : 'Не удалось принять ссылку.');
                    }
                  }}
                >
                  Присоединиться
                </button>
              </div>
            </details>
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginTop: '0.5rem' }}>
            <div style={{ fontSize: '0.9rem', color: 'rgba(255,255,255,0.82)' }}>
              Общее пространство активно. Личные заметки и диалоги с ИИ остаются только у каждого из вас.
            </div>
            <ConfirmDeleteButton
              className="btn-danger-ghost"
              ariaLabel="Завершить связь DUO"
              label="Завершить связь"
              onConfirm={async () => {
                try {
                  setErrMsg(null);
                  await v1Request<{ deletion_job: { scheduled_delete_at: string } }>(`/pairs/${pair.id}`, {
                    method: 'DELETE',
                  });
                  setStatusMsg('Связь завершена. Твоё личное пространство полностью сохранено.');
                  await loadState();
                } catch (e) {
                  setErrMsg(e instanceof Error ? e.message : 'Не удалось завершить связь DUO.');
                }
              }}
            />
          </div>
        )}
      </article>

      {pair && (
        <>
          <section className="grid-2">
            <article className="surface-card">
              <span className="card-kicker">Новая общая тема</span>
              <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.45rem' }}>
                <input className="field-input" value={threadTitle} onChange={(e) => setThreadTitle(e.target.value)} placeholder="Тема обсуждения..." />
                <textarea className="open-textarea" style={{ minBlockSize: '3lh' }} value={threadText} onChange={(e) => setThreadText(e.target.value)} placeholder="Черновик обращения (до отправки партнёру не виден)..." />
                <input className="field-input" value={threadQuestion} onChange={(e) => setThreadQuestion(e.target.value)} placeholder="Конкретный вопрос (необязательно)..." />
                <label style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', fontSize: '0.82rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={aiConsentChecked} onChange={(e) => setAiConsentChecked(e.target.checked)} />
                  <span>Разово показать этот текст помощнику ({threadText.length}/12000 симв., без фото)</span>
                </label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <button type="button" className="btn-secondary" onClick={() => void runAiSoftenDraft()}>
                    Смягчить черновик через ИИ {aiConfigured ? '' : '(не настроен)'}
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={!threadTitle.trim() || !threadText.trim()}
                    onClick={async () => {
                      setErrMsg(null);
                      try {
                        const created = await v1Request<V1Thread & { safety_block?: boolean; message?: string }>(
                          `/pairs/${pair.id}/threads`,
                          {
                            method: 'POST',
                            idempotencyKey: makeIdempotencyKey('thr'),
                            body: JSON.stringify({
                              title: threadTitle.trim(),
                              text: threadText.trim(),
                              questions: threadQuestion.trim() ? [{ text: threadQuestion.trim() }] : [],
                              happened_at_precision: 'unknown',
                            }),
                          }
                        );
                        if (created.safety_block) {
                          setErrMsg(created.message || 'Сработал защитный контур.');
                          onCrisisOrSafety?.();
                          return;
                        }
                        setThreadTitle('');
                        setThreadText('');
                        setThreadQuestion('');
                        setAiDraftResult(null);
                        setStatusMsg(`Тема опубликована: ${created.title}`);
                        await loadState();
                        await openThread(created.id);
                      } catch (err) {
                        setErrMsg(err instanceof Error ? err.message : 'Ошибка публикации.');
                      }
                    }}
                  >
                    Опубликовать в пару
                  </button>
                </div>
                {aiDraftResult && (
                  <div className="answer-review-item" style={{ fontSize: '0.84rem' }}>
                    <div><strong>Предложение ИИ (не отправлено автоматически):</strong> {aiDraftResult.reflection}</div>
                    {aiDraftResult.draft_text && (
                      <div style={{ marginTop: '0.35rem' }}>
                        <div>«{aiDraftResult.draft_text}»</div>
                        <button
                          type="button"
                          className="icon-pill-btn"
                          style={{ marginTop: '0.3rem' }}
                          onClick={() => {
                            setThreadText(aiDraftResult.draft_text);
                            setAiConsentChecked(false);
                          }}
                        >
                          Подставить в черновик (сбросит согласие)
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </article>

            <article className="surface-card">
              <span className="card-kicker">Общие темы и договорённости ({threads.length})</span>
              <div style={{ display: 'grid', gap: '0.4rem', marginTop: '0.45rem' }}>
                {threads.length === 0 ? (
                  <SmartEmptyState
                    kicker="Общее пространство DUO"
                    title="Общих тем пока нет"
                    body="Здесь появятся только те обсуждения и договорённости, которые ты явно отправишь в пару."
                    example="Например: «Планы на выходные» или «Как лучше договариваться при усталости»."
                    whoSees="Оба участника пары (SOLO-дневник сюда не попадает)."
                  />
                ) : (
                  threads.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="answer-review-item"
                      style={{ textAlign: 'left', cursor: 'pointer' }}
                      onClick={() => void openThread(t.id)}
                    >
                      <code>{t.id}</code> · {t.status} · v{t.version}
                    </button>
                  ))
                )}
              </div>
              {activeThread && (
                <div style={{ marginTop: '0.75rem', borderTop: '1px solid var(--border-hairline)', paddingTop: '0.65rem', display: 'grid', gap: '0.45rem' }}>
                  <div><strong>{activeThread.title}</strong> · {activeThread.status} (v{activeThread.version})</div>
                  {messages.map((m) => (
                    <div key={m.id} className="answer-review-item" style={{ fontSize: '0.84rem' }}>
                      <div className="muted-text">{m.sender_profile_id === profileId ? 'Вы' : 'Партнёр'}</div>
                      <div>{m.text}</div>
                      {m.questions?.map((q) => (
                        <div key={q.id} style={{ fontSize: '0.8rem', opacity: 0.8 }}>Вопрос: {q.text}</div>
                      ))}
                    </div>
                  ))}
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <input className="field-input" style={{ flex: '1 1 160px' }} value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Ответ..." />
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={!replyText.trim()}
                      onClick={async () => {
                        await v1Request(`/threads/${activeThread.id}/messages`, {
                          method: 'POST',
                          idempotencyKey: makeIdempotencyKey('msg'),
                          body: JSON.stringify({ text: replyText.trim() }),
                        });
                        setReplyText('');
                        await openThread(activeThread.id);
                      }}
                    >
                      Ответить
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="icon-pill-btn"
                      onClick={async () => {
                        try {
                          await v1Request(`/threads/${activeThread.id}/actions`, {
                            method: 'POST',
                            body: JSON.stringify({ action: 'confirm_reconciled', version: activeThread.version }),
                          });
                          await openThread(activeThread.id);
                          await loadState();
                        } catch (err) {
                          setErrMsg(err instanceof Error ? err.message : 'Конфликт версии.');
                        }
                      }}
                    >
                      Подтвердить, что договорились
                    </button>
                    <button
                      type="button"
                      className="icon-pill-btn"
                      onClick={async () => {
                        await v1Request(`/threads/${activeThread.id}/actions`, {
                          method: 'POST',
                          body: JSON.stringify({ action: 'reopen', version: activeThread.version }),
                        });
                        await openThread(activeThread.id);
                      }}
                    >
                      Возобновить
                    </button>
                    <button
                      type="button"
                      className="icon-pill-btn"
                      onClick={async () => {
                        await v1Request(`/threads/${activeThread.id}/actions`, {
                          method: 'POST',
                          body: JSON.stringify({ action: 'archive', version: activeThread.version }),
                        });
                        setStatusMsg('Тема скрыта только в вашем списке.');
                        await openThread(activeThread.id);
                      }}
                    >
                      Архив (у меня)
                    </button>
                  </div>
                </div>
              )}
            </article>
          </section>

          <section className="grid-2">
            <article className="surface-card">
              <span className="card-kicker">Общие встречи</span>
              <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.45rem' }}>
                <input type="datetime-local" className="field-input" value={meetupTime} onChange={(e) => setMeetupTime(e.target.value)} />
                <input className="field-input" value={meetupLocation} onChange={(e) => setMeetupLocation(e.target.value)} placeholder="Место встречи..." />
                <button
                  type="button"
                  className="btn-primary"
                  onClick={async () => {
                    const isoUtc = meetupTime ? new Date(meetupTime).toISOString() : null;
                    const m = await v1Request<V1Meetup>(`/pairs/${pair.id}/meetups`, {
                      method: 'POST',
                      body: JSON.stringify({
                        proposed_utc: isoUtc,
                        source_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
                        location: meetupLocation.trim(),
                      }),
                    });
                    setMeetups((prev) => [m, ...prev]);
                    setMeetupLocation('');
                    setStatusMsg(`Встреча создана (v${m.version}).`);
                  }}
                >
                  Предложить встречу
                </button>
                {meetups.map((m) => (
                  <div key={m.id} className="answer-review-item" style={{ display: 'grid', gap: '0.35rem', fontSize: '0.84rem' }}>
                    <div><strong>{m.location || 'Встреча'}</strong> · {m.status} · v{m.version}</div>
                    <div className="muted-text">{m.proposed_utc ? new Date(m.proposed_utc).toLocaleString('ru-RU') : 'Время не задано'} ({m.source_timezone})</div>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <input type="datetime-local" className="field-input" style={{ width: 'auto' }} value={altTimes[m.id] || ''} onChange={(e) => setAltTimes((p) => ({ ...p, [m.id]: e.target.value }))} />
                      <button
                        type="button"
                        className="icon-pill-btn"
                        onClick={async () => {
                          if (!altTimes[m.id]) return;
                          const upd = await v1Request<V1Meetup>(`/meetups/${m.id}/actions`, {
                            method: 'POST',
                            body: JSON.stringify({ action: 'propose_alternative', version: m.version, proposed_utc: new Date(altTimes[m.id]).toISOString() }),
                          });
                          setMeetups((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...upd } : x)));
                        }}
                      >
                        Другое время
                      </button>
                      <button
                        type="button"
                        className="icon-pill-btn"
                        onClick={async () => {
                          const upd = await v1Request<V1Meetup>(`/meetups/${m.id}/actions`, {
                            method: 'POST',
                            body: JSON.stringify({ action: 'confirm', version: m.version }),
                          });
                          setMeetups((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...upd } : x)));
                        }}
                      >
                        Подтвердить
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </article>

            <article className="surface-card">
              <span className="card-kicker">Общие моменты (метаданные фото автоматически удаляются, до 10 МБ)</span>
              <div style={{ display: 'grid', gap: '0.45rem', marginTop: '0.45rem' }}>
                <input className="field-input" value={momentText} onChange={(e) => setMomentText(e.target.value)} placeholder="Подпись общего момента..." />
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFileChange} />
                {momentFile && (
                  <div className="muted-text" style={{ fontSize: '0.8rem' }}>
                    Предпросмотр готов (до публикации не видно партнёру): {momentFile.name}
                  </div>
                )}
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!momentText.trim() && !momentFile}
                  onClick={async () => {
                    setErrMsg(null);
                    try {
                      const created = await v1Request<V1Moment>(`/pairs/${pair.id}/moments`, {
                        method: 'POST',
                        body: JSON.stringify({
                          text: momentText.trim(),
                          image_base64: momentFile?.base64,
                          declared_mime: momentFile?.mime,
                        }),
                      });
                      setMoments((prev) => [created, ...prev]);
                      setMomentText('');
                      setMomentFile(null);
                      setStatusMsg(
                        created.has_media
                          ? 'Момент добавлен. Лишние данные с фото очищены.'
                          : 'Момент опубликован.'
                      );
                    } catch (err) {
                      setErrMsg(err instanceof Error ? err.message : 'Ошибка публикации момента.');
                    }
                  }}
                >
                  Опубликовать общий момент
                </button>
                {moments.map((m) => (
                  <div key={m.id} className="answer-review-item" style={{ display: 'grid', gap: '0.4rem' }}>
                    {m.has_media && <MomentImage momentId={m.id} />}
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="icon-pill-btn"
                        onClick={async () => {
                          await v1Request(`/moments/${m.id}/hide`, { method: 'POST' });
                          setMoments((prev) => prev.filter((x) => x.id !== m.id));
                        }}
                      >
                        Скрыть у себя
                      </button>
                      {m.author_profile_id === profileId && (
                        <button
                          type="button"
                          className="btn-danger-ghost"
                          onClick={async () => {
                            await v1Request(`/moments/${m.id}`, { method: 'DELETE' });
                            setMoments((prev) => prev.filter((x) => x.id !== m.id));
                          }}
                        >
                          Удалить для обоих
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </section>
        </>
      )}

      {pair && <DuoV2InitiativesPanel pairId={pair.id} />}
    </section>
  );
};
