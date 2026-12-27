export type HeroSceneIndex = 0 | 1 | 2 | 3;

export type HudThemeId = 'obsidian' | 'frost' | 'aurora' | 'ember';

export interface HudThemePalette {
  id: HudThemeId;
  label: string;
  swatch: string;
  background: number;
  fog: number;
  core: [number, number, number];
  primary: [number, number, number];
  secondary: [number, number, number];
  accent: [number, number, number];
  frost: [number, number, number];
  beam: [number, number, number];
  bloomBias: number;
  cssAccent: string;
  cssAccentSoft: string;
}

export const HUD_THEMES: Record<HudThemeId, HudThemePalette> = {
  obsidian: {
    id: 'obsidian',
    label: 'Obsidian Pure',
    swatch: '#f5f5f5',
    background: 0x030303,
    fog: 0x030303,
    core: [1.0, 1.0, 1.0],
    primary: [0.92, 0.93, 0.95],
    secondary: [0.62, 0.64, 0.68],
    accent: [1.0, 1.0, 1.0],
    frost: [0.94, 0.96, 1.0],
    beam: [1.0, 1.0, 1.0],
    bloomBias: 1.0,
    cssAccent: '#ffffff',
    cssAccentSoft: 'rgba(255, 255, 255, 0.14)',
  },
  frost: {
    id: 'frost',
    label: 'Frost',
    swatch: '#b8e0f5',
    background: 0x020407,
    fog: 0x020407,
    core: [0.96, 0.99, 1.0],
    primary: [0.76, 0.89, 0.98],
    secondary: [0.38, 0.56, 0.72],
    accent: [0.85, 0.96, 1.0],
    frost: [0.78, 0.93, 1.0],
    beam: [0.84, 0.95, 1.0],
    bloomBias: 1.08,
    cssAccent: '#ccebff',
    cssAccentSoft: 'rgba(184, 224, 245, 0.16)',
  },
  aurora: {
    id: 'aurora',
    label: 'Aurora',
    swatch: '#6ef2d6',
    background: 0x020405,
    fog: 0x020405,
    core: [0.94, 1.0, 0.98],
    primary: [0.42, 0.94, 0.84],
    secondary: [0.46, 0.58, 0.96],
    accent: [0.72, 0.56, 0.98],
    frost: [0.58, 0.96, 0.92],
    beam: [0.68, 0.98, 0.9],
    bloomBias: 1.12,
    cssAccent: '#6ef2d6',
    cssAccentSoft: 'rgba(110, 242, 214, 0.16)',
  },
  ember: {
    id: 'ember',
    label: 'Ember',
    swatch: '#f2a65a',
    background: 0x050302,
    fog: 0x050302,
    core: [1.0, 0.96, 0.88],
    primary: [0.96, 0.72, 0.42],
    secondary: [0.78, 0.36, 0.2],
    accent: [1.0, 0.84, 0.54],
    frost: [1.0, 0.88, 0.68],
    beam: [1.0, 0.88, 0.66],
    bloomBias: 1.1,
    cssAccent: '#f2a65a',
    cssAccentSoft: 'rgba(242, 166, 90, 0.16)',
  },
};

export const HUD_THEME_ORDER: HudThemeId[] = ['obsidian', 'frost', 'aurora', 'ember'];

export interface StudioHudConfig {
  theme: HudThemeId;
  customAccent: string | null; // optional user hex override (e.g. '#7ce0ff')
  density: number;             // 0.4 .. 1.5 particle density multiplier
  glow: number;                // 0.0 .. 2.4
  nodeSize: number;            // 0.5 .. 2.2
  links: number;               // 0.0 .. 2.5
  rings: number;               // 0.0 .. 2.5
  lightBeams: number;          // 0.0 .. 2.5
  orbitSpeed: number;          // 0.0 .. 3.0
  spread: number;              // 0.55 .. 1.8
  showComets: boolean;
  showLabels: boolean;
  autoSpin: boolean;
}

export const DEFAULT_HUD_CONFIG: StudioHudConfig = {
  theme: 'obsidian',
  customAccent: null,
  density: 1.0,
  glow: 1.2,
  nodeSize: 1.0,
  links: 1.0,
  rings: 1.0,
  lightBeams: 1.25,
  orbitSpeed: 1.0,
  spread: 1.0,
  showComets: true,
  showLabels: true,
  autoSpin: true,
};

function parseHexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function resolveThemePalette(cfg: StudioHudConfig): HudThemePalette {
  const base = HUD_THEMES[cfg.theme] || HUD_THEMES.obsidian;
  const accentHex = cfg.customAccent;
  if (!accentHex) return base;
  const rgb = parseHexToRgb(accentHex);
  if (!rgb) return base;
  const r255 = Math.round(rgb[0] * 255);
  const g255 = Math.round(rgb[1] * 255);
  const b255 = Math.round(rgb[2] * 255);
  return {
    ...base,
    core: mixRgb(rgb, [1, 1, 1], 0.72),
    primary: mixRgb(rgb, [1, 1, 1], 0.34),
    secondary: mixRgb(rgb, [0.18, 0.2, 0.24], 0.48),
    accent: rgb,
    frost: mixRgb(rgb, [0.95, 0.98, 1.0], 0.48),
    beam: mixRgb(rgb, [1, 1, 1], 0.42),
    cssAccent: accentHex.startsWith('#') ? accentHex : `#${accentHex}`,
    cssAccentSoft: `rgba(${r255}, ${g255}, ${b255}, 0.2)`,
  };
}

export interface HubNodeMeta {
  id: string;
  label: string;
  code: string;
  particleIndex: number;
  scene: HeroSceneIndex;
  neighbors: number[]; // indices into the scene's hub array
  tier: 'core' | 'primary' | 'outer';
  externalId?: string;
}

export interface ExternalHubLabel {
  id: string;
  code: string;
  label: string;
}

export interface EngineTelemetry {
  fps: number;
  particles: number;
  hoveredNode: string | null;
  focusedNode: string | null;
  scene: HeroSceneIndex;
  morphing: boolean;
}
