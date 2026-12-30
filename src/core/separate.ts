// Separa voz e música por estimativa, sem modelo: o que se repete é música; o que muda sempre e está no centro é voz.
// Segue a ideia do REPET-SIM (Rafii e Pardo, 2012). Voz e música somadas devolvem o som original.
const BANDS = 96;
/** Janela de uns 85 ms: curta para as sílabas, longa para separar as notas. */
const WINDOW = 0.085;
/** Trecho comparado consigo mesmo por vez, e quanto um trecho entra no outro. */
const CHUNK = 45, OVERLAP = 2;
const NEIGHBOURS = 17, APART = 0.8;
const LOWEST_VOICE = 90;
/** O meio dos trechos parecidos é a música; `LEAK` pesa quanto dela ainda pode vazar para a voz. */
const PART = 0.5, LEAK = 0.5;

/** Transformada rápida de Fourier no lugar; `sign` 1 volta ao som, sem dividir pelo tamanho. */
export class Fourier {
  private turn: Uint32Array; private cos: Float64Array; private sin: Float64Array;
  readonly size: number;
  constructor(size: number) {
    this.size = size;
    const bits = Math.log2(size);
    if (!Number.isInteger(bits)) throw new Error('o tamanho precisa ser uma potência de 2');
    this.turn = Uint32Array.from({ length: size }, (_, i) => { let r = 0; for (let b = 0; b < bits; b++) r |= (i >> b & 1) << (bits - 1 - b); return r; });
    this.cos = Float64Array.from({ length: size / 2 }, (_, i) => Math.cos(2 * Math.PI * i / size));
    this.sin = Float64Array.from({ length: size / 2 }, (_, i) => Math.sin(2 * Math.PI * i / size));
  }
  run(re: Float64Array, im: Float64Array, sign: -1 | 1 = -1) {
    const { size, turn, cos, sin } = this;
    for (let i = 0; i < size; i++) { const j = turn[i]; if (j > i) { const a = re[i], b = im[i]; re[i] = re[j]; im[i] = im[j]; re[j] = a; im[j] = b; } }
    for (let half = 1; half < size; half *= 2) {
      const step = size / half / 2;
      for (let start = 0; start < size; start += half * 2) for (let k = 0; k < half; k++) {
        const c = cos[k * step], s = sin[k * step] * sign, a = start + k, b = a + half, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
      }
    }
  }
}

const smooth = (v: number, a: number, b: number) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

