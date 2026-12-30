import { AudioBufferSink, CanvasSink, type InputAudioTrack } from 'mediabunny';
import { parseCube, type Lut } from '../core/lut';
import { uid } from '../core/project';
import { LEVELS_PER_SECOND } from '../core/silence';
import type { Media, Project } from '../core/types';
import { closedFormat, convertCamera } from './camera';
import { openInput } from './input';
import { keepFile, readFile } from './media-files';
import { Proxies } from './proxies';
import * as storage from './storage';

export const MODEL_FILES = /\.(glb|fbx|obj|stl|ply|bvh)$/i;
const MODEL_LIMIT = 300 * 1024 * 1024;
const CAMERA_FILES = /\.(mxf|mov|mp4|m4v|mts|m2ts|ts|avi|mkv|dv|mpg|mpeg|gxf)$/i;
const LUT_LIMIT = 20 * 1024 * 1024;

/** Arquivos das mídias abertas e o que foi calculado a partir deles. */
export class Library {
  readonly files = new Map<string, Blob>();
  readonly urls = new Map<string, string>();
  readonly images = new Map<string, ImageBitmap>();
  readonly luts = new Map<string, Lut>();
  /** Volume ao longo do tempo: ondas na linha do tempo e detecção de silêncio. */
  readonly levels = new Map<string, Float32Array>();
  readonly proxies = new Proxies();
  onLevels = () => {};
  /** Arquivo de câmera em conversão agora. */
  converting: { name: string; progress: number } | null = null;
  onConvert = () => {};
  threads = 4;
  /** Um vídeo ficou disponível e ainda não tem cópia leve. */
  onVideo = (_media: Media, _file: Blob) => {};

  /** Reabre as mídias de um projeto. Devolve as que não estão neste computador. */
  async restore(p: Project): Promise<Media[]> {
    const missing: Media[] = [];
    for (const m of p.media) {
      if (this.files.has(m.id)) continue;
      const file = await readFile(m.id);
      if (!file) { missing.push(m); continue; }
      try { await this.open(m, file); } catch (e) { console.error(e); missing.push(m); }
    }
    return missing;
  }

  /** Fecha as mídias do projeto aberto. Elas continuam guardadas no computador. */
  close() {
    for (const url of this.urls.values()) URL.revokeObjectURL(url);
    for (const map of [this.files, this.urls, this.images, this.luts, this.levels]) map.clear();
    this.proxies.close();
  }

  /** Arquivo de uma mídia que não está no projeto aberto. */
  stored(id: string) { return readFile(id); }

  async import(file: File): Promise<Media> {
    const { media, playable } = await this.prepare(file);
    await this.adopt(media, playable);
    return media;
  }

  /** Abre um arquivo só enquanto esta biblioteca existir, sem guardar nada no computador. */
  async borrow(file: File): Promise<Media> {
    const { media, playable } = await this.prepare(file);
    await this.lend(media, playable);
    return media;
  }
  async lend(m: Media, file: Blob) {
    if (this.files.has(m.id)) return;
    if (m.kind === 'image') this.images.set(m.id, await createImageBitmap(file));
    this.files.set(m.id, file);
    this.urls.set(m.id, URL.createObjectURL(file));
  }

  /** Religa uma mídia perdida ao arquivo original. */
  async relink(media: Media, file: File) {
    const { media: real, playable } = await this.prepare(file);
    media.thumb ||= real.thumb;
    await this.adopt(media, playable);
  }

  /** Descobre o que é o arquivo; o que o navegador não toca vira uma cópia de edição. */
  async prepare(file: File): Promise<{ media: Media; playable: Blob }> {
    const closed = closedFormat(file.name);
    if (closed) throw new Error(closed);
    try { return { media: await probe(file), playable: file }; } catch (e) {
      if (!CAMERA_FILES.test(file.name) && !file.type.startsWith('video/')) throw e;
      this.converting = { name: file.name, progress: 0 };
      this.onConvert();
      try {
        const { file: copy } = await convertCamera(file, this.threads, progress => { this.converting = { name: file.name, progress }; this.onConvert(); });
        // Nome e tamanho continuam os do original, para religar depois.
        const media = await probe(new File([copy], file.name, { type: copy.type }));
        return { media: { ...media, size: file.size }, playable: copy };
      } finally { this.converting = null; this.onConvert(); }
    }
  }

