import { audioById, tailOf, type Curve, type Stage, type Wave } from '../core/catalog/audio';
import type { Effect } from '../core/types';
import { impulseOf } from './impulses';
import workletUrl from './sound-worklet.ts?worker&url';

/** Prepara as etapas calculadas amostra a amostra; precisa terminar antes de montar uma cadeia que as use. */
const prepared = new WeakMap<BaseAudioContext, Promise<void>>();
/** Carrega os efeitos que rodam amostra por amostra. Uma vez por contexto. */
export function prepareSound(ctx: BaseAudioContext): Promise<void> {
  const ready = prepared.get(ctx) ?? ctx.audioWorklet.addModule(workletUrl);
  prepared.set(ctx, ready);
  return ready;
}

export const stagesOf = (effects: Effect[]): Stage[] =>
  effects.flatMap(e => e.on ? audioById(e.type)?.stages(e.values) ?? [] : []);
export const needsWorklet = (effects: Effect[]) => stagesOf(effects).some(s => s.k === 'live');
export const tailOfAll = (effects: Effect[]) => stagesOf(effects).reduce((sum, s) => sum + tailOf(s), 0);

const lin = (db: number) => 10 ** (db / 20);

/** Uma etapa montada. `tune` ajusta sem refazer, quando dá; sem isso, mexer num controle cortaria o som. */
interface Part { input: AudioNode; output: AudioNode; tune?: (s: Stage) => void; stop?: () => void }

const CYCLE = 4096;
const waves: Record<Wave | 'fade', (x: number) => number> = {
  sine: x => Math.sin(2 * Math.PI * x), square: x => x < 0.5 ? 1 : -1, saw: x => 1 - 2 * x, triangle: x => 1 - 4 * Math.abs(x - 0.5),
  fade: x => Math.sin(Math.PI * x) ** 2,
};

/** Oscilador lento cuja fase depende do tempo do projeto: blocos exportados em separado se emendam sem salto. */
function slow(ctx: BaseAudioContext, wave: keyof typeof waves, rate: number, at: number, phase = 0) {
  const buffer = new AudioBuffer({ length: CYCLE, sampleRate: ctx.sampleRate, numberOfChannels: 1 });
  buffer.getChannelData(0).set(Float32Array.from({ length: CYCLE }, (_, i) => waves[wave](i / CYCLE)));
  const node = new AudioBufferSourceNode(ctx, { buffer, loop: true, playbackRate: rate * CYCLE / ctx.sampleRate });
  node.start(0, ((at * rate + phase) % 1 + 1) % 1 * CYCLE / ctx.sampleRate);
  return node;
}

const shapes: Record<Curve, (x: number, drive: number) => number> = {
  soft: (x, d) => Math.tanh(x * d) / Math.tanh(d),
  tube: (x, d) => (x >= 0 ? Math.tanh(x * d) : Math.tanh(x * d * 0.6) / 0.75) / Math.tanh(d),
  hard: (x, d) => Math.max(-1, Math.min(1, x * d)),
  fold: (x, d) => Math.sin(x * d * Math.PI / 2),
  fuzz: (x, d) => Math.sign(x) * (1 - Math.exp(-Math.abs(x * d))),
  tape: (x, d) => x * d / (1 + Math.abs(x * d)) * (1 + d) / d,
  diode: (x, d) => x > 0 ? (1 - Math.exp(-x * d)) / (1 - Math.exp(-d)) : x * 0.35,
  cross: (x, d) => Math.sign(x) * Math.max(0, Math.abs(x) - 0.012 * d) * (1 + 0.012 * d),
  octave: (x, d) => Math.tanh(Math.abs(x) * d) * 2 - Math.tanh(d) * 0.3,
};
const curveFor = (curve: Curve, drive: number) => Float32Array.from({ length: 2049 }, (_, i) => shapes[curve](i / 1024 - 1, drive));

/** Som original e tratado lado a lado. `inside` recebe a entrada e devolve a saída tratada. */
function blend(ctx: BaseAudioContext, mix: number, inside: (from: AudioNode) => AudioNode, keepDry = false) {
  const input = new GainNode(ctx), output = new GainNode(ctx), wet = new GainNode(ctx, { gain: mix }), dry = new GainNode(ctx, { gain: keepDry ? 1 - mix * 0.35 : 1 - mix });
  input.connect(dry).connect(output);
  inside(input).connect(wet).connect(output);
  return { input, output };
}

