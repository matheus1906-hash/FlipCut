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
