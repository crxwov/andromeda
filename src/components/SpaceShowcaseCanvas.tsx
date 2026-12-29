import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SpaceShowcase3D,
  type SpaceShowcaseMode,
  type SpaceSoloNode,
} from '../webgl/SpaceShowcase3D';

export type { SpaceShowcaseMode, SpaceSoloNode };

export interface SpaceShowcaseCanvasProps {
  mode: SpaceShowcaseMode;
  height?: number | string;
  paused?: boolean;
  className?: string;
  soloNodes?: SpaceSoloNode[];
  selectedSoloNodeId?: string | null;
  onSelectSoloNode?: (id: string) => void;
  myLabel?: string;
  partnerLabel?: string;
  sharedLabel?: string;
  sharedCount?: number;
  bridgesCount?: number;
  casesCount?: number;
  onSelectZone?: (zone: 'me' | 'shared' | 'partner') => void;
  careAccessOpen?: boolean;
  onToggleCareAccess?: (next: boolean) => void;
  careDisclosureLevel?: 0 | 1 | 2 | 3 | 4;
  onChangeCareDisclosureLevel?: (level: 0 | 1 | 2 | 3 | 4) => void;
  duoLinked?: boolean;
}

const DISCLOSURE_STEPS: Array<{ level: 0 | 1 | 2 | 3 | 4; short: string; title: string }> = [
  { level: 0, short: '0', title: 'Полная приватность' },
  { level: 1, short: '1', title: 'Добровольное сообщение' },
  { level: 2, short: '2', title: 'Согласованное резюме' },
  { level: 3, short: '3', title: 'Совместная работа' },
  { level: 4, short: '4', title: 'Общая история' },
];

const MODE_LABELS: Record<SpaceShowcaseMode, string> = {
  solo: 'SOLO · WORLD TREE',
  duo: 'DUO · TWIN GALAXIES',
  care: 'CARE · PRIVACY BRIDGE',
};

const GLASS_PILL_STYLE: React.CSSProperties = {
  backdropFilter: 'blur(12px)',
  WebkitBackdropFilter: 'blur(12px)',
  background: 'rgba(10, 10, 12, 0.64)',
  border: '1px solid rgba(255, 255, 255, 0.12)',
  color: 'rgba(255, 255, 255, 0.86)',
  fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)',
};

