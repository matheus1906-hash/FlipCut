// Rastreio de pontos: segue um detalhe da imagem quadro a quadro e transforma o caminho em quadros-chave.
import type { Keyframe } from './types';

export interface Gray { width: number; height: number; data: Float32Array }
export interface Spot { x: number; y: number; /** Semelhança com o ponto original, de 0 a 1. */ sure: number }
const HALF = 12, REACH = 22, SIDE = HALF * 2 + 1;
const LOST = 0.5, FRESH = 0.86;

export function toGray(rgba: Uint8ClampedArray, width: number, height: number): Gray {
  const data = new Float32Array(width * height);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114;
  return { width, height, data };
}

interface Patch { values: Float32Array; norm: number }
/** Recorte em volta do ponto, sem a média: mudanças de luz não atrapalham. */
function patchAt(g: Gray, cx: number, cy: number): Patch {
  const values = new Float32Array(SIDE * SIDE);
  let sum = 0;
  for (let y = 0, i = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++, i++) {
    const px = Math.min(g.width - 1.001, Math.max(0, cx + x - HALF)), py = Math.min(g.height - 1.001, Math.max(0, cy + y - HALF)), ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy, at = iy * g.width + ix;
    sum += values[i] = (g.data[at] * (1 - fx) + g.data[at + 1] * fx) * (1 - fy) + (g.data[at + g.width] * (1 - fx) + g.data[at + g.width + 1] * fx) * fy;
  }
  const mean = sum / values.length;
  let square = 0;
  for (let i = 0; i < values.length; i++) { values[i] -= mean; square += values[i] ** 2; }
  return { values, norm: Math.sqrt(square) };
}
const alike = (a: Patch, b: Patch) => { let s = 0; for (let i = 0; i < a.values.length; i++) s += a.values[i] * b.values[i]; return s / (a.norm * b.norm || 1); };

/** Contraste do lugar: áreas lisas não dão para seguir. */
export const isTrackable = (g: Gray, x: number, y: number) => patchAt(g, x, y).norm / SIDE > 4;

export class PointTracker {
  private first: Patch; private last: Patch;
  private speed = { x: 0, y: 0 };
  at: Spot;
  constructor(frame: Gray, x: number, y: number) { this.first = this.last = patchAt(frame, x, y); this.at = { x, y, sure: 1 }; }

  private best(frame: Gray, model: Patch, x: number, y: number, reach: number, step: number): Spot {
    let best: Spot = { x, y, sure: -1 };
    for (let dy = -reach; dy <= reach; dy += step) for (let dx = -reach; dx <= reach; dx += step) {
      if (x + dx < 0 || y + dy < 0 || x + dx >= frame.width || y + dy >= frame.height) continue;
      // Empate vai para o mais perto: textura repetida não puxa o ponto para longe.
      const sure = alike(model, patchAt(frame, x + dx, y + dy)) - Math.hypot(dx, dy) * 0.0006;
      if (sure > best.sure) best = { x: x + dx, y: y + dy, sure };
    }
    return best;
  }

  next(frame: Gray): Spot {
    const x = this.at.x + this.speed.x, y = this.at.y + this.speed.y;
    let found = this.best(frame, this.last, x, y, REACH, 3);
    found = this.best(frame, this.last, found.x, found.y, 3, 1);
    // O ponto original corrige o desvio que se acumula de um quadro para o outro.
    const origin = this.best(frame, this.first, found.x, found.y, 2, 1), model = origin.sure > FRESH ? this.first : this.last;
    if (origin.sure > FRESH) found = origin;
    found = this.best(frame, model, found.x, found.y, 0.5, 0.25);
    if (found.sure < LOST) { this.at = { ...this.at, x: Math.min(frame.width - 1, Math.max(0, x)), y: Math.min(frame.height - 1, Math.max(0, y)), sure: Math.max(0, found.sure) }; this.speed = { x: this.speed.x * 0.8, y: this.speed.y * 0.8 }; return this.at; }
    this.speed = { x: found.x - this.at.x, y: found.y - this.at.y };
    this.last = patchAt(frame, found.x, found.y);
    return this.at = found;
  }
}

/** Posição do ponto na tela do projeto, em frações, a cada instante do clipe. */
export interface Path { t: number; points: { x: number; y: number }[] }
export interface Motion { t: number; x: number; y: number; scale: number; rotation: number }

type Point = { x: number; y: number };
const middleOf = (points: Point[]): Point => ({ x: points.reduce((s, q) => s + q.x, 0) / points.length, y: points.reduce((s, q) => s + q.y, 0) / points.length });

/** Melhor posição, giro e tamanho que levam `from` até `to`, em unidades de altura da tela. */
function fit(from: Point[], to: Point[]) {
  const a = middleOf(from), b = middleOf(to);
  let along = 0, across = 0, size = 0;
  from.forEach((p, i) => { const [px, py, qx, qy] = [p.x - a.x, p.y - a.y, to[i].x - b.x, to[i].y - b.y]; along += px * qx + py * qy; across += px * qy - py * qx; size += px * px + py * py; });
  const angle = size > 1e-6 ? Math.atan2(across, along) : 0, scale = size > 1e-6 ? Math.hypot(along, across) / size : 1;
  const [c, n] = [Math.cos(angle) * scale, Math.sin(angle) * scale];
  return { angle, scale, apply: (p: Point): Point => ({ x: b.x + (p.x - a.x) * c - (p.y - a.y) * n, y: b.y + (p.x - a.x) * n + (p.y - a.y) * c }) };
}

