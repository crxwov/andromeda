import React, { useEffect, useRef, useState } from 'react';
import type { WorkspaceTab } from './Header';
import { ArrowRightIcon } from './Icons';

interface ConstellationMapProps {
  checkinsCount: number;
  answeredCount: number;
  totalQuestions: number;
  activeGoalsCount: number;
  onNavigateTab: (tab: WorkspaceTab) => void;
}

interface StarMeaning {
  tab: WorkspaceTab;
  axis: string;
  title: string;
  meaning: string;
}

interface SwarmStar {
  id: string;
  tab: WorkspaceTab;
  axis: string;
  title: string;
  meaning: string;
  x: number;
  y: number;
  z: number;
  rgb: [number, number, number];
  size: number;
  bright: number;
  primary: boolean;
}

interface ProjectedHit {
  idx: number;
  sx: number;
  sy: number;
  depth: number;
  primary: boolean;
}

const TAB_LABELS: Partial<Record<WorkspaceTab, string>> = {
  dashboard: 'обзор',
  tracker: 'трекер',
  assistant: 'ии-диалог',
  habits: 'привычки',
  goals: 'цели',
  calendar: 'календарь',
  assessment: 'исследование',
  mind: 'мышление',
  relationships: 'отношения',
  memory: 'приватность',
};

const PRIMARY_STARS: Array<{
  tab: WorkspaceTab;
  axis: string;
  title: string;
  meaning: string;
  x: number;
  y: number;
  z: number;
  rgb: [number, number, number];
}> = [
  {
    tab: 'dashboard',
    axis: 'центр',
    title: 'обзор',
    meaning: 'спокойная точка входа: настроение, цели и ближайший шаг без лишнего шума',
    x: -0.95,
    y: -0.22,
    z: 1.8,
    rgb: [0.88, 0.92, 1.0],
  },
  {
    tab: 'tracker',
    axis: 'ритм',
    title: 'трекер',
    meaning: 'короткая отметка состояния и сна за пару секунд, недельные и месячные сдвиги',
    x: -0.44,
    y: -0.48,
    z: 2.35,
    rgb: [1.0, 0.95, 0.84],
  },
  {
    tab: 'assistant',
    axis: 'диалог',
    title: 'ии-диалог',
    meaning: 'бережный собеседник, который помнит контекст и отделяет факты от гипотез',
    x: 0.08,
    y: 0.06,
    z: 1.55,
    rgb: [0.76, 0.84, 1.0],
  },
  {
    tab: 'habits',
    axis: 'ритм',
    title: 'привычки',
    meaning: 'дневник тяги, срывов и триггеров без чувства вины, в своём темпе',
    x: 0.56,
    y: -0.4,
    z: 2.05,
    rgb: [1.0, 0.88, 0.72],
  },
  {
    tab: 'goals',
    axis: 'рост',
    title: 'цели',
    meaning: 'тихие ориентиры на неделю и месяц, которые не давят дедлайнами',
    x: 0.96,
    y: -0.1,
    z: 2.65,
    rgb: [0.84, 0.9, 1.0],
  },
  {
    tab: 'calendar',
    axis: 'ритм',
    title: 'календарь',
    meaning: 'ритм дней, напоминания и экспорт важных событий в .ics',
    x: -0.78,
    y: 0.42,
    z: 2.75,
    rgb: [0.96, 0.93, 0.88],
  },
  {
    tab: 'assessment',
    axis: 'исследование',
    title: 'исследование',
    meaning: 'добровольные блоки a–m и валидированные шкалы phq-9, gad-7, pcl-5, des-ii',
    x: 0.88,
    y: 0.36,
    z: 1.95,
    rgb: [0.74, 0.82, 1.0],
  },
  {
    tab: 'mind',
    axis: 'мысли',
    title: 'мышление',
    meaning: 'заметки о мыслях и повторяющихся паттернах, которые хочется рассмотреть ближе',
    x: -0.26,
    y: 0.54,
    z: 2.15,
    rgb: [0.88, 0.82, 1.0],
  },
  {
    tab: 'relationships',
    axis: 'duo',
    title: 'отношения',
    meaning: 'приватные черновики, бережный разговор вдвоём, прогулки и общие моменты',
    x: 0.42,
    y: 0.48,
    z: 2.45,
    rgb: [1.0, 0.86, 0.8],
  },
  {
    tab: 'memory',
    axis: 'приватность',
    title: 'приватность',
    meaning: 'надёжное шифрование, семь раздельных согласий и удаление в один клик',
    x: -0.06,
    y: -0.24,
    z: 3.1,
    rgb: [0.8, 0.88, 1.0],
  },
];

