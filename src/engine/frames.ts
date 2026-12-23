import { CanvasSink, VideoSampleSink, type Input, type InputVideoTrack } from 'mediabunny';
import { layersAt, type Layer } from '../core/plan';
import { FRAME_NUDGE } from '../core/project';
import type { Project } from '../core/types';
import type { Frame } from './renderer';

interface Picture extends Frame { close(): void }

/** Entrega, para cada clipe, um quadro por vez e em ordem: cada trecho é decodificado uma única vez. */
export class FrameReader {
  private streams = new Map<string, AsyncGenerator<Picture | null>>();

  constructor(private p: Project, private open: (mediaId: string) => Input) {}

  /** Quem chama devolve cada quadro com `close()` depois de desenhar. */
  async read(layers: Layer[], index: number, until: number): Promise<Map<string, Picture>> {
    const frames = new Map<string, Picture>();
    const videos = layers.filter(l => l.media?.kind === 'video');
    // Clipes sobrepostos são decodificados ao mesmo tempo.
    await Promise.all(videos.map(async ({ clip, media }) => {
      let stream = this.streams.get(clip.id);
      if (!stream) {
        const track = await this.open(media!.id).getPrimaryVideoTrack();
        stream = await this.stream(track!, clip.id, index, until);
        this.streams.set(clip.id, stream);
      }
      const { value } = await stream.next();
      if (value) frames.set(clip.id, value);
    }));
    for (const [id, stream] of this.streams) if (!videos.some(l => l.clip.id === id)) {
      await stream.return(undefined);
      this.streams.delete(id);
    }
    return frames;
  }

  async close() {
    for (const s of this.streams.values()) await s.return(undefined);
    this.streams.clear();
  }

  private async stream(track: InputVideoTrack, clipId: string, from: number, until: number) {
    const first = await track.getFirstTimestamp();
    const { p } = this;
    function* times() {
      // Tem fim: depois do último quadro da mídia, o leitor consome a lista inteira de uma vez.
      for (let i = from; i < until; i++) {
        const layer = layersAt(p, i / p.fps).find(l => l.clip.id === clipId);
        if (!layer) return;
        yield Math.max(first, layer.source + FRAME_NUDGE);
      }
    }
    // Girar e juntar transparência exigem um canvas; nos outros casos o quadro vai direto do decodificador à placa de vídeo.
    const plain = await track.getRotation() === 0 && !(await track.canBeTransparent());
    return plain ? directFrames(track, times()) : canvasFrames(track, times());
  }
}

async function* directFrames(track: InputVideoTrack, times: Iterable<number>): AsyncGenerator<Picture | null> {
  for await (const sample of new VideoSampleSink(track).samplesAtTimestamps(times)) {
    if (!sample) { yield null; continue; }
    const image = sample.toVideoFrame();
    sample.close();
    yield { image, width: image.displayWidth, height: image.displayHeight, close: () => image.close() };
  }
}

async function* canvasFrames(track: InputVideoTrack, times: Iterable<number>): AsyncGenerator<Picture | null> {
  for await (const shot of new CanvasSink(track, { poolSize: 4, alpha: true }).canvasesAtTimestamps(times)) {
    yield shot && { image: shot.canvas, width: shot.canvas.width, height: shot.canvas.height, close: () => {} };
  }
}
