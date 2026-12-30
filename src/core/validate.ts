// Arquivos de projeto podem vir de qualquer lugar. Nada deles é usado sem passar por aqui:
// só campos conhecidos são copiados, com tipo, tamanho e faixa conferidos.
import { LONGEST_CHECK, MOST_CHECKS, type CheckItem } from './opening';
import { CAPTION_PLACES, CAPTION_STYLES, type SpeechSettings } from './captions';
import { LONGEST_TERM, MOST_SPELLINGS, MOST_TERMS, type Term } from './dictionary';
import { settle } from './edit';
import { audioById } from './catalog/audio';
import type { EffectParam } from './catalog/define';
import { effectById } from './catalog/effects';
import { CREW } from './catalog/crew';
import { makeStoryScene, type StoryScene } from './story';
import { CAMERA_MOVES, SHOT_SIZES, STAGES, STATES, makeFilm, makeStates, type Film, type Shot } from './film';
import { clamp, fullWindow, makeBus, makeChannel, makeNode, makeSide, mediaById, neutralCurves, neutralKey } from './project';
import { PLATFORMS } from './platforms';
import { FIELD_IDS, LONGEST_FIELD, OWN_FIELDS, type Kit, type Post, type PostText, type TextLook } from './post';
import type { Mesh, V3 } from './mesh';
import { modifierById, type Modifier } from './modifiers';
import { ruleById, type Rule } from './rules';
import { BACKDROPS, BODIES, CAMERAS, CAMERA_KEYS, FINISHES, LAMPS, LAYOUTS, LIGHTS, MOTIONS, PINS, SOLIDS, SOLID_KEYS, TEXTURES, makeBody, makeScene, makeSolid, makeSurface, mediaOfScene, type Body, type Camera, type Keys, type Lamp, type Scene3D, type Solid, type Surface } from './scene';
import {
  ALL_CURVES, ANIMATED, AUTOMATED, BLENDS, EASES, FADE_CURVES, KEY_MODES, TEXT_ANIMATIONS, TEXT_FONTS, TEXT_STYLES, WINDOW_SHAPES,
  type Bus, type Channel, type ChromaKey, type Clip, type ColorNode, type Curves, type Duck, type Effect, type Equalizer, type Handles, Keyframe, type Media, type Point, type Project, type Qualifier, type Send, type Side,
  type Track, type Transition, type Wheel, type Window,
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
const whole = (min: number, max: number): Check<number> => (v, w) => Math.round(num(min, max)(v, w));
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
const target: Check<string> = (v, w) => v === '' ? '' : id(v, w);

const wheel = record<Wheel>({ x: unit, y: unit, level: unit });
const fraction = num(0, 1);

const curve = list(record<Point>({ x: fraction, y: fraction }), 32);
const curves = record<Curves>(
  Object.fromEntries(ALL_CURVES.map(name => [name, curve])) as Shape<Curves>, neutralCurves);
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
  vibrance: unit, hueShift: unit, detail: unit, pivot: fraction,
  lift: wheel, gamma: wheel, gain: wheel, offset: wheel, dark: wheel, middle: wheel, bright: wheel, vignette: fraction, film: text(60), lutId: nullable(id), lutMix: fraction,
  curves, window: window_, qualifier,
}, makeNode);

/** Um nó guardado fora do projeto, ou null se estiver danificado. */
export function nodeOrNull(v: unknown): ColorNode | null { try { return node(v, 'visual'); } catch { return null; } }

/** Cada valor fica na faixa do seu parâmetro; os que faltam usam o padrão. */
const effectOf = (find: (id: string) => { params: EffectParam[] } | null | undefined): Check<Effect> => (v, w) => {
  const raw = record<Effect>({ type: text(64), on: bool, values: list(num(-1e6, 1e6), 96) })(v, w);
  const type = find(raw.type);
  // Plugin que não está neste computador: fica guardado, sem agir, até ser instalado.
  if (!type) return { ...raw, type: id(raw.type, `${w}.type`) };
  return { ...raw, values: type.params.map((q, i) => clamp(raw.values[i] ?? q.initial, q.min, q.max)) };
};