const MEANING_BANK: StarMeaning[] = [
  { tab: 'tracker', axis: 'ритм', title: 'сон и ритм', meaning: 'как глубина сна меняет ясность внимания на следующее утро' },
  { tab: 'tracker', axis: 'ритм', title: 'энергия утра', meaning: 'короткий сигнал о том, сколько ресурса есть в начале дня' },
  { tab: 'tracker', axis: 'ритм', title: 'вечерний спад', meaning: 'момент, когда стоит снизить темп и не принимать резких решений' },
  { tab: 'tracker', axis: 'ритм', title: 'телесный сигнал', meaning: 'напряжение в плечах или дыхании как ранний маркер усталости' },
  { tab: 'mind', axis: 'мысли', title: 'тихий фокус', meaning: 'возврат к одной мысли вместо десяти открытых вкладок в голове' },
  { tab: 'mind', axis: 'мысли', title: 'повтор сценария', meaning: 'узнавание привычной реакции до того, как она наберёт силу' },
  { tab: 'mind', axis: 'мысли', title: 'внутренний критик', meaning: 'отделяешь строгий голос в голове от реальных фактов' },
  { tab: 'mind', axis: 'мысли', title: 'опора в паузе', meaning: 'короткая тишина между событием и ответом возвращает выбор' },
  { tab: 'mind', axis: 'мысли', title: 'шум ожиданий', meaning: 'где твоё собственное желание, а где чужое «так принято»' },
  { tab: 'relationships', axis: 'duo', title: 'личные границы', meaning: 'спокойное «мне сейчас так не подходит» без оправданий и обиды' },
  { tab: 'relationships', axis: 'duo', title: 'честный диалог', meaning: 'говорить о своём состоянии прямо, не дожидаясь накопленного срыва' },
  { tab: 'relationships', axis: 'duo', title: 'право на тишину', meaning: 'близость не требует отвечать мгновенно и быть всегда в ресурсе' },
  { tab: 'relationships', axis: 'duo', title: 'тепло без давления', meaning: 'поддержка, в которой другой человек чувствует себя услышанным' },
  { tab: 'relationships', axis: 'duo', title: 'позвать гулять', meaning: 'простое приглашение без повода и с выбором удобного времени' },
  { tab: 'relationships', axis: 'duo', title: 'бережный черновик', meaning: 'перевести сложную фразу на спокойный язык до отправки' },
  { tab: 'habits', axis: 'ритм', title: 'триггер усталости', meaning: 'желание отвлечься часто приходит просто от нехватки отдыха' },
  { tab: 'habits', axis: 'ритм', title: 'малая замена', meaning: 'короткий ритуал вместо попытки сломать привычку силой воли' },
  { tab: 'habits', axis: 'ритм', title: 'без стыда', meaning: 'срыв это просто точка данных, а не повод обнулять весь путь' },
  { tab: 'habits', axis: 'ритм', title: 'окно тяги', meaning: 'самый острый импульс проходит, если дать себе пятнадцать минут' },
  { tab: 'goals', axis: 'рост', title: 'один посильный шаг', meaning: 'действие на десять минут, которое реально сдвигает ситуацию сегодня' },
  { tab: 'goals', axis: 'рост', title: 'мягкий ориентир', meaning: 'направление важнее идеального графика и жёстких дедлайнов' },
  { tab: 'goals', axis: 'рост', title: 'своя скорость', meaning: 'сравнивать сегодняшний день только с собой месяц назад' },
  { tab: 'goals', axis: 'рост', title: 'право передумать', meaning: 'цель можно уточнить или отпустить, если она перестала откликаться' },
  { tab: 'calendar', axis: 'ритм', title: 'буфер отдыха', meaning: 'пустые слоты в расписании так же нужны, как и дела' },
  { tab: 'calendar', axis: 'ритм', title: 'ритм недели', meaning: 'заметить, в какие дни сил больше, и подстроить под них нагрузку' },
  { tab: 'calendar', axis: 'ритм', title: 'мягкое напоминание', meaning: 'поддержка в нужное время без тревожной ленты уведомлений' },
  { tab: 'assistant', axis: 'диалог', title: 'контекст памяти', meaning: 'ии не начинает разговор с нуля и помнит только разрешённое' },
  { tab: 'assistant', axis: 'диалог', title: 'факт и догадка', meaning: 'чёткая граница между наблюдениями и предположениями' },
  { tab: 'assistant', axis: 'диалог', title: 'вопрос вместо совета', meaning: 'хороший вопрос помогает найти свой ответ быстрее готовых формул' },
  { tab: 'assessment', axis: 'исследование', title: 'шкала тревоги', meaning: 'взглянуть на уровень напряжения структурированно и без ярлыков' },
  { tab: 'assessment', axis: 'исследование', title: 'эмоциональный фон', meaning: 'добровольный срез состояния, чтобы увидеть картину целиком' },
  { tab: 'assessment', axis: 'исследование', title: 'сильные стороны', meaning: 'исследование это не только про трудности, но и про твои опоры' },
  { tab: 'dashboard', axis: 'центр', title: 'картина дня', meaning: 'всё важное на одном спокойном экране без навязчивых бейджей' },
  { tab: 'dashboard', axis: 'центр', title: 'живая траектория', meaning: 'заметить плавный тренд, даже когда отдельные дни скачут' },
  { tab: 'memory', axis: 'приватность', title: 'ключ у тебя', meaning: 'личные записи надёжно зашифрованы твоим локальным ключом' },
  { tab: 'memory', axis: 'приватность', title: 'семь согласий', meaning: 'отдельное разрешение на каждый вид данных без скрытой телеметрии' },
  { tab: 'memory', axis: 'приватность', title: 'solo ≠ duo', meaning: 'личный дневник никогда не открывается партнёру автоматически' },
];

