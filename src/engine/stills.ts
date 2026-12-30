import { coverScore, lookOf } from '../core/picture';
import { projectDuration } from '../core/project';
import { withCover } from '../core/shorts';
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

const TRIES = 8, SMALL = 200;
/** O quadro mais nítido e bem iluminado entre alguns espalhados pelo vídeo. */
export async function bestFrame(material: Material, signal: AbortSignal): Promise<number> {
  const { project: p } = material, k = SMALL / Math.min(p.width, p.height), width = Math.round(p.width * k), height = Math.round(p.height * k), end = projectDuration(p), stills = new Stills(material, width, height, signal);
  const canvas = new OffscreenCanvas(width, height), g = canvas.getContext('2d', { willReadFrequently: true })!;
  let best = { t: 0, score: -Infinity };
  try {
    for (let i = 0; i < TRIES; i++) {
      const t = end * (i + 0.5) / TRIES, image = await stills.at(t);
      g.drawImage(image, 0, 0); image.close();
      const score = coverScore(lookOf(g.getImageData(0, 0, width, height).data, width, height), 0);
      if (score > best.score) best = { t, score };
    }
    return best.t;
  } finally { stills.close(); }
}
/** Capa em JPEG, no tamanho do vídeo. */
export async function coverFile(material: Material, at: number, text: string, signal: AbortSignal): Promise<Blob> {
  const { width, height } = material.project, stills = new Stills({ ...material, project: withCover(material.project, at, text) }, width, height, signal);
  try {
    const image = await stills.at(at), canvas = new OffscreenCanvas(width, height);
    canvas.getContext('2d')!.drawImage(image, 0, 0); image.close();
    return await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.94 });
  } finally { stills.close(); }
}
