export type AppLocale = 'ru' | 'en';

export const HUD_STRINGS = {
  ru: {
    toggleLabel: 'Вид',
    toggleAria: 'Открыть панель настройки 3D',
    closeAria: 'Свернуть панель настройки 3D',
    title: 'НАСТРОЙКА ВИДА',
    groupPresets: 'ПРЕСЕТЫ',
    groupBasic: 'БАЗОВЫЕ',
    groupVisual: 'ВИЗУАЛИЗАЦИЯ',
    groupPerf: 'ПРОИЗВОДИТЕЛЬНОСТЬ',
    groupExtra: 'ПОКАЗЫВАТЬ',
    presetDefault: 'Стандарт',
    presetMinimal: 'Минимум',
    presetCinematic: 'Кино',
    presetPerformance: 'Лёгкий',
    themeLabel: 'Палитра',
    glow: 'Свечение',
    nodeSize: 'Размер точек',
    links: 'Связи',
    rings: 'Кольца',
    lightBeams: 'Лучи',
    orbitSpeed: 'Скорость',
    spread: 'Разлёт',
    density: 'Плотность частиц',
    showComets: 'Кометы',
    showLabels: 'Подписи',
    autoSpin: 'Автовращение',
    resetView: 'Сбросить вид',
    regrow: 'Вырастить дерево',
    focusPrefix: 'ФОКУС',
    heroControlsHint: 'Тяни — вращать · Колёсико — масштаб · Клик по узлу — фокус',
    heroParticles: 'ЧАСТИЦЫ',
    resetViewPill: 'Сбросить вид',
    webglFallbackTitle: '3D-режим временно недоступен',
    webglFallbackText: 'Браузер сбросил WebGL-контекст. Все разделы и заметки продолжают работать.',
  },
  en: {
    toggleLabel: 'HUD',
    toggleAria: 'Open Studio 3D Inspector',
    closeAria: 'Collapse Studio 3D Inspector',
    title: 'INSPECTOR',
    groupPresets: 'PRESETS',
    groupBasic: 'BASIC',
    groupVisual: 'VISUALIZATION',
    groupPerf: 'PERFORMANCE',
    groupExtra: 'SHOW',
    presetDefault: 'Default',
    presetMinimal: 'Minimal',
    presetCinematic: 'Cinematic',
    presetPerformance: 'Performance',
    themeLabel: 'Theme',
    glow: 'Glow / Bloom',
    nodeSize: 'Node Size',
    links: 'Links',
    rings: 'Rings',
    lightBeams: 'Light Beams',
    orbitSpeed: 'Orbit Speed',
    spread: 'Spread',
    density: 'Particle Density',
    showComets: 'Comets',
    showLabels: 'Labels',
    autoSpin: 'Auto Spin',
    resetView: 'Reset View',
    regrow: 'Regrow Tree',
    focusPrefix: 'FOCUS',
    heroControlsHint: 'LEFT DRAG TO ORBIT · SCROLL TO ZOOM · CLICK NODE',
    heroParticles: 'NODES',
    resetViewPill: 'Reset View',
    webglFallbackTitle: '3D view temporarily unavailable',
    webglFallbackText: 'WebGL context was lost. All sections and notes remain available.',
  },
} as const;

export const HUD_THEME_LABELS_RU: Record<string, string> = {
  obsidian: 'Обсидиан',
  frost: 'Лёд',
  aurora: 'Аврора',
  ember: 'Янтарь',
};

export function getAppLocale(): AppLocale {
  try {
    const saved = localStorage.getItem('dp:locale');
    if (saved === 'en' || saved === 'ru') return saved;
  } catch {}
  return 'ru';
}

export function getHudStrings(locale: AppLocale = getAppLocale()) {
  return HUD_STRINGS[locale];
}
