import React, { useCallback, useEffect, useState } from 'react';
import { v2Request } from '../../utils/v2Api';
import { ConfirmDeleteButton } from '../ConfirmDeleteButton';

export const DuoV2InitiativesPanel: React.FC<{ pairId: string }> = ({ pairId }) => {
  const [items, setItems] = useState<Array<{
    id: string;
    kind: string;
    status: string;
    isMine: boolean;
    partnerConsented: boolean;
    title: string;
    description: string;
  }>>([]);
  const [kind, setKind] = useState('shared_scenario');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const out = await v2Request<{ items: typeof items }>(`/duo/${pairId}/initiatives`);
      setItems(out.items);
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ошибка загрузки инициатив DUO 2.0.');
    }
  }, [pairId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="surface-card stack" style={{ marginTop: 14 }}>
      <span className="card-kicker">DEEP DUO 2.0 · Совместные инициативы и сценарии</span>
      <p className="muted-text">Без рейтингов совместимости. Общий сценарий открывается партнёру только после его отдельного согласия; правка сбрасывает одобрение.</p>
      {err && <p className="muted-text" style={{ color: 'var(--color-danger, #f87171)' }}>{err}</p>}
      {msg && <p className="muted-text">{msg}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <select className="input" style={{ maxWidth: 200 }} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Тип инициативы">
          <option value="shared_scenario">Общий сценарий</option>
          <option value="agreement">Договорённость</option>
          <option value="change_proposal">Предложение изменений</option>
          <option value="concern">Тема для обсуждения</option>
          <option value="conversation_request">Запрос разговора</option>
          <option value="relationship_care">Забота об отношениях</option>
          <option value="shared_memory">Общее воспоминание</option>
        </select>
        <input className="input" style={{ flex: 1 }} placeholder="Заголовок инициативы" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <textarea className="input" rows={2} placeholder="Содержание (для предпросмотра перед согласием)" value={desc} onChange={(e) => setDesc(e.target.value)} />
      <button type="button" className="btn-secondary" style={{ alignSelf: 'flex-start' }} onClick={async () => {
        if (!title.trim()) return;
        try {
          setErr(null);
          await v2Request(`/duo/${pairId}/initiatives`, { method: 'POST', body: JSON.stringify({ kind, title: title.trim(), description: desc.trim() }) });
          setTitle('');
          setDesc('');
          setMsg('Инициатива сохранена. Приватный контекст SOLO не передавался.');
          await load();
        } catch (e) {
          setErr(e instanceof Error ? e.message : 'Ошибка создания инициативы.');
        }
      }}>Создать инициативу</button>
      {items.map((it) => (
        <div key={it.id} style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', paddingTop: 8 }}>
          {editId === it.id ? (
            <div className="stack">
              <p className="muted-text" style={{ fontSize: 12 }}>Правка сбросит согласие партнёра — потребуется повторное подтверждение.</p>
              <input className="input" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} aria-label="Новый заголовок инициативы" />
              <textarea className="input" rows={2} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn-primary" onClick={async () => {
                  try {
                    await v2Request(`/duo/${pairId}/initiatives/${it.id}`, { method: 'PATCH', body: JSON.stringify({ title: editTitle.trim(), description: editDesc.trim() }) });
                    setEditId(null);
                    setMsg('Инициатива обновлена, предыдущее согласие сброшено.');
                    await load();
                  } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка обновления инициативы.'); }
                }}>Сохранить</button>
                <button type="button" className="btn-secondary" onClick={() => setEditId(null)}>Отмена</button>
              </div>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span><strong>{it.title}</strong> · {it.kind} · <em>{it.status}</em></span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {!it.isMine && !it.partnerConsented && it.status === 'proposed' && (
                    <>
                      <button type="button" className="btn-secondary" onClick={async () => { try { await v2Request(`/duo/${pairId}/initiatives/${it.id}/consent`, { method: 'POST', body: JSON.stringify({ consent: true }) }); await load(); } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка согласия.'); } }}>Согласиться</button>
                      <button type="button" className="btn-secondary" onClick={async () => { try { await v2Request(`/duo/${pairId}/initiatives/${it.id}/consent`, { method: 'POST', body: JSON.stringify({ consent: false }) }); await load(); } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка отклонения.'); } }}>Отклонить</button>
                    </>
                  )}
                  {it.isMine && it.status !== 'terminated' && (
                    <button type="button" className="btn-secondary" onClick={() => { setEditId(it.id); setEditTitle(it.title); setEditDesc(it.description); }}>Изменить</button>
                  )}
                  {(it.status === 'mutually_agreed' || it.isMine) && it.status !== 'terminated' && (
                    <ConfirmDeleteButton
                      className="btn-secondary"
                      ariaLabel={`${it.status === 'mutually_agreed' ? 'Прекратить договорённость' : 'Удалить черновик'} ${it.title}`}
                      label={it.status === 'mutually_agreed' ? 'Прекратить' : 'Удалить'}
                      onConfirm={async () => {
                        try {
                          setErr(null);
                          await v2Request(`/duo/${pairId}/initiatives/${it.id}`, { method: 'DELETE' });
                          setMsg(it.status === 'mutually_agreed' ? 'Договорённость прекращена.' : 'Черновик удалён.');
                          await load();
                        } catch (e) {
                          setErr(e instanceof Error ? e.message : 'Ошибка удаления/прекращения инициативы.');
                        }
                      }}
                    />
                  )}
                </div>
              </div>
              <p className="muted-text" style={{ marginTop: 4 }}>{it.description}</p>
            </>
          )}
        </div>
      ))}
    </div>
  );
};

export const BridgeV2Panel: React.FC = () => {
  const [items, setItems] = useState<Array<{ id: string; sourceSpace: string; destinationSpace: string; purpose: string; exactContentIds: string[]; status: string; consentEpoch: number }>>([]);
  const [purpose, setPurpose] = useState('');
  const [direction, setDirection] = useState('SOLO->CARE');
  const [ids, setIds] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const out = await v2Request<{ items: typeof items }>('/bridge/transfers');
      setItems(out.items);
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ошибка загрузки контрактов BRIDGE 2.0.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="surface-card stack">
      <span className="card-kicker">DEEP BRIDGE 2.0 · Контракты целевой передачи (6 направлений)</span>
      <p className="muted-text">Создать → Одобрить → Выполнить. Отзыв блокирует дальнейшую обработку, но не может удалить уже просмотренные внешние копии.</p>
      {err && <p className="muted-text" style={{ color: 'var(--color-danger, #f87171)' }}>{err}</p>}
      {msg && <p className="muted-text">{msg}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <select className="input" style={{ maxWidth: 190 }} value={direction} onChange={(e) => setDirection(e.target.value)} aria-label="Направление передачи">
          <option value="SOLO->DUO">SOLO → DUO</option>
          <option value="SOLO->CARE">SOLO → CARE</option>
          <option value="DUO->CARE">DUO → CARE</option>
          <option value="CARE->SOLO">CARE → SOLO</option>
          <option value="DUO->SOLO_LEGACY">DUO → SOLO LEGACY</option>
          <option value="SOLO->EXTERNAL">SOLO → EXTERNAL</option>
          <option value="CARE->EXTERNAL">CARE → EXTERNAL</option>
        </select>
        <input className="input" style={{ flex: 1 }} placeholder="Цель передачи" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
        <input className="input" style={{ flex: 1 }} placeholder="Точные ID (через запятую)" value={ids} onChange={(e) => setIds(e.target.value)} />
        <button type="button" className="btn-secondary" onClick={async () => {
          const exactContentIds = ids.split(',').map((s) => s.trim()).filter(Boolean);
          if (!purpose.trim() || exactContentIds.length === 0) return;
          const [sourceSpace, destinationSpace] = direction.split('->');
          try {
            await v2Request('/bridge/transfers', {
              method: 'POST',
              body: JSON.stringify({ recipientScope: `${destinationSpace.toLowerCase()}_scoped`, sourceSpace, destinationSpace, purpose: purpose.trim(), exactContentIds }),
            });
            setPurpose('');
            setIds('');
            setErr(null);
            await load();
          } catch (e) {
            setErr(e instanceof Error ? e.message : 'Ошибка создания контракта передачи.');
          }
        }}>Создать контракт</button>
      </div>
      {items.map((it) => (
        <div key={it.id} style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span className="muted-text">{it.sourceSpace} → {it.destinationSpace} · {it.purpose} ({it.exactContentIds.length} obj, epoch {it.consentEpoch}) — <strong>{it.status}</strong></span>
          <div style={{ display: 'flex', gap: 6 }}>
            {it.status === 'active' && (
              <button type="button" className="btn-secondary" onClick={async () => { try { await v2Request(`/bridge/transfers/${it.id}/approve`, { method: 'POST' }); await load(); } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка одобрения.'); } }}>Одобрить</button>
            )}
            {it.status === 'approved' && (
              <button type="button" className="btn-secondary" onClick={async () => { try { await v2Request(`/bridge/transfers/${it.id}/execute`, { method: 'POST' }); setMsg('Контракт выполнен в пределах указанных ID.'); await load(); } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка выполнения.'); } }}>Выполнить</button>
            )}
            {(it.status === 'active' || it.status === 'approved' || it.status === 'executed') && (
              <button type="button" className="btn-secondary" onClick={async () => {
                try {
                  const res = await v2Request<{ limitation: string }>(`/bridge/transfers/${it.id}/revoke`, { method: 'POST' });
                  setMsg(res.limitation);
                  await load();
                } catch (e) {
                  setErr(e instanceof Error ? e.message : 'Ошибка отзыва.');
                }
              }}>Отозвать</button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};

export const CareV2CasesPanel: React.FC = () => {
  const [items, setItems] = useState<Array<{ id: string; title: string; status: string; version: number; observations?: string; carePlan?: string; specialistAccountId: string; signedAt: string | null }>>([]);
  const [err, setErr] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editObs, setEditObs] = useState('');
  const [editPlan, setEditPlan] = useState('');
  const [editConclusion, setEditConclusion] = useState('');
  const [editVersion, setEditVersion] = useState(1);

  const load = useCallback(async () => {
    try {
      const out = await v2Request<{ items: typeof items }>('/care/cases');
      setItems(out.items);
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Нет доступа к кейсам CARE 2.0.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="surface-card stack">
      <span className="card-kicker">DEEP CARE 2.0 · Профессиональные кейсы (ИИ не ставит диагнозы)</span>
      {err && <p className="muted-text" style={{ color: 'var(--color-danger, #f87171)' }}>{err}</p>}
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="input" style={{ flex: 1 }} placeholder="Новый клинический кейс / план сессии" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button type="button" className="btn-secondary" onClick={async () => {
          if (!title.trim()) return;
          try {
            await v2Request('/care/cases', { method: 'POST', body: JSON.stringify({ title: title.trim() }) });
            setTitle('');
            await load();
          } catch (e) {
            setErr(e instanceof Error ? e.message : 'Ошибка создания кейса.');
          }
        }}>Создать кейс</button>
      </div>
      {items.map((c) => (
        <div key={c.id} style={{ borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))', paddingTop: 6 }}>
          {editId === c.id ? (
            <div className="stack">
              <textarea className="input" rows={2} placeholder="Наблюдения специалиста" value={editObs} onChange={(e) => setEditObs(e.target.value)} />
              <textarea className="input" rows={2} placeholder="План сопровождения" value={editPlan} onChange={(e) => setEditPlan(e.target.value)} />
              <textarea className="input" rows={2} placeholder="Профессиональное заключение (не ставит авто-диагноз ИИ)" value={editConclusion} onChange={(e) => setEditConclusion(e.target.value)} />
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn-primary" onClick={async () => {
                  try {
                    await v2Request(`/care/cases/${c.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ expectedVersion: editVersion, observations: editObs, carePlan: editPlan, professionalConclusion: editConclusion.trim() || undefined }),
                    });
                    setEditId(null);
                    await load();
                  } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Конфликт версий или ошибка сохранения кейса.'); }
                }}>Сохранить (v{editVersion})</button>
                <button type="button" className="btn-secondary" onClick={() => setEditId(null)}>Отмена</button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span className="muted-text">{c.title} · v{c.version} · специалист: {c.specialistAccountId}</span>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button type="button" className="btn-secondary" onClick={() => { setEditId(c.id); setEditObs(c.observations || ''); setEditPlan(c.carePlan || ''); setEditConclusion(''); setEditVersion(c.version); }}>Изменить</button>
                <select
                  className="input"
                  aria-label={`Статус кейса ${c.title}`}
                  style={{ maxWidth: 140 }}
                  value={c.status}
                  onChange={async (e) => {
                    try {
                      await v2Request(`/care/cases/${c.id}`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value, expectedVersion: c.version }) });
                      await load();
                    } catch (ex) {
                      setErr(ex instanceof Error ? ex.message : 'Ошибка обновления статуса кейса.');
                    }
                  }}
                >
                  <option value="open">open</option>
                  <option value="in_progress">in_progress</option>
                  <option value="closed">closed</option>
                  <option value="archived">archived</option>
                </select>
                <ConfirmDeleteButton
                  className="btn-secondary"
                  ariaLabel={`Удалить кейс ${c.title}`}
                  label="Удалить"
                  onConfirm={async () => {
                    try {
                      setErr(null);
                      await v2Request(`/care/cases/${c.id}`, { method: 'DELETE' });
                      await load();
                    } catch (ex) {
                      setErr(ex instanceof Error ? ex.message : 'Ошибка удаления кейса.');
                    }
                  }}
                />
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
