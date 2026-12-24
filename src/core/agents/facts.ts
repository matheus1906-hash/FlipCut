import type { Tones } from '../match';
import type { Clip, Media, Project } from '../types';
import { activeSide, mediaOf, sourceTime } from '../project';

/** Medidas de um quadro. `sharp` e `motion` só servem para comparar quadros do mesmo vídeo. */
export interface Shot { t: number; tones: Tones | null; luma: number; saturation: number; sharp: number; motion: number }
/** O que a análise viu num vídeo ou foto. */
export interface Facts { shots: Shot[]; /** Mudanças de cena, em segundos da mídia. */ cuts: number[] }
export type FactsOf = (mediaId: string) => Facts | undefined;

export const median = (list: number[]) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

/** Quadros medidos dentro do trecho usado pelo clipe. */
export function shotsOf(c: Clip, factsOf: FactsOf): Shot[] {
  const s = activeSide(c), shots = s.mediaId ? factsOf(s.mediaId)?.shots ?? [] : [];
  const inside = shots.filter(x => x.t >= s.in - 0.01 && x.t <= s.in + s.duration * s.speed + 0.01);
  if (inside.length || !shots.length) return inside;
  // Trecho menor que o intervalo entre medidas: vale a mais próxima.
  const middle = sourceTime(c, c.start + s.duration / 2);
  return [shots.reduce((a, b) => Math.abs(b.t - middle) < Math.abs(a.t - middle) ? b : a)];
}
export const isPicture = (m: Media | null) => m?.kind === 'video' || m?.kind === 'image';
export const pictureClips = (p: Project) => p.tracks.filter(t => t.kind !== 'audio').flatMap(t => t.clips).filter(c => isPicture(mediaOf(p, activeSide(c))));

/** Momentos de batida de uma música, em segundos da mídia, a partir do volume medido 50 vezes por segundo. */
export function beatsOf(levels: Float32Array, rate = 50): number[] {
  const rise = Float32Array.from(levels, (v, i) => i ? Math.max(0, v - levels[i - 1]) : 0);
  const average = (lag: number) => { let s = 0; for (let i = lag; i < rise.length; i++) s += rise[i] * rise[i - lag]; return s / Math.max(1, rise.length - lag); };
  // De 70 a 180 batidas por minuto.
  let period = 0, best = 0;
  const [from, to] = [Math.floor(rate * 60 / 180), Math.ceil(rate * 60 / 70)];
  const scores = Array.from({ length: to + 2 }, (_, lag) => lag >= from - 1 ? average(lag) + average(lag * 2) * 0.5 : 0);
  for (let lag = from; lag <= to; lag++) if (scores[lag] > best) { best = scores[lag]; period = lag; }
  if (!best || rise.length < period * 4) return [];
  // Ajuste fino: uma fração de quadro de erro por batida viraria segundos no fim da música.
  const [a, b, c] = [scores[period - 1], scores[period], scores[period + 1]], bend = a - 2 * b + c;
  const start = period + (bend < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / bend)) : 0);
  let exact = start, phase = 0, top = -1;
  for (let step = start - 0.4; step <= start + 0.4; step += 0.02) for (let o = 0; o < step; o++) {
    let sum = 0, n = 0;
    for (let i = o; i < rise.length; i += step, n++) { const k = Math.round(i); sum += Math.max(rise[k] ?? 0, (rise[k - 1] ?? 0) * 0.6, (rise[k + 1] ?? 0) * 0.6); }
    if (sum / n > top) { top = sum / n; exact = step; phase = o; }
  }
  const beats: number[] = [];
  for (let i = phase; i < levels.length; i += exact) beats.push(i / rate);
  return beats;
}