/**
 * Escurece cada repetição de um eco. O filtro padrão do navegador reforça as frequências perto do corte em até 25%:
 * dentro de um laço, isso faz o som crescer sem parar. Com este Q, em decibéis, nenhuma frequência passa de 1.
 */
const damped = (ctx: BaseAudioContext, frequency: number) => new BiquadFilterNode(ctx, { type: 'lowpass', frequency, Q: 20 * Math.log10(Math.SQRT1_2) });

function loop(delay: DelayNode, feedback: number, tone?: number) {
  const back = new GainNode(delay.context, { gain: feedback });
  if (tone) delay.connect(damped(delay.context, tone)).connect(back).connect(delay);
  else delay.connect(back).connect(delay);
}

type Builder<K extends Stage['k']> = (ctx: BaseAudioContext, s: Extract<Stage, { k: K }>, at: number) => Part;
const one = (node: AudioNode): Part => ({ input: node, output: node });

const BUILD: { [K in Stage['k']]: Builder<K> } = {
  filter(ctx, s) {
    const node = new BiquadFilterNode(ctx, { type: s.type, frequency: s.f, Q: s.q ?? 0.707, gain: s.g ?? 0 });
    return { ...one(node), tune: next => {
      if (next.k !== 'filter') return;
      for (const [param, v] of [[node.frequency, next.f], [node.Q, next.q ?? 0.707], [node.gain, next.g ?? 0]] as const) param.setTargetAtTime(v, ctx.currentTime, 0.015);
    } };
  },
  half(ctx, s) {
    // Centro = (E + D) / 2, laterais = (E − D) / 2. Só uma das metades passa pelo filtro.
    const input = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit' }), split = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 }), join = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
    const gain = (v: number) => new GainNode(ctx, { gain: v }), mid = gain(1), side = gain(1);
    input.connect(split);
    split.connect(gain(0.5), 0).connect(mid); split.connect(gain(0.5), 1).connect(mid);
    split.connect(gain(0.5), 0).connect(side); split.connect(gain(-0.5), 1).connect(side);
    const filter = BUILD.filter(ctx, { ...s, k: 'filter' }, 0), treated = s.half === 'mid' ? mid : side, other = treated === mid ? side : mid;
    treated.connect(filter.input);
    const [m, d] = s.half === 'mid' ? [filter.output, other] : [other, filter.output];
    m.connect(join, 0, 0); m.connect(join, 0, 1); d.connect(join, 0, 0); d.connect(gain(-1)).connect(join, 0, 1);
    return { input, output: join, tune: next => { if (next.k === 'half') filter.tune!({ ...next, k: 'filter' }); } };
  },
  gain(ctx, s) {
    const node = new GainNode(ctx, { gain: lin(s.db) });
    return { ...one(node), tune: next => { if (next.k === 'gain') node.gain.setTargetAtTime(lin(next.db), ctx.currentTime, 0.015); } };
  },
  comp(ctx, s) {
    const node = new DynamicsCompressorNode(ctx, { threshold: s.threshold, ratio: s.ratio, attack: s.attack, release: s.release, knee: s.knee ?? 6 });
    // O compressor do navegador já compensa parte do volume; esta conta desfaz isso para o controle valer o que diz.
    const undo = (x: typeof s) => lin((x.makeup ?? 0) + x.threshold * (1 - 1 / x.ratio) * 0.6);
    const makeup = new GainNode(ctx, { gain: undo(s) });
    node.connect(makeup);
    return { input: node, output: makeup, tune: next => {
      if (next.k !== 'comp') return;
      for (const key of ['threshold', 'ratio', 'attack', 'release'] as const) node[key].setTargetAtTime(next[key], ctx.currentTime, 0.02);
      makeup.gain.setTargetAtTime(undo(next), ctx.currentTime, 0.02);
    } };
  },
  shape: (ctx, s) => blend(ctx, s.mix, from => from.connect(new WaveShaperNode(ctx, { curve: curveFor(s.curve, s.drive), oversample: '2x' })).connect(new GainNode(ctx, { gain: 1 / Math.sqrt(s.drive) * 0.9 + 0.1 }))),
  delay: (ctx, s) => blend(ctx, s.mix, from => {
    if (!s.cross) {
      const delay = new DelayNode(ctx, { maxDelayTime: 3, delayTime: s.time });
      from.connect(delay);
      loop(delay, s.feedback, s.tone);
      return delay;
    }
    const left = new DelayNode(ctx, { maxDelayTime: 3, delayTime: s.time }), right = new DelayNode(ctx, { maxDelayTime: 3, delayTime: s.time });
    const back = new GainNode(ctx, { gain: s.feedback }), out = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
    const mono = new GainNode(ctx, { channelCount: 1, channelCountMode: 'explicit' });
    from.connect(mono).connect(left).connect(right).connect(damped(ctx, s.tone)).connect(back).connect(left);
    left.connect(out, 0, 0); right.connect(out, 0, 1);
    return out;
  }, true),
  reverb: (ctx, s) => blend(ctx, s.mix, from => from.connect(new DelayNode(ctx, { delayTime: s.pre })).connect(new ConvolverNode(ctx, { buffer: impulseOf(s.space, s.seconds, s.damp, ctx.sampleRate) })), true),
  sweep(ctx, s, at) {
    const lfos: AudioBufferSourceNode[] = [];
    const part = blend(ctx, s.mix, from => {
      const voice = (to: AudioNode, channel: number, phase: number) => {
        const delay = new DelayNode(ctx, { maxDelayTime: 0.1, delayTime: s.base / 1000 }), depth = new GainNode(ctx, { gain: s.depth / 1000 });
        const lfo = slow(ctx, 'sine', s.rate, at, phase);
        lfos.push(lfo);
        lfo.connect(depth).connect(delay.delayTime);
        if (s.feedback) loop(delay, s.feedback);
        return { delay, channel, to };
      };
      if (!s.spread) { const { delay } = voice(from, 0, 0); return from.connect(delay); }
      const split = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 }), join = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
      from.connect(new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit' })).connect(split);
      for (const ch of [0, 1]) { const { delay } = voice(split, ch, ch * 0.25); split.connect(delay, ch).connect(join, 0, ch); }
      return join;
    });
    return { ...part, stop: () => lfos.forEach(l => l.stop()) };
  },
  phaser(ctx, s, at) {
    const lfo = slow(ctx, 'sine', s.rate, at);
    const part = blend(ctx, s.mix, from => {
      const enter = new GainNode(ctx);
      from.connect(enter);
      let last: AudioNode = enter;
      for (const f of [350, 620, 1100, 1900, 3300, 5200]) {
        const stage = new BiquadFilterNode(ctx, { type: 'allpass', frequency: f, Q: 0.6 });
        lfo.connect(new GainNode(ctx, { gain: s.depth * 2400 })).connect(stage.detune);
        last = last.connect(stage);
      }
      // Um laço no grafo exige um atraso; o menor possível já basta.
      last.connect(new DelayNode(ctx, { delayTime: 0.003 })).connect(new GainNode(ctx, { gain: s.feedback })).connect(enter);
      return last;
    });
    return { ...part, stop: () => lfo.stop() };
  },
  pulse(ctx, s, at) {
    const lfo = slow(ctx, s.wave, s.rate, at);
    if (s.target === 'pan') {
      const pan = new StereoPannerNode(ctx);
      lfo.connect(new GainNode(ctx, { gain: s.depth })).connect(pan.pan);
      return { ...one(pan), stop: () => lfo.stop() };
    }
    const node = new GainNode(ctx, { gain: 1 - s.depth / 2 });
    // Suaviza as quinas da onda quadrada, que estalariam.
    lfo.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 120 })).connect(new GainNode(ctx, { gain: s.depth / 2 })).connect(node.gain);
    return { ...one(node), stop: () => lfo.stop() };
  },
  wah(ctx, s, at) {
    const octaves = Math.log2(Math.max(1.05, s.high / s.low));
    const lfo = slow(ctx, 'sine', s.rate, at), node = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: Math.sqrt(s.low * s.high), Q: s.q });
    lfo.connect(new GainNode(ctx, { gain: octaves * 600 })).connect(node.detune);
    const out = new GainNode(ctx, { gain: 1 + s.q * 0.3 });
    node.connect(out);
    return { input: node, output: out, stop: () => lfo.stop() };
  },
  ring(ctx, s, at) {
    const lfo = slow(ctx, 'sine', s.f, at);
    return { ...blend(ctx, s.mix, from => { const g = new GainNode(ctx, { gain: 0 }); lfo.connect(g.gain); return from.connect(g); }), stop: () => lfo.stop() };
  },
  pitch(ctx, s, at) {
    const ratio = 2 ** (s.semitones / 12), window = s.window ?? 0.09, rate = Math.abs(ratio - 1) / window;
    if (rate < 1e-4 || !s.mix) return one(new GainNode(ctx));
    const sources: AudioBufferSourceNode[] = [];
    const part = blend(ctx, s.mix, from => {
      const out = new GainNode(ctx);
      // Duas leituras defasadas do mesmo atraso: enquanto uma volta ao começo, a outra está no auge.
      for (const phase of [0, 0.5]) {
        const delay = new DelayNode(ctx, { maxDelayTime: window * 1.2, delayTime: window / 2 }), fade = new GainNode(ctx, { gain: 0 });
        const saw = slow(ctx, 'saw', rate, at, phase), shape = slow(ctx, 'fade', rate, at, phase);
        saw.connect(new GainNode(ctx, { gain: (ratio > 1 ? 1 : -1) * window / 2 })).connect(delay.delayTime);
        shape.connect(fade.gain);
        from.connect(delay).connect(fade).connect(out);
        sources.push(saw, shape);
      }
      return out;
    });
    return { ...part, stop: () => sources.forEach(x => x.stop()) };
  },
  stereo(ctx, s) {
    const input = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit' }), split = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 }), join = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
    input.connect(split);
    const [ll, rl, lr, rr] = s.matrix;
    for (const [from, to, amount] of [[0, 0, ll], [1, 0, rl], [0, 1, lr], [1, 1, rr]]) if (amount) {
      const g = new GainNode(ctx, { gain: amount });
      split.connect(g, from);
      if (to === 1 && s.lateRight) g.connect(new DelayNode(ctx, { delayTime: s.lateRight })).connect(join, 0, 1); else g.connect(join, 0, to);
    }
    return { input, output: join };
  },
  live(ctx, s, at) {
    const node = new AudioWorkletNode(ctx, 'flipcut-live', { outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit', processorOptions: { mode: s.mode, values: s.values, at } });
    return { ...one(node), stop: () => node.port.postMessage('stop') };
  },
};

const build = (ctx: BaseAudioContext, s: Stage, at: number): Part => (BUILD[s.k] as Builder<typeof s.k>)(ctx, s as never, at);

/** Sequência de efeitos entre dois pontos fixos, que pode ser trocada enquanto o som toca. */
export class Chain {
  readonly input: GainNode;
  readonly output: GainNode;
  private parts: Part[] = [];
  private stages: Stage[] = [];

  /** `at` é o tempo do projeto em que o contexto começa. */
  constructor(private ctx: BaseAudioContext, effects: Effect[] = [], private at = 0) {
    // Sempre estéreo: um som mono perderia volume ao passar pelos controles de posição.
    this.input = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit' });
    this.output = new GainNode(ctx);
    this.input.connect(this.output);
    this.set(effects);
  }

  set(effects: Effect[]) {
    const stages = stagesOf(effects);
    const before = this.stages;
    this.stages = stages;
    const same = stages.length === before.length && stages.every((s, i) => s.k === before[i].k && (s.k !== 'filter' && s.k !== 'half' || s.type === (before[i] as typeof s).type && (s.k !== 'half' || s.half === (before[i] as typeof s).half)));
    const changed = stages.map((s, i) => !same || JSON.stringify(s) !== JSON.stringify(before[i]));
    if (same && stages.every((_, i) => !changed[i] || this.parts[i].tune)) {
      stages.forEach((s, i) => { if (changed[i]) this.parts[i].tune!(s); });
      return;
    }
    this.input.disconnect();
    // Reaproveita as etapas que não mudaram, com as caudas de eco que ainda soam nelas.
    const parts = stages.map((s, i) => same && !changed[i] ? this.parts[i] : build(this.ctx, s, this.at));
    for (const old of this.parts) { old.output.disconnect(); if (!parts.includes(old)) old.stop?.(); }
    this.parts = parts;
    parts.reduce<AudioNode>((from, part) => { from.connect(part.input); return part.output; }, this.input).connect(this.output);
  }

  close() {
    for (const part of this.parts) { part.stop?.(); part.output.disconnect(); }
    this.input.disconnect(); this.output.disconnect();
  }
}
