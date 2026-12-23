import type { Clip, Color, Media, Project, Side, Track, TrackKind } from './types';

export const MIN_DURATION = 0.1;
export const STILL_DURATION = 4;
export const EPS = 1e-6;
/** Folga ao buscar um quadro: contêineres como WebM arredondam os tempos para milissegundos. */
export const FRAME_NUDGE = 0.001;

export const uid = () => crypto.randomUUID();
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export const neutralColor = (): Color => ({
  exposure: 0, contrast: 0, shadows: 0, highlights: 0, temperature: 0, tint: 0, saturation: 0,
  lift: { x: 0, y: 0, level: 0 }, gamma: { x: 0, y: 0, level: 0 }, gain: { x: 0, y: 0, level: 0 },
  vignette: 0, lutId: null, lutMix: 1,
});

export const makeTrack = (kind: TrackKind, name: string): Track =>
  ({ id: uid(), kind, name, muted: false, hidden: false, clips: [] });

export const newProject = (): Project => ({
  name: 'Projeto sem título', width: 1920, height: 1080, fps: 30, media: [], markers: [],
  tracks: [makeTrack('video', 'Vídeo 2'), makeTrack('main', 'Principal'), makeTrack('audio', 'Áudio 1')],
});

export const isTimed = (m: Media | null) => m?.kind === 'video' || m?.kind === 'audio';

export function makeSide(media: Media | null, over: Partial<Side> = {}): Side {
  return {
    mediaId: media?.id ?? null, text: '', textColor: '#ffffff', textStyle: 'title', textAnimation: 'none',
    in: 0, duration: media && isTimed(media) ? Math.max(MIN_DURATION, media.duration) : STILL_DURATION, speed: 1,
    volume: 1, fadeIn: 0, fadeOut: 0, voice: false,
    opacity: 1, scale: 1, x: 0, y: 0, rotation: 0, mirror: false, blend: 'normal', blur: 0, fillBlur: false,
    color: neutralColor(), chroma: { on: false, color: '#00b140', similarity: 0.3, softness: 0.15 }, keys: {}, ...over,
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
  if (kind === 'lut') return false;
  // Um vídeo pode ir para a trilha de áudio: só o som dele é usado.
  return track.kind === 'audio' ? kind === 'audio' || kind === 'video' : kind !== 'audio';
}
