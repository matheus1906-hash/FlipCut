// Decide o que aparece e o que soa em cada instante. O preview e a exportação seguem o mesmo plano.
import { valueAt } from './animate';
import { EPS, activeSide, clamp, clipEnd, isTimed, mediaById, mediaOf } from './project';
import { mediaOfScene } from './scene';
import type { AnimatedProp, Clip, Media, Project, Side, Track } from './types';

const POP_TIME = 0.18;

/** Um clipe com o trecho extra em que ele ainda aparece sob a transição do próximo. */
export interface Span { clip: Clip; side: Side; media: Media | null; enter: number; end: number; tail: number }

export interface Layer {
  clip: Clip; side: Side; media: Media | null;
  source: number;
  /** Segundos desde o início do clipe; move os efeitos animados. */
  local: number;
  /** Andamento do clipe, de 0 a 1; anima legendas. */
  progress: number;
  opacity: number; scale: number; x: number; y: number; rotation: number;
  /** Inclinação em graus e distância até a câmera. */
  tiltX: number; tiltY: number; depth: number;
}

/** O que uma trilha mostra: uma camada, ou duas durante uma transição. */
export interface Visual { layer: Layer; transition: { type: string; from: Layer | null; k: number } | null }

const enterTime = (c: Clip) => c.transition ? Math.min(c.transition.duration, activeSide(c).duration) : 0;

function spanAt(p: Project, clips: Clip[], i: number): Span {
  const clip = clips[i], next = clips[i + 1], side = activeSide(clip), end = clipEnd(clip);
  const touches = next && Math.abs(next.start - end) < EPS;
  return { clip, side, media: mediaOf(p, side), enter: enterTime(clip), end, tail: touches ? enterTime(next) : 0 };
}

/** Índice do último clipe que começa até `t`; os clipes estão sempre em ordem. */
function lastStarted(clips: Clip[], t: number): number {
  let low = 0, high = clips.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (clips[mid].start <= t + EPS) low = mid + 1; else high = mid;
  }
  return low - 1;
}

/** Clipes presentes entre `from` e `to`, sem percorrer a trilha inteira. */
export function spansBetween(p: Project, track: Track, from: number, to: number): Span[] {
  const spans: Span[] = [];
  // O clipe anterior ao atual ainda pode estar saindo por uma transição.
  for (let i = Math.max(0, lastStarted(track.clips, from) - 1); i < track.clips.length && track.clips[i].start <= to; i++) {
    const span = spanAt(p, track.clips, i);
    if (span.end + span.tail > from) spans.push(span);
  }
  return spans;
}

export const spansOf = (p: Project, track: Track): Span[] => track.clips.map((_, i) => spanAt(p, track.clips, i));

export const isActive = (s: Span, t: number) => t >= s.clip.start - EPS && t < s.end + s.tail - EPS;

/** Tempo da mídia; no trecho extra, congela no fim quando a mídia acaba. */
export function spanSource(s: Span, t: number): number {
  const source = s.side.in + (t - s.clip.start) * s.side.speed;
  return s.media && isTimed(s.media) ? clamp(source, 0, Math.max(0, s.media.duration - 0.02)) : source;
}

const smooth = (k: number) => k * k * (3 - 2 * k);

function layerOf(s: Span, t: number): Layer {
  const local = Math.max(0, t - s.clip.start);
  const at = (prop: Exclude<AnimatedProp, 'volume'>) => valueAt(s.side, prop, local);
  const popping = !s.media && s.side.textAnimation === 'pop' && local < POP_TIME;
  return {
    clip: s.clip, side: s.side, media: s.media, source: spanSource(s, t), local, progress: clamp(local / s.side.duration, 0, 1),
    opacity: at('opacity'), scale: at('scale') * (popping ? 0.6 + 0.4 * smooth(local / POP_TIME) : 1),
    x: at('x'), y: at('y'), rotation: at('rotation'), tiltX: at('tiltX'), tiltY: at('tiltY'), depth: at('depth'),
  };
}

/** O que compor em `t`, de baixo para cima. */
export function visualsAt(p: Project, t: number): Visual[] {
  const visuals: Visual[] = [];
  for (let i = p.tracks.length - 1; i >= 0; i--) {
    const track = p.tracks[i];
    if (track.kind === 'audio' || track.hidden) continue;
    const active = spansBetween(p, track, t, t).filter(s => isActive(s, t));
    const current = active.at(-1);
    if (!current) continue;
    const layer = layerOf(current, t);
    const entering = current.enter > 0 && layer.local < current.enter;
    visuals.push({ layer, transition: entering ? {
      type: current.clip.transition!.type, from: active.length > 1 ? layerOf(active[active.length - 2], t) : null,
      k: smooth(clamp(layer.local / current.enter, 0, 1)),
    } : null });
  }
  return visuals;
}

/** Fotos e vídeos mostrados dentro de uma cena 3D. Cada um se comporta como uma camada própria. */
export function sceneLayers(p: Project, l: Layer): Layer[] {
  if (!l.side.scene) return [];
  return mediaOfScene(l.side.scene).flatMap(id => {
    const media = mediaById(p, id);
    return media?.kind === 'image' || media?.kind === 'video' ? [{ ...l, clip: { ...l.clip, id: screenKey(l.clip.id, id) }, media,
      source: clamp(l.local, 0, Math.max(0, media.duration - 0.02)) }] : [];
  });
}
/** Vídeos dentro de uma cena 3D, como trechos mudos que tocam junto com ela. */
export function screensOf(p: Project, s: Span): Span[] {
  if (!s.side.scene) return [];
  return mediaOfScene(s.side.scene).flatMap(id => {
    const media = mediaById(p, id);
    return media?.kind === 'video' ? [{ ...s, clip: { ...s.clip, id: screenKey(s.clip.id, id) }, side: { ...s.side, in: 0, speed: 1, audio: [] }, media: { ...media, hasAudio: false } }] : [];
  });
}
export const screenKey = (clipId: string, mediaId: string) => `${clipId}~${mediaId}`;

/** Todas as camadas necessárias em `t`, inclusive as que estão saindo e as de dentro das cenas 3D. */
export const layersAt = (p: Project, t: number): Layer[] =>
  visualsAt(p, t).flatMap(v => v.transition?.from ? [v.transition.from, v.layer] : [v.layer]).flatMap(l => [l, ...sceneLayers(p, l)]);

/** Volume final do clipe em `t`, com keyframes, fades e a passagem de som das transições. */
export function gainAt(track: Track, s: Span, t: number): number {
  if (track.muted || !s.media?.hasAudio || !isActive(s, t)) return 0;
  const { side } = s;
  const local = t - s.clip.start;
  let gain = valueAt(side, 'volume', local);
  if (side.fadeIn) gain *= clamp(local / side.fadeIn, 0, 1);
  if (side.fadeOut) gain *= clamp((side.duration - local) / side.fadeOut, 0, 1);
  if (s.enter) gain *= Math.sqrt(clamp(local / s.enter, 0, 1));
  if (s.tail && t > s.end) gain *= Math.sqrt(clamp(1 - (t - s.end) / s.tail, 0, 1));
  return gain;
}
