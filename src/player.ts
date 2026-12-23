import { FRAME_NUDGE, TRACKS, activeSide, clipEnd, mediaOf, projectDuration, sourceTime, type Project } from './model';
import type { Library } from './library';
import { Renderer, type FrameProvider } from './renderer';

interface Voice { el: HTMLVideoElement; gain: GainNode; node: MediaElementAudioSourceNode; target: number }

const PRELOAD = 2; // segundos de antecedência para preparar o próximo clipe

/** Reprodução em tempo real para o preview. */
export class Player {
  time = 0;
  playing = false;
  onTick = () => {};
  private audio = new AudioContext();
  private voices = new Map<string, Voice>();
  private anchor = { clock: 0, time: 0 };
  private queued = false;

  constructor(private renderer: Renderer, private lib: Library, private project: () => Project) {}

  play() {
    const end = projectDuration(this.project());
    if (this.playing || !end) return;
    if (this.time >= end - 0.02) this.time = 0;
    void this.audio.resume();
    this.playing = true;
    this.anchor = { clock: performance.now(), time: this.time };
    this.refresh();
  }

  pause() {
    this.playing = false;
    this.refresh();
  }

  seek(t: number) {
    this.time = Math.max(0, Math.min(t, projectDuration(this.project())));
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
    if (this.playing) this.time = this.anchor.time + (performance.now() - this.anchor.clock) / 1000;
    if (this.time >= end) { this.time = end; this.playing = false; }
    this.sync(p);
    // No fim exato não há clipe: mostra o último quadro em vez de tela preta.
    this.renderer.render(p, this.viewTime(end), this.frameOf);
    this.onTick();
  }

  private viewTime(end: number) { return end && this.time >= end ? end - 0.001 : this.time; }

  private key = (clipId: string, active: number, mediaId: string) => `${clipId}:${active}:${mediaId}`;

  private frameOf: FrameProvider = (clip, _side, media) => {
    if (media.kind === 'image') {
      const image = this.lib.images.get(media.id);
      return image ? { image, width: image.width, height: image.height } : null;
    }
    const el = this.voices.get(this.key(clip.id, clip.active, media.id))?.el;
    return el && el.readyState >= 2 ? { image: el, width: el.videoWidth, height: el.videoHeight } : null;
  };

  private sync(p: Project) {
    const t = this.viewTime(projectDuration(p));
    const used = new Set<string>();
    for (const track of TRACKS) for (const clip of p.tracks[track]) {
      if (clip.start > t + PRELOAD || clipEnd(clip) <= t) continue;
      const side = activeSide(clip);
      const media = mediaOf(p, side);
      const url = media && this.lib.urls.get(media.id);
      if (!media || media.kind === 'image' || !url) continue;
      const key = this.key(clip.id, clip.active, media.id);
      used.add(key);
      const v = this.voices.get(key) ?? this.open(key, url);
      const live = clip.start <= t;
      const want = live ? sourceTime(clip, t) : side.in;
      v.gain.gain.value = live ? side.volume : 0;
      v.el.playbackRate = side.speed;
      if (live && this.playing) {
        if (!v.el.seeking && Math.abs(v.el.currentTime - want) > 0.2) v.el.currentTime = want;
        if (v.el.paused && !v.el.ended) v.el.play().catch(() => {});
        v.target = NaN;
      } else {
        if (!v.el.paused) v.el.pause();
        // Espera a busca anterior terminar, para arrastar o cursor sem travar.
        if (!v.el.seeking && v.target !== want) { v.target = want; v.el.currentTime = want + FRAME_NUDGE; }
      }
    }
    for (const [key, v] of this.voices) if (!used.has(key)) {
      v.el.pause();
      v.el.removeAttribute('src');
      v.el.load();
      v.node.disconnect(); v.gain.disconnect();
      this.voices.delete(key);
    }
  }

  private open(key: string, url: string): Voice {
    const el = document.createElement('video');
    el.preload = 'auto'; el.playsInline = true; el.preservesPitch = false;
    el.onseeked = el.onloadeddata = () => this.refresh();
    el.src = url;
    const node = this.audio.createMediaElementSource(el);
    const gain = this.audio.createGain();
    node.connect(gain).connect(this.audio.destination);
    const v = { el, gain, node, target: NaN };
    this.voices.set(key, v);
    return v;
  }
}