const STAR_COLORS: Array<[number, number, number]> = [
  [0.72, 0.83, 1.0], // O/B ice-blue
  [0.88, 0.92, 1.0], // A crisp white-blue
  [0.98, 0.96, 0.92], // F/G pure ivory
  [1.0, 0.84, 0.64], // K warm gold
  [0.82, 0.78, 1.0], // delicate lilac
];

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const TOTAL_STARS = 4200;
const NEAR_Z = 0.2;
const Z_SPAN = 6.2;

function buildSwarm(): SwarmStar[] {
  const stars: SwarmStar[] = [];

  for (let i = 0; i < PRIMARY_STARS.length; i++) {
    const p = PRIMARY_STARS[i];
    stars.push({
      id: `m31-0${i + 1}`,
      tab: p.tab,
      axis: p.axis,
      title: p.title,
      meaning: p.meaning,
      x: p.x,
      y: p.y,
      z: p.z,
      rgb: p.rgb,
      size: 10.5,
      bright: 1.0,
      primary: true,
    });
  }

  const rand = createSeededRandom(31042026);
  for (let i = PRIMARY_STARS.length; i < TOTAL_STARS; i++) {
    const r = Math.pow(rand(), 0.76) * 4.8;
    const angle = rand() * Math.PI * 2;
    const x = Math.cos(angle) * r * (0.95 + rand() * 0.4);
    const y = Math.sin(angle) * r * (0.72 + rand() * 0.3);
    const z = NEAR_Z + rand() * Z_SPAN;
    const m = rand();
    const info = MEANING_BANK[(i + Math.floor(rand() * 11)) % MEANING_BANK.length];
    const colRoll = rand();
    const rgb =
      colRoll < 0.28
        ? STAR_COLORS[0]
        : colRoll < 0.56
          ? STAR_COLORS[1]
          : colRoll < 0.8
            ? STAR_COLORS[2]
            : colRoll < 0.92
              ? STAR_COLORS[3]
              : STAR_COLORS[4];

    stars.push({
      id: `m31-${String(i + 1).padStart(4, '0')}`,
      tab: info.tab,
      axis: info.axis,
      title: info.title,
      meaning: info.meaning,
      x,
      y,
      z,
      rgb,
      size: 1.35 + Math.pow(m, 3.2) * 7.8,
      bright: 0.38 + Math.pow(m, 1.45) * 0.62,
      primary: false,
    });
  }

  return stars;
}

const SWARM_STARS = buildSwarm();

// Pass 1: razor-sharp radial velocity warp streaks (gl.LINES)
const STREAK_VS = `#version 300 es
in vec3 aPos;
in vec3 aColor;
in float aTail;
in float aBright;

uniform float uAspect;
uniform float uYaw;
uniform float uPitch;
uniform float uZoom;
uniform float uWarp;
uniform vec2 uCamOffset;
uniform float uZSpan;
uniform float uNearZ;

out vec3 vColor;
out float vAlpha;

void main() {
  float relZ = mod(aPos.z - uZoom * 0.95 - uNearZ, uZSpan) + uNearZ;
  float streakLen = aTail * (0.045 + uWarp * 0.65);
  float z = relZ + streakLen;

  vec2 xy = aPos.xy - uCamOffset;
  float cy = cos(uYaw), sy = sin(uYaw);
  float cp = cos(uPitch), sp = sin(uPitch);

  float zc = z - 2.6;
  float rx = xy.x * cy - zc * sy;
  float rz1 = xy.x * sy + zc * cy + 2.6;
  float ry = xy.y * cp - (rz1 - 2.6) * sp;
  float depth = xy.y * sp + (rz1 - 2.6) * cp + 2.6;

  float safeDepth = max(depth, 0.14);
  vec2 ndc = vec2((rx / safeDepth) * 1.12 / uAspect, (ry / safeDepth) * 1.12);
  gl_Position = vec4(ndc, clamp(depth / 8.0, -0.99, 0.99), 1.0);

  float nearFade = smoothstep(0.16, 0.65, depth);
  float farFade = smoothstep(uZSpan + 0.2, 1.4, depth);
  float headFade = 1.0 - aTail * 0.92;
  vColor = aColor;
  vAlpha = aBright * nearFade * farFade * headFade * smoothstep(0.015, 0.18, uWarp) * 0.72;
}`;

const STREAK_FS = `#version 300 es
precision mediump float;
in vec3 vColor;
in float vAlpha;
uniform float uLight;
out vec4 outColor;
void main() {
  vec3 c = uLight > 0.5 ? mix(vec3(0.18, 0.22, 0.58), vec3(0.10, 0.11, 0.18), 0.45) : vColor;
  outColor = vec4(c * vAlpha, vAlpha);
}`;