export const SpaceShowcaseCanvas: React.FC<SpaceShowcaseCanvasProps> = ({
  mode,
  height = 440,
  paused = false,
  className,
  soloNodes,
  selectedSoloNodeId,
  onSelectSoloNode,
  myLabel = 'Ты',
  partnerLabel = 'Близкий человек',
  sharedLabel = 'Общие моменты',
  sharedCount,
  bridgesCount,
  casesCount,
  onSelectZone,
  careAccessOpen,
  onToggleCareAccess,
  careDisclosureLevel,
  onChangeCareDisclosureLevel,
  duoLinked = true,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SpaceShowcase3D | null>(null);

  const [webglError, setWebglError] = useState<string | null>(null);
  const [internalPaused, setInternalPaused] = useState(false);
  const [hoveredSoloNode, setHoveredSoloNode] = useState<SpaceSoloNode | null>(null);
  const [internalSelectedSoloId, setInternalSelectedSoloId] = useState<string | null>(null);
  const [internalCareOpen, setInternalCareOpen] = useState(false);
  const [internalDisclosure, setInternalDisclosure] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [activeDuoZone, setActiveDuoZone] = useState<'me' | 'shared' | 'partner' | null>(null);

  const effectivePaused = paused || internalPaused;
  const effectiveDisclosure: 0 | 1 | 2 | 3 | 4 =
    careDisclosureLevel !== undefined ? careDisclosureLevel : internalDisclosure;
  const effectiveCareOpen =
    careAccessOpen !== undefined ? careAccessOpen : effectiveDisclosure > 0 || internalCareOpen;
  const effectiveSelectedSoloId =
    selectedSoloNodeId !== undefined ? selectedSoloNodeId : internalSelectedSoloId;

  // Keep latest callbacks in refs so engine never re-mounts on callback identity changes
  const onSelectSoloRef = useRef(onSelectSoloNode);
  const onSelectZoneRef = useRef(onSelectZone);
  onSelectSoloRef.current = onSelectSoloNode;
  onSelectZoneRef.current = onSelectZone;

  const initialOptionsRef = useRef({
    mode,
    soloNodes,
    selectedSoloNodeId: effectiveSelectedSoloId,
    myLabel,
    partnerLabel,
    sharedLabel,
    sharedCount,
    bridgesCount,
    casesCount,
    careAccessOpen: effectiveCareOpen,
    careDisclosureLevel: effectiveDisclosure,
    duoLinked,
    paused: effectivePaused,
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let engine: SpaceShowcase3D | null = null;
    try {
      engine = new SpaceShowcase3D(
        container,
        labelLayerRef.current,
        initialOptionsRef.current,
        {
          onSelectSoloNode: (id) => {
            setInternalSelectedSoloId(id);
            onSelectSoloRef.current?.(id);
          },
          onHoverSoloNode: (node) => {
            setHoveredSoloNode(node);
          },
          onSelectZone: (zone) => {
            setActiveDuoZone(zone);
            onSelectZoneRef.current?.(zone);
          },
        }
      );
      engineRef.current = engine;
      setWebglError(null);
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL initialization failed');
      return;
    }

    return () => {
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    setHoveredSoloNode(null);
    setActiveDuoZone(null);
    engineRef.current?.setMode(mode);
  }, [mode]);

  useEffect(() => {
    engineRef.current?.setPaused(effectivePaused);
  }, [effectivePaused]);

  useEffect(() => {
    engineRef.current?.setDuoLinked(duoLinked);
  }, [duoLinked]);

  useEffect(() => {
    engineRef.current?.setSoloNodes(soloNodes ?? [], effectiveSelectedSoloId);
  }, [soloNodes, effectiveSelectedSoloId]);

  useEffect(() => {
    engineRef.current?.setSelectedSoloNodeId(effectiveSelectedSoloId ?? null);
  }, [effectiveSelectedSoloId]);

  useEffect(() => {
    engineRef.current?.setDuoMeta({
      myLabel,
      partnerLabel,
      sharedLabel,
      sharedCount,
      bridgesCount,
      casesCount,
    });
  }, [myLabel, partnerLabel, sharedLabel, sharedCount, bridgesCount, casesCount]);

  useEffect(() => {
    engineRef.current?.setCareDisclosureLevel(effectiveDisclosure);
  }, [effectiveDisclosure]);

  const activeSoloNode = useMemo(() => {
    if (mode !== 'solo' || !soloNodes || soloNodes.length === 0) return null;
    if (hoveredSoloNode) return hoveredSoloNode;
    if (effectiveSelectedSoloId) {
      return soloNodes.find((n) => n.id === effectiveSelectedSoloId) ?? null;
    }
    return null;
  }, [mode, soloNodes, hoveredSoloNode, effectiveSelectedSoloId]);

  const handleFocusZone = (zone: 'me' | 'shared' | 'partner') => {
    setActiveDuoZone(zone);
    engineRef.current?.focusZone(zone);
    onSelectZone?.(zone);
  };

  const resolvedHeight = typeof height === 'number' ? `${height}px` : height;

  return (
    <div
      className={className}
      style={{
        position: 'relative',
        width: '100%',
        height: resolvedHeight,
        background: '#030303',
        borderRadius: '18px',
        overflow: 'hidden',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        userSelect: 'none',
      }}
    >
      {/* WebGL Canvas Host */}
      <div
        ref={containerRef}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      />

      {/* Projected 3D->2D DOM Pin Layer */}
      <div
        ref={labelLayerRef}
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          overflow: 'hidden',
          zIndex: 2,
        }}
      />

      {/* Top Controls Row (wraps cleanly on narrow mobile screens) */}
      <div
        style={{
          position: 'absolute',
          top: '12px',
          left: '12px',
          right: '12px',
          zIndex: 4,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            ...GLASS_PILL_STYLE,
            padding: '5px 11px',
            borderRadius: '999px',
            fontSize: '12px',
            letterSpacing: '0.08em',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '7px',
            whiteSpace: 'nowrap',
          }}
        >
          <span
            style={{
              width: '5px',
              height: '5px',
              borderRadius: '999px',
              background: '#ffffff',
              opacity: effectivePaused ? 0.35 : 0.9,
              boxShadow: effectivePaused ? 'none' : '0 0 8px rgba(255,255,255,0.85)',
            }}
          />
          {MODE_LABELS[mode]}
        </div>

        {mode === 'care' && !webglError && (
          <button
            type="button"
            onClick={() => {
              const nextOpen = !effectiveCareOpen;
              const nextLvl: 0 | 1 | 2 | 3 | 4 = nextOpen ? 2 : 0;
              setInternalCareOpen(nextOpen);
              setInternalDisclosure(nextLvl);
              engineRef.current?.setCareDisclosureLevel(nextLvl);
              onToggleCareAccess?.(nextOpen);
              onChangeCareDisclosureLevel?.(nextLvl);
            }}
            style={{
              ...GLASS_PILL_STYLE,
              pointerEvents: 'auto',
              padding: '6px 11px',
              borderRadius: '999px',
              fontSize: '10px',
              letterSpacing: '0.05em',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              borderColor: effectiveCareOpen
                ? 'rgba(255, 255, 255, 0.42)'
                : 'rgba(255, 255, 255, 0.14)',
              background: effectiveCareOpen
                ? 'rgba(28, 28, 32, 0.78)'
                : 'rgba(10, 10, 12, 0.66)',
              transition: 'border-color 180ms ease, background 180ms ease',
            }}
          >
            <span
              style={{
                width: '6px',
                height: '6px',
                borderRadius: '999px',
                background: effectiveCareOpen ? '#ffffff' : 'rgba(255, 255, 255, 0.35)',
                boxShadow: effectiveCareOpen ? '0 0 8px rgba(255,255,255,0.9)' : 'none',
              }}
            />
            {effectiveCareOpen ? 'Доступ открыт — отозвать' : 'Доступ закрыт — открыть'}
          </button>
        )}
      </div>

      {/* Bottom-Left 5-Level Adaptive Disclosure Bar (TZ) */}
      {mode === 'care' && !webglError && (
        <div
          role="group"
          aria-label="Уровень раскрытия данных"
          style={{
            ...GLASS_PILL_STYLE,
            position: 'absolute',
            bottom: '14px',
            left: '14px',
            zIndex: 4,
            padding: '3px',
            borderRadius: '999px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '2px',
            maxWidth: 'calc(100% - 210px)',
            overflowX: 'auto',
          }}
        >
          {DISCLOSURE_STEPS.map((st) => {
            const active = effectiveDisclosure === st.level;
            return (
              <button
                key={st.level}
                type="button"
                title={st.title}
                aria-pressed={active}
                onClick={() => {
                  setInternalDisclosure(st.level);
                  setInternalCareOpen(st.level > 0);
                  engineRef.current?.setCareDisclosureLevel(st.level);
                  onChangeCareDisclosureLevel?.(st.level);
                  onToggleCareAccess?.(st.level > 0);
                }}
                style={{
                  border: 'none',
                  borderRadius: '999px',
                  padding: '5px 9px',
                  fontSize: '10px',
                  letterSpacing: '0.05em',
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  background: active ? 'rgba(255, 255, 255, 0.18)' : 'transparent',
                  color: active ? '#ffffff' : 'rgba(255, 255, 255, 0.62)',
                  transition: 'background 160ms ease, color 160ms ease',
                }}
              >
                УР.{st.short}{active ? ` · ${st.title}` : ''}
              </button>
            );
          })}
        </div>
      )}

      {/* Bottom-Left Solo Story Node Glass Info Pill */}
      {mode === 'solo' && activeSoloNode && !webglError && (
        <div
          style={{
            ...GLASS_PILL_STYLE,
            position: 'absolute',
            bottom: '14px',
            left: '14px',
            zIndex: 4,
            maxWidth: 'min(340px, calc(100% - 210px))',
            padding: '10px 13px',
            borderRadius: '14px',
            pointerEvents: 'auto',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              marginBottom: activeSoloNode.story ? '5px' : 0,
            }}
          >
            <span
              style={{
                fontSize: '12px',
                fontWeight: 600,
                color: '#ffffff',
                letterSpacing: '0.02em',
                fontFamily: 'var(--font-sans, system-ui, sans-serif)',
              }}
            >
              {activeSoloNode.title}
            </span>
            {activeSoloNode.dateLabel && (
              <span
                style={{
                  fontSize: '10px',
                  color: 'rgba(255, 255, 255, 0.52)',
                  letterSpacing: '0.06em',
                  whiteSpace: 'nowrap',
                }}
              >
                {activeSoloNode.dateLabel}
              </span>
            )}
          </div>
          {activeSoloNode.story && (
            <p
              style={{
                margin: 0,
                fontSize: '11.5px',
                lineHeight: 1.45,
                color: 'rgba(255, 255, 255, 0.72)',
                fontFamily: 'var(--font-sans, system-ui, sans-serif)',
                display: '-webkit-box',
                WebkitLineClamp: 3,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {activeSoloNode.story}
            </p>
          )}
        </div>
      )}

      {/* Bottom-Left Duo Zone Focus Pill Bar */}
      {mode === 'duo' && !webglError && (
        <div
          style={{
            ...GLASS_PILL_STYLE,
            position: 'absolute',
            bottom: '14px',
            left: '14px',
            zIndex: 4,
            padding: '3px',
            borderRadius: '999px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '2px',
          }}
        >
          {(
            [
              { id: 'me', label: myLabel },
              { id: 'shared', label: sharedLabel },
              { id: 'partner', label: partnerLabel },
            ] as const
          ).map((item) => {
            const isActive = activeDuoZone === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleFocusZone(item.id)}
                style={{
                  border: 'none',
                  borderRadius: '999px',
                  padding: '5px 10px',
                  fontSize: '10px',
                  letterSpacing: '0.05em',
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                  background: isActive ? 'rgba(255, 255, 255, 0.16)' : 'transparent',
                  color: isActive ? '#ffffff' : 'rgba(255, 255, 255, 0.68)',
                  transition: 'background 160ms ease, color 160ms ease',
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Bottom-Right Controls: Drag Hint + Pause/Start Toggle */}
      {!webglError && (
        <div
          style={{
            position: 'absolute',
            bottom: '14px',
            right: '14px',
            zIndex: 4,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <span
            style={{
              ...GLASS_PILL_STYLE,
              padding: '5px 10px',
              borderRadius: '999px',
              fontSize: '12px',
              letterSpacing: '0.04em',
              color: 'rgba(255, 255, 255, 0.72)',
              pointerEvents: 'none',
            }}
          >
            Тяни, чтобы вращать
          </span>
          <button
            type="button"
            onClick={() => setInternalPaused((p) => !p)}
            style={{
              ...GLASS_PILL_STYLE,
              padding: '5px 11px',
              borderRadius: '999px',
              fontSize: '10px',
              letterSpacing: '0.08em',
              cursor: 'pointer',
              color: effectivePaused ? '#ffffff' : 'rgba(255, 255, 255, 0.78)',
            }}
          >
            {effectivePaused ? 'Старт' : 'Пауза'}
          </button>
        </div>
      )}

      {/* WebGL Error Fallback */}
      {webglError && (
        <div
          role="alert"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 5,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            textAlign: 'center',
            background: '#030303',
            color: 'rgba(255, 255, 255, 0.6)',
            fontFamily: 'var(--font-mono, ui-monospace, monospace)',
            fontSize: '11.5px',
            letterSpacing: '0.14em',
          }}
        >
          WEBGL UNAVAILABLE: {webglError}
        </div>
      )}
    </div>
  );
};

export default SpaceShowcaseCanvas;
