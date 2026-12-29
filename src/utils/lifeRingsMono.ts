export const MONO_CHIP_PALETTE: readonly string[] = [
  '#f5f7fa',
  '#dde3ec',
  '#c6cedb',
  '#eceff4',
  '#b4becd',
  '#d2d9e4',
];

function parseHexRgb(raw: string): [number, number, number] | null {
  const s = raw.trim().toLowerCase();
  const m3 = /^#([0-9a-f]{3})$/.exec(s);
  if (m3) {
    const [r, g, b] = m3[1].split('').map((ch) => parseInt(ch + ch, 16));
    return [r, g, b];
  }
  const m6 = /^#([0-9a-f]{6})$/.exec(s);
  if (m6) {
    const h = m6[1];
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
    ];
  }
  return null;
}

export function isMonochromeColor(color: unknown): boolean {
  if (typeof color !== 'string') return false;
  const rgb = parseHexRgb(color);
  if (!rgb) return false;
  const max = Math.max(rgb[0], rgb[1], rgb[2]);
  const min = Math.min(rgb[0], rgb[1], rgb[2]);
  if (max === 0) return false;
  const saturation = (max - min) / max;
  const value = max / 255;
  return saturation <= 0.16 && value >= 0.45;
}

export function normalizeRingColor(color: unknown, index: number): string {
  if (isMonochromeColor(color)) {
    return (color as string).trim().toLowerCase();
  }
  const safeIdx = Number.isFinite(index) && index >= 0 ? Math.floor(index) : 0;
  return MONO_CHIP_PALETTE[safeIdx % MONO_CHIP_PALETTE.length];
}

export function normalizeLifeRingsList<T extends { id: string; name: string; color: string }>(
  raw: unknown
): T[] {
  if (!Array.isArray(raw)) return [];
  const valid = raw.filter(
    (r): r is T => Boolean(r && typeof r === 'object' && typeof (r as { id?: unknown }).id === 'string' && typeof (r as { name?: unknown }).name === 'string')
  );
  return valid.map((ring, idx) => ({
    ...ring,
    color: normalizeRingColor(ring.color, idx),
  }));
}
