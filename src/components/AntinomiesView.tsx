import React, { useEffect, useState } from 'react';
import type { AntinomyStatus, AntinomyType, UniverseAntinomy } from '../../shared/types';
import { apiRequest } from '../utils/api';

const ANTINOMY_TYPE_META: Record<AntinomyType, { label: string; example: string }> = {
  internal: { label: 'Внутренние', example: 'близость ↔ свобода' },
  contextual: { label: 'Контекстные', example: 'уверенность в работе ↔ уязвимость дома' },
  temporal: { label: 'Временные', example: 'прежние убеждения ↔ текущий опыт' },
  value: { label: 'Ценностные', example: 'стабильность ↔ перемены' },
  behavioral: { label: 'Поведенческие', example: 'желание действовать ↔ потребность в отдыхе' },
};

const PRESET_PAIRS: Array<{ type: AntinomyType; title: string; a: string; b: string }> = [
  { type: 'internal', title: 'Близость и свобода', a: 'Близость', b: 'Свобода' },
  { type: 'value', title: 'Стабильность и перемены', a: 'Стабильность', b: 'Перемены' },
  { type: 'internal', title: 'Самостоятельность и поддержка', a: 'Самостоятельность', b: 'Поддержка' },
  { type: 'behavioral', title: 'Действие и отдых', a: 'Желание действовать', b: 'Потребность в отдыхе' },
  { type: 'value', title: 'Открытость и приватность', a: 'Открытость', b: 'Приватность' },
];

interface AntinomiesViewProps {
  onFocusNodeInUniverse: (nodeId: string) => void;
  onChanged?: () => void;
}

