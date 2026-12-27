import React, { useEffect, useState } from 'react';
import {
  getHudConfig,
  subscribeHudConfig,
  triggerHudRegrow,
  triggerHudResetView,
  updateHudConfig,
} from '../webgl/hudStore';
import {
  HUD_THEMES,
  HUD_THEME_ORDER,
  resolveThemePalette,
  type HeroSceneIndex,
  type HubNodeMeta,
  type StudioHudConfig,
} from '../webgl/types';

interface StudioHudInspectorProps {
  activeScene: HeroSceneIndex;
  focusedNode: HubNodeMeta | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSelectScene: (scene: HeroSceneIndex) => void;
  onResetComplete?: () => void;
}

interface SliderSpec {
  key: 'glow' | 'nodeSize' | 'links' | 'rings' | 'lightBeams' | 'orbitSpeed' | 'spread';
  label: string;
  min: number;
  max: number;
  step: number;
}

const SLIDERS: SliderSpec[] = [
  { key: 'glow', label: 'Glow / Bloom', min: 0, max: 2.2, step: 0.05 },
  { key: 'nodeSize', label: 'Node Size', min: 0.5, max: 2.2, step: 0.05 },
  { key: 'links', label: 'Links', min: 0, max: 2.4, step: 0.05 },
  { key: 'rings', label: 'Rings', min: 0, max: 2.4, step: 0.05 },
  { key: 'lightBeams', label: 'Light Beams', min: 0, max: 2.4, step: 0.05 },
  { key: 'orbitSpeed', label: 'Orbit Speed', min: 0, max: 3.0, step: 0.05 },
  { key: 'spread', label: 'Spread', min: 0.55, max: 1.75, step: 0.05 },
];

export const StudioHudInspector: React.FC<StudioHudInspectorProps> = ({
  activeScene,
  focusedNode,
  open: controlledOpen,
  onOpenChange,
  onSelectScene,
  onResetComplete,
}) => {
  const [config, setConfig] = useState<StudioHudConfig>(() => getHudConfig());
  const [internalOpen, setInternalOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1220 : false
  );
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    const unsub = subscribeHudConfig(setConfig);
    return unsub;
  }, []);

  // Sync CSS accent variables on root for seamless studio cohesion site-wide
  useEffect(() => {
    const theme = resolveThemePalette(config);
    const root = document.documentElement.style;
    root.setProperty('--studio-accent', theme.cssAccent);
    root.setProperty('--studio-accent-soft', theme.cssAccentSoft);
    root.setProperty('--accent', theme.cssAccent);
    root.setProperty('--accent-soft', theme.cssAccentSoft);
    root.setProperty('--obs-amber', theme.cssAccent);
  }, [config.theme, config.customAccent]);

  const handleResetView = () => {
    triggerHudResetView();
    onResetComplete?.();
  };

  const handleRegrow = () => {
    if (activeScene !== 3) {
      onSelectScene(3);
    }
    // Slight delay allows scene switch to begin before growth sweep
    window.setTimeout(() => {
      triggerHudRegrow();
    }, 30);
  };

  if (!open) {
    return (
      <button
        type="button"
        className="obs-hud-toggle"
        onClick={() => setOpen(true)}
        aria-expanded={false}
        aria-label="Open Studio HUD Inspector"
      >
        <span className="obs-hud-toggle-dot" aria-hidden="true" />
        <span>HUD</span>
      </button>
    );
  }

  return (
    <aside
      className="obs-hud-inspector"
      aria-label="Studio 3D Inspector"
    >
      <div className="obs-hud-head">
        <div className="obs-hud-title-group">
          <span className="obs-hud-title-dot" aria-hidden="true" />
          <span className="obs-hud-title">INSPECTOR</span>
        </div>
        <button
          type="button"
          className="obs-hud-close"
          onClick={() => setOpen(false)}
          aria-expanded={true}
          aria-label="Collapse Studio HUD Inspector"
        >
          —
        </button>
      </div>

      {/* THEME */}
      <div className="obs-hud-section">
        <div className="obs-hud-section-label">THEME</div>
        <div className="obs-hud-themes" role="group" aria-label="Color theme">
          {HUD_THEME_ORDER.map((id) => {
            const t = HUD_THEMES[id];
            const active = config.theme === id;
            return (
              <button
                key={id}
                type="button"
                className={`obs-hud-theme-btn${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => updateHudConfig({ theme: id, customAccent: null })}
              >
                <span
                  className="obs-hud-swatch"
                  style={{ background: t.swatch }}
                  aria-hidden="true"
                />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* CUSTOMIZE SLIDERS */}
      <div className="obs-hud-section">
        <div className="obs-hud-section-label">CUSTOMIZE</div>
        <div className="obs-hud-sliders">
          {SLIDERS.map((s) => {
            const val = config[s.key];
            const id = `hud-slider-${s.key}`;
            return (
              <div className="obs-hud-slider-row" key={s.key}>
                <div className="obs-hud-slider-meta">
                  <label htmlFor={id}>{s.label}</label>
                  <span>{val.toFixed(2)}</span>
                </div>
                <input
                  id={id}
                  type="range"
                  className="obs-hud-range"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  value={val}
                  aria-valuetext={val.toFixed(2)}
                  style={
                    {
                      '--attr-min': s.min,
                      '--attr-max': s.max,
                      '--control-value': val,
                    } as React.CSSProperties
                  }
                  onChange={(e) => {
                    updateHudConfig({ [s.key]: parseFloat(e.target.value) });
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* SHOW TOGGLES */}
      <div className="obs-hud-section">
        <div className="obs-hud-section-label">SHOW</div>
        <div className="obs-hud-toggles">
          <button
            type="button"
            className={`obs-hud-chip-btn${config.showComets ? ' is-active' : ''}`}
            aria-pressed={config.showComets}
            onClick={() => updateHudConfig({ showComets: !config.showComets })}
          >
            Comets
          </button>
          <button
            type="button"
            className={`obs-hud-chip-btn${config.showLabels ? ' is-active' : ''}`}
            aria-pressed={config.showLabels}
            onClick={() => updateHudConfig({ showLabels: !config.showLabels })}
          >
            Labels
          </button>
          <button
            type="button"
            className={`obs-hud-chip-btn${config.autoSpin ? ' is-active' : ''}`}
            aria-pressed={config.autoSpin}
            onClick={() => updateHudConfig({ autoSpin: !config.autoSpin })}
          >
            Auto Spin
          </button>
        </div>
      </div>

      {/* ACTIONS */}
      <div className="obs-hud-actions">
        <button
          type="button"
          className={`obs-hud-action-btn${focusedNode ? ' is-highlight' : ''}`}
          onClick={handleResetView}
        >
          Reset View
        </button>
        <button
          type="button"
          className="obs-hud-action-btn"
          onClick={handleRegrow}
        >
          Regrow
        </button>
      </div>

      {focusedNode && (
        <div className="obs-hud-focus-readout" aria-live="polite">
          <span>FOCUS: {focusedNode.code}</span>
          <span>{focusedNode.label}</span>
        </div>
      )}
    </aside>
  );
};

export default StudioHudInspector;
