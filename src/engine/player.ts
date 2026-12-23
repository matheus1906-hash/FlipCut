import { gainAt, isActive, spanSource, spansBetween, type Layer, type Span } from '../core/plan';
import { FRAME_NUDGE, clamp, isTimed, projectDuration } from '../core/project';
import { QualityGovernor } from '../core/resources';
import type { Project, Track } from '../core/types';
import { connectSound, isPlainSound, type SoundSettings } from './audio';
import type { Library } from './library';
import type { Frame, Renderer } from './renderer';

/** `sound` identifica o tratamento de som atual. */
interface Voice { sound: string; el: HTMLVideoElement; source: MediaElementAudioSourceNode; gain: GainNode; output: GainNode; target: number }

const PRELOAD = 2; // segundos de antecedência para preparar o próximo clipe
const MAX_DRIFT = 0.2;
const MAX_RATE = 8;

const keyOf = ({ clip, media }: Pick<Span, 'clip' | 'media'>) => `${clip.id}:${clip.active}:${media!.id}`;
const soundOf = (s: SoundSettings) => isPlainSound(s) ? '' : JSON.stringify([s.voice, s.pan, s.eq]);

/** Reprodução em tempo real para o preview. */
export class Player {
  time = 0;
  /** 0 parado; negativo volta; acima de 1 acelera (J, K, L). */
  rate = 0;
  /** Editar com as cópias leves quando existirem. */
  useProxies = true;
  onFrame = () => {};
  private audio = new AudioContext();
  private voices = new Map<string, Voice>();
  private anchor = { clock: 0, time: 0 };
  private queued = false;
  private governor = new QualityGovernor(1);
  private fixedQuality: number | null = null;
  private lastFrame = -1;

  constructor(private renderer: Renderer, private lib: Library, private project: () => Project) {}

  /** `quality` fixa a nitidez; null deixa o app ajustar, até `limit`. */
  setQuality(quality: number | null, limit: number) {
    this.fixedQuality = quality;
    this.governor.setLimit(limit);
    this.refresh();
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

  pause() { this.rate = 0; this.lastFrame = -1; this.refresh(); }
  toggle() { if (this.playing) this.pause(); else this.play(); }

  seek(t: number) {
    this.time = clamp(t, 0, projectDuration(this.project()));
    this.reanchor();
  }

  private reanchor() {
    this.anchor = { clock: performance.now(), time: this.time };
    this.refresh();
  }

  /** Pede um novo quadro; várias chamadas no mesmo instante viram uma só. */
  refresh() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      this.frame();
      if (this.playing) this.refresh();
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
    if (this.playing) this.playFrame(p, shown); else this.draw(p, shown);
    this.onFrame();
  }

  /** Durante a reprodução, desenha só quadros novos e nunca acumula trabalho na placa de vídeo. */
  private playFrame(p: Project, t: number) {
    const index = Math.floor(t * p.fps + 1e-6);
    if (index === this.lastFrame || this.renderer.busy) return;
    const skipped = this.lastFrame >= 0 && index > this.lastFrame ? index - this.lastFrame : 1;
    const start = performance.now();
    this.draw(p, t);
    this.lastFrame = index;
    const budget = 1000 / p.fps;
    // Quadros pulados também são sinal de falta de fôlego, mesmo que este tenha sido rápido.
    if (this.fixedQuality === null) this.governor.report(Math.max(performance.now() - start, skipped > 1 && this.rate === 1 ? budget * skipped : 0), budget);
  }

  private draw(p: Project, t: number) {
    const size = (v: number) => Math.max(2, Math.round(v * this.quality));
    this.renderer.render(p, t, l => this.frameOf(l), size(p.width), size(p.height));
  }

  private frameOf(layer: Layer): Frame | null {
    const media = layer.media!;
    if (media.kind === 'image') {
      const image = this.lib.images.get(media.id);
      return image ? { image, width: image.width, height: image.height } : null;
    }
    const el = this.voices.get(keyOf(layer))?.el;
    return el && el.readyState >= 2 ? { image: el, width: el.videoWidth, height: el.videoHeight } : null;
  }

  private sync(p: Project, t: number) {
    const used = new Set<string>();
    for (const track of p.tracks) for (const span of spansBetween(p, track, t, t + PRELOAD)) {
      if (!span.media || !isTimed(span.media)) continue;
      const url = (this.useProxies && this.lib.proxies.urls.get(span.media.id)) || this.lib.urls.get(span.media.id);
      if (!url) continue;
      const key = keyOf(span);
      used.add(key);
      let voice = this.voices.get(key);
      // A cópia leve ficou pronta: troca assim que a reprodução parar.
      if (voice && voice.el.src !== url && !this.playing) { this.close(key, voice); voice = undefined; }
      voice ??= this.open(key, url);
      this.shape(voice, span.side);
      this.drive(voice, track, span, t);
    }
    for (const [key, voice] of this.voices) if (!used.has(key)) this.close(key, voice);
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

  private open(key: string, url: string): Voice {
    const el = document.createElement('video');
    el.preload = 'auto'; el.playsInline = true; el.preservesPitch = false;
    el.onseeked = el.onloadeddata = () => this.refresh();
    el.src = url;
    const source = this.audio.createMediaElementSource(el);
    const gain = this.audio.createGain(), output = this.audio.createGain();
    source.connect(gain).connect(output).connect(this.audio.destination);
    const voice = { sound: '', el, source, gain, output, target: NaN };
    this.voices.set(key, voice);
    return voice;
  }

  /** Refaz o caminho do som quando equalizador, voz ou posição mudam. */
  private shape(v: Voice, side: SoundSettings) {
    const sound = soundOf(side);
    if (v.sound === sound) return;
    v.sound = sound;
    v.gain.disconnect();
    connectSound(this.audio, v.gain, v.output, side);
  }

  private close(key: string, v: Voice) {
    v.el.onseeked = v.el.onloadeddata = null;
    v.el.pause();
    v.el.removeAttribute('src');
    v.el.load();
    for (const node of [v.source, v.gain, v.output]) node.disconnect();
    this.voices.delete(key);
  }
}