export const AntinomiesView: React.FC<AntinomiesViewProps> = ({ onFocusNodeInUniverse, onChanged }) => {
  const [items, setItems] = useState<UniverseAntinomy[]>([]);
  const [filterType, setFilterType] = useState<AntinomyType | 'all'>('all');
  const [title, setTitle] = useState('');
  const [poleA, setPoleA] = useState('');
  const [poleB, setPoleB] = useState('');
  const [type, setType] = useState<AntinomyType>('internal');
  const [summary, setSummary] = useState('');
  const [contextInput, setContextInput] = useState('');
  const [evidenceInput, setEvidenceInput] = useState('');
  const [timelineNotes, setTimelineNotes] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    const list = await apiRequest<UniverseAntinomy[]>('/api/universe/antinomies');
    setItems(list);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !poleA.trim() || !poleB.trim()) return;
    setErr(null);
    try {
      await apiRequest<UniverseAntinomy>('/api/universe/antinomies', {
        method: 'POST',
        body: JSON.stringify({
          antinomyType: type,
          title: title.trim(),
          poleALabel: poleA.trim(),
          poleBLabel: poleB.trim(),
          summary: summary.trim(),
          contexts: contextInput.split(',').map((s) => s.trim()).filter(Boolean),
          evidence: evidenceInput.split('\n').map((s) => s.trim()).filter(Boolean),
        }),
      });
      setTitle('');
      setPoleA('');
      setPoleB('');
      setSummary('');
      setContextInput('');
      setEvidenceInput('');
      await load();
      onChanged?.();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Не удалось сохранить антиномию.');
    }
  };

  const handleUpdateStatus = async (item: UniverseAntinomy, status: AntinomyStatus) => {
    const note = timelineNotes[item.id] || '';
    await apiRequest(`/api/universe/antinomies/${item.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, timelineNote: note }),
    });
    setTimelineNotes((prev) => ({ ...prev, [item.id]: '' }));
    await load();
    onChanged?.();
  };

  const handleArchive = async (id: string) => {
    await apiRequest(`/api/universe/antinomies/${id}`, { method: 'DELETE' });
    await load();
    onChanged?.();
  };

  const filtered = filterType === 'all' ? items : items.filter((i) => i.antinomyType === filterType);

  return (
    <div className="universe-panel-pad universe-enter">
      <div className="surface-card surface-card--elevated">
        <span className="card-kicker">DEEP ANTINOMIES · Исследование противоречий</span>
        <h2 className="card-heading">Естественные полюса внутреннего мира</h2>
        <p className="muted-text" style={{ marginTop: '0.35rem' }}>
          Противоречия не являются патологией и не требуют обязательного устранения. Они показывают живое напряжение между важными ценностями, контекстами и периодами времени.
        </p>
      </div>

      {err && <div className="ai-rationale-box" style={{ borderLeftColor: 'var(--danger)' }}>{err}</div>}

      <form onSubmit={handleCreate} className="surface-card" style={{ display: 'grid', gap: '0.7rem' }}>
        <span className="card-kicker">Зафиксировать новую антиномию</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
          {PRESET_PAIRS.map((p) => (
            <button
              key={p.title}
              type="button"
              className="universe-pill"
              onClick={() => {
                setType(p.type);
                setTitle(p.title);
                setPoleA(p.a);
                setPoleB(p.b);
              }}
            >
              {p.a} ↔ {p.b}
            </button>
          ))}
        </div>

        <div className="grid-3">
          <input className="field-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Название пары..." />
          <select className="field-select" value={type} onChange={(e) => setType(e.target.value as AntinomyType)}>
            {(Object.keys(ANTINOMY_TYPE_META) as AntinomyType[]).map((k) => (
              <option key={k} value={k}>{ANTINOMY_TYPE_META[k].label} ({ANTINOMY_TYPE_META[k].example})</option>
            ))}
          </select>
          <input className="field-input" value={contextInput} onChange={(e) => setContextInput(e.target.value)} placeholder="Контексты (через запятую)..." />
        </div>
        <div className="grid-2">
          <input className="field-input" value={poleA} onChange={(e) => setPoleA(e.target.value)} placeholder="Полюс A (например: Близость)" />
          <input className="field-input" value={poleB} onChange={(e) => setPoleB(e.target.value)} placeholder="Полюс B (например: Свобода)" />
        </div>
        <textarea className="open-textarea" rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Как ощущается это напряжение? (не обязательно стремиться его разрешить)" />
        <textarea className="open-textarea" rows={2} value={evidenceInput} onChange={(e) => setEvidenceInput(e.target.value)} placeholder="Наблюдения/основания (по одной строке)..." />
        <div>
          <button type="submit" className="btn-accent" disabled={!title.trim() || !poleA.trim() || !poleB.trim()}>
            Создать пару звёзд антиномии
          </button>
        </div>
      </form>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
        <button type="button" className={`universe-pill ${filterType === 'all' ? 'universe-pill--active' : ''}`} onClick={() => setFilterType('all')}>
          Все ({items.length})
        </button>
        {(Object.keys(ANTINOMY_TYPE_META) as AntinomyType[]).map((k) => (
          <button
            key={k}
            type="button"
            className={`universe-pill ${filterType === k ? 'universe-pill--active' : ''}`}
            onClick={() => setFilterType(k)}
          >
            {ANTINOMY_TYPE_META[k].label} ({items.filter((i) => i.antinomyType === k).length})
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="surface-card">
          <p className="muted-text" style={{ margin: 0 }}>В выбранной категории пока нет антиномий. Вы можете добавить любую пару выше.</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '0.85rem' }}>
          {filtered.map((item) => (
            <article key={item.id} className="surface-card" style={{ display: 'grid', gap: '0.65rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                <div>
                  <span className="card-kicker">{ANTINOMY_TYPE_META[item.antinomyType].label} · {item.status}</span>
                  <h3 style={{ fontSize: '1.08rem', fontWeight: 600 }}>{item.title}</h3>
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {item.poleANodeId && (
                    <button type="button" className="universe-pill" onClick={() => onFocusNodeInUniverse(item.poleANodeId!)}>
                      В космос
                    </button>
                  )}
                  <button type="button" className="btn-danger-ghost" onClick={() => void handleArchive(item.id)}>
                    Архив
                  </button>
                </div>
              </div>

              <div className="antinomy-arc">
                <div className="antinomy-pole">
                  <span className="question-hint">Полюс A</span>
                  <strong>{item.poleALabel}</strong>
                </div>
                <span aria-hidden="true" style={{ fontSize: '1.25rem', opacity: 0.75 }}>↔</span>
                <div className="antinomy-pole antinomy-pole--right">
                  <span className="question-hint">Полюс B</span>
                  <strong>{item.poleBLabel}</strong>
                </div>
              </div>

              {item.summary && <p style={{ margin: 0, fontSize: '0.9rem' }}>{item.summary}</p>}
              {item.contexts.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                  {item.contexts.map((c) => (
                    <span key={c} className="universe-pill" style={{ cursor: 'default' }}>{c}</span>
                  ))}
                </div>
              )}

              {item.evidence.length > 0 && (
                <div className="insight-meta-details">
                  <strong>Основания и наблюдения:</strong>
                  <ul style={{ margin: '0.25rem 0 0', paddingInlineStart: '1.1rem' }}>
                    {item.evidence.map((ev, idx) => <li key={idx}>{ev}</li>)}
                  </ul>
                </div>
              )}

              <div className="insight-meta-details">
                <strong>Эволюция и временная линия ({item.timeline.length}):</strong>
                <ul style={{ margin: '0.25rem 0 0.45rem', paddingInlineStart: '1.1rem' }}>
                  {item.timeline.slice(-4).map((t, idx) => (
                    <li key={idx}>{t.at.slice(0, 10)} · {t.state}: {t.note}</li>
                  ))}
                </ul>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                  <input
                    className="field-input"
                    style={{ flex: '1 1 200px' }}
                    value={timelineNotes[item.id] || ''}
                    onChange={(e) => setTimelineNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    placeholder="Как изменилось напряжение?"
                  />
                  <button type="button" className="universe-pill" onClick={() => void handleUpdateStatus(item, 'accepted_tension')}>
                    Принять напряжение
                  </button>
                  <button type="button" className="universe-pill" onClick={() => void handleUpdateStatus(item, 'shifting')}>
                    Меняется
                  </button>
                  <button type="button" className="universe-pill" onClick={() => void handleUpdateStatus(item, 'exploring')}>
                    Исследую
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
