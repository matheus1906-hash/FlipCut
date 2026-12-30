// Biblioteca da pessoa: personagens, vinhetas, músicas e imagens que ela usa em vários projetos, com etiquetas. Só neste computador.
import type { Media, Project } from '../core/types';
import { mediaOrNull } from '../core/validate';
import * as storage from './storage';
import { mediaInVersions } from './versions';

export interface Asset { media: Media; tags: string[]; /** De onde vem o direito de usar. Vazio: não anotado. */ license: string; added: number }
const KEY = 'assets';
export const MOST_TAGS = 20, LONGEST_TAG = 40;

let queue: Promise<unknown> = Promise.resolve();
const inOrder = <T>(work: () => Promise<T>): Promise<T> => { const next = queue.then(work, work); queue = next.catch(() => {}); return next; };
const clean = (tags: readonly string[]) => [...new Map(tags.map(t => t.trim().slice(0, LONGEST_TAG)).filter(Boolean).map((t): [string, string] => [t.toLowerCase(), t])).values()].slice(0, MOST_TAGS);

export async function assets(): Promise<Asset[]> {
  const saved = await storage.get<Asset[]>('state', KEY) ?? [];
  return saved.flatMap(a => { const media = mediaOrNull(a?.media); return media ? [{ media, tags: clean(Array.isArray(a.tags) ? a.tags.map(String) : []), license: String(a.license ?? '').slice(0, 300), added: Number(a.added) || 0 }] : []; });
}
const change = (edit: (list: Asset[]) => Asset[]) => inOrder(async () => { await storage.put('state', KEY, edit(await assets())); });

/** Guarda uma mídia do projeto. O arquivo é o mesmo, não uma cópia. */
export const keepAsset = (media: Media, tags: readonly string[]) => change(list => [{ media: structuredClone(media), tags: clean(tags), license: media.credit ?? '', added: Date.now() }, ...list.filter(a => a.media.id !== media.id)]);
export const editAsset = (id: string, over: Partial<Pick<Asset, 'tags' | 'license'>>) => change(list => list.map(a => a.media.id === id ? { ...a, ...over, tags: clean(over.tags ?? a.tags) } : a));
/** Tira da biblioteca. O arquivo só é apagado se nenhum projeto o usa. */
export const dropAsset = (id: string) => inOrder(async () => {
  await storage.put('state', KEY, (await assets()).filter(a => a.media.id !== id));
  for (const key of await storage.keys('projects')) if ((await storage.get<Project>('projects', String(key)))?.media.some(m => m.id === id)) return;
  if ((await mediaInVersions()).has(id)) return;
  for (const store of ['files', 'levels', 'proxies', 'index'] as const) await storage.remove(store, id);
});

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Todas as palavras precisam aparecer no nome ou nas etiquetas, com ou sem acento. */
export function searchAssets(list: readonly Asset[], text: string, tag = ''): Asset[] {
  const words = plain(text).split(/\s+/).filter(Boolean);
  return list.filter(a => (!tag || a.tags.some(t => plain(t) === plain(tag))) && words.every(w => plain([a.media.name, ...a.tags].join(' ')).includes(w)));
}

const PIECE = 4 * 1024 * 1024;
/** Compara dois arquivos do mesmo tamanho, pedaço por pedaço. */
export async function sameFile(a: Blob, b: Blob): Promise<boolean> {
  if (a.size !== b.size) return false;
  for (let at = 0; at < a.size; at += PIECE) {
    const [x, y] = (await Promise.all([a, b].map(f => f.slice(at, at + PIECE).arrayBuffer()))).map(v => new Uint8Array(v));
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  }
  return true;
}
