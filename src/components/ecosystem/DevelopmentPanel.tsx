import React, { useCallback, useEffect, useState } from 'react';
import { DREAM_STAGES_11, LIFE_SIM_DOMAINS_10 } from '../../../shared/v2Types';
import { v2Request } from '../../utils/v2Api';
import { ConfirmDeleteButton } from '../ConfirmDeleteButton';

export const DevelopmentPanel: React.FC = () => {
  const [sub, setSub] = useState<'dreams' | 'selflab' | 'simulator' | 'narrative'>('dreams');
  const [dreams, setDreams] = useState<Array<{ id: string; title: string; stage: string; status: string; linkedGoalId: string | null }>>([]);
  const [experiments, setExperiments] = useState<Array<{ id: string; title: string; decision: string; durationDays: number; observations: string[] }>>([]);
  const [sims, setSims] = useState<Array<{ id: string; title: string; includedDomains: string[]; nonCausalNotice: string }>>([]);
  const [narratives, setNarratives] = useState<Array<{ id: string; title: string; chapterType: string; approvalState: string; narrativeText: string }>>([]);

  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [stage, setStage] = useState('DREAM');
  const [selDomains, setSelDomains] = useState<string[]>(['personal_development', 'health_wellbeing']);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [d, e, s, n] = await Promise.all([
      v2Request<{ items: typeof dreams }>('/dreams'),
      v2Request<{ items: typeof experiments }>('/experiments'),
      v2Request<{ items: typeof sims }>('/simulations'),
      v2Request<{ items: typeof narratives }>('/narratives'),
    ]);
    setDreams(d.items);
    setExperiments(e.items);
    setSims(s.items);
    setNarratives(n.items);
  }, []);

  useEffect(() => {
    void load().catch((ex) => setErr(ex instanceof Error ? ex.message : 'Ошибка загрузки раздела развития.'));
  }, [load]);

  const submitDream = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      setErr(null);
      await v2Request('/dreams', { method: 'POST', body: JSON.stringify({ title: title.trim(), description: detail.trim(), stage }) });
      setTitle('');
      setDetail('');
      await load();
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка сохранения замысла.'); }
  };

  const submitExp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      setErr(null);
      await v2Request('/experiments', { method: 'POST', body: JSON.stringify({ title: title.trim(), question: detail.trim(), durationDays: 7 }) });
      setTitle('');
      setDetail('');
      await load();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Эксперимент отклонён.');
    }
  };

  const submitSim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      setErr(null);
      await v2Request('/simulations', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), changeDescription: detail.trim(), includedDomains: selDomains }),
      });
      setTitle('');
      setDetail('');
      await load();
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка сохранения симуляции.'); }
  };

  const submitNarrative = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      setErr(null);
      await v2Request('/narratives', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), narrativeText: detail.trim(), chapterType: 'chapter' }),
      });
      setTitle('');
      setDetail('');
      await load();
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка сохранения главы.'); }
  };

  return (
    <div className="stack">
      <div className="surface-card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className={sub === 'dreams' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSub('dreams')}>DREAM TO REALITY</button>
        <button type="button" className={sub === 'selflab' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSub('selflab')}>SELF LAB</button>
        <button type="button" className={sub === 'simulator' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSub('simulator')}>LIFE SIMULATOR</button>
        <button type="button" className={sub === 'narrative' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSub('narrative')}>LIFE NARRATIVE</button>
      </div>
      {err && <p className="muted-text" style={{ color: 'var(--color-danger, #f87171)' }}>{err}</p>}

      {sub === 'dreams' && (
        <div className="stack">
          <form onSubmit={submitDream} className="surface-card stack">
            <span className="card-kicker">Мечта → путь (11 стадий, без давления)</span>
            <input className="input" placeholder="Какую мечту или идею хотите исследовать?" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <select className="input" value={stage} onChange={(e) => setStage(e.target.value)}>{DREAM_STAGES_11.map((st) => <option key={st} value={st}>{st}</option>)}</select>
            <textarea className="input" rows={2} placeholder="Смысл, контекст и первые мысли" value={detail} onChange={(e) => setDetail(e.target.value)} />
            <button type="submit" className="btn-primary" style={{ alignSelf: 'flex-start' }}>Сохранить замысел</button>
          </form>
          {dreams.map((d) => (
            <div key={d.id} className="surface-card" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div><span className="pill">{d.stage}</span> <span className="pill">{d.status}</span> <strong>{d.title}</strong></div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn-secondary" onClick={async () => { try { setErr(null); await v2Request(`/dreams/${d.id}`, { method: 'PATCH', body: JSON.stringify({ promoteToGoal: true }) }); await load(); } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка переноса в цель.'); } }}>В цель</button>
                <button type="button" className="btn-secondary" onClick={async () => { try { setErr(null); await v2Request(`/dreams/${d.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'archived_without_shame' }) }); await load(); } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка архивирования.'); } }}>Отложить</button>
                <ConfirmDeleteButton className="btn-secondary" ariaLabel={`Удалить замысел ${d.title}`} label="Удалить" onConfirm={async () => { try { setErr(null); await v2Request(`/dreams/${d.id}`, { method: 'DELETE' }); await load(); } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка удаления замысла.'); } }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {sub === 'selflab' && (
        <div className="stack">
          <form onSubmit={submitExp} className="surface-card stack">
            <span className="card-kicker">Добровольные личные эксперименты</span>
            <input className="input" placeholder="Название эксперимента (без депривации и конфликтов)" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <textarea className="input" rows={2} placeholder="Вопрос и условия" value={detail} onChange={(e) => setDetail(e.target.value)} />
            <button type="submit" className="btn-primary" style={{ alignSelf: 'flex-start' }}>Начать эксперимент</button>
          </form>
          {experiments.map((ex) => (
            <div key={ex.id} className="surface-card" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div><span className="pill">{ex.decision}</span> <strong>{ex.title}</strong> <span className="muted-text">({ex.durationDays} дн., наблюдений: {ex.observations.length})</span></div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn-secondary" onClick={async () => { try { setErr(null); await v2Request(`/experiments/${ex.id}`, { method: 'PATCH', body: JSON.stringify({ decision: 'stop' }) }); await load(); } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка остановки эксперимента.'); } }}>Остановить</button>
                <ConfirmDeleteButton className="btn-secondary" ariaLabel={`Удалить эксперимент ${ex.title}`} label="Удалить" onConfirm={async () => { try { setErr(null); await v2Request(`/experiments/${ex.id}`, { method: 'DELETE' }); await load(); } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка удаления эксперимента.'); } }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {sub === 'simulator' && (
        <div className="stack">
          <form onSubmit={submitSim} className="surface-card stack">
            <span className="card-kicker">Взаимодействие 10 жизненных сфер</span>
            <input className="input" placeholder="Какое изменение исследуете?" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {LIFE_SIM_DOMAINS_10.map((dm) => (
                <label key={dm} className="pill" style={{ cursor: 'pointer' }}>
                  <input type="checkbox" checked={selDomains.includes(dm)} onChange={(e) => setSelDomains((p) => e.target.checked ? [...p, dm] : p.filter((x) => x !== dm))} /> {dm}
                </label>
              ))}
            </div>
            <textarea className="input" rows={2} placeholder="Описание возможных компромиссов и эффектов" value={detail} onChange={(e) => setDetail(e.target.value)} />
            <button type="submit" className="btn-primary" style={{ alignSelf: 'flex-start' }}>Сохранить симуляцию</button>
          </form>
          {sims.map((s) => (
            <div key={s.id} className="surface-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div>
                <strong>{s.title}</strong>
                <p className="muted-text" style={{ fontSize: 12 }}>Сферы: {s.includedDomains.join(', ')} · {s.nonCausalNotice}</p>
              </div>
              <ConfirmDeleteButton className="btn-secondary" ariaLabel={`Удалить симуляцию ${s.title}`} label="Удалить" onConfirm={async () => { try { setErr(null); await v2Request(`/simulations/${s.id}`, { method: 'DELETE' }); await load(); } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка удаления симуляции.'); } }} />
            </div>
          ))}
        </div>
      )}

      {sub === 'narrative' && (
        <div className="stack">
          <form onSubmit={submitNarrative} className="surface-card stack">
            <span className="card-kicker">История жизни (управляемая пользователем)</span>
            <input className="input" placeholder="Название главы или поворотного события" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <textarea className="input" rows={3} placeholder="Текст главы, альтернативные взгляды и неопределённости" value={detail} onChange={(e) => setDetail(e.target.value)} />
            <button type="submit" className="btn-primary" style={{ alignSelf: 'flex-start' }}>Сохранить главу</button>
          </form>
          {narratives.map((n) => (
            <div key={n.id} className="surface-card" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div><span className="pill">{n.approvalState}</span> <strong>{n.title}</strong></div>
              <div style={{ display: 'flex', gap: 6 }}>
                {n.approvalState !== 'user_approved' && (
                  <button type="button" className="btn-secondary" onClick={async () => { try { setErr(null); await v2Request(`/narratives/${n.id}/approve`, { method: 'POST' }); await load(); } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка утверждения главы.'); } }}>Утвердить</button>
                )}
                <ConfirmDeleteButton className="btn-secondary" ariaLabel={`Удалить главу ${n.title}`} label="Удалить" onConfirm={async () => { try { setErr(null); await v2Request(`/narratives/${n.id}`, { method: 'DELETE' }); await load(); } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка удаления главы.'); } }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
