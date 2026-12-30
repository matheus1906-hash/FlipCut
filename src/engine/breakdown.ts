// Assiste ao vídeo pronto e mede o que dá para separar. Tudo acontece neste computador.
import { CanvasSink } from 'mediabunny';
import { createWorker, type Worker as Reader } from 'tesseract.js';
import { CAPTION_STYLES } from '../core/captions';
import { findPassages, joinTexts, type Bars, type Breakdown, type FoundText, type Look, type Passage } from '../core/imports/breakdown';
import { groupWords, type TimedCaption } from '../core/speech';
import type { Media } from '../core/types';
import { H, W, apart } from './analyze';
import { openInput } from './input';
import { Transcriber, readSpeech } from './speech';

const RATE = 12, MOST_FRAMES = 6000;
const SMALL_W = 32, SMALL_H = 18;
const READ_WIDTH = 960, READ_STEP = 0.8, MOST_READS = 400;
const SURE = 68, BAR = 14;
const LANGUAGES: Record<string, string> = { pt: 'por+eng', en: 'eng', es: 'spa+eng', fr: 'fra+eng', de: 'deu+eng', ja: 'jpn+eng', zh: 'chi_sim+eng' };

export interface BreakdownOptions { texts: boolean; speech: boolean; language: string; cores: number }
export type Phase = 'watching' | 'reading' | 'listening';

export async function breakDown(media: Media, file: Blob, o: BreakdownOptions, onProgress: (phase: Phase, ratio: number) => void, signal: AbortSignal): Promise<Breakdown & { fps: number }> {
  const input = openInput(file);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('este arquivo não tem imagem para analisar');
    const first = await track.getFirstTimestamp(), { averagePacketRate } = await track.computePacketStats(200);
    const { looks, bars } = await watch(new CanvasSink(track, { width: W * 2, height: H * 2, fit: 'fill', poolSize: 2 }), first, media.duration, signal, r => onProgress('watching', r));
    const passages = findPassages(looks);
    await refine(new CanvasSink(track, { width: W * 2, height: H * 2, fit: 'fill' }), first, passages.filter(p => p.kind === 'cut'), looks[1]?.t ?? 0.1, signal);
    let texts: FoundText[] = [], captions: TimedCaption[] = [];
    if (o.texts) texts = await read(new CanvasSink(track, { width: Math.min(READ_WIDTH, media.width), poolSize: 2 }), first, media, o.language, signal, r => onProgress('reading', r));
    if (o.speech && media.hasAudio) {
      const covered = texts.reduce((sum, t) => sum + t.end - t.start, 0);
      // Se o vídeo já tinha legenda na imagem, ela foi lida acima; outra por cima ficaria repetida.
      if (covered < media.duration * 0.5) captions = await listen(media, file, o.language, o.cores, signal, r => onProgress('listening', r));
    }
    return { passages, texts, bars, captions, fps: Math.min(240, Math.max(1, Math.round(averagePacketRate * 1000) / 1000)) || 30 };
  } finally { input.dispose(); }
}

async function watch(sink: CanvasSink, first: number, duration: number, signal: AbortSignal, onProgress: (r: number) => void) {
  const canvas = new OffscreenCanvas(W, H), g = canvas.getContext('2d', { willReadFrequently: true })!, tiny = new OffscreenCanvas(SMALL_W, SMALL_H), s = tiny.getContext('2d', { willReadFrequently: true })!;
  const count = Math.max(2, Math.min(MOST_FRAMES, Math.floor(duration * RATE))), step = duration / count, looks: Look[] = [];
  const brightest = new Uint8Array(W * H);
  let before: Uint8ClampedArray | null = null;
  for await (const shot of sink.canvasesAtTimestamps(Array.from({ length: count }, (_, i) => first + i * step))) {
    signal.throwIfAborted();
    if (!shot) continue;
    g.drawImage(shot.canvas, 0, 0, W, H); s.drawImage(canvas, 0, 0, SMALL_W, SMALL_H);
    const pixels: Uint8ClampedArray = g.getImageData(0, 0, W, H).data, small = s.getImageData(0, 0, SMALL_W, SMALL_H).data;
    let sum = 0;
    for (let i = 0; i < brightest.length; i++) { const v = Math.max(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]); sum += v; if (v > brightest[i]) brightest[i] = v; }
    looks.push({ t: looks.length * step, luma: sum / brightest.length / 255, far: before ? apart(before, pixels) : 0, small: small.filter((_, i) => i % 4 !== 3) as unknown as Uint8Array });
    before = pixels;
    if (looks.length % 10 === 0) onProgress(looks.length / count);
  }
  return { looks, bars: findBars(brightest) };
}

