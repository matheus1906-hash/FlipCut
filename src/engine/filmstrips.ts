import { CanvasSink, type Input } from 'mediabunny';
import { openInput } from './input';

/** Altura dos quadrinhos, em pixels. */
const HEIGHT = 60;
/** Menor intervalo entre dois quadrinhos guardados, em segundos. */
export const STRIP_TICK = 0.25;
const KEPT = 1500, REST = 400;

/** Instante guardado mais próximo. Zooms parecidos caem nos mesmos quadros e não repetem trabalho. */
export function stripTime(t: number, step: number, duration: number): number {
  const grid = STRIP_TICK * 2 ** Math.max(0, Math.floor(Math.log2(Math.max(step, STRIP_TICK) / STRIP_TICK)));
  return Math.max(0, Math.min(Math.floor(duration / STRIP_TICK) * STRIP_TICK, Math.round(t / grid) * grid));
}

type Picture = HTMLCanvasElement | OffscreenCanvas;
interface Request { t: number; wanted(): boolean; done(p: Picture): void }

/** Quadrinhos dos vídeos para a linha do tempo, tirados aos poucos e só do que está à vista. */
export class Filmstrips {
  private kept = new Map<string, Picture>();
  private queue = new Map<string, Request[]>();
  private broken = new Set<string>();
  private running = false;

  constructor(private files: ReadonlyMap<string, Blob>, private busy: () => boolean) {}

  get(id: string, t: number): Picture | null {
    const key = `${id}:${t}`, found = this.kept.get(key);
    if (found) { this.kept.delete(key); this.kept.set(key, found); } // o usado por último é o último a sair
    return found ?? null;
  }

  ask(id: string, request: Request) {
    if (this.broken.has(id)) return;
    const list = this.queue.get(id);
    if (list) list.push(request); else this.queue.set(id, [request]);
    if (!this.running) { this.running = true; void this.run(); }
  }

  private async run() {
    await new Promise(ok => setTimeout(ok)); // junta os pedidos do mesmo desenho
    for (const [id] of this.queue) await this.serve(id).catch((e: unknown) => { console.warn('Sem quadrinhos para este vídeo', e); this.broken.add(id); this.queue.delete(id); });
    this.running = false;
    if (this.queue.size) { this.running = true; void this.run(); }
  }

  private async serve(id: string) {
    const file = this.files.get(id);
    let input: Input | null = null;
    try {
      for (let requests = this.take(id); requests.size; requests = this.take(id)) {
        if (!file) return;
        input ??= openInput(file);
        const track = await input.getPrimaryVideoTrack();
        if (!track) return;
        const first = await track.getFirstTimestamp(), times = [...requests.keys()].sort((a, b) => a - b);
        let i = 0;
        for await (const shot of new CanvasSink(track, { height: HEIGHT }).canvasesAtTimestamps(times.map(t => Math.max(first, t)))) {
          const t = times[i++];
          if (shot) { this.keep(`${id}:${t}`, shot.canvas); for (const r of requests.get(t)!) if (r.wanted()) r.done(shot.canvas); }
          // Tocar e exportar vêm sempre antes.
          while (this.busy()) await new Promise(ok => setTimeout(ok, REST));
        }
      }
    } finally { input?.dispose(); }
  }

  /** Um lote pequeno por vez, para o que apareceu agora na tela não esperar o que já saiu dela. */
  private take(id: string) {
    const waiting = (this.queue.get(id) ?? []).filter(r => r.wanted()), batch = new Map<number, Request[]>();
    const rest: Request[] = [];
    for (const r of waiting.reverse()) {
      const ready = this.get(id, r.t), same = batch.get(r.t);
      if (ready) r.done(ready); else if (same) same.push(r); else if (batch.size < 24) batch.set(r.t, [r]); else rest.push(r);
    }
    if (rest.length) this.queue.set(id, rest.reverse()); else this.queue.delete(id);
    return batch;
  }

  private keep(key: string, picture: Picture) {
    this.kept.set(key, picture);
    if (this.kept.size > KEPT) this.kept.delete(this.kept.keys().next().value!);
  }
}
