import { AudioBufferSink, type InputAudioTrack } from 'mediabunny';
import { gainAt, spansOf, type Span } from '../core/plan';
import { isHeard, isTimed } from '../core/project';
import type { Channel, Project, Side, Track } from '../core/types';
import { Chain, needsWorklet, prepareSound, tailOfAll } from './sound';

export const SAMPLE_RATE = 48_000;
/** Aquecimento do compressor antes de cada bloco, descartado na saída. */
const PREROLL = 0.5;
const MAX_PREROLL = 12;
const SHORT_BLOCK = 5, LONG_BLOCK = 24; // segundos
const CURVE_RATE = 100;

export type SoundSettings = Pick<Side, 'voice' | 'pan' | 'eq'>;

/** Liga `input` à saída passando por equalizador, melhoria de voz e posição no estéreo. */
export function connectSound(ctx: BaseAudioContext, input: AudioNode, output: AudioNode, { voice, pan, eq }: SoundSettings) {
  const chain: AudioNode[] = [];
  if (eq.low) chain.push(new BiquadFilterNode(ctx, { type: 'lowshelf', frequency: 180, gain: eq.low }));
  if (eq.mid) chain.push(new BiquadFilterNode(ctx, { type: 'peaking', frequency: 1200, Q: 0.7, gain: eq.mid }));
  if (eq.high) chain.push(new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 6000, gain: eq.high }));
  // Corta graves, realça a fala e nivela o volume.
  if (voice) chain.push(
    new BiquadFilterNode(ctx, { type: 'highpass', frequency: 90 }),
    new BiquadFilterNode(ctx, { type: 'peaking', frequency: 3200, Q: 0.8, gain: 3.5 }),
    new DynamicsCompressorNode(ctx, { threshold: -26, ratio: 4, attack: 0.005, release: 0.15, knee: 12 }));
  if (pan) chain.push(new StereoPannerNode(ctx, { pan }));
  [...chain, output].reduce((from, to) => from.connect(to), input);
}

/** Efeitos, volume e posição de um canal. Devolve a entrada dele. */
function connectChannel(ctx: BaseAudioContext, c: Channel, output: AudioNode, at: number) {
  const chain = new Chain(ctx, c.audio, at);
  chain.output.connect(new GainNode(ctx, { gain: c.volume })).connect(new StereoPannerNode(ctx, { pan: c.pan })).connect(output);
  return chain.input;
}

/** Mistura o som em blocos, para a memória não crescer com a duração do vídeo. */
export class AudioMixer {
  private sinks = new Map<string, AudioBufferSink>();
  private spans: [Track, Span][];
  private preroll: number;
  private worklet: boolean;

  constructor(private p: Project, private trackOf: (mediaId: string) => Promise<InputAudioTrack | null>) {
    this.spans = p.tracks.filter(t => isHeard(p, t)).flatMap(t => spansOf(p, t)
      .filter(s => s.media?.hasAudio && isTimed(s.media)).map(s => [t, s] as [Track, Span]));
    const channels = p.tracks.map(t => t.audio), clips = this.spans.map(([, s]) => s.side.audio);
    this.worklet = [p.master.audio, ...channels, ...clips].some(needsWorklet);
    // Ecos e reverberações de antes do bloco ainda soam dentro dele: é preciso começar a calcular mais cedo.
    const longest = (chains: typeof clips) => Math.max(0, ...chains.map(tailOfAll));
    this.preroll = Math.min(MAX_PREROLL, Math.max(PREROLL, longest(clips) + longest(channels) + tailOfAll(p.master.audio)));
  }

  /** Quanto misturar por vez. Com ecos longos, blocos curtos passariam mais tempo recalculando o que já soou. */
  get block() { return Math.min(LONG_BLOCK, Math.max(SHORT_BLOCK, Math.ceil(this.preroll * 2))); }

  async render(from: number, to: number): Promise<AudioBuffer> {
    const start = Math.max(0, from - this.preroll);
    const skip = Math.round((from - start) * SAMPLE_RATE);
    const length = Math.max(1, Math.round((to - from) * SAMPLE_RATE));
    const ctx = new OfflineAudioContext(2, skip + length, SAMPLE_RATE);
    if (this.worklet) await prepareSound(ctx);
    const master = connectChannel(ctx, this.p.master, ctx.destination, start);
    const buses = new Map<Track, AudioNode>();
    for (const [track, span] of this.spans) {
      if (span.clip.start >= to || span.end + span.tail <= start) continue;
      if (!buses.has(track)) buses.set(track, connectChannel(ctx, track, master, start));
      await this.schedule(ctx, track, span, start, to, buses.get(track)!);
    }
    const mixed = await ctx.startRendering();
    const out = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: SAMPLE_RATE });
    for (const ch of [0, 1]) out.copyToChannel(mixed.getChannelData(ch).subarray(skip, skip + length), ch);
    return out;
  }

  private async schedule(ctx: OfflineAudioContext, track: Track, s: Span, blockStart: number, blockEnd: number, bus: AudioNode) {
    const begin = Math.max(blockStart, s.clip.start);
    const end = Math.min(blockEnd, s.end + s.tail);
    if (end - begin < 1 / CURVE_RATE) return;
    const gain = new GainNode(ctx, { gain: 0 });
    const points = Math.max(2, Math.ceil((end - begin) * CURVE_RATE));
    const curve = Float32Array.from({ length: points }, (_, i) => gainAt(track, s, Math.min(end - 1e-4, begin + (end - begin) * i / (points - 1))));
    if (curve.every(v => v === 0)) return;
    gain.gain.setValueCurveAtTime(curve, begin - blockStart, end - begin);
    const chain = new Chain(ctx, s.side.audio, blockStart);
    connectSound(ctx, gain, chain.input, s.side);
    chain.output.connect(bus);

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
