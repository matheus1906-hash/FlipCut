// Transforma onde as pessoas e os bichos aparecem num movimento de câmera calmo, que mantém quem importa dentro do quadro.
import { valueAt } from './animate';
import type { Subject, SubjectKind } from './subjects';
import type { Keyframe, Project, Side } from './types';

export const FOLLOWS = { auto: 'Quem aparece mais', face: 'Rosto', person: 'Pessoa', animal: 'Bicho', center: 'Centro da imagem' } as const;
export type Follow = keyof typeof FOLLOWS;
export interface Sight { /** Segundos desde o início do clipe. */ t: number; found: Subject[]; /** Aqui começa outra cena da filmagem. */ cut: boolean }
interface Focus { t: number; x: number; y: number }

const WEIGHT: Record<SubjectKind, number> = { face: 2, animal: 1.6, person: 1 };
/** Movimento menor que isto, em frações do quadro, não vale mexer a câmera. */
const STILL = 0.24;
const CALM = 0.55, TOLERANCE = 0.012;
/** Altura do rosto no quadro: um pouco acima do meio. */
const EYE_LEVEL = 0.42;

const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const headOf = ({ kind, box, head }: Subject) => head ?? ({ x: box.x + box.width / 2, y: box.y + box.height * (kind === 'face' ? 0.5 : kind === 'animal' ? 0.35 : 0.2) });

/** Escolhe uma só pessoa ou bicho por quadro, preferindo quem já estava sendo seguido. */
function choose(sights: Sight[], follow: Follow): (Focus | null)[] {
  let last: Focus | null = null;
  return sights.map(({ t, found, cut }) => {
    if (cut) last = null;
    let best: Focus | null = null, most = 0;
    for (const s of found) {
      if (follow !== 'auto' && s.kind !== follow) continue;
      const at = headOf(s), near = last ? Math.max(0.15, 1 - 2.5 * Math.hypot(at.x - last.x, at.y - last.y)) : 1;
      const value = s.score * WEIGHT[s.kind] * Math.sqrt(s.box.width * s.box.height) * near;
      if (value > most) { most = value; best = { t, ...at }; }
    }
    if (best) last = best;
    return best;
  });
}

/** Média das vizinhas, com mais peso para as próximas: tira o tremor da busca. */
const soften = (list: Focus[], pick: (f: Focus) => number) => list.map(({ t }) => {
  let sum = 0, all = 0;
  for (const f of list) { const w = Math.exp(-(((f.t - t) / CALM) ** 2) / 2); sum += pick(f) * w; all += w; }
  return sum / all;
});

/** Guarda só os pontos que mudam o caminho. */
function thin(points: { t: number; v: number }[]): { t: number; v: number }[] {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points[points.length - 1]];
  let far = 0, at = 0;
  for (let i = 1; i < points.length - 1; i++) { const p = points[i], d = Math.abs(p.v - (a.v + (b.v - a.v) * (p.t - a.t) / (b.t - a.t))); if (d > far) { far = d; at = i; } }
  return far <= TOLERANCE ? [a, b] : [...thin(points.slice(0, at + 1)).slice(0, -1), ...thin(points.slice(at))];
}

export interface Framing { scale: number; x: number; y: number; keys: { x: Keyframe[]; y: Keyframe[] }; /** Em quantos dos quadros vistos havia alguém. */ seen: number }

/** Tamanho que cobre a tela inteira, sem faixas. */
export const coverScale = (p: Pick<Project, 'width' | 'height'>, m: { width: number; height: number }) => {
  const a = p.width / m.width, b = p.height / m.height;
  return Math.max(a, b) / Math.min(a, b);
};

