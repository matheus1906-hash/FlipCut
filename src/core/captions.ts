import { addTrack } from './edit';
import { activeSide, clipEnd, makeClip, makeSide } from './project';
import type { Project } from './types';

export interface Caption { /** Momento de cada palavra, de 0 a 1 da duração. Sem isto, o destaque anda em ritmo constante. */ timing?: number[]; start: number; end: number; text: string }

export const CAPTION_TRACK = 'Legendas';
/** Limites de cada estilo: letras (ideogramas contam em dobro) e segundos por legenda. */
export const CAPTION_STYLES = { words: { maxChars: 30, maxSeconds: 3 }, phrases: { maxChars: 70, maxSeconds: 6 } } as const;
export type CaptionStyle = keyof typeof CAPTION_STYLES;

const MAX_CAPTIONS = 20_000;

const parseTime = (s: string) => {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})$/.exec(s.trim());
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000 : NaN;
};

/** Lê SRT ou WebVTT. Marcações como <i> são descartadas. */
export function parseCaptions(text: string): Caption[] {
  const captions: Caption[] = [];
  for (const block of text.replace(/^\uFEFF/, '').replace(/\r/g, '').split(/\n{2,}/)) {
    const lines = block.split('\n');
    const at = lines.findIndex(l => l.includes('-->'));
    if (at < 0) continue;
    const [from, to] = lines[at].split('-->');
    const [start, end] = [parseTime(from), parseTime(to.trim().split(/\s/)[0])];
    const body = lines.slice(at + 1).join('\n').replace(/<[^<>]*>/g, '').trim().slice(0, 2000);
    if (body && end > start) captions.push({ start, end, text: body });
    if (captions.length > MAX_CAPTIONS) throw new Error('legendas demais no arquivo');
  }
  if (!captions.length) throw new Error('nenhuma legenda encontrada');
  return captions.sort((a, b) => a.start - b.start);
}

const formatTime = (t: number) => {
  const ms = Math.round(t * 1000);
  const pad = (n: number, w = 2) => String(Math.floor(n)).padStart(w, '0');
  return `${pad(ms / 3_600_000)}:${pad((ms / 60_000) % 60)}:${pad((ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
};

export const toSrt = (captions: Caption[]) =>
  captions.map((c, i) => `${i + 1}\n${formatTime(c.start)} --> ${formatTime(c.end)}\n${c.text}\n`).join('\n');

/** Apaga as legendas atuais antes de criar outras. Trilhas de legenda com outros clipes ficam como estão. */
export function removeCaptions(p: Project) {
  p.tracks = p.tracks.filter(t => t.name !== CAPTION_TRACK || t.clips.some(c => activeSide(c).mediaId));
}

export function addCaptions(p: Project, captions: Caption[], style: CaptionStyle = 'words') {
  const look = style === 'words' ? { textStyle: 'karaoke', textAnimation: 'pop', scale: 0.7, y: 0.34 } as const
    : { textStyle: 'box', textAnimation: 'none', scale: 0.5, y: 0.38 } as const;
  const track = addTrack(p, 'video', CAPTION_TRACK);
  let end = 0;
  for (const c of captions) {
    const start = Math.max(end, c.start);
    if (c.end - start < 0.1) continue;
    track.clips.push(makeClip(makeSide(null, {
      text: c.text, duration: c.end - start, timing: c.timing ?? [], ...look,
    }), { start }));
    end = c.end;
  }
}

export const captionsOf = (p: Project): Caption[] =>
  p.tracks.filter(t => t.name === CAPTION_TRACK).flatMap(t => t.clips)
    .map(c => ({ start: c.start, end: clipEnd(c), text: activeSide(c).text }))
    .filter(c => c.text).sort((a, b) => a.start - b.start);
