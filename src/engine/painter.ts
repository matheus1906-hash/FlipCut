// Desenha quadros do projeto fora da tela principal. A exportação e os quadros adiantados da visualização usam este mesmo código.
import type { Input } from 'mediabunny';
import { addEffects } from '../core/catalog/effects';
import { addTransitions } from '../core/catalog/transitions';
import { parseCube, type Lut } from '../core/lut';
import { layersAt } from '../core/plan';
import type { PluginSet } from '../core/plugins';
import { activeSide } from '../core/project';
import type { Project } from '../core/types';
import { loadFilms } from './films';
import { loadFonts } from './fonts';
import { FrameReader } from './frames';
import { Grading } from './grading';
import { openInput } from './input';
import { Renderer } from './renderer';
import { attachScenes } from './scenes';

export interface Picture { project: Project; files: Map<string, Blob>; plugins: PluginSet }

/** Só corte, posição e texto cabem em 8 bits por canal sem perda; cor e efeitos pedem 16, que custam o dobro. */
const needsDeepColor = (p: Project) => p.tracks.some(t => t.kind !== 'audio' && t.clips.some(c => {
  const s = activeSide(c);
  return !!s.profile || s.blur > 0 || s.fillBlur || s.chroma.on || c.transition !== null || s.effects.some(e => e.on) || Grading.active(s.nodes, null).length > 0;
}));

export class Painter {
  readonly canvas: OffscreenCanvas;
  private renderer: Renderer;
  private inputs = new Map<string, Input>();
  private images = new Map<string, ImageBitmap>();
  private luts = new Map<string, Lut>();
  private job!: Picture;

  constructor(width: number, height: number) {
    this.canvas = new OffscreenCanvas(width, height);
    this.renderer = new Renderer(this.canvas, id => this.luts.get(id) ?? null, { keep: false });
  }

  /** Recebe o projeto, ou uma versão nova dele: o que já estava aberto continua. */
  async load(job: Picture) {
    this.job = job;
    addEffects(job.plugins.effects);
    addTransitions(job.plugins.transitions);
    for (const m of job.project.media) {
      const file = job.files.get(m.id);
      if (file && m.kind === 'image' && !this.images.has(m.id)) this.images.set(m.id, await createImageBitmap(file));
      if (file && m.kind === 'lut' && !this.luts.has(m.id)) this.luts.set(m.id, parseCube(await file.text()));
    }
    await Promise.all([loadFonts(), loadFilms(job.project)]);
    this.renderer.setDeep(needsDeepColor(job.project));
    await attachScenes(this.renderer, job.project, id => job.files.get(id) ?? null);
  }

  /**
   * Desenha os quadros de `from` até antes de `to`, em ordem. `each` captura cada um logo depois do desenho; devolver false para.
   * Devolve quanto esperou, em ms, por leitura, desenho e gravação.
   */
  async paint(from: number, to: number, each: (index: number) => Promise<boolean | void>) {
    const spent = { read: 0, draw: 0, write: 0 };
    let mark = performance.now();
    const lap = (stage: keyof typeof spent) => { const now = performance.now(); spent[stage] += now - mark; mark = now; };
    const { canvas, job: { project: p } } = this;
    const reader = new FrameReader(p, id => this.open(id));
    // O próximo quadro é decodificado enquanto este é desenhado e gravado.
    const read = (i: number) => { const frames = reader.read(layersAt(p, i / p.fps), i, to); frames.catch(() => {}); return frames; };
    let next = read(from);
    try {
      for (let i = from; i < to; i++) {
        const frames = await next;
        lap('read');
        if (i + 1 < to) next = read(i + 1);
        this.renderer.render(p, i / p.fps, ({ clip, media }) => {
          const image = media!.kind === 'image' ? this.images.get(media!.id) : undefined;
          return image ? { image, width: image.width, height: image.height, still: true } : frames.get(clip.id) ?? null;
        }, canvas.width, canvas.height);
        for (const frame of frames.values()) frame.close();
        lap('draw');
        if (await each(i) === false) break;
        lap('write');
      }
    } finally {
      // O quadro adiantado pode ter chegado depois da parada.
      void next.then(frames => { for (const f of frames.values()) f.close(); }, () => {});
      await reader.close().catch(() => {});
    }
    return spent;
  }

  private open(mediaId: string): Input {
    let input = this.inputs.get(mediaId);
    if (!input) {
      input = openInput(this.job.files.get(mediaId)!);
      this.inputs.set(mediaId, input);
    }
    return input;
  }
}
