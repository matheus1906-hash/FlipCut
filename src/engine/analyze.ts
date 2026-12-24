import { CanvasSink } from 'mediabunny';
import type { Facts, Shot } from '../core/agents/facts';
import { tonesOf } from '../core/match';
import type { Media } from '../core/types';
import { openInput } from './input';

export const [W, H] = [96, 54];
const STEP = 0.5, MOST = 240;
/** Diferença entre dois quadros a partir da qual a cena mudou. */
export const CUT = 0.3;
const REFINE = 4;

/** Mede luz, cor, nitidez e movimento de quadros espalhados pela mídia. */
export async function analyze(media: Media, file: Blob, image: ImageBitmap | undefined, onProgress: (ratio: number) => void, signal: AbortSignal): Promise<Facts> {
  const canvas = new OffscreenCanvas(W, H), g = canvas.getContext('2d', { willReadFrequently: true })!;
  const measure = (source: CanvasImageSource) => { g.drawImage(source, 0, 0, W, H); return g.getImageData(0, 0, W, H).data; };
  if (image) return { shots: [shotOf(0, measure(image), null)], cuts: [] };
  const input = openInput(file);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return { shots: [], cuts: [] };
    const sink = new CanvasSink(track, { width: W * 2, height: H * 2, fit: 'fill', poolSize: 2 }), first = await track.getFirstTimestamp();
    const count = Math.max(1, Math.min(MOST, Math.floor(media.duration / STEP))), step = media.duration / count;
    const times = Array.from({ length: count }, (_, i) => first + Math.min(media.duration - 0.05, i * step + step / 2));
    const shots: Shot[] = [], cuts: number[] = [];
    let before: Uint8ClampedArray | null = null, last = 0;
    const jumps: { from: number; to: number; a: Uint8ClampedArray; b: Uint8ClampedArray }[] = [];
    for await (const shot of sink.canvasesAtTimestamps(times)) {
      signal.throwIfAborted();
      if (!shot) continue;
      const pixels: Uint8ClampedArray = measure(shot.canvas), t = Math.max(0, shot.timestamp - first);
      shots.push(shotOf(t, pixels, before));
      if (before && apart(before, pixels) > CUT) jumps.push({ from: last, to: t, a: before, b: pixels });
      before = pixels; last = t;
      onProgress(shots.length / count);
    }
    // Entre as duas medidas, procura o ponto exato da troca.
    for (const { from, to, a, b } of jumps) {
      let [x, y] = [from, to];
      for (let i = 0; i < REFINE; i++) {
        signal.throwIfAborted();
        const shot = await sink.getCanvas(first + (x + y) / 2);
        if (!shot) break;
        const pixels = measure(shot.canvas);
        if (apart(a, pixels) < apart(b, pixels)) x = (x + y) / 2; else y = (x + y) / 2;
      }
      cuts.push(y);
    }
    return { shots, cuts };
  } finally { input.dispose(); }
}

/** Compara as cores por região: um objeto passando muda pouco, uma cena nova muda tudo. */
export function apart(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  const cells = 6 * 3, bins = 12;
  const histogram = (d: Uint8ClampedArray) => {
    const h = new Float32Array(cells * bins * 3);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) { const cell = Math.floor(y * 3 / H) * 6 + Math.floor(x * 6 / W); for (let ch = 0; ch < 3; ch++) h[(cell * 3 + ch) * bins + (d[i + ch] * bins >> 8)]++; }
    return h;
  };
  const [p, q] = [histogram(a), histogram(b)];
  let sum = 0;
  for (let i = 0; i < p.length; i++) sum += Math.abs(p[i] - q[i]);
  return sum / (2 * W * H * 3);
}

function shotOf(t: number, d: Uint8ClampedArray, before: Uint8ClampedArray | null): Shot {
  const luma = new Float32Array(W * H);
  let sum = 0, saturation = 0, sharp = 0, motion = 0;
  for (let i = 0; i < luma.length; i++) {
    const r = d[i * 4] / 255, g = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255, top = Math.max(r, g, b);
    luma[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sum += luma[i];
    saturation += top ? (top - Math.min(r, g, b)) / top : 0;
    if (before) motion += Math.abs(d[i * 4 + 1] - before[i * 4 + 1]) / 255;
  }
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; sharp += Math.abs(4 * luma[i] - luma[i - 1] - luma[i + 1] - luma[i - W] - luma[i + W]); }
  return { t, tones: tonesOf(d), luma: sum / luma.length, saturation: saturation / luma.length, sharp: sharp / luma.length, motion: motion / luma.length };
}
