// Desenha as prévias da biblioteca com o mesmo motor do app. Usada por scripts/build-stills.mjs.
import { SAMPLES } from '../../src/core/catalog/samples';
import { SCENES, fillScene } from '../../src/core/catalog/scenes';
import { TEMPLATES, buildTemplate } from '../../src/core/catalog/templates';
import { clipEnd, mainTrack, makeClip, makeSide, newProject, projectDuration } from '../../src/core/project';
import type { Media, Project } from '../../src/core/types';
import { Renderer } from '../../src/engine/renderer';
import { attachScenes } from '../../src/engine/scenes';

const [W, H] = [240, 135], PER_SECOND = 2;
const canvas = document.createElement('canvas'), renderer = new Renderer(canvas, () => null);
const videos = SAMPLES.filter(s => s.file.endsWith('.mp4'));
interface Shots { width: number; height: number; duration: number; frames: ImageBitmap[] }
const shots = new Map<string, Shots>();
const media = (id: string): Media => {
  const s = shots.get(id);
  return { id, name: id, kind: s ? 'video' : 'audio', size: 1, duration: s?.duration ?? 20, width: s?.width ?? 0, height: s?.height ?? 0, hasAudio: !s, thumb: '' };
};

function projectOf(id: string): Project {
  const template = TEMPLATES.find(t => t.id === id);
  if (template) return buildTemplate(template, template.clips.map(media), new Map(template.sounds.map(s => [s, media(s)])), x => x);
  const pictures = ['borboleta', 'coelho', 'floresta', 'deserto'], p = { ...newProject(), media: pictures.map(media) };
  mainTrack(p).clips = [makeClip(makeSide(null, { scene: fillScene(SCENES.find(s => s.id === id)!.make(), pictures), duration: 5 }))];
  return p;
}

const out = document.createElement('canvas');
out.width = W; out.height = H;
const g = out.getContext('2d')!;

Object.assign(window, { bench: {
  ids: () => ({ scenes: SCENES.map(s => s.id), templates: TEMPLATES.map(t => t.id), videos: videos.map(v => [v.id, v.file]) }),
  async load(id: string, urls: string[], width: number, height: number) {
    const frames = await Promise.all(urls.map(async u => createImageBitmap(await (await fetch(u)).blob())));
    shots.set(id, { width, height, duration: frames.length / PER_SECOND, frames });
  },
  /** `count` quadros espalhados pelo projeto. O primeiro é o mais representativo. */
  async draw(id: string, count: number) {
    const p = projectOf(id), full = projectDuration(p), big = Math.max(p.width, p.height);
    p.width = Math.round(p.width / big * 640); p.height = Math.round(p.height / big * 640);
    await attachScenes(renderer, p, () => null);
    const times = [full * 0.42, ...Array.from({ length: count - 1 }, (_, i) => full * (i + 0.5) / (count - 1))];
    return times.map(t => {
      renderer.render(p, Math.min(t, clipEnd(mainTrack(p).clips.at(-1) ?? { ...makeClip(makeSide(null)) }) - 0.05), l => {
        const s = l.media && shots.get(l.media.id);
        return s ? { image: s.frames[Math.min(s.frames.length - 1, Math.floor(l.source * PER_SECOND))], width: s.width, height: s.height } : null;
      });
      const k = Math.min(W / canvas.width, H / canvas.height), w = canvas.width * k, h = canvas.height * k;
      g.fillStyle = '#0b0c0e'; g.fillRect(0, 0, W, H);
      g.drawImage(canvas, (W - w) / 2, (H - h) / 2, w, h);
      return out.toDataURL('image/png');
    });
  },
} });
