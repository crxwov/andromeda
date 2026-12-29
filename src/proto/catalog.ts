import type {
  ConstellationLinkData,
  DistantGalaxyDescriptor,
  QualityProfile,
  QualitySpec,
  StarNodeData,
  StarSpectralClass,
} from './types';

export const QUALITY_SPECS: Record<QualityProfile, QualitySpec> = {
  ULTRA: {
    id: 'ULTRA',
    label: 'ULTRA',
    heroGalaxyStars: 110000,
    heroDustBillboards: 88,
    backgroundStars: 32000,
    distantGalaxies: 20,
    nebulaLayers: 26,
    maxPixelRatio: 2.0,
    bloomEnabled: true,
    bloomStrength: 0.34,
    bloomRadius: 0.56,
    bloomThreshold: 0.90,
    freezeMotion: false,
  },
  HIGH: {
    id: 'HIGH',
    label: 'HIGH',
    heroGalaxyStars: 72000,
    heroDustBillboards: 60,
    backgroundStars: 22000,
    distantGalaxies: 14,
    nebulaLayers: 18,
    maxPixelRatio: 1.75,
    bloomEnabled: true,
    bloomStrength: 0.30,
    bloomRadius: 0.50,
    bloomThreshold: 0.92,
    freezeMotion: false,
  },
  BALANCED: {
    id: 'BALANCED',
    label: 'BALANCED',
    heroGalaxyStars: 44000,
    heroDustBillboards: 38,
    backgroundStars: 14000,
    distantGalaxies: 10,
    nebulaLayers: 12,
    maxPixelRatio: 1.4,
    bloomEnabled: true,
    bloomStrength: 0.24,
    bloomRadius: 0.44,
    bloomThreshold: 0.94,
    freezeMotion: false,
  },
  MOBILE: {
    id: 'MOBILE',
    label: 'MOBILE',
    heroGalaxyStars: 20000,
    heroDustBillboards: 20,
    backgroundStars: 7000,
    distantGalaxies: 6,
    nebulaLayers: 8,
    maxPixelRatio: 1.25,
    bloomEnabled: false,
    bloomStrength: 0,
    bloomRadius: 0,
    bloomThreshold: 1,
    freezeMotion: false,
  },
  REDUCED_MOTION: {
    id: 'REDUCED_MOTION',
    label: 'REDUCED MOTION',
    heroGalaxyStars: 38000,
    heroDustBillboards: 28,
    backgroundStars: 12000,
    distantGalaxies: 8,
    nebulaLayers: 10,
    maxPixelRatio: 1.5,
    bloomEnabled: true,
    bloomStrength: 0.22,
    bloomRadius: 0.42,
    bloomThreshold: 0.94,
    freezeMotion: true,
  },
};

export function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Planckian blackbody approximation (Tanner Helland curve tuned for linear HDR rendering).
 * Produces realistic O/B/A/F/G/K/M astronomical star hues without cartoonish neon saturation.
 */
