// Arquivos de projeto podem vir de qualquer lugar. Nada deles é usado sem passar por aqui:
// só campos conhecidos são copiados, com tipo, tamanho e faixa conferidos.
import { settle } from './edit';
import { effectById } from './catalog/effects';
import { TRANSITIONS } from './catalog/transitions';
import { clamp, fullWindow, makeNode, makeSide, mediaById, neutralCurves } from './project';
import {
  ANIMATED, BLENDS, EASES, HUE_CURVES, TEXT_ANIMATIONS, TEXT_STYLES, TONE_CURVES, WINDOW_SHAPES,
  type Clip, type ColorNode, type Curves, type Effect, type Equalizer, type Keyframe, type Media, type Point, type Project, type Qualifier, type Side,
  type Track, type Wheel, type Window,
} from './types';

export class InvalidProject extends Error {
  constructor(where: string) { super(`projeto inválido em "${where}"`); }
}

type Check<T> = (v: unknown, where: string) => T;
type Shape<T> = { [K in keyof T]-?: Check<T[K]> };

const DAY = 86_400;

const num = (min: number, max: number): Check<number> => (v, w) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new InvalidProject(w);
  return clamp(v, min, max);
};
const text = (max: number): Check<string> => (v, w) => {
  if (typeof v !== 'string' || v.length > max) throw new InvalidProject(w);
  return v;
};
const matching = (re: RegExp, max: number): Check<string> => (v, w) => {
  const s = text(max)(v, w);
  if (!re.test(s)) throw new InvalidProject(w);
  return s;
};
const bool: Check<boolean> = (v, w) => {
  if (typeof v !== 'boolean') throw new InvalidProject(w);
  return v;
};
const oneOf = <T>(options: readonly T[]): Check<T> => (v, w) => {
  if (!options.includes(v as T)) throw new InvalidProject(w);
  return v as T;
};
const nullable = <T>(check: Check<T>): Check<T | null> => (v, w) => v === null ? null : check(v, w);
const list = <T>(check: Check<T>, max: number): Check<T[]> => (v, w) => {
  if (!Array.isArray(v) || v.length > max) throw new InvalidProject(w);
  return v.map((x, i) => check(x, `${w}[${i}]`));
};
/** Campo ausente usa o valor de `defaults`: projetos antigos continuam abrindo. */
const record = <T extends object>(shape: Shape<T>, defaults?: () => Partial<T>): Check<T> => (v, w) => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new InvalidProject(w);
  const base = defaults?.() ?? {};
  const out = {} as T;
  for (const key of Object.keys(shape) as (keyof T & string)[]) {
    const given = Object.hasOwn(v, key) ? (v as T)[key] : (base as T)[key];
    out[key] = shape[key](given, `${w}.${key}`);
  }
  return out;
};

