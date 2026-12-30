// Analisa as mídias para a busca e guarda o resultado. Nada sai do computador.
import { CanvasSink } from 'mediabunny';
import { findPassages, joinTexts, type Look } from '../core/imports/breakdown';
import { emptyIndex, joinThings, tagsOf, type MediaIndex, type Said, type Scene } from '../core/search';
import type { Word } from '../core/speech';
import type { Media } from '../core/types';
import { H, W, apart } from './analyze';
import { openReader, readFrame } from './breakdown';
import { openInput } from './input';
import { Transcriber, readSpeech } from './speech';
import { SubjectFinder } from './subjects';
import * as storage from './storage';

export type Part = 'things' | 'texts' | 'speech';
const STEP = 1, MOST_LOOKS = 600, LOOK_WIDTH = 480, READ_WIDTH = 960, SMALL_W = 32, SMALL_H = 18, LONGEST_PHRASE = 8, PAUSE = 0.6, READ_STEP = 1, MOST_READS = 900, MOST_READERS = 4, FINE_W = 160, FINE_H = 90;
type Read = Awaited<ReturnType<typeof readFrame>>[number];

export async function loadIndex(m: Media): Promise<MediaIndex | null> { const saved = await storage.get<MediaIndex>('index', m.id); return saved && saved.size === m.size ? saved : null; }
/** O que falta analisar nesta mídia, entre as partes pedidas. */
export const partsLeft = (m: Media, index: MediaIndex | null, wanted: ReadonlySet<Part>): Part[] => (m.kind === 'video' ? ['things', 'texts', 'speech'] as const : m.kind === 'image' ? ['things', 'texts'] as const : m.kind === 'audio' ? ['speech'] as const : [])
  .filter(p => wanted.has(p) && (p !== 'speech' || m.hasAudio) && (index?.[p] ?? null) === null);

/** Frases curtas: o resultado da busca leva ao ponto certo, e não ao começo de um minuto de fala. */
export function phrases(words: readonly Word[]): Said[] {
  const out: Said[] = [];
  for (const w of words) {
    const last = out.at(-1), text = w.text.trim();
    if (!text) continue;
    if (last && w.start - last.to < PAUSE && w.end - last.from < LONGEST_PHRASE && !/[.?!。？！]$/.test(last.text)) { last.text += /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text) ? text : ` ${text}`; last.to = w.end; } else out.push({ from: w.start, to: w.end, text });
  }
  return out;
}

/** Nem uma letra mudou: quase nenhum ponto passou do ruído da compressão. */
export function isStill(a: Uint8ClampedArray, b: Uint8ClampedArray): boolean {
  let changed = 0;
  for (let i = 1; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 20 && ++changed > a.length / 4 * 0.0006) return false;
  return true;
}

/** Uma sessão de análise: as redes abrem uma vez e servem para todas as mídias. */
export class Indexer {
  private finder: SubjectFinder | null = null;
  private transcriber: Transcriber | null = null;
  constructor(private cores: number, private language: string, private signal: AbortSignal) {}

  async run(media: Media, file: Blob, parts: readonly Part[], onProgress: (part: Part, ratio: number) => void): Promise<MediaIndex> {
    const index = await loadIndex(media) ?? emptyIndex(media.size);
    for (const part of parts) {
      this.signal.throwIfAborted();
      const say = (r: number) => onProgress(part, r);
      if (part === 'speech') index.speech = await this.listen(file, media.duration, say);
      else if (part === 'texts') index.texts = await this.readTexts(media, file, say);
      else Object.assign(index, await this.watch(media, file, say));
      // Cada parte pronta já fica guardada: cancelar no meio não perde o que foi feito.
      await storage.put('index', media.id, index);
    }
    return index;
  }

  private async listen(file: Blob, duration: number, onProgress: (r: number) => void): Promise<Said[]> {
    this.transcriber ??= new Transcriber('whisper-base', this.cores, this.signal);
    const BLOCK = 600, out: Said[] = [];
    for (let from = 0; from < duration; from += BLOCK) {
      const to = Math.min(duration, from + BLOCK), { words } = await this.transcriber.transcribe({ sound: await readSpeech(file, from, to, this.signal), language: this.language || null, toEnglish: false }, r => onProgress((from + r * (to - from)) / duration));
      out.push(...phrases(words).map(p => ({ ...p, from: p.from + from, to: p.to + from })));
    }
    return out;
  }

