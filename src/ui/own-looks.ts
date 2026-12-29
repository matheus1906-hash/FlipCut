import type { ColorNode } from '../core/types';
import { nodeOrNull } from '../core/validate';

const KEY = 'flipcut.looks', MOST = 200;

/** Visuais guardados pela pessoa, disponíveis em qualquer projeto deste computador. */
export function ownLooks(): ColorNode[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(saved) ? saved.map(nodeOrNull).filter(n => n !== null) : [];
  } catch { return []; }
}
const save = (looks: ColorNode[]) => localStorage.setItem(KEY, JSON.stringify(looks.slice(-MOST)));

/** A LUT de arquivo fica de fora: ela pertence ao projeto. */
export function keepLook(n: ColorNode, name: string) { save([...ownLooks(), { ...structuredClone(n), id: crypto.randomUUID(), name, lutId: null }]); }
export function dropLook(id: string) { save(ownLooks().filter(n => n.id !== id)); }
