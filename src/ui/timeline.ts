import { effectById } from '../core/catalog/effects';
import { isGraphic } from './effects-page';
import { moveKeys } from '../core/animate';
import * as edit from '../core/edit';
import { clearFade, curveAt, curveOf, fadesOf, setFadeCurve, stretchFade, type FadeEdge, type Fades } from '../core/fades';
import { activeSide, canPlace, clamp, clipEnd, findClip, isTimed, makeClip, makeSide, mediaOf, projectDuration } from '../core/project';
import { LEVELS_PER_SECOND } from '../core/silence';
import type { Store } from '../core/store';
import { FADE_CURVES, type Clip, type FadeCurve, type Side, type Track } from '../core/types';
import { Filmstrips, stripTime } from '../engine/filmstrips';
import type { Library } from '../engine/library';
import { formatNumber, tr } from '../i18n';
import { $, h, svg, trackPointer } from './dom';
import { ITEM_DRAG } from './gallery';
import { icon } from './icons';
import { openMenu } from './menu';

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
/** Largura mínima de um clipe para caberem as alças de entrada e saída. */
const FADE_ROOM = 34;
/** Perto da borda, em pixels, a linha do tempo anda sozinha enquanto se seleciona. */
const EDGE_PX = 28;
export const CURVE_LABELS: Record<FadeCurve, string> = { linear: 'Igual do começo ao fim', smooth: 'Suave', fast: 'Rápido no começo', slow: 'Devagar no começo', sharp: 'Rápido nas pontas' };
const FADE_LABELS: Record<FadeEdge, string> = { in: 'Entrada', out: 'Saída', cross: 'Transição' };
const RULER_STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800];

/** Os nomes padrão são guardados em português e mostrados no idioma da pessoa. */
export const trackName = (t: Track) => t.name.replace(/^(Principal|Vídeo|Áudio|Legendas|Título do Short|Tela final|Emenda)/, word => tr(word));

/** Um clipe comprido é dividido em pedaços: só os que aparecem são desenhados. */
const STRIP_PX = 1600, STRIP_MIN_PX = 24;

