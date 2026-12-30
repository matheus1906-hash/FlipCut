// Quanto cada projeto ocupa e o que pode sair sem perder nada. Só o que o FlipCut guardou: os arquivos da pessoa nunca são apagados.
import type { Project } from '../core/types';
import { assets } from './assets';
import { keptSize } from './media-files';
import type { ProjectCard } from './projects';
import { list } from './projects';
import * as storage from './storage';
import { mediaInVersions } from './versions';

export interface ProjectSpace { card: ProjectCard; /** Mídias só deste projeto. */ own: number; /** Mídias que outros projetos também usam. */ shared: number; /** Usadas de onde estão, sem cópia. */ linked: number; light: number; media: string[] }
export interface Space { projects: ProjectSpace[]; total: number; light: number; levels: number; unused: { ids: string[]; bytes: number } }

export async function measureSpace(): Promise<Space> {
  const cards = await list(), files = new Map<string, { bytes: number; linked: boolean }>(), light = new Map<string, number>(), users = new Map<string, number>(), used = new Map<string, string[]>();
  for (const key of await storage.keys('files')) { const size = await keptSize(String(key)); if (size) files.set(String(key), size); }
  for (const key of await storage.keys('proxies')) light.set(String(key), (await storage.get<Blob>('proxies', String(key)))?.size ?? 0);
  let levels = 0;
  for (const key of await storage.keys('levels')) levels += (await storage.get<Float32Array>('levels', String(key)))?.byteLength ?? 0;
  for (const c of cards) { const ids = [...new Set(((await storage.get<Project>('projects', c.id))?.media ?? []).map(m => m.id))]; used.set(c.id, ids); for (const id of ids) users.set(id, (users.get(id) ?? 0) + 1); }
  const kept = new Set([...users.keys(), ...(await assets()).map(a => a.media.id), ...await mediaInVersions()]), unused = [...new Set([...files.keys(), ...light.keys()])].filter(id => !kept.has(id));
  const copied = (id: string) => { const f = files.get(id); return f && !f.linked ? f.bytes : 0; }, sum = (ids: string[], of: (id: string) => number) => ids.reduce((n, id) => n + of(id), 0), lightOf = (id: string) => light.get(id) ?? 0;
  const projects = cards.map(card => {
    const media = used.get(card.id)!;
    return { card, media, own: sum(media.filter(id => users.get(id) === 1), copied), shared: sum(media.filter(id => users.get(id)! > 1), copied), linked: sum(media, id => files.get(id)?.linked ? files.get(id)!.bytes : 0), light: sum(media, lightOf) };
  }).sort((a, b) => b.own + b.light - a.own - a.light);
  const lightAll = sum([...light.keys()], lightOf);
  return { projects, light: lightAll, levels, total: sum([...files.keys()], copied) + lightAll + levels, unused: { ids: unused, bytes: sum(unused, id => copied(id) + lightOf(id)) } };
}

/** Mídias que nenhum projeto, versão ou biblioteca usa. Confere de novo na hora: algo pode ter mudado desde a medida. */
export async function clearUnused(): Promise<number> {
  const { unused } = await measureSpace();
  for (const id of unused.ids) for (const store of ['files', 'levels', 'proxies', 'index'] as const) await storage.remove(store, id);
  return unused.bytes;
}
/** Cópias leves e medidas de som: o programa refaz quando precisar. */
export async function clearLight(ids: readonly string[]) { for (const id of ids) await storage.remove('proxies', id); }
export const clearLevels = () => storage.clear('levels');