export function kelvinToLinearRgb(kelvin: number): [number, number, number] {
  const temp = Math.max(1800, Math.min(38000, kelvin)) / 100;
  let r: number;
  let g: number;
  let b: number;

  if (temp <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(temp) - 161.1195681661;
    b = temp <= 19 ? 0 : 138.5177312231 * Math.log(temp - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(temp - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(temp - 60, -0.0755148492);
    b = 255;
  }

  // Clamp, subtly desaturate to match human scotopic/photopic perception in Gaia Sky / Stellarium
  const sr = Math.max(0, Math.min(1, r / 255));
  const sg = Math.max(0, Math.min(1, g / 255));
  const sb = Math.max(0, Math.min(1, b / 255));
  const lum = 0.2126 * sr + 0.7152 * sg + 0.0722 * sb;
  const mix = 0.22; // gentle natural whitening for photographic realism
  const cr = sr * (1 - mix) + lum * mix;
  const cg = sg * (1 - mix) + lum * mix;
  const cb = sb * (1 - mix) + lum * mix;

  // sRGB -> linear
  const toLin = (c: number) => Math.pow(Math.max(0, c), 2.2);
  return [toLin(cr), toLin(cg), toLin(cb)];
}

export function sampleSpectralTemperature(rng: () => number, armBias: number): {
  spectralClass: StarSpectralClass;
  temperatureK: number;
} {
  const u = rng();
  // Young spiral arm stars skew slightly hotter (B/A/F); bulge/halo skews K/M/G
  if (u < 0.03 + armBias * 0.04) {
    return { spectralClass: 'O', temperatureK: 26000 + rng() * 9000 };
  }
  if (u < 0.11 + armBias * 0.14) {
    return { spectralClass: 'B', temperatureK: 10500 + rng() * 14000 };
  }
  if (u < 0.24 + armBias * 0.18) {
    return { spectralClass: 'A', temperatureK: 7500 + rng() * 2600 };
  }
  if (u < 0.40 + armBias * 0.12) {
    return { spectralClass: 'F', temperatureK: 6000 + rng() * 1400 };
  }
  if (u < 0.60) {
    return { spectralClass: 'G', temperatureK: 5200 + rng() * 750 };
  }
  if (u < 0.82) {
    return { spectralClass: 'K', temperatureK: 3900 + rng() * 1200 };
  }
  return { spectralClass: 'M', temperatureK: 2800 + rng() * 1050 };
}

/**
 * Constellation anchor point inside a prominent spiral arm of the hero galaxy.
 * Keeping stars grouped around CONSTELLATION_CENTER lets all 4 scales live cleanly
 * in a single continuous 3D scene without fake scene swapping.
 */
export const CONSTELLATION_CENTER: [number, number, number] = [44, 1.8, 22];

/**
 * Reference public astrometric star dataset (names, spectral types, approximate Kelvin & distance).
 * Coordinates inside the cluster are arranged artistically in 3D for interactive inspection
 * while strictly labeling origin as `real_catalog` (physical reference) vs `demo_psychological_node`.
 */
export const HERO_STAR_ID = 'star_sol_ref';

export const CONSTELLATION_NODES: StarNodeData[] = [
  {
    id: HERO_STAR_ID,
    name: 'Солнце (эталон G2V)',
    designation: 'G2V · Reference Star',
    origin: 'real_catalog',
    spectralClass: 'G',
    temperatureK: 5778,
    magnitude: -26.74,
    radiusScale: 1.0,
    position: [CONSTELLATION_CENTER[0], CONSTELLATION_CENTER[1], CONSTELLATION_CENTER[2]],
    distanceLy: 0.000016,
    constellationTag: 'Эталонный сектор',
    summary: 'Астрономический эталон G2V (5778 K): фотосферная грануляция, потемнение к краю (Эддингтон), хромосфера и солнечная корона. В прототипе используется для визуальной оценки масштаба STAR VIEW.',
  },
  {
    id: 'real_vega',
    name: 'Vega (α Lyrae)',
    designation: 'A0Va · HIP 91262',
    origin: 'real_catalog',
    spectralClass: 'A',
    temperatureK: 9602,
    magnitude: 0.03,
    radiusScale: 0.92,
    position: [CONSTELLATION_CENTER[0] - 9.2, CONSTELLATION_CENTER[1] + 4.4, CONSTELLATION_CENTER[2] - 5.1],
    distanceLy: 25.04,
    constellationTag: 'Лира / Сектор ориентиров',
    summary: 'Реальная звезда главной последовательности типа A0Va (9602 K), классический фотометрический эталон.',
  },
  {
    id: 'real_sirius',
    name: 'Sirius (α Canis Majoris)',
    designation: 'A1V · HIP 32349',
    origin: 'real_catalog',
    spectralClass: 'A',
    temperatureK: 9940,
    magnitude: -1.46,
    radiusScale: 1.04,
    position: [CONSTELLATION_CENTER[0] - 13.8, CONSTELLATION_CENTER[1] - 2.6, CONSTELLATION_CENTER[2] + 3.4],
    distanceLy: 8.6,
    constellationTag: 'Сектор ориентиров',
    summary: 'Ярчайшая звезда ночного неба Земли (A1V, 9940 K, 8.6 св. лет).',
  },
  {
    id: 'real_rigel',
    name: 'Rigel (β Orionis)',
    designation: 'B8Ia · HIP 24436',
    origin: 'real_catalog',
    spectralClass: 'B',
    temperatureK: 12100,
    magnitude: 0.13,
    radiusScale: 1.12,
    position: [CONSTELLATION_CENTER[0] + 10.6, CONSTELLATION_CENTER[1] + 5.8, CONSTELLATION_CENTER[2] - 6.8],
    distanceLy: 863,
    constellationTag: 'Орион / Сектор ориентиров',
    summary: 'Голубой сверхгигант класса B8Ia (12100 K) высокой светимости.',
  },
  {
    id: 'real_arcturus',
    name: 'Arcturus (α Boötis)',
    designation: 'K1.5III · HIP 69673',
    origin: 'real_catalog',
    spectralClass: 'K',
    temperatureK: 4286,
    magnitude: -0.05,
    radiusScale: 1.06,
    position: [CONSTELLATION_CENTER[0] + 8.4, CONSTELLATION_CENTER[1] - 3.9, CONSTELLATION_CENTER[2] + 5.2],
    distanceLy: 36.7,
    constellationTag: 'Волопас / Сектор ориентиров',
    summary: 'Оранжевый гигант класса K1.5III (4286 K), характерный тёплый янтарный спектр.',
  },
  {
    id: 'real_betelgeuse',
    name: 'Betelgeuse (α Orionis)',
    designation: 'M1-2 Ia-ab · HIP 27989',
    origin: 'real_catalog',
    spectralClass: 'M',
    temperatureK: 3600,
    magnitude: 0.50,
    radiusScale: 1.18,
    position: [CONSTELLATION_CENTER[0] + 15.2, CONSTELLATION_CENTER[1] + 1.2, CONSTELLATION_CENTER[2] + 2.6],
    distanceLy: 548,
    constellationTag: 'Орион / Сектор ориентиров',
    summary: 'Красный сверхгигант класса M1-2 (3600 K), заметная глубокая цветовая температура.',
  },
  {
    id: 'real_procyon',
    name: 'Procyon (α Canis Minoris)',
    designation: 'F5IV-V · HIP 37279',
    origin: 'real_catalog',
    spectralClass: 'F',
    temperatureK: 6530,
    magnitude: 0.34,
    radiusScale: 0.84,
    position: [CONSTELLATION_CENTER[0] - 4.8, CONSTELLATION_CENTER[1] - 5.2, CONSTELLATION_CENTER[2] - 4.6],
    distanceLy: 11.46,
    constellationTag: 'Сектор ориентиров',
    summary: 'Бело-жёлтая звезда класса F5IV-V (6530 K).',
  },
  {
    id: 'real_deneb',
    name: 'Deneb (α Cygni)',
    designation: 'A2Ia · HIP 102098',
    origin: 'real_catalog',
    spectralClass: 'A',
    temperatureK: 8525,
    magnitude: 1.25,
    radiusScale: 0.88,
    position: [CONSTELLATION_CENTER[0] - 1.5, CONSTELLATION_CENTER[1] + 7.4, CONSTELLATION_CENTER[2] - 8.2],
    distanceLy: 2615,
    constellationTag: 'Лебедь / Сектор ориентиров',
    summary: 'Бело-голубой сверхгигант класса A2Ia (8525 K) с большой собственной светимостью.',
  },
  {
    id: 'real_capella',
    name: 'Capella (α Aurigae)',
    designation: 'G8III · HIP 24608',
    origin: 'real_catalog',
    spectralClass: 'G',
    temperatureK: 4970,
    magnitude: 0.08,
    radiusScale: 0.90,
    position: [CONSTELLATION_CENTER[0] + 4.9, CONSTELLATION_CENTER[1] + 3.7, CONSTELLATION_CENTER[2] + 7.1],
    distanceLy: 42.9,
    constellationTag: 'Возничий / Сектор ориентиров',
    summary: 'Золотистый гигант класса G8III (4970 K).',
  },
  {
    id: 'real_aldebaran',
    name: 'Aldebaran (α Tauri)',
    designation: 'K5III · HIP 21421',
    origin: 'real_catalog',
    spectralClass: 'K',
    temperatureK: 3910,
    magnitude: 0.86,
    radiusScale: 0.95,
    position: [CONSTELLATION_CENTER[0] + 12.1, CONSTELLATION_CENTER[1] - 4.4, CONSTELLATION_CENTER[2] - 2.3],
    distanceLy: 65.3,
    constellationTag: 'Телец / Сектор ориентиров',
    summary: 'Холодный оранжевый гигант K5III (3910 K).',
  },
  // Secondary fainter astronomical reference stars (depth framing)
  {
    id: 'real_altair',
    name: 'Altair (α Aquilae)',
    designation: 'A7V · HIP 97649',
    origin: 'real_catalog',
    spectralClass: 'A',
    temperatureK: 7550,
    magnitude: 0.76,
    radiusScale: 0.76,
    position: [CONSTELLATION_CENTER[0] - 6.7, CONSTELLATION_CENTER[1] + 1.8, CONSTELLATION_CENTER[2] + 8.6],
    distanceLy: 16.7,
    constellationTag: 'Орёл / Сектор ориентиров',
    summary: 'Быстровращающаяся звезда типа A7V (7550 K).',
  },
  {
    id: 'real_polaris',
    name: 'Polaris (α Ursae Minoris)',
    designation: 'F7Ib · HIP 11767',
    origin: 'real_catalog',
    spectralClass: 'F',
    temperatureK: 6015,
    magnitude: 1.98,
    radiusScale: 0.78,
    position: [CONSTELLATION_CENTER[0] + 2.4, CONSTELLATION_CENTER[1] + 9.2, CONSTELLATION_CENTER[2] + 1.1],
    distanceLy: 433,
    constellationTag: 'Малая Медведица / Сектор ориентиров',
    summary: 'Жёлтый сверхгигант-цефеида F7Ib (6015 K).',
  },
  // Explicitly segregated demonstration psychological nodes (NO database persistence in prototype)
  {
    id: 'demo_psy_01',
    name: 'Ценность спокойного внимания',
    designation: 'DEMO · User Object (No DB write)',
    origin: 'demo_psychological_node',
    spectralClass: 'F',
    temperatureK: 6900,
    magnitude: 1.4,
    radiusScale: 0.66,
    position: [CONSTELLATION_CENTER[0] - 5.4, CONSTELLATION_CENTER[1] - 0.8, CONSTELLATION_CENTER[2] + 2.2],
    constellationTag: 'Демо-слой DEEP SOLO',
    psychTag: 'Value (демонстрация)',
    summary: 'Демонстрационный пользовательский узел (не реальный астрономический объект и не запись в SQLite). Показывает разделение происхождения данных в прототипе.',
  },
  {
    id: 'demo_psy_02',
    name: 'Паттерн вечернего переутомления',
    designation: 'DEMO · Hypothesis (No DB write)',
    origin: 'demo_psychological_node',
    spectralClass: 'K',
    temperatureK: 4450,
    magnitude: 1.7,
    radiusScale: 0.60,
    position: [CONSTELLATION_CENTER[0] + 3.8, CONSTELLATION_CENTER[1] - 2.6, CONSTELLATION_CENTER[2] - 2.9],
    constellationTag: 'Демо-слой DEEP SOLO',
    psychTag: 'Hypothesis (демонстрация)',
    summary: 'Демонстрационная проверяемая гипотеза (отмечена отдельным происхождением demo_psychological_node).',
  },
  {
    id: 'demo_psy_03',
    name: 'Память о важном разговоре',
    designation: 'DEMO · Memory (No DB write)',
    origin: 'demo_psychological_node',
    spectralClass: 'A',
    temperatureK: 8800,
    magnitude: 1.5,
    radiusScale: 0.62,
    position: [CONSTELLATION_CENTER[0] - 1.9, CONSTELLATION_CENTER[1] + 2.6, CONSTELLATION_CENTER[2] + 4.8],
    constellationTag: 'Демо-слой DEEP SOLO',
    psychTag: 'Memory (демонстрация)',
    summary: 'Демонстрационный объект воспоминания для проверки связей и перелёта камеры.',
  },
];

export const INITIAL_CONSTELLATION_LINKS: ConstellationLinkData[] = [
  { id: 'lnk_1', sourceId: HERO_STAR_ID, targetId: 'real_vega', origin: 'real_catalog', label: 'Astrometric vector' },
  { id: 'lnk_2', sourceId: 'real_vega', targetId: 'real_deneb', origin: 'real_catalog', label: 'Summer triangle sector' },
  { id: 'lnk_3', sourceId: 'real_vega', targetId: 'real_altair', origin: 'real_catalog', label: 'Summer triangle sector' },
  { id: 'lnk_4', sourceId: 'real_deneb', targetId: 'real_polaris', origin: 'real_catalog', label: 'Northern axis vector' },
  { id: 'lnk_5', sourceId: HERO_STAR_ID, targetId: 'real_arcturus', origin: 'real_catalog', label: 'Astrometric vector' },
  { id: 'lnk_6', sourceId: 'real_arcturus', targetId: 'real_aldebaran', origin: 'real_catalog', label: 'K-giant span' },
  { id: 'lnk_7', sourceId: 'real_rigel', targetId: 'real_betelgeuse', origin: 'real_catalog', label: 'Orion span' },
  { id: 'lnk_8', sourceId: 'real_rigel', targetId: 'real_deneb', origin: 'real_catalog', label: 'Supergiant span' },
  { id: 'lnk_9', sourceId: 'real_sirius', targetId: 'real_procyon', origin: 'real_catalog', label: 'Local neighborhood' },
  { id: 'lnk_10', sourceId: 'real_procyon', targetId: HERO_STAR_ID, origin: 'real_catalog', label: 'Local neighborhood' },
  { id: 'lnk_11', sourceId: 'real_capella', targetId: HERO_STAR_ID, origin: 'real_catalog', label: 'G-star span' },
  { id: 'lnk_12', sourceId: 'real_betelgeuse', targetId: 'real_aldebaran', origin: 'real_catalog', label: 'Cool giant arc' },
  // Distinct demo psychological links
  { id: 'lnk_d1', sourceId: 'demo_psy_01', targetId: 'demo_psy_03', origin: 'demo_psychological_node', label: 'Демо-связь: опора -> память' },
  { id: 'lnk_d2', sourceId: 'demo_psy_01', targetId: 'demo_psy_02', origin: 'demo_psychological_node', label: 'Демо-связь: контекст -> гипотеза' },
];

export function generateDistantGalaxies(count: number, seed = 42019): DistantGalaxyDescriptor[] {
  const rng = createSeededRng(seed);
  const galaxies: DistantGalaxyDescriptor[] = [];
  const palette: Array<[string, string]> = [
    ['#ffe0b8', '#7ba4db'],
    ['#f7d6b0', '#96b4d9'],
    ['#ffd9b0', '#a9b5cc'],
    ['#f5e4cc', '#708eb5'],
  ];

  for (let i = 0; i < count; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    const dist = 380 + rng() * 680;
    const x = dist * Math.sin(phi) * Math.cos(theta);
    const y = dist * Math.cos(phi) * 0.65;
    const z = dist * Math.sin(phi) * Math.sin(theta);
    const roll = rng();
    const type: DistantGalaxyDescriptor['type'] =
      roll < 0.48 ? 'spiral' : roll < 0.78 ? 'barred_spiral' : 'elliptical';
    const [coreColorHex, armColorHex] = palette[i % palette.length];

    galaxies.push({
      id: `proc_gal_${i}`,
      name: `NGC-P-${1000 + i}`,
      origin: 'procedural_environment',
      type,
      position: [x, y, z],
      rotation: [rng() * Math.PI, rng() * Math.PI, rng() * Math.PI],
      radius: 26 + rng() * 52,
      armCount: type === 'elliptical' ? 0 : rng() < 0.7 ? 2 : 4,
      tilt: 0.25 + rng() * 0.6,
      coreColorHex,
      armColorHex,
      starCountFactor: 0.65 + rng() * 0.6,
    });
  }
  return galaxies;
}
