// Modelo do projeto: dados puros e operações de edição, sem DOM.

export type MediaKind = 'video' | 'image' | 'audio';
export type TrackId = 'overlay' | 'main' | 'audio';
export type SideIndex = 0 | 1;

export interface Media {
  id: string; name: string; kind: MediaKind;
  /** Segundos. Infinity não é serializável, então imagens usam 0. */
  duration: number;
  width: number; height: number; hasAudio: boolean; thumb: string;
}

export interface Color {
  exposure: number; contrast: number; saturation: number;
  temperature: number; tint: number; shadows: number; highlights: number;
}

/** Uma versão do clipe. Todo clipe tem o lado A e, opcionalmente, o lado B. */
export interface Side {
  mediaId: string | null;
  text: string; textColor: string;
  /** Ponto de entrada na mídia original, em segundos. */
  in: number;
  duration: number; speed: number; volume: number; opacity: number;
  scale: number; x: number; y: number; mirror: boolean;
  color: Color;
}

export interface Clip {
  id: string; start: number;
  sides: [Side, Side | null];
  active: SideIndex;
}

export interface Project {
  name: string; width: number; height: number; fps: number;
  media: Media[];
  tracks: Record<TrackId, Clip[]>;
}

export const MIN_DURATION = 0.1;
export const IMAGE_DURATION = 4;
export const TRACKS: TrackId[] = ['overlay', 'main', 'audio'];
const EPS = 1e-6;
/** Folga ao buscar um quadro: contêineres como WebM arredondam os tempos para milissegundos. */
export const FRAME_NUDGE = 0.001;

export const uid = () => crypto.randomUUID();

export const neutralColor = (): Color => ({
  exposure: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, shadows: 0, highlights: 0,
});

export const newProject = (): Project => ({
  name: 'Projeto sem título', width: 1920, height: 1080, fps: 30,
  media: [], tracks: { overlay: [], main: [], audio: [] },
});

export function makeSide(media: Media | null, over: Partial<Side> = {}): Side {
  return {
    mediaId: media?.id ?? null, text: '', textColor: '#ffffff', in: 0,
    duration: media && media.kind !== 'image' ? Math.max(MIN_DURATION, media.duration) : IMAGE_DURATION,
    speed: 1, volume: 1, opacity: 1, scale: 1, x: 0, y: 0, mirror: false,
    color: neutralColor(), ...over,
  };
}

export const makeClip = (side: Side, start = 0): Clip => ({ id: uid(), start, sides: [side, null], active: 0 });

export const activeSide = (c: Clip): Side => c.sides[c.active] ?? c.sides[0];
export const clipEnd = (c: Clip) => c.start + activeSide(c).duration;
export const mediaOf = (p: Project, s: Side) => p.media.find(m => m.id === s.mediaId) ?? null;
export const projectDuration = (p: Project) =>
  Math.max(0, ...TRACKS.flatMap(t => p.tracks[t].map(clipEnd)));

export function findClip(p: Project, id: string | null): { track: TrackId; clip: Clip } | null {
  for (const track of TRACKS) {
    const clip = p.tracks[track].find(c => c.id === id);
    if (clip) return { track, clip };
  }
  return null;
}

export const clipAt = (clips: Clip[], t: number) =>
  clips.find(c => t >= c.start - EPS && t < clipEnd(c) - EPS) ?? null;

/** Tempo dentro da mídia original correspondente ao tempo `t` da linha do tempo. */
export const sourceTime = (c: Clip, t: number) => {
  const s = activeSide(c);
  return s.in + (t - c.start) * s.speed;
};

export function canPlace(p: Project, side: Side, track: TrackId): boolean {
  const isAudio = mediaOf(p, side)?.kind === 'audio';
  return track === 'audio' ? isAudio : !isAudio;
}

/** Trilha principal é magnética (sem buracos); nas outras, quem colide é empurrado. */
export function settle(p: Project, track: TrackId) {
  const clips = p.tracks[track];
  if (track !== 'main') clips.sort((a, b) => a.start - b.start);
  let end = 0;
  for (const c of clips) {
    c.start = track === 'main' ? end : Math.max(c.start, end);
    end = clipEnd(c);
  }
}

export function insertClip(p: Project, track: TrackId, clip: Clip, at: number) {
  clip.start = Math.max(0, at);
  const clips = p.tracks[track];
  if (track === 'main') {
    const i = clips.findIndex(c => at < c.start + activeSide(c).duration / 2);
    clips.splice(i < 0 ? clips.length : i, 0, clip);
  } else clips.push(clip);
  settle(p, track);
}

export function removeClip(p: Project, id: string) {
  const f = findClip(p, id);
  if (!f) return;
  p.tracks[f.track] = p.tracks[f.track].filter(c => c.id !== id);
  settle(p, f.track);
}

