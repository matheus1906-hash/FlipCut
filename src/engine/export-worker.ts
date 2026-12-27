// Desenha e grava trechos do vídeo fora da tela principal. Vários destes trabalham ao mesmo tempo.
import { CanvasSource, NullTarget, Output } from 'mediabunny';
import { QUALITIES, formatById, outputSize, type Quality } from './formats';
import { Painter, type Picture } from './painter';

export interface Job extends Picture { formatId: string; shortSide: number; quality: Quality; encoder: HardwareAcceleration }
export interface Segment { index: number; from: number; to: number }
export interface Packet { data: Uint8Array; type: 'key' | 'delta'; timestamp: number; duration: number }
export type ToWorker = { job: Job } | { segment: Segment };
export type FromWorker =
  | { kind: 'ready' }
  | { kind: 'packet'; segment: number; packet: Packet; config: VideoDecoderConfig | null }
  | { kind: 'done'; segment: number }
  | { kind: 'error'; message: string };

const send = (message: FromWorker, transfer: Transferable[] = []) =>
  (self as unknown as { postMessage(m: FromWorker, t: Transferable[]): void }).postMessage(message, transfer);

async function write({ project: { fps }, formatId, quality, encoder }: Job, painter: Painter, { index, from, to }: Segment) {
  const format = formatById(formatId);
  // O arquivo deste gravador é descartado: só interessam os quadros já comprimidos.
  const output = new Output({ format: format.create(), target: new NullTarget() });
  const source = new CanvasSource(painter.canvas, { codec: format.video!, quality: QUALITIES[quality], hardwareAcceleration: encoder, onEncodedPacket: (packet, meta) => {
    const data = packet.data.slice();
    send({ kind: 'packet', segment: index, config: meta?.decoderConfig ?? null,
      packet: { data, type: packet.type, timestamp: packet.timestamp, duration: packet.duration } }, [data.buffer]);
  } });
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();
  await painter.paint(from, to, i => source.add(i / fps, 1 / fps));
  await output.finalize();
  send({ kind: 'done', segment: index });
}

let work: { job: Job; painter: Painter } | null = null;
self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  try {
    if ('job' in data) {
      const { width, height } = outputSize(data.job.project, data.job.shortSide), painter = new Painter(width, height);
      await painter.load(data.job);
      work = { job: data.job, painter };
      send({ kind: 'ready' });
    } else await write(work!.job, work!.painter, data.segment);
  } catch (e) { send({ kind: 'error', message: e instanceof Error ? e.message : String(e) }); }
};
