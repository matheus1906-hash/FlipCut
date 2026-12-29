import { gainAt, isActive, screensOf, spanSource, spansBetween, layersAt, visualsAt, type Layer, type Span } from '../core/plan';
import { FRAME_NUDGE, activeSide, clamp, isHeard, isTimed, projectDuration } from '../core/project';
import { Ahead } from './ahead';
import { DraftGovernor, QualityGovernor } from '../core/resources';
import type { Channel, Clip, Effect, Project, Side, Track } from '../core/types';
import { connectSound } from './audio';
import type { Library } from './library';
import type { Frame, Renderer } from './renderer';
import { attachScenes, scenesOf } from './scenes';
import { Chain, needsWorklet, prepareSound, tailOfAll } from './sound';

interface Voice {
  el: HTMLVideoElement; source: MediaElementAudioSourceNode; gain: GainNode; chain: Chain; bus: Bus; target: number;
  /** Tratamento de som atual e versão do projeto em que foi conferido. */
  sound: string; version: number;
  /** Até quando fica aberta depois de sair de cena, para os ecos terminarem. */
  tail: number; until: number;
}
/** Canal da mesa: efeitos, volume, posição e medidor. */
interface Bus { chain: Chain; gain: GainNode; pan: StereoPannerNode; meter: AnalyserNode; version: number }

const PRELOAD = 2; // segundos de antecedência para preparar o próximo clipe
const MAX_DRIFT = 0.2;
const MAX_RATE = 8;

const keyOf = ({ clip, media }: Pick<Span, 'clip' | 'media'>) => `${clip.id}:${clip.active}:${media!.id}`;
const soundOf = (s: Side) => JSON.stringify([s.voice, s.pan, s.eq]);
const MASTER = 'master';

/** Reprodução em tempo real para o preview. */
const READY_LINES = 720;

/** Milissegundos que a imagem anterior fica na tela enquanto a nova não chega. */
const PATIENCE = 1500;

export class Player {
  time = 0;
  /** 0 parado; negativo volta; acima de 1 acelera (J, K, L). */
  rate = 0;
  /** Editar com as cópias leves quando existirem. */
  useProxies = true;
  onFrame = () => {};
  onProblem: (e: unknown) => void = () => {};
  private scenes = '';
  private preparing = Promise.resolve();
  private audio = new AudioContext();
  private voices = new Map<string, Voice>();
  private anchor = { clock: 0, time: 0 };
  private queued = false;
  private live = false;
  /** O que está na tela, para não redesenhar uma imagem idêntica. */
  private shown = '';
  private draft = new DraftGovernor();
  private governor = new QualityGovernor(1);
  private fixedQuality: number | null = null;
  private lastFrame = -1;
  /** Desde quando a tela espera a imagem de um salto; 0 quando não espera. */
  private waitingSince = 0;
  private buses = new Map<string, Bus>();
  private version = 0;
  private workletReady = false;

  /** Quadros pesados deixados prontos na memória. */
  readonly ahead: Ahead;

  constructor(private renderer: Renderer, private lib: Library, private project: () => Project) {
    this.ahead = new Ahead(lib, project, () => this.time, () => this.playing);
  }

  /** O projeto mudou. `live`: no meio de um arraste, quando responder rápido vale mais que nitidez. */
  changed(live = false) { this.version++; this.live = live; this.fitAhead(); this.ahead.changed(); this.prepareScenes(this.project()); this.request(); }

  /** Volume de um canal agora, de 0 a 1 por lado; sem `id`, o do som final. */
  meter(id = MASTER): number {
    const bus = this.buses.get(id);
    if (!bus) return 0;
    const samples = new Float32Array(bus.meter.fftSize);
    bus.meter.getFloatTimeDomainData(samples);
    return samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  }
  /** Espectro do som final, em decibéis. */
  spectrum(id = MASTER): { bins: Float32Array; rate: number } | null {
    const bus = this.buses.get(id);
    if (!bus) return null;
    const bins = new Float32Array(bus.meter.frequencyBinCount);
    bus.meter.getFloatFrequencyData(bins);
    return { bins, rate: this.audio.sampleRate };
  }