  private async readTexts(media: Media, file: Blob, onProgress: (r: number) => void): Promise<Said[]> {
    if (media.kind === 'image') {
      const image = await createImageBitmap(file), k = Math.min(1, READ_WIDTH / image.width), canvas = new OffscreenCanvas(Math.max(1, Math.round(image.width * k)), Math.max(1, Math.round(image.height * k))), reader = await openReader(this.language);
      try { canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height); return (await readFrame(reader, canvas)).map(t => ({ from: 0, to: media.duration, text: t.text })); } finally { image.close(); await reader.terminate(); }
    }
    const input = openInput(file);
    try {
      const track = await input.getPrimaryVideoTrack();
      if (!track) return [];
      const sink = new CanvasSink(track, { width: Math.min(READ_WIDTH, media.width), poolSize: 0 }), first = await track.getFirstTimestamp(), count = Math.max(1, Math.min(MOST_READS, Math.floor(media.duration / READ_STEP))), step = media.duration / count;
      const readers = await Promise.all(Array.from({ length: Math.max(1, Math.min(MOST_READERS, this.cores - 1, count)) }, () => openReader(this.language)));
      const stop = () => { for (const r of readers) void r.terminate(); };
      this.signal.addEventListener('abort', stop, { once: true });
      try {
        const free = [...readers], working = new Set<Promise<unknown>>(), reads: Promise<Read[]>[] = [], small = new OffscreenCanvas(FINE_W, FINE_H).getContext('2d', { willReadFrequently: true })!;
        let before: Uint8ClampedArray | null = null, done = 0;
        const tell = () => onProgress(++done / count);
        for await (const shot of sink.canvasesAtTimestamps(Array.from({ length: count }, (_, i) => first + (i + 0.5) * step))) {
          this.signal.throwIfAborted();
          if (!shot) { reads.push(Promise.resolve([])); tell(); continue; }
          small.drawImage(shot.canvas, 0, 0, FINE_W, FINE_H);
          const now: Uint8ClampedArray = small.getImageData(0, 0, FINE_W, FINE_H).data, last = reads.at(-1);
          // Imagem parada, texto igual: aproveita a leitura. A comparação é com o último quadro lido, para uma mudança lenta não passar.
          if (last && before && isStill(before, now)) { reads.push(last); tell(); continue; }
          before = now;
          while (!free.length) await Promise.race(working);
          const reader = free.pop()!, reading = readFrame(reader, shot.canvas), rest: Promise<unknown> = reading.then(tell, () => {}).finally(() => { free.push(reader); working.delete(rest); });
          working.add(rest); reads.push(reading);
        }
        return joinTexts((await Promise.all(reads)).map((texts, i) => ({ t: (i + 0.5) * step, texts })), step, media.duration).map(t => ({ from: t.start, to: t.end, text: t.text }));
      } finally { this.signal.removeEventListener('abort', stop); await Promise.all(readers.map(r => r.terminate())); }
    } finally { input.dispose(); }
  }

  private async watch(media: Media, file: Blob, onProgress: (r: number) => void): Promise<Pick<MediaIndex, 'things' | 'scenes'>> {
    const finder = this.finder ??= new SubjectFinder(this.cores, this.signal), small = new OffscreenCanvas(SMALL_W, SMALL_H).getContext('2d', { willReadFrequently: true })!;
    const colors = (source: CanvasImageSource) => { small.drawImage(source, 0, 0, SMALL_W, SMALL_H); return small.getImageData(0, 0, SMALL_W, SMALL_H).data; };
    if (media.kind === 'image') {
      const image = await createImageBitmap(file), pixels = colors(image), ids = await finder.things(image);
      return { things: ids.map(id => ({ id, from: 0, to: media.duration })), scenes: [{ from: 0, to: media.duration, tags: tagsOf(pixels, ids.includes(0) ? 1 : 0) }] };
    }
    const input = openInput(file);
    try {
      const track = await input.getPrimaryVideoTrack();
      if (!track) return { things: [], scenes: [] };
      const first = await track.getFirstTimestamp(), count = Math.max(1, Math.min(MOST_LOOKS, Math.ceil(media.duration / STEP))), step = media.duration / count, sink = new CanvasSink(track, { width: Math.min(LOOK_WIDTH, media.width), poolSize: 2 });
      const g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })!, looks: { t: number; ids: number[]; pixels: Uint8ClampedArray; far: number }[] = [];
      let before: Uint8ClampedArray | null = null, n = 0;
      for await (const shot of sink.canvasesAtTimestamps(Array.from({ length: count }, (_, i) => first + (i + 0.5) * step))) {
        this.signal.throwIfAborted();
        const t = (n++ + 0.5) * step;
        if (!shot) continue;
        g.drawImage(shot.canvas, 0, 0, W, H);
        const now: Uint8ClampedArray = g.getImageData(0, 0, W, H).data, pixels = colors(shot.canvas).slice();
        looks.push({ t, ids: await finder.things(await createImageBitmap(shot.canvas)), pixels, far: before ? apart(before, now) : 0 });
        before = now;
        onProgress(n / count);
      }
      return { things: joinThings(looks, step, media.duration), scenes: this.scenes(looks, step, media.duration) };
    } finally { input.dispose(); }
  }

  /** Junta momentos parecidos numa cena só e dá nome a cada uma. */
  private scenes(looks: { t: number; ids: number[]; pixels: Uint8ClampedArray; far: number }[], step: number, end: number): Scene[] {
    const cuts = new Set(findPassages(looks.map(l => ({ t: l.t, luma: 0.5, far: l.far, small: l.pixels.filter((_, i) => i % 4 !== 3) as unknown as Uint8Array }) satisfies Look)).filter(p => p.kind === 'cut').map(p => p.from)), out: Scene[] = [];
    for (const l of looks) {
      const tags = tagsOf(l.pixels, l.ids.includes(0) ? 1 : 0), last = out.at(-1), from = Math.max(0, l.t - step / 2), to = Math.min(end, l.t + step / 2);
      if (last && !cuts.has(l.t) && last.tags.join() === tags.join()) last.to = to; else out.push({ from, to, tags });
    }
    return out;
  }

  close() { this.finder?.close(); this.transcriber?.close(); }
}
