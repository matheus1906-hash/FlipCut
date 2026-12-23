// Transforma fala em legendas: onde cortar o som para transcrever e como agrupar as palavras na tela.
import type { Caption } from './captions';
import { activeSide, clipEnd, mediaOf } from './project';
import type { Clip, Project } from './types';

/** Amostras por segundo que o modelo de fala espera. */
export const SPEECH_RATE = 16_000;
export interface Word { start: number; end: number; text: string }

const FRAMES = 50; // medições de volume por segundo
const FRAME = SPEECH_RATE / FRAMES;
/** O modelo ouve até 30 s por vez. */
const LONGEST = 28 * FRAMES;
/** O corte cai no ponto mais quieto destes últimos segundos, para não partir palavras. */
const SEARCH = 10 * FRAMES;
/** Uma pausa deste tamanho encerra o trecho. */
const GAP = 3 * FRAMES;
/** Janela em que o ruído de fundo é medido. */
const FLOOR_WINDOW = 15 * FRAMES;
/** Quanto a fala precisa passar do ruído de fundo. */
const ABOVE_FLOOR = 3;
/** Acima disto é som de qualquer forma: pode ser fala sobre música. */
const CERTAINLY_SOUND = 0.02;
const CERTAINLY_SILENT = 0.0003;
const MARGIN = 10;
const SHORTEST = 0.3 * FRAMES;

/** Marca as medições que podem ser fala, comparando com o ruído de fundo de cada região. */
function findSound(levels: number[]): boolean[] {
  const floors: number[] = [];
  for (let i = 0; i < levels.length; i += FLOOR_WINDOW) {
    const around = levels.slice(Math.max(0, i - FLOOR_WINDOW), i + FLOOR_WINDOW * 2).sort((a, b) => a - b);
    floors.push(around[Math.floor(around.length * 0.1)]);
  }
  return levels.map((v, i) => v > CERTAINLY_SOUND || v > Math.max(CERTAINLY_SILENT, floors[Math.floor(i / FLOOR_WINDOW)] * ABOVE_FLOOR));
}

/** Volume (RMS) de cada quadro de medição. */
const levelsOf = (sound: Float32Array) => Array.from({ length: Math.ceil(sound.length / FRAME) }, (_, i) => {
  const part = sound.subarray(i * FRAME, (i + 1) * FRAME);
  return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
});

const LEVELED = 0.08, MAX_GAIN = 40, AROUND = FRAMES / 2;

/** Aproxima vozes altas e baixas. Sem isto, o modelo ignora quem fala baixo logo depois de quem fala alto. */
export function levelSpeech(sound: Float32Array): Float32Array {
  const levels = levelsOf(sound);
  const gains = levels.map((_, i) => Math.min(MAX_GAIN, LEVELED / Math.max(...levels.slice(Math.max(0, i - AROUND), i + AROUND), 1e-6)));
  return sound.map((v, i) => {
    const at = i / FRAME, k = Math.floor(at);
    const next = gains[Math.min(gains.length - 1, k + 1)];
    return Math.max(-1, Math.min(1, v * (gains[k] + (next - gains[k]) * (at - k))));
  });
}

/** Trechos com som, em amostras: [início, fim]. Pular o silêncio evita que o modelo invente frases. */
export function splitSpeech(sound: Float32Array): [number, number][] {
  const levels = levelsOf(sound);
  const isSound = findSound(levels);
  const parts: [number, number][] = [];
  for (let from = 0; from < levels.length;) {
    const first = isSound.indexOf(true, from);
    if (first < 0) break;
    let last = first;
    for (let i = first; i < levels.length && i - last < GAP && i - first < LONGEST; i++) if (isSound[i]) last = i;
    const start = Math.max(from, first - MARGIN);
    let end = Math.min(levels.length, last + 1 + MARGIN);
    if (end - start > LONGEST - GAP && isSound.indexOf(true, end) >= 0) {
      let quietest = end - SEARCH;
      for (let i = quietest; i < end; i++) if (levels[i] < levels[quietest]) quietest = i;
      end = quietest + 1;
    }
    if (last - first >= SHORTEST) parts.push([start * FRAME, Math.min(sound.length, end * FRAME)]);
    from = end;
  }
  return parts;
}

export interface GroupOptions { maxChars: number; maxSeconds: number }
/** Pausa que sempre começa uma legenda nova. */
const PAUSE = 0.7;
/** A legenda fica um instante a mais na tela, para dar tempo de ler. */
const LINGER = 0.25;
const MIN_TIME = 0.4;
const SENTENCE_END = /[.!?…。！？]["'”’»)]*$/;
const CLAUSE_END = /[,;:、，；：]$/;
/** Ideogramas ocupam o dobro do espaço de uma letra latina. */
const WIDE = /[\u1100-\u11ff\u2e80-\ua4cf\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/g;
const widthOf = (s: string) => s.length + (s.match(WIDE)?.length ?? 0);

export type TimedCaption = Required<Caption>;

/** Agrupa palavras em legendas curtas, sem atravessar frases nem pausas. */
export function groupWords(words: Word[], { maxChars, maxSeconds }: GroupOptions): TimedCaption[] {
  const groups: Word[][] = [];
  let text = '';
  for (const word of words) {
    const group = groups[groups.length - 1], last = group?.[group.length - 1];
    const joined = text + word.text;
    const fresh = !last || word.start - last.end > PAUSE || word.end - group[0].start > maxSeconds || widthOf(joined.trim()) > maxChars
      || SENTENCE_END.test(last.text) || CLAUSE_END.test(last.text) && widthOf(text.trim()) > maxChars * 0.6;
    if (fresh) { groups.push([word]); text = word.text; } else { group.push(word); text = joined; }
  }
  return groups.map((group, i) => {
    const start = group[0].start, next = groups[i + 1]?.[0].start ?? Infinity;
    const end = Math.max(start + MIN_TIME, Math.min(next, group[group.length - 1].end + LINGER));
    return { start, end, text: group.map(w => w.text).join('').trim(), timing: timingOf(group, start, end) };
  }).filter(c => c.text);
}

/** Só palavras separadas por espaço são destacadas; um pedaço sem espaço continua a palavra anterior. */
function timingOf(group: Word[], start: number, end: number): number[] {
  const starts = group.filter((w, i) => !i || /^\s/.test(w.text)).map(w => (w.start - start) / (end - start));
  return starts.map(v => Math.min(1, Math.max(0, Math.round(v * 1000) / 1000)));
}

/** Onde procurar fala: um clipe, os vídeos ou também as trilhas de áudio. */
export type SpeechScope = 'clip' | 'videos' | 'all';

export function clipsWithSound(p: Project, scope: SpeechScope, selected: string | null): Clip[] {
  const tracks = scope === 'clip' ? p.tracks : p.tracks.filter(t => !t.muted && (scope === 'all' || t.kind !== 'audio'));
  return tracks.flatMap(t => t.clips)
    .filter(c => (scope !== 'clip' || c.id === selected) && mediaOf(p, activeSide(c))?.hasAudio && activeSide(c).volume > 0)
    .sort((a, b) => a.start - b.start);
}

/** Palavras medidas no som do clipe (em segundos da mídia, a partir do ponto de entrada) levadas para a linha do tempo. */
export function placeWords(clip: Clip, words: Word[]): Word[] {
  const { speed } = activeSide(clip), end = clipEnd(clip);
  const at = (t: number) => Math.min(end, clip.start + t / speed);
  return words.map(w => ({ text: w.text, start: at(w.start), end: at(w.end) })).filter(w => w.start < end);
}
