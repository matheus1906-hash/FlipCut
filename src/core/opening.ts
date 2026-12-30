// Os primeiros segundos: duas versões da abertura e o que dá para medir nela. Medidas, nunca uma previsão de audiência.
import { CAPTION_TRACK } from './captions';
import { flipClip } from './edit';
import type { PictureLook } from './picture';
import { activeSide, clipEnd, mainTrack } from './project';
import { END_TRACK, TITLE_TRACK } from './shorts';
import type { Clip, Project, SideIndex } from './types';

/** Segundos que contam como abertura e os instantes marcados nela. */
export const OPENING = 5, MARKS = [1, 3, 5] as const;
/** Imagens guardadas por segundo de abertura. */
export const PACE = 8;

const openingClips = (p: Project): Clip[] => p.tracks.filter(t => t.kind !== 'audio' && t.name !== CAPTION_TRACK && t.name !== END_TRACK).flatMap(t => t.clips).filter(c => c.start < OPENING);
/** A abertura tem duas versões quando algum clipe dela tem lado B. */
export const hasTwoOpenings = (p: Project) => openingClips(p).some(c => c.sides[1]);

/** Cópia do projeto com a abertura escolhida; o resto do vídeo fica igual. */
export function withOpening(p: Project, side: SideIndex): Project {
  const copy = structuredClone(p);
  useOpening(copy, side);
  return copy;
}
export function useOpening(p: Project, side: SideIndex) {
  for (const { id, sides, active } of openingClips(p)) if (sides[1] && active !== side) flipClip(p, id);
}
/** Cria a abertura B, por enquanto igual à A, no primeiro clipe e no título. */
export function addOpening(p: Project) {
  const first = mainTrack(p).clips[0], title = p.tracks.find(t => t.name === TITLE_TRACK)?.clips[0];
  for (const c of [first, title]) if (c && !c.sides[1]) flipClip(p, c.id);
  useOpening(p, 1);
}

/** Põe marcadores nos instantes que decidem se a pessoa fica. */
export function markOpening(p: Project) { p.markers = [...new Set([...p.markers, ...MARKS])].sort((a, b) => a - b); }

export interface OpeningFacts {
  /** O primeiro quadro, como ele aparece no vídeo pronto. */
  look: PictureLook;
  /** Rostos, pessoas ou bichos no primeiro quadro. */
  subjects: number;
  /** Quando a imagem muda de verdade pela primeira vez; null se não mudou na abertura inteira. */
  change: number | null;
  /** Volume mais alto do primeiro segundo, de 0 a 1. */
  sound: number;
}
export type OpeningIssue =
  | { kind: 'dark' | 'bright' | 'blurry' | 'alone' | 'still' | 'silent' }
  | { kind: 'wordy'; words: number }
  | { kind: 'fast'; words: number; seconds: number };

const DARK = 0.16, BRIGHT = 0.9, BLURRY = 0.09, MANY_WORDS = 12, QUIET = 0.01;
/** Palavras lidas por segundo, sem pressa, num celular. */
const READING = 3.2;
const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** Textos que estão na tela em `t`. */
const textsAt = (p: Project, t: number) => p.tracks.filter(x => x.kind !== 'audio' && !x.hidden).flatMap(x => x.clips).filter(c => c.start <= t + 1e-3 && clipEnd(c) > t && activeSide(c).text.trim() && !activeSide(c).mediaId);

export function openingIssues(p: Project, f: OpeningFacts): OpeningIssue[] {
  const list: OpeningIssue[] = [];
  if (f.look.light < DARK) list.push({ kind: 'dark' }); else if (f.look.light > BRIGHT) list.push({ kind: 'bright' });
  if (f.look.detail < BLURRY) list.push({ kind: 'blurry' });
  if (!f.subjects) list.push({ kind: 'alone' });
  const words = textsAt(p, 0).reduce((sum, c) => sum + wordsOf(activeSide(c).text), 0);
  if (words > MANY_WORDS) list.push({ kind: 'wordy', words });
  for (const c of openingClips(p)) {
    const s = activeSide(c), n = s.mediaId ? 0 : wordsOf(s.text);
    if (n > 2 && n / s.duration > READING) list.push({ kind: 'fast', words: n, seconds: Math.round(s.duration * 10) / 10 });
  }
  if (f.change === null || f.change > MARKS[1]) list.push({ kind: 'still' });
  if (f.sound < QUIET) list.push({ kind: 'silent' });
  return list;
}

/** O que conferir antes de publicar. Cada projeto tem a sua lista. */
export interface CheckItem { text: string; done: boolean }
export const DEFAULT_CHECKS = ['Assisti até o fim, no celular e sem som', 'Título e legendas sem erro', 'Preço, link e cupom conferidos', 'Aviso de publicidade, se for anúncio', 'Tenho direito de usar as músicas e as imagens', 'Capa salva'];
export const MOST_CHECKS = 40, LONGEST_CHECK = 200;
