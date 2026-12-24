// Desenha e grava trechos do vídeo fora da tela principal. Vários destes trabalham ao mesmo tempo.
import { CanvasSource, NullTarget, Output, type Input } from 'mediabunny';
import { addEffects } from '../core/catalog/effects';
import { addTransitions } from '../core/catalog/transitions';
import type { PluginSet } from '../core/plugins';
import { attachScenes } from './scenes';
import { parseCube, type Lut } from '../core/lut';
import { layersAt } from '../core/plan';
import type { Project } from '../core/types';
import { QUALITIES, formatById, outputSize, type Quality } from './formats';
import { loadFonts } from './fonts';
import { FrameReader } from './frames';
import { openInput } from './input';
import { Renderer } from './renderer';

export interface Job { project: Project; files: Map<string, Blob>; formatId: string; shortSide: number; quality: Quality; plugins: PluginSet }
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

class SegmentWriter {
  private canvas: OffscreenCanvas;
  private renderer: Renderer;
  private inputs = new Map<string, Input>();

  private constructor(private job: Job, private images: Map<string, ImageBitmap>, luts: Map<string, Lut>) {
    const { width, height } = outputSize(job.project, job.shortSide);
    this.canvas = new OffscreenCanvas(width, height);
    this.renderer = new Renderer(this.canvas, id => luts.get(id) ?? null);
  }

  static async create(job: Job) {
    addEffects(job.plugins.effects);
    addTransitions(job.plugins.transitions);
    const images = new Map<string, ImageBitmap>(), luts = new Map<string, Lut>();
    for (const m of job.project.media) {
      const file = job.files.get(m.id);
      if (file && m.kind === 'image') images.set(m.id, await createImageBitmap(file));
      if (file && m.kind === 'lut') luts.set(m.id, parseCube(await file.text()));
    }
    await loadFonts();
    const writer = new SegmentWriter(job, images, luts);
    await attachScenes(writer.renderer, job.project, id => job.files.get(id) ?? null);
    return writer;
  }

  async write({ index, from, to }: Segment) {
    const { job: { project: p, formatId, quality }, canvas } = this;
    const format = formatById(formatId);
    // O arquivo deste gravador é descartado: só interessam os quadros já comprimidos.
    const output = new Output({ format: format.create(), target: new NullTarget() });
    const source = new CanvasSource(canvas, { codec: format.video!, quality: QUALITIES[quality], onEncodedPacket: (packet, meta) => {
      const data = packet.data.slice();
      send({ kind: 'packet', segment: index, config: meta?.decoderConfig ?? null,
        packet: { data, type: packet.type, timestamp: packet.timestamp, duration: packet.duration } }, [data.buffer]);
    } });
    output.addVideoTrack(source, { frameRate: p.fps });
    await output.start();
    const reader = new FrameReader(p, id => this.open(id));
    try {
      for (let i = from; i < to; i++) {
        const t = i / p.fps;
        const frames = await reader.read(layersAt(p, t), i, to);
        this.renderer.render(p, t, ({ clip, media }) => {
          const image = media!.kind === 'image' ? this.images.get(media!.id) : undefined;
          return image ? { image, width: image.width, height: image.height } : frames.get(clip.id) ?? null;
        }, canvas.width, canvas.height);
        for (const frame of frames.values()) frame.close();
        await source.add(t, 1 / p.fps);
      }
      await output.finalize();
    } finally { await reader.close(); }
    send({ kind: 'done', segment: index });
  }

  private open(mediaId: string): Input {
    let input = this.inputs.get(mediaId);
    if (!input) {
      input = openInput(this.job.files.get(mediaId)!);
      this.inputs.set(mediaId, input);
    }
    return input;
  }
}

let writer: SegmentWriter | null = null;
self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  try {
    if ('job' in data) { writer = await SegmentWriter.create(data.job); send({ kind: 'ready' }); } else await writer!.write(data.segment);
  } catch (e) { send({ kind: 'error', message: e instanceof Error ? e.message : String(e) }); }
};
