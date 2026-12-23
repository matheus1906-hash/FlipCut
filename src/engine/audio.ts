import { AudioBufferSink, type InputAudioTrack } from 'mediabunny';
import { gainAt, spansOf, type Span } from '../core/plan';
import { isTimed } from '../core/project';
import type { Project, Track } from '../core/types';

export const SAMPLE_RATE = 48_000;
/** Aquecimento do compressor antes de cada bloco, descartado na saída. */
const PREROLL = 0.5;
const CURVE_RATE = 100;

/** Liga `input` à saída, com tratamento de voz opcional: corta graves, realça a fala e nivela o volume. */
export function connectVoice(ctx: BaseAudioContext, input: AudioNode, output: AudioNode, enhance: boolean) {
  if (!enhance) { input.connect(output); return; }
  const rumble = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 90 });
  const presence = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 3200, Q: 0.8, gain: 3.5 });
  const level = new DynamicsCompressorNode(ctx, { threshold: -26, ratio: 4, attack: 0.005, release: 0.15, knee: 12 });
  input.connect(rumble).connect(presence).connect(level).connect(output);
}

/** Mistura o som em blocos, para a memória não crescer com a duração do vídeo. */
export class AudioMixer {
  private sinks = new Map<string, AudioBufferSink>();
  private spans: [Track, Span][];

  constructor(p: Project, private trackOf: (mediaId: string) => Promise<InputAudioTrack | null>) {
    this.spans = p.tracks.filter(t => !t.muted).flatMap(t => spansOf(p, t)
      .filter(s => s.media?.hasAudio && isTimed(s.media)).map(s => [t, s] as [Track, Span]));
  }

  async render(from: number, to: number): Promise<AudioBuffer> {
    const start = Math.max(0, from - PREROLL);
    const skip = Math.round((from - start) * SAMPLE_RATE);
    const length = Math.max(1, Math.round((to - from) * SAMPLE_RATE));
    const ctx = new OfflineAudioContext(2, skip + length, SAMPLE_RATE);
    for (const [track, span] of this.spans) {
      if (span.clip.start < to && span.end + span.tail > start) await this.schedule(ctx, track, span, start, to);
    }
    const mixed = await ctx.startRendering();
    const out = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: SAMPLE_RATE });
    for (const ch of [0, 1]) out.copyToChannel(mixed.getChannelData(ch).subarray(skip, skip + length), ch);
    return out;
  }

  private async schedule(ctx: OfflineAudioContext, track: Track, s: Span, blockStart: number, blockEnd: number) {
    const begin = Math.max(blockStart, s.clip.start);
    const end = Math.min(blockEnd, s.end + s.tail);
    if (end - begin < 1 / CURVE_RATE) return;
    const gain = new GainNode(ctx, { gain: 0 });
    const points = Math.max(2, Math.ceil((end - begin) * CURVE_RATE));
    const curve = Float32Array.from({ length: points }, (_, i) => gainAt(track, s, Math.min(end - 1e-4, begin + (end - begin) * i / (points - 1))));
    if (curve.every(v => v === 0)) return;
    gain.gain.setValueCurveAtTime(curve, begin - blockStart, end - begin);
    connectVoice(ctx, gain, ctx.destination, s.side.voice);

    const sink = await this.sinkOf(s.media!.id);
    if (!sink) return;
    const { speed } = s.side;
    const sourceAt = (t: number) => s.side.in + (t - s.clip.start) * speed;
    const [first, last] = [sourceAt(begin), sourceAt(end)];
    for await (const { buffer, timestamp } of sink.buffers(first, last)) {
      const a = Math.max(first, timestamp);
      const duration = Math.min(last, timestamp + buffer.duration) - a;
      if (duration <= 0) continue;
      const node = new AudioBufferSourceNode(ctx, { buffer, playbackRate: speed });
      node.connect(gain);
      node.start(begin - blockStart + (a - first) / speed, a - timestamp, duration);
    }
  }

  private async sinkOf(mediaId: string) {
    let sink = this.sinks.get(mediaId);
    if (!sink) {
      const track = await this.trackOf(mediaId);
      if (!track) return null;
      sink = new AudioBufferSink(track);
      this.sinks.set(mediaId, sink);
    }
    return sink;
  }
}
