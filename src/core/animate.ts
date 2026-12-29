import type { AnimatedProp, Ease, Keyframe, Side } from './types';

const SAME_KEY = 1 / 120;
/** Menor distância entre dois pontos arrastados. */
const KEY_GAP = 1 / 60;

const EASING: Record<Ease, (k: number) => number> = {
  linear: k => k,
  smooth: k => k * k * (3 - 2 * k),
  hold: () => 0,
};

/** Valor da propriedade em `t` segundos após o início do clipe. */
export const valueAt = (s: Side, prop: AnimatedProp, t: number): number => keyedAt(s.keys[prop], s[prop], t);

/** Valor de uma lista de keyframes em `t`; sem keyframes, `still`. */
export function keyedAt(keys: Keyframe[] | undefined, still: number, t: number): number {
  if (!keys?.length) return still;
  const next = keys.findIndex(k => k.t > t);
  if (next === 0) return keys[0].v;
  if (next < 0) return keys[keys.length - 1].v;
  const [a, b] = [keys[next - 1], keys[next]];
  return a.v + (b.v - a.v) * EASING[a.ease]((t - a.t) / (b.t - a.t));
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
