import type { Point } from './types';

/** Amostra uma curva cúbica monotônica: passa por todos os pontos sem criar ondulações. */
export function sampleCurve(points: Point[], count: number, neutral: (x: number) => number): Float32Array {
  const at = (i: number) => i / (count - 1);
  if (points.length < 2) {
    const shift = points.length ? points[0].y - neutral(points[0].x) : 0;
    return Float32Array.from({ length: count }, (_, i) => neutral(at(i)) + shift);
  }
  const p = [...points].sort((a, b) => a.x - b.x);
  const slopes = p.slice(1).map((q, i) => (q.y - p[i].y) / Math.max(1e-6, q.x - p[i].x));
  const tangents = p.map((_, i) => {
    if (i === 0) return slopes[0];
    if (i === p.length - 1) return slopes[i - 1];
    const [a, b] = [slopes[i - 1], slopes[i]];
    return a * b <= 0 ? 0 : 2 * a * b / (a + b);
  });
  let k = 0;
  return Float32Array.from({ length: count }, (_, i) => {
    const x = at(i);
    if (x <= p[0].x) return p[0].y;
    if (x >= p[p.length - 1].x) return p[p.length - 1].y;
    while (x > p[k + 1].x) k++;
    const width = p[k + 1].x - p[k].x, t = (x - p[k].x) / width, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[k].y + (t3 - 2 * t2 + t) * width * tangents[k]
      + (3 * t2 - 2 * t3) * p[k + 1].y + (t3 - t2) * width * tangents[k + 1];
  });
}

/** Curva por saturação ou brilho: neutra em 0,5, sem dar a volta. */
export const sampleLevelCurve = (points: Point[], count: number) => sampleCurve(points, count, () => 0.5);

/** Curva por matiz: a cor dá a volta, então o fim precisa encontrar o começo. */
export function sampleHueCurve(points: Point[], count: number): Float32Array {
  const around = points.length ? [-1, 0, 1].flatMap(turn => points.map(p => ({ x: (p.x + turn + 1) / 3, y: p.y }))) : [];
  return sampleCurve(around, count * 3, () => 0.5).slice(count, count * 2);
}
