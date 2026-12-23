import { AudioBufferSink } from 'mediabunny';
import { SPEECH_RATE, type Word } from '../core/speech';
import { openInput } from './input';
import type { FromSpeech, SpeechTask, ToSpeech } from './speech-worker';

/** Do mais preciso ao mais rápido. Os dois vão dentro do instalador. */
export const SPEECH_MODELS = { 'whisper-small': 'Precisa', 'whisper-base': 'Rápida, com mais erros' } as const;
export type SpeechModel = keyof typeof SPEECH_MODELS;

/** Mais processos que isto não aceleram o modelo. */
const MAX_THREADS = 8;
const BLOCK = 300; // segundos convertidos de cada vez

/** Som de um trecho da mídia, em mono e na taxa que o modelo espera. */
export async function readSpeech(file: Blob, from: number, to: number, signal: AbortSignal): Promise<Float32Array> {
  const input = openInput(file);
  try {
    const track = await input.getPrimaryAudioTrack();
    const sound = new Float32Array(Math.ceil((to - from) * SPEECH_RATE));
    if (!track) return sound;
    const sink = new AudioBufferSink(track);
    for (let start = from; start < to; start += BLOCK) {
      const end = Math.min(to, start + BLOCK);
      const at = Math.round((start - from) * SPEECH_RATE);
      const ctx = new OfflineAudioContext(1, Math.max(1, Math.min(sound.length - at, Math.ceil((end - start) * SPEECH_RATE))), SPEECH_RATE);
      for await (const { buffer, timestamp } of sink.buffers(start, end)) {
        signal.throwIfAborted();
        const source = new AudioBufferSourceNode(ctx, { buffer });
        source.connect(ctx.destination);
        source.start(Math.max(0, timestamp - start), Math.max(0, start - timestamp));
      }
      sound.set((await ctx.startRendering()).getChannelData(0), at);
    }
    return sound;
  } finally { input.dispose(); }
}

/** Uma sessão de transcrição. O modelo ocupa memória só enquanto ela existe. */
export class Transcriber {
  private worker = new Worker(new URL('./speech-worker.ts', import.meta.url), { type: 'module' });
  private ready: Promise<unknown>;

  constructor(model: SpeechModel, cores: number, private signal: AbortSignal) {
    this.ready = this.ask({ setup: { models: new URL('models/', document.baseURI).pathname, model, threads: Math.min(MAX_THREADS, cores) } }, 'ready');
    this.ready.catch(() => {}); // o erro aparece em transcribe()
  }

  async transcribe(task: SpeechTask, onProgress: (ratio: number) => void): Promise<{ words: Word[]; language: string | null }> {
    await this.ready;
    return this.ask({ task }, 'words', onProgress);
  }

  close() { this.worker.terminate(); }

  private ask<K extends FromSpeech['kind']>(message: ToSpeech, answer: K, onProgress?: (ratio: number) => void) {
    return new Promise<Extract<FromSpeech, { kind: K }>>((ok, fail) => {
      this.signal.throwIfAborted();
      this.signal.addEventListener('abort', () => { this.close(); fail(this.signal.reason); }, { once: true });
      this.worker.onerror = e => fail(new Error(e.message || 'a transcrição parou'));
      this.worker.onmessage = ({ data }: MessageEvent<FromSpeech>) => {
        if (data.kind === 'error') fail(new Error(data.message));
        else if (data.kind === 'progress') onProgress?.(data.ratio);
        else if (data.kind === answer) ok(data as Extract<FromSpeech, { kind: K }>);
      };
      this.worker.postMessage(message, 'task' in message ? [message.task.sound.buffer] : []);
    });
  }
}
