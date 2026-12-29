import React, { useCallback, useEffect, useState } from 'react';
import type { V2ScenarioRecord } from '../../../shared/v2Types';
import { v2Request } from '../../utils/v2Api';
import { ConfirmDeleteButton } from '../ConfirmDeleteButton';

interface TimelineItem {
  id: string;
  at: string;
  bucket: 'PAST' | 'PRESENT' | 'FUTURE';
  category: string;
  title: string;
  detail: string;
  provenance: string;
}

interface AnticipationItem {
  id: string;
  title: string;
  eventDate: string | null;
  status: string;
  expectations: string[];
  concerns: string[];
  questions: string[];
  postReflection: { whatHappened: string; vsExpectations: string; lessonWithoutBlame: string } | null;
}

export const FuturesTimePanel: React.FC = () => {
  const [sub, setSub] = useState<'time' | 'scenarios' | 'anticipation'>('time');
  const [timeMode, setTimeMode] = useState<'ALL' | 'PAST' | 'PRESENT' | 'FUTURE' | 'COMPARISON'>('ALL');
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [compareOut, setCompareOut] = useState<string | null>(null);
  const [p1From, setP1From] = useState('2026-01-01');
  const [p1To, setP1To] = useState('2026-06-30');
  const [p2From, setP2From] = useState('2026-07-01');
  const [p2To, setP2To] = useState('2026-12-31');

  const [scenarios, setScenarios] = useState<V2ScenarioRecord[]>([]);
  const [scTitle, setScTitle] = useState('');
  const [scInit, setScInit] = useState('');
  const [scKind, setScKind] = useState<'what_if' | 'multiverse_branch'>('what_if');
  const [scRisks, setScRisks] = useState('');
  const [scBenefits, setScBenefits] = useState('');
  const [scUncert, setScUncert] = useState('');
  const [selectedCompare, setSelectedCompare] = useState<string[]>([]);
  const [compareText, setCompareText] = useState<string | null>(null);

  const [anticipations, setAnticipations] = useState<AnticipationItem[]>([]);
  const [antTitle, setAntTitle] = useState('');
  const [antDate, setAntDate] = useState('');
  const [antExp, setAntExp] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [tm, sc, an] = await Promise.all([
      v2Request<{ items: TimelineItem[] }>(`/time/timeline?mode=${timeMode}`),
      v2Request<{ items: V2ScenarioRecord[] }>('/scenarios'),
      v2Request<{ items: AnticipationItem[] }>('/anticipations'),
    ]);
    setTimeline(tm.items);
    setScenarios(sc.items);
    setAnticipations(an.items);
  }, [timeMode]);

  useEffect(() => {
    void loadAll().catch((ex) => setErr(ex instanceof Error ? ex.message : 'Ошибка загрузки временной ленты и сценариев.'));
  }, [loadAll]);

  const runTimeCompare = async () => {
    const res = await v2Request<{ periodA: { checkins: number; avgMood: number | null }; periodB: { checkins: number; avgMood: number | null } }>(
      `/time/compare?p1From=${p1From}&p1To=${p1To}&p2From=${p2From}&p2To=${p2To}`
    );
    setCompareOut(`Период A: ${res.periodA.checkins} записей (настроение ${res.periodA.avgMood ?? '—'}) · Период B: ${res.periodB.checkins} записей (настроение ${res.periodB.avgMood ?? '—'}).`);
  };

  const createScenario = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scTitle.trim()) return;
    await v2Request('/scenarios', {
      method: 'POST',
      body: JSON.stringify({
        kind: scKind,
        title: scTitle.trim(),
        initialConditions: scInit.trim(),
        benefits: scBenefits.split('\n').filter(Boolean),
        risks: scRisks.split('\n').filter(Boolean),
        uncertainties: scUncert.split('\n').filter(Boolean),
      }),
    });
    setScTitle('');
    setScInit('');
    setScBenefits('');
    setScRisks('');
    setScUncert('');
    setMsg('Сценарий сохранён как гипотетическая траектория.');
    await loadAll();
  };

  const branchScenario = async (id: string, title: string) => {
    await v2Request(`/scenarios/${id}/branch`, {
      method: 'POST',
      body: JSON.stringify({ title: `Ветка: ${title}` }),
    });
    setMsg('Создана новая ветка Multiverse.');
    await loadAll();
  };

  const mergeToGoal = async (id: string) => {
    await v2Request(`/scenarios/${id}/merge-to-goal`, { method: 'POST', body: JSON.stringify({}) });
    setMsg('Сценарий перенесён в активную цель (ручное подтверждение).');
    await loadAll();
  };

  const compareSelected = async () => {
    if (selectedCompare.length < 2) return;
    const res = await v2Request<{ scenarios: V2ScenarioRecord[]; note: string }>(`/scenarios/compare?ids=${selectedCompare.join(',')}`);
    setCompareText(`${res.scenarios.map((s) => `${s.title} (рисков: ${s.risks.length}, неопред.: ${s.uncertainties.length})`).join(' | ')} — ${res.note}`);
  };

  const createAnticipation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!antTitle.trim()) return;
    await v2Request('/anticipations', {
      method: 'POST',
      body: JSON.stringify({ title: antTitle.trim(), eventDate: antDate || undefined, expectations: antExp.split('\n').filter(Boolean) }),
    });
    setAntTitle('');
    setAntDate('');
    setAntExp('');
    await loadAll();
  };

  return (
    <div className="stack">
      <div className="surface-card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className={sub === 'time' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSub('time')}>DEEP TIME MACHINE</button>
        <button type="button" className={sub === 'scenarios' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSub('scenarios')}>WHAT IF &amp; MULTIVERSE</button>
        <button type="button" className={sub === 'anticipation' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSub('anticipation')}>DEEP ANTICIPATION</button>
      </div>
      {msg && <p className="muted-text">{msg}</p>}
      {err && <p className="muted-text" style={{ color: 'var(--color-danger, #f87171)' }}>{err}</p>}

      {sub === 'time' && (
        <div className="stack">
          <div className="surface-card">
            <span className="card-kicker">Временная навигация</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              {(['ALL', 'PAST', 'PRESENT', 'FUTURE', 'COMPARISON'] as const).map((m) => (
                <button key={m} type="button" className={timeMode === m ? 'btn-primary' : 'btn-secondary'} onClick={() => setTimeMode(m)}>{m}</button>
              ))}
            </div>
            {timeMode === 'COMPARISON' && (
              <div className="stack" style={{ marginTop: 12 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input className="input" type="date" value={p1From} onChange={(e) => setP1From(e.target.value)} />
                  <input className="input" type="date" value={p1To} onChange={(e) => setP1To(e.target.value)} />
                  <input className="input" type="date" value={p2From} onChange={(e) => setP2From(e.target.value)} />
                  <input className="input" type="date" value={p2To} onChange={(e) => setP2To(e.target.value)} />
                  <button type="button" className="btn-secondary" onClick={runTimeCompare}>Сравнить периоды</button>
                </div>
                {compareOut && <p className="muted-text">{compareOut}</p>}
              </div>
            )}
          </div>
          {timeline.slice(0, 40).map((it) => (
            <div key={`${it.category}-${it.id}`} className="surface-card">
              <span className="pill">{it.bucket}</span> <span className="pill">{it.provenance}</span> <span className="muted-text">{it.at}</span>
              <h4 style={{ marginTop: 6 }}>{it.title}</h4>
              {it.detail && <p className="muted-text">{it.detail}</p>}
            </div>
          ))}
        </div>
      )}

      {sub === 'scenarios' && (
        <div className="stack">
          <div className="surface-card">
            <span className="card-kicker">Новый сценарий / ветка будущего</span>
            <p className="muted-text">Без рейтинга «лучшего» варианта: только допущения, риски, ресурсы и неопределённость.</p>
            <form onSubmit={createScenario} className="stack" style={{ marginTop: 10 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select className="input" style={{ maxWidth: 220 }} value={scKind} onChange={(e) => setScKind(e.target.value as 'what_if' | 'multiverse_branch')}>
                  <option value="what_if">What-If сценарий</option>
                  <option value="multiverse_branch">Ветка Multiverse</option>
                </select>
                <input className="input" style={{ flex: 1 }} placeholder="Что если..." value={scTitle} onChange={(e) => setScTitle(e.target.value)} required />
              </div>
              <textarea className="input" rows={2} placeholder="Исходные условия" value={scInit} onChange={(e) => setScInit(e.target.value)} />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
                <textarea className="input" rows={2} placeholder="Возможные плюсы" value={scBenefits} onChange={(e) => setScBenefits(e.target.value)} />
                <textarea className="input" rows={2} placeholder="Риски" value={scRisks} onChange={(e) => setScRisks(e.target.value)} />
                <textarea className="input" rows={2} placeholder="Неопределённости" value={scUncert} onChange={(e) => setScUncert(e.target.value)} />
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="submit" className="btn-primary">Сохранить сценарий</button>
                {selectedCompare.length >= 2 && (
                  <button type="button" className="btn-secondary" onClick={compareSelected}>Сравнить выбранные ({selectedCompare.length})</button>
                )}
              </div>
            </form>
            {compareText && <p className="muted-text" style={{ marginTop: 8 }}>{compareText}</p>}
          </div>
          {scenarios.map((s) => (
            <div key={s.id} className="surface-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    checked={selectedCompare.includes(s.id)}
                    onChange={(e) => setSelectedCompare((prev) => e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id))}
                  />
                  <strong>{s.title}</strong>
                  <span className="pill">{s.kind}</span>
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn-secondary" onClick={() => branchScenario(s.id, s.title)}>Создать ветку</button>
                  <button type="button" className="btn-secondary" onClick={() => mergeToGoal(s.id)}>В цель</button>
                  <ConfirmDeleteButton className="btn-secondary" ariaLabel={`Удалить сценарий ${s.title}`} label="Удалить" onConfirm={async () => { try { setErr(null); await v2Request(`/scenarios/${s.id}`, { method: 'DELETE' }); await loadAll(); } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка удаления сценария.'); } }} />
                </div>
              </div>
              {s.initialConditions && <p className="muted-text" style={{ marginTop: 6 }}>{s.initialConditions}</p>}
              <p className="muted-text" style={{ fontSize: 12 }}>Плюсы: {s.benefits.length} · Риски: {s.risks.length} · Неопределённости: {s.uncertainties.length}</p>
            </div>
          ))}
        </div>
      )}

      {sub === 'anticipation' && (
        <div className="stack">
          <form onSubmit={createAnticipation} className="surface-card stack">
            <span className="card-kicker">Подготовка к предстоящей ситуации</span>
            <input className="input" placeholder="Событие или разговор" value={antTitle} onChange={(e) => setAntTitle(e.target.value)} required />
            <input className="input" type="date" value={antDate} onChange={(e) => setAntDate(e.target.value)} />
            <textarea className="input" rows={2} placeholder="Ожидания и опасения (по строке)" value={antExp} onChange={(e) => setAntExp(e.target.value)} />
            <button type="submit" className="btn-primary" style={{ alignSelf: 'flex-start' }}>Сохранить подготовку</button>
          </form>
          {anticipations.map((a) => (
            <div key={a.id} className="surface-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div>
                <span className="pill">{a.status}</span> {a.eventDate && <span className="muted-text">{a.eventDate}</span>}
                <h4 style={{ marginTop: 6 }}>{a.title}</h4>
                <p className="muted-text" style={{ fontSize: 12 }}>Ожидания: {a.expectations.length} · Рефлексия: {a.postReflection ? 'заполнена' : 'ожидается'}</p>
              </div>
              <ConfirmDeleteButton className="btn-secondary" ariaLabel={`Удалить подготовку ${a.title}`} label="Удалить" onConfirm={async () => { try { setErr(null); await v2Request(`/anticipations/${a.id}`, { method: 'DELETE' }); await loadAll(); } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка удаления.'); } }} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
