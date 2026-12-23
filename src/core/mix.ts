// Ajustes automáticos de volume, a partir das medições de cada mídia.
import { activeSide, clamp, clipEnd, findClip, sourceTime } from './project';
import { LEVELS_PER_SECOND } from './silence';
import type { Clip, Keyframe, Project } from './types';

export type LevelsOf = (mediaId: string) => Float32Array | undefined;

const amplitude = (db: number) => 10 ** (db / 20);
const SPEECH = amplitude(-38);
const SAMPLE = 0.05;
/** Pausas menores que esta não fazem a música subir e descer. */
const HOLD = 0.8;
const FADE_DOWN = 0.25, FADE_UP = 0.6;
const DUCKED = 0.22;
const TARGET = amplitude(-18);
const MAX_VOLUME = 2;

/** Baixa o clipe enquanto há som em outros clipes da linha do tempo. Devolve quantas vezes ele baixa. */
export function duckClip(p: Project, id: string, levelsOf: LevelsOf): number {
  const found = findClip(p, id);
  if (!found) return 0;
  const { clip } = found, side = activeSide(clip), end = clipEnd(clip);
  const others = p.tracks.filter(t => t !== found.track && !t.muted).flatMap(t => t.clips)
    .filter(c => c.start < end && clipEnd(c) > clip.start);
  const loud = (t: number) => others.some(c => {
    const s = activeSide(c);
    const levels = s.volume > 0 && s.mediaId ? levelsOf(s.mediaId) : undefined;
    return !!levels && t >= c.start && t < clipEnd(c) && levels[Math.floor(sourceTime(c, t) * LEVELS_PER_SECOND)] * s.volume > SPEECH;
  });
  const ranges: [number, number][] = [];
  for (let t = 0; t < side.duration; t += SAMPLE) if (loud(clip.start + t)) {
    const last = ranges[ranges.length - 1];
    if (last && t - last[1] < HOLD + FADE_UP + FADE_DOWN) last[1] = t; else ranges.push([t, t]);
  }
  const full = side.keys.volume?.length ? Math.max(...side.keys.volume.map(k => k.v)) : side.volume;
  const key = (t: number, v: number): Keyframe => ({ t, v, ease: 'smooth' });
  const keys = ranges.flatMap(([a, b]) => [
    ...(a > FADE_DOWN ? [key(a - FADE_DOWN, full), key(a, full * DUCKED)] : [key(0, full * DUCKED)]),
    key(Math.max(b, a + SAMPLE), full * DUCKED), key(b + FADE_UP, full),
  ]);
  if (keys.length) side.keys.volume = keys;
  return ranges.length;
}

function loudness(c: Clip, levelsOf: LevelsOf): number {
  const s = activeSide(c);
  const levels = s.mediaId ? levelsOf(s.mediaId) : undefined;
  if (!levels) return 0;
  const used = levels.subarray(Math.floor(s.in * LEVELS_PER_SECOND), Math.ceil((s.in + s.duration * s.speed) * LEVELS_PER_SECOND)).filter(v => v > SPEECH);
  return used.length ? Math.sqrt(used.reduce((sum, v) => sum + v * v, 0) / used.length) : 0;
}

/** Deixa todos os clipes com som no mesmo volume percebido. Devolve quantos mudaram. */
export function levelClips(p: Project, levelsOf: LevelsOf): number {
  let changed = 0;
  for (const track of p.tracks) for (const c of track.clips) {
    const side = activeSide(c), level = loudness(c, levelsOf);
    // Volume zerado ou animado foi escolha da pessoa.
    if (!level || !side.volume || side.keys.volume?.length) continue;
    side.volume = clamp(TARGET / level, 0.05, MAX_VOLUME);
    changed++;
  }
  return changed;
}