  /** `quality` fixa a nitidez; null deixa o app ajustar, até `limit`. */
  setQuality(quality: number | null, limit: number) {
    this.fixedQuality = quality;
    this.governor.setLimit(limit);
    this.limit = quality ?? limit;
    this.fitAhead();
    this.refresh();
  }
  private limit = 1;
  /** Os quadros adiantados têm até 720 linhas: nítidos na janela e pequenos o bastante para caberem muitos segundos. */
  private fitAhead() {
    const { width, height } = this.project(), k = Math.min(this.limit, READY_LINES / Math.min(width, height));
    const size = (v: number) => Math.max(2, Math.round(v * k / 2) * 2);
    this.ahead.resize(size(width), size(height));
  }
  get quality() { return this.fixedQuality ?? this.governor.scale; }

  get playing() { return this.rate !== 0; }

  play(rate = 1) {
    const end = projectDuration(this.project());
    if (!end) return;
    if (rate > 0 && this.time >= end - 0.02) this.time = 0;
    void this.audio.resume();
    this.rate = clamp(rate, -MAX_RATE, MAX_RATE);
    this.reanchor();
  }

  /** L acelera para frente e J para trás, dobrando a cada toque. */
  shuttle(direction: 1 | -1) {
    this.play(this.rate * direction > 0 ? this.rate * 2 : direction);
  }

  pause() { this.rate = 0; this.lastFrame = -1; this.refresh(); this.ahead.moved(); }
  toggle() { if (this.playing) this.pause(); else this.play(); }

  seek(t: number) {
    this.time = clamp(t, 0, projectDuration(this.project()));
    this.reanchor();
    this.ahead.moved();
  }

  private reanchor() {
    this.anchor = { clock: performance.now(), time: this.time };
    this.request();
  }

  /** Pede um novo quadro mesmo que o projeto seja o mesmo: chegou imagem, mudou a nitidez, ligou a comparação. */
  refresh() { this.shown = ''; this.request(); }

