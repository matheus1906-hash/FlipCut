// Vê quem aparece ao longo de um clipe, para o enquadramento vertical.
import { CanvasSink, type WrappedCanvas } from 'mediabunny';
import { differ } from '../core/picture';
import type { Sight } from '../core/reframe';
import type { Media, Side } from '../core/types';
import { openInput } from './input';
import { SubjectFinder } from './subjects';

const WIDTH = 640, TINY = 24, EACH = 0.4, MOST = 150;
/** Diferença média entre duas olhadas que só uma troca de cena explica. */
const NEW_SCENE = 0.16, REFINE = 5;

export interface Watched { media: Media; file: Blob; side: Side }

const tiny = (source: CanvasImageSource) => {
  const g = new OffscreenCanvas(TINY, TINY).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(source, 0, 0, TINY, TINY);
  return g.getImageData(0, 0, TINY, TINY).data;
};

/** `cores` e `finder` são reaproveitados entre clipes: abrir as redes custa mais que olhar um quadro. */
export async function watchClip({ media, file, side }: Watched, finder: SubjectFinder, signal: AbortSignal, onProgress: (ratio: number) => void): Promise<Sight[]> {
  if (media.kind === 'image') return [{ t: 0, found: await finder.look(await createImageBitmap(file)), cut: false }];
  const input = openInput(file);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return [];
    const first = await track.getFirstTimestamp(), sink = new CanvasSink(track, { width: WIDTH, poolSize: 2 }), count = Math.max(1, Math.min(MOST, Math.ceil(side.duration / EACH)));
    const at = (t: number) => Math.max(first, side.in + t * side.speed), look = async (t: number): Promise<WrappedCanvas | null> => sink.getCanvas(at(t));
    const sights: Sight[] = [];
    let before: ReturnType<typeof tiny> | null = null, last = 0;
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted();
      let t = count === 1 ? 0 : i * side.duration / count;
      const shot = await look(t);
      if (!shot) continue;
      const found = await finder.look(await createImageBitmap(shot.canvas)), now = tiny(shot.canvas), cut = !!before && differ(before, now) > NEW_SCENE;
      if (cut) {
        // Acha o instante exato da troca, dividindo o intervalo ao meio.
        let low = last;
        for (let n = 0; n < REFINE; n++) {
          const half = (low + t) / 2, there = await look(half);
          if (there && differ(before!, tiny(there.canvas)) > NEW_SCENE / 2) t = half; else low = half;
        }
      }
      sights.push({ t, found, cut });
      before = now; last = i * side.duration / count;
      onProgress((i + 1) / count);
    }
    return sights;
  } finally { input.dispose(); }
}