/** Calcula tamanho e posição para preencher a tela seguindo quem aparece. */
export function framing(p: Pick<Project, 'width' | 'height'>, media: { width: number; height: number }, sights: Sight[], follow: Follow, mirror = false): Framing {
  const scale = Math.ceil(coverScale(p, media) * 1000) / 1000, k = Math.min(p.width / media.width, p.height / media.height) * scale, w = media.width * k / p.width, h = media.height * k / p.height;
  const limit = (v: number, size: number) => { const most = Math.max(0, (size - 1) / 2); return Math.round(Math.min(most, Math.max(-most, v)) * 1e4) / 1e4; };
  const place = (x: number, y: number) => ({ x: limit(w * (0.5 - (mirror ? 1 - x : x)), w), y: limit(EYE_LEVEL - 0.5 + h * (0.5 - y), h) });
  const found = follow === 'center' ? sights.map(() => null) : choose(sights, follow), seen = found.filter(Boolean).length, keys: Framing['keys'] = { x: [], y: [] };
  const shots: Focus[][] = [];
  let from = 0;
  for (let i = 1; i <= sights.length; i++) if (i === sights.length || sights[i].cut) {
    const known = found.slice(from, i).filter(f => f !== null);
    // Sem ninguém à vista, fica no centro; quem sumiu por um instante continua onde estava.
    shots.push(known.length ? sights.slice(from, i).map(({ t }) => ({ ...known.reduce((near, f) => Math.abs(f.t - t) < Math.abs(near.t - t) ? f : near), t })) : [{ t: sights[from].t, x: 0.5, y: 0.5 }]);
    from = i;
  }
  const starts = shots.map(s => s[0].t);
  for (const axis of ['x', 'y'] as const) shots.forEach((shot, n) => {
    const size = axis === 'x' ? w : h, on = shot.map(f => f[axis]), range = (Math.max(...on) - Math.min(...on)) * size;
    const list = range <= STILL ? [{ t: starts[n], v: place(middle(shot.map(f => f.x)), middle(shot.map(f => f.y)))[axis] }]
      : thin(soften(shot, f => f[axis]).map((v, i) => ({ t: shot[i].t, v: place(axis === 'x' ? v : 0.5, axis === 'y' ? v : 0.5)[axis] })));
    // Dentro da cena o movimento é contínuo; na troca de cena, a câmera já aparece no lugar novo.
    keys[axis].push(...list.map(({ t, v }, i): Keyframe => ({ t, v, ease: i === list.length - 1 ? 'hold' : 'linear' })));
  });
  const still = (list: Keyframe[]) => list.every(f => f.v === list[0].v);
  const first = { x: keys.x[0]?.v ?? 0, y: keys.y[0]?.v ?? 0 };
  return { scale, ...first, keys: { x: still(keys.x) ? [] : keys.x, y: still(keys.y) ? [] : keys.y }, seen: sights.length ? seen / sights.length : 0 };
}

/** Aplica no clipe. Os pontos ficam na linha do tempo e nos ajustes, para acertar à mão. */
export function applyFraming(s: Side, f: Framing) {
  Object.assign(s, { scale: f.scale, x: f.x, y: f.y, fillBlur: false });
  delete s.keys.scale;
  for (const axis of ['x', 'y'] as const) if (f.keys[axis].length) s.keys[axis] = structuredClone(f.keys[axis]); else delete s.keys[axis];
}
/** Mostra a imagem inteira, com ela mesma borrada atrás. */
export function applyWhole(s: Side) {
  Object.assign(s, { scale: 1, x: 0, y: 0, fillBlur: true });
  for (const prop of ['scale', 'x', 'y'] as const) delete s.keys[prop];
}

/** A imagem cobre a tela inteira neste instante? */
export function covers(p: Pick<Project, 'width' | 'height'>, media: { width: number; height: number }, s: Side, t: number) {
  const k = Math.min(p.width / media.width, p.height / media.height) * valueAt(s, 'scale', t), w = media.width * k / p.width, h = media.height * k / p.height;
  return w / 2 - Math.abs(valueAt(s, 'x', t)) >= 0.495 && h / 2 - Math.abs(valueAt(s, 'y', t)) >= 0.495;
}
