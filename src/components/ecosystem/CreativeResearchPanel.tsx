import React, { useCallback, useEffect, useState } from 'react';
import { v2Request } from '../../utils/v2Api';
import { ConfirmDeleteButton } from '../ConfirmDeleteButton';

export const CreativeResearchPanel: React.FC = () => {
  const [sub, setSub] = useState<'creative' | 'research' | 'social'>('creative');
  const [creative, setCreative] = useState<Array<{ id: string; kind: string; title: string; status: string; description?: string }>>([]);
  const [research, setResearch] = useState<Array<{ id: string; title: string; status: string; question: string; findings?: string }>>([]);
  const [social, setSocial] = useState<Array<{ id: string; displayLabel: string; connectionKind: string; notes?: string; communicationPreferences?: string; boundaries: string[] }>>([]);
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [kind, setKind] = useState('project');
  const [editId, setEditId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDetail, setEditDetail] = useState('');
  const [editStatus, setEditStatus] = useState('active');
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [c, r, s] = await Promise.all([
        v2Request<{ items: typeof creative }>('/creative'),
        v2Request<{ items: typeof research }>('/research'),
        v2Request<{ items: typeof social }>('/social'),
      ]);
      setCreative(c.items);
      setResearch(r.items);
      setSocial(s.items);
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ошибка загрузки данных раздела.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      if (sub === 'creative') {
        await v2Request('/creative', { method: 'POST', body: JSON.stringify({ kind, title: title.trim(), description: detail.trim() }) });
      } else if (sub === 'research') {
        await v2Request('/research', { method: 'POST', body: JSON.stringify({ title: title.trim(), question: detail.trim() }) });
      } else {
        await v2Request('/social', { method: 'POST', body: JSON.stringify({ displayLabel: title.trim(), connectionKind: kind, notes: detail.trim() }) });
      }
      setTitle('');
      setDetail('');
      await load();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Ошибка сохранения записи.');
    }
  };

  const saveEdit = async () => {
    if (!editId || !editTitle.trim()) return;
    try {
      if (sub === 'creative') {
        await v2Request(`/creative/${editId}`, { method: 'PATCH', body: JSON.stringify({ title: editTitle.trim(), description: editDetail.trim(), status: editStatus }) });
      } else if (sub === 'research') {
        await v2Request(`/research/${editId}`, { method: 'PATCH', body: JSON.stringify({ title: editTitle.trim(), question: editDetail.trim(), status: editStatus }) });
      } else {
        await v2Request(`/social/${editId}`, { method: 'PATCH', body: JSON.stringify({ displayLabel: editTitle.trim(), communicationPreferences: editDetail.trim() }) });
      }
      setEditId(null);
      await load();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Ошибка обновления записи.');
    }
  };

  return (
    <div className="stack">
      <div className="surface-card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className={sub === 'creative' ? 'btn-primary' : 'btn-secondary'} onClick={() => { setSub('creative'); setKind('project'); setEditId(null); }}>CREATIVE STUDIO</button>
        <button type="button" className={sub === 'research' ? 'btn-primary' : 'btn-secondary'} onClick={() => { setSub('research'); setEditId(null); }}>RESEARCH LAB</button>
        <button type="button" className={sub === 'social' ? 'btn-primary' : 'btn-secondary'} onClick={() => { setSub('social'); setKind('friend'); setEditId(null); }}>SOCIAL INTELLIGENCE</button>
      </div>
      {err && <p className="muted-text" style={{ color: 'var(--color-danger, #f87171)' }}>{err}</p>}

      <form onSubmit={submit} className="surface-card stack">
        <span className="card-kicker">
          {sub === 'creative' ? 'Идеи и творческие проекты (без фиктивной генерации медиа)' : sub === 'research' ? 'Личное исследование (без выдуманных цитат)' : 'Добровольные заметки о контактах (без профилирования третьих лиц)'}
        </span>
        {sub === 'creative' && (
          <select className="input" style={{ maxWidth: 200 }} value={kind} onChange={(e) => setKind(e.target.value)}>
            {['idea', 'project', 'writing', 'music', 'visual', 'research_note', 'inspiration', 'experiment'].map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        )}
        <input className="input" placeholder={sub === 'social' ? 'Имя или обозначение человека' : 'Название'} value={title} onChange={(e) => setTitle(e.target.value)} required />
        <textarea className="input" rows={2} placeholder="Описание / вопрос / заметка" value={detail} onChange={(e) => setDetail(e.target.value)} />
        <button type="submit" className="btn-primary" style={{ alignSelf: 'flex-start' }}>Сохранить</button>
      </form>

      {sub === 'creative' && creative.map((c) => (
        <div key={c.id} className="surface-card stack">
          {editId === c.id ? (
            <>
              <input className="input" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} aria-label="Новое название проекта" />
              <textarea className="input" rows={2} value={editDetail} onChange={(e) => setEditDetail(e.target.value)} />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select className="input" style={{ maxWidth: 160 }} value={editStatus} onChange={(e) => setEditStatus(e.target.value)}>
                  {['active', 'paused', 'completed', 'archived'].map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
                <button type="button" className="btn-primary" onClick={() => void saveEdit()}>Сохранить</button>
                <button type="button" className="btn-secondary" onClick={() => setEditId(null)}>Отмена</button>
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div><span className="pill">{c.kind}</span> <span className="pill">{c.status}</span> <strong>{c.title}</strong>{c.description && <p className="muted-text">{c.description}</p>}</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn-secondary" onClick={() => { setEditId(c.id); setEditTitle(c.title); setEditDetail(c.description || ''); setEditStatus(c.status); }}>Изменить</button>
                <ConfirmDeleteButton className="btn-secondary" ariaLabel={`Удалить проект ${c.title}`} label="Удалить" onConfirm={async () => { try { setErr(null); await v2Request(`/creative/${c.id}`, { method: 'DELETE' }); await load(); } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка удаления проекта.'); } }} />
              </div>
            </div>
          )}
        </div>
      ))}
      {sub === 'research' && research.map((r) => (
        <div key={r.id} className="surface-card stack">
          {editId === r.id ? (
            <>
              <input className="input" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} aria-label="Новая тема исследования" />
              <textarea className="input" rows={2} value={editDetail} onChange={(e) => setEditDetail(e.target.value)} />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select className="input" style={{ maxWidth: 160 }} value={editStatus} onChange={(e) => setEditStatus(e.target.value)}>
                  {['open', 'active', 'concluded', 'archived'].map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
                <button type="button" className="btn-primary" onClick={() => void saveEdit()}>Сохранить</button>
                <button type="button" className="btn-secondary" onClick={() => setEditId(null)}>Отмена</button>
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div><span className="pill">{r.status}</span> <strong>{r.title}</strong>{r.question && <p className="muted-text">{r.question}</p>}</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn-secondary" onClick={() => { setEditId(r.id); setEditTitle(r.title); setEditDetail(r.question || ''); setEditStatus(r.status); }}>Изменить</button>
                <ConfirmDeleteButton className="btn-secondary" ariaLabel={`Удалить исследование ${r.title}`} label="Удалить" onConfirm={async () => { try { setErr(null); await v2Request(`/research/${r.id}`, { method: 'DELETE' }); await load(); } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка удаления исследования.'); } }} />
              </div>
            </div>
          )}
        </div>
      ))}
      {sub === 'social' && social.map((s) => (
        <div key={s.id} className="surface-card stack">
          {editId === s.id ? (
            <>
              <input className="input" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} aria-label="Новое обозначение контакта" />
              <textarea className="input" rows={2} placeholder="Предпочтения в общении" value={editDetail} onChange={(e) => setEditDetail(e.target.value)} />
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn-primary" onClick={() => void saveEdit()}>Сохранить</button>
                <button type="button" className="btn-secondary" onClick={() => setEditId(null)}>Отмена</button>
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div><span className="pill">{s.connectionKind}</span> <strong>{s.displayLabel}</strong>{s.communicationPreferences && <p className="muted-text">{s.communicationPreferences}</p>}</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn-secondary" onClick={() => { setEditId(s.id); setEditTitle(s.displayLabel); setEditDetail(s.communicationPreferences || ''); }}>Изменить</button>
                <ConfirmDeleteButton className="btn-secondary" ariaLabel={`Удалить контакт ${s.displayLabel}`} label="Удалить" onConfirm={async () => { try { setErr(null); await v2Request(`/social/${s.id}`, { method: 'DELETE' }); await load(); } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка удаления контакта.'); } }} />
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