const effect = effectOf(effectById);
const sounds = list(effectOf(audioById), 32);

/** Projetos da versão 0.2 tinham uma única correção de cor, em `color`. */
const upgradeSide = (v: unknown): unknown =>
  typeof v === 'object' && v !== null && Object.hasOwn(v, 'color') && !Object.hasOwn(v, 'nodes')
    ? { ...v, nodes: [(v as { color: unknown }).color] } : v;

const handles: Check<Handles> = (v, w) => {
  if (!Array.isArray(v) || v.length !== 4) throw new InvalidProject(w);
  return v.map((x, i) => num(i % 2 ? -10 : 0, i % 2 ? 11 : 1)(x, w)) as Handles;
};
const moments = list(record<Keyframe>({ t: num(-DAY, DAY), v: num(-1000, 1000), ease: oneOf(EASES), curve: (v, w) => v === undefined ? undefined : handles(v, w) }), 5000);
const keyframes: Check<Side['keys']> = (v, w) => {
  if (typeof v !== 'object' || v === null) throw new InvalidProject(w);
  const out: Side['keys'] = {};
  for (const prop of ANIMATED) {
    if (!Object.hasOwn(v, prop)) continue;
    const keys = moments((v as Side['keys'])[prop], `${w}.${prop}`).sort((a, b) => a.t - b.t);
    if (keys.length) out[prop] = keys;
  }
  return out;
};

const keysOf = <T extends object>(o: T) => Object.keys(o) as (keyof T & string)[];
const place = num(-1000, 1000), angle = num(-3600, 3600);
const keyed = <K extends string>(names: readonly K[]): Check<Keys<K>> => (v, w) => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new InvalidProject(w);
  return Object.fromEntries(names.filter(k => Object.hasOwn(v, k)).map(k => [k, moments((v as Keys<K>)[k], `${w}.${k}`).sort((a, b) => a.t - b.t)] as const).filter(([, keys]) => keys.length)) as Keys<K>;
};
const MAX_MESH = 60_000;
const spotAt: Check<V3> = (v, w) => { const out = list(place, 3)(v, w); if (out.length !== 3) throw new InvalidProject(w); return out as V3; };
const mesh: Check<Mesh> = (v, w) => {
  if (typeof v !== 'object' || v === null) throw new InvalidProject(w);
  const points = list(spotAt, MAX_MESH)((v as Mesh).points, `${w}.points`), corner = whole(0, Math.max(0, points.length - 1));
  const faces = list(list(corner, 4096), MAX_MESH)((v as Mesh).faces, `${w}.faces`);
  if (faces.some(f => f.length < 3)) throw new InvalidProject(`${w}.faces`);
  return { points, faces };
};
/** Valores fora da faixa são trazidos para ela; faltando, usam o inicial. */
const tuned = (params: { min: number; max: number; initial: number }[], v: unknown, w: string) => { const given = list(num(-1e6, 1e6), 32)(v, w); return params.map((q, i) => clamp(given[i] ?? q.initial, q.min, q.max)); };
const modifier: Check<Modifier> = (v, w) => {
  const x = record<Modifier>({ type: text(40), on: bool, values: v2 => v2 as number[], target, keys: list(moments, 32) }, () => ({ on: true, target: '', keys: [] }))(v, w), type = modifierById(x.type);
  if (!type) throw new InvalidProject(`${w}.type`);
  return { ...x, values: tuned(type.params, x.values, `${w}.values`), keys: x.keys.slice(0, type.params.length).map(k => [...k].sort((a, b) => a.t - b.t)) };
};
const rule: Check<Rule> = (v, w) => {
  const x = record<Rule>({ type: text(40), on: bool, values: v2 => v2 as number[], target }, () => ({ on: true, target: '' }))(v, w), type = ruleById(x.type);
  if (!type) throw new InvalidProject(`${w}.type`);
  return { ...x, values: tuned(type.params, x.values, `${w}.values`) };
};
const surface = record<Surface>({ rough: fraction, metal: fraction, glow: num(0, 20), clear: fraction, glass: fraction, ior: num(1, 2.5), velvet: fraction, rainbow: fraction, alpha: fraction, texture: oneOf(keysOf(TEXTURES)), scale: num(0.05, 60), blur: fraction, bump: num(-2, 2) }, () => makeSurface());
const body = record<Body>({ kind: oneOf(keysOf(BODIES)), mass: num(0.01, 1000), bounce: num(0, 1), grip: num(0, 2), stiff: fraction, pull: num(-100, 100), pin: oneOf(keysOf(PINS)), start: num(0, 3600) }, () => makeBody());
const stretch = num(-100, 100);
const solid = record<Solid>({
  id, name: text(120), hidden: bool, parent: target, sx: stretch, sy: stretch, sz: stretch, mesh: nullable(mesh), closed: bool, smooth: num(0, 180), modifiers: list(modifier, 24), rules: list(rule, 16), surface: nullable(surface), body,
  lamp: record<Lamp>({ kind: oneOf(keysOf(LAMPS)), power: num(0, 100), angle: num(1, 89), soft: fraction }, () => makeSolid('lamp').lamp), keys: keyed(SOLID_KEYS),
  kind: oneOf(keysOf(SOLIDS)), text: text(500), action: text(200), media: list(id, 64), x: place, y: place, z: place, rx: angle, ry: angle, rz: angle, size: num(0.01, 100), thick: num(0, 2),
  color: hex, accent: hex, finish: oneOf(keysOf(FINISHES)), layout: oneOf(keysOf(LAYOUTS)), count: whole(1, 400), spread: num(0.05, 20),
  motion: oneOf(keysOf(MOTIONS)), speed: num(-20, 20), amount: num(0, 10),
}, () => makeSolid('box'));
const scene = record<Scene3D>({
  solids: list(solid, 200), camera: record<Camera>({ move: oneOf(keysOf(CAMERAS)), distance: num(0.5, 100), height: num(-50, 50), zoom: num(0.2, 5), speed: num(-10, 10), x: place, y: place, z: place, tx: place, ty: place, tz: place, roll: angle, target, blur: fraction, focus: num(0, 500), keys: keyed(CAMERA_KEYS) }, () => makeScene([]).camera),
  light: oneOf(keysOf(LIGHTS)), brightness: num(0, 4), backdrop: oneOf(keysOf(BACKDROPS)), color: hex, accent: hex, fog: fraction, floor: bool,
  sunHeight: num(-10, 90), sunTurn: angle, photo: target, gravity: num(-50, 50), wind: num(-50, 50), samples: whole(1, 128), shutter: fraction, corners: num(0, 2),
}, () => makeScene([]));