const id = matching(/^[\w-]+$/, 64);
const hex = matching(/^#[0-9a-f]{6}$/i, 7);
const unit = num(-1, 1);

const wheel = record<Wheel>({ x: unit, y: unit, level: unit });
const fraction = num(0, 1);

const curve = list(record<Point>({ x: fraction, y: fraction }), 32);
const curves = record<Curves>(
  Object.fromEntries([...TONE_CURVES, ...HUE_CURVES].map(name => [name, curve])) as Shape<Curves>, neutralCurves);
const window_ = record<Window>({
  shape: oneOf(WINDOW_SHAPES), x: num(-1, 2), y: num(-1, 2), width: num(0.01, 3), height: num(0.01, 3),
  rotation: num(-360, 360), feather: fraction, invert: bool,
}, fullWindow);
const qualifier = record<Qualifier>({
  on: bool, hue: fraction, hueWidth: fraction, satMin: fraction, satMax: fraction, lumMin: fraction, lumMax: fraction, softness: fraction,
});
const decibels = num(-24, 24);
const equalizer = record<Equalizer>({ low: decibels, mid: decibels, high: decibels }, () => ({ low: 0, mid: 0, high: 0 }));
const node = record<ColorNode>({
  id, name: text(100), on: bool, mix: fraction,
  exposure: unit, contrast: unit, shadows: unit, highlights: unit, temperature: unit, tint: unit, saturation: unit,
  lift: wheel, gamma: wheel, gain: wheel, vignette: fraction, lutId: nullable(id), lutMix: fraction,
  curves, window: window_, qualifier,
}, makeNode);

/** Cada valor fica na faixa do seu parâmetro; os que faltam usam o padrão. */
const effect: Check<Effect> = (v, w) => {
  const raw = record<Effect>({ type: text(64), on: bool, values: list(num(-1e6, 1e6), 16) })(v, w);
  const type = effectById(raw.type);
  if (!type) throw new InvalidProject(`${w}.type`);
  return { ...raw, values: type.params.map((q, i) => clamp(raw.values[i] ?? q.initial, q.min, q.max)) };
};

/** Projetos da versão 0.2 tinham uma única correção de cor, em `color`. */
const upgradeSide = (v: unknown): unknown =>
  typeof v === 'object' && v !== null && Object.hasOwn(v, 'color') && !Object.hasOwn(v, 'nodes')
    ? { ...v, nodes: [(v as { color: unknown }).color] } : v;

const keyframes: Check<Side['keys']> = (v, w) => {
  if (typeof v !== 'object' || v === null) throw new InvalidProject(w);
  const out: Side['keys'] = {};
  const check = list(record<Keyframe>({ t: num(-DAY, DAY), v: num(-1000, 1000), ease: oneOf(EASES) }), 5000);
  for (const prop of ANIMATED) {
    if (!Object.hasOwn(v, prop)) continue;
    const keys = check((v as Side['keys'])[prop], `${w}.${prop}`).sort((a, b) => a.t - b.t);
    if (keys.length) out[prop] = keys;
  }
  return out;
};

const currentSide = record<Side>({
  mediaId: nullable(id), text: text(5000), timing: list(fraction, 5000), textColor: hex, textStyle: oneOf(TEXT_STYLES), textAnimation: oneOf(TEXT_ANIMATIONS),
  in: num(0, DAY), duration: num(0.1, DAY), speed: num(0.1, 10), fadeIn: num(0, DAY), fadeOut: num(0, DAY), voice: bool, pan: unit, eq: equalizer,
  volume: num(0, 4), opacity: fraction, scale: num(0, 20), x: num(-10, 10), y: num(-10, 10), rotation: num(-3600, 3600),
  mirror: bool, blend: oneOf(BLENDS), blur: fraction, fillBlur: bool,
  nodes: list(node, 32), effects: list(effect, 64), mask: window_, adjust: bool,
  chroma: record({ on: bool, color: hex, similarity: fraction, softness: fraction }), keys: keyframes,
}, () => makeSide(null));
const side: Check<Side> = (v, w) => currentSide(upgradeSide(v), w);

const sides: Check<Clip['sides']> = (v, w) => {
  if (!Array.isArray(v) || v.length !== 2) throw new InvalidProject(w);
  return [side(v[0], `${w}[0]`), nullable(side)(v[1], `${w}[1]`)];
};
const clip = record<Clip>({
  id, start: num(0, DAY), sides, active: oneOf([0, 1] as const), linked: bool,
  transition: nullable(record({ type: oneOf(TRANSITIONS.map(t => t.id)), duration: num(0.05, 10) })),
}, () => ({ transition: null, linked: true }));

const media = record<Media>({
  id, name: text(500), kind: oneOf(['video', 'image', 'audio', 'lut'] as const), size: num(0, 2 ** 50),
  duration: num(0, DAY), width: num(0, 32_768), height: num(0, 32_768), hasAudio: bool,
  thumb: matching(/^(data:image\/jpeg;base64,[A-Za-z0-9+/=]*)?$/, 200_000),
});
const track = record<Track>({
  id, kind: oneOf(['video', 'main', 'audio'] as const), name: text(100), muted: bool, hidden: bool, clips: list(clip, 50_000),
});
const project = record<Project>({
  name: text(200), width: num(16, 8192), height: num(16, 8192), fps: num(1, 240),
  media: list(media, 10_000), markers: list(num(0, DAY), 10_000), tracks: list(track, 200),
}, () => ({ markers: [] }));

function checkReferences(p: Project) {
  if (p.tracks.filter(t => t.kind === 'main').length !== 1) throw new InvalidProject('trilha principal');
  const clips = p.tracks.flatMap(t => t.clips);
  const ids = [...p.media, ...p.tracks, ...clips].map(x => x.id);
  if (new Set(ids).size !== ids.length) throw new InvalidProject('ids repetidos');
  for (const c of clips) {
    if (!c.sides[c.active]) c.active = 0;
    for (const s of c.sides) {
      if (!s) continue;
      if (s.mediaId && (mediaById(p, s.mediaId)?.kind ?? 'lut') === 'lut') throw new InvalidProject('mídia do clipe');
      if (s.nodes.some(n => n.lutId && mediaById(p, n.lutId)?.kind !== 'lut')) throw new InvalidProject('LUT do clipe');
    }
  }
}

export function validateProject(v: unknown): Project {
  const p = project(v, 'projeto');
  checkReferences(p);
  p.tracks.forEach(settle);
  return p;
}

export function parseProject(json: string): Project {
  let data: unknown;
  try { data = JSON.parse(json); } catch { throw new InvalidProject('arquivo'); }
  return validateProject(data);
}
