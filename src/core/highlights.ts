// Momentos de uma gravação longa que valem um olhar. São pistas medidas no som e na fala, não uma nota: quem escolhe é a pessoa.
import { LEVELS_PER_SECOND, findSilences } from './silence';
import type { Word } from './speech';

export type Clue =
  | { kind: 'mark'; t: number }
  /** O som sobe de repente: risada, susto, comemoração. */
  | { kind: 'burst'; t: number; db: number }
  /** Quase sem pausa. */
  | { kind: 'talk'; share: number }
  | { kind: 'question'; t: number; text: string };
export interface Moment { from: number; to: number; clues: Clue[] }
export interface MomentOptions { /** Duração desejada, em segundos. */ length: number; most: number; marks: readonly number[]; words: readonly Word[] }

const STEP = 1, BURST_DB = 8, BUSY = 0.85, SNAP = 4, BEFORE = 0.6;
const db = (v: number) => 20 * Math.log10(Math.max(1e-5, v));

/** Volume médio de cada segundo, em dB. */
export function secondsOf(levels: Float32Array): number[] {
  const out: number[] = [];
  for (let at = 0; at < levels.length; at += LEVELS_PER_SECOND) { const part = levels.subarray(at, at + LEVELS_PER_SECOND); out.push(db(Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length))); }
  return out;
}
const middle = (list: number[]) => list.length ? [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] : -100;

/** Frases que terminam em interrogação, pelo que foi transcrito. */
export function questionsIn(words: readonly Word[]): { t: number; text: string }[] {
  const out: { t: number; text: string }[] = [];
  let begin = 0;
  words.forEach((w, i) => {
    if (!/[.!?…。？！]["”»)]*$/.test(w.text.trim())) return;
    if (/[?？]/.test(w.text)) out.push({ t: words[begin].start, text: words.slice(begin, i + 1).map(x => x.text).join('').trim().slice(-140) });
    begin = i + 1;
  });
  return out;
}

/** Trechos que não se sobrepõem, em ordem de tempo, cada um com o motivo. */
export function findMoments(levels: Float32Array, duration: number, o: MomentOptions): Moment[] {
  const length = Math.min(o.length, duration), loud = secondsOf(levels), usual = middle(loud.filter(v => v > -50)), asked = questionsIn(o.words), silences = findSilences(levels, { threshold: Math.min(-30, usual - 14), minDuration: 0.35, padding: 0 });
  const quiet = (from: number, to: number) => silences.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, to) - Math.max(a, from)), 0);
  const clues = (from: number, to: number): Clue[] => {
    const list: Clue[] = o.marks.filter(t => t >= from && t < to).map(t => ({ kind: 'mark', t }));
    let top = -1;
    for (let s = Math.ceil(from); s < Math.min(to, loud.length); s++) if (top < 0 || loud[s] > loud[top]) top = s;
    if (top >= 0 && usual > -50 && loud[top] - usual >= BURST_DB) list.push({ kind: 'burst', t: top, db: Math.round(loud[top] - usual) });
    const question = asked.find(q => q.t >= from && q.t < to);
    if (question) list.push({ kind: 'question', ...question });
    const share = 1 - quiet(from, to) / Math.max(0.1, to - from), sound = loud.slice(Math.floor(from), Math.ceil(to));
    if (share >= BUSY && middle(sound) > -45) list.push({ kind: 'talk', share });
    return list;
  };
  /** Só ordena; nunca é mostrado, porque não prevê audiência. */
  const weight = (list: Clue[]) => list.reduce((sum, c) => sum + (c.kind === 'mark' ? 100 : c.kind === 'burst' ? 2 + Math.min(c.db, 24) / 6 : c.kind === 'question' ? 3 : c.share), 0);
  const edge = (t: number, way: -1 | 1) => { const near = silences.map(([a, b]) => way < 0 ? b : a).filter(x => (x - t) * way >= -0.01 && Math.abs(x - t) <= SNAP); return near.length ? near.reduce((m, x) => Math.abs(x - t) < Math.abs(m - t) ? x : m) : t; };
  const at = (from: number) => { const start = Math.max(0, Math.min(duration - length, from)); return { from: start, to: start + length }; };
  // A pista fica no primeiro terço: o que prende precisa chegar cedo.
  const starts = new Set<number>([...o.marks.map(t => t - length * 0.3), ...asked.map(q => q.t - BEFORE)]);
  for (let t = 0; t <= Math.max(0, duration - length); t += STEP) starts.add(t);
  const found = [...starts].map(at).map(w => ({ ...w, clues: clues(w.from, w.to) })).filter(w => w.clues.length).map(w => {
    const key = w.clues.find(c => c.kind !== 'talk') as { t: number } | undefined;
    return { ...w, rank: weight(w.clues) - (key ? Math.abs(key.t - w.from - length * 0.25) / length : 0) };
  }).sort((a, b) => b.rank - a.rank || a.from - b.from);
  const picked: Moment[] = [];
  for (const w of found) {
    if (picked.length >= o.most) break;
    const from = Math.max(0, edge(w.from, -1) - (edge(w.from, -1) === w.from ? 0 : 0.12)), to = Math.min(duration, edge(w.to, 1));
    if (picked.some(x => x.from < to && x.to > from)) continue;
    picked.push({ from: Math.round(from * 100) / 100, to: Math.round(to * 100) / 100, clues: clues(from, to) });
  }
  return picked.sort((a, b) => a.from - b.from);
}
