// Desmonta um vídeo já exportado. Aqui só contas sobre as medidas dos quadros; quem lê o vídeo é o motor.
import { addCaptions } from '../captions';
import { clamp, makeClip, makeSide } from '../project';
import type { TimedCaption } from '../speech';
import type { Media } from '../types';
import { Report, assemble, type ImportedEdit, type Lane } from './edit';

/** Medidas de um quadro: `far` é a distância até o quadro anterior e `small` a imagem reduzida, em bytes. */
export interface Look { t: number; luma: number; far: number; small: Uint8Array }
export type PassageKind = 'cut' | 'black' | 'white' | 'dissolve' | 'flash';
export interface Passage { kind: PassageKind; from: number; to: number }
export interface FoundText { text: string; start: number; end: number; /** Centro e tamanho, em fração da tela. */ x: number; y: number; width: number; height: number; color: string }
export interface Bars { top: number; bottom: number; left: number; right: number }
export interface Breakdown { passages: Passage[]; texts: FoundText[]; bars: Bars | null; captions: TimedCaption[] }

const CUT = 0.3, DARK = 0.045, BRIGHT = 0.93, LONGEST_MIX = 1.6;
/** Numa fusão, cada quadro do meio é a mistura dos dois extremos. Sobra máxima dessa conta, em relação à diferença entre eles. */
const MIX_ERROR = 0.24, MIX_CHANGE = 0.09;

const CALM = 0.45;

const gap = (a: Uint8Array, b: Uint8Array) => { let sum = 0; for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]); return sum / a.length / 255; };

export function findPassages(looks: Look[]): Passage[] {
  const found: Passage[] = [], step = looks.length > 1 ? (looks[looks.length - 1].t - looks[0].t) / (looks.length - 1) : 1, last = looks.length - 1;
  const free = (from: number, to: number) => !found.some(p => p.from < to + step && p.to > from - step);
  // Passagens pelo preto e pelo branco: um trecho liso com imagem dos dois lados.
  for (const [kind, flat] of [['black', (l: Look) => l.luma < DARK], ['white', (l: Look) => l.luma > BRIGHT]] as const) for (let i = 1; i < last; i++) {
    if (!flat(looks[i])) continue;
    let [a, b] = [i, i];
    while (b < last && flat(looks[b + 1])) b++;
    const end = b, rising = kind === 'black' ? 1 : -1;
    if (a > 0 && b < last && looks[b].t - looks[a].t < 3) {
      while (a > 0 && (looks[a - 1].luma - looks[a].luma) * rising > 0.012 && looks[i].t - looks[a].t < 1.2) a--;
      while (b < last && (looks[b + 1].luma - looks[b].luma) * rising > 0.012 && looks[b].t - looks[end].t < 1.2) b++;
      if (a < i || b > end) found.push({ kind: kind === 'white' && looks[b].t - looks[a].t < 0.5 ? 'flash' : kind, from: looks[a].t, to: looks[b].t });
    }
    i = end;
  }
  for (let i = 1; i <= last; i++) {
    // Um corte é um salto isolado; movimento rápido mantém a diferença alta por vários quadros.
    const around = Math.max(looks[i - 2]?.far ?? 0, looks[i + 2]?.far ?? 0);
    if (looks[i].far > CUT && looks[i].far > around * 1.7 && free(looks[i].t, looks[i].t)) found.push({ kind: 'cut', from: looks[i].t, to: looks[i].t });
  }
  const longest = Math.floor(LONGEST_MIX / step);
  const pace = looks.map((l, i) => i ? gap(looks[i - 1].small, l.small) : 0);
  for (let i = 1; i < last - 2; i++) for (let n = Math.min(longest, last - i - 1); n >= 3; n--) {
    const [a, b] = [looks[i], looks[i + n]];
    if (!free(a.t, b.t)) continue;
    const change = gap(a.small, b.small);
    if (change < MIX_CHANGE) continue;
    // Antes ou depois da fusão a imagem quase para de mudar; num movimento de câmera, a mudança continua igual.
    if (Math.min(pace[i], pace[i + n + 1]) > change / n * CALM || Math.min(pace[i + 1], pace[i + n]) < change / n * CALM) continue;
    let worst = 0;
    for (let k = 1; k < n && worst < MIX_ERROR; k++) worst = Math.max(worst, mixError(a.small, b.small, looks[i + k].small, change, k / n));
    if (worst < MIX_ERROR) { found.push({ kind: 'dissolve', from: a.t, to: b.t }); i += n; break; }
  }
  return found.sort((x, y) => x.from - y.from);
}
function mixError(a: Uint8Array, b: Uint8Array, mid: Uint8Array, change: number, expected: number) {
  let [top, bottom] = [0, 0];
  for (let i = 0; i < a.length; i++) { const d = b[i] - a[i]; top += (mid[i] - a[i]) * d; bottom += d * d; }
  const k = bottom ? top / bottom : 0;
  if (Math.abs(k - expected) > 0.3) return 1;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(mid[i] - a[i] - (b[i] - a[i]) * k);
  return sum / a.length / 255 / change;
}

