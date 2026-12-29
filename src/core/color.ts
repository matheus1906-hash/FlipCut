import { ALL_CURVES, TONES, WHEEL_NAMES, type ColorNode, type Wheel, type WheelName } from './types';

export type RGB = [number, number, number];

const HUE_STEP = (2 * Math.PI) / 3;

/** Desvio por canal: vermelho no topo da roda, verde e azul a 120 graus. */
export const wheelToRgb = ({ x, y, level }: Wheel): RGB => {
  const channel = (i: number) => x * Math.sin(i * HUE_STEP) + y * Math.cos(i * HUE_STEP);
  return [channel(0) + level, channel(1) + level, channel(2) + level];
};

/** Rodas no formato que o shader usa. */
export const gradeOf = (c: ColorNode): Record<WheelName, RGB> => ({
  lift: wheelToRgb(c.lift).map(v => v * 0.4) as RGB,
  gamma: wheelToRgb(c.gamma).map(v => 2 ** -v) as RGB,
  gain: wheelToRgb(c.gain).map(v => Math.max(0, 1 + v)) as RGB,
  offset: wheelToRgb(c.offset).map(v => v * 0.35) as RGB,
  dark: wheelToRgb(c.dark).map(v => v * 0.35) as RGB,
  middle: wheelToRgb(c.middle).map(v => v * 0.35) as RGB,
  bright: wheelToRgb(c.bright).map(v => v * 0.35) as RGB,
});

export const hexToRgb = (hex: string): RGB =>
  [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;

const isFlat = (w: Wheel) => !w.x && !w.y && !w.level;

/** Um nó que não muda nada pode ser pulado: menos trabalho para a placa de vídeo. */
export const isNeutral = (n: ColorNode) => !n.on || n.mix === 0 || (TONES.every(t => n[t] === 0)
  && WHEEL_NAMES.every(w => isFlat(n[w])) && !n.vignette && !((n.lutId || n.film) && n.lutMix)
  && ALL_CURVES.every(c => !n.curves[c].length));

/** Matiz, saturação e brilho de 0 a 1; é o que o qualificador compara. */
export function rgbToHsl([r, g, b]: RGB): RGB {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const hue = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hue / 6, max ? d / max : 0, 0.2126 * r + 0.7152 * g + 0.0722 * b];
}
