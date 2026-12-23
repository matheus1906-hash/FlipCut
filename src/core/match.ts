// Iguala cores comparando como os tons se distribuem em duas imagens.
import { clamp, makeNode, neutralCurves } from './project';
import type { ColorNode, Point } from './types';

const SHARES = [0.01, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99];
/** Quase preto: barras laterais e fundo vazio não contam. */
const EMPTY = 6;
/** Distância mínima entre pontos da curva; menos que isso cria degraus na imagem. */
const GAP = 0.03;
/** Contraste máximo que a correção pode criar. */
const MAX_SLOPE = 3;

/** Nível de cada canal abaixo do qual fica cada fração dos pixels. */
export type Tones = [red: number[], green: number[], blue: number[]];

/** Null quando a imagem está vazia. */
export function tonesOf(pixels: Uint8ClampedArray): Tones | null {
  const bins = [0, 1, 2].map(() => new Uint32Array(256));
  let count = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) < EMPTY) continue;
    for (let ch = 0; ch < 3; ch++) bins[ch][pixels[i + ch]]++;
    count++;
  }
  if (!count) return null;
  return bins.map(b => {
    let level = 0, below = b[0];
    return SHARES.map(share => {
      while (below < share * count && level < 255) below += b[++level];
      return level / 255;
    });
  }) as Tones;
}

function curveFrom(source: number[], target: number[]): Point[] {
  const points: Point[] = [];
  source.forEach((x, i) => {
    const last = points[points.length - 1];
    if (last && x - last.x < GAP) return;
    const y = last ? clamp(target[i], last.y, last.y + (x - last.x) * MAX_SLOPE) : target[i];
    points.push({ x, y: clamp(y, 0, 1) });
  });
  if (points.length < 2) return [];
  // Fora da faixa medida a curva segue até os extremos, sem achatar pretos e brancos.
  if (points[0].x > GAP) points.unshift({ x: 0, y: 0 });
  if (points[points.length - 1].x < 1 - GAP) points.push({ x: 1, y: 1 });
  return points;
}

/** Nó que leva as cores medidas em `source` às de `target`. */
export function matchNode(source: Tones, target: Tones, name: string): ColorNode {
  const [red, green, blue] = source.map((tones, ch) => curveFrom(tones, target[ch]));
  return { ...makeNode(name), curves: { ...neutralCurves(), red, green, blue } };
}

/** Alvo do equilíbrio automático: a mesma distribuição nos três canais, usando toda a faixa de luz. */
export function balancedTones(tones: Tones): Tones {
  const mean = SHARES.map((_, i) => (tones[0][i] + tones[1][i] + tones[2][i]) / 3);
  const [low, high] = [mean[0], mean[mean.length - 1]];
  const stretch = Math.min(1.6, 0.95 / Math.max(0.1, high - low));
  const even = mean.map(v => clamp(0.02 + (v - low) * stretch, 0, 1));
  return [even, even, even];
}