const optional = <T>(check: Check<T>): Check<T | undefined> => (v, w) => v === undefined ? undefined : check(v, w);
const currentSide = record<Side>({
  mediaId: nullable(id), text: text(5000), timing: list(fraction, 5000), fill: (v, w) => v === undefined ? undefined : text(500)(v, w), textColor: hex, textBack: hex, textFont: oneOf(TEXT_FONTS), textStyle: oneOf(TEXT_STYLES), textAnimation: oneOf(TEXT_ANIMATIONS),
  in: num(0, DAY), duration: num(0.1, DAY), speed: num(0.1, 10), keepPitch: optional(bool), fadeIn: num(0, DAY), fadeOut: num(0, DAY), showIn: num(0, DAY), showOut: num(0, DAY), curveIn: oneOf(FADE_CURVES), curveOut: oneOf(FADE_CURVES), voice: bool, pan: unit, eq: equalizer, audio: sounds,
  volume: num(0, 4), opacity: fraction, scale: num(0, 20), x: num(-10, 10), y: num(-10, 10), rotation: num(-3600, 3600), tiltX: num(-3600, 3600), tiltY: num(-3600, 3600), depth: num(-4, 0.9),
  mirror: bool, blend: oneOf(BLENDS), blur: fraction, fillBlur: bool,
  nodes: list(node, 32), effects: list(effect, 64), mask: window_, adjust: bool, profile: text(40), scene: nullable(scene),
  chroma: record<ChromaKey>({ on: bool, mode: oneOf(KEY_MODES), color: hex, similarity: fraction, softness: fraction, spill: fraction, shrink: fraction, smooth: fraction }, neutralKey), keys: keyframes,
}, () => makeSide(null));
const side: Check<Side> = (v, w) => currentSide(upgradeSide(v), w);

