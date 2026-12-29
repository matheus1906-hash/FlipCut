import { MASTER, duckerOf, levelAt, outOf, sendsOf } from '../core/desk';
import { isHeard } from '../core/project';
import type { Channel, Duck, Effect, Project } from '../core/types';
import { Chain, needsWorklet, tailOfAll } from './sound';

const SMOOTH = 0.015; // segundos: mudanças instantâneas estalam
const CURVE_RATE = 100;

/** Algum canal pede etapas calculadas amostra a amostra? */
export const deskNeedsWorklet = (p: Project) => [p.master, ...p.tracks, ...p.buses].some(c => needsWorklet(c.audio) || c.duck);

/** Maior tempo que um som ainda leva para sumir depois de passar pela mesa toda. */
export function deskTail(p: Project): number {
  const own = (c: Channel) => tailOfAll(c.audio), after = new Map<string, number>([[MASTER, own(p.master)]]);
  const onward = (id: string, c: Channel) => Math.max(after.get(outOf(p, id, c))!, ...sendsOf(p, id, c).map(s => after.get(s.to)!));
  for (const b of [...p.buses].reverse()) after.set(b.id, own(b) + onward(b.id, b));
  return Math.max(0, ...p.tracks.map(t => own(t) + onward(t.id, t)));
}

/** Matriz que abre ou fecha o estéreo e inverte a fase. */
function spread(ctx: BaseAudioContext) {
  const input = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 }), output = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
  const gains = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([from, to]) => { const g = new GainNode(ctx); input.connect(g, from).connect(output, 0, to); return g; });
  return { input, output, set(width: number, flip: boolean, put: (a: AudioParam, v: number) => void) {
    const sign = flip ? -1 : 1, same = (1 + width) / 2 * sign, other = (1 - width) / 2 * sign;
    gains.forEach((g, i) => put(g.gain, i === 0 || i === 3 ? same : other));
  } };
}

/** Caminho de um canal: efeitos, largura, abaixamento, volume, posição e medidor. */
class Strip {
  readonly chain: Chain;
  readonly fader: GainNode;
  readonly pan: StereoPannerNode;
  readonly meter: AnalyserNode | null;
  /** De onde saem as cópias de antes do volume. */
  readonly early: GainNode;
  private matrix: ReturnType<typeof spread>;
  private duck: { node: AudioWorkletNode; key: string } | null = null;

  constructor(private ctx: BaseAudioContext, at: number, metered: boolean) {
    this.chain = new Chain(ctx, [], at);
    this.matrix = spread(ctx);
    this.early = new GainNode(ctx); this.fader = new GainNode(ctx); this.pan = new StereoPannerNode(ctx);
    this.meter = metered ? new AnalyserNode(ctx, { fftSize: 2048, smoothingTimeConstant: 0.75 }) : null;
    this.chain.output.connect(this.matrix.input);
    this.matrix.output.connect(this.early);
    this.early.connect(this.fader).connect(this.pan);
    if (this.meter) this.pan.connect(this.meter);
  }

  shape(c: Channel, put: (a: AudioParam, v: number) => void) { this.matrix.set(c.width, c.flip, put); }

  /** `key` é o som que manda abaixar; vem de antes do abaixamento do outro canal, então dois canais podem se abaixar um ao outro. */
  setDuck(duck: Duck | null, key: Strip | null) {
    const wanted = duck && key ? JSON.stringify(duck) : '';
    if (wanted === (this.duck?.key ?? '')) return;
    this.matrix.output.disconnect();
    if (this.duck) { this.duck.node.disconnect(); this.duck.node.port.postMessage('stop'); this.duck = null; }
    if (!duck || !key) { this.matrix.output.connect(this.early); return; }
    const { threshold, depth, attack, release } = duck;
    const node = new AudioWorkletNode(this.ctx, 'flipcut-duck', { numberOfInputs: 2, outputChannelCount: [2], processorOptions: { threshold, depth, attack, release } });
    this.matrix.output.connect(node, 0, 0);
    key.chain.output.connect(node, 0, 1);
    node.connect(this.early);
    this.duck = { node, key: wanted };
  }

  close() { this.duck?.node.port.postMessage('stop'); this.duck?.node.disconnect(); this.chain.close(); this.early.disconnect(); this.fader.disconnect(); this.pan.disconnect(); this.meter?.disconnect(); }
}

export interface DeskOptions {
  /** Tempo do projeto em que o contexto começa. */
  at?: number;
  /** Ao vivo: mede cada canal e suaviza as mudanças. */
  live?: boolean;
}

/** A mesa de som montada. A prévia e a exportação usam esta mesma, então soam iguais. */
export class Desk {
  private strips = new Map<string, Strip>();
  /** Volume de cada envio, por `canal>grupo`. */
  private wires = new Map<string, GainNode>();
  private routing = '';
  private live: boolean;
  private at: number;

  constructor(private ctx: BaseAudioContext, private output: AudioNode, { at = 0, live = false }: DeskOptions = {}) { this.at = at; this.live = live; }

  private readonly put = (param: AudioParam, v: number) => { if (this.live) param.setTargetAtTime(v, this.ctx.currentTime, SMOOTH); else param.value = v; };

