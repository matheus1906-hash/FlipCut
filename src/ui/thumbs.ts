import { makeClip, makeSide, newProject } from '../core/project';
import type { Media, Side } from '../core/types';
import { filmLut } from '../engine/films';
import { Renderer } from '../engine/renderer';

const [W, H] = [192, 108];
const MIN_SHADES = 40;
const CLIP = 2, TRANSITION = 1.2;

const image = (id: string): Media => ({ id, name: id, kind: 'image', size: 0, duration: 0, width: W, height: H, hasAudio: false, thumb: '' });

function scene(sky: [string, string, string], sun: string, hill: string) {
  const canvas = new OffscreenCanvas(W, H), g = canvas.getContext('2d')!;
  const light = g.createLinearGradient(0, 0, 0, H);
  sky.forEach((c, i) => light.addColorStop(i / 2, c));
  g.fillStyle = light; g.fillRect(0, 0, W, H);
  g.fillStyle = sun; g.beginPath(); g.arc(130, 38, 15, 0, 7); g.fill();
  for (const [x, y, r, shade] of [[30, 130, 70, 0.55], [150, 150, 90, 0.8], [90, 165, 84, 1]]) {
    g.globalAlpha = shade; g.fillStyle = hill; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  return canvas;
}

/** Desenha amostras de efeitos, visuais e transições com a imagem do próprio projeto. */
export class Thumbs {
  private renderer = new Renderer(new OffscreenCanvas(W, H), () => null, { deep: false });
  private second = scene(['#13315c', '#8a4f9e', '#f2a65a'], '#ffe9b0', '#123026');

  private first: OffscreenCanvas = this.second;

  /** Usa a imagem que está na tela como amostra. */
  retake(view: HTMLCanvasElement) {
    const small = new OffscreenCanvas(W, H), g = small.getContext('2d', { willReadFrequently: true })!;
    if (view.width && view.height) {
      const k = Math.max(W / view.width, H / view.height);
      g.drawImage(view, (W - view.width * k) / 2, (H - view.height * k) / 2, view.width * k, view.height * k);
    }
    // Telas vazias ou de poucas cores não mostram o que um efeito faz: nesse caso vale mais a paisagem de exemplo.
    const { data } = g.getImageData(0, 0, W, H), shades = new Set<number>();
    for (let i = 0; i < data.length; i += 4) shades.add((data[i] >> 4) << 8 | (data[i + 1] >> 4) << 4 | data[i + 2] >> 4);
    this.first = shades.size < MIN_SHADES ? scene(['#1f5fa8', '#8fc7e8', '#fbe3c0'], '#fff6d8', '#2f6b46') : small;
  }

  /** Desenhar agora não vai travar a tela? */
  ready(what: Partial<Side> | { transition: string }) {
    return 'transition' in what ? this.renderer.warm([], what.transition) : (what.nodes ?? []).every(n => !n.film || filmLut(n.film)) && this.renderer.warm((what.effects ?? []).map(e => e.type));
  }

  /** `at` vai de 0 a 1 e move a animação. */
  draw(target: CanvasRenderingContext2D, what: Partial<Side> | { transition: string }, at: number) {
    const p = { ...newProject(), width: W, height: H, media: [image('a'), image('b')] };
    const clips = p.media.map(m => makeClip(makeSide(m, { duration: CLIP })));
    clips[1].start = CLIP;
    let time = 0.3 + at * (CLIP - 0.4);
    if ('transition' in what) {
      clips[1].transition = { type: what.transition, duration: TRANSITION };
      time = CLIP + at * TRANSITION * 0.999;
    } else Object.assign(clips[0].sides[0], what);
    // Um título não tem imagem própria: aparece sobre a do projeto.
    const text = 'mediaId' in what && what.mediaId === null;
    p.tracks.find(t => t.kind === 'main')!.clips = clips;
    if (text) {
      const back = makeClip(makeSide(p.media[0], { duration: CLIP }));
      p.tracks.find(t => t.kind === 'main')!.clips = [back];
      p.tracks.find(t => t.kind === 'video')!.clips = [makeClip({ ...clips[0].sides[0], mediaId: null })];
      time = 0.05 + at * (CLIP - 0.1);
    }
    this.renderer.render(p, time, l => ({ image: l.media!.id === 'a' ? this.first : this.second, width: W, height: H }));
    target.drawImage(this.renderer.canvas, 0, 0, target.canvas.width, target.canvas.height);
  }

  dispose() { this.renderer.dispose(); }
}
