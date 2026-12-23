import {
  AudioBufferSource, BufferTarget, CanvasSink, CanvasSource, Output, QUALITY_HIGH, StreamTarget,
  type Input, type InputVideoTrack, type WrappedCanvas,
} from 'mediabunny';
import { layersAt, type Layer } from '../core/plan';
import { FRAME_NUDGE, projectDuration } from '../core/project';
import type { Project } from '../core/types';
import { AudioMixer } from './audio';
import { QUALITIES, outputSize, type Format, type Quality } from './formats';
import { openInput, type Library } from './library';
import { Renderer } from './renderer';

export interface ExportOptions {
  format: Format;
  shortSide: number;
  frameRate: number;
  quality: Quality;
}

const AUDIO_BLOCK = 5; // segundos

/** Entrega, para cada clipe, um quadro por vez e em ordem: cada arquivo é decodificado uma única vez. */
class FrameReader {
  private streams = new Map<string, AsyncGenerator<WrappedCanvas | null>>();

  constructor(private p: Project, private open: (mediaId: string) => Input) {}

  async read(layers: Layer[], index: number): Promise<Map<string, WrappedCanvas>> {
    const frames = new Map<string, WrappedCanvas>();
    const videos = layers.filter(l => l.media?.kind === 'video');
    for (const { clip, media } of videos) {
      let stream = this.streams.get(clip.id);
      if (!stream) {
        const track = await this.open(media!.id).getPrimaryVideoTrack();
        stream = await this.stream(track!, clip.id, index);
        this.streams.set(clip.id, stream);
      }
      const { value } = await stream.next();
      if (value) frames.set(clip.id, value);
    }
    for (const [id, stream] of this.streams) if (!videos.some(l => l.clip.id === id)) {
      await stream.return(undefined);
      this.streams.delete(id);
    }
    return frames;
  }

  async close() { for (const s of this.streams.values()) await s.return(undefined); }

  private async stream(track: InputVideoTrack, clipId: string, from: number) {
    const first = await track.getFirstTimestamp();
    const { p } = this;
    function* times() {
      // Tem fim: depois do último quadro da mídia, o leitor consome a lista inteira de uma vez.
      for (let i = from; ; i++) {
        const layer = layersAt(p, i / p.fps).find(l => l.clip.id === clipId);
        if (!layer) return;
        yield Math.max(first, layer.source + FRAME_NUDGE);
      }
    }
    return new CanvasSink(track, { poolSize: 4, alpha: true }).canvasesAtTimestamps(times());
  }
}

/** Abre cada mídia uma única vez durante a exportação. */
class Sources {
  private inputs = new Map<string, Input>();

  constructor(private p: Project, private lib: Library) {}

  open(mediaId: string): Input {
    let input = this.inputs.get(mediaId);
    if (!input) {
      const file = this.lib.files.get(mediaId);
      if (!file) throw new Error(`falta o arquivo ${this.p.media.find(m => m.id === mediaId)?.name ?? ''}`);
      input = openInput(file);
      this.inputs.set(mediaId, input);
    }
    return input;
  }

  close() { for (const input of this.inputs.values()) input.dispose(); }
}

/** Desenha e grava a imagem, um quadro por vez. */
class VideoWriter {
  private canvas = document.createElement('canvas');
  private renderer: Renderer;
  private reader: FrameReader;
  private source: CanvasSource;

  constructor(private p: Project, private lib: Library, sources: Sources, output: Output, o: ExportOptions) {
    Object.assign(this.canvas, outputSize(p, o.shortSide));
    this.renderer = new Renderer(this.canvas, id => lib.luts.get(id) ?? null);
    this.reader = new FrameReader(p, id => sources.open(id));
    this.source = new CanvasSource(this.canvas, { codec: o.format.video!, quality: QUALITIES[o.quality] });
    output.addVideoTrack(this.source, { frameRate: p.fps });
  }

  async write(index: number) {
    const { p, lib, canvas } = this;
    const t = index / p.fps;
    const frames = await this.reader.read(layersAt(p, t), index);
    this.renderer.render(p, t, ({ clip, media }) => {
      const image = media!.kind === 'image' ? lib.images.get(media!.id) : frames.get(clip.id)?.canvas;
      return image ? { image, width: image.width, height: image.height } : null;
    }, canvas.width, canvas.height);
    await this.source.add(t, 1 / p.fps);
  }

  async close() {
    await this.reader.close();
    this.renderer.dispose();
  }
}

/**
 * Exporta quadro a quadro, sem depender da velocidade da máquina.
 * Com `file`, grava direto no disco; sem ele, devolve o arquivo em memória.
 */
export async function exportProject(
  project: Project, lib: Library, o: ExportOptions, file: WritableStream | null,
  onProgress: (ratio: number) => void, signal: AbortSignal,
): Promise<Blob | null> {
  const p = { ...project, fps: o.frameRate };
  const duration = projectDuration(p);
  if (!duration) throw new Error('a linha do tempo está vazia');

  const target = file ? new StreamTarget(file, { chunked: true }) : new BufferTarget();
  const output = new Output({ format: o.format.create(), target });
  const sources = new Sources(p, lib);
  const video = o.format.video ? new VideoWriter(p, lib, sources, output, o) : null;
  const audio = new AudioBufferSource({ codec: o.format.audio, ...(o.format.audio.startsWith('pcm') ? {} : { quality: QUALITY_HIGH }) });
  output.addAudioTrack(audio);
  const mixer = new AudioMixer(p, id => sources.open(id).getPrimaryAudioTrack());

  try {
    await output.start();
    const frames = Math.max(1, Math.round(duration * p.fps));
    for (let from = 0, frame = 0; from < duration; from += AUDIO_BLOCK) {
      const until = Math.min(duration, from + AUDIO_BLOCK);
      signal.throwIfAborted();
      await audio.add(await mixer.render(from, until));
      for (; video && frame < frames && frame / p.fps < until; frame++) {
        signal.throwIfAborted();
        await video.write(frame);
        onProgress((frame + 1) / frames);
      }
      if (!video) onProgress(until / duration);
    }
    await output.finalize();
    return target instanceof BufferTarget ? new Blob([target.buffer!], { type: o.format.mime }) : null;
  } catch (e) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {}); // o erro original importa mais
    throw e;
  } finally {
    await video?.close();
    sources.close();
  }
}
