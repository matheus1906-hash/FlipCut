import type { Bus, Channel, ChromaKey, Clip, ColorNode, Curves, Media, Project, Side, Track, TrackKind, Window } from './types';

export const MIN_DURATION = 0.1;
export const STILL_DURATION = 4;
export const EPS = 1e-6;
/** Folga ao buscar um quadro: contêineres como WebM arredondam os tempos para milissegundos. */
export const FRAME_NUDGE = 0.001;

export const uid = () => crypto.randomUUID();
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

const neutralWheel = () => ({ x: 0, y: 0, level: 0 });
export const neutralCurves = (): Curves => ({ luma: [], red: [], green: [], blue: [], hueHue: [], hueSat: [], hueLum: [], satSat: [], lumSat: [], satLum: [] });
export const fullWindow = (): Window =>
  ({ shape: 'none', x: 0.5, y: 0.5, width: 0.6, height: 0.6, rotation: 0, feather: 0.2, invert: false });

export const makeNode = (name = 'Nó 1'): ColorNode => ({
  id: uid(), name, on: true, mix: 1,
  exposure: 0, contrast: 0, shadows: 0, highlights: 0, temperature: 0, tint: 0, saturation: 0,
  lift: neutralWheel(), gamma: neutralWheel(), gain: neutralWheel(),
  vibrance: 0, hueShift: 0, detail: 0, pivot: 0.5, offset: { x: 0, y: 0, level: 0 }, dark: { x: 0, y: 0, level: 0 }, middle: { x: 0, y: 0, level: 0 }, bright: { x: 0, y: 0, level: 0 },
  vignette: 0, lutId: null, lutMix: 1, film: '', curves: neutralCurves(), window: fullWindow(),
  qualifier: { on: false, hue: 0.33, hueWidth: 0.12, satMin: 0.15, satMax: 1, lumMin: 0, lumMax: 1, softness: 0.1 },
});

export const neutralKey = (): ChromaKey => ({ on: false, mode: 'color', color: '#00b140', similarity: 0.3, softness: 0.15, spill: 1, shrink: 0, smooth: 0 });
export const makeChannel = (): Channel => ({ volume: 1, pan: 0, audio: [], width: 1, flip: false, out: '', sends: [], duck: null, keys: {} });
export const makeBus = (name: string): Bus => ({ id: uid(), name, muted: false, ...makeChannel() });
export const makeTrack = (kind: TrackKind, name: string): Track =>
  ({ id: uid(), kind, name, muted: false, hidden: false, solo: false, ...makeChannel(), clips: [] });
/** Leva em conta o silêncio e o solo de todas as trilhas. */
export const isHeard = (p: Project, t: Track) => !t.muted && (t.solo || !p.tracks.some(x => x.solo));

export const newProject = (): Project => ({
  name: 'Projeto sem título', width: 1920, height: 1080, fps: 30, media: [], markers: [], master: makeChannel(), buses: [],
  tracks: [makeTrack('video', 'Vídeo 2'), makeTrack('main', 'Principal'), makeTrack('audio', 'Áudio 1')],
});

export const isPicture = (m: Media | null) => m?.kind === 'video' || m?.kind === 'image';
export const isTimed = (m: Media | null) => m?.kind === 'video' || m?.kind === 'audio';

export function makeSide(media: Media | null, over: Partial<Side> = {}): Side {
  return {
    mediaId: media?.id ?? null, text: '', timing: [], textColor: '#ffffff', textBack: '#0c0d10', textFont: 'sans', textStyle: 'title', textAnimation: 'none',
    in: 0, duration: media && isTimed(media) ? Math.max(MIN_DURATION, media.duration) : STILL_DURATION, speed: 1,
    volume: 1, fadeIn: 0, fadeOut: 0, showIn: 0, showOut: 0, curveIn: 'linear', curveOut: 'linear', voice: false, pan: 0, eq: { low: 0, mid: 0, high: 0 }, audio: [],
    opacity: 1, scale: 1, x: 0, y: 0, rotation: 0, tiltX: 0, tiltY: 0, depth: 0, mirror: false, blend: 'normal', blur: 0, fillBlur: false,
    nodes: [makeNode()], effects: [], mask: fullWindow(), adjust: false, profile: '', scene: null,
    chroma: neutralKey(), keys: {}, ...over,
  };
}

export const makeClip = (side: Side, over: Partial<Clip> = {}): Clip =>
  ({ id: uid(), start: 0, sides: [side, null], active: 0, transition: null, linked: true, ...over });

export const activeSide = (c: Clip): Side => c.sides[c.active] ?? c.sides[0];
export const clipEnd = (c: Clip) => c.start + activeSide(c).duration;
export const mediaById = (p: Project, id: string | null) => p.media.find(m => m.id === id) ?? null;
export const mediaOf = (p: Project, s: Side) => mediaById(p, s.mediaId);
export const mainTrack = (p: Project) => p.tracks.find(t => t.kind === 'main')!;
export const trackById = (p: Project, id: string) => p.tracks.find(t => t.id === id) ?? null;

export const projectDuration = (p: Project) =>
  p.tracks.reduce((end, t) => t.clips.reduce((e, c) => Math.max(e, clipEnd(c)), end), 0);

export function findClip(p: Project, id: string | null): { track: Track; clip: Clip } | null {
  for (const track of p.tracks) {
    const clip = track.clips.find(c => c.id === id);
    if (clip) return { track, clip };
  }
  return null;
}

export const clipAt = (clips: Clip[], t: number) =>
  clips.find(c => t >= c.start - EPS && t < clipEnd(c) - EPS) ?? null;

/** Tempo da mídia original correspondente ao tempo `t` da linha do tempo. */
export const sourceTime = (c: Clip, t: number) => {
  const s = activeSide(c);
  return s.in + (t - c.start) * s.speed;
};

/** Maior duração possível para o lado, dado o ponto de entrada e a velocidade. */
export function maxDuration(p: Project, s: Side): number {
  const m = mediaOf(p, s);
  return m && isTimed(m) ? Math.max(MIN_DURATION, (m.duration - s.in) / s.speed) : Infinity;
}

export function canPlace(p: Project, side: Side, track: Track): boolean {
  const kind = mediaOf(p, side)?.kind;
  if (kind === 'lut' || kind === 'model') return false;
  // Um vídeo pode ir para a trilha de áudio: só o som dele é usado.
  return track.kind === 'audio' ? kind === 'audio' || kind === 'video' : kind !== 'audio';
}
