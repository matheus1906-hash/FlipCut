import {
  TRACKS, activeSide, canPlace, clipEnd, findClip, insertClip, makeClip, makeSide, mediaOf, moveClip,
  projectDuration, trimClip, type Clip, type TrackId,
} from './model';
import type { Store } from './store';
import { $, h } from './dom';

export const MEDIA_DRAG = 'application/x-flipcut-media';
const SNAP_PX = 8;

interface Hooks { time(): number; seek(t: number): void; select(id: string | null): void; selected(): string | null }

export class Timeline {
  zoom = 60; // pixels por segundo
  private scroll = $('#scroll');
  private content = $('#content');
  private ruler = $('#ruler');
  private lanes = Object.fromEntries(TRACKS.map(t => [t, $(`.lane[data-track=${t}]`)])) as Record<TrackId, HTMLElement>;

  constructor(private store: Store, private hooks: Hooks) {
    this.ruler.onpointerdown = e => {
      const go = (ev: PointerEvent) => hooks.seek(this.timeAt(ev.clientX));
      go(e);
      this.track(go, () => {});
    };
    for (const track of TRACKS) {
      const lane = this.lanes[track];
      lane.onpointerdown = e => {
        if (e.target !== lane) return;
        hooks.select(null);
        hooks.seek(this.timeAt(e.clientX));
      };
      lane.ondragover = e => {
        if (!e.dataTransfer?.types.includes(MEDIA_DRAG)) return;
        e.preventDefault();
        lane.classList.add('over');
      };
      lane.ondragleave = () => lane.classList.remove('over');
      lane.ondrop = e => {
        lane.classList.remove('over');
        const media = store.project.media.find(m => m.id === e.dataTransfer?.getData(MEDIA_DRAG));
        if (!media) return;
        e.preventDefault();
        const clip = makeClip(makeSide(media));
        const to = canPlace(store.project, clip.sides[0], track) ? track : media.kind === 'audio' ? 'audio' : 'main';
        store.update(p => insertClip(p, to, clip, this.timeAt(e.clientX)));
        hooks.select(clip.id);
      };
    }
    new ResizeObserver(() => this.renderRuler()).observe(this.scroll);
  }

  private timeAt(clientX: number) {
    return Math.max(0, (clientX - this.content.getBoundingClientRect().left) / this.zoom);
  }

  /** Acompanha o ponteiro até soltar, mesmo fora do elemento. */
  private track(move: (e: PointerEvent) => void, end: () => void) {
    const ctl = new AbortController();
    const done = () => { ctl.abort(); end(); };
    addEventListener('pointermove', move, { signal: ctl.signal });
    addEventListener('pointerup', done, { signal: ctl.signal });
    addEventListener('pointercancel', done, { signal: ctl.signal });
  }

  setZoom(z: number) {
    const keep = this.hooks.time() * this.zoom - this.scroll.scrollLeft;
    this.zoom = z;
    this.render();
    this.scroll.scrollLeft = this.hooks.time() * z - keep;
  }

  render() {
    for (const t of TRACKS) this.lanes[t].replaceChildren(...this.store.project.tracks[t].map(c => this.clip(c, t)));
    this.renderRuler();
    this.tick(false);
  }

  private renderRuler() {
    const width = Math.max(this.scroll.clientWidth, (projectDuration(this.store.project) + 5) * this.zoom);
    this.content.style.width = `${width}px`;
    const step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find(s => s * this.zoom >= 64) ?? 1200;
    const marks: Node[] = [];
    for (let t = 0; t * this.zoom < width; t += step) {
      const label = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}${step < 1 && t % 1 ? ',5' : ''}`;
      marks.push(h('span', { style: `left:${t * this.zoom}px` }, label));
    }
    this.ruler.replaceChildren(...marks);
  }

  tick(follow: boolean) {
    const x = this.hooks.time() * this.zoom;
    $('#playhead').style.left = `${x}px`;
    const s = this.scroll;
    if (follow && (x < s.scrollLeft || x > s.scrollLeft + s.clientWidth - 40)) s.scrollLeft = x - 80;
  }

  private snap(t: number, ignore: string) {
    const points = [0, this.hooks.time()];
    for (const tr of TRACKS) for (const c of this.store.project.tracks[tr]) if (c.id !== ignore) points.push(c.start, clipEnd(c));
    const near = points.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a);
    return Math.abs(near - t) * this.zoom <= SNAP_PX ? near : t;
  }

  private clip(c: Clip, track: TrackId) {
    const p = this.store.project;
    const side = activeSide(c);
    const media = mediaOf(p, side);
    const name = media?.name ?? (side.text.replace(/\n/g, ' ') || 'Título');
    const el = h('div', {
      className: `clip${c.active ? ' b' : ''}${c.id === this.hooks.selected() ? ' selected' : ''}`,
      title: name, 'data-id': c.id,
      style: `left:${c.start * this.zoom}px;width:${Math.max(6, side.duration * this.zoom - 1)}px`,
    }, h('span', { className: 'label' }, c.sides[1] ? `${c.active ? 'B' : 'A'} · ${name}` : name),
      h('span', { className: 'edge start' }), h('span', { className: 'edge end' }));
    if (media?.thumb) el.style.backgroundImage = `url(${media.thumb})`;
    el.onpointerdown = e => {
      if (e.button !== 0) return;
      e.preventDefault();
      const edge = (e.target as HTMLElement).closest('.edge');
      this.hooks.select(c.id);
      // A seleção redesenha a linha do tempo: pega o elemento atual.
      const now = this.lanes[track].querySelector<HTMLElement>(`[data-id="${c.id}"]`)!;
      if (edge) this.dragEdge(e, c.id, edge.classList.contains('start') ? 'start' : 'end');
      else this.dragClip(e, c, track, now);
    };
    return el;
  }

  private dragEdge(e: PointerEvent, id: string, edge: 'start' | 'end') {
    const clip = findClip(this.store.project, id)!.clip;
    const from = edge === 'start' ? clip.start : clipEnd(clip);
    let applied = 0;
    this.track(ev => {
      const delta = this.snap(from + (ev.clientX - e.clientX) / this.zoom, id) - from;
      this.store.live(p => {
        const side = () => activeSide(findClip(p, id)!.clip).duration;
        const before = side();
        trimClip(p, id, edge, delta - applied);
        applied += edge === 'start' ? before - side() : side() - before;
      });
      this.render();
    }, () => this.store.commit());
  }

  private dragClip(e: PointerEvent, c: Clip, track: TrackId, el: HTMLElement) {
    const duration = activeSide(c).duration;
    let start = c.start, to = track, moved = false;
    this.track(ev => {
      const dx = ev.clientX - e.clientX;
      if (!moved && Math.hypot(dx, ev.clientY - e.clientY) < 4) return;
      moved = true;
      el.classList.add('dragging');
      const raw = Math.max(0, c.start + dx / this.zoom);
      const byStart = this.snap(raw, c.id);
      const byEnd = this.snap(raw + duration, c.id) - duration;
      start = byStart !== raw ? byStart : Math.max(0, byEnd);
      el.style.left = `${start * this.zoom}px`;
      const lane = TRACKS.find(t => {
        const r = this.lanes[t].getBoundingClientRect();
        return ev.clientY >= r.top && ev.clientY < r.bottom;
      });
      if (lane && c.sides.every(s => !s || canPlace(this.store.project, s, lane))) to = lane;
      if (el.parentElement !== this.lanes[to]) this.lanes[to].append(el);
    }, () => {
      if (!moved) return;
      this.store.update(p => moveClip(p, c.id, to, start));
      this.render();
    });
  }
}
