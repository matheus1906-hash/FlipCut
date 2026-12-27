import { FrameStore, Signatures } from '../core/frame-store';
import { mediaOfScene } from '../core/scene';
import { activeSide, mediaById, projectDuration } from '../core/project';
import type { Project } from '../core/types';
import type { FromAhead, ToAhead } from './ahead-worker';
import type { Library } from './library';
import { pluginsOf } from './plugin-store';

const CALM = 900; // ms sem mudanças antes de começar
const BATCH = 24; // quadros por pedido
export interface Ready { data: Uint8Array; width: number; height: number }

/**
 * Enquanto a pessoa pensa, deixa prontos na memória os quadros pesados a partir do cursor.
 * Ao tocar, eles vão direto para a tela, sem refazer efeito nenhum.
 */
export class Ahead {
  onChange = () => {};
  private store = new FrameStore(0);
  private signatures: Signatures | null = null;
  private seen: Project | null = null;
  private workers: { worker: Worker; busy: boolean; loaded: number; size: string }[] = [];
  private timer = 0;
  private turn = 0;
  private version = 0;
  private asked = new Set<number>();
  private paused = false;
  private width = 0;
  private height = 0;

  constructor(private lib: Library, private project: () => Project, private cursor: () => number, private playing: () => boolean) {}

  /** `bytes`: memória liberada; 0 desliga. `hands`: processos que adiantam quadros. */
  configure(bytes: number, hands: number) {
    this.store.setLimit(bytes);
    if (this.hands !== hands) { this.close(); this.hands = hands; }
    this.poke();
  }
  private hands = 1;

  /** O projeto ou o tamanho da imagem mudou: confere tudo de novo e recomeça depois de um respiro. */
  changed() { this.version++; this.signatures = null; this.stop(); this.poke(); this.announce(); }
  /** O cursor andou: os quadros mais úteis agora são outros. */
  moved() { if (!this.playing()) this.poke(); }

  resize(width: number, height: number) {
    if (width === this.width && height === this.height) return;
    this.width = width; this.height = height;
    this.store.clear();
    this.changed();
  }

  /** Durante a exportação, a máquina é toda dela: processos e memória são devolvidos. */
  pause() { this.paused = true; this.stop(); this.close(); this.store.clear(); this.onChange(); }
  resume() { this.paused = false; this.poke(); }
  close() { for (const w of this.workers) w.worker.terminate(); this.workers = []; this.asked.clear(); }

  frame(index: number): Ready | null {
    const data = this.store.get(index, this.signature(index));
    return data && { data: new Uint8Array(data), width: this.width, height: this.height };
  }

  ranges(): [number, number][] { return this.store.ranges(this.current(), this.project().fps); }

  private current() {
    const p = this.project();
    if (this.seen !== p) { this.seen = p; this.signatures = null; }
    return this.signatures ??= new Signatures(p);
  }
  private signature(index: number) { return this.current().of(index); }

  private stop() {
    clearTimeout(this.timer);
    this.turn++;
    this.asked.clear();
    for (const w of this.workers) if (w.busy) this.tell(w.worker, { stop: true });
  }

  private poke() {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.fill(), CALM);
  }

  private fill() {
    if (this.paused || this.playing() || !this.width || document.hidden) return;
    const p = this.project(), first = Math.max(0, Math.floor(this.cursor() * p.fps + 1e-6)), end = Math.round(projectDuration(p) * p.fps);
    const room = Math.min(end - first, Math.floor(this.store.room(this.width * this.height * 4) * 0.9));
    const wanted: number[] = [];
    for (let i = first; i < first + room && wanted.length < BATCH * this.hands; i++) {
      const signature = this.signature(i);
      if (signature && !this.asked.has(i) && !this.store.has(i, signature)) wanted.push(i);
    }
    if (!wanted.length) return;
    const files = this.files(p);
    if (!files) return;
    while (this.workers.length < this.hands) this.hire();
    for (const w of this.workers) {
      if (w.busy) continue;
      const frames = wanted.splice(0, BATCH), size = `${this.width}x${this.height}`;
      if (!frames.length) break;
      if (w.loaded !== this.version || w.size !== size) { w.loaded = this.version; w.size = size; this.tell(w.worker, { picture: { project: p, files, plugins: pluginsOf(p) }, width: this.width, height: this.height }); }
      for (const i of frames) this.asked.add(i);
      w.busy = true;
      this.tell(w.worker, { frames, turn: this.turn });
    }
  }

  /** As cópias leves bastam para a tela. Sem algum arquivo, o quadro sairia errado: ele fica de fora. */
  private files(p: Project): Map<string, Blob> | null {
    const files = new Map<string, Blob>();
    const used = new Set(p.tracks.filter(t => t.kind !== 'audio').flatMap(t => t.clips).map(activeSide).flatMap(s => [s.mediaId, ...s.nodes.map(n => n.lutId), ...(s.scene ? mediaOfScene(s.scene) : [])]));
    for (const id of used) {
      if (!id || mediaById(p, id)?.kind === 'audio') continue;
      const file = this.lib.proxies.files.get(id) ?? this.lib.files.get(id);
      if (!file) return null;
      files.set(id, file);
    }
    return files;
  }

  private hire() {
    const worker = new Worker(new URL('./ahead-worker.ts', import.meta.url), { type: 'module' }), hand = { worker, busy: false, loaded: -1, size: '' };
    worker.onmessage = ({ data }: MessageEvent<FromAhead>) => {
      if ('error' in data) { console.warn('Quadros adiantados', data.error); this.give(hand); return; }
      if ('idle' in data) { hand.busy = false; if (data.idle === this.turn) this.fill(); else this.poke(); return; }
      if (data.turn !== this.turn || data.data.byteLength !== this.width * this.height * 4) return;
      this.asked.delete(data.index);
      const signature = this.signature(data.index);
      if (signature) this.store.put(data.index, signature, data.data, Math.floor(this.cursor() * this.project().fps));
      this.announce();
    };
    worker.onerror = () => this.give(hand);
    this.workers.push(hand);
  }

  /** Um quadro que não dá para adiantar não pode ser tentado para sempre: espera a próxima mudança. */
  private give(hand: { worker: Worker }) { hand.worker.terminate(); this.workers = this.workers.filter(w => w !== hand); clearTimeout(this.timer); }

  private told = 0;
  private announce() {
    if (this.told) return;
    this.told = window.setTimeout(() => { this.told = 0; this.onChange(); }, 250);
  }

  private tell(worker: Worker, message: ToAhead) { worker.postMessage(message); }
}
