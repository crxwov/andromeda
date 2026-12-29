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
import { getHudStrings, HUD_THEME_LABELS_RU } from '../utils/i18n';
import { ContextualHint } from './guide/ContextualHint';

interface StudioHudInspectorProps {
  activeScene: HeroSceneIndex;
  focusedNode: HubNodeMeta | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  inspectorHintDismissed?: boolean;
  onDismissInspectorHint?: () => void;
  onSelectScene: (scene: HeroSceneIndex) => void;
  onResetComplete?: () => void;
}

interface SliderSpec {
  key: 'glow' | 'nodeSize' | 'links' | 'rings' | 'lightBeams' | 'orbitSpeed' | 'spread' | 'density';
  labelKey: 'glow' | 'nodeSize' | 'links' | 'rings' | 'lightBeams' | 'orbitSpeed' | 'spread' | 'density';
  min: number;
  max: number;
  step: number;
}

const BASIC_SLIDERS: SliderSpec[] = [
  { key: 'glow', labelKey: 'glow', min: 0, max: 2.2, step: 0.05 },
  { key: 'nodeSize', labelKey: 'nodeSize', min: 0.5, max: 2.2, step: 0.05 },
];

const VISUAL_SLIDERS: SliderSpec[] = [
  { key: 'links', labelKey: 'links', min: 0, max: 2.4, step: 0.05 },
  { key: 'rings', labelKey: 'rings', min: 0, max: 2.4, step: 0.05 },
  { key: 'lightBeams', labelKey: 'lightBeams', min: 0, max: 2.4, step: 0.05 },
  { key: 'orbitSpeed', labelKey: 'orbitSpeed', min: 0, max: 3.0, step: 0.05 },
  { key: 'spread', labelKey: 'spread', min: 0.55, max: 1.75, step: 0.05 },
];

const PERF_SLIDERS: SliderSpec[] = [
  { key: 'density', labelKey: 'density', min: 0.4, max: 1.5, step: 0.05 },
];

const PRESETS: Array<{
  id: 'default' | 'minimal' | 'cinematic' | 'performance';
  labelKey: 'presetDefault' | 'presetMinimal' | 'presetCinematic' | 'presetPerformance';
  patch: Partial<StudioHudConfig>;
}> = [
  {
    id: 'default',
    labelKey: 'presetDefault',
    patch: { glow: 1.0, nodeSize: 1.0, links: 1.0, rings: 1.0, lightBeams: 1.0, orbitSpeed: 1.0, spread: 1.0, density: 1.0, showComets: true, showLabels: true, autoSpin: true },
  },
  {
    id: 'minimal',
    labelKey: 'presetMinimal',
    patch: { glow: 0.45, nodeSize: 0.85, links: 0.65, rings: 0.75, lightBeams: 0.35, orbitSpeed: 0.45, spread: 0.95, density: 0.7, showComets: false, showLabels: false, autoSpin: true },
  },
  {
    id: 'cinematic',
    labelKey: 'presetCinematic',
    patch: { glow: 1.45, nodeSize: 1.2, links: 1.35, rings: 1.3, lightBeams: 1.4, orbitSpeed: 1.15, spread: 1.12, density: 1.35, showComets: true, showLabels: true, autoSpin: true },
  },
  {
    id: 'performance',
    labelKey: 'presetPerformance',
    patch: { glow: 0.35, nodeSize: 0.9, links: 0.55, rings: 0.65, lightBeams: 0.25, orbitSpeed: 0.6, spread: 1.0, density: 0.45, showComets: false, showLabels: false, autoSpin: false },
  },
];

