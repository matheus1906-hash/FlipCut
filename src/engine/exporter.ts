import { AudioBufferSource, BufferTarget, EncodedPacket, EncodedVideoPacketSource, Output, QUALITY_HIGH, StreamTarget, type Input } from 'mediabunny';
import { activeSide, projectDuration } from '../core/project';
import { mediaOfScene } from '../core/scene';
import { pluginsOf } from './plugin-store';
import { workersFor, type Budget } from '../core/resources';
import type { Project } from '../core/types';
import { AudioMixer } from './audio';
import { outputSize, type Format, type Quality } from './formats';
import { openInput } from './input';
import type { Library } from './library';
import { SegmentPool, splitFrames } from './segments';

export interface ExportOptions { format: Format; shortSide: number; frameRate: number; quality: Quality }

const AUDIO_BLOCK = 5; // segundos

/** Abre cada mídia uma única vez durante a exportação. */
class Sources {
  private inputs = new Map<string, Input>();
  constructor(private files: Map<string, Blob>) {}

  open(mediaId: string): Input {
    let input = this.inputs.get(mediaId);
    if (!input) {
      input = openInput(this.files.get(mediaId)!);
      this.inputs.set(mediaId, input);
    }
    return input;
  }

  close() { for (const input of this.inputs.values()) input.dispose(); }
}

/** Arquivos que o vídeo realmente usa. A exportação lê sempre os originais, nunca as cópias leves. */
function filesOf(p: Project, lib: Library): Map<string, Blob> {
  const used = new Set(p.tracks.flatMap(t => t.clips).map(activeSide).flatMap(s => [s.mediaId, ...s.nodes.map(n => n.lutId), ...(s.scene ? mediaOfScene(s.scene) : [])]));
  const files = new Map<string, Blob>();
  for (const m of p.media) if (used.has(m.id)) {
    const file = lib.files.get(m.id);
    if (!file) throw new Error('falta um arquivo usado na linha do tempo');
    files.set(m.id, file);
  }
  return files;
}

const sameConfig = (a: VideoDecoderConfig, b: VideoDecoderConfig) => {
  const bytes = (c: VideoDecoderConfig) => c.description
    ? String(ArrayBuffer.isView(c.description) ? new Uint8Array(c.description.buffer, c.description.byteOffset, c.description.byteLength) : new Uint8Array(c.description as ArrayBuffer)) : '';
  return a.codec === b.codec && bytes(a) === bytes(b);
};

/**
 * Exporta quadro a quadro, sem depender da velocidade da máquina.
 * `openFile` abre o destino no disco, ou devolve null para receber o arquivo em memória.
 */
export async function exportProject(project: Project, lib: Library, o: ExportOptions, budget: Budget,
  openFile: () => Promise<WritableStream | null>, onProgress: (ratio: number) => void, signal: AbortSignal): Promise<Blob | null> {
  const { width, height } = outputSize(project, o.shortSide);
  const workers = o.format.video ? workersFor(budget, width, height) : 1;
  try { return await run(project, lib, o, workers, await openFile(), onProgress, signal); } catch (e) {
    if (workers === 1 || signal.aborted) throw e;
    // Placas de vídeo limitam quantas gravações fazem ao mesmo tempo: se faltou recurso, refaz com calma.
    console.warn('Exportação paralela falhou; repetindo com um processo.', e);
    return run(project, lib, o, 1, await openFile(), onProgress, signal);
  }
}

async function run(project: Project, lib: Library, o: ExportOptions, workers: number, file: WritableStream | null,
  onProgress: (ratio: number) => void, signal: AbortSignal): Promise<Blob | null> {
  const p = { ...project, fps: o.frameRate };
  const duration = projectDuration(p);
  if (!duration) throw new Error('a linha do tempo está vazia');
  const files = filesOf(p, lib);
  const sources = new Sources(files);
  const target = file ? new StreamTarget(file, { chunked: true }) : new BufferTarget();
  const output = new Output({ format: o.format.create(), target });
  const frames = Math.max(1, Math.round(duration * p.fps));

  const video = o.format.video ? new EncodedVideoPacketSource(o.format.video) : null;
  if (video) output.addVideoTrack(video, { frameRate: p.fps });
  const pool = video && new SegmentPool({ project: p, files, formatId: o.format.id, shortSide: o.shortSide, quality: o.quality, plugins: pluginsOf(p) }, splitFrames(frames, p.fps, workers), workers);
  const pieces = pool?.pieces(signal);
  const audio = new AudioBufferSource({ codec: o.format.audio, ...(o.format.audio.startsWith('pcm') ? {} : { quality: QUALITY_HIGH }) });
  output.addAudioTrack(audio);
  const mixer = new AudioMixer(p, id => sources.open(id).getPrimaryAudioTrack());

  let config: VideoDecoderConfig | null = null;
  let written = 0;
  const writeVideo = async (until: number) => {
    while (video && written < frames && written / p.fps < until) {
      const { value, done } = await pieces!.next();
      if (done) throw new Error('faltaram quadros na exportação');
      const { packet } = value;
      if (value.config && config && !sameConfig(config, value.config)) throw new Error('os trechos não são compatíveis entre si');
      config ??= value.config;
      await video.add(new EncodedPacket(packet.data, packet.type, packet.timestamp, packet.duration), written ? undefined : { decoderConfig: config! });
      onProgress(++written / frames);
    }
  };

  try {
    await output.start();
    for (let from = 0; from < duration; from += AUDIO_BLOCK) {
      const until = Math.min(duration, from + AUDIO_BLOCK);
      signal.throwIfAborted();
      await audio.add(await mixer.render(from, until));
      await writeVideo(until);
      if (!video) onProgress(until / duration);
    }
    await output.finalize();
    return target instanceof BufferTarget ? new Blob([target.buffer!], { type: o.format.mime }) : null;
  } catch (e) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {}); // o erro original importa mais
    throw e;
  } finally {
    pool?.close();
    sources.close();
  }
}