const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** Quanto dois textos se parecem, de 0 a 1: a leitura erra uma letra ou outra de um quadro para o seguinte. */
export function alike(a: string, b: string) {
  const [x, y] = [letters(a), letters(b)];
  if (!x || !y) return 0;
  const pairs = (s: string) => { const m = new Map<string, number>(); for (let i = 0; i < Math.max(1, s.length - 1); i++) { const k = s.slice(i, i + 2); m.set(k, (m.get(k) ?? 0) + 1); } return m; };
  const [p, q] = [pairs(x), pairs(y)];
  let same = 0, total = 0;
  for (const [k, n] of p) { same += Math.min(n, q.get(k) ?? 0); total += n; }
  for (const n of q.values()) total += n;
  return 2 * same / total;
}
/** Parte da frase sumiu num fundo claro, mas é a mesma frase. */
const partOf = (a: string, b: string) => { const [x, y] = [letters(a), letters(b)].sort((p, q) => p.length - q.length); return x.length >= 4 && y.includes(x); };
/** Junta as leituras de quadros seguidos: o mesmo texto no mesmo lugar é um texto só, do primeiro ao último quadro em que aparece. */
export function joinTexts(reads: { t: number; texts: (Omit<FoundText, 'start' | 'end'> & { sure: number })[] }[], step: number, duration: number): FoundText[] {
  const done: (FoundText & { sure: number })[] = [];
  for (const { t, texts } of reads) for (const x of texts) {
    const same = done.find(d => t - d.end < step * 1.6 && Math.abs(d.y - x.y) < 0.05 && (Math.abs(d.x - x.x) < 0.12 && alike(d.text, x.text) > 0.7 || partOf(d.text, x.text)));
    if (same) { same.end = t; if (letters(x.text).length > letters(same.text).length * 1.2 || x.sure > same.sure && letters(x.text).length * 1.2 > letters(same.text).length) Object.assign(same, { text: x.text, sure: x.sure, x: x.x, y: x.y, width: x.width, height: x.height, color: x.color }); } else done.push({ ...x, start: t, end: t });
  }
  return done.map(({ text, x, y, width, height, color, start, end }) => ({ text, x, y, width, height, color, start: Math.max(0, start - step / 2), end: Math.min(duration, end + step / 2) })).sort((a, b) => a.start - b.start);
}

const NAMES: Record<Exclude<PassageKind, 'cut'>, string> = { black: 'Passagem pelo preto', white: 'Passagem pelo branco', dissolve: 'Fusão', flash: 'Clarão' };
/** Altura da letra na escala 1, em fração do lado menor da tela. */
const LETTER = 0.1;

export interface RebuildOptions { cover: boolean; split: boolean }
export function rebuild(media: Media, fps: number, b: Breakdown, { cover, split }: RebuildOptions): ImportedEdit {
  const report = new Report(), { duration } = media, points = new Set([0, duration]);
  for (const p of b.passages) {
    points.add(p.from); points.add(p.to);
    if (p.kind === 'cut') report.add('Cortes', 'full'); else report.add('Passagens entre cenas', 'near', NAMES[p.kind]);
  }
  const times = [...points].filter(t => t >= 0 && t <= duration).sort((x, y) => x - y).filter((t, i, all) => i === 0 || t - all[i - 1] >= 0.1 || t === duration);
  if (times.length > 2 && duration - times[times.length - 2] < 0.1) times.splice(-2, 1);
  const bars = b.bars, mask = bars && { shape: 'rect' as const, x: (bars.left + 1 - bars.right) / 2, y: (bars.top + 1 - bars.bottom) / 2, width: 1 - bars.left - bars.right, height: 1 - bars.top - bars.bottom, rotation: 0, feather: 0, invert: false };
  if (bars) report.add('Faixas pretas', 'full');
  const separate = split && media.hasAudio;
  const clips = times.slice(0, -1).map((t, i) => makeClip(makeSide(null, { mediaId: media.id, in: t, duration: times[i + 1] - t, volume: separate ? 0 : 1, ...mask ? { mask: { ...mask } } : {} }), { start: t }));
  const lanes: Lane[] = [{ kind: 'video', name: 'Principal', clips }], short = Math.min(media.width, media.height) || 1;
  // Textos que aparecem ao mesmo tempo vão para camadas diferentes.
  const spread = (name: string, items: FoundText[], make: (x: FoundText) => ReturnType<typeof makeClip>) => {
    const rows: FoundText[][] = [];
    for (const x of items) { const row = rows.find(r => r[r.length - 1].end <= x.start + 0.01); if (row) row.push(x); else rows.push([x]); }
    rows.forEach((row, i) => lanes.push({ kind: 'video', name: i ? `${name} ${i + 1}` : name, clips: row.map(make) }));
  };
  if (cover) spread('Cobertura dos textos', b.texts, x => makeClip(makeSide(null, { adjust: true, duration: Math.max(0.1, x.end - x.start), blur: 0.5,
    mask: { shape: 'rect', x: x.x, y: x.y, width: clamp(x.width * 1.08 + 0.02, 0.01, 1), height: clamp(x.height * 1.25 + 0.02, 0.01, 1), rotation: 0, feather: 0.12, invert: false } }), { start: x.start }));
  spread('Textos', b.texts, x => {
    const rows = x.text.split('\n').length;
    report.add('Textos na imagem', 'near', x.text.replace(/\n/g, ' ').slice(0, 60));
    return makeClip(makeSide(null, { text: x.text, duration: Math.max(0.1, x.end - x.start), textColor: x.color, textStyle: 'outline', x: x.x - 0.5, y: x.y - 0.5, scale: clamp(x.height * media.height / rows / short / LETTER * 0.95, 0.15, 6) }), { start: x.start });
  });
  if (separate) { lanes.push({ kind: 'audio', name: 'Som original', clips: [makeClip(makeSide(null, { mediaId: media.id, duration }))] }); report.add('Som separado da imagem', 'full'); }
  const edit = assemble(media.name.replace(/\.[^.]+$/, ''), { width: Math.max(16, media.width), height: Math.max(16, media.height), fps }, lanes, [{ media, fileName: media.name }], report);
  if (b.captions.length) { addCaptions(edit.project, b.captions, 'phrases'); report.add('Legendas feitas a partir da fala', 'full'); }
  report.add('Cores, filtros, adesivos e efeitos já gravados na imagem', 'lost');
  return { ...edit, report: report.list };
}
