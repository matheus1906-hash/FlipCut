import type { AnimatedProp, Ease, Handles, Keyframe, Side } from './types';

const SAME_KEY = 1 / 120;
/** Menor distância entre dois pontos arrastados. */
const KEY_GAP = 1 / 60;

/** Alças de quem ainda não mexeu nelas: o mesmo desenho do ritmo suave. */
export const SOFT_HANDLES: Handles = [1 / 3, 0, 2 / 3, 1];
const bezier = (a: number, b: number, s: number) => 3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s * s * b + s ** 3;
/** Curva com alças. O x sempre cresce, porque as alças ficam entre 0 e 1: a busca pela metade acha o ponto certo. */
export function curveAt([x1, y1, x2, y2]: Handles, k: number): number {
  let low = 0, high = 1;
  for (let i = 0; i < 24; i++) { const s = (low + high) / 2; if (bezier(x1, x2, s) < k) low = s; else high = s; }
  return bezier(y1, y2, (low + high) / 2);
}
function bounce(k: number): number {
  const n = 7.5625, d = 2.75;
  if (k < 1 / d) return n * k * k;
  const [shift, base] = k < 2 / d ? [1.5, 0.75] : k < 2.5 / d ? [2.25, 0.9375] : [2.625, 0.984375];
  return n * (k - shift / d) ** 2 + base;
}
const EASING: Record<Exclude<Ease, 'curve'>, (k: number) => number> = {
  linear: k => k,
  smooth: k => k * k * (3 - 2 * k),
  hold: () => 0,
  in: k => k ** 3,
  out: k => 1 - (1 - k) ** 3,
  back: k => 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2,
  bounce,
  elastic: k => k === 0 || k === 1 ? k : 2 ** (-10 * k) * Math.sin((k * 10 - 0.75) * 2 * Math.PI / 3) + 1,
};
/** Quanto do caminho até o próximo ponto já foi feito, com `k` do tempo passado. */
export const easeAt = ({ ease, curve }: Pick<Keyframe, 'ease' | 'curve'>, k: number) => ease === 'curve' ? curveAt(curve ?? SOFT_HANDLES, k) : EASING[ease](k);

/** Valor da propriedade em `t` segundos após o início do clipe. */
export const valueAt = (s: Side, prop: AnimatedProp, t: number): number => keyedAt(s.keys[prop], s[prop], t);

/** Valor de uma lista de keyframes em `t`; sem keyframes, `still`. */
export function keyedAt(keys: Keyframe[] | undefined, still: number, t: number): number {
  if (!keys?.length) return still;
  const next = keys.findIndex(k => k.t > t);
  if (next === 0) return keys[0].v;
  if (next < 0) return keys[keys.length - 1].v;
  const [a, b] = [keys[next - 1], keys[next]];
  return a.v + (b.v - a.v) * easeAt(a, (t - a.t) / (b.t - a.t));
}

export const keyAt = (s: Side, prop: AnimatedProp, t: number): Keyframe | null =>
  s.keys[prop]?.find(k => Math.abs(k.t - t) < SAME_KEY) ?? null;

function putKey(s: Side, prop: AnimatedProp, t: number, v: number) {
  const key = keyAt(s, prop, t);
  if (key) { key.v = v; return; }
  const keys = s.keys[prop] ??= [];
  keys.push({ t, v, ease: 'smooth' });
  keys.sort((a, b) => a.t - b.t);
}

/** Propriedade animada recebe um keyframe em `t`; a fixa apenas muda de valor. */
export function setValue(s: Side, prop: AnimatedProp, t: number, v: number) {
  if (s.keys[prop]?.length) putKey(s, prop, t, v); else s[prop] = v;
}

export function toggleKey(s: Side, prop: AnimatedProp, t: number) {
  const key = keyAt(s, prop, t);
  if (!key) { putKey(s, prop, t, valueAt(s, prop, t)); return; }
  const left = s.keys[prop]!.filter(k => k !== key);
  if (left.length) s.keys[prop] = left;
  else { delete s.keys[prop]; s[prop] = key.v; }
}

/** Leva os keyframes do instante `from` para `to`, sem passar pelos vizinhos nem sair do clipe. Devolve onde ficaram. */
export function moveKeys(s: Side, from: number, to: number): number {
  const all = Object.values(s.keys).flat(), moving = all.filter(k => Math.abs(k.t - from) < SAME_KEY), rest = all.filter(k => !moving.includes(k)).map(k => k.t);
  if (!moving.length) return from;
  const low = Math.max(0, ...rest.filter(t => t < from).map(t => t + KEY_GAP)), high = Math.min(s.duration, ...rest.filter(t => t > from).map(t => t - KEY_GAP));
  const at = low > high ? from : Math.min(high, Math.max(low, to));
  for (const k of moving) k.t = at;
  return at;
}

/** Reposiciona todos os keyframes: usado ao cortar, aparar e mudar a velocidade. */
export function retimeKeys(s: Side, retime: (t: number) => number) {
  for (const keys of Object.values(s.keys)) for (const k of keys) k.t = retime(k.t);
}
