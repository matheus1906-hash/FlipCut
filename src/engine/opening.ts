import type { InputAudioTrack } from 'mediabunny';
import { MARKS, OPENING, PACE, type OpeningFacts } from '../core/opening';
import { differ, lookOf } from '../core/picture';
import { overlap } from '../core/platforms';
import { projectDuration } from '../core/project';
import { AudioMixer } from './audio';
import type { Material } from './exporter';
import { openInput } from './input';
import { Stills } from './stills';
import type { Library } from './library';
import { watchHeads } from './subjects';

const SMALL = 240, TINY = 32;
/** Diferença média que um olho percebe como outra imagem, e não como ruído. */
const CHANGED = 0.07;
export interface Seen { frames: ImageBitmap[]; facts: OpeningFacts }

async function loudest(material: Material, seconds: number): Promise<number> {
  const open: ReturnType<typeof openInput>[] = [];
  const track = (id: string): Promise<InputAudioTrack | null> => { const input = openInput(material.files.get(id)!); open.push(input); return input.getPrimaryAudioTrack(); };
  try {
    const sound = await new AudioMixer(material.project, track).render(0, seconds);
    let most = 0;
    for (let c = 0; c < sound.numberOfChannels; c++) for (const v of sound.getChannelData(c)) if (Math.abs(v) > most) most = Math.abs(v);
    return most;
  } finally { for (const input of open) input.dispose(); }
}

/** Procura na filmagem inteira, e não no corte: um rosto muito de perto não é reconhecido quando faltam as bordas. */
async function subjectsAtStart(p: Material['project'], lib: Library, cores: number, signal: AbortSignal) {
  const [{ boxes }] = await watchHeads(p, lib, [0], cores, signal, () => {});
  return boxes.filter(b => overlap(b, { x: 0, y: 0, width: 1, height: 1 }) > 0.002).length;
}

/** Desenha a abertura inteira em tamanho pequeno e mede o que importa nela. */
export async function watchOpening(material: Material, lib: Library, cores: number, signal: AbortSignal, onProgress: (ratio: number) => void): Promise<Seen> {
  const { project: p } = material, k = SMALL / Math.min(p.width, p.height), width = Math.round(p.width * k), height = Math.round(p.height * k), end = Math.min(OPENING, projectDuration(p)), count = Math.max(1, Math.floor(end * PACE));
  const stills = new Stills(material, width, height, signal), frames: ImageBitmap[] = [];
  const pixels = (image: ImageBitmap, w: number, h: number) => { const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!; g.drawImage(image, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
  try {
    const sound = loudest(material, Math.min(MARKS[0], end));
    sound.catch(() => {}); // o erro aparece no fim
    let first: Uint8ClampedArray | null = null, change: number | null = null;
    for (let i = 0; i < count; i++) {
      const image = await stills.at(i / PACE), now = pixels(image, TINY, TINY);
      frames.push(image);
      first ??= now;
      if (change === null && differ(first, now) > CHANGED) change = i / PACE;
      onProgress((i + 1) / count);
    }
    const look = lookOf(pixels(frames[0], width, height), width, height), subjects = await subjectsAtStart(p, lib, cores, signal);
    return { frames, facts: { look, subjects, change, sound: await sound } };
  } catch (e) { for (const f of frames) f.close(); throw e; } finally { stills.close(); }
}
