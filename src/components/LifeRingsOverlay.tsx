import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LifeRings3D } from '../webgl/LifeRings3D';
import { apiRequest } from '../utils/api';
import { getHudStrings } from '../utils/i18n';
import { MONO_CHIP_PALETTE, normalizeLifeRingsList, normalizeRingColor } from '../utils/lifeRingsMono';
import {
  LIFE_RING_BUCKET_META as BUCKET_META,
  clearDeletedNoteKey,
  createEmptyBuckets,
  formatBucketsAsNotes,
  mergeServerRingsWithLocalDetailed,
  recordDeletedNoteKey,
  type LifeRingBucketKey,
  type LifeRingItem,
  type LifeRingNote,
  type ServerUniverseNodeLike,
} from '../utils/lifeRingsSync';
import { ConfirmDeleteButton } from './ConfirmDeleteButton';
import { ContextualHint } from './guide/ContextualHint';
import type { GuideHintId } from '../utils/andromedaGuide';

export type { LifeRingBucketKey, LifeRingItem, LifeRingNote };

const DEFAULT_STORAGE_KEY = 'dp:life-rings:v1';

const PRESET_SPHERES: Array<{ name: string; color: string }> = [
  { name: 'Отношения', color: MONO_CHIP_PALETTE[0] },
  { name: 'Учёба', color: MONO_CHIP_PALETTE[1] },
  { name: 'Работа', color: MONO_CHIP_PALETTE[2] },
  { name: 'Здоровье', color: MONO_CHIP_PALETTE[3] },
  { name: 'Семья', color: MONO_CHIP_PALETTE[4] },
  { name: 'Привычки', color: MONO_CHIP_PALETTE[5] },
];

function loadLifeRings(storageKey: string): LifeRingItem[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return normalizeLifeRingsList<LifeRingItem>(parsed);
  } catch {
    return [];
  }
}

function saveLifeRings(storageKey: string, rings: LifeRingItem[]): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(rings));
  } catch {
    // Ignore storage quota issues
  }
}