export const StudioHudInspector: React.FC<StudioHudInspectorProps> = ({
  activeScene,
  focusedNode,
  open: controlledOpen,
  onOpenChange,
  inspectorHintDismissed,
  onDismissInspectorHint,
  onSelectScene,
  onResetComplete,
}) => {
  const s = getHudStrings();
  const [config, setConfig] = useState<StudioHudConfig>(() => getHudConfig());
  const [activePreset, setActivePreset] = useState<string>('default');
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);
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
    window.setTimeout(() => {
      triggerHudRegrow();
    }, 30);
  };

  const renderSliderRow = (spec: SliderSpec) => {
    const val = config[spec.key];
    const id = `hud-slider-${spec.key}`;
    return (
      <div className="obs-hud-slider-row" key={spec.key}>
        <div className="obs-hud-slider-meta">
          <label htmlFor={id}>{s[spec.labelKey]}</label>
          <span>{val.toFixed(2)}</span>
        </div>
        <input
          id={id}
          type="range"
          className="obs-hud-range"
          min={spec.min}
          max={spec.max}
          step={spec.step}
          value={val}
          aria-valuetext={val.toFixed(2)}
          style={
            {
              '--attr-min': spec.min,
              '--attr-max': spec.max,
              '--control-value': val,
            } as React.CSSProperties
          }
          onChange={(e) => {
            setActivePreset('custom');
            updateHudConfig({ [spec.key]: parseFloat(e.target.value) });
          }}
        />
      </div>
    );
  };

  if (!open) {
    return (
      <button
        type="button"
        className="obs-hud-toggle"
        onClick={() => setOpen(true)}
        aria-expanded={false}
        aria-label={s.toggleAria}
      >
        <span className="obs-hud-toggle-dot" aria-hidden="true" />
        <span>{s.toggleLabel}</span>
      </button>
    );
  }

  return (
    <aside className="obs-hud-inspector" aria-label={s.title}>
      <div className="obs-hud-head">
        <div className="obs-hud-title-group">
          <span className="obs-hud-title-dot" aria-hidden="true" />
          <span className="obs-hud-title">{s.title}</span>
        </div>
        <button
          type="button"
          className="obs-hud-close"
          onClick={() => setOpen(false)}
          aria-expanded={true}
          aria-label={s.closeAria}
        >
          —
        </button>
      </div>

      {/* PRESETS */}
      {onDismissInspectorHint && !inspectorHintDismissed && (
        <div style={{ marginBottom: '0.55rem' }}>
          <ContextualHint
            hintId="inspector_intro"
            dismissed={false}
            onDismiss={() => onDismissInspectorHint()}
          />
        </div>
      )}
      <div className="obs-hud-section">
        <div className="obs-hud-section-label">{s.groupPresets}</div>
        <div className="obs-hud-themes" role="group" aria-label={s.groupPresets}>
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`obs-hud-theme-btn${activePreset === p.id ? ' is-active' : ''}`}
              aria-pressed={activePreset === p.id}
              onClick={() => {
                setActivePreset(p.id);
                updateHudConfig(p.patch);
              }}
            >
              <span>{s[p.labelKey]}</span>
            </button>
          ))}
        </div>
      </div>

      {/* BASIC */}
      <div className="obs-hud-section">
        <div className="obs-hud-section-label">{s.groupBasic} · {s.themeLabel}</div>
        <div className="obs-hud-themes" role="group" aria-label={s.themeLabel}>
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
                <span className="obs-hud-swatch" style={{ background: t.swatch }} aria-hidden="true" />
                <span>{HUD_THEME_LABELS_RU[id] || t.label}</span>
              </button>
            );
          })}
        </div>
        <div className="obs-hud-sliders" style={{ marginTop: '0.5rem' }}>
          {BASIC_SLIDERS.map(renderSliderRow)}
        </div>
      </div>

      {/* VISUALIZATION & PERFORMANCE (collapsed by default for calm UX) */}
      <div className="obs-hud-section">
        <button
          type="button"
          className="obs-hud-action-btn"
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced((v) => !v)}
          style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}
        >
          <span>{showAdvanced ? 'Скрыть расширенные' : 'Расширенные настройки'}</span>
          <span aria-hidden="true">{showAdvanced ? '−' : '+'}</span>
        </button>
      </div>

      {showAdvanced && (
        <>
          <div className="obs-hud-section">
            <div className="obs-hud-section-label">{s.groupVisual}</div>
            <p className="obs-hud-slider-meta" style={{ margin: '0 0 0.45rem', opacity: 0.72, fontSize: '0.75rem', lineHeight: 1.35 }}>
              Тонкая настройка линий, колец и скорости вращения 3D-сцены.
            </p>
            <div className="obs-hud-sliders">{VISUAL_SLIDERS.map(renderSliderRow)}</div>
          </div>

          <div className="obs-hud-section">
            <div className="obs-hud-section-label">{s.groupPerf}</div>
            <p className="obs-hud-slider-meta" style={{ margin: '0 0 0.45rem', opacity: 0.72, fontSize: '0.75rem', lineHeight: 1.35 }}>
              Уменьши плотность, если устройство греется или тормозит.
            </p>
            <div className="obs-hud-sliders">{PERF_SLIDERS.map(renderSliderRow)}</div>
          </div>

          <div className="obs-hud-section">
            <div className="obs-hud-section-label">{s.groupExtra}</div>
            <div className="obs-hud-toggles">
              <button
                type="button"
                className={`obs-hud-chip-btn${config.showComets ? ' is-active' : ''}`}
                aria-pressed={config.showComets}
                onClick={() => updateHudConfig({ showComets: !config.showComets })}
              >
                {s.showComets}
              </button>
              <button
                type="button"
                className={`obs-hud-chip-btn${config.showLabels ? ' is-active' : ''}`}
                aria-pressed={config.showLabels}
                onClick={() => updateHudConfig({ showLabels: !config.showLabels })}
              >
                {s.showLabels}
              </button>
              <button
                type="button"
                className={`obs-hud-chip-btn${config.autoSpin ? ' is-active' : ''}`}
                aria-pressed={config.autoSpin}
                onClick={() => updateHudConfig({ autoSpin: !config.autoSpin })}
              >
                {s.autoSpin}
              </button>
            </div>
          </div>
        </>
      )}

      {/* ACTIONS */}
      <div className="obs-hud-actions">
        <button
          type="button"
          className={`obs-hud-action-btn${focusedNode ? ' is-highlight' : ''}`}
          onClick={handleResetView}
        >
          {s.resetView}
        </button>
        <button type="button" className="obs-hud-action-btn" onClick={handleRegrow}>
          {s.regrow}
        </button>
      </div>

      {focusedNode && (
        <div className="obs-hud-focus-readout" aria-live="polite">
          <span>{s.focusPrefix}: {focusedNode.code}</span>
          <span>{focusedNode.label}</span>
        </div>
      )}
    </aside>
  );
};

export default StudioHudInspector;
