// Abre o arquivo que acabou de sair e mede o que está nele de verdade, sem confiar no que foi pedido.
import { AudioSampleSink, CanvasSink, type InputAudioTrack, type InputVideoTrack } from 'mediabunny';
import { captionBox, captionClips, withoutCaptions } from '../core/captions';
import type { Measured } from '../core/delivery';
import { LoudnessMeter } from '../core/loudness';
import type { Box } from '../core/platforms';
import { activeSide } from '../core/project';
import { Sha256 } from '../core/sha256';
import type { Project } from '../core/types';
import { openInput } from './input';
import { Painter, type Picture } from './painter';

export interface VerifyJob extends Picture { file: Blob; /** Onde o arquivo começa na linha do tempo. */ start: number; duration: number; captions: boolean; hash: boolean }
export type FromVerify = { ratio: number } | { measured: Measured } | { error: string };

const send = (m: FromVerify) => (self as unknown as { postMessage(m: FromVerify): void }).postMessage(m);
/** Menor lado do quadro usado para procurar a legenda. */
const LOOK = 360;

async function readFrames(track: InputVideoTrack) {
  const { packetCount } = await track.computePacketStats();
  return { frames: packetCount, width: await track.getDisplayWidth(), height: await track.getDisplayHeight() };
}

async function readSound(track: InputAudioTrack, duration: number) {
  const meter = new LoudnessMeter();
  for await (const sample of new AudioSampleSink(track).samples()) {
    const planes = Array.from({ length: Math.min(2, sample.numberOfChannels) }, (_, planeIndex) => {
      const data = new Float32Array(sample.numberOfFrames);
      sample.copyTo(data, { format: 'f32-planar', planeIndex });
      return data;
    });
    meter.add(planes.length === 1 ? [planes[0], planes[0]] : planes);
    send({ ratio: Math.min(1, sample.timestamp / duration) * 0.7 });
    sample.close();
  }
  return { lufs: meter.lufs, peak: meter.peak };
}

const pixels = (source: CanvasImageSource, width: number, height: number, box: Box) => {
  const g = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(source, 0, 0, width, height);
  const x = Math.max(0, Math.floor(box.x * width)), y = Math.max(0, Math.floor(box.y * height));
  return g.getImageData(x, y, Math.max(1, Math.min(width - x, Math.ceil(box.width * width))), Math.max(1, Math.min(height - y, Math.ceil(box.height * height)))).data;
};
const apart = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let sum = 0; for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]); return sum / a.length; };

/** Compara um quadro do arquivo com o mesmo quadro desenhado com e sem a legenda. Fica o mais parecido. */
async function findCaptions({ project, files, plugins, start, duration }: VerifyJob, track: InputVideoTrack): Promise<boolean | null> {
  const inside = captionClips(project).map(c => ({ side: activeSide(c), t: c.start + activeSide(c).duration / 2 - start })).filter(c => c.t > 0 && c.t < duration);
  const pick = inside.sort((a, b) => b.side.duration - a.side.duration)[0];
  if (!pick) return null;
  const { fps } = project, index = Math.floor(pick.t * fps), k = LOOK / Math.min(project.width, project.height), width = Math.round(project.width * k), height = Math.round(project.height * k);
  const shot = await new CanvasSink(track, { width, height, fit: 'fill' }).getCanvas(await track.getFirstTimestamp() + (index + 0.5) / fps);
  if (!shot) return null;
  const box = captionBox(project, pick.side), found = pixels(shot.canvas, width, height, box), at = Math.round(start * fps) + index;
  const drawn = async (p: Project) => {
    const painter = new Painter(width, height);
    let data = found;
    await painter.load({ project: p, files, plugins });
    await painter.paint(at, at + 1, async () => { data = pixels(painter.canvas, width, height, box); });
    return data;
  };
  const withText = await drawn(project), without = await drawn(withoutCaptions(project));
  return apart(withText, without) < 1 ? null : apart(found, withText) < apart(found, without);
}

self.onmessage = async ({ data: job }: MessageEvent<VerifyJob>) => {
  const input = openInput(job.file);
  try {
    const video = await input.getPrimaryVideoTrack(), audio = await input.getPrimaryAudioTrack();
    const picture = video ? await readFrames(video) : { frames: 0, width: 0, height: 0 };
    const sound = audio ? await readSound(audio, job.duration) : { lufs: null, peak: 0 };
    const captions = video && job.captions ? await findCaptions(job, video) : null;
    send({ ratio: 0.8 });
    let sha256: string | null = null;
    if (job.hash) {
      const hash = new Sha256();
      for await (const part of job.file.stream() as unknown as AsyncIterable<Uint8Array>) hash.add(part);
      sha256 = hash.hex();
    }
    send({ measured: { ...picture, duration: await input.computeDuration(), sound: !!audio, ...sound, captions, sha256 } });
  } catch (e) { send({ error: e instanceof Error ? e.message : String(e) }); } finally { input.dispose(); }
};