/** O exame passa pulando quadros; aqui cada corte é ajustado ao quadro exato. */
async function refine(sink: CanvasSink, first: number, cuts: Passage[], step: number, signal: AbortSignal) {
  const canvas = new OffscreenCanvas(W, H), g = canvas.getContext('2d', { willReadFrequently: true })!;
  const at = async (t: number) => { signal.throwIfAborted(); const shot = await sink.getCanvas(first + t); if (!shot) return null; g.drawImage(shot.canvas, 0, 0, W, H); return g.getImageData(0, 0, W, H).data; };
  for (const cut of cuts) {
    let [low, high] = [Math.max(0, cut.from - step), cut.from];
    const [a, b] = [await at(low), await at(high)];
    if (!a || !b) continue;
    for (let i = 0; i < 5; i++) { const middle = (low + high) / 2, m = await at(middle); if (!m) break; if (apart(a, m) < apart(b, m)) low = middle; else high = middle; }
    cut.from = cut.to = high;
  }
}

/** Faixas: linhas ou colunas da borda que nunca acenderam no vídeo inteiro. */
function findBars(brightest: Uint8Array): Bars | null {
  const row = (y: number) => { for (let x = 4; x < W - 4; x++) if (brightest[y * W + x] > BAR) return false; return true; }, column = (x: number) => { for (let y = 4; y < H - 4; y++) if (brightest[y * W + x] > BAR) return false; return true; };
  const run = (size: number, dark: (i: number) => boolean) => { let n = 0; while (n < size / 3 && dark(n)) n++; return n; };
  const bars = { top: run(H, row) / H, bottom: run(H, i => row(H - 1 - i)) / H, left: run(W, column) / W, right: run(W, i => column(W - 1 - i)) / W };
  // Faixa de verdade vem aos pares; escuro de um lado só costuma ser da cena.
  if (Math.min(bars.top, bars.bottom) < 0.03) bars.top = bars.bottom = 0;
  if (Math.min(bars.left, bars.right) < 0.03) bars.left = bars.right = 0;
  return bars.top || bars.left ? bars : null;
}

