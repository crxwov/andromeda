import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CONSTELLATION_NODES, INITIAL_CONSTELLATION_LINKS } from './catalog';
import type {
  ConstellationLinkData,
  EngineTelemetry,
  QualityProfile,
  ScalePreset,
  StarNodeData,
} from './types';
import { UniverseEngine } from './universeEngine';

const SCALE_ITEMS: Array<{ id: ScalePreset; label: string; keyHint: string }> = [
  { id: 'universe', label: 'A. UNIVERSE', keyHint: '1' },
  { id: 'galaxy', label: 'B. GALAXY', keyHint: '2' },
  { id: 'constellation', label: 'C. CONSTELLATION', keyHint: '3' },
  { id: 'star', label: 'D. STAR', keyHint: '4' },
];

const QUALITY_OPTIONS: QualityProfile[] = ['ULTRA', 'HIGH', 'BALANCED', 'MOBILE', 'REDUCED_MOTION'];

export const StellarProtoApp: React.FC = () => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<UniverseEngine | null>(null);

  const [quality, setQuality] = useState<QualityProfile>(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'REDUCED_MOTION';
    if (window.innerWidth <= 700) return 'MOBILE';
    return 'HIGH';
  });
  const [motionPaused, setMotionPaused] = useState<boolean>(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [linkMode, setLinkMode] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNode, setSelectedNode] = useState<StarNodeData | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{ node: StarNodeData; x: number; y: number } | null>(null);
  const [linkCount, setLinkCount] = useState(INITIAL_CONSTELLATION_LINKS.length);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<EngineTelemetry>({
    fps: 0,
    scale: 'universe',
    cameraDistance: 660,
    quality,
    starCountRendered: 0,
    drawCalls: 0,
    hdrEnabled: false,
    motionPaused: false,
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    try {
      const engine = new UniverseEngine(host, quality, {
        onTelemetry: (t) => setTelemetry(t),
        onSelectNode: (node) => setSelectedNode(node),
        onHoverNode: (node, pos) => {
          if (node && pos) setHoverInfo({ node, x: pos.x, y: pos.y });
          else setHoverInfo(null);
        },
        onLinksChanged: (links: ConstellationLinkData[]) => setLinkCount(links.length),
      });
      engineRef.current = engine;
      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL2 недоступен в текущем браузере.');
    }
    // Mount engine once; runtime updates go through imperative API calls below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return CONSTELLATION_NODES;
    return CONSTELLATION_NODES.filter(
      (n) =>
        n.name.toLowerCase().includes(q) ||
        n.designation.toLowerCase().includes(q) ||
        n.spectralClass.toLowerCase() === q
    );
  }, [searchQuery]);

  const handleScale = (scale: ScalePreset) => {
    engineRef.current?.goToScale(scale);
  };

  const handleQualityChange = (next: QualityProfile) => {
    setQuality(next);
    engineRef.current?.setQuality(next);
    if (next === 'REDUCED_MOTION') {
      setMotionPaused(true);
      engineRef.current?.setMotionPaused(true);
    } else if (motionPaused) {
      setMotionPaused(false);
      engineRef.current?.setMotionPaused(false);
    }
  };

  const handleTogglePause = () => {
    const next = !motionPaused;
    setMotionPaused(next);
    engineRef.current?.setMotionPaused(next);
  };

  const handleToggleLinkMode = () => {
    const next = !linkMode;
    setLinkMode(next);
    engineRef.current?.setLinkMode(next);
  };

  if (webglError) {
    return (
      <div className="stellar-error">
        <div>
          <h2>WebGL2 недоступен</h2>
          <p>{webglError}</p>
          <a className="stellar-pill" href="/?tab=universe" style={{ textDecoration: 'none' }}>
            Вернуться в DEEP UNIVERSE (Canvas 2D)
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="stellar-root">
      <div ref={hostRef} className="stellar-canvas-host" aria-label="Трёхмерный прототип DEEP UNIVERSE" />

      <header className="stellar-hud-top">
        <div className="stellar-brand">
          <span className="stellar-brand-title">DEEP UNIVERSE · 3D PROTOTYPE</span>
          <span className="stellar-brand-sub">Stellarium × Gaia Sky · изолированный стенд (БД не затрагивается)</span>
        </div>

        <div className="stellar-controls">
          <button
            type="button"
            className="stellar-pill"
            data-active={searchOpen}
            onClick={() => setSearchOpen((v) => !v)}
          >
            Поиск / Объекты
          </button>

          <button
            type="button"
            className="stellar-pill"
            data-active={linkMode}
            onClick={handleToggleLinkMode}
            title="В режиме связей выберите последовательно 2 звезды"
          >
            {linkMode ? 'Связь: кликните 2 звезды' : `Связи (${linkCount})`}
          </button>

          <select
            className="stellar-select"
            aria-label="Профиль качества графики"
            value={quality}
            onChange={(e) => handleQualityChange(e.target.value as QualityProfile)}
          >
            {QUALITY_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>

          <button type="button" className="stellar-pill" onClick={handleTogglePause}>
            {motionPaused ? 'Пуск' : 'Пауза'}
          </button>

          <button type="button" className="stellar-pill" onClick={() => handleScale('universe')}>
            Сброс
          </button>

          <a
            className="stellar-pill stellar-back-link"
            href="/?tab=universe"
            style={{ textDecoration: 'none' }}
          >
            К DEEP PROFILE
          </a>
        </div>
      </header>

      {searchOpen && (
        <div className="stellar-search-dropdown" role="listbox" aria-label="Объекты созвездия">
          <input
            type="text"
            className="stellar-select"
            style={{ marginBottom: 4, width: '100%', cursor: 'text' }}
            placeholder="Vega, Rigel, G, demo..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            autoFocus
          />
          {filteredNodes.map((n) => (
            <button
              key={n.id}
              type="button"
              className="stellar-search-item"
              onClick={() => {
                engineRef.current?.flyToNode(n.id, false);
                setSearchOpen(false);
              }}
            >
              <span>{n.name}</span>
              <span style={{ opacity: 0.65 }}>{n.origin === 'real_catalog' ? `${n.spectralClass}` : 'DEMO'}</span>
            </button>
          ))}
        </div>
      )}

      {selectedNode && (
        <aside className="stellar-inspector" aria-label="Инспектор выбранного объекта">
          <span className="stellar-origin-badge" data-origin={selectedNode.origin}>
            {selectedNode.origin === 'real_catalog'
              ? 'real_catalog · астрономия'
              : 'demo_psychological_node · макет'}
          </span>
          <div className="stellar-inspector-title">{selectedNode.name}</div>
          <div className="stellar-inspector-meta">
            <span>Индекс</span>
            <span>{selectedNode.designation}</span>
            <span>Спектр</span>
            <span>{selectedNode.spectralClass} ({selectedNode.temperatureK} K)</span>
            {selectedNode.distanceLy !== undefined && (
              <>
                <span>Расстояние</span>
                <span>{selectedNode.distanceLy} св. лет</span>
              </>
            )}
            <span>Сектор</span>
            <span>{selectedNode.constellationTag}</span>
            {selectedNode.psychTag && (
              <>
                <span>Категория</span>
                <span>{selectedNode.psychTag}</span>
              </>
            )}
          </div>
          <p className="stellar-inspector-desc" style={{ margin: 0 }}>
            {selectedNode.summary}
          </p>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="stellar-pill"
              onClick={() => engineRef.current?.flyToNode(selectedNode.id, true)}
            >
              Приблизить (STAR VIEW)
            </button>
            <button
              type="button"
              className="stellar-pill"
              onClick={() => setSelectedNode(null)}
            >
              Закрыть
            </button>
          </div>
        </aside>
      )}

      {hoverInfo && !selectedNode && (
        <div
          className="stellar-hover-tip"
          style={{ left: Math.min(window.innerWidth - 190, hoverInfo.x + 14), top: Math.max(60, hoverInfo.y - 26) }}
        >
          {hoverInfo.node.name} · {hoverInfo.node.temperatureK} K
        </div>
      )}

      <nav className="stellar-scale-bar" aria-label="Четыре масштаба обзора">
        {SCALE_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className="stellar-pill"
            data-active={telemetry.scale === item.id}
            onClick={() => handleScale(item.id)}
          >
            {item.label} [{item.keyHint}]
          </button>
        ))}
      </nav>

      <div className="stellar-telemetry" aria-label="Телеметрия рендеринга">
        <div>
          {telemetry.fps} FPS · {telemetry.hdrEnabled ? 'HDR HalfFloat' : 'LDR'} · ACES Filmic
        </div>
        <div>
          {telemetry.starCountRendered.toLocaleString('ru-RU')} звёзд · d={telemetry.cameraDistance} · {telemetry.motionPaused ? 'paused' : 'live'}
        </div>
      </div>

      <div className="stellar-legend">
        <div>Круг без рамки: real_catalog (астрономия)</div>
        <div>Голубой ромб: demo_psychological_node</div>
        <div>Мышь: орбита · Shift/ПКМ: сдвиг · Колесо: масштаб</div>
      </div>
    </div>
  );
};
