// Separa voz e música fora da tela, para nada travar enquanto calcula.
import { separate, wavOf } from '../core/separate';

export interface ToSeparate { channels: Float32Array[]; rate: number }
export type FromSeparate = { ratio: number } | { voice: Uint8Array<ArrayBuffer>; music: Uint8Array<ArrayBuffer> } | { error: string };
const send = (m: FromSeparate, move: Transferable[] = []) => (self as unknown as { postMessage(m: FromSeparate, move: Transferable[]): void }).postMessage(m, move);

self.onmessage = ({ data: { channels, rate } }: MessageEvent<ToSeparate>) => {
  try {
    let shown = 0;
    const done = separate(channels, rate, ratio => { if (ratio - shown > 0.01) { shown = ratio; send({ ratio }); } }), voice = wavOf(done.voice, rate), music = wavOf(done.music, rate);
    send({ voice, music }, [voice.buffer, music.buffer]);
  } catch (e) { send({ error: e instanceof Error ? e.message : String(e) }); }
};
