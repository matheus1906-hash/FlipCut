import type { Media } from '../core/types';
import type { ProxyReply } from './proxy-worker';
import * as storage from './storage';

const HEAVY_PIXELS = 1920 * 1088;

export type ProxyState = { status: 'waiting' | 'ready' | 'failed' } | { status: 'working'; progress: number };
export const isHeavy = (m: Media) => m.kind === 'video' && m.width * m.height > HEAVY_PIXELS;

interface Item { media: Media; file: Blob; shortSide: number }

/** Fila de cópias leves: uma por vez, em segundo plano, e parada durante a exportação. */
export class Proxies {
  readonly urls = new Map<string, string>();
  readonly states = new Map<string, ProxyState>();
  onChange = () => {};
  private queue: Item[] = [];
  private current: { item: Item; worker: Worker } | null = null;
  private paused = false;

  /** Reabre uma cópia feita antes. */
  async restore(m: Media): Promise<boolean> {
    const file = await storage.get<Blob>('proxies', m.id);
    if (file) this.adopt(m.id, file);
    return !!file;
  }

  create(media: Media, file: Blob, shortSide: number) {
    if (media.kind !== 'video' || this.current?.item.media.id === media.id || this.queue.some(i => i.media.id === media.id)) return;
    this.queue.push({ media, file, shortSide });
    this.set(media.id, { status: 'waiting' });
    this.advance();
  }

  async remove(id: string) {
    this.queue = this.queue.filter(i => i.media.id !== id);
    if (this.current?.item.media.id === id) this.stop();
    this.revoke(id);
    this.states.delete(id);
    await storage.remove('proxies', id);
    this.onChange();
    this.advance();
  }

  /** Solta tudo da memória; as cópias continuam guardadas para quando o projeto reabrir. */
  close() {
    this.queue = [];
    this.stop();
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
    const item = this.current?.item;
    this.stop();
    if (item) this.queue.unshift(item); // recomeça depois
  }
  resume() { this.paused = false; this.advance(); }

  private stop() { this.current?.worker.terminate(); this.current = null; }
  private set(id: string, state: ProxyState) { this.states.set(id, state); this.onChange(); }
  private revoke(id: string) {
    const url = this.urls.get(id);
    if (url) URL.revokeObjectURL(url);
    this.urls.delete(id);
  }

  private adopt(id: string, file: Blob) {
    this.revoke(id);
    this.urls.set(id, URL.createObjectURL(file));
    this.set(id, { status: 'ready' });
  }

  private advance() {
    if (this.current || this.paused) return;
    const item = this.queue.shift();
    if (!item) return;
    const { id } = item.media;
    const worker = new Worker(new URL('./proxy-worker.ts', import.meta.url), { type: 'module' });
    this.current = { item, worker };
    const finish = () => { this.stop(); this.advance(); };
    worker.onerror = () => { this.set(id, { status: 'failed' }); finish(); };
    worker.onmessage = async ({ data }: MessageEvent<ProxyReply>) => {
      if ('progress' in data) { this.set(id, { status: 'working', progress: data.progress }); return; }
      if ('file' in data) {
        await storage.put('proxies', id, data.file).catch(e => console.error('Cópia leve não foi guardada', e));
        if (this.current?.worker !== worker) { await storage.remove('proxies', id); return; } // cancelada enquanto gravava
        this.adopt(id, data.file);
      } else { console.warn(`Sem cópia leve de ${item.media.name}: ${data.skipped}`); this.set(id, { status: 'failed' }); }
      finish();
    };
    this.set(id, { status: 'working', progress: 0 });
    worker.postMessage({ file: item.file, shortSide: item.shortSide });
  }
}
