import { gainAt, isActive, spanSource, spansOf, type Layer, type Span } from '../core/plan';
import { FRAME_NUDGE, clamp, isTimed, projectDuration } from '../core/project';
import type { Project, Track } from '../core/types';
import { connectVoice } from './audio';
import type { Library } from './library';
import type { Frame, Renderer } from './renderer';

interface Voice { el: HTMLVideoElement; source: MediaElementAudioSourceNode; gain: GainNode; output: GainNode; target: number }

const PRELOAD = 2; // segundos de antecedência para preparar o próximo clipe
const MAX_DRIFT = 0.2;
const MAX_RATE = 8;

const keyOf = ({ clip, side, media }: Pick<Span, 'clip' | 'side' | 'media'>) =>
  `${clip.id}:${clip.active}:${media!.id}:${side.voice}`;

/** Reprodução em tempo real para o preview. */
export class Player {
  time = 0;
  /** 0 parado; negativo volta; acima de 1 acelera (J, K, L). */
  rate = 0;
  /** Resolução do preview em relação ao projeto; menor é mais leve. */
  quality = 0.5;
  onFrame = () => {};
  private audio = new AudioContext();
  private voices = new Map<string, Voice>();
  private anchor = { clock: 0, time: 0 };
  private queued = false;

  constructor(private renderer: Renderer, private lib: Library, private project: () => Project) {}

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

  pause() { this.rate = 0; this.refresh(); }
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
    const size = (v: number) => Math.max(2, Math.round(v * this.quality));
    this.renderer.render(p, shown, l => this.frameOf(l), size(p.width), size(p.height));
    this.onFrame();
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
    for (const track of p.tracks) for (const span of spansOf(p, track)) {
      if (span.clip.start > t + PRELOAD || span.end + span.tail <= t || !span.media || !isTimed(span.media)) continue;
      const url = this.lib.urls.get(span.media.id);
      if (!url) continue;
      const key = keyOf(span);
      used.add(key);
      this.drive(this.voices.get(key) ?? this.open(key, url, span.side.voice), track, span, t);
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

  private open(key: string, url: string, enhance: boolean): Voice {
    const el = document.createElement('video');
    el.preload = 'auto'; el.playsInline = true; el.preservesPitch = false;
    el.onseeked = el.onloadeddata = () => this.refresh();
    el.src = url;
    const source = this.audio.createMediaElementSource(el);
    const gain = this.audio.createGain(), output = this.audio.createGain();
    source.connect(gain);
    connectVoice(this.audio, gain, output, enhance);
    output.connect(this.audio.destination);
    const voice = { el, source, gain, output, target: NaN };
    this.voices.set(key, voice);
    return voice;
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
