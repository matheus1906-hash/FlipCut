import { addTrack } from './edit';
import { retime, type Term } from './dictionary';
import { COMMON_ZONE, isVertical, overlap, type Box } from './platforms';
import { activeSide, clipEnd, makeClip, makeSide } from './project';
import type { Clip, Project, Side, TextFont } from './types';

export interface Caption { /** Momento de cada palavra, de 0 a 1 da duração. Sem isto, o destaque anda em ritmo constante. */ timing?: number[]; start: number; end: number; text: string }

/** Preferências de legenda do projeto. `language` vazio pede a detecção automática. */
export interface SpeechSettings { language: string; style: CaptionStyle; terms: Term[] }

export const CAPTION_TRACK = 'Legendas';
type Look = Pick<Side, 'textStyle' | 'textFont' | 'textColor' | 'textBack' | 'textAnimation' | 'scale' | 'y'>;
export interface CaptionLook { label: string; maxChars: number; maxSeconds: number; look: Look }
const lookOf = (label: string, maxChars: number, maxSeconds: number, look: Partial<Look>): CaptionLook =>
  ({ label, maxChars, maxSeconds, look: { textStyle: 'karaoke', textFont: 'sans', textColor: '#ffffff', textBack: '#0c0d10', textAnimation: 'none', scale: 0.7, y: 0.34, ...look } });
/** Limites de cada estilo: letras (ideogramas contam em dobro) e segundos por legenda. */
export const CAPTION_STYLES = {
  words: lookOf('Curtas, palavra a palavra', 30, 3, { textAnimation: 'pop' }),
  phrases: lookOf('Frases inteiras', 70, 6, { textStyle: 'box', scale: 0.5, y: 0.38 }),
  shorts: lookOf('Shorts: palavra em destaque', 18, 1.8, { textFont: 'impact', textBack: '#000000', textAnimation: 'pop', scale: 0.95 }),
  shortsBox: lookOf('Shorts: caixa escura', 22, 2.2, { textStyle: 'box', scale: 0.72 }),
  contrast: lookOf('Grande e de alto contraste', 24, 3, { textStyle: 'tape', textColor: '#ffe600', textBack: '#000000', scale: 0.85 }),
} as const satisfies Record<string, CaptionLook>;
export type CaptionStyle = keyof typeof CAPTION_STYLES;

