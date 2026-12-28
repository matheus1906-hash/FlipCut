import { sampleById, sampleUrl } from '../core/catalog/samples';
import { buildTemplate, type Template } from '../core/catalog/templates';
import { newProject, projectDuration } from '../core/project';
import type { Media, Project } from '../core/types';
import { Library } from '../engine/library';
import { Player } from '../engine/player';
import { Renderer } from '../engine/renderer';
import { tr } from '../i18n';

/** Largura do lado maior da prévia: nítida na janela e leve de tocar. */
const SIDE = 960;
const TYPES: Record<string, string> = { mp4: 'video/mp4', webp: 'image/webp', mp3: 'audio/mpeg' };

/** Vídeo, foto ou som do banco que vem com o programa. */
export async function fetchSample(id: string, signal?: AbortSignal): Promise<File> {
  const sample = sampleById(id), ending = sample.file.split('.').pop()!, response = await fetch(sampleUrl(sample), { signal });
  if (!response.ok) throw new Error('o exemplo não veio nesta instalação');
  return new File([await response.blob()], `${tr(sample.label)}.${ending}`, { type: TYPES[ending] });
}

/** Mídia da pessoa que serve de imagem num modelo. */
export const picturesOf = (p: Project, files: ReadonlyMap<string, Blob>): Media[] => p.media.filter(m => (m.kind === 'video' || m.kind === 'image') && files.has(m.id));

/** Toca um modelo montado de verdade, com som, sem mexer no projeto aberto nem guardar nada no computador. */
export class TemplatePreview {
  readonly canvas = document.createElement('canvas');
  private project = newProject();
  private lib = new Library();
  private renderer = new Renderer(this.canvas, id => this.lib.luts.get(id) ?? null, { deep: false });
  private player = new Player(this.renderer, this.lib, () => this.project);
  private samples = new Map<string, Promise<Media>>();
  private ending = new AbortController();
  private turn = 0;

  constructor(onFrame: () => void, onProblem: (e: unknown) => void) {
    this.player.ahead.pause(); // adiantar quadros usaria a máquina toda por alguns segundos de prévia
    this.player.onFrame = onFrame;
    this.player.onProblem = onProblem;
  }

  get playing() { return this.player.playing; }
  get time() { return this.player.time; }
  get duration() { return projectDuration(this.project); }
  toggle() { this.player.toggle(); }
  seek(t: number) { this.player.seek(t); }

  /** Monta com as mídias dadas ou, sem nenhuma, com os exemplos. Devolve falso se outra escolha veio antes de terminar. */
  async show(t: Template, own: { media: Media; file: Blob }[]): Promise<boolean> {
    const turn = ++this.turn;
    this.player.pause();
    const pictures = own.length ? await Promise.all(own.map(async ({ media, file }) => { await this.lib.lend(media, file); return media; })) : await Promise.all(t.clips.map(id => this.sample(id)));
    const sounds = new Map(await Promise.all(t.sounds.map(async id => [id, await this.sample(id)] as const)));
    if (turn !== this.turn || this.ending.signal.aborted) return false;
    this.project = buildTemplate(t, pictures, sounds, text => tr(text));
    this.player.setQuality(null, Math.min(1, SIDE / Math.max(this.project.width, this.project.height)));
    this.player.changed();
    this.player.seek(0);
    this.player.play();
    return true;
  }

  private sample(id: string) {
    const known = this.samples.get(id) ?? fetchSample(id, this.ending.signal).then(file => this.lib.borrow(file));
    this.samples.set(id, known);
    return known;
  }

  close() {
    this.ending.abort();
    this.player.dispose();
    this.renderer.dispose();
    this.lib.close();
  }
}
