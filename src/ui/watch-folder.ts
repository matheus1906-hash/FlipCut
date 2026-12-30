// Pasta vigiada: só avisa e põe na lista o que chegou. Nada é montado, exportado nem publicado sem a pessoa mandar.
import { MOST_CUTS, VIDEO_FILES, dataNames, seenKey, settled, type Seen } from '../core/batch';
import * as storage from '../engine/storage';

type Dir = FileSystemDirectoryHandle & { entries(): AsyncIterable<[string, FileSystemHandle]>; queryPermission?(o: { mode: 'read' }): Promise<PermissionState>; requestPermission?(o: { mode: 'read' }): Promise<PermissionState> };
export interface Arrived { file: File; data: unknown }
const KEY = 'watched', EVERY = 4000, MOST_SEEN = 5000, DATA_LIMIT = 1024 * 1024;
interface Saved { folder: Dir; seen: string[] }

async function readFolder(folder: Dir) {
  const videos: { file: File; seen: Seen }[] = [], notes = new Map<string, FileSystemFileHandle>();
  for await (const [name, handle] of folder.entries()) {
    if (handle.kind !== 'file' || name.startsWith('.')) continue;
    if (/\.json$/i.test(name)) notes.set(name.toLowerCase(), handle as FileSystemFileHandle);
    else if (VIDEO_FILES.test(name) && videos.length < MOST_CUTS) { const file = await (handle as FileSystemFileHandle).getFile(); videos.push({ file, seen: { name, size: file.size, modified: file.lastModified } }); }
  }
  return { videos: videos.sort((a, b) => a.file.name.localeCompare(b.file.name)), notes };
}
async function dataFor(name: string, notes: Map<string, FileSystemFileHandle>): Promise<unknown> {
  for (const n of dataNames(name)) { const handle = notes.get(n.toLowerCase()); if (!handle) continue; try { const file = await handle.getFile(); if (file.size <= DATA_LIMIT) return JSON.parse(await file.text()); } catch { /* sem dados: a pessoa preenche */ } }
  return null;
}
/** Todos os vídeos que já estão numa pasta. */
export async function videosIn(folder: FileSystemDirectoryHandle): Promise<Arrived[]> {
  const { videos, notes } = await readFolder(folder as Dir);
  return Promise.all(videos.map(async ({ file }) => ({ file, data: await dataFor(file.name, notes) })));
}

/** Olha a pasta de tempos em tempos enquanto o programa está aberto. */
export class FolderWatch {
  folder: Dir | null = null;
  /** A pasta de antes existe, mas o sistema pede para confirmar o acesso. */
  asleep = false;
  private known = new Set<string>();
  private last: Seen[] = [];
  private timer = 0;
  private looking = false;
  constructor(private onNew: (list: Arrived[]) => void, private onChange: () => void) {}

  /** Volta a vigiar a pasta da última vez, se o acesso ainda valer. */
  async resume(ask = false) {
    const saved = await storage.get<Saved>('state', KEY).catch(() => undefined);
    if (!saved?.folder) return;
    const how = { mode: 'read' } as const, state = await (ask ? saved.folder.requestPermission?.(how) : saved.folder.queryPermission?.(how)) ?? 'granted';
    this.folder = saved.folder; this.known = new Set(saved.seen); this.asleep = state !== 'granted';
    if (!this.asleep) this.tick();
    this.onChange();
  }
  /** O que já está na pasta não conta como novo. */
  async start(folder: FileSystemDirectoryHandle) {
    this.stop();
    this.folder = folder as Dir;
    this.known = new Set((await readFolder(this.folder)).videos.map(v => seenKey(v.seen)));
    this.last = [];
    await this.save();
    this.tick();
    this.onChange();
  }
  stop() { clearTimeout(this.timer); this.timer = 0; this.folder = null; this.asleep = false; void storage.remove('state', KEY); this.onChange(); }

  private save() { return storage.put('state', KEY, { folder: this.folder, seen: [...this.known].slice(-MOST_SEEN) } satisfies Saved | { folder: null; seen: string[] }); }
  private tick() { clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.look(), EVERY); }
  private async look() {
    const { folder } = this;
    if (!folder || this.looking) return;
    this.looking = true;
    try {
      const { videos, notes } = await readFolder(folder), now = videos.map(v => v.seen), ready = new Set(settled(this.last, now, this.known).map(seenKey));
      this.last = now;
      if (ready.size && this.folder === folder) {
        for (const key of ready) this.known.add(key);
        this.onNew(await Promise.all(videos.filter(v => ready.has(seenKey(v.seen))).map(async ({ file }) => ({ file, data: await dataFor(file.name, notes) }))));
        await this.save();
      }
      if (this.folder === folder) this.tick();
    } catch (e) { console.warn(e); this.asleep = true; this.onChange(); } finally { this.looking = false; }
  }
}
