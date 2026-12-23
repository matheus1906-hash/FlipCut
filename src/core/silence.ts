/** Medições de volume (RMS) por segundo de áudio. */
export const LEVELS_PER_SECOND = 50;

export interface SilenceOptions {
  /** Volume abaixo do qual é silêncio, em dBFS. */
  threshold: number;
  minDuration: number;
  /** Respiro mantido antes e depois da fala. */
  padding: number;
}

export const DEFAULT_SILENCE: SilenceOptions = { threshold: -38, minDuration: 0.5, padding: 0.12 };

/** Trechos silenciosos, em segundos da mídia. */
export function findSilences(levels: Float32Array, o: SilenceOptions = DEFAULT_SILENCE): [number, number][] {
  const limit = 10 ** (o.threshold / 20);
  const found: [number, number][] = [];
  let from = -1;
  for (let i = 0; i <= levels.length; i++) {
    if (i < levels.length && levels[i] < limit) { if (from < 0) from = i; continue; }
    if (from >= 0) {
      const start = from / LEVELS_PER_SECOND, end = i / LEVELS_PER_SECOND;
      // Nas pontas da mídia não há fala para dar respiro.
      const a = from === 0 ? start : start + o.padding;
      const b = i === levels.length ? end : end - o.padding;
      if (end - start >= o.minDuration && b > a) found.push([a, b]);
      from = -1;
    }
  }
  return found;
}
