// Projetos guardados no app. Cada um tem o seu lugar; as mídias podem ser divididas entre cópias do mesmo projeto.
import { projectDuration, uid } from '../core/project';
import type { Project } from '../core/types';
import { validateProject } from '../core/validate';
import { printOf } from '../core/versions';
import { assets } from './assets';
import * as storage from './storage';
import { dropVersions, isDue, keepVersion, mediaInVersions } from './versions';

export interface ProjectCard { id: string; name: string; updated: number; duration: number; width: number; height: number; clips: number; thumb: string }
const INDEX = 'index';

const cardOf = (id: string, p: Project, thumb: string): ProjectCard =>
  ({ id, name: p.name, updated: Date.now(), duration: projectDuration(p), width: p.width, height: p.height, clips: p.tracks.reduce((n, t) => n + t.clips.length, 0), thumb });

/** Uma gravação espera a outra: duas ao mesmo tempo perderiam uma das mudanças da lista. */
let queue: Promise<unknown> = Promise.resolve();
const inOrder = <T>(work: () => Promise<T>): Promise<T> => {
  const next = queue.then(work, work);
  queue = next.catch(() => {});
  return next;
};

async function readIndex(): Promise<ProjectCard[]> { return await storage.get<ProjectCard[]>('state', INDEX) ?? []; }

/** Do mais recente para o mais antigo. O projeto único das versões até 0.5 entra na lista na primeira vez. */
export const list = () => inOrder(async () => {
  let cards = await readIndex();
  const old = await storage.get<unknown>('state', 'project');
  if (old) {
    try {
      const p = validateProject(old), id = uid();
      if (p.media.length || projectDuration(p)) { await storage.put('projects', id, p); cards = [cardOf(id, p, p.media.find(m => m.thumb)?.thumb ?? ''), ...cards]; await storage.put('state', INDEX, cards); }
      await storage.remove('state', 'project');
    } catch (e) { console.error('O projeto da versão anterior não pôde ser aberto', e); }
  }
  return cards.sort((a, b) => b.updated - a.updated);
});

export const save = (id: string, p: Project, thumb: string) => inOrder(async () => {
  const cards = await readIndex(), saved = await storage.get<Project>('projects', id);
  // O estado anterior vira uma versão antes de ser trocado; falhar aqui não impede de salvar.
  if (saved && projectDuration(saved) && await isDue(id).catch(() => false)) await keepVersion(id, saved, cards.find(c => c.id === id)?.thumb ?? '', 'time').catch(e => console.error(e));
  await storage.put('projects', id, p);
  const before = cards.find(c => c.id === id);
  await storage.put('state', INDEX, [cardOf(id, p, thumb || before?.thumb || ''), ...cards.filter(c => c.id !== id)]);
});

export async function load(id: string): Promise<Project> {
  const saved = await storage.get<unknown>('projects', id);
  if (!saved) throw new Error('este projeto não está mais guardado');
  const project = validateProject(saved);
  // Projeto de uma versão antiga do programa: o original fica guardado antes de ser atualizado.
  if (printOf(project) !== printOf(saved)) await keepVersion(id, saved as Project, '', 'update').catch(e => console.error(e));
  return project;
}

export const rename = async (id: string, name: string) => {
  const p = await load(id), card = (await readIndex()).find(c => c.id === id);
  await save(id, { ...p, name }, card?.thumb ?? '');
};

export async function duplicate(id: string, name: string) {
  const p = await load(id), card = (await readIndex()).find(c => c.id === id);
  await save(uid(), { ...p, name }, card?.thumb ?? '');
}

/** Apaga o projeto e as cópias das mídias que nem outro projeto nem a biblioteca da pessoa usam. */
export const remove = (id: string) => inOrder(async () => {
  const saved = await storage.get<Project>('projects', id);
  await storage.remove('projects', id);
  await dropVersions(id);
  await storage.put('state', INDEX, (await readIndex()).filter(c => c.id !== id));
  const mine = new Set((saved?.media ?? []).map(m => m.id));
  for (const a of await assets()) mine.delete(a.media.id);
  for (const other of await storage.keys('projects')) for (const m of (await storage.get<Project>('projects', String(other)))?.media ?? []) mine.delete(m.id);
  for (const media of await mediaInVersions()) mine.delete(media);
  for (const media of mine) for (const store of ['files', 'levels', 'proxies', 'index'] as const) await storage.remove(store, media);
});