export async function openReader(language: string): Promise<Reader> {
  const at = (name: string) => new URL(`models/reader/${name}`, document.baseURI).href;
  return createWorker(LANGUAGES[language] ?? LANGUAGES.en, 1, { workerPath: at('worker.js'), corePath: at('core.js'), langPath: at('').replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none', gzip: true });
}

async function read(sink: CanvasSink, first: number, media: Media, language: string, signal: AbortSignal, onProgress: (r: number) => void): Promise<FoundText[]> {
  const reader = await openReader(language), count = Math.max(1, Math.min(MOST_READS, Math.floor(media.duration / READ_STEP))), step = media.duration / count;
  const stop = () => void reader.terminate();
  signal.addEventListener('abort', stop, { once: true });
  try {
    const reads: Parameters<typeof joinTexts>[0] = [], times = Array.from({ length: count }, (_, i) => (i + 0.5) * step);
    for await (const shot of sink.canvasesAtTimestamps(times.map(t => first + t))) {
      signal.throwIfAborted();
      if (shot) reads.push({ t: times[reads.length], texts: await readFrame(reader, shot.canvas) }); else reads.push({ t: times[reads.length], texts: [] });
      onProgress(reads.length / count);
    }
    return joinTexts(reads, step, media.duration);
  } finally { signal.removeEventListener('abort', stop); await reader.terminate(); }
}

export async function readFrame(reader: Reader, frame: HTMLCanvasElement | OffscreenCanvas) {
  const { width, height } = frame, copy = document.createElement('canvas');
  copy.width = width; copy.height = height;
  const g = copy.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(frame, 0, 0);
  const original = g.getImageData(0, 0, width, height), clean = new ImageData(width, height);
  // Quase todo texto de vídeo é claro e forte: separar só o que brilha tira a cena do caminho.
  for (let i = 0; i < original.data.length; i += 4) { const v = Math.max(original.data[i], original.data[i + 1], original.data[i + 2]) > 222 ? 0 : 255; clean.data[i] = clean.data[i + 1] = clean.data[i + 2] = v; clean.data[i + 3] = 255; }
  g.putImageData(clean, 0, 0);
  let lines = await linesOf(reader, copy);
  if (!lines.length) { g.putImageData(original, 0, 0); lines = await linesOf(reader, copy); }
  const blocks: typeof lines[] = [];
  for (const l of lines) {
    const block = blocks.find(b => { const p = b[b.length - 1]; return l.y0 - p.y1 < (l.y1 - l.y0) * 0.9 && l.y0 >= p.y0 && Math.min(p.x1, l.x1) > Math.max(p.x0, l.x0); });
    if (block) block.push(l); else blocks.push([l]);
  }
  return blocks.map(b => {
    const x0 = Math.min(...b.map(l => l.x0)), x1 = Math.max(...b.map(l => l.x1)), { y0 } = b[0], { y1 } = b[b.length - 1];
    return { text: b.map(l => l.text).join('\n'), sure: b.reduce((s, l) => s + l.sure, 0) / b.length, x: (x0 + x1) / 2 / width, y: (y0 + y1) / 2 / height, width: (x1 - x0) / width, height: (y1 - y0) / height, color: inkOf(original, x0, y0, x1, y1) };
  });
}

async function linesOf(reader: Reader, canvas: HTMLCanvasElement) {
  const { data } = await reader.recognize(canvas, {}, { blocks: true, text: false });
  return (data.blocks ?? []).flatMap(b => b.paragraphs).flatMap(p => p.lines).flatMap(line => {
    const words = line.words.filter(w => w.confidence > SURE && /[\p{L}\p{N}]/u.test(w.text));
    const text = words.map(w => w.text).join(' ').trim(), tall = line.bbox.y1 - line.bbox.y0;
    // Sujeira da cena vira letra solta; texto de verdade tem corpo e tamanho.
    if (text.replace(/[^\p{L}\p{N}]/gu, '').length < 3 || tall < canvas.height * 0.018 || tall > canvas.height * 0.5) return [];
    return [{ text, sure: words.reduce((s, w) => s + w.confidence, 0) / words.length, x0: Math.min(...words.map(w => w.bbox.x0)), x1: Math.max(...words.map(w => w.bbox.x1)), y0: line.bbox.y0, y1: line.bbox.y1 }];
  });
}

/** Cor da letra: a média do que há de mais claro dentro da área do texto. */
function inkOf({ data, width }: ImageData, x0: number, y0: number, x1: number, y1: number) {
  const sum = [0, 0, 0];
  let n = 0;
  for (let y = Math.max(0, y0 | 0); y < y1; y++) for (let x = Math.max(0, x0 | 0); x < x1; x++) { const i = (y * width + x) * 4; if (Math.max(data[i], data[i + 1], data[i + 2]) > 222) { for (let c = 0; c < 3; c++) sum[c] += data[i + c]; n++; } }
  return n ? `#${sum.map(v => Math.round(v / n).toString(16).padStart(2, '0')).join('')}` : '#ffffff';
}

async function listen(media: Media, file: Blob, language: string, cores: number, signal: AbortSignal, onProgress: (r: number) => void) {
  const transcriber = new Transcriber('whisper-small', cores, signal);
  try {
    const { words } = await transcriber.transcribe({ sound: await readSpeech(file, 0, media.duration, signal), language, toEnglish: false }, onProgress);
    return groupWords(words, CAPTION_STYLES.phrases);
  } finally { transcriber.close(); }
}
