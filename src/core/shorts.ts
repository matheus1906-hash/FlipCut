// Modo Shorts: título, tela final, emenda sem corte e a lista do que ainda atrapalha num vídeo em pé.
import { captionBox, captionClips, captionSize } from './captions';
import { addTrack, settle, splitClip } from './edit';
import { COMMON_ZONE, PLATFORMS, coveredBy, isVertical, overlap } from './platforms';
import { EPS, MIN_DURATION, activeSide, clipEnd, mainTrack, makeClip, makeSide, makeTrack, mediaOf, projectDuration, uid } from './project';
import { covers } from './reframe';
import type { Clip, Project, Side, Track } from './types';

export const TITLE_TRACK = 'Título do Short', END_TRACK = 'Tela final', SEAM_TRACK = 'Emenda';
export const SAMPLE_TITLE = 'Escreva o gancho aqui', SAMPLE_ENDS = ['Qual você prefere?\nComente A ou B', 'E você, faria igual?\nComente aqui'] as const;
const TITLE_TIME = 3, END_TIME = 2.5;

/** Diminui o texto até caber na área livre e o encosta em cima, no meio ou embaixo dela. */
export function fitText(p: Pick<Project, 'width' | 'height'>, side: Side, place: 'high' | 'middle') {
  const tall = isVertical(p), room = tall ? 1 - 2 * COMMON_ZONE.side : 0.9, top = tall ? COMMON_ZONE.top : 0.06, bottom = tall ? COMMON_ZONE.bottom : 0.06, high = 1 - top - bottom;
  const size = captionSize(p, side), k = Math.min(1, room / size.width, high / size.height);
  side.scale = Math.round(side.scale * k * 1000) / 1000;
  const { height } = captionSize(p, side);
  side.x = 0;
  side.y = Math.round(((place === 'high' ? top + 0.01 + height / 2 : top + high / 2) - 0.5) * 1000) / 1000;
}

const trackNamed = (p: Project, name: string) => p.tracks.find(t => t.name === name);
const words = (p: Project, text: string, place: 'high' | 'middle', over: Partial<Side>): Side => {
  const side = makeSide(null, { text, textFont: 'impact', textStyle: 'tape', textColor: '#ffffff', textBack: '#000000', textAnimation: 'pop', scale: 1.5, ...over });
  fitText(p, side, place);
  return side;
};

export const titleOf = (p: Project) => { const c = trackNamed(p, TITLE_TRACK)?.clips[0]; return c ? activeSide(c) : null; };
/** Põe ou troca o título dos primeiros segundos. Texto vazio tira. */
export function setTitle(p: Project, text: string) {
  const old = trackNamed(p, TITLE_TRACK);
  if (!text.trim()) { p.tracks = p.tracks.filter(t => t !== old); return; }
  const track = old ?? addTrack(p, 'video', TITLE_TRACK), clip = track.clips[0], end = projectDuration({ ...p, tracks: [mainTrack(p)] });
  if (clip) { const s = activeSide(clip); s.text = text; s.scale = 1.5; fitText(p, s, 'high'); return; }
  track.clips = [makeClip(words(p, text, 'high', { duration: Math.min(TITLE_TIME, end || TITLE_TIME) }))];
}

export const endOf = (p: Project): Clip | null => trackNamed(p, END_TRACK)?.clips[0] ?? null;
/** Pergunta final em duas versões, os lados A e B do mesmo clipe. */
export function setEnd(p: Project, texts: readonly [string, string]) {
  const old = trackNamed(p, END_TRACK);
  if (!texts.some(t => t.trim())) { p.tracks = p.tracks.filter(t => t !== old); return; }
  const end = projectDuration({ ...p, tracks: [mainTrack(p)] }), duration = Math.min(END_TIME, end || END_TIME), track = old ?? addTrack(p, 'video', END_TRACK), active = track.clips[0]?.active ?? 0;
  const side = (text: string) => words(p, text, 'middle', { scale: 1.1, duration, textStyle: 'box', showIn: 0.2 });
  const [a, b] = texts.map(t => t.trim() ? side(t) : null);
  track.clips = [makeClip((a ?? b)!, { start: Math.max(0, end - duration), sides: a && b ? [a, b] : [(a ?? b)!, null], active: a && b ? active : 0 })];
}

/** Cópia do projeto com o texto da capa só no quadro `t`. Sem texto, o próprio projeto. */
export function withCover(p: Project, t: number, text: string): Project {
  if (!text.trim()) return p;
  const track = { ...makeTrack('video', 'Capa'), clips: [makeClip(words(p, text, 'high', { textAnimation: 'none', scale: 1.8, duration: 2 }), { start: Math.max(0, t - 1) })] };
  return { ...p, tracks: [track, ...p.tracks.filter(x => x.name !== TITLE_TRACK && x.name !== END_TRACK)] };
}

/**
 * Emenda o fim com o começo. O início passa para o fim, por cima, aparecendo aos poucos: o último quadro vira o quadro
 * logo antes do primeiro, e a volta não tem corte. O vídeo fica `overlap` segundos mais curto. Devolve por que não deu, ou null.
 */
