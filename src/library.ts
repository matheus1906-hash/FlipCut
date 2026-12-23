import { ALL_FORMATS, BlobSource, CanvasSink, Input } from 'mediabunny';
import { uid, type Media, type Project } from './model';

// Os arquivos ficam no IndexedDB deste navegador: nada é enviado para servidor nenhum.

const db = new Promise<IDBDatabase>((ok, fail) => {
  const r = indexedDB.open('flipcut', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('files'); r.result.createObjectStore('state'); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
});

async function run<T>(store: 'files' | 'state', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) {
  const tx = (await db).transaction(store, mode);
  const req = fn(tx.objectStore(store));
  return new Promise<T>((ok, fail) => {
    tx.oncomplete = () => ok(req.result);
    tx.onerror = tx.onabort = () => fail(tx.error);
  });
}

export const saveProject = (p: Project) => run('state', 'readwrite', s => s.put(p, 'project'));
export const loadProject = () => run<Project | undefined>('state', 'readonly', s => s.get('project'));

/** Arquivos e imagens das mídias abertas. */
export class Library {
  readonly files = new Map<string, Blob>();
  readonly urls = new Map<string, string>();
  readonly images = new Map<string, ImageBitmap>();

  private async open(m: Media, file: Blob) {
    if (m.kind === 'image') this.images.set(m.id, await createImageBitmap(file));
    this.files.set(m.id, file);
    this.urls.set(m.id, URL.createObjectURL(file));
  }

  /** Reabre as mídias do projeto salvo. Devolve os nomes das que se perderam. */
  async restore(p: Project): Promise<string[]> {
    const lost: string[] = [];
    for (const m of p.media) {
      const file = await run<Blob | undefined>('files', 'readonly', s => s.get(m.id));
      if (file) await this.open(m, file); else lost.push(m.name);
    }
    return lost;
  }

  async clear() {
    for (const u of this.urls.values()) URL.revokeObjectURL(u);
    this.files.clear(); this.urls.clear(); this.images.clear();
    await run('files', 'readwrite', s => s.clear());
  }

  async import(file: File): Promise<Media> {
    const media = file.type.startsWith('image/') ? await probeImage(file) : await probeAV(file);
    await this.open(media, file);
    await run('files', 'readwrite', s => s.put(file, media.id));
    return media;
  }
}

async function probeImage(file: File): Promise<Media> {
  const bmp = await createImageBitmap(file);
  return { id: uid(), name: file.name, kind: 'image', duration: 0, width: bmp.width, height: bmp.height,
    hasAudio: false, thumb: thumbnail(bmp, bmp.width, bmp.height) };
}

async function probeAV(file: File): Promise<Media> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    if (!(await input.canRead())) throw new Error('formato não reconhecido ou arquivo danificado');
    const video = await input.getPrimaryVideoTrack();
    const audio = await input.getPrimaryAudioTrack();
    if (!video && !audio) throw new Error('nenhuma trilha de vídeo ou áudio');
    if (video && !(await video.canDecode())) throw new Error('o navegador não decodifica este formato de vídeo');
    const media: Media = {
      id: uid(), name: file.name, kind: video ? 'video' : 'audio', duration: await input.computeDuration(),
      width: 0, height: 0, hasAudio: !!audio && await audio.canDecode(), thumb: '',
    };
    if (video) {
      media.width = await video.getDisplayWidth();
      media.height = await video.getDisplayHeight();
      const at = Math.max(await video.getFirstTimestamp(), Math.min(1, media.duration / 3));
      const shot = await new CanvasSink(video, { width: 160 }).getCanvas(at);
      if (shot) media.thumb = thumbnail(shot.canvas, media.width, media.height);
    }
    return media;
  } finally { input.dispose(); }
}

function thumbnail(src: CanvasImageSource, w: number, h: number) {
  const c = document.createElement('canvas');
  c.height = 90; c.width = Math.max(1, Math.round(90 * w / h));
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7);
}
