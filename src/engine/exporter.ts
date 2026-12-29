import { AudioBufferSource, BufferTarget, EncodedPacket, EncodedVideoPacketSource, Output, QUALITY_HIGH, StreamTarget, type Input } from 'mediabunny';
import { activeSide, projectDuration } from '../core/project';
import { mediaOfScene } from '../core/scene';
import { pluginsOf } from './plugin-store';
import { workersFor, type Budget } from '../core/resources';
import type { Project } from '../core/types';
import { AudioMixer } from './audio';
import { hasHardwareEncoder, outputSize, type Format, type Quality } from './formats';
import { openInput } from './input';
import type { Library } from './library';
import { SegmentPool, splitFrames } from './segments';

export interface ExportOptions { format: Format; shortSide: number; frameRate: number; quality: Quality; /** Quem comprime o vídeo: a placa, quando houver, ou o processador. */ encoder: 'auto' | 'cpu'; /** Só este trecho, em segundos. Sem ele, o projeto inteiro. */ range?: Range | null }
export interface Range { from: number; to: number }
export interface ExportProgress { ratio: number; workers: number; speed: number; hardware: boolean }

/** Sem imagem para dividir a máquina, dá para misturar vários blocos de som juntos. */
const SOUND_AHEAD = 3;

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

/**
 * Exporta quadro a quadro, sem depender da velocidade da máquina.
 * `openFile` abre o destino no disco, ou devolve null para receber o arquivo em memória.
 */
export async function exportProject(project: Project, lib: Library, o: ExportOptions, budget: Budget,
  openFile: () => Promise<WritableStream | null>, onProgress: (p: ExportProgress) => void, signal: AbortSignal): Promise<Blob | null> {
  const size = outputSize(project, o.shortSide);
  const workers = o.format.video ? workersFor(budget, size.width, size.height) : 1;
  const hardware = !!o.format.video && o.encoder === 'auto' && await hasHardwareEncoder(o.format.video, size, o.frameRate);
  try { return await run(project, lib, o, workers, budget, hardware, await openFile(), onProgress, signal); } catch (e) {
    if (!o.format.video || workers === 1 && !hardware || signal.aborted) throw e;
    // Último recurso: sem a gravação da placa e com metade dos processos.
    console.warn('A exportação falhou; repetindo de um jeito mais simples.', e);
    return run(project, lib, o, Math.ceil(workers / 2), budget, false, await openFile(), onProgress, signal);
  }
}

/** Primeiro quadro que já mostra o que começa em `t`: o anterior ainda é do clipe de antes. */
export const frameFrom = (t: number, fps: number) => Math.max(0, Math.ceil(t * fps - 1e-3));

async function run(project: Project, lib: Library, o: ExportOptions, workers: number, budget: Budget, hardware: boolean, file: WritableStream | null,
  onProgress: (p: ExportProgress) => void, signal: AbortSignal): Promise<Blob | null> {
  const p = { ...project, fps: o.frameRate };
  const end = projectDuration(p);
  if (!end) throw new Error('a linha do tempo está vazia');
  const first = o.range ? frameFrom(o.range.from, p.fps) : 0, start = first / p.fps;
  const duration = o.range ? (frameFrom(Math.min(end, o.range.to), p.fps) - first) / p.fps : end;
  if (duration <= 0) throw new Error('o trecho escolhido está vazio');
  const files = filesOf(p, lib);
  const sources = new Sources(files);
  const target = file ? new StreamTarget(file, { chunked: true }) : new BufferTarget();
  const output = new Output({ format: o.format.create(), target });
  const frames = Math.max(1, Math.round(duration * p.fps));

  const video = o.format.video ? new EncodedVideoPacketSource(o.format.video) : null;
  if (video) output.addVideoTrack(video, { frameRate: p.fps });
  const encoder = hardware ? 'prefer-hardware' : o.encoder === 'cpu' ? 'prefer-software' : 'no-preference';
  const pool = video && new SegmentPool({ project: p, files, formatId: o.format.id, shortSide: o.shortSide, quality: o.quality, plugins: pluginsOf(p), encoder },
    splitFrames(frames, p.fps, workers, first), workers, s => onProgress({ ratio: s.frames / frames, workers: s.workers, speed: s.speed, hardware }));
  const pieces = pool?.pieces(signal);
  const audio = new AudioBufferSource({ codec: o.format.audio, ...(o.format.audio.startsWith('pcm') ? {} : { quality: QUALITY_HIGH }) });
  output.addAudioTrack(audio);
  const mixer = new AudioMixer(p, id => sources.open(id).getPrimaryAudioTrack());

  let written = 0;
  const writeVideo = async (until: number) => {
    while (video && written < frames && written / p.fps < until) {
      const { value, done } = await pieces!.next();
      if (done) throw new Error('faltaram quadros na exportação');
      const { packet, config } = value;
      await video.add(new EncodedPacket(packet.data, packet.type, packet.timestamp - start, packet.duration), written++ ? undefined : { decoderConfig: config! });
    }
  };
  const blocks = Math.ceil(duration / mixer.block - 1e-6), edge = (i: number) => Math.min(duration, i * mixer.block);
  const mixing: Promise<AudioBuffer>[] = [];
  let asked = 0;
  const mixUntil = (last: number) => {
    for (; asked < Math.min(blocks, last); asked++) { const block = mixer.render(start + edge(asked), start + edge(asked + 1)); block.catch(() => {}); mixing.push(block); }
  };

  try {
    await output.start();
    for (let i = 0; i < blocks; i++) {
      const until = edge(i + 1);
      signal.throwIfAborted();
      // O som dos blocos seguintes é preparado enquanto o vídeo deste termina.
      mixUntil(i + 1 + (video ? 1 : Math.min(SOUND_AHEAD, Math.max(1, budget.usableCores - 1))));
      await audio.add(await mixing.shift()!);
      await writeVideo(until);
      if (!video) onProgress({ ratio: until / duration, workers: 1, speed: 0, hardware });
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
