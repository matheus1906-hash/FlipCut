// Acha mídias que mudaram de lugar: percorre a pasta escolhida e compara nome e tamanho.
import type { Media } from '../core/types';
import { fromHandle } from '../engine/media-files';

type Dir = FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> };
const DEEPEST = 8, MOST_LOOKED = 50_000;
/** Primeiro o nome e o tamanho iguais; um arquivo só renomeado também serve se o tamanho, de mais de 100 kB, for o mesmo e único. */
export async function findMedia(folder: FileSystemDirectoryHandle, lost: readonly Media[], looked: (n: number) => void, signal: AbortSignal): Promise<Map<string, File>> {
  const found = new Map<string, File>(), sameSize = new Map<string, FileSystemFileHandle[]>();
  let count = 0;
  const walk = async (dir: Dir, depth: number): Promise<void> => {
    for await (const item of dir.values()) {
      signal.throwIfAborted();
      if (found.size === lost.length || count >= MOST_LOOKED) return;
      if (item.kind === 'directory') { if (depth < DEEPEST && !item.name.startsWith('.')) await walk(item as Dir, depth + 1).catch(e => { if (signal.aborted) throw e; }); continue; }
      if (++count % 200 === 0) looked(count);
      const handle = item as FileSystemFileHandle, end = item.name.slice(item.name.lastIndexOf('.')).toLowerCase(), likely = lost.filter(m => !found.has(m.id) && m.name.toLowerCase().endsWith(end));
      if (!likely.length) continue;
      const { size } = await handle.getFile().catch(() => ({ size: -1 }));
      for (const m of likely) if (m.size === size || !m.size) { if (m.name === item.name) found.set(m.id, await fromHandle(handle)); else if (m.size > 1e5) sameSize.set(m.id, [...sameSize.get(m.id) ?? [], handle]); }
    }
  };
  await walk(folder as Dir, 0);
  for (const m of lost) { const others = sameSize.get(m.id); if (!found.has(m.id) && others?.length === 1) found.set(m.id, await fromHandle(others[0])); }
  return found;
}