export function makeLoop(p: Project, seconds: number): string | null {
  const main = mainTrack(p), end = main.clips.length ? clipEnd(main.clips[main.clips.length - 1]) : 0;
  if (trackNamed(p, SEAM_TRACK)) return 'este vídeo já tem uma emenda';
  if (end < seconds * 4) return 'o vídeo é curto demais para emendar';
  if (activeSide(main.clips[main.clips.length - 1]).duration < seconds) return 'o último corte é mais curto que a emenda; escolha uma emenda menor';
  /** Tira os primeiros segundos da trilha e devolve o que saiu. */
  const behead = (track: Track): Clip[] => {
    for (const c of track.clips) if (c.start < seconds - EPS && clipEnd(c) > seconds + EPS && !splitClip(p, c.id, seconds)) {
      // Sobra pequena demais para existir sozinha: fica do lado em que é maior.
      if (seconds - c.start < MIN_DURATION) c.start = seconds; else for (const s of c.sides) if (s) s.duration = Math.min(s.duration, seconds - c.start);
    }
    const head = track.clips.filter(c => c.start < seconds - EPS);
    track.clips = track.clips.filter(c => !head.includes(c));
    for (const c of track.clips) c.start = Math.max(0, c.start - seconds);
    settle(track);
    return head;
  };
  const finish = end - seconds, extra: [Track, Track][] = [];
  for (const track of p.tracks) {
    const last = track.clips[track.clips.length - 1], reaches = !!last && clipEnd(last) >= end - EPS, head = behead(track);
    if (track.kind === 'video' || !head.length || !reaches) continue;
    const tail = track.clips.filter(c => c.start < finish - EPS), final = tail[tail.length - 1];
    if (final) { const s = activeSide(final); s.duration = Math.min(s.duration, finish - final.start); s.fadeOut = Math.min(s.duration, seconds); }
    track.clips = tail;
    for (const c of head) c.start += finish - seconds;
    const first = activeSide(head[0]);
    first.showIn = first.fadeIn = Math.min(seconds, first.duration); first.curveIn = 'linear';
    head[0].transition = null;
    extra.push([track, { ...structuredClone(track), id: uid(), kind: track.kind === 'main' ? 'video' : 'audio', name: SEAM_TRACK, clips: head }]);
  }
  for (const [track, seam] of extra) p.tracks.splice(p.tracks.indexOf(track) + (track.kind === 'main' ? 0 : 1), 0, seam);
  return null;
}

export type ShortsIssue =
  | { kind: 'shape' | 'empty' | 'sampleTitle' | 'noTitle' | 'noCaptions' | 'movedEnd'; t?: number }
  | { kind: 'long'; app: string; most: number; t?: number }
  | { kind: 'covered'; n: number; app: string; t: number }
  | { kind: 'bars'; n: number; t: number }
  | { kind: 'stretched'; n: number; t: number };
/** Ampliação a partir da qual a imagem perde nitidez à vista. */
const STRETCH = 1.8;

/** O que ainda atrapalha, do mais grave ao mais leve. */
export function shortsIssues(p: Project, sample = SAMPLE_TITLE): ShortsIssue[] {
  const list: ShortsIssue[] = [], duration = projectDuration(p);
  if (!isVertical(p)) list.push({ kind: 'shape' });
  if (!duration) { list.push({ kind: 'empty' }); return list; }
  for (const a of PLATFORMS) if (duration > a.longest + 0.05) list.push({ kind: 'long', app: a.label, most: a.longest });
  const pictures = mainTrack(p).clips.map(c => ({ c, s: activeSide(c), m: mediaOf(p, activeSide(c)) })).filter(x => x.m && x.m.width);
  const bars = pictures.filter(({ s, m }) => !s.fillBlur && (!covers(p, m!, s, 0) || !covers(p, m!, s, s.duration)));
  if (bars.length) list.push({ kind: 'bars', n: bars.length, t: bars[0].c.start });
  const stretched = pictures.filter(({ s, m }) => m!.kind === 'video' && Math.min(p.width / m!.width, p.height / m!.height) * s.scale > STRETCH);
  if (stretched.length) list.push({ kind: 'stretched', n: stretched.length, t: stretched[0].c.start });
  if (isVertical(p)) {
    const texts = p.tracks.filter(t => t.kind === 'video' && !t.hidden).flatMap(t => t.clips).filter(c => activeSide(c).text.trim() && !activeSide(c).mediaId);
    for (const a of PLATFORMS) {
      const zones = coveredBy(a), under = texts.filter(c => zones.some(z => overlap(z, captionBox(p, activeSide(c))) > 4e-4));
      if (under.length) list.push({ kind: 'covered', n: under.length, app: a.label, t: Math.min(...under.map(c => c.start)) });
    }
  }
  const title = titleOf(p)?.text, end = endOf(p);
  if (title === sample) list.push({ kind: 'sampleTitle', t: 0 }); else if (!title) list.push({ kind: 'noTitle' });
  if (!captionClips(p).length) list.push({ kind: 'noCaptions' });
  const { clips } = mainTrack(p);
  if (end && clips.length && Math.abs(clipEnd(end) - clipEnd(clips[clips.length - 1])) > 0.1) list.push({ kind: 'movedEnd', t: end.start });
  return list;
}