/**
 * Com um ponto, só posição. Com mais, também giro e tamanho; a partir de quatro, os que fogem do conjunto não contam.
 * `about`: lugar cujo caminho interessa; sem ele, o meio dos pontos. `aspect`: largura ÷ altura da tela.
 */
export function motionOf(path: Path[], aspect: number, about?: Point): Motion[] {
  if (!path.length) return [];
  const square = (p: Point): Point => ({ x: p.x * aspect, y: p.y }), start = path[0].points.map(square), centre = about ? square(about) : middleOf(start);
  let turns = 0, before = 0;
  return path.map(({ t, points }) => {
    const now = points.map(square);
    let found = fit(start, now);
    if (now.length >= 4) {
      const off = now.map((p, i) => { const q = found.apply(start[i]); return Math.hypot(p.x - q.x, p.y - q.y); }), usual = [...off].sort((a, b) => a - b)[now.length >> 1];
      const good = now.map((_, i) => i).filter(i => off[i] <= usual * 2.5 + 1e-4);
      if (good.length >= 3) found = fit(good.map(i => start[i]), good.map(i => now[i]));
    }
    let angle = found.angle * 180 / Math.PI + turns;
    while (angle - before > 180) { angle -= 360; turns -= 360; }
    while (angle - before < -180) { angle += 360; turns += 360; }
    before = angle;
    const at = found.apply(centre);
    return { t, x: (at.x - centre.x) / aspect, y: at.y - centre.y, scale: found.scale, rotation: angle };
  });
}

/** Guarda só os quadros-chave que fazem diferença (Ramer–Douglas–Peucker). */
export function thin(points: [t: number, v: number][], tolerance: number): Keyframe[] {
  const keep = new Set([0, points.length - 1]), todo: [number, number][] = [[0, points.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop()!, [ta, va] = points[a], [tb, vb] = points[b];
    let worst = tolerance, at = -1;
    for (let i = a + 1; i < b; i++) { const off = Math.abs(points[i][1] - (va + (vb - va) * (points[i][0] - ta) / (tb - ta || 1))); if (off > worst) { worst = off; at = i; } }
    if (at > 0) { keep.add(at); todo.push([a, at], [at, b]); }
  }
  return points.length ? [...keep].sort((a, b) => a - b).map(i => ({ t: points[i][0], v: points[i][1], ease: 'linear' })) : [];
}

const average = (values: number[], reach: number) => values.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - reach); j <= Math.min(values.length - 1, i + reach); j++) { const w = 1 - Math.abs(j - i) / (reach + 1); s += values[j] * w; n += w; } return s / n; });

/**
 * Tira o tremor. `lock` prende a imagem no lugar; sem ele, o movimento que a pessoa quis fazer fica e só o tremor sai.
 * `motion` é o caminho do centro da tela. Devolve também quanto ampliar para as bordas não aparecerem.
 */
export function steady(motion: Motion[], lock: boolean, reach: number, aspect: number): { shift: Motion[]; zoom: number } {
  const wanted = (key: 'x' | 'y' | 'rotation') => { const v = motion.map(m => m[key]); return lock ? v.map(() => v[0]) : average(v, reach); };
  const [x, y, turn] = [wanted('x'), wanted('y'), wanted('rotation')];
  const moves = motion.map((m, i) => {
    const rotation = turn[i] - m.rotation, a = rotation * Math.PI / 180, [c, n] = [Math.cos(a), Math.sin(a)], [px, py] = [m.x * aspect, m.y];
    return { t: m.t, x: x[i] - (px * c - py * n) / aspect, y: y[i] - (px * n + py * c), scale: 1, rotation };
  });
  const most = (key: 'x' | 'y' | 'rotation') => moves.reduce((m, q) => Math.max(m, Math.abs(q[key])), 0);
  const zoom = Math.min(2, 1 + 2 * Math.max(most('x'), most('y')) + Math.sin(Math.min(45, most('rotation')) * Math.PI / 180) * Math.max(aspect, 1 / aspect));
  return { zoom, shift: moves.map(m => ({ ...m, x: m.x * zoom, y: m.y * zoom })) };
}

/** Lugares com bastante detalhe, espalhados pela imagem. */
export function goodSpots(g: Gray, columns = 5, rows = 3): Point[] {
  const spots: Point[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    let best = { x: 0, y: 0, power: 0 };
    const [w, h] = [g.width / columns, g.height / rows];
    for (let y = r * h + h * 0.2; y < (r + 0.9) * h; y += 9) for (let x = c * w + w * 0.2; x < (c + 0.9) * w; x += 9) { const power = cornerAt(g, x, y); if (power > best.power) best = { x, y, power }; }
    if (best.power > 30) spots.push({ x: best.x, y: best.y });
  }
  return spots;
}
/** Só um canto prende nas duas direções; uma linha reta deixa o ponto escorregar. */
function cornerAt(g: Gray, x: number, y: number) {
  const { values } = patchAt(g, x, y);
  let xx = 0, yy = 0, xy = 0;
  for (let j = 1; j < SIDE - 1; j++) for (let i = 1; i < SIDE - 1; i++) { const at = j * SIDE + i, dx = values[at + 1] - values[at - 1], dy = values[at + SIDE] - values[at - SIDE]; xx += dx * dx; yy += dy * dy; xy += dx * dy; }
  return ((xx + yy) / 2 - Math.hypot((xx - yy) / 2, xy)) / (SIDE * SIDE);
}
