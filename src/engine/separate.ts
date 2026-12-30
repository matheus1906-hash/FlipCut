import { AudioBufferSink } from 'mediabunny';
import { openInput } from './input';
import type { FromSeparate, ToSeparate } from './separate-worker';

/** Mais que isto ocuparia memória demais de uma vez. */
export const LONGEST_SEPARATION = 600;
const RATE = 44_100;

/** Som de um trecho da mídia, com até dois canais. */
async function readSound(file: Blob, from: number, to: number, signal: AbortSignal): Promise<Float32Array[]> {
  const input = openInput(file);
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error('o clipe não tem som');
    const count = Math.min(2, await track.getNumberOfChannels()), out = Array.from({ length: count }, () => new Float32Array(Math.max(1, Math.round((to - from) * RATE)))), sink = new AudioBufferSink(track), BLOCK = 60;
    for (let start = from; start < to; start += BLOCK) {
      const end = Math.min(to, start + BLOCK), at = Math.round((start - from) * RATE), ctx = new OfflineAudioContext(count, Math.max(1, Math.min(out[0].length - at, Math.round((end - start) * RATE))), RATE);
      for await (const { buffer, timestamp } of sink.buffers(start, end)) {
        signal.throwIfAborted();
        const node = new AudioBufferSourceNode(ctx, { buffer });
        node.connect(ctx.destination); node.start(Math.max(0, timestamp - start), Math.max(0, start - timestamp));
      }
      const made = await ctx.startRendering();
      out.forEach((data, ch) => data.set(made.getChannelData(ch), at));
    }
    return out;
  } finally { input.dispose(); }
}

/** Estima voz e música de um trecho. Tudo neste computador. */
export async function separateFile(file: Blob, name: string, from: number, to: number, onProgress: (ratio: number) => void, signal: AbortSignal): Promise<{ voice: File; music: File }> {
  const channels = await readSound(file, from, to, signal), worker = new Worker(new URL('./separate-worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason as Error), { once: true });
      worker.onerror = e => reject(new Error(e.message));
      worker.onmessage = ({ data }: MessageEvent<FromSeparate>) => {
        if ('ratio' in data) onProgress(data.ratio);
        else if ('error' in data) reject(new Error(data.error));
        else resolve({ voice: new File([data.voice], `${name} (voz).wav`, { type: 'audio/wav' }), music: new File([data.music], `${name} (música).wav`, { type: 'audio/wav' }) });
      };
      worker.postMessage({ channels, rate: RATE } satisfies ToSeparate, channels.map(c => c.buffer));
    });
  } finally { worker.terminate(); }
}
