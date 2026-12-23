// Decide o que aparece e o que soa em cada instante. O preview e a exportação seguem o mesmo plano.
import { valueAt } from './animate';
import { EPS, activeSide, clamp, clipEnd, isTimed, mediaOf } from './project';
import type { Clip, Media, Project, Side, Track, TransitionType } from './types';

const POP_TIME = 0.18;

/** Um clipe com o trecho extra em que ele ainda aparece sob a transição do próximo. */
export interface Span { clip: Clip; side: Side; media: Media | null; enter: number; end: number; tail: number }

export interface Layer {
  clip: Clip; side: Side; media: Media | null;
  source: number;
  /** Andamento do clipe, de 0 a 1; anima legendas. */
  progress: number;
  opacity: number; scale: number; x: number; y: number; rotation: number;
  /** Fração da largura já revelada pela transição "wipe". */
  reveal: number;
}

const enterTime = (c: Clip) => c.transition ? Math.min(c.transition.duration, activeSide(c).duration) : 0;

export function spansOf(p: Project, track: Track): Span[] {
  return track.clips.map((clip, i) => {
    const side = activeSide(clip);
    const next = track.clips[i + 1];
    const end = clipEnd(clip);
    const touches = next && Math.abs(next.start - end) < EPS;
    return { clip, side, media: mediaOf(p, side), enter: enterTime(clip), end, tail: touches ? enterTime(next) : 0 };
  });
}

export const isActive = (s: Span, t: number) => t >= s.clip.start - EPS && t < s.end + s.tail - EPS;

/** Tempo da mídia; no trecho extra, congela no fim quando a mídia acaba. */
export function spanSource(s: Span, t: number): number {
  const source = s.side.in + (t - s.clip.start) * s.side.speed;
  return s.media && isTimed(s.media) ? clamp(source, 0, Math.max(0, s.media.duration - 0.02)) : source;
}

type Mover = (l: Layer, k: number) => void;
const TRANSITION: Record<TransitionType, { enter: Mover; leave: Mover }> = {
  dissolve: { enter: (l, k) => { l.opacity *= k; }, leave: () => {} },
  wipe: { enter: (l, k) => { l.reveal = k; }, leave: () => {} },
  slide: { enter: (l, k) => { l.x += 1 - k; }, leave: (l, k) => { l.x -= k; } },
  zoom: {
    enter: (l, k) => { l.opacity *= k; l.scale *= 1.35 - 0.35 * k; },
    leave: (l, k) => { l.scale *= 1 + 0.35 * k; },
  },
};
const smooth = (k: number) => k * k * (3 - 2 * k);

function layerOf(s: Span, next: Span | undefined, t: number): Layer {
  const local = t - s.clip.start;
  const at = (prop: 'opacity' | 'scale' | 'x' | 'y' | 'rotation') => valueAt(s.side, prop, local);
  const layer: Layer = {
    clip: s.clip, side: s.side, media: s.media, source: spanSource(s, t),
    progress: clamp(local / s.side.duration, 0, 1), reveal: 1,
    opacity: at('opacity'), scale: at('scale'), x: at('x'), y: at('y'), rotation: at('rotation'),
  };
  if (!s.media && s.side.textAnimation === 'pop' && local < POP_TIME) layer.scale *= 0.6 + 0.4 * smooth(clamp(local / POP_TIME, 0, 1));
  if (s.enter && local < s.enter) TRANSITION[s.clip.transition!.type].enter(layer, smooth(clamp(local / s.enter, 0, 1)));
  if (s.tail && next && t >= s.end) TRANSITION[next.clip.transition!.type].leave(layer, smooth(clamp((t - s.end) / s.tail, 0, 1)));
  return layer;
}

/** Camadas visíveis em `t`, de baixo para cima. */
export function layersAt(p: Project, t: number): Layer[] {
  return p.tracks.filter(k => k.kind !== 'audio' && !k.hidden).reverse().flatMap(track => {
    const spans = spansOf(p, track);
    return spans.flatMap((s, i) => isActive(s, t) ? [layerOf(s, spans[i + 1], t)] : []);
  });
}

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
