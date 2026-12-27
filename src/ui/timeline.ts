import { effectById } from '../core/catalog/effects';
import { isGraphic } from './effects-page';
import * as edit from '../core/edit';
import { activeSide, canPlace, clamp, clipEnd, findClip, isTimed, makeClip, makeSide, mediaOf, projectDuration } from '../core/project';
import { LEVELS_PER_SECOND } from '../core/silence';
import type { Store } from '../core/store';
import type { Clip, Side, Track } from '../core/types';
import type { Library } from '../engine/library';
import { tr } from '../i18n';
import { $, h, trackPointer } from './dom';
import { ITEM_DRAG } from './gallery';
import { icon } from './icons';

export const MEDIA_DRAG = 'application/x-flipcut-media';
const SNAP_PX = 8;
const DRAG_START_PX = 4;
const MAX_WAVE_PX = 8000;
/** Quanto além da área visível fica pronto, em telas. */
const MARGIN = 1;
/** Clipes separados por menos que isto estão emendados. */
const JOINED = 0.05;
/** Menor largura de clipe, em pixels, para o botão do corte não cobrir os vizinhos. */
const CUT_ROOM = 26;
const RULER_STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800];

/** Os nomes padrão são guardados em português e mostrados no idioma da pessoa. */
export const trackName = (t: Track) => t.name.replace(/^(Principal|Vídeo|Áudio|Legendas)/, word => tr(word));

interface Hooks { cut(before: string, after: string): void; drop(item: string, target: { clip: string | null; time: number; track: string }): void; time(): number; seek(t: number): void; select(id: string | null): void; selected(): string | null }

