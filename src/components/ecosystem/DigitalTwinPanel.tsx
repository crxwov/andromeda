import React, { useCallback, useEffect, useState } from 'react';
import {
  DIGITAL_TWIN_MODELS_17,
  DT_STATE_CLASSES,
  DT_VERIFICATION_STATUSES,
  type DigitalTwinDimensionRecord,
} from '../../../shared/v2Types';
import { v2Request } from '../../utils/v2Api';
import { ConfirmDeleteButton } from '../ConfirmDeleteButton';

interface TwinResponse {
  settings: { updatesFrozen: boolean; hiddenModels: string[] };
  dimensions: DigitalTwinDimensionRecord[];
  snapshots: Array<{ id: string; label: string; sha256: string; createdAt: string }>;
  disclaimer: string;
}

export const DigitalTwinPanel: React.FC = () => {
  const [data, setData] = useState<TwinResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [modelKey, setModelKey] = useState<string>('values');
  const [stateClass, setStateClass] = useState<string>('emerging_tendency');
  const [verificationStatus, setVerificationStatus] = useState<string>('USER_REPORTED');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [support, setSupport] = useState('');
  const [contra, setContra] = useState('');
  const [alt, setAlt] = useState('');
  const [snapLabel, setSnapLabel] = useState('');
  const [diffText, setDiffText] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await v2Request<TwinResponse>('/twin?includeHidden=false'));
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ошибка загрузки Digital Twin.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await v2Request('/twin/dimensions', {
        method: 'POST',
        body: JSON.stringify({
          modelKey,
          stateClass,
          verificationStatus,
          title: title.trim(),
          summary: summary.trim(),
          supportingEvidence: support.split('\n').map((s) => s.trim()).filter(Boolean),
          contradictingEvidence: contra.split('\n').map((s) => s.trim()).filter(Boolean),
          alternativeExplanations: alt.split('\n').map((s) => s.trim()).filter(Boolean),
        }),
      });
      setTitle('');
      setSummary('');
      setSupport('');
      setContra('');
      setAlt('');
      setMsg('Запись модели добавлена.');
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ошибка создания.');
    }
  };

  const toggleFreeze = async () => {
    if (!data) return;
    try {
      setErr(null);
      await v2Request('/twin/settings', {
        method: 'PUT',
        body: JSON.stringify({ updatesFrozen: !data.settings.updatesFrozen }),
      });
      setMsg(!data.settings.updatesFrozen ? 'Обновления заморожены.' : 'Обновления разморожены.');
      await load();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка обновления настроек.'); }
  };

  const runAction = async (id: string, action: 'confirm' | 'reject' | 'hide') => {
    try {
      await v2Request(`/twin/dimensions/${id}`, { method: 'PATCH', body: JSON.stringify({ action }) });
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ошибка действия.');
    }
  };

  const removeItem = async (id: string) => {
    try {
      setErr(null);
      await v2Request(`/twin/dimensions/${id}`, { method: 'DELETE' });
      await load();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка удаления записи Digital Twin.'); }
  };

  const createSnapshot = async () => {
    const out = await v2Request<{ sha256: string }>('/twin/snapshots', {
      method: 'POST',
      body: JSON.stringify({ label: snapLabel.trim() || undefined }),
    });
    setSnapLabel('');
    setMsg(`Снимок создан (SHA-256: ${out.sha256.slice(0, 12)}...).`);
    await load();
  };

  const compareLatest = async (snapId: string) => {
    const res = await v2Request<{ added: unknown[]; removed: unknown[]; changed: unknown[] }>(`/twin/compare?from=${snapId}`);
    setDiffText(`Добавлено: ${res.added.length}, удалено: ${res.removed.length}, изменено: ${res.changed.length}.`);
  };

  const handleExport = async () => {
    const out = await v2Request<Record<string, unknown>>('/twin/export');
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deep-digital-twin-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="stack">
      <div className="surface-card">
        <div className="section-row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <span className="card-kicker">DEEP DIGITAL TWIN · 17 МОДЕЛЕЙ</span>
            <h2>Пересматриваемая модель личности</h2>
            <p className="muted-text">{data?.disclaimer}</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn-secondary" onClick={toggleFreeze}>
              {data?.settings.updatesFrozen ? 'Разморозить обновления' : 'Заморозить обновления'}
            </button>
            <button type="button" className="btn-secondary" onClick={handleExport}>
              Экспорт JSON (SHA-256)
            </button>
          </div>
        </div>
        {err && <p className="muted-text" style={{ color: 'var(--color-danger, #f87171)' }}>{err}</p>}
        {msg && <p className="muted-text">{msg}</p>}

        <form onSubmit={handleCreate} className="stack" style={{ marginTop: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <select className="input" value={modelKey} onChange={(e) => setModelKey(e.target.value)} aria-label="Модель Digital Twin">
              {DIGITAL_TWIN_MODELS_17.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <select className="input" value={stateClass} onChange={(e) => setStateClass(e.target.value)} aria-label="Класс состояния">
              {DT_STATE_CLASSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select className="input" value={verificationStatus} onChange={(e) => setVerificationStatus(e.target.value)} aria-label="Статус проверки">
              {DT_VERIFICATION_STATUSES.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>
          <input className="input" placeholder="Заголовок характеристики или гипотезы" value={title} onChange={(e) => setTitle(e.target.value)} required />
          <textarea className="input" rows={2} placeholder="Описание, контекст и неопределённость" value={summary} onChange={(e) => setSummary(e.target.value)} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <textarea className="input" rows={2} placeholder="Подтверждающие факты (по строке)" value={support} onChange={(e) => setSupport(e.target.value)} />
            <textarea className="input" rows={2} placeholder="Противоречащие факты (по строке)" value={contra} onChange={(e) => setContra(e.target.value)} />
            <textarea className="input" rows={2} placeholder="Альтернативные объяснения (по строке)" value={alt} onChange={(e) => setAlt(e.target.value)} />
          </div>
          <button type="submit" className="btn-primary" style={{ alignSelf: 'flex-start' }}>Сохранить в модель</button>
        </form>
      </div>

      <div className="surface-card">
        <span className="card-kicker">Снимки периодов и сравнение</span>
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <input className="input" style={{ maxWidth: 260 }} placeholder="Название снимка" value={snapLabel} onChange={(e) => setSnapLabel(e.target.value)} />
          <button type="button" className="btn-secondary" onClick={createSnapshot}>Создать снимок</button>
        </div>
        {diffText && <p className="muted-text" style={{ marginTop: 8 }}>{diffText}</p>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          {(data?.snapshots || []).map((s) => (
            <button key={s.id} type="button" className="pill" onClick={() => compareLatest(s.id)}>
              Сравнить с «{s.label}»
            </button>
          ))}
        </div>
      </div>

      <div className="stack">
        {(data?.dimensions || []).map((d) => (
          <div key={d.id} className="surface-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <span className="pill">{d.modelKey}</span>{' '}
                <span className="pill">{d.stateClass}</span>{' '}
                <span className="pill">{d.verificationStatus}</span>
                <h4 style={{ marginTop: 8 }}>{d.title}</h4>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" className="btn-secondary" onClick={() => runAction(d.id, 'confirm')}>Подтвердить</button>
                <button type="button" className="btn-secondary" onClick={() => runAction(d.id, 'reject')}>Оспорить</button>
                <button type="button" className="btn-secondary" onClick={() => runAction(d.id, 'hide')}>Скрыть</button>
                <ConfirmDeleteButton className="btn-secondary" ariaLabel={`Удалить запись модели ${d.title}`} label="Удалить" onConfirm={() => removeItem(d.id)} />
              </div>
            </div>
            {d.summary && <p className="muted-text" style={{ marginTop: 6 }}>{d.summary}</p>}
            <p className="muted-text" style={{ fontSize: 12, marginTop: 6 }}>
              За: {d.supportingEvidence.length} · Против: {d.contradictingEvidence.length} · Альтернативы: {d.alternativeExplanations.length} · Источник: {d.provenance} · v{d.version}
            </p>
          </div>
        ))}
        {data && data.dimensions.length === 0 && <p className="muted-text">Записей Digital Twin пока нет.</p>}
      </div>
    </div>
  );
};