const sides: Check<Clip['sides']> = (v, w) => {
  if (!Array.isArray(v) || v.length !== 2) throw new InvalidProject(w);
  return [side(v[0], `${w}[0]`), nullable(side)(v[1], `${w}[1]`)];
};
const clip = record<Clip>({
  id, start: num(0, DAY), sides, active: oneOf([0, 1] as const), linked: bool,
  transition: nullable(record<Transition>({ type: id, duration: num(0.05, 10), curve: (v, w) => v === undefined ? undefined : oneOf(FADE_CURVES)(v, w) })),
}, () => ({ transition: null, linked: true }));

const media = record<Media>({
  id, name: text(500), kind: oneOf(['video', 'image', 'audio', 'lut', 'model'] as const), size: num(0, 2 ** 50),
  duration: num(0, DAY), width: num(0, 32_768), height: num(0, 32_768), hasAudio: bool,
  thumb: matching(/^(data:image\/jpeg;base64,[A-Za-z0-9+/=]*)?$/, 200_000), credit: (v, w) => v === undefined ? undefined : text(1000)(v, w),
});
/** Uma mídia guardada fora do projeto, ou null se estiver danificada. */
export function mediaOrNull(v: unknown): Media | null { try { return media(v, 'mídia'); } catch { return null; } }
const automation: Check<Channel['keys']> = (v, w) => {
  if (typeof v !== 'object' || v === null) throw new InvalidProject(w);
  const out: Channel['keys'] = {};
  for (const prop of AUTOMATED) if (Object.hasOwn(v, prop)) {
    const keys = moments((v as Channel['keys'])[prop], `${w}.${prop}`).sort((a, b) => a.t - b.t);
    if (keys.length) out[prop] = keys;
  }
  return out;
};
const channel: Shape<Channel> = {
  volume: num(0, 4), pan: unit, audio: sounds, width: num(0, 2), flip: bool, out: target, sends: list(record<Send>({ to: id, level: num(0, 4), pre: bool }), 32),
  duck: nullable(record<Duck>({ by: id, threshold: num(-80, 0), depth: num(0, 60), attack: num(0.001, 2), release: num(0.01, 5) })), keys: automation,
};
const bus = record<Bus>({ id, name: text(100), muted: bool, ...channel }, () => makeBus(''));
const track = record<Track>({
  id, kind: oneOf(['video', 'main', 'audio'] as const), name: text(100), muted: bool, hidden: bool, solo: bool, ...channel, clips: list(clip, 50_000),
}, () => ({ solo: false, ...makeChannel() }));
const state = oneOf(keysOf(STATES));
const shot = record<Shot>({
  id, scene: text(300), action: text(2000), size: oneOf(keysOf(SHOT_SIZES)), move: oneOf(keysOf(CAMERA_MOVES)), seconds: num(0.1, 3600), picture: nullable(id),
  states: record(Object.fromEntries(keysOf(STAGES).map(x => [x, state])) as Shape<Shot['states']>, makeStates),
});
const storyScene = record<StoryScene>({ id, title: text(200), goal: text(1000), hook: text(1000), who: text(80), line: text(3000), turn: text(1000) }, () => makeStoryScene());
const film = record<Film>({
  script: text(500_000), shots: list(shot, 5000), team: record(Object.fromEntries(CREW.map(c => [c.id, text(200)])) as Shape<Film['team']>, () => Object.fromEntries(CREW.map(c => [c.id, '']))),
  story: (v, w) => v === undefined ? undefined : list(storyScene, 500)(v, w),
}, makeFilm);
const speech = record<SpeechSettings>({
  language: matching(/^([a-z]{2,3})?$/, 3), style: oneOf(keysOf(CAPTION_STYLES)),
  terms: list(record<Term>({ text: text(LONGEST_TERM), also: list(text(LONGEST_TERM), MOST_SPELLINGS) }, () => ({ also: [] })), MOST_TERMS),
}, () => ({ style: 'words', terms: [] }));
/** Só os nomes conhecidos passam. */
const some = <K extends string, T>(names: readonly K[], check: Check<T>): Check<Partial<Record<K, T>>> => (v, w) => {
  if (typeof v !== 'object' || v === null) throw new InvalidProject(w);
  return Object.fromEntries(names.filter(k => Object.hasOwn(v, k)).map(k => [k, check((v as Record<string, unknown>)[k], `${w}.${k}`)])) as Partial<Record<K, T>>;
};
const postText = record<PostText>({
  track: text(100), fill: text(500), from: num(0, DAY), to: num(-DAY, DAY), place: oneOf(['high', 'middle', 'free'] as const), drop: num(-1, 1),
  look: record<TextLook>({ textFont: oneOf(TEXT_FONTS), textStyle: oneOf(TEXT_STYLES), textColor: hex, textBack: hex, textAnimation: oneOf(TEXT_ANIMATIONS), scale: num(0, 20), x: num(-10, 10), y: num(-10, 10) }),
});
const postTexts = list(postText, 60), required = list(oneOf(FIELD_IDS), FIELD_IDS.length);
const post = record<Post>({
  kit: text(64), values: some(FIELD_IDS, text(LONGEST_FIELD)), texts: postTexts, required, verified: bool, ad: bool, ai: bool,
  own: some(PLATFORMS.map(a => a.id), some(OWN_FIELDS, text(LONGEST_FIELD))),
});
const kit = record<Kit>({ id: text(64), label: text(80), fields: list(oneOf(FIELD_IDS), FIELD_IDS.length), required, texts: postTexts, checks: list(text(LONGEST_CHECK), MOST_CHECKS), ad: bool, verify: bool,
  width: whole(16, 8192), height: whole(16, 8192), style: oneOf(keysOf(CAPTION_STYLES)), place: oneOf(keysOf(CAPTION_PLACES)), music: nullable(record<NonNullable<Kit['music']>>({ asset: id, volume: num(0, 4) })) });
