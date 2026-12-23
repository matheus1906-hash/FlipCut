// Arquivos de projeto podem vir de qualquer lugar. Nada deles é usado sem passar por aqui:
// só campos conhecidos são copiados, com tipo, tamanho e faixa conferidos.
import { settle } from './edit';
import { clamp, makeSide, mediaById, neutralColor } from './project';
import {
  ANIMATED, BLENDS, EASES, TEXT_ANIMATIONS, TEXT_STYLES, TRANSITIONS,
  type Clip, type Color, type Keyframe, type Media, type Project, type Side, type Track, type Wheel,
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
const color = record<Color>({
  exposure: unit, contrast: unit, shadows: unit, highlights: unit, temperature: unit, tint: unit, saturation: unit,
  lift: wheel, gamma: wheel, gain: wheel, vignette: num(0, 1), lutId: nullable(id), lutMix: num(0, 1),
}, neutralColor);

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

const side = record<Side>({
  mediaId: nullable(id), text: text(5000), textColor: hex, textStyle: oneOf(TEXT_STYLES), textAnimation: oneOf(TEXT_ANIMATIONS),
  in: num(0, DAY), duration: num(0.1, DAY), speed: num(0.1, 10), fadeIn: num(0, DAY), fadeOut: num(0, DAY), voice: bool,
  volume: num(0, 4), opacity: num(0, 1), scale: num(0, 20), x: num(-10, 10), y: num(-10, 10), rotation: num(-3600, 3600),
  mirror: bool, blend: oneOf(BLENDS), blur: num(0, 1), fillBlur: bool, color,
  chroma: record({ on: bool, color: hex, similarity: num(0, 1), softness: num(0, 1) }), keys: keyframes,
}, () => makeSide(null));

const sides: Check<Clip['sides']> = (v, w) => {
  if (!Array.isArray(v) || v.length !== 2) throw new InvalidProject(w);
  return [side(v[0], `${w}[0]`), nullable(side)(v[1], `${w}[1]`)];
};
const clip = record<Clip>({
  id, start: num(0, DAY), sides, active: oneOf([0, 1] as const), linked: bool,
  transition: nullable(record({ type: oneOf(TRANSITIONS), duration: num(0.05, 10) })),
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
      if (s.color.lutId && mediaById(p, s.color.lutId)?.kind !== 'lut') throw new InvalidProject('LUT do clipe');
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