  /** Entrada de uma trilha. */
  input(id: string): AudioNode { return this.strips.get(id)!.chain.input; }
  meter(id: string): AnalyserNode | null { return this.strips.get(id)?.meter ?? null; }

  /** Acompanha o projeto. `effects` troca a fila de um canal; quem chama pode adiar os que ainda não carregaram. */
  set(p: Project, t: number, effects: (chain: Chain, list: Effect[]) => void, worklet: boolean) {
    const channels: [string, Channel][] = [[MASTER, p.master], ...p.buses.map(b => [b.id, b] as [string, Channel]), ...p.tracks.map(x => [x.id, x] as [string, Channel])];
    const ids = new Set(channels.map(([id]) => id));
    for (const [id, strip] of this.strips) if (!ids.has(id)) { strip.close(); this.strips.delete(id); this.routing = ''; }
    for (const [id, c] of channels) {
      let strip = this.strips.get(id);
      if (!strip) { strip = new Strip(this.ctx, this.at, this.live); this.strips.set(id, strip); this.routing = ''; }
      effects(strip.chain, c.audio);
      strip.shape(c, this.put);
    }
    this.route(p, channels, worklet);
    for (const [id, c] of channels) {
      const strip = this.strips.get(id)!;
      this.put(strip.fader.gain, this.volumeOf(p, id, c, t));
      this.put(strip.pan.pan, levelAt(c, 'pan', t));
      // Uma trilha silenciada também cala o que ela mandava antes do volume.
      for (const s of sendsOf(p, id, c)) this.put(this.wires.get(`${id}>${s.to}`)!.gain, s.pre && this.quiet(p, id) ? 0 : s.level);
    }
  }

  private quiet(p: Project, id: string) {
    const track = p.tracks.find(x => x.id === id);
    return track ? !isHeard(p, track) : !!p.buses.find(b => b.id === id)?.muted;
  }
  private volumeOf(p: Project, id: string, c: Channel, t: number) { return this.quiet(p, id) ? 0 : levelAt(c, 'volume', t); }

  private route(p: Project, channels: [string, Channel][], worklet: boolean) {
    const plan = channels.map(([id, c]) => id === MASTER ? null : [id, outOf(p, id, c), sendsOf(p, id, c).map(s => [s.to, s.pre]), worklet ? duckerOf(p, id, c) : null]);
    const wanted = JSON.stringify(plan);
    if (wanted === this.routing) return;
    this.routing = wanted;
    for (const strip of this.strips.values()) { strip.pan.disconnect(); if (strip.meter) strip.pan.connect(strip.meter); strip.early.disconnect(); strip.early.connect(strip.fader); }
    for (const w of this.wires.values()) w.disconnect();
    this.wires.clear();
    this.strips.get(MASTER)!.pan.connect(this.output);
    for (const [id, c] of channels) {
      if (id === MASTER) continue;
      const strip = this.strips.get(id)!, duck = worklet ? duckerOf(p, id, c) : null;
      strip.setDuck(duck, duck ? this.strips.get(duck.by)! : null);
      strip.pan.connect(this.strips.get(outOf(p, id, c))!.chain.input);
      for (const s of sendsOf(p, id, c)) {
        const gain = new GainNode(this.ctx, { gain: 0 });
        (s.pre ? strip.early : strip.pan).connect(gain).connect(this.strips.get(s.to)!.chain.input);
        this.wires.set(`${id}>${s.to}`, gain);
      }
    }
  }

  /** Durante a reprodução: leva volume e posição gravados ao ponto atual. */
  follow(p: Project, t: number) {
    for (const [id, c] of [[MASTER, p.master], ...p.buses.map(b => [b.id, b]), ...p.tracks.map(x => [x.id, x])] as [string, Channel][]) {
      const strip = this.strips.get(id);
      if (!strip) continue;
      if (c.keys.volume) this.put(strip.fader.gain, this.volumeOf(p, id, c, t));
      if (c.keys.pan) this.put(strip.pan.pan, levelAt(c, 'pan', t));
    }
  }

  /** Na exportação: os mesmos movimentos, escritos de uma vez para o bloco inteiro. */
  automate(p: Project, from: number, seconds: number) {
    const points = Math.max(2, Math.ceil(seconds * CURVE_RATE)), curve = (f: (t: number) => number) => Float32Array.from({ length: points }, (_, i) => f(from + seconds * i / (points - 1)));
    for (const [id, c] of [[MASTER, p.master], ...p.buses.map(b => [b.id, b]), ...p.tracks.map(x => [x.id, x])] as [string, Channel][]) {
      const strip = this.strips.get(id);
      if (!strip) continue;
      if (c.keys.volume) strip.fader.gain.setValueCurveAtTime(curve(t => this.volumeOf(p, id, c, t)), 0, seconds);
      if (c.keys.pan) strip.pan.pan.setValueCurveAtTime(curve(t => levelAt(c, 'pan', t)), 0, seconds);
    }
  }

  close() { for (const s of this.strips.values()) s.close(); this.strips.clear(); }
}
