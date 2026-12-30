import type { Material } from './exporter';
import type { FromStills, ToStills } from './still-worker';

/** Tira fotos do projeto pronto, uma por vez, fora da tela principal. */
export class Stills {
  private worker = new Worker(new URL('./still-worker.ts', import.meta.url), { type: 'module' });
  private line: Promise<unknown>;
  private fps: number;

  constructor(material: Material, width: number, height: number, private signal: AbortSignal) {
    this.fps = material.project.fps;
    this.line = this.ask({ picture: material, width, height });
    this.line.catch(() => {}); // o erro aparece em at()
  }

  /** Quadro mostrado no instante `t`, em segundos. */
  at(t: number): Promise<ImageBitmap> {
    const next = this.line.then(() => this.ask({ index: Math.max(0, Math.floor(t * this.fps + 1e-3)) })).then(m => { if (m.kind !== 'still') throw new Error('quadro não desenhado'); return m.image; });
    this.line = next;
    this.line.catch(() => {});
    return next;
  }
  close() { this.worker.terminate(); }

  private ask(message: ToStills) {
    return new Promise<FromStills>((ok, fail) => {
      this.signal.throwIfAborted();
      const stop = () => { this.close(); fail(this.signal.reason); };
      this.signal.addEventListener('abort', stop, { once: true });
      this.worker.onerror = e => fail(new Error(e.message || 'quadro não desenhado'));
      this.worker.onmessage = ({ data }: MessageEvent<FromStills>) => { this.signal.removeEventListener('abort', stop); if (data.kind === 'error') fail(new Error(data.message)); else ok(data); };
      this.worker.postMessage(message);
    });
  }
}
