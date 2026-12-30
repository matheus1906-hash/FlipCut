// Edição de cenas 3D: keyframes, cópias, exclusão e parentesco. Mexe só nos dados.
import { keyedAt } from './animate';
import { CAMERA_KEYS, SOLID_KEYS, makeSolid, needsOf, type Camera, type CameraKey, type Scene3D, type Solid, type SolidKey } from './scene';
import type { Ease, Handles, Keyframe } from './types';

const SAME = 1 / 120, GAP = 1 / 60;
type Keyed<K extends string> = { keys: Partial<Record<K, Keyframe[]>> } & Record<K, number>;

function put(list: Keyframe[] | undefined, t: number, v: number): Keyframe[] {
  const at = list?.find(k => Math.abs(k.t - t) < SAME);
  if (at) return list!.map(k => k === at ? { ...k, v } : k);
  return [...list ?? [], { t, v, ease: 'smooth' as Ease }].sort((a, b) => a.t - b.t);
}
/** O que já tem keyframes ganha um em `t`; o resto só muda de valor. */
export function setKeyed<K extends string>(o: Keyed<K>, key: K, t: number, v: number) {
  const list = o.keys[key];
  if (list?.length) o.keys[key] = put(list, t, v); else (o as Record<K, number>)[key] = v;
}
export const keyOn = (list: Keyframe[] | undefined, t: number) => !!list?.some(k => Math.abs(k.t - t) < SAME);
/** Cria ou apaga o keyframe de `t`. Sem nenhum, o valor daquele instante fica fixo. */
export function flipKey<K extends string>(o: Keyed<K>, key: K, t: number) {
  const list = o.keys[key], now = keyedAt(list, o[key], t);
  if (!keyOn(list, t)) { o.keys[key] = put(list, t, now); return; }
  const left = list!.filter(k => Math.abs(k.t - t) >= SAME);
  if (left.length) o.keys[key] = left; else { delete o.keys[key]; (o as Record<K, number>)[key] = now; }
}
/** Grava de uma vez posição, giro e escala, ou o enquadramento da câmera. */
export function keyAll(o: Solid | Camera, t: number, only?: readonly (SolidKey | CameraKey)[]) {
  const names = (only ?? ('kind' in o ? SOLID_KEYS : CAMERA_KEYS)) as readonly SolidKey[], x = o as unknown as Keyed<SolidKey>;
  for (const k of names) x.keys[k] = put(x.keys[k], t, keyedAt(x.keys[k], x[k], t));
}
/** Instantes com algum keyframe, sem repetir. */
export function momentsOf(o: { keys: object; modifiers?: { keys: Keyframe[][] }[] }): number[] {
  const all = [...Object.values(o.keys) as Keyframe[][], ...(o.modifiers ?? []).flatMap(m => m.keys)].flat().map(k => k.t).sort((a, b) => a - b);
  return all.filter((t, i) => !i || t - all[i - 1] > SAME);
}
const everyList = (o: { keys: object; modifiers?: { keys: Keyframe[][] }[] }, fn: (list: Keyframe[]) => Keyframe[]) => {
  const keys = o.keys as Record<string, Keyframe[]>;
  for (const k of Object.keys(keys)) { const list = fn(keys[k]); if (list.length) keys[k] = list; else delete keys[k]; }
  for (const m of o.modifiers ?? []) m.keys = m.keys.map(fn);
};
export const moveMoment = (o: { keys: object; modifiers?: { keys: Keyframe[][] }[] }, from: number, to: number) => everyList(o, list => {
  const moving = list.find(k => Math.abs(k.t - from) < SAME);
  return moving ? [...list.filter(k => k !== moving && Math.abs(k.t - to) >= SAME), { ...moving, t: to }].sort((a, b) => a.t - b.t) : list;
});
export const dropMoment = (o: { keys: object; modifiers?: { keys: Keyframe[][] }[] }, t: number) => everyList(o, list => list.filter(k => Math.abs(k.t - t) >= SAME));
export const easeMoment = (o: { keys: object; modifiers?: { keys: Keyframe[][] }[] }, t: number, ease: Ease) => everyList(o, list => list.map(k => Math.abs(k.t - t) < SAME ? { ...k, ease } : k));
/** Muda um ponto de uma só propriedade; não passa pelos vizinhos. Devolve onde ele ficou. */
export function shiftKey(list: Keyframe[], i: number, t: number, v: number, end: number): Keyframe[] {
  const low = i ? list[i - 1].t + GAP : 0, high = i + 1 < list.length ? list[i + 1].t - GAP : end;
  return list.map((k, n) => n === i ? { ...k, t: low > high ? k.t : Math.min(high, Math.max(low, t)), v } : k);
}
export const bendKey = (list: Keyframe[], i: number, curve: Handles): Keyframe[] => list.map((k, n) => n === i ? { ...k, ease: 'curve', curve } : k);

/** Copia objetos, mantendo entre as cópias as ligações que havia entre os originais. */
export function duplicate(scene: Scene3D, ids: readonly string[], shift = 0): string[] {
  const fresh = new Map(ids.map(id => [id, crypto.randomUUID()])), swap = (id: string) => fresh.get(id) ?? id;
  const copies = scene.solids.filter(s => fresh.has(s.id)).map(s => {
    const c = structuredClone(s);
    c.id = swap(s.id); c.parent = swap(s.parent); c.x += shift;
    for (const x of [...c.rules, ...c.modifiers]) x.target = swap(x.target);
    return c;
  });
  scene.solids.push(...copies);
  return copies.map(c => c.id);
}
/** Apaga objetos e solta quem dependia deles. */
export function remove(scene: Scene3D, ids: ReadonlySet<string>) {
  scene.solids = scene.solids.filter(s => !ids.has(s.id));
  if (ids.has(scene.camera.target)) scene.camera.target = '';
  for (const s of scene.solids) if (needsOf(s).some(id => ids.has(id)) || ids.has(s.parent)) {
    if (ids.has(s.parent)) s.parent = '';
    for (const x of [...s.rules, ...s.modifiers]) if (ids.has(x.target)) x.target = '';
  }
}
/** Lista em árvore: cada filho logo depois do pai. */
export function tree(scene: Scene3D): { solid: Solid; index: number; depth: number }[] {
  const out: { solid: Solid; index: number; depth: number }[] = [], known = new Set(scene.solids.map(s => s.id)), seen = new Set<string>();
  const add = (s: Solid, depth: number) => {
    if (seen.has(s.id)) return;
    seen.add(s.id);
    out.push({ solid: s, index: scene.solids.indexOf(s), depth });
    for (const c of scene.solids) if (c.parent === s.id) add(c, depth + 1);
  };
  for (const s of scene.solids) if (!s.parent || !known.has(s.parent)) add(s, 0);
  for (const s of scene.solids) add(s, 0); // quem ficou preso num círculo também aparece
  return out;
}
export const addSolid = (scene: Scene3D, kind: Solid['kind'], over: Partial<Solid> = {}) => { const s = makeSolid(kind, over); scene.solids.push(s); return s; };