export class Timeline {
  zoom = 50; // pixels por segundo
  private scroll = $('#scroll');
  private content = $('#content');
  private ruler = $('#ruler');
  private lanes = $('#lanes');
  private playhead = $('#playhead');
  /** Desenha ondas só dos clipes visíveis: projetos longos continuam leves. */
  private waves = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) { this.waves.unobserve(e.target); this.drawWave(e.target as HTMLCanvasElement); }
  }, { root: this.scroll, rootMargin: '200px' });

  /** Trecho desenhado, em pixels. Só ele tem elementos na tela. */
  private drawn = { from: 0, to: 0 };
  /** Elementos já montados: só o clipe que mudou é refeito. */
  private kept = new Map<string, { key: string; el: HTMLElement }>();
  private queued = false;
  private dragging = false;

  constructor(private store: Store, private lib: Library, private hooks: Hooks) {
    this.ruler.onpointerdown = e => {
      const go = (ev: PointerEvent) => hooks.seek(this.timeAt(ev.clientX));
      go(e);
      trackPointer(go);
    };
    this.scroll.addEventListener('wheel', e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      this.setZoom(this.zoom * Math.exp(-e.deltaY / 300));
    }, { passive: false });
    this.scroll.addEventListener('scroll', () => {
      const { scrollLeft, clientWidth } = this.scroll;
      const outside = scrollLeft < this.drawn.from && this.drawn.from > 0 || scrollLeft + clientWidth > this.drawn.to;
      if (outside && !this.dragging) this.render();
    });
    new ResizeObserver(() => this.render()).observe(this.scroll);
  }

  /** Aproxima ou afasta até o projeto caber na tela. */
  fit() { this.setZoom((this.scroll.clientWidth - this.ruler.offsetLeft - 24) / Math.max(1, projectDuration(this.store.project))); this.scroll.scrollLeft = 0; }

  /** Refaz tudo: os textos mudaram de idioma. */
  forget() { this.kept.clear(); this.ruled = ''; }

  setZoom(z: number) {
    const keep = this.hooks.time() * this.zoom - this.scroll.scrollLeft;
    this.zoom = clamp(z, 2, 600);
    this.render();
    this.scroll.scrollLeft = this.hooks.time() * this.zoom - keep;
  }

  /** Durante um arraste chegam muitos movimentos por quadro: desenha uma vez só. */
  private renderSoon() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; this.render(); });
  }

  render() {
    const { scrollLeft, clientWidth } = this.scroll;
    this.drawn = { from: Math.max(0, scrollLeft - clientWidth * MARGIN), to: scrollLeft + clientWidth * (1 + MARGIN) };
    this.lanes.replaceChildren(...this.store.project.tracks.flatMap(t => [this.header(t), this.lane(t)]));
    for (const id of this.kept.keys()) if (!this.seen.has(id)) this.kept.delete(id);
    this.seen.clear();
    this.renderRuler();
    this.tick(false);
  }
  private seen = new Set<string>();
  private ruled = '';

  tick(follow: boolean) {
    const x = this.hooks.time() * this.zoom;
    this.playhead.style.transform = `translateX(${x}px)`;
    if (!follow) return; // medir a tela obrigaria o navegador a recalcular tudo a cada quadro
    const view = this.scroll.clientWidth - this.ruler.offsetLeft;
    if ( (x < this.scroll.scrollLeft || x > this.scroll.scrollLeft + view - 40)) this.scroll.scrollLeft = x - 80;
  }

  /** Gira o clipe na linha do tempo, revelando o outro lado. */
  animateFlip(id: string) {
    this.lanes.querySelector(`[data-id="${CSS.escape(id)}"]`)?.classList.add('flipping');
  }

  private timeAt(clientX: number) {
    return Math.max(0, (clientX - this.ruler.getBoundingClientRect().left) / this.zoom);
  }

  private renderRuler() {
    const width = Math.max(this.scroll.clientWidth - this.ruler.offsetLeft, (projectDuration(this.store.project) + 5) * this.zoom);
    this.content.style.setProperty('--width', `${width}px`);
    const last = Math.min(width, this.drawn.to), key = JSON.stringify([this.zoom, this.drawn.from, last, this.store.project.markers]);
    if (key === this.ruled) return;
    this.ruled = key;
    const step = RULER_STEPS.find(s => s * this.zoom >= 64) ?? 3600;
    const marks: Node[] = [];
    for (let t = Math.floor(this.drawn.from / this.zoom / step) * step; t * this.zoom < last; t += step) {
      const label = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}${t % 1 ? ',5' : ''}`;
      marks.push(h('span', { style: `left:${t * this.zoom}px` }, label));
    }
    for (const t of this.store.project.markers) marks.push(h('i', { style: `left:${t * this.zoom}px`, title: tr('Marcador') }));
    this.ruler.replaceChildren(...marks);
    this.renderReady();
  }

  /** Faixa na régua: trechos que já estão prontos na memória. */
  showReady(ranges: [number, number][]) { this.ready = ranges; this.renderReady(); }
  private ready: [number, number][] = [];
  private renderReady() {
    this.ruler.querySelectorAll('b').forEach(b => b.remove());
    this.ruler.append(...this.ready.map(([a, b]) => h('b', { style: `left:${a * this.zoom}px;width:${(b - a) * this.zoom}px` })));
  }

  private header(t: Track) {
    const toggle = (on: boolean, off: 'mute' | 'hidden', normal: 'sound' | 'eye', label: string, change: (x: Track) => void) =>
      h('button', { className: 'icon', title: tr(label), 'aria-label': `${tr(label)}: ${trackName(t)}`, 'aria-pressed': on,
        onclick: () => this.store.update(p => change(p.tracks.find(x => x.id === t.id)!)) }, icon(on ? off : normal));
    const buttons = [toggle(t.muted, 'mute', 'sound', 'Silenciar', x => { x.muted = !x.muted; })];
    if (t.kind !== 'audio') buttons.unshift(toggle(t.hidden, 'hidden', 'eye', 'Ocultar', x => { x.hidden = !x.hidden; }));
    if (t.kind !== 'main' && !t.clips.length) {
      buttons.push(h('button', { className: 'icon', title: tr('Apagar trilha'), 'aria-label': `${tr('Apagar trilha')} ${trackName(t)}`,
        onclick: () => this.store.update(p => edit.removeTrack(p, t.id)) }, icon('trash')));
    }
    return h('div', { className: `track-head ${t.kind}` }, h('span', { className: 'badge' }, this.badge(t)), h('span', { title: trackName(t) }, trackName(t)), ...buttons);
  }

  /** V1, V2… de baixo para cima e A1, A2… de cima para baixo, como em toda ilha de edição. */
  private badge(t: Track) {
    const same = this.store.project.tracks.filter(x => (x.kind === 'audio') === (t.kind === 'audio')), at = same.indexOf(t);
    return t.kind === 'audio' ? `A${at + 1}` : `V${same.length - at}`;
  }

  private lane(t: Track) {
    const lane = h('div', { className: `lane ${t.kind}${t.muted && t.kind === 'audio' || t.hidden ? ' off' : ''}`, 'data-track': t.id },
      ...t.clips.filter(c => this.isDrawn(c)).map(c => this.clip(c, t)), ...this.cuts(t));
    lane.onpointerdown = e => {
      if (e.target !== lane) return;
      this.hooks.select(null);
      this.hooks.seek(this.timeAt(e.clientX));
    };
    lane.ondragover = e => {
      const item = e.dataTransfer?.types.includes(ITEM_DRAG);
      if (!item && !e.dataTransfer?.types.includes(MEDIA_DRAG)) return;
      e.preventDefault();
      lane.classList.add('over');
      const under = item ? (e.target as HTMLElement).closest('.clip') : null;
      for (const el of lane.querySelectorAll('.clip.target')) if (el !== under) el.classList.remove('target');
      under?.classList.add('target');
    };
    const leave = () => { lane.classList.remove('over'); for (const el of lane.querySelectorAll('.clip.target')) el.classList.remove('target'); };
    lane.ondragleave = leave;
    lane.ondrop = e => {
      leave();
      const item = e.dataTransfer?.getData(ITEM_DRAG);
      if (item) { e.preventDefault(); this.hooks.drop(item, { clip: (e.target as HTMLElement).closest<HTMLElement>('.clip')?.dataset.id ?? null, time: this.timeAt(e.clientX), track: t.id }); return; }
      const media = this.store.project.media.find(m => m.id === e.dataTransfer?.getData(MEDIA_DRAG));
      if (!media) return;
      e.preventDefault();
      const clip = makeClip(makeSide(media), { linked: media.kind !== 'audio' });
      const { project } = this.store;
      const target = canPlace(project, clip.sides[0], t) ? t : project.tracks.find(x => canPlace(project, clip.sides[0], x));
      if (!target) return;
      this.store.update(p => edit.insertClip(p, target.id, clip, this.timeAt(e.clientX)));
      this.hooks.select(clip.id);
    };
    return lane;
  }

  /** Um botão em cada emenda: transição, efeito ou som entre as duas cenas. */
  private cuts({ kind, clips }: Track) {
    if (kind === 'audio') return [];
    return clips.flatMap((next, i) => {
      const before = clips[i - 1];
      const joined = before && Math.abs(next.start - clipEnd(before)) < JOINED && this.isDrawn(next);
      if (!joined || Math.min(activeSide(before).duration, activeSide(next).duration) * this.zoom < CUT_ROOM) return [];
      const label = tr(next.transition ? 'Mudar a transição deste corte' : 'Adicionar transição ou efeito neste corte');
      return [h('button', { className: `cut${next.transition ? ' used' : ''}`, 'data-cut': next.id, title: label, 'aria-label': label, style: `left:${next.start * this.zoom - 1}px`,
        onclick: () => this.hooks.cut(before.id, next.id) }, icon(next.transition ? 'transition' : 'plus'))];
    });
  }

  private isDrawn(c: Clip) {
    return c.id === this.hooks.selected() || c.start * this.zoom <= this.drawn.to && clipEnd(c) * this.zoom >= this.drawn.from;
  }

  private clip(c: Clip, track: Track) {
    const side = activeSide(c);
    const media = mediaOf(this.store.project, side);
    const name = side.adjust ? tr('Camada de ajuste') : side.scene ? side.scene.solids.find(x => x.text)?.text || tr('Cena 3D') : media?.name ?? (side.text.replace(/\n/g, ' ') || (isGraphic(side) ? tr(effectById(side.effects[0].type)!.label) : tr('Título')));
    const kind = side.adjust ? 'adjust' : side.scene ? 'scene' : media?.kind ?? 'text';
    const selected = c.id === this.hooks.selected(), wavy = !!media?.hasAudio && this.lib.levels.has(media.id);
    const key = JSON.stringify([name, kind, c.active, !!c.sides[1], selected, c.start, side.duration, this.zoom, track.kind, wavy, side.in, side.speed, side.mediaId, c.transition?.duration, side.keys, side.effects.length + side.audio.length]);
    this.seen.add(c.id);
    const old = this.kept.get(c.id);
    if (old?.key === key && !old.el.classList.contains('dragging')) {
      const wave = old.el.querySelector<HTMLElement>('.wave:not([data-drawn])');
      if (wave) this.waves.observe(wave);
      return old.el;
    }
    const el = h('div', {
      className: ['clip', kind, c.active ? 'b' : 'a', c.sides[1] ? 'two' : '', selected ? 'selected' : ''].join(' '),
      title: name, 'data-id': c.id, style: `left:${c.start * this.zoom}px;width:${Math.max(4, side.duration * this.zoom - 2)}px`,
    }, h('span', { className: 'label' }, name));
    if (media?.thumb && track.kind !== 'audio') el.style.backgroundImage = `url(${media.thumb})`;
    if (side.effects.length + side.audio.length) el.append(h('span', { className: 'fx' }, `fx ${side.effects.length + side.audio.length}`));
    if (wavy) {
      const wave = h('canvas', { className: 'wave', 'data-clip': c.id });
      el.append(wave);
      this.waves.observe(wave);
    }
    if (c.transition) el.append(h('span', { className: 'transition', style: `width:${c.transition.duration * this.zoom}px` }));
    el.append(...this.keyMarks(side), h('span', { className: 'edge start' }), h('span', { className: 'edge end' }));
    el.onpointerdown = e => { const now = findClip(this.store.project, c.id); if (now) this.grab(e, now.clip, now.track); };
    this.kept.set(c.id, { key, el });
    return el;
  }

  private keyMarks(s: Side) {
    const times = new Set(Object.values(s.keys).flat().map(k => k.t).filter(t => t >= 0 && t <= s.duration));
    return [...times].map(t => h('span', { className: 'keymark', style: `left:${t * this.zoom}px` }));
  }

  private drawWave(canvas: HTMLCanvasElement) {
    const found = findClip(this.store.project, canvas.dataset.clip!);
    if (!found) return;
    const side = activeSide(found.clip);
    const levels = this.lib.levels.get(side.mediaId!);
    if (!levels) return;
    const width = canvas.width = Math.min(MAX_WAVE_PX, Math.max(1, Math.round(side.duration * this.zoom)));
    const height = canvas.height = 40;
    canvas.dataset.drawn = '';
    const g = canvas.getContext('2d')!;
    g.fillStyle = getComputedStyle(canvas).color;
    const perPixel = side.duration * side.speed * LEVELS_PER_SECOND / width;
    for (let x = 0; x < width; x++) {
      const from = Math.floor(side.in * LEVELS_PER_SECOND + x * perPixel);
      let peak = 0;
      for (let i = from; i <= from + perPixel; i++) peak = Math.max(peak, levels[i] ?? 0);
      const y = Math.max(1, Math.min(1, Math.sqrt(peak) * 1.3) * height);
      g.fillRect(x, height - y, 1, y);
    }
  }

  private snap(t: number, ignore: string) {
    const points = [0, this.hooks.time(), ...this.store.project.markers];
    for (const track of this.store.project.tracks) for (const c of track.clips) if (c.id !== ignore) points.push(c.start, clipEnd(c));
    const near = points.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a);
    return Math.abs(near - t) * this.zoom <= SNAP_PX ? near : t;
  }

  private grab(e: PointerEvent, c: Clip, track: Track) {
    if (e.button !== 0) return;
    e.preventDefault();
    const edge = (e.target as HTMLElement).closest('.edge');
    this.hooks.select(c.id);
    if (edge) this.dragEdge(e, c.id, edge.classList.contains('start') ? 'start' : 'end');
    else if (e.altKey && isTimed(mediaOf(this.store.project, activeSide(c)))) this.dragLive(e, 0, (p, d) => { edit.slipClip(p, c.id, -d); return d; });
    else this.dragClip(e, c, track);
  }

  private dragEdge(e: PointerEvent, id: string, edge: 'start' | 'end') {
    const { clip, track } = findClip(this.store.project, id)!;
    const from = edge === 'start' ? clip.start : clipEnd(clip);
    if (e.altKey) {
      // Roll: a borda final de um clipe é a inicial do próximo.
      const target = edge === 'start' ? clip : track.clips[track.clips.indexOf(clip) + 1];
      if (target) this.dragLive(e, from, (p, d) => {
        const c = findClip(p, target.id)!.clip, before = c.start;
        edit.rollEdit(p, target.id, d);
        return c.start - before;
      }, id);
      return;
    }
    this.dragLive(e, from, (p, d) => {
      const side = activeSide(findClip(p, id)!.clip), before = side.duration;
      edit.trimClip(p, id, edge, d);
      return edge === 'start' ? before - side.duration : side.duration - before;
    }, id);
  }

  /** Aplica a edição enquanto arrasta. `apply` devolve quanto realmente andou. */
  private dragLive(e: PointerEvent, from: number, apply: (p: Store['project'], delta: number) => number, snapFor?: string) {
    let applied = 0;
    trackPointer(ev => {
      const raw = from + (ev.clientX - e.clientX) / this.zoom;
      const delta = (snapFor ? this.snap(raw, snapFor) : raw) - from;
      this.store.live(p => { applied += apply(p, delta - applied); });
      this.renderSoon();
    }, () => this.store.commit());
  }

  private laneUnder(y: number) {
    return [...this.lanes.querySelectorAll<HTMLElement>('.lane')].find(l => {
      const box = l.getBoundingClientRect();
      return y >= box.top && y < box.bottom;
    });
  }

  private dragClip(e: PointerEvent, c: Clip, track: Track) {
    const { project } = this.store;
    const duration = activeSide(c).duration;
    // A seleção redesenhou a linha do tempo: usa o elemento atual.
    const el = this.lanes.querySelector<HTMLElement>(`[data-id="${CSS.escape(c.id)}"]`)!;
    let start = c.start, to = track.id, moved = false;
    this.dragging = true;
    trackPointer(ev => {
      const dx = ev.clientX - e.clientX;
      if (!moved && Math.hypot(dx, ev.clientY - e.clientY) < DRAG_START_PX) return;
      moved = true;
      el.classList.add('dragging');
      const raw = Math.max(0, c.start + dx / this.zoom);
      const byStart = this.snap(raw, c.id);
      start = byStart !== raw ? byStart : Math.max(0, this.snap(raw + duration, c.id) - duration);
      el.style.left = `${start * this.zoom}px`;
      const lane = this.laneUnder(ev.clientY);
      const target = project.tracks.find(t => t.id === lane?.dataset.track);
      if (lane && target && c.sides.every(s => !s || canPlace(project, s, target))) {
        to = target.id;
        if (el.parentElement !== lane) lane.append(el);
      }
    }, () => {
      this.dragging = false;
      if (!moved) return;
      this.store.update(p => edit.moveClip(p, c.id, to, start));
      this.render(); // volta ao lugar mesmo se nada mudou
    });
  }
}