// Pass 2: crisp pinpoint deep-space stars + subtle 4-point diffraction cross on bright stars
const POINT_VS = `#version 300 es
in vec3 aPos;
in vec3 aColor;
in float aSize;
in float aBright;

uniform float uAspect;
uniform float uDpr;
uniform float uYaw;
uniform float uPitch;
uniform float uZoom;
uniform float uTime;
uniform vec2 uCamOffset;
uniform float uZSpan;
uniform float uNearZ;

out vec3 vColor;
out float vAlpha;
out float vPointSize;

void main() {
  float relZ = mod(aPos.z - uZoom * 0.95 - uNearZ, uZSpan) + uNearZ;
  vec2 xy = aPos.xy - uCamOffset;
  float cy = cos(uYaw), sy = sin(uYaw);
  float cp = cos(uPitch), sp = sin(uPitch);

  float zc = relZ - 2.6;
  float rx = xy.x * cy - zc * sy;
  float rz1 = xy.x * sy + zc * cy + 2.6;
  float ry = xy.y * cp - (rz1 - 2.6) * sp;
  float depth = xy.y * sp + (rz1 - 2.6) * cp + 2.6;

  float safeDepth = max(depth, 0.14);
  vec2 ndc = vec2((rx / safeDepth) * 1.12 / uAspect, (ry / safeDepth) * 1.12);
  gl_Position = vec4(ndc, clamp(depth / 8.0, -0.99, 0.99), 1.0);

  float twinkle = 0.8 + 0.2 * sin(uTime * (1.2 + fract(aPos.x * 7.3) * 2.0) + aPos.y * 19.0);
  float nearFade = smoothstep(0.16, 0.62, depth);
  float farFade = smoothstep(uZSpan + 0.2, 1.35, depth);
  float ps = clamp((aSize * uDpr * 1.9) / max(depth * 0.78, 0.35), 1.35 * uDpr, 28.0 * uDpr);

  gl_PointSize = ps;
  vPointSize = ps / max(uDpr, 1.0);
  vColor = aColor;
  vAlpha = aBright * nearFade * farFade * twinkle;
}`;

