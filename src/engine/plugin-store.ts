// Plugins instalados pela pessoa e pacotes que vêm com o app.
import { addEffects, effectById, removeEffect } from '../core/catalog/effects';
import { addTransitions, removeTransition, transitionById } from '../core/catalog/transitions';
import type { EffectType, TransitionType } from '../core/catalog/define';
import { parsePlugin, type PluginSet } from '../core/plugins';
import { activeSide } from '../core/project';
import type { Project } from '../core/types';
import * as storage from './storage';

const KEY = 'plugins';
export interface Installed { id: string; name: string; kind: 'effect' | 'transition'; text: string }
let installed: Installed[] = [];
export const installedPlugins = (): readonly Installed[] => installed;

const register = (name: string, text: string) => {
  const plugin = parsePlugin(name, text);
  if (plugin.kind === 'effect') addEffects([plugin.type]); else addTransitions([plugin.type]);
  return plugin;
};

/** Carrega os pacotes de fábrica e os plugins instalados antes. */
export async function loadPlugins() {
  const [effects, transitions] = await Promise.all([import('../core/catalog/packs/effects.json'), import('../core/catalog/packs/transitions.json')]);
  addEffects(effects.default as EffectType[]);
  addTransitions(transitions.default as TransitionType[]);
  installed = await storage.get<Installed[]>('state', KEY) ?? [];
  installed = installed.filter(x => { try { register(x.name, x.text); return true; } catch (e) { console.error(`Plugin ${x.name}`, e); return false; } });
}

/** `check` desenha o plugin uma vez: erros de código aparecem na instalação, não no meio da edição. */
export async function installPlugin(name: string, text: string, check: (p: { kind: 'effect' | 'transition'; id: string }) => void) {
  const { kind, type } = register(name, text);
  try { check({ kind, id: type.id }); } catch (e) { if (kind === 'effect') removeEffect(type.id); else removeTransition(type.id); throw e; }
  installed = [...installed.filter(x => x.id !== type.id), { id: type.id, name: type.label, kind, text }];
  await storage.put('state', KEY, installed);
  return type;
}
export async function uninstallPlugin(id: string) {
  removeEffect(id); removeTransition(id);
  installed = installed.filter(x => x.id !== id);
  await storage.put('state', KEY, installed);
}

/** Só o que o projeto usa vai para os processos de exportação, que não carregam os pacotes. */
export function pluginsOf(p: Project): PluginSet {
  const clips = p.tracks.flatMap(t => t.clips);
  const effects = new Set(clips.flatMap(c => activeSide(c).effects.map(e => e.type))), transitions = new Set(clips.flatMap(c => c.transition?.type ?? []));
  return { effects: [...effects].flatMap(id => { const e = effectById(id); return e?.module ? [e] : []; }), transitions: [...transitions].flatMap(id => { const t = transitionById(id); return t?.module ? [t] : []; }) };
}
