import React, { useCallback, useEffect, useState } from 'react';
import { ADAPTIVE_UI_PRESETS, MEMORY_CATEGORIES_12 } from '../../../shared/v2Types';
import { listLocalOfflineDrafts, removeLocalOfflineDraft, saveLocalOfflineDraft, v2Request } from '../../utils/v2Api';
import { ConfirmDeleteButton } from '../ConfirmDeleteButton';

export const AgentPlatformPanel: React.FC = () => {
  const [sub, setSub] = useState<'agent' | 'knowledge' | 'memory' | 'extensions' | 'offline' | 'ui'>('agent');
  const [tasks, setTasks] = useState<Array<{ id: string; title: string; permissionLevel: number; status: string; actionType: string; targetModule?: string; requiredScope?: string; reversalHint?: string }>>([]);
  const [knowledge, setKnowledge] = useState<Array<{ id: string; type: string; title: string; snippet: string; provenance: string }>>([]);
  const [memories, setMemories] = useState<Array<{ id: string; memoryCategory: string; contentType: string; title: string; aiProcessingConsent: boolean }>>([]);
  const [exts, setExts] = useState<Array<{ id: string; extKey: string; name: string; version: string; enabled: boolean; permissions: string[] }>>([]);
  const [queue, setQueue] = useState<Array<{ id: string; clientOpId: string; entityType: string; status: string; conflictNote: string | null }>>([]);
  const [uiPrefs, setUiPrefs] = useState({ preset: 'calm_minimal', density: 'comfortable', motionMode: 'system', highContrast: false, fontScale: 1 });

  const [inputTitle, setInputTitle] = useState('');
  const [permLevel, setPermLevel] = useState(4);
  const [approvalTokens, setApprovalTokens] = useState<Record<string, string>>({});
  const [searchQ, setSearchQ] = useState('');
  const [memCat, setMemCat] = useState('episodic');
  const [offlineStatus, setOfflineStatus] = useState<'idle' | 'saved_local' | 'syncing' | 'synced' | 'conflict' | 'failed'>('idle');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [ag, kn, mm, ex, off, ui] = await Promise.all([
      v2Request<{ items: typeof tasks }>('/agent/tasks'),
      v2Request<{ items: typeof knowledge }>(`/knowledge/search?q=${encodeURIComponent(searchQ)}`),
      v2Request<{ items: typeof memories }>('/memory'),
      v2Request<{ items: typeof exts }>('/extensions'),
      v2Request<{ items: typeof queue }>('/offline/queue'),
      v2Request<typeof uiPrefs>('/ui-prefs'),
    ]);
    setTasks(ag.items);
    setKnowledge(kn.items);
    setMemories(mm.items);
    setExts(ex.items);
    setQueue(off.items);
    setUiPrefs(ui);
  }, [searchQ]);

  useEffect(() => {
    void load().catch((e) => setErr(e instanceof Error ? e.message : 'Ошибка загрузки данных платформы.'));
  }, [load]);

  const applyUiPrefs = async (next: typeof uiPrefs) => {
    setUiPrefs(next);
    try {
      setErr(null);
      await v2Request('/ui-prefs', { method: 'PUT', body: JSON.stringify(next) });
      document.documentElement.dataset.uiDensity = next.density;
      document.documentElement.dataset.uiMotion = next.motionMode;
      document.documentElement.dataset.highContrast = next.highContrast ? 'true' : 'false';
      document.documentElement.style.fontSize = `${Math.round(next.fontScale * 16)}px`;
      setMsg('Настройки адаптивного интерфейса сохранены.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ошибка сохранения настроек интерфейса.');
    }
  };

  return (
    <div className="stack">
      <nav className="eco-subtabs" aria-label="Разделы платформы">
        <button type="button" className={sub === 'agent' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSub('agent')}>DEEP AGENT (L0–L5)</button>
        <button type="button" className={sub === 'knowledge' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSub('knowledge')}>KNOWLEDGE ENGINE</button>
        <button type="button" className={sub === 'memory' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSub('memory')}>MEMORY 2.0</button>
        <button type="button" className={sub === 'extensions' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSub('extensions')}>EXTENSIONS</button>
        <button type="button" className={sub === 'offline' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSub('offline')}>OFFLINE SYNC</button>
        <button type="button" className={sub === 'ui' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSub('ui')}>ADAPTIVE UI</button>
      </nav>
      {msg && <p className="muted-text">{msg}</p>}
      {err && <p className="muted-text" style={{ color: 'var(--color-danger, #f87171)' }}>{err}</p>}

      {sub === 'agent' && (
        <div className="stack">
          <div className="surface-card stack">
            <span className="card-kicker">Запрос действия Deep Agent (контролируется уровнями L0–L5)</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input className="input" style={{ flex: 1 }} placeholder="Задача (например, создать цель из черновика)" value={inputTitle} onChange={(e) => setInputTitle(e.target.value)} />
              <select className="input" style={{ maxWidth: 120 }} value={permLevel} onChange={(e) => setPermLevel(Number(e.target.value))}>
                {[0, 1, 2, 3, 4, 5].map((l) => <option key={l} value={l}>Level {l}</option>)}
              </select>
              <button type="button" className="btn-primary" onClick={async () => {
                if (!inputTitle.trim()) return;
                try {
                  setErr(null);
                  await v2Request('/agent/tasks', { method: 'POST', body: JSON.stringify({ title: inputTitle.trim(), permissionLevel: permLevel, actionType: 'goal_create' }) });
                  setInputTitle('');
                  await load();
                } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка создания задачи.'); }
              }}>Создать</button>
            </div>
          </div>
          {tasks.length === 0 && <div className="surface-card"><p className="muted-text">Задач Deep Agent пока нет.</p></div>}
          {tasks.map((t) => (
            <div key={t.id} className="surface-card" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <span className="pill">L{t.permissionLevel}</span> <span className="pill">{t.status}</span> <strong>{t.title}</strong>
                <div className="muted-text" style={{ fontSize: 12, marginTop: 4 }}>
                  Действие: {t.actionType} · Цель: {t.targetModule || 'solo'} · Scope: {t.requiredScope || 'solo_draft'} · {t.reversalHint || 'Обратимо локально'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {t.status !== 'approved' && t.status !== 'completed' && t.status !== 'cancelled' && (
                  <button type="button" className="btn-secondary" onClick={async () => {
                    try {
                      setErr(null);
                      const apr = await v2Request<{ approvalId: string }>(`/agent/tasks/${t.id}/approve`, { method: 'POST' });
                      setApprovalTokens((p) => ({ ...p, [t.id]: apr.approvalId }));
                      setMsg(`Одноразовое подтверждение выдано (${apr.approvalId.slice(0, 10)}...).`);
                      await load();
                    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка одобрения.'); }
                  }}>Одобрить</button>
                )}
                {t.status !== 'completed' && t.status !== 'cancelled' && (
                  <>
                    <button type="button" className="btn-secondary" onClick={async () => {
                      try {
                        setErr(null);
                        await v2Request(`/agent/tasks/${t.id}/execute`, { method: 'POST', body: JSON.stringify({ approvalId: approvalTokens[t.id] || '' }) });
                        setMsg('Задача выполнена и подтверждение погашено (одноразовое).');
                        await load();
                      } catch (e) { setErr(e instanceof Error ? e.message : 'Выполнение заблокировано.'); }
                    }}>Выполнить</button>
                    <button type="button" className="btn-secondary" onClick={async () => {
                      try {
                        await v2Request(`/agent/tasks/${t.id}/cancel`, { method: 'POST' });
                        setMsg('Задача отменена, непогашенные токены аннулированы.');
                        await load();
                      } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка отмены.'); }
                    }}>Отменить</button>
                  </>
                )}
                <ConfirmDeleteButton
                  className="btn-secondary"
                  ariaLabel={`Удалить задачу ${t.title}`}
                  label="Удалить"
                  onConfirm={async () => {
                    try {
                      setErr(null);
                      await v2Request(`/agent/tasks/${t.id}`, { method: 'DELETE' });
                      await load();
                    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка удаления задачи.'); }
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {sub === 'knowledge' && (
        <div className="stack">
          <div className="surface-card" style={{ display: 'flex', gap: 8 }}>
            <input className="input" style={{ flex: 1 }} placeholder="Поиск по узлам Astrocortex, Digital Twin, Memory 2.0, сценариям..." value={searchQ} onChange={(e) => setSearchQ(e.target.value)} />
            <button type="button" className="btn-secondary" onClick={() => void load().catch((e) => setErr(e instanceof Error ? e.message : 'Ошибка поиска.'))}>Найти</button>
          </div>
          {knowledge.length === 0 && <div className="surface-card"><p className="muted-text">Совпадений в базе знаний пока нет.</p></div>}
          {knowledge.slice(0, 30).map((k) => (
            <div key={`${k.type}-${k.id}`} className="surface-card">
              <span className="pill">{k.type}</span> <span className="pill">{k.provenance}</span> <strong>{k.title}</strong>
              {k.snippet && <p className="muted-text">{k.snippet}</p>}
            </div>
          ))}
        </div>
      )}

      {sub === 'memory' && (
        <div className="stack">
          <div className="surface-card stack">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select className="input" style={{ maxWidth: 200 }} value={memCat} onChange={(e) => setMemCat(e.target.value)}>
                {MEMORY_CATEGORIES_12.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input className="input" style={{ flex: 1 }} placeholder="Новый элемент памяти (ИИ-обработка выкл. по умолчанию)" value={inputTitle} onChange={(e) => setInputTitle(e.target.value)} />
              <button type="button" className="btn-primary" onClick={async () => {
                if (!inputTitle.trim()) return;
                try {
                  setErr(null);
                  await v2Request('/memory', { method: 'POST', body: JSON.stringify({ memoryCategory: memCat, title: inputTitle.trim(), aiProcessingConsent: false }) });
                  setInputTitle('');
                  await load();
                } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка сохранения в память.'); }
              }}>Сохранить</button>
            </div>
            <label className="muted-text" style={{ fontSize: 12 }}>
              Загрузка файла (JPEG/PNG/WebP/PDF/TXT/MP3/WAV/WebM &le; 10 МБ, шифрование AES-256-GCM, EXIF для фото удаляется, без авто-OCR/ASR/ИИ):{' '}
              <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf,text/plain,audio/mpeg,audio/wav,audio/webm" onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = async () => {
                  try {
                    await v2Request('/memory/upload', {
                      method: 'POST',
                      body: JSON.stringify({ title: file.name, filename: file.name, mimeType: file.type, dataBase64: String(reader.result || ''), memoryCategory: memCat }),
                    });
                    setMsg(`Загружено: ${file.name} (EXIF очищен, ИИ-обработка выключена).`);
                    await load();
                  } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка загрузки медиа.'); }
                };
                reader.readAsDataURL(file);
              }} />
            </label>
          </div>
          {memories.length === 0 && <div className="surface-card"><p className="muted-text">Элементов в Memory 2.0 пока нет.</p></div>}
          {memories.map((m) => (
            <div key={m.id} className="surface-card" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div><span className="pill">{m.memoryCategory}</span> <span className="pill">{m.contentType}</span> <strong>{m.title}</strong></div>
              <ConfirmDeleteButton
                className="btn-secondary"
                ariaLabel={`Удалить ${m.title} из памяти ИИ`}
                label="Удалить из памяти ИИ"
                onConfirm={async () => {
                  try {
                    setErr(null);
                    await v2Request(`/memory/${m.id}`, { method: 'DELETE' });
                    await load();
                  } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка удаления из памяти ИИ.'); }
                }}
              />
            </div>
          ))}
        </div>
      )}

      {sub === 'extensions' && (
        <div className="stack">
          <div className="surface-card">
            <span className="card-kicker">Реестр расширений (принцип минимальных привилегий)</span>
            {exts.length === 0 && <p className="muted-text">Сторонние расширения не зарегистрированы.</p>}
            {exts.map((e) => (
              <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
                <span><strong>{e.name}</strong> v{e.version} ({e.permissions.join(', ') || 'no extra perms'})</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn-secondary" onClick={async () => {
                    try {
                      setErr(null);
                      await v2Request(`/extensions/${e.id}/toggle`, { method: 'PATCH', body: JSON.stringify({ enabled: !e.enabled }) });
                      await load();
                    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка переключения расширения.'); }
                  }}>
                    {e.enabled ? 'Отключить' : 'Включить'}
                  </button>
                  <ConfirmDeleteButton
                    className="btn-secondary"
                    ariaLabel={`Удалить расширение ${e.name}`}
                    label="Удалить"
                    onConfirm={async () => {
                      try {
                        setErr(null);
                        await v2Request(`/extensions/${e.id}`, { method: 'DELETE' });
                        await load();
                      } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Ошибка удаления расширения.'); }
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {sub === 'offline' && (
        <div className="stack">
          <div className="surface-card stack">
            <span className="card-kicker">
              Локальные черновики: {listLocalOfflineDrafts().length} · Серверная очередь: {queue.length} · Статус: {offlineStatus === 'idle' ? 'ожидание' : offlineStatus === 'saved_local' ? 'сохранено локально' : offlineStatus === 'syncing' ? 'синхронизация...' : offlineStatus === 'synced' ? 'синхронизировано' : offlineStatus === 'conflict' ? 'конфликт версий' : 'ошибка синхронизации'}
            </span>
            <p className="muted-text">Фоновая SW-синхронизация и офлайн-ИИ не подключены; конфликты версий никогда не перезаписываются молча.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn-secondary" onClick={() => {
                saveLocalOfflineDraft({ entityType: 'note', baseVersion: 1, payload: { text: `Офлайн-черновик ${new Date().toLocaleTimeString()}` } });
                setOfflineStatus('saved_local');
                setMsg('Локальный офлайн-черновик сохранён.');
                void load();
              }}>Сохранить локальный черновик</button>
              <button type="button" className="btn-secondary" onClick={async () => {
                const drafts = listLocalOfflineDrafts();
                setOfflineStatus('syncing');
                let synced = 0;
                let conflicts = 0;
                for (const d of drafts) {
                  try {
                    await v2Request('/offline/enqueue', { method: 'POST', body: JSON.stringify({ clientOpId: d.clientOpId, entityType: d.entityType, entityId: d.entityId, baseVersion: d.baseVersion, payload: d.payload }) });
                    removeLocalOfflineDraft(d.clientOpId);
                    synced++;
                  } catch {
                    conflicts++;
                  }
                }
                setOfflineStatus(conflicts > 0 ? 'conflict' : drafts.length === 0 ? 'idle' : 'synced');
                setMsg(`Синхронизировано черновиков: ${synced}/${drafts.length}${conflicts ? ` (конфликтов/ошибок: ${conflicts})` : ''}.`);
                await load();
              }}>Синхронизировать черновики</button>
            </div>
          </div>
          {queue.length === 0 && <div className="surface-card"><p className="muted-text">Серверная очередь синхронизации пуста.</p></div>}
          {queue.map((q) => (
            <div key={q.id} className="surface-card" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div><span className="pill">{q.status}</span> <strong>{q.entityType}</strong> · {q.conflictNote || q.clientOpId}</div>
              <div style={{ display: 'flex', gap: 6 }}>
                {q.status === 'conflict' && (
                  <button type="button" className="btn-secondary" onClick={async () => {
                    try {
                      setErr(null);
                      await v2Request(`/offline/resolve/${q.id}`, { method: 'POST', body: JSON.stringify({ resolution: 'keep_server' }) });
                      await load();
                    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка разрешения конфликта.'); }
                  }}>Оставить серверную</button>
                )}
                <ConfirmDeleteButton
                  className="btn-secondary"
                  ariaLabel={`Удалить элемент очереди ${q.entityType}`}
                  label="Удалить"
                  onConfirm={async () => {
                    try {
                      setErr(null);
                      await v2Request(`/offline/queue/${q.id}`, { method: 'DELETE' });
                      await load();
                    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка удаления из очереди.'); }
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {sub === 'ui' && (
        <div className="surface-card stack">
          <span className="card-kicker">Адаптивный интерфейс и доступность</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <select className="input" value={uiPrefs.preset} onChange={(e) => void applyUiPrefs({ ...uiPrefs, preset: e.target.value })}>
              {ADAPTIVE_UI_PRESETS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <select className="input" value={uiPrefs.density} onChange={(e) => void applyUiPrefs({ ...uiPrefs, density: e.target.value })}>
              {['compact', 'comfortable', 'spacious'].map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <select className="input" value={uiPrefs.motionMode} onChange={(e) => void applyUiPrefs({ ...uiPrefs, motionMode: e.target.value })}>
              {['system', 'reduced', 'full'].map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={uiPrefs.highContrast} onChange={(e) => void applyUiPrefs({ ...uiPrefs, highContrast: e.target.checked })} />
              Высокий контраст
            </label>
          </div>
          <label className="muted-text">
            Масштаб шрифта ({Math.round(uiPrefs.fontScale * 100)}%):
            <input type="range" min={0.85} max={1.3} step={0.05} value={uiPrefs.fontScale} onChange={(e) => void applyUiPrefs({ ...uiPrefs, fontScale: Number(e.target.value) })} style={{ marginLeft: 10 }} />
          </label>
        </div>
      )}
    </div>
  );
};
