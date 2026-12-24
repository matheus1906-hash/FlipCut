// Entradas de texto que mexem na camada inteira. São contas simples por quadro: o texto não é desenhado de novo.
import type { TextAnimation } from './types';

interface Placed { opacity: number; scale: number; x: number; y: number; rotation: number; tiltX: number; tiltY: number }
const smooth = (k: number) => k * k * (3 - 2 * k);
/** Passa um pouco do ponto e volta. */
const spring = (k: number) => 1 - Math.cos(k * Math.PI * 2.4) * Math.exp(-5 * k) * (1 - k);

const MOVES: Partial<Record<TextAnimation, { time: number; at(k: number, l: Placed): Partial<Placed> }>> = {
  pop: { time: 0.18, at: (k, l) => ({ scale: l.scale * (0.6 + 0.4 * smooth(k)) }) },
  fade: { time: 0.6, at: (k, l) => ({ opacity: l.opacity * smooth(k) }) },
  rise: { time: 0.5, at: (k, l) => ({ y: l.y + 0.12 * (1 - smooth(k)), opacity: l.opacity * smooth(k) }) },
  drop: { time: 0.7, at: (k, l) => ({ y: l.y - 0.6 * (1 - spring(k)), opacity: l.opacity * Math.min(1, k * 5) }) },
  slide: { time: 0.45, at: (k, l) => ({ x: l.x - 0.9 * (1 - smooth(k)) ** 2 }) },
  slam: { time: 0.28, at: (k, l) => ({ scale: l.scale * (1 + 3.2 * (1 - smooth(k)) ** 2), opacity: l.opacity * Math.min(1, k * 3) }) },
  spring: { time: 0.7, at: (k, l) => ({ scale: l.scale * Math.max(0.01, spring(k)) }) },
  turn: { time: 0.7, at: (k, l) => ({ tiltY: l.tiltY + 90 * (1 - smooth(k)), opacity: l.opacity * Math.min(1, k * 4) }) },
  flip: { time: 0.7, at: (k, l) => ({ tiltX: l.tiltX - 90 * (1 - spring(k)), opacity: l.opacity * Math.min(1, k * 4) }) },
  spin: { time: 0.6, at: (k, l) => ({ rotation: l.rotation - 200 * (1 - smooth(k)), scale: l.scale * smooth(k) }) },
  shake: { time: 0.5, at: (k, l) => ({ rotation: l.rotation + Math.sin(k * 38) * 7 * (1 - k), x: l.x + Math.sin(k * 51) * 0.015 * (1 - k) }) },
  flicker: { time: 0.6, at: (k, l) => ({ opacity: l.opacity * ([0, 1, 0.2, 1, 0.4, 0.1, 1, 0.6][Math.floor(k * 8)] ?? 1) }) },
};

export function moveText<T extends Placed>(animation: TextAnimation, local: number, l: T): T {
  const move = MOVES[animation];
  return move && local < move.time ? { ...l, ...move.at(local / move.time, l) } : l;
}
