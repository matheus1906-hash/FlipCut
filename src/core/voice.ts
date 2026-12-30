// Som pronto para celular: voz tratada, música embaixo da fala, volume certo e ritmo. Só ajustes que se desfazem.
import { makeAudioEffect } from './catalog/audio-presets';
import { MIN_DURATION, activeSide, clamp, clipEnd, findClip, makeClip, mediaOf } from './project';
import { addTrack, splitClip } from './edit';
import { beatsOf } from './agents/facts';
import { LEVELS_PER_SECOND, findSilences, type SilenceOptions } from './silence';
import type { LevelsOf } from './mix';
import type { Channel, Clip, Effect, Media, Project } from './types';

/** Tratamentos de voz. Nenhum muda quem está falando: só limpam, equilibram e nivelam. */
export const VOICES = {
  host: { label: 'Voz de locutora', hint: 'Corta graves e ruído, tira eco leve, clareia a fala e segura os picos.', steps: (k: number) => [['low-cut', 95], ['denoise', 6 + 14 * k, 9], ['de-reverb', 0.1 + 0.5 * k], ['mud-cut', 1.5 + 3 * k, 320], ['presence', 1 + 3 * k, 3600], ['air', 0.5 + 2.5 * k, 10_500], ['de-esser', 6800, -36, 3 + 6 * k], ['compressor', -24, 2 + 1.5 * k, 6, 140, 2 + 3 * k]] },
  street: { label: 'Gravação na rua', hint: 'Mais força contra vento, carros e gente ao fundo.', steps: (k: number) => [['low-cut', 130], ['denoise', 12 + 18 * k, 11], ['mud-cut', 2 + 3 * k, 350], ['presence', 2 + 3 * k, 3200], ['compressor', -26, 2.5 + 1.5 * k, 5, 130, 3 + 3 * k]] },
  room: { label: 'Quarto com eco', hint: 'Mais força contra o eco das paredes.', steps: (k: number) => [['low-cut', 90], ['denoise', 5 + 8 * k, 8], ['de-reverb', 0.4 + 0.6 * k], ['mud-cut', 3 + 4 * k, 420], ['presence', 1 + 3 * k, 3400], ['compressor', -24, 2 + k, 8, 160, 2 + 2 * k]] },
} as const satisfies Record<string, { label: string; hint: string; steps: (k: number) => [string, ...number[]][] }>;
export type VoiceId = keyof typeof VOICES;
const TOUCHED = new Set(Object.values(VOICES).flatMap(v => v.steps(1).map(([id]) => id as string)));

export const voiceChain = (id: VoiceId, strength: number): Effect[] => VOICES[id].steps(clamp(strength, 0, 1)).map(([type, ...values]) => makeAudioEffect(type, values));
/** O clipe tem som próprio, e não está zerado. */
export const sounds = (p: Project, c: Clip) => { const s = activeSide(c); return !!mediaOf(p, s)?.hasAudio && (s.volume > 0 || !!s.keys.volume?.length); };

/** Troca o tratamento da voz, sem mexer nos outros efeitos do clipe. Nulo tira o tratamento. */
export function treatVoice(p: Project, ids: readonly string[], id: VoiceId | null, strength = 0.5): number {
  let changed = 0;
  for (const clip of ids) {
    const c = findClip(p, clip)?.clip;
    if (!c || !sounds(p, c)) continue;
    const s = activeSide(c);
    s.audio = [...id ? voiceChain(id, strength) : [], ...s.audio.filter(e => !TOUCHED.has(e.type))];
    if (id) s.voice = false; // a melhoria antiga faria o mesmo trabalho duas vezes
    changed++;
  }
  return changed;
}

/** Teto de pico recomendado para a compressão das plataformas não distorcer. */
export const CEILING = -1;
/** Daqui para cima quem aumenta é a entrada do limitador: o teto dele não desceria o bastante para segurar o volume geral. */
const MOST = 11, MOST_INPUT = 24;
/** Muda o volume geral por `gain` decibéis. O limitador entra quando o pico passaria do teto, e fica se já estava segurando. */
export function setGain(master: Channel, gain: number, peak: number) {
  const db = (v: number) => 20 * Math.log10(Math.max(v, 1e-6)), old = master.audio.find(e => e.type === 'limiter' && e.on);
  const total = db(master.volume) + (old?.values[1] ?? 0) + gain, volume = Math.min(MOST, total), input = clamp(total - volume, 0, MOST_INPUT);
  master.volume = 10 ** (volume / 20);
  // O limitador entra antes do volume geral: o teto dele desconta esse volume.
  master.audio = master.audio.filter(e => e.type !== 'limiter');
  if (old || input || db(peak) + gain > CEILING) master.audio.push(makeAudioEffect('limiter', [clamp(CEILING - volume, -12, 0), input]));
}

/** Silêncios que cabem no que o clipe mostra, em segundos da mídia. */
export function silencesOf(c: Clip, levels: Float32Array, o: SilenceOptions): [number, number][] {
  const s = activeSide(c), to = s.in + s.duration * s.speed;
  return findSilences(levels, o).map(([a, b]): [number, number] => [Math.max(a, s.in), Math.min(b, to)]).filter(([a, b]) => (b - a) / s.speed >= MIN_DURATION);
}

/** Batidas de um clipe de música, em segundos da linha do tempo, uma a cada `every`. */
export function beatsIn(c: Clip, levels: Float32Array, every = 1): number[] {
  const s = activeSide(c), end = clipEnd(c);
  return beatsOf(levels, LEVELS_PER_SECOND).filter((_, i) => i % every === 0).map(t => c.start + (t - s.in) / s.speed).filter(t => t >= c.start && t < end);
}
/** O clipe de som mais longo fora da trilha principal: na prática, a música. */
export function musicClip(p: Project, levelsOf: LevelsOf): Clip | null {
  const all = p.tracks.filter(t => t.kind === 'audio').flatMap(t => t.clips).filter(c => sounds(p, c) && levelsOf(activeSide(c).mediaId!));
  return all.reduce<Clip | null>((a, b) => !a || activeSide(b).duration > activeSide(a).duration ? b : a, null);
}
export function markBeats(p: Project, beats: readonly number[]) { p.markers = [...new Set([...p.markers, ...beats.map(t => Math.round(t * p.fps) / p.fps)])].sort((a, b) => a - b).slice(0, 10_000); }
/** Corta o clipe em cada batida que cai dentro dele. */
export function cutOnBeats(p: Project, id: string, beats: readonly number[]): number {
  let cuts = 0;
  for (const t of [...beats].sort((a, b) => b - a)) if (splitClip(p, id, Math.round(t * p.fps) / p.fps)) cuts++;
  return cuts;
}

/** Põe voz e música estimadas em duas trilhas, no lugar do som do clipe, que fica guardado e mudo. */
export function placeParts(p: Project, id: string, voice: Media, music: Media, names: [string, string]): string[] {
  const f = findClip(p, id);
  if (!f) return [];
  const s = activeSide(f.clip), made = [voice, music].map((m, i) => {
    p.media.push(m);
    const side = structuredClone(s), track = addTrack(p, 'audio', names[i]);
    Object.assign(side, { mediaId: m.id, in: 0, effects: [], scene: null });
    const clip = makeClip(side, { start: f.clip.start });
    track.clips.push(clip);
    return clip.id;
  });
  s.volume = 0; delete s.keys.volume;
  return made;
}
