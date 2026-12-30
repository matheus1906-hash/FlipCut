import { freeName } from '../core/delivery';
import type { Place } from '../engine/export-queue';
import { download } from './dom';

type SavePicker = (o: { suggestedName: string }) => Promise<FileSystemFileHandle>;

/** Grava direto no disco quando possível: arquivos grandes não precisam caber na memória. */
export async function chooseFile(name: string): Promise<FileSystemFileHandle | null> {
  const pick = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  return pick ? pick.call(window, { suggestedName: name }) : null;
}
export const wasCancelled = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

export async function writeFile(handle: FileSystemFileHandle | null, name: string, body: ReadableStream<Uint8Array<ArrayBuffer>>) {
  if (handle) await body.pipeTo(await handle.createWritable()); else download(await new Response(body).blob(), name);
}

/** Um arquivo escolhido pela pessoa, ou um download quando o navegador não deixa escolher. */
export function placeAt(handle: FileSystemFileHandle | null, name: string): Place {
  return {
    name: handle?.name ?? name,
    // Se falhar ou for cancelado, o gravador é descartado e o arquivo anterior fica intacto.
    open: async () => handle ? handle.createWritable() : null,
    finish: async blob => { if (blob) download(blob, name); return blob ?? handle!.getFile(); },
    drop: async () => {},
  };
}

type Folder = FileSystemDirectoryHandle & { keys(): AsyncIterable<string> };
type FolderPicker = (o: { id: string; mode: 'readwrite' }) => Promise<Folder>;
export const canPickFolder = () => 'showDirectoryPicker' in window;
export const chooseFolder = () => (window as unknown as { showDirectoryPicker: FolderPicker }).showDirectoryPicker({ id: 'exportar', mode: 'readwrite' });
export type { Folder };

async function fresh(folder: Folder, name: string) {
  const taken = new Set<string>();
  for await (const key of folder.keys()) taken.add(key.toLowerCase());
  return folder.getFileHandle(freeName(name, n => taken.has(n.toLowerCase())), { create: true });
}
/** Um arquivo novo numa pasta. O nome livre só é procurado na hora de gravar, porque a fila pode criar outros antes. */
export function placeIn(folder: Folder, name: string): Place {
  let handle: FileSystemFileHandle | null = null;
  const place: Place = {
    name,
    open: async () => { handle ??= await fresh(folder, name); place.name = handle.name; return handle.createWritable(); },
    finish: () => handle!.getFile(),
    drop: async () => { if (handle) await folder.removeEntry(handle.name); },
  };
  return place;
}
export async function writeIn(folder: Folder, name: string, text: string | Blob) {
  const out = await (await fresh(folder, name)).createWritable();
  await out.write(text);
  await out.close();
}