interface Hooks { /** Tocando ou exportando: não é hora de gastar a máquina com quadrinhos. */ busy(): boolean; cut(before: string, after: string): void; drop(item: string, target: { clip: string | null; time: number; track: string }): void; time(): number; seek(t: number): void; select(id: string | null): void; selected(): string | null; /** Clipes selecionados juntos, inclusive o principal. */ group(): ReadonlySet<string>; selectMany(ids: string[]): void }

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

  private strips = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) { this.strips.unobserve(e.target); this.drawStrip(e.target as HTMLCanvasElement); }
  }, { root: this.scroll, rootMargin: '300px' });
  private film: Filmstrips;

  /** Trecho desenhado, em pixels. Só ele tem elementos na tela. */
  private drawn = { from: 0, to: 0 };
  /** Elementos já montados: só o clipe que mudou é refeito. */
  private kept = new Map<string, { key: string; el: HTMLElement }>();
  private queued = false;
  private dragging = false;

  constructor(private store: Store, private lib: Library, private hooks: Hooks) {
    this.film = new Filmstrips(lib.files, () => hooks.busy());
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
    // A área vazia abaixo das trilhas também começa uma seleção.
    this.scroll.addEventListener('pointerdown', e => { if (e.target === this.scroll && e.offsetX < this.scroll.clientWidth && e.offsetY < this.scroll.clientHeight || e.target === this.content) this.marquee(e); });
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
      if (e.target === lane) this.marquee(e);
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
    const selected = this.hooks.group().has(c.id), fades = fadesOf(this.store.project, c.id), wavy = !!media?.hasAudio && this.lib.levels.has(media.id);
    const key = JSON.stringify([name, kind, c.active, !!c.sides[1], selected, c.start, side.duration, this.zoom, track.kind, wavy, side.in, side.speed, side.mediaId, fades, side.curveIn, side.curveOut, c.transition, this.stretching?.id === c.id && this.stretching.edge, side.keys, side.effects.length + side.audio.length]);
    this.seen.add(c.id);
    const old = this.kept.get(c.id);
    if (old?.key === key && !old.el.classList.contains('dragging')) {
      const wave = old.el.querySelector<HTMLElement>('.wave:not([data-drawn])');
      if (wave) this.waves.observe(wave);
      for (const strip of old.el.querySelectorAll('.clip-frames:not([data-drawn])')) this.strips.observe(strip);
      return old.el;
    }
    const el = h('div', {
      className: ['clip', kind, c.active ? 'b' : 'a', c.sides[1] ? 'two' : '', selected ? 'selected' : ''].join(' '),
      title: name, 'data-id': c.id, style: `left:${c.start * this.zoom}px;width:${Math.max(4, side.duration * this.zoom - 2)}px`,
    }, h('span', { className: 'label' }, name));
    if (media?.thumb && track.kind !== 'audio') el.style.backgroundImage = `url(${media.thumb})`;
    const long = side.duration * this.zoom;
    if (media?.kind === 'video' && track.kind !== 'audio' && long >= STRIP_MIN_PX && this.lib.files.has(media.id)) for (let from = 0; from < long; from += STRIP_PX) {
      const strip = h('canvas', { className: 'clip-frames', 'data-clip': c.id, 'data-from': from, style: `left:${from}px` });
      el.append(strip);
      this.strips.observe(strip);
    }
    if (side.effects.length + side.audio.length) el.append(h('span', { className: 'fx' }, `fx ${side.effects.length + side.audio.length}`));
    if (wavy) {
      const wave = h('canvas', { className: 'wave', 'data-clip': c.id });
      el.append(wave);
      this.waves.observe(wave);
    }
    el.append(...this.fadeParts(c, fades), ...this.keyMarks(c.id, side), h('span', { className: 'edge start' }), h('span', { className: 'edge end' }));
    el.onpointerdown = e => { const now = findClip(this.store.project, c.id); if (now) this.grab(e, now.clip, now.track); };
    this.kept.set(c.id, { key, el });
    return el;
  }

  private keyMarks(id: string, s: Side) {
    const times = new Set(Object.values(s.keys).flat().map(k => k.t).filter(t => t >= 0 && t <= s.duration));
    return [...times].map(t => h('span', { className: 'keymark', title: tr('Arraste para mudar o tempo deste ponto da animação'), style: `left:${t * this.zoom}px`,
      onpointerdown: (e: PointerEvent) => { if (e.button === 0) { e.stopPropagation(); this.dragKey(e, id, t); } } }));
  }

  private dragKey(e: PointerEvent, id: string, from: number) {
    e.preventDefault();
    this.hooks.select(id);
    const { start } = findClip(this.store.project, id)!.clip;
    let at = from, moved = false;
    trackPointer(ev => {
      if (!moved && Math.abs(ev.clientX - e.clientX) < DRAG_START_PX) return;
      moved = true;
      const wanted = this.snap(start + from + (ev.clientX - e.clientX) / this.zoom, id) - start;
      this.store.live(p => { at = moveKeys(activeSide(findClip(p, id)!.clip), at, wanted); });
      this.renderSoon();
    }, () => { if (moved) this.store.commit(); else this.hooks.seek(start + from); });
  }

  /** Clipe e ponta que estão sendo esticados agora. */
  private stretching: { id: string; edge: FadeEdge } | null = null;

  /** Desenho da entrada, da saída e da transição, cada um com a alça que muda a duração. */
  private fadeParts(c: Clip, fades: Fades): Node[] {
    const { duration } = activeSide(c), width = duration * this.zoom;
    if (width < FADE_ROOM) return fades.cross ? [this.fadeShape(c.id, 'cross', fades.cross)] : [];
    const edges: FadeEdge[] = [c.transition ? 'cross' : 'in', 'out'];
    return edges.flatMap(edge => {
      const value = fades[edge], label = tr(FADE_LABELS[edge]), now = `${formatNumber(value, 2)} s`;
      const at = clamp(edge === 'out' ? width - value * this.zoom : value * this.zoom, 0, width), busy = this.stretching?.id === c.id && this.stretching.edge === edge;
      const grip = h('span', { className: ['grip', edge, value ? 'set' : '', busy ? 'busy' : ''].join(' '), 'data-fade': edge, style: `left:${clamp(at, 7, width - 9)}px`,
        title: `${label}: ${now}. ${tr('Arraste para aumentar ou diminuir; botão direito muda o ritmo.')}`,
        onpointerdown: (e: PointerEvent) => { if (e.button === 0) { e.stopPropagation(); this.dragFade(e, c.id, edge); } },
        oncontextmenu: (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); this.fadeMenu(e, c.id, edge); } });
      const time = busy ? [h('span', { className: `grip-time${at > width / 2 ? ' left' : ''}`, style: `left:${clamp(at, 7, width - 9)}px` }, now)] : [];
      return [...(value ? [this.fadeShape(c.id, edge, value)] : []), grip, ...time];
    });
  }

  private fadeShape(id: string, edge: FadeEdge, value: number) {
    const width = Math.max(1, value * this.zoom), curve = curveOf(this.store.project, id, edge), steps = 24;
    const line = Array.from({ length: steps + 1 }, (_, i) => { const k = i / steps; return `${k * 100},${(1 - curveAt(curve, edge === 'out' ? 1 - k : k)) * 100}`; });
    // A parte acima da linha é o que ainda não apareceu.
    const corner = edge === 'out' ? '100,0' : '0,0';
    return h('span', { className: `fade ${edge}`, style: `width:${width}px` }, svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none' },
      svg('polygon', { points: `${corner} ${line.join(' ')}` }), svg('polyline', { points: line.join(' ') })));
  }

  private dragFade(e: PointerEvent, id: string, edge: FadeEdge) {
    e.preventDefault();
    this.hooks.select(id);
    const { clip } = findClip(this.store.project, id)!, value = fadesOf(this.store.project, id)[edge], way = edge === 'out' ? -1 : 1;
    this.stretching = { id, edge };
    this.dragLive(e, edge === 'out' ? clipEnd(clip) - value : clip.start + value, (p, d) => stretchFade(p, id, edge, d * way) * way, id, () => { this.stretching = null; });
    this.renderSoon();
  }

  private fadeMenu(e: MouseEvent, id: string, edge: FadeEdge) {
    this.hooks.select(id);
    const now = curveOf(this.store.project, id, edge), change = (fn: (p: Store['project']) => void) => { this.store.update(fn); };
    const spot = h('i', { style: `position:fixed;left:${e.clientX}px;top:${e.clientY}px` });
    $('body').append(spot);
    openMenu(spot, close => [h('b', {}, tr(FADE_LABELS[edge])),
      ...FADE_CURVES.map(curve => h('button', { 'aria-pressed': curve === now, onclick: () => { close(); change(p => setFadeCurve(p, id, edge, curve)); } }, tr(CURVE_LABELS[curve]))),
      h('button', { disabled: !fadesOf(this.store.project, id)[edge], onclick: () => { close(); change(p => clearFade(p, id, edge)); } }, icon('trash'), tr('Tirar'))], 'fade-menu');
    spot.remove();
  }

  /** Retângulo que seleciona os clipes em que encosta. Um clique sem arrastar só leva o cursor. */
  private marquee(e: PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    const before = e.shiftKey || e.ctrlKey || e.metaKey ? [...this.hooks.group()] : [], box = h('div', { id: 'marquee' });
    // Em coordenadas do conteúdo: o canto inicial fica no lugar mesmo quando a tela rola.
    const point = (ev: { clientX: number; clientY: number }) => { const r = this.content.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
    const from = point(e);
    let moved = false, last = e, wanted = '', turning = 0;
    const draw = () => {
      const to = point(last), view = this.content.getBoundingClientRect(), heads = this.ruler.offsetLeft;
      const [left, right, top, bottom] = [Math.max(heads, Math.min(from.x, to.x)), Math.max(heads, from.x, to.x), Math.min(from.y, to.y), Math.max(from.y, to.y)];
      Object.assign(box.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
      const [t0, t1] = [(left - heads) / this.zoom, (right - heads) / this.zoom];
      const hit = this.store.project.tracks.flatMap(t => {
        const lane = this.lanes.querySelector(`[data-track="${CSS.escape(t.id)}"]`)?.getBoundingClientRect();
        return lane && lane.top - view.top < bottom && lane.bottom - view.top > top ? t.clips.filter(c => c.start < t1 && clipEnd(c) > t0).map(c => c.id) : [];
      });
      const ids = [...new Set([...before, ...hit])], key = ids.join();
      if (key !== wanted) { wanted = key; this.hooks.selectMany(ids); }
    };
    /** Arrastando até a borda, a linha do tempo continua andando. */
    const roll = () => {
      const r = this.scroll.getBoundingClientRect(), push = (v: number, low: number, high: number) => v < low + EDGE_PX ? v - low - EDGE_PX : v > high - EDGE_PX ? v - high + EDGE_PX : 0;
      const dx = push(last.clientX, r.left + this.ruler.offsetLeft, r.right), dy = push(last.clientY, r.top + this.ruler.offsetHeight, r.bottom), { scrollLeft, scrollTop } = this.scroll;
      if (dx || dy) { this.scroll.scrollBy(clamp(dx, -40, 40) / 2, clamp(dy, -40, 40) / 2); if (scrollLeft !== this.scroll.scrollLeft || scrollTop !== this.scroll.scrollTop) draw(); }
      turning = requestAnimationFrame(roll);
    };
    trackPointer(ev => {
      last = ev;
      if (!moved) {
        if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < DRAG_START_PX) return;
        moved = true;
        this.content.append(box);
        wanted = '-';
        turning = requestAnimationFrame(roll);
      }
      draw();
    }, () => {
      cancelAnimationFrame(turning);
      box.remove();
      if (moved) return;
      if (!before.length) this.hooks.select(null);
      this.hooks.seek(this.timeAt(e.clientX));
    });
  }

  /** Quadros do próprio trecho, lado a lado: dá para achar um momento só de olhar. */
  private drawStrip(canvas: HTMLCanvasElement) {
    const clip = findClip(this.store.project, canvas.dataset.clip!)?.clip, side = clip && activeSide(clip), media = side && mediaOf(this.store.project, side);
    if (!clip || !side || !media || !media.height) return;
    const from = Number(canvas.dataset.from), height = canvas.height = Math.max(1, canvas.clientHeight), width = canvas.width = Math.ceil(Math.min(STRIP_PX, side.duration * this.zoom - from));
    canvas.style.width = `${width}px`;
    canvas.dataset.drawn = '';
    const g = canvas.getContext('2d')!, tile = Math.max(8, height * media.width / media.height), step = tile / this.zoom * side.speed;
    for (let n = Math.floor(from / tile); n * tile < from + width; n++) {
      const x = n * tile - from, t = stripTime(side.in + (n + 0.5) * step, step, media.duration);
      const paint = (picture: CanvasImageSource) => g.drawImage(picture, x, 0, tile, height), ready = this.film.get(media.id, t);
      if (ready) paint(ready); else this.film.ask(media.id, { t, wanted: () => canvas.isConnected, done: paint });
    }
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

  private snap(t: number, ignore: string, also?: ReadonlySet<string>) {
    const points = [0, this.hooks.time(), ...this.store.project.markers];
    for (const track of this.store.project.tracks) for (const c of track.clips) if (c.id !== ignore && !also?.has(c.id)) points.push(c.start, clipEnd(c));
    const near = points.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a);
    return Math.abs(near - t) * this.zoom <= SNAP_PX ? near : t;
  }

  private grab(e: PointerEvent, c: Clip, track: Track) {
    if (e.button !== 0) return;
    e.preventDefault();
    const edge = (e.target as HTMLElement).closest('.edge'), group = this.hooks.group();
    if (e.shiftKey || e.ctrlKey || e.metaKey) { this.hooks.selectMany(group.has(c.id) ? [...group].filter(id => id !== c.id) : [...group, c.id]); return; }
    if (!edge && !e.altKey && group.size > 1 && group.has(c.id)) { this.dragGroup(e, c, [...group]); return; }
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
  private dragLive(e: PointerEvent, from: number, apply: (p: Store['project'], delta: number) => number, snapFor?: string, done?: () => void) {
    let applied = 0;
    trackPointer(ev => {
      const raw = from + (ev.clientX - e.clientX) / this.zoom;
      const delta = (snapFor ? this.snap(raw, snapFor) : raw) - from;
      this.store.live(p => { applied += apply(p, delta - applied); });
      this.renderSoon();
    }, () => { done?.(); this.store.commit(); this.renderSoon(); });
  }

  /** Move todos os selecionados pela mesma distância. Sem arrastar, fica só o clipe clicado. */
  private dragGroup(e: PointerEvent, c: Clip, ids: string[]) {
    const els = ids.flatMap(id => [...this.lanes.querySelectorAll<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)]).map(el => ({ el, left: parseFloat(el.style.left) }));
    const chosen = new Set(ids), first = Math.min(...this.store.project.tracks.flatMap(t => t.clips).filter(x => chosen.has(x.id)).map(x => x.start));
    let delta = 0, moved = false;
    this.dragging = true;
    trackPointer(ev => {
      const dx = ev.clientX - e.clientX;
      if (!moved && Math.abs(dx) < DRAG_START_PX) return;
      moved = true;
      delta = Math.max(-first, this.snap(c.start + dx / this.zoom, c.id, chosen) - c.start);
      for (const { el, left } of els) { el.classList.add('dragging'); el.style.left = `${left + delta * this.zoom}px`; }
    }, () => {
      this.dragging = false;
      if (!moved) { this.hooks.select(c.id); return; }
      this.store.update(p => edit.moveClips(p, chosen, delta));
      this.render();
    });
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
