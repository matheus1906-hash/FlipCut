// Movimentos prontos e arrumação das cópias: cada peça sabe onde está só a partir do tempo.
import * as T from 'three';
import type { Solid } from '../core/scene';
import { turnsTogether } from './rig';

export const TAU = Math.PI * 2;
/** Sorteio com semente: a mesma cena sai igual em todos os quadros e em todos os computadores. */
export const chance = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
export const ease = (k: number) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;
const overshoot = (k: number) => { const x = Math.min(1, Math.max(0, k)) - 1; return 1 + 2.7 * x ** 3 + 1.7 * x ** 2; };
export const turnOf = (s: Pick<Solid, 'rx' | 'ry' | 'rz'>): [number, number, number] => [s.rx * Math.PI / 180, s.ry * Math.PI / 180, s.rz * Math.PI / 180];
export interface Item { object: T.Object3D; home: T.Vector3; turn: T.Euler; size: number; index: number; total: number }

/** Lugar de cada peça quando há várias. */
export function home(s: Solid, i: number, n: number): { home: T.Vector3; turn: T.Euler } {
  const gap = 1.35 * s.spread * Math.max(0.2, s.size), at = new T.Vector3(), turn = new T.Euler(...(turnsTogether(s) ? [0, 0, 0] as const : turnOf(s))), angle = i / n * TAU;
  switch (s.layout) {
    case 'row': at.x = (i - (n - 1) / 2) * gap; break;
    case 'stack': at.y = (i - (n - 1) / 2) * gap * 0.8; break;
    case 'depth': at.z = -i * gap * 1.6; break;
    case 'grid': {
      const columns = Math.ceil(Math.sqrt(n * 1.6)), rows = Math.ceil(n / columns);
      at.set((i % columns - (columns - 1) / 2) * gap, ((rows - 1) / 2 - Math.floor(i / columns)) * gap * 0.78, 0);
      if (s.kind === 'building') at.set(at.x, 0, at.y);
      break;
    }
    case 'ring': { const r = Math.max(gap, gap * n / TAU); at.set(Math.sin(angle) * r, 0, Math.cos(angle) * r); turn.y = angle; break; }
    case 'globe': {
      const y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996, size = 1.6 * s.spread * Math.sqrt(n) * 0.35;
      at.set(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(size);
      turn.set(-Math.asin(y), Math.atan2(at.x, at.z), 0, 'YXZ');
      break;
    }
    case 'helix': { const a = i * 0.55, r = 1.7 * s.spread; at.set(Math.sin(a) * r, (i / Math.max(1, n - 1) - 0.5) * 4.2, Math.cos(a) * r); turn.y = a; break; }
    case 'cloud': {
      at.set((chance(i, 1) - 0.5) * 11, (chance(i, 2) - 0.5) * 7, (chance(i, 3) - 0.7) * 9).multiplyScalar(s.spread);
      turn.set(chance(i, 4) * TAU, chance(i, 5) * TAU, 0);
      break;
    }
    default: break;
  }
  return { home: at, turn };
}

export function pose(s: Solid, { object: o, home: h, turn, size, index: i, total }: Item, t: number, duration: number) {
  const m = s.motion, time = t * s.speed, a = s.amount, late = total > 1 ? i / total : 0, phase = s.layout === 'single' ? 0 : i * 0.9;
  const enter = (time - late * Math.min(1.2, total * 0.12)) / 0.8;
  // Peças que entram também saem, a menos que a cena seja curta demais para as duas coisas.
  let [x, y, z, scale] = [h.x, h.y, h.z, size], [rx, ry, rz] = [turn.x, turn.y, turn.z];
  switch (m) {
    case 'spin': ry += time * 1.1 * a + phase * 0.2; break;
    case 'turn': ry += Math.sin(time * 1.2 + phase * 0.3) * 0.55 * a; break;
    case 'float': y += Math.sin(time * 1.4 + phase) * 0.16 * a; rx += Math.sin(time * 0.9 + phase) * 0.1 * a; ry += Math.cos(time * 0.7 + phase) * 0.22 * a; break;
    case 'pulse': scale *= 1 + Math.sin(time * 5 + phase) * 0.09 * a; break;
    case 'bounce': y += Math.abs(Math.sin(time * 2.6 + phase * 0.5)) * 0.75 * a; break;
    case 'orbit': { const angle = time * 0.6 * a, c = Math.cos(angle), n = Math.sin(angle); [x, z] = [x * c + z * n, z * c - x * n]; ry += angle; break; }
    case 'tumble': rx += time * (0.6 + chance(i, 6)) * a; ry += time * (0.5 + chance(i, 7)) * a; break;
    case 'wave': y += Math.sin(time * 2.6 - i * 0.55) * 0.28 * a; rz += Math.cos(time * 2.6 - i * 0.55) * 0.08 * a; break;
    case 'rise': case 'fall': {
      const span = 9 * s.spread, way = m === 'rise' ? 1 : -1;
      y = ((h.y + way * time * (0.5 + chance(i, 8) * 0.8) * a + span / 2) % span + span) % span - span / 2;
      rx += time * (0.5 + chance(i, 6)); rz += time * (0.3 + chance(i, 7));
      break;
    }
    case 'drop': y += (1 - overshoot(enter)) * 5 * a; if (enter <= 0) scale = 0; break;
    case 'grow': scale *= Math.max(0, overshoot(enter)); break;
    case 'flip': ry += (1 - ease(enter)) * Math.PI * a; rx += (1 - ease(enter)) * 1.2 * a; scale *= ease(enter * 2); break;
    case 'gather': { const away = (1 - ease(enter * 0.7)) * a; x += (chance(i, 1) - 0.5) * 12 * away; y += (chance(i, 2) - 0.5) * 9 * away; z += (chance(i, 3) - 0.2) * 9 * away; rx += away * 5 * chance(i, 4); ry += away * 6 * chance(i, 5); break; }
    case 'slide': x += (1 - ease(enter)) * 9 * a; break;
    default: break;
  }
  if ((m === 'drop' || m === 'grow' || m === 'flip' || m === 'gather' || m === 'slide') && duration > 2.5) scale *= 1 - ease((t - duration + 0.45) / 0.45) ;
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz, turn.order);
  o.scale.setScalar(Math.max(1e-4, scale));
  if (s.kind === 'building') o.scale.y *= (0.5 + chance(i, 3) ** 2 * 3.5) * s.thick * 4;
}

