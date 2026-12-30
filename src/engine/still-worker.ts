// Desenha quadros soltos do projeto, já com cor, efeitos e textos.
import { Painter, type Picture } from './painter';

export type ToStills = { picture: Picture; width: number; height: number } | { index: number };
export type FromStills = { kind: 'ready' } | { kind: 'still'; image: ImageBitmap } | { kind: 'error'; message: string };

const send = (m: FromStills, moved: Transferable[] = []) => (self as unknown as { postMessage(m: FromStills, t: Transferable[]): void }).postMessage(m, moved);
let painter: Painter;

self.onmessage = async ({ data }: MessageEvent<ToStills>) => {
  try {
    if ('picture' in data) { painter = new Painter(data.width, data.height); await painter.load(data.picture); send({ kind: 'ready' }); return; }
    let image: ImageBitmap | null = null;
    await painter.paint(data.index, data.index + 1, async () => { image = await createImageBitmap(painter.canvas); });
    send({ kind: 'still', image: image! }, [image!]);
  } catch (e) { send({ kind: 'error', message: e instanceof Error ? e.message : String(e) }); }
};
