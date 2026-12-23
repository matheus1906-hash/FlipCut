import type { Color, Wheel } from './types';

export type RGB = [number, number, number];

const HUE_STEP = (2 * Math.PI) / 3;

/** Desvio por canal: vermelho no topo da roda, verde e azul a 120 graus. */
export const wheelToRgb = ({ x, y, level }: Wheel): RGB => {
  const channel = (i: number) => x * Math.sin(i * HUE_STEP) + y * Math.cos(i * HUE_STEP);
  return [channel(0) + level, channel(1) + level, channel(2) + level];
};

/** Rodas no formato que o shader usa. */
export const gradeOf = (c: Color): { lift: RGB; gamma: RGB; gain: RGB } => ({
  lift: wheelToRgb(c.lift).map(v => v * 0.4) as RGB,
  gamma: wheelToRgb(c.gamma).map(v => 2 ** -v) as RGB,
  gain: wheelToRgb(c.gain).map(v => Math.max(0, 1 + v)) as RGB,
});

export const hexToRgb = (hex: string): RGB =>
  [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;
