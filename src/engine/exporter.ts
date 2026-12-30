import { AudioBufferSource, BufferTarget, EncodedPacket, EncodedVideoPacketSource, Output, QUALITY_HIGH, StreamTarget, type Input } from 'mediabunny';
import type { Expected, Spent } from '../core/delivery';
import { noTime } from '../core/delivery';
import { Hold } from '../core/hold';
import { LoudnessMeter } from '../core/loudness';
import type { PluginSet } from '../core/plugins';
import { activeSide, projectDuration } from '../core/project';
import { workersFor, type Budget } from '../core/resources';
import { mediaOfScene } from '../core/scene';
import type { Project } from '../core/types';
import { AudioMixer } from './audio';
import { hasHardwareEncoder, loadEncoders, outputSize, type Format, type Quality } from './formats';
import { openInput } from './input';
import type { Library } from './library';
import { pluginsOf } from './plugin-store';
import { SegmentPool, splitFrames } from './segments';

export interface ExportOptions {
  format: Format; shortSide: number; frameRate: number; quality: Quality;
  /** Bits por segundo do vídeo. Sem ele, manda a qualidade. */
  bitrate?: number;
  /** Quem comprime o vídeo: a placa, quando houver, ou o processador. */
  encoder: 'auto' | 'cpu';
  /** Só este trecho, em segundos. Sem ele, o projeto inteiro. */
  range?: Range | null;
}
export interface Range { from: number; to: number }
export interface ExportProgress { ratio: number; workers: number; speed: number; hardware: boolean }
/** O que foi feito e quanto custou. */
export interface ExportReport {
  blob: Blob | null; expected: Expected; /** Onde o arquivo começa na linha do tempo, em segundos. */ start: number;
  hardware: boolean; workers: number; seconds: number; frames: number; spent: Spent;
  /** Por que foi preciso repetir de um jeito mais simples, se foi. */ retried: string | null;
}
/** Tudo o que a exportação precisa, já separado do projeto aberto: dá para continuar editando. */
export interface Material { project: Project; files: Map<string, Blob>; plugins: PluginSet }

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

/** Separa o que o vídeo realmente usa. A exportação lê sempre os originais, nunca as cópias leves. */
export function materialOf(project: Project, lib: Pick<Library, 'files'>): Material {
  const used = new Set(project.tracks.flatMap(t => t.clips).map(activeSide).flatMap(s => [s.mediaId, ...s.nodes.map(n => n.lutId), ...(s.scene ? mediaOfScene(s.scene) : [])]));
  const files = new Map<string, Blob>();
  for (const m of project.media) if (used.has(m.id)) {
    const file = lib.files.get(m.id);
    if (!file) throw new Error('falta um arquivo usado na linha do tempo');
    files.set(m.id, file);
  }
  return { project, files, plugins: pluginsOf(project) };
}

export interface ExportHooks {
  /** Abre o destino no disco, ou devolve null para receber o arquivo em memória. */
  open: () => Promise<WritableStream | null>;
  progress: (p: ExportProgress) => void;
  signal: AbortSignal;
  /** Pausa e continua sem perder nada. */
  hold?: Hold;
}

/** Exporta quadro a quadro, sem depender da velocidade da máquina. */
export async function exportProject(material: Material, o: ExportOptions, budget: Budget, hooks: ExportHooks): Promise<ExportReport> {
  await loadEncoders();
  const size = outputSize(material.project, o.shortSide), hold = hooks.hold ?? new Hold();
  const workers = o.format.video ? workersFor(budget, size.width, size.height) : 1;
  const hardware = !!o.format.video && o.encoder === 'auto' && await hasHardwareEncoder(o.format.video, size, o.frameRate);
  const began = performance.now(), lost = hold.lost;
  const attempt = async (count: number, onCard: boolean, retried: string | null) => {
    const done = await run(material, o, count, budget, onCard, await hooks.open(), hooks, hold);
    return { ...done, hardware: onCard, retried, seconds: (performance.now() - began - (hold.lost - lost)) / 1000 };
  };
  try { return await attempt(workers, hardware, null); } catch (e) {
    if (!o.format.video || workers === 1 && !hardware || hooks.signal.aborted) throw e;
    // Último recurso: sem a gravação da placa e com metade dos processos.
    console.warn('A exportação falhou; repetindo de um jeito mais simples.', e);
    return attempt(Math.ceil(workers / 2), false, e instanceof Error ? e.message : String(e));
  }
}

