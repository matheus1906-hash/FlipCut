import {
  ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, Input,
  Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec,
  type InputVideoTrack, type WrappedCanvas,
} from 'mediabunny';
import { FRAME_NUDGE, TRACKS, activeSide, clipAt, clipEnd, mediaOf, projectDuration, sourceTime, type Clip, type Project } from './model';
import type { Library } from './library';
import { Renderer } from './renderer';

const SAMPLE_RATE = 48000;

/**
 * Exporta quadro a quadro, sem depender da velocidade da máquina.
 * Usa MP4 (H.264 + AAC) quando o navegador consegue, senão WebM.
 */
export async function exportProject(
  p: Project, lib: Library, onProgress: (ratio: number) => void, signal: AbortSignal,
): Promise<{ blob: Blob; ext: string }> {
  const duration = projectDuration(p);
  if (!duration) throw new Error('A linha do tempo está vazia.');
  const size = { width: p.width, height: p.height, frameRate: p.fps };
  const sound = { numberOfChannels: 2, sampleRate: SAMPLE_RATE };

  let [vc, ac] = await Promise.all([getFirstEncodableVideoCodec(['avc'], size), getFirstEncodableAudioCodec(['aac'], sound)]);
  const mp4 = !!vc && !!ac;
  if (!mp4) {
    [vc, ac] = await Promise.all([getFirstEncodableVideoCodec(['vp9', 'vp8'], size), getFirstEncodableAudioCodec(['opus'], sound)]);
  }
  if (!vc || !ac) throw new Error('Este navegador não consegue gravar vídeo. Tente o Chrome ou o Edge atualizados.');

  const inputs: Input[] = [];
  const open = (mediaId: string) => {
    const file = lib.files.get(mediaId);
    if (!file) throw new Error('Um arquivo de mídia do projeto não foi encontrado.');
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    inputs.push(input);
    return input;
  };

  const canvas = document.createElement('canvas');
  canvas.width = p.width; canvas.height = p.height;
  const renderer = new Renderer(canvas);
  const target = new BufferTarget();
  const output = new Output({ format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(), target });
  const video = new CanvasSource(canvas, { codec: vc, quality: QUALITY_HIGH });
  const audio = new AudioBufferSource({ codec: ac, quality: QUALITY_HIGH });
  output.addVideoTrack(video, { frameRate: p.fps });
  output.addAudioTrack(audio);

  const streams = new Map<string, AsyncGenerator<WrappedCanvas | null>>();
  try {
    await output.start();
    const mix = await mixAudio(p, duration, open, signal);
    // Em blocos, para áudio e vídeo ficarem intercalados no arquivo.
    let audioAt = 0;
    const addAudio = async (until: number) => {
      while (audioAt < mix.length && audioAt / SAMPLE_RATE < until) {
        const n = Math.min(SAMPLE_RATE, mix.length - audioAt);
        const part = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: SAMPLE_RATE });
        for (const ch of [0, 1]) part.copyToChannel(mix.getChannelData(ch).subarray(audioAt, audioAt + n), ch);
        audioAt += n;
        await audio.add(part);
      }
    };

    const total = Math.max(1, Math.round(duration * p.fps));
    for (let i = 0; i < total; i++) {
      signal.throwIfAborted();
      const t = i / p.fps;
      const frames = new Map<string, WrappedCanvas>();
      const now = new Set<string>();
      for (const track of ['main', 'overlay'] as const) {
        const clip = clipAt(p.tracks[track], t);
        const media = clip && mediaOf(p, activeSide(clip));
        if (!clip || media?.kind !== 'video') continue;
        now.add(clip.id);
        let stream = streams.get(clip.id);
        if (!stream) {
          const src = await open(media.id).getPrimaryVideoTrack();
          stream = await frameStream(src!, clip, i, p.fps);
          streams.set(clip.id, stream);
        }
        const { value } = await stream.next();
        if (value) frames.set(clip.id, value);
      }
      for (const [id, s] of streams) if (!now.has(id)) { await s.return(undefined); streams.delete(id); }

      renderer.render(p, t, (clip, _side, media) => {
        if (media.kind === 'image') {
          const image = lib.images.get(media.id);
          return image ? { image, width: image.width, height: image.height } : null;
        }
        const f = frames.get(clip.id);
        return f ? { image: f.canvas, width: f.canvas.width, height: f.canvas.height } : null;
      });
      await video.add(t, 1 / p.fps);
      await addAudio(t + 1);
      onProgress((i + 1) / total);
    }
    await addAudio(Infinity);
    await output.finalize();
    return { blob: new Blob([target.buffer!], { type: mp4 ? 'video/mp4' : 'video/webm' }), ext: mp4 ? 'mp4' : 'webm' };
  } catch (e) {
    if (output.state !== 'finalized') await output.cancel();
    throw e;
  } finally {
    for (const s of streams.values()) await s.return(undefined);
    for (const i of inputs) i.dispose();
    renderer.dispose();
  }
}

/** Quadros do clipe em ordem, um por quadro do projeto; o decodificador lê o arquivo uma única vez. */
async function frameStream(track: InputVideoTrack, clip: Clip, firstFrame: number, fps: number) {
  const first = await track.getFirstTimestamp();
  // Precisa ter fim: depois do último quadro da mídia, o leitor consome a lista inteira de uma vez.
  const last = Math.ceil(clipEnd(clip) * fps);
  function* times() {
    for (let i = firstFrame; i <= last; i++) yield Math.max(first, sourceTime(clip, i / fps) + FRAME_NUDGE);
  }
  return new CanvasSink(track, { poolSize: 4, alpha: true }).canvasesAtTimestamps(times());
}

async function mixAudio(p: Project, duration: number, open: (id: string) => Input, signal: AbortSignal) {
  const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(duration * SAMPLE_RATE)), SAMPLE_RATE);
  for (const track of TRACKS) for (const clip of p.tracks[track]) {
    const s = activeSide(clip);
    const media = mediaOf(p, s);
    if (!media?.hasAudio || s.volume === 0) continue;
    const src = await open(media.id).getPrimaryAudioTrack();
    if (!src) continue;
    const gain = ctx.createGain();
    gain.gain.value = s.volume;
    gain.connect(ctx.destination);
    const end = s.in + s.duration * s.speed;
    for await (const { buffer, timestamp } of new AudioBufferSink(src).buffers(s.in, end)) {
      signal.throwIfAborted();
      const from = Math.max(s.in, timestamp);
      const length = Math.min(end, timestamp + buffer.duration) - from;
      if (length <= 0) continue;
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.playbackRate.value = s.speed;
      node.connect(gain);
      node.start(clip.start + (from - s.in) / s.speed, from - timestamp, length);
    }
  }
  return ctx.startRendering();
}