const POINT_FS = `#version 300 es
precision mediump float;
in vec3 vColor;
in float vAlpha;
in float vPointSize;
uniform float uLight;
out vec4 outColor;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv);
  if (d > 0.5) discard;

  // Razor-sharp pinpoint core + tight optical bloom
  float core = exp(-d * 18.0);
  float halo = exp(-d * 6.5) * 0.42;

  // Delicate 4-point diffraction cross only on brighter stars
  float spikeStrength = smoothstep(5.5, 14.0, vPointSize);
  float sx = exp(-abs(uv.x) * 42.0) * exp(-abs(uv.y) * 5.2);
  float sy = exp(-abs(uv.y) * 42.0) * exp(-abs(uv.x) * 5.2);
  float spikes = (sx + sy) * 0.46 * spikeStrength;

  float intensity = (core + halo + spikes) * vAlpha;

  if (uLight > 0.5) {
    vec3 inkCol = mix(vec3(0.18, 0.21, 0.58), vec3(0.08, 0.09, 0.14), 0.55);
    float a = clamp(intensity * 0.78, 0.0, 0.92);
    outColor = vec4(inkCol, a);
    return;
  }

  vec3 starRgb = mix(vColor, vec3(1.0, 0.99, 0.97), clamp(core * 0.9, 0.0, 1.0));
  outColor = vec4(starRgb * intensity * 1.15, clamp(intensity, 0.0, 1.0));
}`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.error('StarSwarm shader error:', gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function formatMagnification(zoomDepth: number): string {
  const mag = Math.pow(2, Math.max(0, zoomDepth));
  if (mag < 10) return `${mag.toFixed(1)}×`;
  if (mag < 1000) return `${Math.round(mag)}×`;
  if (mag < 1_000_000) return `${(mag / 1000).toFixed(1)}k×`;
  if (mag < 1_000_000_000) return `${(mag / 1_000_000).toFixed(1)}M×`;
  return `${mag.toExponential(1)}×`;
}

export const ConstellationMap: React.FC<ConstellationMapProps> = ({
  checkinsCount,
  answeredCount,
  totalQuestions,
  activeGoalsCount,
  onNavigateTab,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [activeLabel, setActiveLabel] = useState<{ text: string; x: number; y: number } | null>(null);
  const [magLabel, setMagLabel] = useState<string>('1.0×');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const selectedRef = useRef<number | null>(selectedIdx);
  const hoveredRef = useRef<number | null>(null);
  const projectedRef = useRef<ProjectedHit[]>([]);
  const zoomTargetRef = useRef<number>(0);
  const warpBoostRef = useRef<number>(0);
  const resetCamRef = useRef<(() => void) | null>(null);
  const magTextRef = useRef<string>('1.0×');

  selectedRef.current = selectedIdx;

  const current = selectedIdx !== null ? SWARM_STARS[selectedIdx] : null;

  const getMetric = (star: SwarmStar): string => {
    const tabName = TAB_LABELS[star.tab] || star.tab;
    if (star.tab === 'dashboard') return `${star.id} · ось ${star.axis} · ${activeGoalsCount} целей`;
    if (star.tab === 'tracker') return `${star.id} · ось ${star.axis} · ${checkinsCount} записей`;
    if (star.tab === 'assessment') return `${star.id} · ось ${star.axis} · ${answeredCount}/${totalQuestions}`;
    if (star.tab === 'memory') return `${star.id} · ${tabName} · приватность`;
    return `${star.id} · ось ${star.axis} · ${tabName}`;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: false,
      powerPreference: 'default',
    });
    if (!gl) return;

    const sVs = compileShader(gl, gl.VERTEX_SHADER, STREAK_VS);
    const sFs = compileShader(gl, gl.FRAGMENT_SHADER, STREAK_FS);
    const pVs = compileShader(gl, gl.VERTEX_SHADER, POINT_VS);
    const pFs = compileShader(gl, gl.FRAGMENT_SHADER, POINT_FS);
    if (!sVs || !sFs || !pVs || !pFs) return;

    const streakProg = gl.createProgram();
    const pointProg = gl.createProgram();
    if (!streakProg || !pointProg) return;

    gl.attachShader(streakProg, sVs);
    gl.attachShader(streakProg, sFs);
    gl.linkProgram(streakProg);
    if (!gl.getProgramParameter(streakProg, gl.LINK_STATUS)) return;

    gl.attachShader(pointProg, pVs);
    gl.attachShader(pointProg, pFs);
    gl.linkProgram(pointProg);
    if (!gl.getProgramParameter(pointProg, gl.LINK_STATUS)) return;

    // Interleaved vertex buffers
    const streakData = new Float32Array(TOTAL_STARS * 2 * 8);
    const pointData = new Float32Array(TOTAL_STARS * 8);

    for (let i = 0; i < TOTAL_STARS; i++) {
      const s = SWARM_STARS[i];
      const pi = i * 8;
      pointData[pi] = s.x;
      pointData[pi + 1] = s.y;
      pointData[pi + 2] = s.z;
      pointData[pi + 3] = s.rgb[0];
      pointData[pi + 4] = s.rgb[1];
      pointData[pi + 5] = s.rgb[2];
      pointData[pi + 6] = s.size;
      pointData[pi + 7] = s.bright;

      const si = i * 16;
      // Head vertex (tail = 0)
      streakData[si] = s.x;
      streakData[si + 1] = s.y;
      streakData[si + 2] = s.z;
      streakData[si + 3] = s.rgb[0];
      streakData[si + 4] = s.rgb[1];
      streakData[si + 5] = s.rgb[2];
      streakData[si + 6] = 0.0;
      streakData[si + 7] = s.bright;
      // Tail vertex (tail = 1)
      streakData[si + 8] = s.x;
      streakData[si + 9] = s.y;
      streakData[si + 10] = s.z;
      streakData[si + 11] = s.rgb[0];
      streakData[si + 12] = s.rgb[1];
      streakData[si + 13] = s.rgb[2];
      streakData[si + 14] = 1.0;
      streakData[si + 15] = s.bright;
    }

    const streakVao = gl.createVertexArray();
    const streakBuf = gl.createBuffer();
    gl.bindVertexArray(streakVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, streakBuf);
    gl.bufferData(gl.ARRAY_BUFFER, streakData, gl.STATIC_DRAW);
    const sPos = gl.getAttribLocation(streakProg, 'aPos');
    const sCol = gl.getAttribLocation(streakProg, 'aColor');
    const sTail = gl.getAttribLocation(streakProg, 'aTail');
    const sBri = gl.getAttribLocation(streakProg, 'aBright');
    gl.enableVertexAttribArray(sPos);
    gl.vertexAttribPointer(sPos, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(sCol);
    gl.vertexAttribPointer(sCol, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(sTail);
    gl.vertexAttribPointer(sTail, 1, gl.FLOAT, false, 32, 24);
    gl.enableVertexAttribArray(sBri);
    gl.vertexAttribPointer(sBri, 1, gl.FLOAT, false, 32, 28);

    const pointVao = gl.createVertexArray();
    const pointBuf = gl.createBuffer();
    gl.bindVertexArray(pointVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf);
    gl.bufferData(gl.ARRAY_BUFFER, pointData, gl.STATIC_DRAW);
    const pPos = gl.getAttribLocation(pointProg, 'aPos');
    const pCol = gl.getAttribLocation(pointProg, 'aColor');
    const pSz = gl.getAttribLocation(pointProg, 'aSize');
    const pBri = gl.getAttribLocation(pointProg, 'aBright');
    gl.enableVertexAttribArray(pPos);
    gl.vertexAttribPointer(pPos, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(pCol);
    gl.vertexAttribPointer(pCol, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(pSz);
    gl.vertexAttribPointer(pSz, 1, gl.FLOAT, false, 32, 24);
    gl.enableVertexAttribArray(pBri);
    gl.vertexAttribPointer(pBri, 1, gl.FLOAT, false, 32, 28);

    gl.bindVertexArray(null);

    const su = {
      aspect: gl.getUniformLocation(streakProg, 'uAspect'),
      yaw: gl.getUniformLocation(streakProg, 'uYaw'),
      pitch: gl.getUniformLocation(streakProg, 'uPitch'),
      zoom: gl.getUniformLocation(streakProg, 'uZoom'),
      warp: gl.getUniformLocation(streakProg, 'uWarp'),
      camOffset: gl.getUniformLocation(streakProg, 'uCamOffset'),
      zSpan: gl.getUniformLocation(streakProg, 'uZSpan'),
      nearZ: gl.getUniformLocation(streakProg, 'uNearZ'),
      light: gl.getUniformLocation(streakProg, 'uLight'),
    };
    const pu = {
      aspect: gl.getUniformLocation(pointProg, 'uAspect'),
      dpr: gl.getUniformLocation(pointProg, 'uDpr'),
      yaw: gl.getUniformLocation(pointProg, 'uYaw'),
      pitch: gl.getUniformLocation(pointProg, 'uPitch'),
      zoom: gl.getUniformLocation(pointProg, 'uZoom'),
      time: gl.getUniformLocation(pointProg, 'uTime'),
      camOffset: gl.getUniformLocation(pointProg, 'uCamOffset'),
      zSpan: gl.getUniformLocation(pointProg, 'uZSpan'),
      nearZ: gl.getUniformLocation(pointProg, 'uNearZ'),
      light: gl.getUniformLocation(pointProg, 'uLight'),
    };

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let inView = true;
    let width = 1;
    let height = 1;
    let dpr = 1;

    let yaw = 0;
    let pitch = 0;
    let yawVel = 0;
    let pitchVel = 0;
    let camX = 0;
    let camY = 0;
    let zoomDepth = 0;
    let zoomVel = 0;
    let prevZoomDepth = 0;
    let warpSmooth = 0.08;
    let lastUiSync = 0;

    let isDragging = false;
    let dragDist = 0;
    let lastPx = 0;
    let lastPy = 0;
    const start = performance.now();

    resetCamRef.current = () => {
      zoomTargetRef.current = 0;
      warpBoostRef.current = 0;
      yawVel = 0;
      pitchVel = 0;
      zoomVel = 0;
      yaw = 0;
      pitch = 0;
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    const findNearestStar = (clientX: number, clientY: number, maxDist: number): number | null => {
      const rect = canvas.getBoundingClientRect();
      const lx = clientX - rect.left;
      const ly = clientY - rect.top;
      let bestIdx: number | null = null;
      let bestScore = maxDist;
      const list = projectedRef.current;
      for (let i = 0; i < list.length; i++) {
        const ps = list[i];
        const d = Math.hypot(ps.sx - lx, ps.sy - ly);
        const score = ps.primary ? d * 0.7 : d;
        if (d < maxDist && score < bestScore) {
          bestScore = score;
          bestIdx = ps.idx;
        }
      }
      return bestIdx;
    };

    const render = (now: number) => {
      if (!inView && !reducedMotion) {
        raf = 0;
        return;
      }

      const t = reducedMotion ? 0 : (now - start) / 1000;
      const isLight =
        document.querySelector('meta[name="color-scheme"]')?.getAttribute('content') === 'light';
      const sel = selectedRef.current;
      const hov = hoveredRef.current;

      if (!isDragging) {
        yaw += yawVel;
        pitch += pitchVel;
        yawVel *= 0.92;
        pitchVel *= 0.92;
      }
      pitch = Math.max(-1.05, Math.min(1.05, pitch));

      // Gentle continuous ambient flight + unbounded infinite zoom
      const ambientCruise = reducedMotion ? 0 : 0.045;
      zoomTargetRef.current = Math.max(-1.2, zoomTargetRef.current + zoomVel);
      zoomVel *= 0.86;
      const effectiveTarget = zoomTargetRef.current + t * ambientCruise;
      zoomDepth += (effectiveTarget - zoomDepth) * (reducedMotion ? 1 : 0.09);

      const instWarp = Math.abs(zoomDepth - prevZoomDepth) * 14.0 + warpBoostRef.current;
      prevZoomDepth = zoomDepth;
      warpBoostRef.current *= 0.9;
      // Always keep subtle cinematic star-motion streaks when cruising; flare brightly on zoom
      const targetWarp = reducedMotion ? 0 : Math.min(1.35, 0.14 + instWarp);
      warpSmooth += (targetWarp - warpSmooth) * 0.12;

      let targetCamX = 0;
      let targetCamY = 0;
      if (sel !== null) {
        targetCamX = SWARM_STARS[sel].x * 0.88;
        targetCamY = SWARM_STARS[sel].y * 0.88;
      }
      camX += (targetCamX - camX) * (reducedMotion ? 1 : 0.065);
      camY += (targetCamY - camY) * (reducedMotion ? 1 : 0.065);

      const aspect = width / Math.max(height, 1);
      const effYaw = yaw + (reducedMotion ? 0 : Math.sin(t * 0.09) * 0.03);
      const effPitch = pitch;

      // Clear background matching active theme
      if (isLight) {
        gl.clearColor(0.953, 0.945, 0.925, 1.0);
      } else {
        gl.clearColor(0.016, 0.017, 0.026, 1.0);
      }
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.enable(gl.BLEND);
      if (isLight) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      } else {
        gl.blendFunc(gl.ONE, gl.ONE);
      }

      // Pass 1: radial warp streaks
      if (!reducedMotion && warpSmooth > 0.02) {
        gl.useProgram(streakProg);
        gl.uniform1f(su.aspect, aspect);
        gl.uniform1f(su.yaw, effYaw);
        gl.uniform1f(su.pitch, effPitch);
        gl.uniform1f(su.zoom, zoomDepth);
        gl.uniform1f(su.warp, warpSmooth);
        gl.uniform2f(su.camOffset, camX, camY);
        gl.uniform1f(su.zSpan, Z_SPAN);
        gl.uniform1f(su.nearZ, NEAR_Z);
        gl.uniform1f(su.light, isLight ? 1.0 : 0.0);
        gl.bindVertexArray(streakVao);
        gl.drawArrays(gl.LINES, 0, TOTAL_STARS * 2);
      }

      // Pass 2: pinpoint glowing stars
      gl.useProgram(pointProg);
      gl.uniform1f(pu.aspect, aspect);
      gl.uniform1f(pu.dpr, dpr);
      gl.uniform1f(pu.yaw, effYaw);
      gl.uniform1f(pu.pitch, effPitch);
      gl.uniform1f(pu.zoom, zoomDepth);
      gl.uniform1f(pu.time, t);
      gl.uniform2f(pu.camOffset, camX, camY);
      gl.uniform1f(pu.zSpan, Z_SPAN);
      gl.uniform1f(pu.nearZ, NEAR_Z);
      gl.uniform1f(pu.light, isLight ? 1.0 : 0.0);
      gl.bindVertexArray(pointVao);
      gl.drawArrays(gl.POINTS, 0, TOTAL_STARS);
      gl.bindVertexArray(null);

      // Update projected hit candidates (primary + bright subset) for zero-overhead clicking
      const cy = Math.cos(effYaw);
      const sy = Math.sin(effYaw);
      const cp = Math.cos(effPitch);
      const sp = Math.sin(effPitch);
      const hits: ProjectedHit[] = [];

      const projectIdx = (idx: number): ProjectedHit | null => {
        const s = SWARM_STARS[idx];
        const relZ = ((((s.z - zoomDepth * 0.95 - NEAR_Z) % Z_SPAN) + Z_SPAN) % Z_SPAN) + NEAR_Z;
        const dx = s.x - camX;
        const dy = s.y - camY;
        const zc = relZ - 2.6;
        const rx = dx * cy - zc * sy;
        const rz1 = dx * sy + zc * cy + 2.6;
        const ry = dy * cp - (rz1 - 2.6) * sp;
        const depth = dy * sp + (rz1 - 2.6) * cp + 2.6;
        if (depth <= 0.16 || depth > 5.8) return null;
        const ndcX = (rx / depth) * 1.12 / aspect;
        const ndcY = (ry / depth) * 1.12;
        if (Math.abs(ndcX) > 1.05 || Math.abs(ndcY) > 1.05) return null;
        return {
          idx,
          sx: (ndcX * 0.5 + 0.5) * width,
          sy: (0.5 - ndcY * 0.5) * height,
          depth,
          primary: s.primary,
        };
      };

      // Check all primary stars + sample of brighter swarm stars for clicking/hover
      for (let i = 0; i < 420; i++) {
        const p = projectIdx(i);
        if (p) hits.push(p);
      }
      projectedRef.current = hits;

      // Sync single non-overlapping HTML label & live magnification readout
      if (now - lastUiSync > 55) {
        const nextMag = formatMagnification(zoomTargetRef.current + t * ambientCruise);
        if (nextMag !== magTextRef.current) {
          magTextRef.current = nextMag;
          setMagLabel(nextMag);
        }

        const labelIdx = hov !== null ? hov : sel;
        if (labelIdx !== null) {
          const proj = projectIdx(labelIdx);
          if (proj) {
            setActiveLabel({
              text: SWARM_STARS[labelIdx].title,
              x: Math.max(24, Math.min(width - 24, proj.sx)),
              y: Math.max(28, Math.min(height - 28, proj.sy)),
            });
          } else {
            setActiveLabel(null);
          }
        } else {
          setActiveLabel(null);
        }
        lastUiSync = now;
      }

      if (!reducedMotion && inView) {
        raf = requestAnimationFrame(render);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      isDragging = true;
      dragDist = 0;
      lastPx = e.clientX;
      lastPy = e.clientY;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isDragging) {
        const dx = e.clientX - lastPx;
        const dy = e.clientY - lastPy;
        lastPx = e.clientX;
        lastPy = e.clientY;
        dragDist += Math.hypot(dx, dy);

        const sens = 0.0038;
        yaw += dx * sens;
        pitch += dy * sens;
        yawVel = dx * sens * 0.5;
        pitchVel = dy * sens * 0.5;
        return;
      }

      const hit = findNearestStar(e.clientX, e.clientY, 26);
      hoveredRef.current = hit;
      canvas.style.cursor = hit !== null ? 'pointer' : 'grab';
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }

      if (dragDist < 5) {
        const hit = findNearestStar(e.clientX, e.clientY, 32);
        if (hit !== null) {
          setSelectedIdx(hit);
          zoomTargetRef.current += 0.55;
          warpBoostRef.current = Math.min(1.0, warpBoostRef.current + 0.55);
        } else if (selectedRef.current !== null) {
          setSelectedIdx(null);
        }
      }
      canvas.style.cursor = hoveredRef.current !== null ? 'pointer' : 'grab';
    };

    const onPointerLeave = () => {
      if (!isDragging) {
        hoveredRef.current = null;
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const step = Math.max(-120, Math.min(120, e.deltaY));
      zoomVel += -step * 0.0024;
      warpBoostRef.current = Math.min(1.2, warpBoostRef.current + Math.abs(step) * 0.006);
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting;
        if (inView && !raf && !reducedMotion) {
          raf = requestAnimationFrame(render);
        }
      },
      { threshold: 0.01 }
    );
    io.observe(stage);

    resize();
    render(performance.now());
    window.addEventListener('resize', resize);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
      gl.deleteBuffer(streakBuf);
      gl.deleteBuffer(pointBuf);
      gl.deleteVertexArray(streakVao);
      gl.deleteVertexArray(pointVao);
      gl.deleteProgram(streakProg);
      gl.deleteProgram(pointProg);
      gl.deleteShader(sVs);
      gl.deleteShader(sFs);
      gl.deleteShader(pVs);
      gl.deleteShader(pFs);
    };
  }, []);

  const handleZoomIn = () => {
    zoomTargetRef.current += 1.0;
    warpBoostRef.current = Math.min(1.2, warpBoostRef.current + 0.85);
  };

  const handleZoomOut = () => {
    zoomTargetRef.current = Math.max(-1.2, zoomTargetRef.current - 1.0);
    warpBoostRef.current = Math.min(1.0, warpBoostRef.current + 0.45);
  };

  const handleReset = () => {
    setSelectedIdx(null);
    resetCamRef.current?.();
  };

  return (
    <section className="constellation-section" aria-labelledby="constellation-heading">
      <div className="constellation-head" data-reveal="">
        <div>
          <span className="cosmos-eyebrow-mono">m31 · гиперпрыжок</span>
          <h2 id="constellation-heading" className="section-display-title">
            лети сквозь звёзды
          </h2>
        </div>
        <p className="constellation-hint">тяни мышкой, крути колесо для бесконечного полёта</p>
      </div>

      <div ref={stageRef} className="swarm-stage" data-reveal="">
        <canvas
          ref={canvasRef}
          className="swarm-canvas"
          role="img"
          aria-label="Трёхмерный поток из 4200 звёзд с бесконечным полётом и выбором разделов"
        />

        {activeLabel && (
          <div
            className="swarm-floating-label"
            style={{ left: `${activeLabel.x}px`, top: `${activeLabel.y}px` }}
            aria-hidden="true"
          >
            {activeLabel.text}
          </div>
        )}

        <div className="swarm-controls" role="group" aria-label="Управление камерой">
          <span className="swarm-mag" aria-live="polite">
            {magLabel}
          </span>
          {selectedIdx !== null && (
            <button type="button" className="swarm-ctrl-btn swarm-ctrl-btn--wide" onClick={handleReset}>
              назад в рой
            </button>
          )}
          <button
            type="button"
            className="swarm-ctrl-btn"
            onClick={handleZoomOut}
            aria-label="Отдалить камеру"
          >
            −
          </button>
          <button
            type="button"
            className="swarm-ctrl-btn"
            onClick={handleZoomIn}
            aria-label="Приблизить камеру"
          >
            +
          </button>
        </div>

        {selectedIdx === null && (
          <div className="swarm-quick-bar" aria-label="Быстрый выбор раздела">
            {PRIMARY_STARS.map((star, idx) => (
              <button
                key={star.tab}
                type="button"
                className="swarm-chip"
                onClick={() => {
                  setSelectedIdx(idx);
                  zoomTargetRef.current += 0.65;
                  warpBoostRef.current = Math.min(1.2, warpBoostRef.current + 0.65);
                }}
              >
                {star.title}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="constellation-readout" data-reveal="">
        {current ? (
          <>
            <div className="readout-left">
              <span className="readout-coord">{getMetric(current)}</span>
              <h3 className="readout-title">{current.title}</h3>
              <p className="readout-desc">{current.meaning}</p>
            </div>

            <button
              type="button"
              className="btn-orbital-primary"
              onClick={() => onNavigateTab(current.tab)}
            >
              <span>открыть {TAB_LABELS[current.tab] || current.tab}</span>
              <ArrowRightIcon />
            </button>
          </>
        ) : (
          <div className="readout-left">
            <span className="readout-coord">4 200 звёзд · webgl2 поток</span>
            <h3 className="readout-title">каждая звезда ведёт к мысли или разделу</h3>
            <p className="readout-desc">
              вращай камеру, ускоряйся колесом мыши или выбери раздел снизу, чтобы подлететь к нему
            </p>
          </div>
        )}
      </div>
    </section>
  );
};