  /** Associa um arquivo a uma mídia que já existe no projeto. */
  async adopt(media: Media, file: Blob) {
    await this.open(media, file);
    await keepFile(media.id, file);
  }

  private async open(m: Media, file: Blob) {
    if (m.kind === 'lut') this.luts.set(m.id, parseCube(await file.text()));
    if (m.kind === 'model') await (await import('./models')).checkModel(file);
    if (m.kind === 'image') this.images.set(m.id, await createImageBitmap(file));
    this.files.set(m.id, file);
    this.urls.set(m.id, URL.createObjectURL(file));
    if (m.kind === 'video' && !(await this.proxies.restore(m))) this.onVideo(m, file);
    if (m.hasAudio) void this.loadLevels(m, file).catch(e => console.error('Falha ao medir o áudio', e));
  }

  private async loadLevels(m: Media, file: Blob) {
    let levels = await storage.get<Float32Array>('levels', m.id);
    if (!levels) {
      levels = await measureLevels(file, m.duration);
      await storage.put('levels', m.id, levels);
    }
    if (this.files.get(m.id) !== file) return;
    this.levels.set(m.id, levels);
    this.onLevels();
  }
}

export function probe(file: File): Promise<Media> {
  if (/\.cube$/i.test(file.name)) return probeLut(file);
  if (MODEL_FILES.test(file.name)) return probeModel(file);
  return file.type.startsWith('image/') ? probeImage(file) : probeTimed(file);
}

const describe = (file: File, over: Partial<Media> & Pick<Media, 'kind'>): Media => ({
  id: uid(), name: file.name.slice(0, 200), size: file.size, duration: 0, width: 0, height: 0, hasAudio: false, thumb: '', ...over,
});

async function probeLut(file: File) {
  if (file.size > LUT_LIMIT) throw new Error('LUT grande demais');
  parseCube(await file.text());
  return describe(file, { kind: 'lut' });
}

async function probeModel(file: File) {
  if (file.size > MODEL_LIMIT) throw new Error('modelo 3D grande demais');
  return describe(file, { kind: 'model' });
}

async function probeImage(file: File) {
  const image = await createImageBitmap(file);
  const { width, height } = image;
  const thumb = thumbnail(image, width, height);
  image.close();
  return describe(file, { kind: 'image', width, height, thumb });
}

async function probeTimed(file: File) {
  const input = openInput(file);
  try {
    if (!(await input.canRead())) throw new Error('formato não reconhecido ou arquivo danificado');
    const video = await input.getPrimaryVideoTrack();
    const audio = await input.getPrimaryAudioTrack();
    if (!video && !audio) throw new Error('o arquivo não tem vídeo nem áudio');
    if (video && !(await video.canDecode())) throw new Error('este computador não decodifica o formato do vídeo');
    const media = describe(file, {
      kind: video ? 'video' : 'audio', duration: await input.computeDuration(), hasAudio: !!audio && await audio.canDecode(),
    });
    if (video) {
      media.width = await video.getDisplayWidth();
      media.height = await video.getDisplayHeight();
      const at = Math.max(await video.getFirstTimestamp(), Math.min(1, media.duration / 3));
      const shot = await new CanvasSink(video, { width: 240 }).getCanvas(at);
      if (shot) media.thumb = thumbnail(shot.canvas, media.width, media.height);
    }
    return media;
  } finally { input.dispose(); }
}

function thumbnail(source: CanvasImageSource, width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.height = 108;
  canvas.width = Math.min(480, Math.max(1, Math.round(108 * width / height)));
  canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.75);
}

export async function measureLevels(file: Blob, duration: number): Promise<Float32Array> {
  const input = openInput(file);
  try {
    const track = await input.getPrimaryAudioTrack() as InputAudioTrack;
    const count = Math.ceil(duration * LEVELS_PER_SECOND);
    const sums = new Float64Array(count), sizes = new Uint32Array(count);
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i += 4) { // uma em cada quatro amostras basta para o RMS
        const bin = Math.floor((timestamp + i / buffer.sampleRate) * LEVELS_PER_SECOND);
        if (bin < 0 || bin >= count) continue;
        sums[bin] += samples[i] ** 2;
        sizes[bin]++;
      }
    }
    return Float32Array.from(sums, (sum, i) => sizes[i] ? Math.sqrt(sum / sizes[i]) : 0);
  } finally { input.dispose(); }
}
