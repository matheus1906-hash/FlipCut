import { CanvasSink } from 'mediabunny';
import { valueAt } from '../core/animate';
import { heads, type Subject } from '../core/subjects';
import type { Box } from '../core/platforms';
import { visualsAt } from '../core/plan';
import type { Project } from '../core/types';
import { openInput } from './input';
import type { Library } from './library';
import type { FromSubjects, ToSubjects } from './subject-worker';

const MAX_THREADS = 4, WIDTH = 640;

/** Detector aberto. As redes ocupam memória só enquanto ele existe. */
export class SubjectFinder {
  private worker = new Worker(new URL('./subject-worker.ts', import.meta.url), { type: 'module' });
  private ready: Promise<unknown>;
  constructor(cores: number, private signal: AbortSignal) {
    this.ready = this.ask({ models: new URL('models/detect/', document.baseURI).href, threads: Math.min(MAX_THREADS, cores) }, []);
    this.ready.catch(() => {}); // o erro aparece em look()
  }
  async look(image: ImageBitmap): Promise<Subject[]> {
    await this.ready;
    const reply = await this.ask({ image }, [image]);
    return reply.kind === 'found' ? reply.found : [];
  }
  /** Nomes do que aparece na imagem, pelo número da classe. */
  async things(image: ImageBitmap): Promise<number[]> {
    await this.ready;
    const reply = await this.ask({ image, things: true }, [image]);
    return reply.kind === 'things' ? reply.ids : [];
  }
  close() { this.worker.terminate(); }

  private ask(message: ToSubjects, moved: Transferable[]) {
    return new Promise<FromSubjects>((ok, fail) => {
      this.signal.throwIfAborted();
      this.signal.addEventListener('abort', () => { this.close(); fail(this.signal.reason); }, { once: true });
      this.worker.onerror = e => fail(new Error(e.message || 'a busca de rostos parou'));
      this.worker.onmessage = ({ data }: MessageEvent<FromSubjects>) => { if (data.kind === 'error') fail(new Error(data.message)); else ok(data); };
      this.worker.postMessage(message, moved);
    });
  }
}

/** Leva um retângulo da mídia para o lugar em que ela aparece no quadro. Giros pequenos não mudam a escolha e ficam de fora. */
export function boxOnScreen(p: Pick<Project, 'width' | 'height'>, media: { width: number; height: number }, place: { scale: number; x: number; y: number }, box: Box, mirror = false): Box {
  const k = Math.min(p.width / media.width, p.height / media.height) * place.scale, w = media.width * k / p.width, h = media.height * k / p.height;
  const x = mirror ? 1 - box.x - box.width : box.x;
  return { x: 0.5 + place.x - w / 2 + x * w, y: 0.5 + place.y - h / 2 + box.y * h, width: box.width * w, height: box.height * h };
}

/** Rostos e personagens que aparecem no quadro em cada instante pedido, já no lugar da tela. */
export async function watchHeads(p: Project, lib: Library, times: number[], cores: number, signal: AbortSignal, onProgress: (ratio: number) => void): Promise<{ t: number; boxes: Box[] }[]> {
  const finder = new SubjectFinder(cores, signal), inputs = new Map<string, { input: ReturnType<typeof openInput>; sink: Promise<{ sink: CanvasSink; first: number } | null> }>(), seen: { t: number; boxes: Box[] }[] = [];
  const pictureAt = async (id: string, t: number): Promise<ImageBitmap | null> => {
    const still = lib.images.get(id), file = lib.files.get(id);
    if (still) return createImageBitmap(still as ImageBitmapSource);
    if (!file) return null;
    let open = inputs.get(id);
    if (!open) {
      const input = openInput(file);
      open = { input, sink: input.getPrimaryVideoTrack().then(async track => track && { sink: new CanvasSink(track, { width: WIDTH, poolSize: 1 }), first: await track.getFirstTimestamp() }) };
      inputs.set(id, open);
    }
    const reader = await open.sink, shot = await reader?.sink.getCanvas(Math.max(reader.first, t));
    return shot ? createImageBitmap(shot.canvas) : null;
  };
  try {
    for (const t of times) {
      signal.throwIfAborted();
      const boxes: Box[] = [];
      for (const { layer } of visualsAt(p, t)) {
        const { media, side, local } = layer;
        if (!media || media.kind !== 'video' && media.kind !== 'image') continue;
        const image = await pictureAt(media.id, layer.source);
        if (!image) continue;
        const size = { width: image.width, height: image.height }, place = { scale: valueAt(side, 'scale', local), x: valueAt(side, 'x', local), y: valueAt(side, 'y', local) };
        boxes.push(...heads(await finder.look(image)).map(b => boxOnScreen(p, size, place, b, side.mirror)));
      }
      seen.push({ t, boxes });
      onProgress(seen.length / times.length);
    }
    return seen;
  } finally { finder.close(); for (const { input } of inputs.values()) input.dispose(); }
}
