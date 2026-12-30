// Procura dentro das mídias por fala, texto na imagem, objeto e cena. O índice é feito e guardado neste computador.
import { clipEnd } from './project';
import { ALSO, THINGS } from './things';
import type { Clip, Media, Project } from './types';

export interface Span { from: number; to: number }
export interface Said extends Span { text: string }
export interface Scene extends Span { tags: SceneTag[] }
export const SCENE_TAGS = { dark: 'cena escura', bright: 'cena clara', red: 'cena vermelha', orange: 'cena laranja', yellow: 'cena amarela', green: 'cena verde', blue: 'cena azul', purple: 'cena roxa', gray: 'cena sem cor', empty: 'cena sem ninguém' } as const;
export type SceneTag = keyof typeof SCENE_TAGS;
/** O que se sabe de uma mídia. Um campo nulo ainda não foi analisado. */
export interface MediaIndex { size: number; speech: Said[] | null; texts: Said[] | null; things: (Span & { id: number })[] | null; scenes: Scene[] | null }
export const emptyIndex = (size: number): MediaIndex => ({ size, speech: null, texts: null, things: null, scenes: null });

export type HitKind = 'speech' | 'text' | 'thing' | 'scene' | 'caption' | 'name';
export interface Hit extends Span { kind: HitKind; media: Media | null; label: string; /** Onde isto aparece na linha do tempo, se já foi usado. */ at: number | null }

export const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Cada palavra procurada tem de ser o começo de alguma palavra do texto. Em japonês e chinês, que não separam palavras, basta estar dentro. */
export function matches(text: string, query: string): boolean {
  const wanted = plain(query).match(/[\p{L}\p{N}]+/gu) ?? [], where = plain(text), words = where.match(/[\p{L}\p{N}]+/gu) ?? [];
  return wanted.length > 0 && wanted.every(q => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(q) ? where.includes(q) : words.some(w => w.startsWith(q)));
}

/** Junta o que foi visto em momentos vizinhos: um cachorro por dez segundos é um resultado, e não dez. */
export function joinThings(looks: readonly { t: number; ids: readonly number[] }[], step: number, end: number): (Span & { id: number })[] {
  const out: (Span & { id: number })[] = [], open = new Map<number, Span & { id: number }>();
  for (const { t, ids } of looks) for (const id of ids) {
    const last = open.get(id);
    // Um quadro sem ver não encerra: o detector pisca.
    if (last && t - last.to <= step * 1.01) last.to = Math.min(end, t + step); else { const next = { id, from: Math.max(0, t - step / 2), to: Math.min(end, t + step) }; open.set(id, next); out.push(next); }
  }
  return out;
}

/** Nome da cor que manda na imagem, pela média de vermelho, verde e azul de cada ponto (0 a 255). */
export function tagsOf(pixels: Uint8ClampedArray, people: number): SceneTag[] {
  let light = 0, vivid = 0;
  const turns = new Float64Array(12), count = pixels.length / 4;
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    light += (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255;
    if (max < 30 || d < max * 0.2) continue;
    const turn = (max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) % 6, weight = d / 255;
    vivid += weight; turns[Math.floor(turn * 2) % 12] += weight;
  }
  light /= count;
  const tags: SceneTag[] = light < 0.18 ? ['dark'] : light > 0.65 ? ['bright'] : [], NAMES: SceneTag[] = ['red', 'orange', 'yellow', 'green', 'green', 'green', 'blue', 'blue', 'blue', 'purple', 'purple', 'red'];
  if (vivid / count < 0.03) tags.push('gray');
  else { const sums = new Map<SceneTag, number>(); turns.forEach((v, i) => sums.set(NAMES[i], (sums.get(NAMES[i]) ?? 0) + v)); const [name, most] = [...sums].reduce((a, b) => b[1] > a[1] ? b : a); if (most > vivid * 0.5) tags.push(name); }
  return [...tags, ...(people === 0 ? ['empty'] as const : [])];
}

/** Instante da linha do tempo em que um trecho da mídia aparece. */
function placeOf(clips: readonly Clip[], media: string, { from, to }: Span): number | null {
  for (const c of clips) {
    const side = c.sides[c.active]!;
    if (side.mediaId !== media) continue;
    const end = side.in + side.duration * side.speed;
    if (to > side.in && from < end) return Math.max(c.start, c.start + (from - side.in) / side.speed);
  }
  return null;
}

const MOST = 200;
/** `say` traduz os nomes de objetos e cenas para o idioma da tela, que é o da procura. */
export function search(p: Project, indexes: ReadonlyMap<string, MediaIndex>, query: string, say: (text: string) => string): Hit[] {
  const clips = p.tracks.flatMap(t => t.clips).sort((a, b) => a.start - b.start), hits: Hit[] = [];
  for (const c of clips) { const { text } = c.sides[c.active]!; if (text && matches(text, query)) hits.push({ kind: 'caption', media: null, from: c.start, to: clipEnd(c), label: text, at: c.start }); }
  for (const media of p.media) {
    const add = (kind: HitKind, span: Span, label: string) => hits.push({ kind, media, from: span.from, to: span.to, label, at: placeOf(clips, media.id, span) });
    if (matches(media.name, query)) add('name', { from: 0, to: media.duration }, media.name);
    const index = indexes.get(media.id);
    for (const s of index?.speech ?? []) if (matches(s.text, query)) add('speech', s, s.text);
    for (const s of index?.texts ?? []) if (matches(s.text, query)) add('text', s, s.text);
    for (const x of index?.things ?? []) { const name = THINGS[x.id]; if (matches(`${say(name)} ${ALSO[name] ?? ''}`, query)) add('thing', x, say(name)); }
    for (const s of index?.scenes ?? []) for (const tag of s.tags) if (matches(say(SCENE_TAGS[tag]), query)) add('scene', s, say(SCENE_TAGS[tag]));
  }
  return hits.slice(0, MOST);
}