/** Primeiro quadro que já mostra o que começa em `t`: o anterior ainda é do clipe de antes. */
export const frameFrom = (t: number, fps: number) => Math.max(0, Math.ceil(t * fps - 1e-3));

async function run({ project, files, plugins }: Material, o: ExportOptions, workers: number, budget: Budget, hardware: boolean, file: WritableStream | null,
  { progress: onProgress, signal }: ExportHooks, hold: Hold): Promise<Omit<ExportReport, 'hardware' | 'retried' | 'seconds'>> {
  const p = { ...project, fps: o.frameRate };
  const end = projectDuration(p);
  if (!end) throw new Error('a linha do tempo está vazia');
  const first = o.range ? frameFrom(o.range.from, p.fps) : 0, start = first / p.fps;
  const duration = o.range ? (frameFrom(Math.min(end, o.range.to), p.fps) - first) / p.fps : end;
  if (duration <= 0) throw new Error('o trecho escolhido está vazio');
  const sources = new Sources(files);
  const target = file ? new StreamTarget(file, { chunked: true }) : new BufferTarget();
  const output = new Output({ format: o.format.create(), target });
  const frames = Math.max(1, Math.round(duration * p.fps));

  const video = o.format.video ? new EncodedVideoPacketSource(o.format.video) : null;
  if (video) output.addVideoTrack(video, { frameRate: p.fps });
  const encoder = hardware ? 'prefer-hardware' : o.encoder === 'cpu' ? 'prefer-software' : 'no-preference';
  let most = 1;
  const pool = video && new SegmentPool({ project: p, files, formatId: o.format.id, shortSide: o.shortSide, quality: o.quality, bitrate: o.bitrate, plugins, encoder },
    splitFrames(frames, p.fps, workers, first), workers, hold, s => { most = Math.max(most, s.workers); onProgress({ ratio: s.frames / frames, workers: s.workers, speed: s.speed, hardware }); });
  const pieces = pool?.pieces(signal), spent = pool?.spent ?? noTime();
  const audio = new AudioBufferSource({ codec: o.format.audio, ...(o.format.audio.startsWith('pcm') ? {} : { quality: QUALITY_HIGH }) });
  output.addAudioTrack(audio);
  const mixer = new AudioMixer(p, id => sources.open(id).getPrimaryAudioTrack()), meter = new LoudnessMeter();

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
      await hold.wait(signal);
      // O som dos blocos seguintes é preparado enquanto o vídeo deste termina.
      mixUntil(i + 1 + (video ? 1 : Math.min(SOUND_AHEAD, Math.max(1, budget.usableCores - 1))));
      const waiting = performance.now(), sound = await mixing.shift()!;
      meter.add([sound.getChannelData(0), sound.getChannelData(1)]);
      await audio.add(sound);
      spent.sound += (performance.now() - waiting) / 1000;
      await writeVideo(until);
      if (!video) onProgress({ ratio: until / duration, workers: 1, speed: 0, hardware });
    }
    await output.finalize();
    const { width, height } = outputSize(p, o.shortSide);
    return { blob: target instanceof BufferTarget ? new Blob([target.buffer!], { type: o.format.mime }) : null, start, workers: most, frames: video ? frames : 0, spent,
      expected: { width, height, fps: p.fps, duration, video: !!video, lufs: meter.lufs } };
  } catch (e) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {}); // o erro original importa mais
    throw e;
  } finally {
    pool?.close();
    sources.close();
  }
}