/** Altura das letras e de cada linha, iguais às do desenho em `titles.ts`. */
const LETTER = 0.1, LINE = 1.25, ROOM = 0.88;
/** Largura média de uma letra em relação à altura, com folga. */
const WIDTHS: Partial<Record<TextFont, number>> = { impact: 0.45, poster: 0.48, narrow: 0.48 };
const lettersOf = (s: string) => s.length + (s.match(/[\u1100-\u11ff\u2e80-\ua4cf\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/g)?.length ?? 0) * 0.7;

/** Tamanho aproximado do texto na tela, em frações do quadro. */
export function captionSize(p: Pick<Project, 'width' | 'height'>, s: Pick<Side, 'text' | 'textFont' | 'scale'>) {
  const size = Math.min(p.width, p.height) * LETTER, each = size * (WIDTHS[s.textFont] ?? 0.58), lines: number[] = [];
  for (const paragraph of s.text.split('\n')) {
    let line = 0;
    for (const w of paragraph.split(' ').filter(Boolean)) {
      const width = lettersOf(w) * each;
      if (line && line + each + width > p.width * ROOM) { lines.push(line); line = width; } else line += (line ? each : 0) + width;
    }
    lines.push(line);
  }
  return { width: (Math.max(...lines) + size * 0.4) * s.scale / p.width, height: lines.length * size * LINE * s.scale / p.height };
}
/** Retângulo que a legenda ocupa. */
export function captionBox(p: Pick<Project, 'width' | 'height'>, s: Pick<Side, 'text' | 'textFont' | 'scale' | 'x' | 'y'>): Box {
  const { width, height } = captionSize(p, s);
  return { x: 0.5 + s.x - width / 2, y: 0.5 + s.y - height / 2, width, height };
}

/** Onde a legenda fica: embaixo, no meio ou em cima, sempre dentro da área livre. */
export const CAPTION_PLACES = { low: 'Embaixo', middle: 'No meio', high: 'Em cima' } as const;
export type CaptionPlace = keyof typeof CAPTION_PLACES;

/** Ajusta tamanho e altura ao quadro. No vídeo vertical, foge das áreas cobertas pelos aplicativos. */
export function fitCaption(p: Pick<Project, 'width' | 'height'>, style: CaptionStyle, text: string, place: CaptionPlace = 'low') {
  const { look } = CAPTION_STYLES[style], tall = isVertical(p), room = tall ? 1 - 2 * COMMON_ZONE.side : 0.94;
  const natural = captionSize(p, { ...look, text }), scale = Math.round(look.scale * Math.min(1, room / natural.width) * 1000) / 1000;
  const { height } = captionSize(p, { ...look, text, scale });
  const top = tall ? COMMON_ZONE.top + 0.004 : 0.05, bottom = tall ? 1 - COMMON_ZONE.bottom - 0.004 : 0.95;
  const low = tall ? bottom - height / 2 - 0.5 : Math.min(look.y, bottom - height / 2 - 0.5), high = top + height / 2 - 0.5;
  const y = place === 'low' ? low : place === 'high' ? high : tall ? (low + high) / 2 : 0;
  return { ...look, scale, x: 0, y: Math.round(y * 1000) / 1000 };
}

/** Escolhe a altura que menos cobre rostos e personagens. Embaixo ganha nos empates. */
export function bestPlace(p: Pick<Project, 'width' | 'height'>, style: CaptionStyle, seen: { box: Box; weight: number }[]): CaptionPlace {
  const text = 'palavra '.repeat(Math.max(1, Math.round(CAPTION_STYLES[style].maxChars / 10))).trim();
  const cost = (place: CaptionPlace) => { const box = captionBox(p, { ...fitCaption(p, style, text, place), text }); return seen.reduce((sum, s) => sum + overlap(box, s.box) * s.weight, 0); };
  const costs = (['low', 'high', 'middle'] as const).map(place => ({ place, cost: cost(place) }));
  return costs.reduce((best, c) => c.cost < best.cost - 1e-4 ? c : best).place;
}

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

const clock = (t: number, comma: string) => {
  const ms = Math.max(0, Math.round(t * 1000)), pad = (n: number, w = 2) => String(Math.floor(n)).padStart(w, '0');
  return `${pad(ms / 3_600_000)}:${pad((ms / 60_000) % 60)}:${pad((ms / 1000) % 60)}${comma}${pad(ms % 1000, 3)}`;
};
/** Linha vazia encerra a legenda nos dois formatos: não pode aparecer dentro do texto. */
const solid = (s: string) => s.replace(/\r/g, '').replace(/\n{2,}/g, '\n').replaceAll('-->', '→');

export const toSrt = (captions: Caption[]) =>
  captions.map((c, i) => `${i + 1}\n${clock(c.start, ',')} --> ${clock(c.end, ',')}\n${solid(c.text)}\n`).join('\n');

export const toVtt = (captions: Caption[]) =>
  `WEBVTT\n\n${captions.map(c => `${clock(c.start, '.')} --> ${clock(c.end, '.')}\n${solid(c.text).replaceAll('&', '&amp;').replaceAll('<', '&lt;')}\n`).join('\n')}`;

const assTime = (t: number) => { const cs = Math.max(0, Math.round(t * 100)), pad = (n: number) => String(Math.floor(n)).padStart(2, '0'); return `${Math.floor(cs / 360_000)}:${pad((cs / 6000) % 60)}:${pad((cs / 100) % 60)}.${pad(cs % 100)}`; };
/** ASS guarda a cor ao contrário: azul, verde, vermelho. */
const assColor = (hex: string) => `&H00${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}`.toUpperCase();
/** Chaves e barras são comandos no ASS. */
const assText = (s: string) => s.replace(/[{}\\]/g, c => c === '{' ? '(' : c === '}' ? ')' : '/').replace(/\r?\n/g, '\\N');

/** ASS mantém tamanho, cor, lugar e a palavra em destaque. */
export function toAss(p: Project, clips = captionClips(p)): string {
  const lines = clips.map(c => {
    const s = activeSide(c), words = s.text.split(/(\s+)/), spoken = s.textStyle === 'karaoke' && s.timing.length === words.filter((w, i) => i % 2 === 0 && w).length;
    const size = Math.round(Math.min(p.width, p.height) * LETTER * s.scale * 1.2), boxed = s.textStyle === 'box' || s.textStyle === 'tape';
    let n = 0;
    const body = !spoken ? assText(s.text) : words.map((w, i) => {
      if (i % 2 || !w) return assText(w);
      const from = n ? s.timing[n] : 0, to = s.timing[++n] ?? 1;
      return `{\\k${Math.max(0, Math.round((to - from) * s.duration * 100))}}${assText(w)}`;
    }).join('');
    const place = `\\an5\\pos(${Math.round((0.5 + s.x) * p.width)},${Math.round((0.5 + s.y) * p.height)})\\fs${size}`;
    return `Dialogue: 0,${assTime(c.start)},${assTime(clipEnd(c))},${boxed ? 'Caixa' : 'Legenda'},,0,0,0,,{${place}\\1c${assColor(spoken ? '#ffb224' : s.textColor)}&\\2c${assColor(s.textColor)}&\\3c${assColor(s.textBack)}&}${body}`;
  });
  const style = (name: string, border: number) => `Style: ${name},Arial,60,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,${border},4,0,5,40,40,40,1`;
  return ['[Script Info]', 'ScriptType: v4.00+', 'WrapStyle: 0', 'ScaledBorderAndShadow: yes', `PlayResX: ${p.width}`, `PlayResY: ${p.height}`, '', '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    style('Legenda', 1), style('Caixa', 3), '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text', ...lines, ''].join('\n');
}

export const CAPTION_FILES = { srt: 'SRT: YouTube, Instagram e quase tudo', vtt: 'VTT: sites', ass: 'ASS: mantém estilo e palavra em destaque' } as const;
export type CaptionFile = keyof typeof CAPTION_FILES;
/** Legendas em arquivo, com o tempo contado a partir de `range`, quando só um trecho é exportado. */
export function captionFile(p: Project, kind: CaptionFile, range?: { from: number; to: number }): string {
  const clips = captionClips(p).filter(c => !range || c.start < range.to && clipEnd(c) > range.from).map(c => {
    if (!range) return c;
    const s = activeSide(c), from = Math.max(c.start, range.from), end = Math.min(clipEnd(c), range.to), duration = end - from;
    const timing = s.timing.map(t => Math.min(1, Math.max(0, (c.start + t * s.duration - from) / duration)));
    return makeClip({ ...s, duration, timing }, { start: from - range.from });
  });
  if (kind === 'ass') return toAss(p, clips);
  const list = clips.map(c => ({ start: c.start, end: clipEnd(c), text: activeSide(c).text }));
  return kind === 'vtt' ? toVtt(list) : toSrt(list);
}

/** Apaga as legendas atuais antes de criar outras. Trilhas de legenda com outros clipes ficam como estão. */
export function removeCaptions(p: Project) {
  p.tracks = p.tracks.filter(t => t.name !== CAPTION_TRACK || t.clips.some(c => activeSide(c).mediaId));
}

export function addCaptions(p: Project, captions: Caption[], style: CaptionStyle = 'words', place: CaptionPlace = 'low') {
  const track = addTrack(p, 'video', CAPTION_TRACK);
  let end = 0;
  for (const c of captions) {
    const start = Math.max(end, c.start);
    if (c.end - start < 0.1) continue;
    track.clips.push(makeClip(makeSide(null, { text: c.text, duration: c.end - start, timing: c.timing ?? [], ...fitCaption(p, style, c.text, place) }), { start }));
    end = c.end;
  }
}

/** Troca o visual de todas as legendas sem mexer em texto nem em tempo. */
/** Altura em que uma legenda está hoje, pela mais próxima das três. */
export function placeOf(p: Pick<Project, 'width' | 'height'>, style: CaptionStyle, side: { text: string; y: number }): CaptionPlace {
  const away = (place: CaptionPlace) => Math.abs(fitCaption(p, style, side.text, place).y - side.y);
  return (['low', 'middle', 'high'] as const).reduce((best, place) => away(place) < away(best) ? place : best);
}

export function restyleCaptions(p: Project, style: CaptionStyle, place: CaptionPlace) {
  for (const c of captionClips(p)) Object.assign(activeSide(c), fitCaption(p, style, activeSide(c).text, place));
}

/** Clipes de legenda, na ordem em que aparecem. */
export const captionClips = (p: Project): Clip[] =>
  p.tracks.filter(t => t.name === CAPTION_TRACK).flatMap(t => t.clips).filter(c => !activeSide(c).mediaId && activeSide(c).text.trim()).sort((a, b) => a.start - b.start);

export const captionsOf = (p: Project): Caption[] => captionClips(p).map(c => ({ start: c.start, end: clipEnd(c), text: activeSide(c).text }));

/** Reescreve legendas pelo id, mantendo o ritmo das palavras que não mudaram. Uma legenda vazia sai do vídeo. */
export function rewriteCaptions(p: Project, texts: ReadonlyMap<string, string>): number {
  let changed = 0;
  for (const c of captionClips(p)) {
    const text = texts.get(c.id)?.trim().slice(0, 5000), s = activeSide(c);
    if (text === undefined || text === s.text) continue;
    s.timing = retime(s.text, text, s.timing);
    s.text = text;
    changed++;
  }
  for (const t of p.tracks) if (t.name === CAPTION_TRACK) t.clips = t.clips.filter(c => activeSide(c).mediaId || !texts.has(c.id) || activeSide(c).text);
  return changed;
}

/** Cópia do projeto sem legenda na imagem, para entregá-la em arquivo separado. */
export const withoutCaptions = (p: Project): Project => ({ ...p, tracks: p.tracks.map(t => t.name === CAPTION_TRACK ? { ...t, clips: t.clips.filter(c => activeSide(c).mediaId) } : t) });