/** A voz estimada de um trecho, um vetor por canal. */
function voiceOf(channels: readonly Float32Array[], rate: number, progress: (k: number) => void): Float32Array[] {
  const SIZE = 2 ** Math.round(Math.log2(rate * WINDOW)), HOP = SIZE / 4, BINS = SIZE / 2 + 1;
  const length = channels[0].length, frames = Math.ceil(length / HOP) + 3, fourier = new Fourier(SIZE), window = Float64Array.from({ length: SIZE }, (_, i) => Math.sin(Math.PI * (i + 0.5) / SIZE));
  const [left, right] = [channels[0], channels[1] ?? channels[0]], stereo = channels.length > 1;
  // Os dois canais cabem numa só transformada: esquerdo na parte real, direito na imaginária.
  const reals = new Float32Array(frames * SIZE), imags = new Float32Array(frames * SIZE), power = new Float32Array(frames * BINS), look = new Float32Array(frames * BANDS), centre = stereo ? new Float32Array(frames * BINS) : null;
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE), bandOf = Uint8Array.from({ length: BINS }, (_, b) => Math.min(BANDS - 1, Math.floor(BANDS * Math.log1p(b / 8) / Math.log1p(BINS / 8))));
  let side = 0, all = 1e-12;
  for (let f = 0; f < frames; f++) {
    const from = (f - 3) * HOP;
    for (let i = 0; i < SIZE; i++) { const at = from + i, on = at >= 0 && at < length; re[i] = on ? left[at] * window[i] : 0; im[i] = on ? right[at] * window[i] : 0; }
    fourier.run(re, im);
    reals.set(re, f * SIZE); imags.set(im, f * SIZE);
    for (let b = 0; b < BINS; b++) {
      const n = (SIZE - b) % SIZE, lr = (re[b] + re[n]) / 2, li = (im[b] - im[n]) / 2, rr = (im[b] + im[n]) / 2, ri = (re[n] - re[b]) / 2, l = lr * lr + li * li, r = rr * rr + ri * ri;
      power[f * BINS + b] = Math.sqrt((l + r) / 2);
      look[f * BANDS + bandOf[b]] += l + r;
      if (centre) { centre[f * BINS + b] = 2 * (lr * rr + li * ri) / (l + r + 1e-9); side += (lr - rr) ** 2 + (li - ri) ** 2; all += l + r; }
    }
    let sum = 1e-9;
    for (let k = 0; k < BANDS; k++) { const v = Math.log1p(look[f * BANDS + k] * 100); look[f * BANDS + k] = v; sum += v * v; }
    for (let k = 0; k < BANDS; k++) look[f * BANDS + k] /= Math.sqrt(sum);
    if (f % 64 === 0) progress(f / frames * 0.25);
  }
  // Estéreo de mentira, com os dois lados iguais, não diz nada sobre o centro.
  const wide = side / all > 0.01, gap = Math.max(1, Math.round(APART * rate / HOP)), out = channels.map(() => new Float32Array(length));
  const near = new Float32Array(frames), pool = new Float64Array(NEIGHBOURS), lowest = Math.round(LOWEST_VOICE * SIZE / rate), gain = new Float64Array(BINS);
  for (let f = 0; f < frames; f++) {
    for (let g = 0; g < frames; g++) { let s = 0; for (let k = 0; k < BANDS; k++) s += look[f * BANDS + k] * look[g * BANDS + k]; near[g] = s; }
    const picked: number[] = [f];
    for (let g = Math.max(0, f - gap); g <= Math.min(frames - 1, f + gap); g++) near[g] = -1;
    while (picked.length < NEIGHBOURS) {
      let best = -1, score = 0;
      for (let g = 0; g < frames; g++) if (near[g] > score) { score = near[g]; best = g; }
      if (best < 0) break;
      picked.push(best);
      for (let g = Math.max(0, best - 3); g <= Math.min(frames - 1, best + 3); g++) near[g] = -1;
    }
    const count = picked.length;
    for (let b = 0; b < BINS; b++) {
      const own = power[f * BINS + b];
      for (let i = 0; i < count; i++) { const v = power[picked[i] * BINS + b]; let j = i; while (j > 0 && pool[j - 1] > v) { pool[j] = pool[j - 1]; j--; } pool[j] = v; }
      const music = Math.min(own, pool[Math.floor(count * PART)]), voice = own - music;
      let k = voice * voice / (voice * voice + music * music * LEAK + 1e-12);
      if (wide) k *= smooth(centre![f * BINS + b], 0.55, 0.92);
      gain[b] = b < lowest ? 0 : k;
    }
    for (let b = 0; b < SIZE; b++) { const g = gain[b < BINS ? b : SIZE - b]; re[b] = reals[f * SIZE + b] * g; im[b] = imags[f * SIZE + b] * g; }
    fourier.run(re, im, 1);
    const from = (f - 3) * HOP;
    for (let i = 0; i < SIZE; i++) { const at = from + i; if (at < 0 || at >= length) continue; const w = window[i] / SIZE / 2; out[0][at] += re[i] * w; if (stereo) out[1][at] += im[i] * w; }
    if (f % 32 === 0) progress(0.25 + f / frames * 0.75);
  }
  return out;
}

/** Voz e música estimadas, com os mesmos canais e o mesmo tamanho do original. */
export function separate(channels: readonly Float32Array[], rate: number, progress: (k: number) => void = () => {}): { voice: Float32Array[]; music: Float32Array[] } {
  const length = channels[0].length, chunk = CHUNK * rate, overlap = OVERLAP * rate, voice = channels.map(() => new Float32Array(length));
  for (let from = 0; from < length; from += chunk) {
    const start = Math.max(0, from - overlap), end = Math.min(length, from + chunk), part = voiceOf(channels.map(c => c.subarray(start, end)), rate, k => progress((from + (end - from) * k) / length));
    part.forEach((data, ch) => {
      for (let i = 0; i < data.length; i++) { const at = start + i, k = at < from ? i / overlap : 1; voice[ch][at] = voice[ch][at] * (at < from ? 1 - k : 0) + data[i] * k; }
    });
  }
  return { voice, music: channels.map((c, ch) => c.map((v, i) => v - voice[ch][i])) };
}

/** Arquivo WAV de 16 bits. */
export function wavOf(channels: readonly Float32Array[], rate: number): Uint8Array<ArrayBuffer> {
  const n = channels.length, frames = channels[0].length, bytes = frames * n * 2, data = new DataView(new ArrayBuffer(44 + bytes)), words = (at: number, text: string) => { for (let i = 0; i < 4; i++) data.setUint8(at + i, text.charCodeAt(i)); };
  words(0, 'RIFF'); data.setUint32(4, 36 + bytes, true); words(8, 'WAVE'); words(12, 'fmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, n, true); data.setUint32(24, rate, true); data.setUint32(28, rate * n * 2, true); data.setUint16(32, n * 2, true); data.setUint16(34, 16, true); words(36, 'data'); data.setUint32(40, bytes, true);
  for (let i = 0, at = 44; i < frames; i++) for (let ch = 0; ch < n; ch++, at += 2) data.setInt16(at, Math.max(-32768, Math.min(32767, Math.round(channels[ch][i] * 32767))), true);
  return new Uint8Array(data.buffer);
}
