// Cópias de estados anteriores do projeto, guardadas neste computador. As mídias são as mesmas, sem repetir arquivo.
import { projectDuration } from '../core/project';
import type { Project } from '../core/types';
import { validateProject } from '../core/validate';
import { EVERY, expired, printOf, type Reason, type VersionMark } from '../core/versions';
import * as storage from './storage';

export interface Version extends VersionMark { duration: number; clips: number; thumb: string }
interface Saved extends Version { project: Project }
const keyOf = (id: string, at: number) => `${id}/${at}`, timeOf = (key: string) => Number(key.slice(key.lastIndexOf('/') + 1));
const keysOf = async (id: string) => (await storage.keys('versions')).map(String).filter(k => k.startsWith(`${id}/`));
const read = async (id: string) => (await Promise.all((await keysOf(id)).map(k => storage.get<Saved>('versions', k)))).filter(v => v !== undefined);

export const versionsOf = async (id: string): Promise<Version[]> => (await read(id)).map(({ at, reason, duration, clips, thumb }) => ({ at, reason, duration, clips, thumb })).sort((a, b) => b.at - a.at);
export async function versionAt(id: string, at: number): Promise<Project> {
  const saved = await storage.get<Saved>('versions', keyOf(id, at));
  if (!saved) throw new Error('esta versão não está mais guardada');
  return validateProject(saved.project);
}

export async function keepVersion(id: string, project: Project, thumb: string, reason: Reason) {
  const old = await read(id), body = printOf(project);
  if (old.some(v => printOf(v.project) === body)) return;
  // Duas no mesmo milésimo não podem apagar uma à outra.
  let at = Date.now();
  while (old.some(v => v.at === at)) at++;
  await storage.put('versions', keyOf(id, at), { at, reason, thumb, project, duration: projectDuration(project), clips: project.tracks.reduce((n, t) => n + t.clips.length, 0) } satisfies Saved);
  for (const gone of expired([...old, { at, reason }], at)) await storage.remove('versions', keyOf(id, gone));
}
/** Já passou tempo bastante desde a última cópia de rotina? */
export async function isDue(id: string) { const times = (await keysOf(id)).map(timeOf); return !times.length || Date.now() - Math.max(...times) >= EVERY; }
export const dropVersions = async (id: string) => { for (const key of await keysOf(id)) await storage.remove('versions', key); };
/** Mídias que alguma versão ainda usa. */
export async function mediaInVersions(): Promise<Set<string>> {
  const used = new Set<string>();
  for (const key of await storage.keys('versions')) for (const m of (await storage.get<Saved>('versions', String(key)))?.project.media ?? []) used.add(m.id);
  return used;
}