export function moveClip(p: Project, id: string, to: TrackId, start: number) {
  const f = findClip(p, id);
  if (!f || !f.clip.sides.every(s => !s || canPlace(p, s, to))) return;
  const { clip, track } = f;
  // Na trilha magnética, a borda que avança decide a nova ordem.
  const forward = track === 'main' && start > clip.start;
  const ref = to === 'main' && forward ? start + activeSide(clip).duration : start;
  const others = p.tracks[track].filter(c => c.id !== id);
  p.tracks[track] = others;
  if (to === 'main') {
    const i = others === p.tracks.main
      ? others.filter(c => c.start + activeSide(c).duration / 2 < ref).length
      : p.tracks.main.filter(c => c.start + activeSide(c).duration / 2 < ref).length;
    p.tracks.main.splice(i, 0, clip);
    if (track !== 'main') settle(p, track);
    settle(p, 'main');
  } else {
    settle(p, track);
    insertClip(p, to, clip, start);
  }
}

/** Maior duração possível para o lado, dado o ponto de entrada e a velocidade. */
export function maxDuration(p: Project, s: Side): number {
  const m = mediaOf(p, s);
  return !m || m.kind === 'image' ? Infinity : Math.max(MIN_DURATION, (m.duration - s.in) / s.speed);
}

export function trimClip(p: Project, id: string, edge: 'start' | 'end', delta: number) {
  const f = findClip(p, id);
  if (!f) return;
  const s = activeSide(f.clip);
  if (edge === 'end') {
    s.duration = Math.min(maxDuration(p, s), Math.max(MIN_DURATION, s.duration + delta));
  } else {
    const m = mediaOf(p, s);
    const timed = !!m && m.kind !== 'image';
    let min = timed ? -s.in / s.speed : -Infinity;
    if (f.track !== 'main') {
      const prevEnd = Math.max(0, ...p.tracks[f.track].filter(c => c.start < f.clip.start).map(clipEnd));
      min = Math.max(min, prevEnd - f.clip.start);
    }
    const d = Math.max(min, Math.min(s.duration - MIN_DURATION, delta));
    if (timed) s.in = Math.max(0, s.in + d * s.speed);
    s.duration -= d;
    f.clip.start += d;
  }
  settle(p, f.track);
}

/** Muda a velocidade mantendo o mesmo trecho da mídia. */
export function setSpeed(p: Project, id: string, speed: number) {
  const f = findClip(p, id);
  if (!f) return;
  const s = activeSide(f.clip);
  const m = mediaOf(p, s);
  if (!m || m.kind === 'image') return;
  s.duration = Math.max(MIN_DURATION, s.duration * s.speed / speed);
  s.speed = speed;
  s.duration = Math.min(s.duration, maxDuration(p, s));
  settle(p, f.track);
}

/** Corta o clipe em `t`. Devolve o id da parte da direita, ou null se não houver o que cortar. */
export function splitClip(p: Project, id: string, t: number): string | null {
  const f = findClip(p, id);
  if (!f) return null;
  const { clip, track } = f;
  const offset = t - clip.start;
  if (offset < MIN_DURATION - EPS || activeSide(clip).duration - offset < MIN_DURATION - EPS) return null;
  const right = structuredClone(clip);
  right.id = uid();
  right.start = t;
  const cut = (s: Side | null): Side | null => {
    if (!s || s.duration - offset < MIN_DURATION - EPS) return null;
    return { ...s, in: s.in + offset * s.speed, duration: s.duration - offset };
  };
  const [a, b] = [cut(right.sides[0]), cut(right.sides[1])];
  // O outro lado pode ser curto demais para existir na parte da direita.
  if (a) right.sides = [a, b];
  else { right.sides = [b!, null]; right.active = 0; }
  for (const s of clip.sides) if (s) s.duration = Math.min(s.duration, offset);
  p.tracks[track].splice(p.tracks[track].indexOf(clip) + 1, 0, right);
  settle(p, track);
  return right.id;
}

/** Vira o clipe para o outro lado. Na primeira vez, o lado B nasce como cópia do A. */
export function flipClip(p: Project, id: string) {
  const f = findClip(p, id);
  if (!f) return;
  f.clip.sides[1] ??= structuredClone(f.clip.sides[0]);
  f.clip.active = f.clip.active === 0 ? 1 : 0;
  settle(p, f.track);
}

/** Troca a mídia só do lado ativo: é assim que se comparam dois takes no mesmo lugar. */
export function replaceMedia(p: Project, id: string, media: Media) {
  const f = findClip(p, id);
  if (!f || (media.kind === 'audio') !== (f.track === 'audio')) return;
  const s = activeSide(f.clip);
  s.mediaId = media.id;
  s.text = '';
  s.in = 0;
  if (media.kind === 'image') s.speed = 1;
  s.duration = Math.min(s.duration, maxDuration(p, s));
  settle(p, f.track);
}
