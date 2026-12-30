// Desenha e grava trechos do vídeo fora da tela principal. Vários destes trabalham ao mesmo tempo.
import { CanvasSource, NullTarget, Output } from 'mediabunny';
import type { Spent } from '../core/delivery';
import { Hold } from '../core/hold';
import { formatById, levelOf, outputSize, type Quality } from './formats';
import { Painter, type Picture } from './painter';

export interface Job extends Picture { formatId: string; shortSide: number; quality: Quality; bitrate?: number; encoder: HardwareAcceleration }
export interface Segment { index: number; from: number; to: number }
export interface Packet { data: Uint8Array; type: 'key' | 'delta'; timestamp: number; duration: number }
export type ToWorker = { job: Job } | { segment: Segment } | { paused: boolean };
export type FromWorker =
  | { kind: 'ready' }
  | { kind: 'packet'; segment: number; packet: Packet; config: VideoDecoderConfig | null }
  | { kind: 'done'; segment: number; spent: Omit<Spent, 'sound'> }
  | { kind: 'error'; message: string };

const send = (message: FromWorker, transfer: Transferable[] = []) =>
  (self as unknown as { postMessage(m: FromWorker, t: Transferable[]): void }).postMessage(message, transfer);

const hold = new Hold();

async function write({ project: { fps }, formatId, quality, bitrate, encoder }: Job, painter: Painter, { index, from, to }: Segment) {
  const format = formatById(formatId);
  // O arquivo deste gravador é descartado: só interessam os quadros já comprimidos.
  const output = new Output({ format: format.create(), target: new NullTarget() });
  const source = new CanvasSource(painter.canvas, { codec: format.video!, quality: levelOf(quality, bitrate), hardwareAcceleration: encoder, onEncodedPacket: (packet, meta) => {
    const data = packet.data.slice();
    send({ kind: 'packet', segment: index, config: meta?.decoderConfig ?? null,
      packet: { data, type: packet.type, timestamp: packet.timestamp, duration: packet.duration } }, [data.buffer]);
  } });
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();
  const stopped = hold.lost, spent = await painter.paint(from, to, async i => { await source.add(i / fps, 1 / fps); await hold.wait(); });
  const began = performance.now();
  await output.finalize();
  spent.write = Math.max(0, spent.write + performance.now() - began - (hold.lost - stopped)); // pausa não é trabalho
  send({ kind: 'done', segment: index, spent });
}

let work: { job: Job; painter: Painter } | null = null;
self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if ('paused' in data) { hold.set(data.paused); return; }
  try {
    if ('job' in data) {
      const { width, height } = outputSize(data.job.project, data.job.shortSide), painter = new Painter(width, height);
      await painter.load(data.job);
      work = { job: data.job, painter };
      send({ kind: 'ready' });
    } else await write(work!.job, work!.painter, data.segment);
  } catch (e) { send({ kind: 'error', message: e instanceof Error ? e.message : String(e) }); }
};
