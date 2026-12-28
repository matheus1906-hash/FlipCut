// Entrada e saída suaves, ajustadas arrastando no próprio clipe.
import { activeSide, clamp, findClip, mediaOf } from './project';
import type { FadeCurve, Project, Side } from './types';

/** Quanto já apareceu, de 0 a 1, quando `k` do caminho passou. */
const CURVES: Record<FadeCurve, (k: number) => number> = {
  linear: k => k,
  smooth: k => k * k * (3 - 2 * k),
  fast: k => 1 - (1 - k) ** 2,
  slow: k => k * k,
  sharp: k => 0.5 + 4 * (k - 0.5) ** 3,
};
export const curveAt = (curve: FadeCurve, k: number) => CURVES[curve](clamp(k, 0, 1));

const level = (side: Side, local: number, enter: number, leave: number) =>
  (enter ? curveAt(side.curveIn, local / enter) : 1) * (leave ? curveAt(side.curveOut, (side.duration - local) / leave) : 1);
/** `entering`: uma transição já faz a entrada. */
export const pictureFade = (side: Side, local: number, entering = false) => level(side, local, entering ? 0 : side.showIn, side.showOut);
export const soundFade = (side: Side, local: number) => level(side, local, side.fadeIn, side.fadeOut);

/** `cross` é a transição que vem do clipe anterior. */
export type FadeEdge = 'in' | 'out' | 'cross';
const MIN_CROSS = 0.05, MAX_CROSS = 10;

export interface Fades { in: number; out: number; cross: number }
/** Numa trilha de áudio vale o som; nas outras, a imagem. */
export function fadesOf(p: Project, id: string): Fades {
  const { clip, track } = findClip(p, id)!, s = activeSide(clip), sound = track.kind === 'audio';
  const cut = (v: number) => Math.min(v, s.duration);
  return { in: cut(sound ? s.fadeIn : s.showIn), out: cut(sound ? s.fadeOut : s.showOut), cross: cut(clip.transition?.duration ?? 0) };
}

/** Muda a duração em `delta` segundos e devolve quanto realmente mudou. Num vídeo com som, imagem e som andam juntos. */
export function stretchFade(p: Project, id: string, edge: FadeEdge, delta: number): number {
  const { clip, track } = findClip(p, id)!, s = activeSide(clip), now = fadesOf(p, id);
  if (edge === 'cross') {
    if (!clip.transition) return 0;
    clip.transition.duration = clamp(now.cross + delta, MIN_CROSS, Math.min(MAX_CROSS, s.duration));
    return clip.transition.duration - now.cross;
  }
  // A entrada e a saída dividem o clipe: uma nunca passa por cima da outra.
  const value = clamp(now[edge] + delta, 0, Math.max(0, s.duration - (edge === 'in' ? now.out : now.in)));
  const sound = track.kind === 'audio';
  if (edge === 'in') { if (!sound) s.showIn = value; if (sound || mediaOf(p, s)?.hasAudio) s.fadeIn = value; }
  else { if (!sound) s.showOut = value; if (sound || mediaOf(p, s)?.hasAudio) s.fadeOut = value; }
  return value - now[edge];
}

export function curveOf(p: Project, id: string, edge: FadeEdge): FadeCurve {
  const { clip } = findClip(p, id)!, s = activeSide(clip);
  return edge === 'cross' ? clip.transition?.curve ?? 'smooth' : edge === 'in' ? s.curveIn : s.curveOut;
}
export function setFadeCurve(p: Project, id: string, edge: FadeEdge, curve: FadeCurve) {
  const { clip } = findClip(p, id)!, s = activeSide(clip);
  if (edge === 'in') s.curveIn = curve; else if (edge === 'out') s.curveOut = curve; else if (clip.transition) clip.transition.curve = curve;
}
export function clearFade(p: Project, id: string, edge: FadeEdge) {
  if (edge === 'cross') findClip(p, id)!.clip.transition = null; else stretchFade(p, id, edge, -Infinity);
}
