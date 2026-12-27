// Desenha as prévias da biblioteca com o mesmo motor do app. Usada por scripts/build-stills.mjs.
import { SAMPLES, isPicture } from '../../src/core/catalog/samples';
import { SCENES, fillScene } from '../../src/core/catalog/scenes';
import { TEMPLATES, buildTemplate } from '../../src/core/catalog/templates';
import { clipEnd, mainTrack, makeClip, makeSide, newProject, projectDuration } from '../../src/core/project';
import { makeScene, makeSolid } from '../../src/core/scene';
import type { Media, Project } from '../../src/core/types';
import { loadFonts } from '../../src/engine/fonts';
import { Renderer } from '../../src/engine/renderer';
import { attachScenes } from '../../src/engine/scenes';

const LONG = 240, PER_SECOND = 2;
const canvas = document.createElement('canvas'), renderer = new Renderer(canvas, () => null);
const videos = SAMPLES.filter(s => s.file.endsWith('.mp4')), photos = SAMPLES.filter(isPicture);
interface Shots { width: number; height: number; duration: number; frames: ImageBitmap[] }
const shots = new Map<string, Shots>();
const media = (id: string): Media => {
  const s = shots.get(id);
  return { id, name: id, kind: s ? s.frames.length > 1 ? 'video' : 'image' : 'audio', size: 1, duration: s?.duration ?? 20, width: s?.width ?? 0, height: s?.height ?? 0, hasAudio: !s, thumb: '' };
};

function projectOf(id: string): Project {
  const template = TEMPLATES.find(t => t.id === id);
  if (template) return buildTemplate(template, template.clips.map(media), new Map(template.sounds.map(s => [s, media(s)])), x => x);
  const pictures = ['borboleta', 'coelho', 'floresta', 'deserto'], p = { ...newProject(), media: pictures.map(media) };
  mainTrack(p).clips = [makeClip(makeSide(null, { scene: fillScene(SCENES.find(s => s.id === id)!.make(), pictures), duration: 5 }))];
  return p;
}

const out = document.createElement('canvas');
const g = out.getContext('2d', { willReadFrequently: true })!;
/** Quanto a imagem varia: tela preta ou lisa não representa o modelo. */
const detail = () => { const { data } = g.getImageData(0, 0, out.width, out.height); let sum = 0, square = 0, n = 0; for (let i = 0; i < data.length; i += 28, n++) { sum += data[i + 1]; square += data[i + 1] ** 2; } return Math.sqrt(square / n - (sum / n) ** 2); };

/** Capa da tela inicial: uma cena só dela, em alta resolução. */
const COVER = makeScene([
  makeSolid('icositetrachoron', { x: 2.1, y: 0.1, size: 1.32, thick: 0.05, finish: 'metal', color: '#ffb224', accent: '#ffe7b3' }), makeSolid('tesseract', { x: 2.1, y: 0.1, size: 0.7, thick: 0.12, finish: 'glow', color: '#4fc9de', accent: '#d9fbff', speed: -1 }),
  makeSolid('dust', { count: 16, color: '#ffcf70', accent: '#4fc9de', thick: 0.12, motion: 'float' }),
], { light: 'drama', brightness: 1.3, color: '#101a29', accent: '#050608', camera: { move: 'still', distance: 6.4, height: 0.5 } });

Object.assign(window, { bench: {
  async cover() {
    const p = { ...newProject(), width: 1920, height: 1080 };
    mainTrack(p).clips = [makeClip(makeSide(null, { scene: COVER, duration: 5 }))];
    await attachScenes(renderer, p, () => null);
    renderer.render(p, 2.2, () => null);
    return canvas.toDataURL('image/webp', 0.86);
  },
  ids: () => ({ scenes: SCENES.map(s => s.id), templates: TEMPLATES.filter(t => !t.theme).map(t => t.id), themed: TEMPLATES.filter(t => t.theme).map(t => [t.id, t.id.split('--')[0]]), videos: videos.map(v => [v.id, v.file]) }),
  async load(id: string, urls: string[], width: number, height: number) {
    const frames = await Promise.all(urls.map(async u => createImageBitmap(await (await fetch(u)).blob())));
    shots.set(id, { width, height, duration: frames.length / PER_SECOND, frames });
  },
  async loadPhotos(used: string[]) {
    const wanted = new Set(used.flatMap(id => TEMPLATES.find(t => t.id === id)?.clips ?? []));
    await Promise.all(photos.filter(x => wanted.has(x.id)).map(async x => { const f = await createImageBitmap(await (await fetch(`/samples/${x.file}`)).blob()); shots.set(x.id, { width: f.width, height: f.height, duration: 0, frames: [f] }); }));
  },
  /** `count` quadros espalhados pelo projeto. O primeiro é o mais representativo. */
  async draw(id: string, count: number, type = 'image/png') {
    const p = projectOf(id), full = projectDuration(p), big = Math.max(p.width, p.height);
    p.width = Math.round(p.width / big * 640); p.height = Math.round(p.height / big * 640);
    await loadFonts();
    await attachScenes(renderer, p, () => null);
    out.width = Math.round(p.width / 640 * LONG); out.height = Math.round(p.height / 640 * LONG);
    const shot = (t: number) => {
      renderer.render(p, Math.min(t, clipEnd(mainTrack(p).clips.at(-1) ?? { ...makeClip(makeSide(null)) }) - 0.05), l => {
        const s = l.media && shots.get(l.media.id);
        return s ? { image: s.frames[Math.max(0, Math.min(s.frames.length - 1, Math.floor(l.source * PER_SECOND)))], width: s.width, height: s.height } : null;
      });
      g.drawImage(canvas, 0, 0, out.width, out.height);
    };
    // A capa é o primeiro momento com imagem de verdade.
    let cover = 0.42, most = -1;
    // Explosão e raio duram um instante: vale o momento mais forte, não o primeiro bom.
    const brief = id.startsWith('film-') && id !== 'film-title-storm';
    for (const at of brief ? [0.06, 0.1, 0.15, 0.2, 0.3, 0.42, 0.55, 0.7] : [0.42, 0.3, 0.55, 0.7, 0.2]) { shot(full * at); const d = detail(); if (d > most) { most = d; cover = at; } if (!brief && d > 34) break; }
    return [full * cover, ...Array.from({ length: count - 1 }, (_, i) => full * (i + 0.5) / (count - 1))].map(t => { shot(t); return out.toDataURL(type, 0.72); });
  },
} });
