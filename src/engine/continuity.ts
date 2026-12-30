import { breaksBetween, cutKey, isPlainMove, sightOf, type Break, type Sight } from '../core/continuity';
import { activeSide, clipEnd, mainTrack } from '../core/project';
import type { Clip, Project } from '../core/types';
import type { Material } from './exporter';
import { Stills } from './stills';
import { SubjectFinder } from './subjects';

const SMALL = 360, AWAY = 0.12;
export interface CutCheck { key: string; at: number; breaks: Break[]; plain: boolean; before: ImageBitmap; after: ImageBitmap }

/** Só a imagem principal, sem letreiros nem camadas: eles mudam a cada corte de propósito. */
const bare = (p: Project): Project => ({ ...p, tracks: p.tracks.filter(t => t.kind === 'main').map(t => ({ ...t, clips: t.clips.map(c => ({ ...c, transition: null })) })) });
const isShot = (p: Project, c: Clip) => { const side = activeSide(c), kind = p.media.find(m => m.id === side.mediaId)?.kind; return kind === 'video' || kind === 'image'; };

export async function checkContinuity(material: Material, cores: number, onProgress: (ratio: number) => void, signal: AbortSignal): Promise<CutCheck[]> {
  const p = bare(material.project), clips = mainTrack(p).clips.filter(c => isShot(p, c)), cuts = clips.slice(1).flatMap((c, i) => Math.abs(c.start - clipEnd(clips[i])) < 0.05 ? [{ a: clips[i], b: c }] : []);
  if (!cuts.length) return [];
  const k = SMALL / Math.min(p.width, p.height), width = Math.round(p.width * k), height = Math.round(p.height * k), stills = new Stills({ ...material, project: p }, width, height, signal), finder = new SubjectFinder(cores, signal);
  const g = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  const look = async (t: number): Promise<{ sight: Sight; image: ImageBitmap }> => {
    const image = await stills.at(t), copy = await createImageBitmap(image);
    g.clearRect(0, 0, width, height); g.drawImage(image, 0, 0);
    return { sight: sightOf(g.getImageData(0, 0, width, height).data, width, height, await finder.look(copy)), image };
  };
  try {
    const out: CutCheck[] = [];
    for (const [i, { a, b }] of cuts.entries()) {
      signal.throwIfAborted();
      const before = await look(Math.max(a.start, clipEnd(a) - AWAY)), after = await look(Math.min(clipEnd(b) - 0.01, b.start + AWAY)), breaks = breaksBetween(before.sight, after.sight);
      if (breaks.length) out.push({ key: cutKey(a.id, b.id), at: b.start, breaks, plain: isPlainMove(breaks), before: before.image, after: after.image }); else { before.image.close(); after.image.close(); }
      onProgress((i + 1) / cuts.length);
    }
    return out;
  } finally { stills.close(); finder.close(); }
}
