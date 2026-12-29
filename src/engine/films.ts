import { FILM_SIZE, isFilm } from '../core/catalog/films';
import type { Lut } from '../core/lut';
import { activeSide } from '../core/project';
import type { Project } from '../core/types';

const ready = new Map<string, Lut>(), coming = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
/** Avisa quando um perfil pedido durante o desenho chegar. */
export const onFilm = (fn: () => void) => { listeners.add(fn); };

const urlOf = (id: string) => new URL(`${import.meta.env.BASE_URL}films/${id}.bin`, location.origin).href.replace(/\/\.\//, '/');

async function fetchFilm(id: string) {
  const response = await fetch(urlOf(id));
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!response.ok || bytes.length !== FILM_SIZE ** 3 * 3) throw new Error(`perfil de filme danificado: ${id}`);
  ready.set(id, { size: FILM_SIZE, data: Float32Array.from(bytes, v => v / 255) });
  for (const fn of listeners) fn();
}

export function loadFilm(id: string): Promise<void> {
  if (!isFilm(id) || ready.has(id)) return Promise.resolve();
  let job = coming.get(id);
  if (!job) {
    job = fetchFilm(id).finally(() => coming.delete(id));
    coming.set(id, job);
  }
  return job;
}

/** Tabela pronta, ou null enquanto ela chega. */
export function filmLut(id: string): Lut | null {
  const lut = ready.get(id);
  if (!lut) void loadFilm(id).catch(e => console.error(e));
  return lut ?? null;
}

/** Antes de exportar: nenhum quadro pode sair sem a cor escolhida. */
export const loadFilms = (p: Project) => Promise.all([...new Set(p.tracks.flatMap(t => t.clips).flatMap(c => activeSide(c).nodes.map(n => n.film)))].map(loadFilm));