/** Um kit guardado ou trazido de um arquivo, ou null se estiver danificado. */
export function kitOrNull(v: unknown): Kit | null { try { return kit(v, 'kit'); } catch { return null; } }
const project = record<Project>({
  name: text(200), width: num(16, 8192), height: num(16, 8192), fps: num(1, 240),
  media: list(media, 10_000), markers: list(num(0, DAY), 10_000), tracks: list(track, 200), master: record<Channel>(channel, makeChannel), buses: list(bus, 32),
  film: (v, w) => v === undefined ? undefined : film(v, w), speech: (v, w) => v === undefined ? undefined : speech(v, w),
  checks: (v, w) => v === undefined ? undefined : list(record<CheckItem>({ text: text(LONGEST_CHECK), done: bool }, () => ({ done: false })), MOST_CHECKS)(v, w),
  post: optional(post),
  onPurpose: (v, w) => v === undefined ? undefined : list(text(200), 5000)(v, w),
}, () => ({ markers: [], master: makeChannel(), buses: [] }));

function checkReferences(p: Project) {
  if (p.tracks.filter(t => t.kind === 'main').length !== 1) throw new InvalidProject('trilha principal');
  const clips = p.tracks.flatMap(t => t.clips);
  const ids = [...p.media, ...p.tracks, ...clips].map(x => x.id);
  if (new Set(ids).size !== ids.length) throw new InvalidProject('ids repetidos');
  for (const c of clips) {
    if (!c.sides[c.active]) c.active = 0;
    for (const s of c.sides) {
      if (!s) continue;
      const kind = s.mediaId && (mediaById(p, s.mediaId)?.kind ?? 'lut');
      if (kind === 'lut' || kind === 'model') throw new InvalidProject('mídia do clipe');
      if (s.scene && mediaOfScene(s.scene).some(m => !mediaById(p, m))) throw new InvalidProject('mídia da cena');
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