function loadDeletedServerNodeIds(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(`${storageKey}:deleted`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveDeletedServerNodeIds(storageKey: string, ids: string[]): void {
  try {
    const unique = Array.from(new Set(ids)).slice(-200);
    if (unique.length === 0) localStorage.removeItem(`${storageKey}:deleted`);
    else localStorage.setItem(`${storageKey}:deleted`, JSON.stringify(unique));
  } catch {
    // Ignore storage quota issues
  }
}

interface LifeRingsOverlayProps {
  initialized: boolean;
  storageKey?: string;
  onInitialize: () => void;
  onRingAdded?: () => void;
  guideHintsEnabled?: boolean;
  guideHintsDismissed?: Partial<Record<GuideHintId, boolean>>;
  onDismissGuideHint?: (id: GuideHintId) => void;
}

export const LifeRingsOverlay: React.FC<LifeRingsOverlayProps> = ({
  initialized,
  storageKey = DEFAULT_STORAGE_KEY,
  onInitialize,
  onRingAdded,
  guideHintsEnabled = true,
  guideHintsDismissed,
  onDismissGuideHint,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<LifeRings3D | null>(null);

  const [ringsSlice, setRingsSlice] = useState<{ key: string; items: LifeRingItem[] }>(() => ({
    key: storageKey,
    items: loadLifeRings(storageKey),
  }));
  const rings = ringsSlice.key === storageKey ? ringsSlice.items : loadLifeRings(storageKey);
  const setRings = (updater: React.SetStateAction<LifeRingItem[]>) => {
    setRingsSlice((curr) => {
      const base = curr.key === storageKey ? curr.items : loadLifeRings(storageKey);
      const next = typeof updater === 'function' ? (updater as (p: LifeRingItem[]) => LifeRingItem[])(base) : updater;
      return { key: storageKey, items: next };
    });
  };
  const [showAdd, setShowAdd] = useState(false);
  const [customName, setCustomName] = useState('');
  const [activeRingId, setActiveRingId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [syncNotice, setSyncNotice] = useState<'idle' | 'syncing' | 'synced' | 'merged' | 'local'>('idle');
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 760 : false
  );
  const strings = getHudStrings();

  useEffect(() => {
    const mq = window.matchMedia?.('(max-width: 760px)');
    if (!mq) return;
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    setRingsSlice((curr) => (curr.key === storageKey ? curr : { key: storageKey, items: loadLifeRings(storageKey) }));
    setActiveRingId(null);
    setShowAdd(false);
  }, [storageKey]);

  useEffect(() => {
    if (ringsSlice.key !== storageKey) return;
    saveLifeRings(storageKey, ringsSlice.items);
  }, [storageKey, ringsSlice]);

  const ringsRef = useRef<LifeRingItem[]>(rings);
  ringsRef.current = rings;
  const syncRunIdRef = useRef(0);

  // Cross-device sync: flush pending offline deletes, then hydrate `life-ring` branch nodes safely
  useEffect(() => {
    const runId = ++syncRunIdRef.current;
    let cancelled = false;
    const pullFromServer = async () => {
      setSyncNotice('syncing');
      const pendingDeletes = loadDeletedServerNodeIds(storageKey);
      const stillPending: string[] = [];
      for (const delId of pendingDeletes) {
        try {
          await apiRequest(`/api/universe/nodes/${delId}`, { method: 'DELETE' });
        } catch (err) {
          const status = (err as { status?: number })?.status;
          if (status !== 404) stillPending.push(delId);
        }
      }
      if (cancelled || runId !== syncRunIdRef.current) return;
      if (stillPending.length !== pendingDeletes.length) {
        saveDeletedServerNodeIds(storageKey, stillPending);
      }

      try {
        const res = await apiRequest<{ nodes?: ServerUniverseNodeLike[] }>('/api/universe/graph?includeArchived=false&limit=250');
        if (cancelled || runId !== syncRunIdRef.current) return;
        const nodes = Array.isArray(res?.nodes) ? res.nodes : [];
        const deletedSet = new Set(stillPending);
        const hasServerRings = nodes.some(
          (n) =>
            !deletedSet.has(n.id) &&
            !n.archived &&
            n.nodeKind === 'branch' &&
            Array.isArray(n.tags) &&
            n.tags.includes('life-ring') &&
            Boolean(n.title?.trim())
        );
        const baseNow = loadLifeRings(storageKey);
        const preview = mergeServerRingsWithLocalDetailed(baseNow, nodes, stillPending);
        setRingsSlice((curr) => {
          const base = curr.key === storageKey ? curr.items : loadLifeRings(storageKey);
          return { key: storageKey, items: mergeServerRingsWithLocalDetailed(base, nodes, stillPending).items };
        });
        setSyncNotice(preview.mergedConflicts > 0 ? 'merged' : 'synced');
        if (hasServerRings) {
          onInitialize();
        }
      } catch {
        if (!cancelled && runId === syncRunIdRef.current) setSyncNotice('local');
      }
    };
    void pullFromServer();
    const onOnline = () => void pullFromServer();
    window.addEventListener('online', onOnline);
    return () => {
      cancelled = true;
      window.removeEventListener('online', onOnline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  useEffect(() => {
    if (!mountRef.current || !labelLayerRef.current) return;
    let engine: LifeRings3D | null = null;
    try {
      engine = new LifeRings3D(mountRef.current, labelLayerRef.current, {
        onSelectRing: (id) => {
          setShowAdd(false);
          setActiveRingId(id);
        },
        onContextLostChange: (lost) => setWebglUnavailable(lost),
      });
      engineRef.current = engine;
      setWebglUnavailable(false);
    } catch {
      setWebglUnavailable(true);
    }
    return () => {
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setState(
      initialized,
      rings.map((r, index) => ({ id: r.id, name: r.name, color: r.color, index })),
      activeRingId
    );
  }, [initialized, rings, activeRingId]);

  const activeRing = rings.find((r) => r.id === activeRingId) || null;

  const addRing = (nameRaw: string, color?: string) => {
    const name = nameRaw.trim();
    if (!name) return;
    const existing = rings.find((r) => r.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      setActiveRingId(existing.id);
      setShowAdd(false);
      setCustomName('');
      return;
    }
    const palette = PRESET_SPHERES[rings.length % PRESET_SPHERES.length];
    const nextRing: LifeRingItem = {
      id: `ring-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      color: normalizeRingColor(color || palette.color, rings.length),
      buckets: createEmptyBuckets(),
    };
    setRings((prev) => [...prev, nextRing]);
    setCustomName('');
    setShowAdd(false);
    setActiveRingId(nextRing.id);
    onRingAdded?.();
    try { window.dispatchEvent(new CustomEvent('dp:guide-activity', { detail: { kind: 'sphere', storageKey } })); } catch {}

    void apiRequest<{ id: string }>('/api/universe/nodes', {
      method: 'POST',
      body: JSON.stringify({
        title: nextRing.name,
        nodeKind: 'branch',
        description: `Сфера жизни: ${nextRing.name}`,
        notes: '',
        tags: ['life-ring'],
        visualColor: nextRing.color,
        verificationStatus: 'reported',
      }),
    })
      .then((created) => {
        if (!created?.id) return;
        const liveMatch = ringsRef.current.find((r) => r.id === nextRing.id);
        setRings((prev) =>
          prev.map((r) => (r.id === nextRing.id ? { ...r, serverNodeId: created.id } : r))
        );
        if (liveMatch) {
          const notesStr = formatBucketsAsNotes(liveMatch.buckets);
          if (notesStr) {
            void apiRequest(`/api/universe/nodes/${created.id}`, {
              method: 'PATCH',
              body: JSON.stringify({ notes: notesStr }),
            }).catch(() => setSyncNotice('local'));
          }
        }
        setSyncNotice('synced');
      })
      .catch(() => {
        setSyncNotice('local');
      });
  };

  const removeRing = (ringId: string) => {
    const target = rings.find((r) => r.id === ringId);
    setRings((prev) => prev.filter((r) => r.id !== ringId));
    if (activeRingId === ringId) setActiveRingId(null);
    if (target?.serverNodeId) {
      const nodeId = target.serverNodeId;
      saveDeletedServerNodeIds(storageKey, [...loadDeletedServerNodeIds(storageKey), nodeId]);
      void apiRequest(`/api/universe/nodes/${nodeId}`, { method: 'DELETE' })
        .then(() => {
          saveDeletedServerNodeIds(
            storageKey,
            loadDeletedServerNodeIds(storageKey).filter((id) => id !== nodeId)
          );
        })
        .catch((err) => {
          const status = (err as { status?: number })?.status;
          if (status === 404) {
            saveDeletedServerNodeIds(
              storageKey,
              loadDeletedServerNodeIds(storageKey).filter((id) => id !== nodeId)
            );
          } else {
            setSyncNotice('local');
          }
        });
    }
  };

  const syncRingNotes = (ring: LifeRingItem) => {
    if (!ring.serverNodeId) return;
    void apiRequest(`/api/universe/nodes/${ring.serverNodeId}`, {
      method: 'PATCH',
      body: JSON.stringify({ notes: formatBucketsAsNotes(ring.buckets) }),
    })
      .then(() => setSyncNotice('synced'))
      .catch(() => setSyncNotice('local'));
  };

  const addNote = (ringId: string, bucket: LifeRingBucketKey) => {
    const draftKey = `${ringId}:${bucket}`;
    const text = (drafts[draftKey] || '').trim();
    if (!text) return;
    const note: LifeRingNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      text,
      createdAt: new Date().toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }),
    };
    setRings((prev) =>
      prev.map((r) => {
        if (r.id !== ringId) return r;
        const updated: LifeRingItem = {
          ...r,
          buckets: { ...r.buckets, [bucket]: [note, ...(r.buckets[bucket] || [])] },
          deletedNoteKeys: clearDeletedNoteKey(r.deletedNoteKeys, bucket, text),
        };
        syncRingNotes(updated);
        return updated;
      })
    );
    setDrafts((prev) => ({ ...prev, [draftKey]: '' }));
    try { window.dispatchEvent(new CustomEvent('dp:guide-activity', { detail: { kind: 'entry', storageKey } })); } catch {}
  };

  const removeNote = (ringId: string, bucket: LifeRingBucketKey, noteId: string) => {
    setRings((prev) =>
      prev.map((r) => {
        if (r.id !== ringId) return r;
        const removed = (r.buckets[bucket] || []).find((n) => n.id === noteId);
        const updated: LifeRingItem = {
          ...r,
          buckets: {
            ...r.buckets,
            [bucket]: (r.buckets[bucket] || []).filter((n) => n.id !== noteId),
          },
          deletedNoteKeys: removed
            ? recordDeletedNoteKey(r.deletedNoteKeys, bucket, removed.text)
            : r.deletedNoteKeys,
        };
        syncRingNotes(updated);
        return updated;
      })
    );
  };

  return (
    <div className="lr3d-root" aria-label="3D кольца жизненных сфер">
      {/* True 3D WebGL canvas (zero dust particles) */}
      <div ref={mountRef} className="lr3d-canvas" />
      {/* Projected crisp horizontal 3D->2D planet pills */}
      <div ref={labelLayerRef} className="lr3d-label-layer" />
      {webglUnavailable && (
        <div
          role="status"
          style={{
            position: 'absolute',
            inset: '1.2rem',
            zIndex: 14,
            display: 'grid',
            placeContent: 'center',
            textAlign: 'center',
            gap: '0.35rem',
            background: 'rgba(5, 6, 9, 0.88)',
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: '14px',
            padding: '1.25rem',
            pointerEvents: 'none',
          }}
        >
          <strong style={{ fontSize: '0.92rem' }}>{strings.webglFallbackTitle}</strong>
          <span className="muted-text" style={{ fontSize: '0.8rem' }}>{strings.webglFallbackText}</span>
        </div>
      )}
      {(syncNotice === 'local' || syncNotice === 'syncing' || syncNotice === 'merged') && initialized && (
        <span
          aria-live="polite"
          style={{
            position: 'absolute',
            top: '0.85rem',
            right: '0.9rem',
            zIndex: 12,
            fontFamily: 'var(--font-mono)',
            fontSize: '0.75rem',
            letterSpacing: '0.04em',
            color: 'rgba(255,255,255,0.72)',
            pointerEvents: 'none',
          }}
        >
          {syncNotice === 'syncing'
            ? 'Синхронизация...'
            : syncNotice === 'merged'
              ? 'Заметки объединены'
              : 'Сохранено локально'}
        </span>
      )}

      {/* Subtle contextual hint once initialized but no spheres yet */}
      {initialized && rings.length === 0 && !showAdd && guideHintsEnabled && onDismissGuideHint && !guideHintsDismissed?.empty_universe && (
        <div style={{ position: 'absolute', top: '0.85rem', left: '50%', transform: 'translateX(-50%)', width: 'min(calc(100% - 1.5rem), 430px)', zIndex: 14 }}>
          <ContextualHint
            hintId="empty_universe"
            dismissed={false}
            onDismiss={onDismissGuideHint}
            onAction={() => {
              setShowAdd(true);
              setActiveRingId(null);
            }}
          />
        </div>
      )}

      {/* Initial seed button before first ring */}
      {!initialized && (
        <div className="lr3d-seed-cta">
          <button type="button" className="abs-cta-pill" style={{ marginTop: 0, padding: '0.68rem 1.8rem', minHeight: 44 }} onClick={onInitialize}>
            Создать первую сферу
          </button>
          <span className="obs-mono-label" style={{ opacity: 0.78, fontSize: '0.75rem', textAlign: 'center', maxWidth: 280 }}>
            Вселенная строится из сфер, тем и заметок — начни с первой.
          </span>
        </div>
      )}

      {/* Zoom controls once initialized */}
      {initialized && (
        <div className="lr3d-zoom-controls" aria-label="Масштаб 3D-колец">
          <button type="button" className="lr3d-zoom-btn" onClick={() => engineRef.current?.zoomBy(-3)} title="Приблизить">
            +
          </button>
          <button type="button" className="lr3d-zoom-btn" onClick={() => engineRef.current?.zoomBy(3)} title="Отдалить">
            −
          </button>
          <button type="button" className="lr3d-zoom-btn" onClick={() => engineRef.current?.resetView()} title="Сбросить ракурс">
            ⌖
          </button>
        </div>
      )}

      {/* Bottom ring dock */}
      {initialized && (
        <div className="life-rings-dock">
          {rings.map((ring, idx) => {
            const total =
              ring.buckets.good.length +
              ring.buckets.hard.length +
              ring.buckets.problems.length +
              ring.buckets.improve.length;
            const isSelected = ring.id === activeRingId;
            return (
              <button
                key={ring.id}
                type="button"
                className={`life-rings-chip ${isSelected ? 'life-rings-chip--active' : ''}`}
                onClick={() => {
                  setShowAdd(false);
                  setActiveRingId(isSelected ? null : ring.id);
                }}
              >
                <span className="life-rings-chip-dot" style={{ backgroundColor: ring.color }} />
                <span>Кольцо {idx + 1} · {ring.name}</span>
                {total > 0 && <span className="life-rings-chip-count">{total}</span>}
              </button>
            );
          })}
          <button
            type="button"
            className="life-rings-add-btn"
            onClick={() => {
              setShowAdd((v) => !v);
              setActiveRingId(null);
            }}
          >
            + Добавить сферу
          </button>
        </div>
      )}

      {/* Small gesture hint */}
      {initialized && (
        <div className="lr3d-hint">
          Тяни — крутить 3D · Колёсико — скролл страницы · Ctrl+колёсико — зум
        </div>
      )}

      {/* Add sphere popover (portaled to body on mobile to avoid backdrop-filter/overflow traps) */}
      {initialized && showAdd && (() => {
        const popover = (
          <div className="life-rings-popover" role="dialog" aria-modal="true" aria-label="Добавить сферу на кольцо">
            <div className="life-rings-popover-head">
              <span>Кольцо {rings.length + 1} — что добавить?</span>
              <button type="button" className="life-rings-close" onClick={() => setShowAdd(false)} aria-label="Закрыть">
                ×
              </button>
            </div>
            {guideHintsEnabled && onDismissGuideHint && !guideHintsDismissed?.create_sphere && (
              <div style={{ marginBottom: '0.6rem' }}>
                <ContextualHint
                  hintId="create_sphere"
                  dismissed={false}
                  onDismiss={onDismissGuideHint}
                />
              </div>
            )}
            <div className="life-rings-presets">
              {PRESET_SPHERES.map((preset) => {
                const exists = rings.some((r) => r.name.toLowerCase() === preset.name.toLowerCase());
                return (
                  <button
                    key={preset.name}
                    type="button"
                    className="life-rings-preset-btn"
                    disabled={exists}
                    onClick={() => addRing(preset.name, preset.color)}
                  >
                    <span className="life-rings-chip-dot" style={{ backgroundColor: preset.color }} />
                    {preset.name}
                  </button>
                );
              })}
            </div>
            <form
              className="life-rings-custom-form"
              onSubmit={(e) => {
                e.preventDefault();
                addRing(customName);
              }}
            >
              <input
                type="text"
                className="life-rings-input"
                placeholder="Своя сфера (например, Деньги)..."
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
              />
              <button type="submit" className="life-rings-submit" disabled={!customName.trim()}>
                Добавить
              </button>
            </form>
          </div>
        );
        return isMobile && typeof document !== 'undefined' ? createPortal(popover, document.body) : popover;
      })()}

      {/* Calm folder card for the selected ring (portaled to body on mobile) */}
      {initialized && activeRing && (() => {
        const folder = (
          <div className="life-rings-folder" role="dialog" aria-modal="true" aria-label={`Папка: ${activeRing.name}`}>
            <div className="life-rings-folder-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span className="life-rings-chip-dot" style={{ backgroundColor: activeRing.color }} />
                <strong>
                  Кольцо {rings.findIndex((r) => r.id === activeRing.id) + 1} · {activeRing.name}
                </strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <ConfirmDeleteButton
                  label="Убрать кольцо"
                  ariaLabel={`Убрать кольцо ${activeRing.name} и все заметки`}
                  className="life-rings-delete-ring"
                  onConfirm={() => removeRing(activeRing.id)}
                />
                <button
                  type="button"
                  className="life-rings-close"
                  onClick={() => setActiveRingId(null)}
                  aria-label="Закрыть папку"
                >
                  ×
                </button>
              </div>
            </div>

            {guideHintsEnabled && onDismissGuideHint && (() => {
              const totalNotes =
                (activeRing.buckets.good?.length || 0) +
                (activeRing.buckets.hard?.length || 0) +
                (activeRing.buckets.problems?.length || 0) +
                (activeRing.buckets.improve?.length || 0);
              if (totalNotes > 0) return null;
              if (!guideHintsDismissed?.open_sphere) {
                return (
                  <div style={{ marginBottom: '0.65rem' }}>
                    <ContextualHint hintId="open_sphere" dismissed={false} onDismiss={onDismissGuideHint} />
                  </div>
                );
              }
              if (!guideHintsDismissed?.create_entry) {
                return (
                  <div style={{ marginBottom: '0.65rem' }}>
                    <ContextualHint hintId="create_entry" dismissed={false} onDismiss={onDismissGuideHint} />
                  </div>
                );
              }
              return null;
            })()}
            <div className="life-rings-buckets">
              {BUCKET_META.map((b) => {
                const items = activeRing.buckets[b.key] || [];
                const draftKey = `${activeRing.id}:${b.key}`;
                return (
                  <section key={b.key} className="life-rings-bucket">
                    <div className="life-rings-bucket-title">
                      <span>{b.label}</span>
                      <span className="life-rings-chip-count">{items.length}</span>
                    </div>
                    <div className="life-rings-notes">
                      {items.map((n) => (
                        <div key={n.id} className="life-rings-note">
                          <span className="life-rings-note-text">{n.text}</span>
                          <button
                            type="button"
                            className="life-rings-note-del"
                            onClick={() => removeNote(activeRing.id, b.key, n.id)}
                            aria-label="Удалить заметку"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                    <form
                      className="life-rings-note-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        addNote(activeRing.id, b.key);
                      }}
                    >
                      <input
                        type="text"
                        className="life-rings-input"
                        placeholder={b.placeholder}
                        value={drafts[draftKey] || ''}
                        onChange={(e) => setDrafts((prev) => ({ ...prev, [draftKey]: e.target.value }))}
                      />
                      <button
                        type="submit"
                        className="life-rings-submit"
                        disabled={!(drafts[draftKey] || '').trim()}
                      >
                        +
                      </button>
                    </form>
                  </section>
                );
              })}
            </div>
          </div>
        );
        return isMobile && typeof document !== 'undefined' ? createPortal(folder, document.body) : folder;
      })()}
    </div>
  );
};