  /** Várias chamadas no mesmo instante viram uma só. */
  private request() {
    if (this.queued || this.gone) return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      if (this.gone) return;
      this.frame();
      if (this.playing) this.request();
    });
  }

  private frame() {
    const p = this.project();
    const end = projectDuration(p);
    if (this.playing) {
      this.time = this.anchor.time + (performance.now() - this.anchor.clock) / 1000 * this.rate;
      if (this.time >= end || this.time <= 0 && this.rate < 0) this.rate = 0;
    }
    this.time = clamp(this.time, 0, end);
    // No fim exato não há clipe: mostra o último quadro em vez de tela preta.
    const shown = end && this.time >= end ? end - 0.001 : this.time;
    this.sync(p, shown);
    if (this.playing) this.playFrame(p, shown); else this.drawStill(p, shown);
    this.onFrame();
  }

  /** Durante a reprodução, desenha só quadros novos e nunca acumula trabalho na placa de vídeo. */
  private playFrame(p: Project, t: number) {
    const index = Math.floor(t * p.fps + 1e-6);
    if (index === this.lastFrame || this.renderer.busy) return;
    const skipped = this.lastFrame >= 0 && index > this.lastFrame ? index - this.lastFrame : 1;
    const start = performance.now();
    const ready = this.renderer.comparing ? null : this.ahead.frame(index);
    if (ready) { this.renderer.showReady(ready); this.shown = ''; this.lastFrame = index; return; }
    if (this.waiting(p, t)) return;
    this.draw(p, t);
    this.lastFrame = index;
    const budget = 1000 / p.fps;
    // Quadros pulados também são sinal de falta de fôlego, mesmo que este tenha sido rápido.
    if (this.fixedQuality === null) this.governor.report(Math.max(performance.now() - start, skipped > 1 && this.rate === 1 ? budget * skipped : 0), budget);
  }

  /** Parado: só desenha se a imagem mudou, e nunca enfileira na placa de vídeo mais do que ela dá conta. */
  private drawStill(p: Project, t: number) {
    const scale = this.live ? this.draft.scale : 1;
    const wanted = JSON.stringify([p.width, p.height, scale, visualsAt(p, t)]);
    if (wanted === this.shown) return;
    if (this.renderer.busy || this.waiting(p, t)) { this.request(); return; }
    this.draft.report(this.live, performance.now());
    this.shown = wanted;
    this.draw(p, t, scale);
  }

  /** Depois de um salto o vídeo leva um instante para chegar: até lá fica a imagem anterior, em vez de piscar em preto. */
  private waiting(p: Project, t: number) {
    const late = layersAt(p, t).some(l => { const el = l.media && this.voices.get(keyOf(l))?.el; return el && l.media!.kind === 'video' && !el.error && el.readyState < 2; });
    if (!late) { this.waitingSince = 0; return false; }
    this.waitingSince ||= performance.now();
    return performance.now() - this.waitingSince < PATIENCE;
  }

  private draw(p: Project, t: number, scale = 1) {
    if (this.playing) this.shown = '';
    const size = (v: number) => Math.max(2, Math.round(v * this.quality * scale));
    this.renderer.render(p, t, l => this.frameOf(l), size(p.width), size(p.height));
  }

  private frameOf(layer: Layer): Frame | null {
    const image = this.lib.images.get(layer.media!.id);
    if (image) return { image, width: image.width, height: image.height, still: true };
    const el = this.voices.get(keyOf(layer))?.el;
    return el && el.readyState >= 2 ? { image: el, width: el.videoWidth, height: el.videoHeight } : null;
  }

  /** Imagem original do clipe no cursor, sem efeitos. */
  sourceOf(clip: Clip): CanvasImageSource | null {
    const id = activeSide(clip).mediaId;
    if (!id) return null;
    const el = this.voices.get(`${clip.id}:${clip.active}:${id}`)?.el;
    return this.lib.images.get(id) ?? (el && el.readyState >= 2 ? el : null);
  }

  /** Prepara as cenas 3D do projeto. Só carrega o motor 3D quando alguma existe. */
  private prepareScenes(p: Project) {
    const wanted = JSON.stringify(scenesOf(p));
    if (wanted === this.scenes || wanted === '[]' && !this.scenes) return;
    this.scenes = wanted;
    this.preparing = this.preparing.then(() => attachScenes(this.renderer, p, id => this.lib.files.get(id) ?? null)).then(() => this.refresh(), e => { console.error('Cena 3D', e); this.onProblem(e); });
  }

  private sync(p: Project, t: number) {
    const used = new Set<string>(), now = performance.now();
    const master = this.bus(MASTER, p.master, null, true);
    for (const track of p.tracks) {
      const bus = this.bus(track.id, track, master, isHeard(p, track));
      const spans = spansBetween(p, track, t, t + PRELOAD);
      if (track.kind !== 'audio') for (const { side, clip } of spans) this.renderer.warm(side.effects.filter(e => e.on).map(e => e.type), clip.transition?.type);
      for (const span of [...spans, ...spans.flatMap(x => screensOf(p, x))]) {
        if (!span.media || !isTimed(span.media)) continue;
        const url = (this.useProxies && this.lib.proxies.urls.get(span.media.id)) || this.lib.urls.get(span.media.id);
        if (!url) continue;
        const key = keyOf(span);
        used.add(key);
        let voice = this.voices.get(key);
        // A cópia leve ficou pronta: troca assim que a reprodução parar.
        if (voice && voice.el.src !== url && !this.playing) { this.close(key, voice); voice = undefined; }
        voice ??= this.open(key, url, bus);
        if (voice.version !== this.version || voice.bus !== bus) this.shape(voice, span.side, bus);
        voice.until = this.playing ? now + voice.tail * 1000 : 0;
        this.drive(voice, track, span, t);
      }
    }
    for (const [key, voice] of this.voices) if (!used.has(key)) {
      if (this.playing && now < voice.until) { voice.gain.gain.value = 0; if (!voice.el.paused) voice.el.pause(); } else this.close(key, voice);
    }
    for (const [id, bus] of this.buses) if (id !== MASTER && !p.tracks.some(x => x.id === id)) { bus.chain.close(); bus.meter.disconnect(); this.buses.delete(id); }
  }

  /** Leva o elemento de mídia ao ponto certo, tocando ou parado. */
  private drive(v: Voice, track: Track, span: Span, t: number) {
    const active = isActive(span, t);
    const wanted = active ? spanSource(span, t) : span.side.in;
    v.gain.gain.value = active ? gainAt(track, span, t) : 0;
    if (active && this.rate > 0) {
      v.el.playbackRate = clamp(span.side.speed * this.rate, 0.0625, 16);
      if (!v.el.seeking && Math.abs(v.el.currentTime - wanted) > MAX_DRIFT * this.rate) v.el.currentTime = wanted;
      if (v.el.paused && !v.el.ended) v.el.play().catch(() => {}); // interrompido por uma pausa logo em seguida
      v.target = NaN;
      return;
    }
    if (!v.el.paused) v.el.pause();
    // Espera a busca anterior terminar, para arrastar o cursor sem travar.
    if (!v.el.seeking && v.target !== wanted) { v.target = wanted; v.el.currentTime = wanted + FRAME_NUDGE; }
  }

  private bus(id: string, channel: Channel, to: Bus | null, heard: boolean): Bus {
    let bus = this.buses.get(id);
    if (!bus) {
      const chain = new Chain(this.audio), gain = new GainNode(this.audio), pan = new StereoPannerNode(this.audio), meter = new AnalyserNode(this.audio, { fftSize: 2048, smoothingTimeConstant: 0.75 });
      chain.output.connect(gain).connect(pan).connect(meter).connect(to ? to.chain.input : this.audio.destination);
      bus = { chain, gain, pan, meter, version: -1 };
      this.buses.set(id, bus);
    }
    if (bus.version !== this.version) {
      bus.version = this.version;
      bus.gain.gain.setTargetAtTime(heard ? channel.volume : 0, this.audio.currentTime, 0.015);
      bus.pan.pan.setTargetAtTime(channel.pan, this.audio.currentTime, 0.015);
      this.setEffects(bus.chain, channel.audio);
    }
    return bus;
  }

  private setEffects(chain: Chain, effects: Effect[]) {
    if (needsWorklet(effects) && !this.workletReady) {
      // Só na primeira vez que um efeito precisa: até lá toca sem ele.
      void prepareSound(this.audio).then(() => { if (!this.workletReady) { this.workletReady = true; this.changed(); } }, e => this.onProblem(e));
      return;
    }
    chain.set(effects);
  }

  private open(key: string, url: string, bus: Bus): Voice {
    const el = document.createElement('video');
    el.preload = 'auto'; el.playsInline = true; el.preservesPitch = false;
    el.onseeked = el.onloadeddata = () => this.refresh();
    el.src = url;
    const source = this.audio.createMediaElementSource(el);
    const gain = new GainNode(this.audio, { gain: 0 }), chain = new Chain(this.audio);
    source.connect(gain).connect(chain.input);
    chain.output.connect(bus.chain.input);
    const voice: Voice = { sound: '', version: -1, el, source, gain, chain, bus, target: NaN, tail: 0, until: 0 };
    this.voices.set(key, voice);
    return voice;
  }

  /** Refaz o caminho do som só no que mudou. */
  private shape(v: Voice, side: Side, bus: Bus) {
    v.version = this.version;
    v.tail = tailOfAll(side.audio);
    this.setEffects(v.chain, side.audio);
    if (v.bus !== bus) {
      v.bus = bus;
      v.chain.output.disconnect();
      v.chain.output.connect(bus.chain.input);
    }
    const sound = soundOf(side);
    if (v.sound === sound) return;
    v.sound = sound;
    v.gain.disconnect();
    connectSound(this.audio, v.gain, v.chain.input, side);
  }

  /** Fim do uso: solta vídeos, som e processos. */
  dispose() {
    this.rate = 0;
    this.gone = true;
    this.ahead.pause();
    for (const [key, voice] of this.voices) this.close(key, voice);
    for (const bus of this.buses.values()) bus.chain.close();
    this.buses.clear();
    void this.audio.close();
  }
  private gone = false;

  private close(key: string, v: Voice) {
    v.el.onseeked = v.el.onloadeddata = null;
    v.el.pause();
    v.el.removeAttribute('src');
    v.el.load();
    v.source.disconnect(); v.gain.disconnect();
    v.chain.close();
    this.voices.delete(key);
  }
}
