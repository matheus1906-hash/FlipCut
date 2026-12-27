import type { Media } from '../core/types';
import type { ProxyReply } from './proxy-worker';
import * as storage from './storage';

const HEAVY_PIXELS = 1920 * 1088;

export type ProxyState = { status: 'waiting' | 'ready' | 'failed' } | { status: 'working'; progress: number };
export const isHeavy = (m: Media) => m.kind === 'video' && m.width * m.height > HEAVY_PIXELS;

interface Item { media: Media; file: Blob; shortSide: number }

/** Fila de cópias leves: em segundo plano, várias ao mesmo tempo se a máquina deixar, e parada durante a exportação. */
export class Proxies {
  readonly urls = new Map<string, string>();
  readonly files = new Map<string, Blob>();
  readonly states = new Map<string, ProxyState>();
  onChange = () => {};
  private queue: Item[] = [];
  private active = new Map<string, { item: Item; worker: Worker }>();
  /** Quantas ao mesmo tempo. */
  hands = 1;
  /** A máquina foi reservada para outra tarefa, ou voltou a ficar livre. */
  onHold = (_held: boolean) => {};
  private paused = false;

  /** Reabre uma cópia feita antes. */
  async restore(m: Media): Promise<boolean> {
    const file = await storage.get<Blob>('proxies', m.id);
    if (file) this.adopt(m.id, file);
    return !!file;
  }

  create(media: Media, file: Blob, shortSide: number) {
    if (media.kind !== 'video' || this.active.has(media.id) || this.queue.some(i => i.media.id === media.id)) return;
    this.queue.push({ media, file, shortSide });
    this.set(media.id, { status: 'waiting' });
    this.advance();
  }

  async remove(id: string) {
    this.queue = this.queue.filter(i => i.media.id !== id);
    this.stop(id);
    this.revoke(id);
    this.states.delete(id);
    await storage.remove('proxies', id);
    this.onChange();
    this.advance();
  }

  /** Solta tudo da memória; as cópias continuam guardadas para quando o projeto reabrir. */
  close() {
    this.queue = [];
    for (const id of this.active.keys()) this.stop(id);
    for (const id of this.urls.keys()) this.revoke(id);
    this.states.clear();
    this.onChange();
  }

  async clear() {
    this.close();
    await storage.clear('proxies');
  }

  pause() {
    this.paused = true;
    for (const [id, { item }] of this.active) { this.stop(id); this.queue.unshift(item); } // recomeçam depois
    this.onHold(true);
  }
  resume() { this.paused = false; this.onHold(false); this.advance(); }

  private stop(id: string) { this.active.get(id)?.worker.terminate(); this.active.delete(id); }
  private set(id: string, state: ProxyState) { this.states.set(id, state); this.onChange(); }
  private revoke(id: string) {
    const url = this.urls.get(id);
    if (url) URL.revokeObjectURL(url);
    this.urls.delete(id);
    this.files.delete(id);
  }

  private adopt(id: string, file: Blob) {
    this.revoke(id);
    this.urls.set(id, URL.createObjectURL(file));
    this.files.set(id, file);
    this.set(id, { status: 'ready' });
  }

  private advance() {
    if (this.active.size >= this.hands || this.paused) return;
    const item = this.queue.shift();
    if (!item) return;
    const { id } = item.media;
    const worker = new Worker(new URL('./proxy-worker.ts', import.meta.url), { type: 'module' });
    this.active.set(id, { item, worker });
    const finish = () => { this.stop(id); this.advance(); };
    worker.onerror = () => { this.set(id, { status: 'failed' }); finish(); };
    worker.onmessage = async ({ data }: MessageEvent<ProxyReply>) => {
      if ('progress' in data) { this.set(id, { status: 'working', progress: data.progress }); return; }
      if ('file' in data) {
        await storage.put('proxies', id, data.file).catch(e => console.error('Cópia leve não foi guardada', e));
        if (this.active.get(id)?.worker !== worker) { await storage.remove('proxies', id); return; } // cancelada enquanto gravava
        this.adopt(id, data.file);
      } else { console.warn(`Sem cópia leve de ${item.media.name}: ${data.skipped}`); this.set(id, { status: 'failed' }); }
      finish();
    };
    this.set(id, { status: 'working', progress: 0 });
    worker.postMessage({ file: item.file, shortSide: item.shortSide });
    this.advance();
  }
}
