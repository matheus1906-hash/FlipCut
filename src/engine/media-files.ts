// Onde está o arquivo de cada mídia: uma cópia guardada no programa ou, se a pessoa preferir, só o caminho para o original dela.
import * as storage from './storage';

interface Link { link: FileSystemFileHandle; size: number; modified: number }
type Asking = FileSystemFileHandle & Partial<Record<'queryPermission' | 'requestPermission', (o: { mode: 'read' }) => Promise<PermissionState>>>;
const isLink = (v: unknown): v is Link => !!v && typeof v === 'object' && 'link' in v;
const KEY = 'flipcut-sem-copiar';
/** Projetos leves: usa o arquivo onde ele está. Só vale para mídias novas. */
export const usesOriginals = () => localStorage.getItem(KEY) === '1';
export const setUsesOriginals = (on: boolean) => localStorage.setItem(KEY, on ? '1' : '0');
export const canUseOriginals = () => typeof FileSystemFileHandle !== 'undefined' && 'showOpenFilePicker' in globalThis;

/** De onde veio cada arquivo aberto agora, para poder voltar a ele depois. */
const origins = new WeakMap<Blob, FileSystemFileHandle>();
export async function fromHandle(handle: FileSystemFileHandle): Promise<File> { const file = await handle.getFile(); origins.set(file, handle); return file; }

/** Guarda a mídia. Uma conversão do FlipCut não tem original fora do programa: é sempre copiada. */
export async function keepFile(id: string, file: Blob) {
  const link = usesOriginals() ? origins.get(file) : undefined;
  await storage.put('files', id, link ? { link, size: file.size, modified: (file as File).lastModified } satisfies Link : file);
}
/** Originais que existem, mas esperam a pessoa liberar o acesso: o navegador pede isso ao reabrir. */
export const locked = new Set<string>();
/** Só funciona logo depois de um clique. */
export async function unlockFiles(ids: readonly string[]) {
  for (const id of ids) {
    const saved = await storage.get<unknown>('files', id);
    if (isLink(saved) && await (saved.link as Asking).requestPermission?.({ mode: 'read' }) === 'granted') locked.delete(id);
  }
}
/** Null: não está aqui, mudou de lugar ou não é mais o mesmo arquivo. */
export async function readFile(id: string): Promise<Blob | null> {
  const saved = await storage.get<unknown>('files', id);
  if (saved instanceof Blob) return saved;
  if (!isLink(saved)) return null;
  try {
    const access = await (saved.link as Asking).queryPermission?.({ mode: 'read' }) ?? 'granted';
    if (access !== 'granted') { locked.add(id); return null; }
    locked.delete(id);
    const file = await fromHandle(saved.link);
    return file.size === saved.size && file.lastModified === saved.modified ? file : null;
  } catch { return null; }
}
export async function keptSize(id: string): Promise<{ bytes: number; linked: boolean } | null> {
  const saved = await storage.get<unknown>('files', id);
  return saved instanceof Blob ? { bytes: saved.size, linked: false } : isLink(saved) ? { bytes: saved.size, linked: true } : null;
}
export const hasFile = async (id: string) => (await storage.keys('files')).includes(id);
