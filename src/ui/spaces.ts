import { tr } from '../i18n';
import { $, h } from './dom';
import { icon, type IconName } from './icons';
import type { Shelf } from './library-panel';

export type Space = 'edit' | 'color' | 'sound' | 'scene' | 'agents' | 'film';
interface Setup { label: string; icon: IconName; shelf: Shelf | null; key: string }
/** Cada área arruma a tela para um trabalho; o projeto e a linha do tempo são sempre os mesmos. */
export const SPACES: Record<Space, Setup> = {
  edit: { label: 'Editar', icon: 'scissors', shelf: 'media', key: 'shift+1' },
  color: { label: 'Cor', icon: 'palette', shelf: 'looks', key: 'shift+2' },
  sound: { label: 'Áudio', icon: 'mixer', shelf: 'sound', key: 'shift+3' },
  scene: { label: '3D', icon: 'cube', shelf: 'scenes', key: 'shift+4' },
  agents: { label: 'Agentes', icon: 'agent', shelf: null, key: 'shift+5' },
  film: { label: 'Filme', icon: 'film', shelf: null, key: 'shift+6' },
};
const KEY = 'flipcut-area';

export const savedSpace = (): Space => { const v = localStorage.getItem(KEY); return v && Object.hasOwn(SPACES, v) ? v as Space : 'edit'; };

export function renderSpaces(current: Space, choose: (s: Space) => void) {
  localStorage.setItem(KEY, current);
  document.body.dataset.space = current;
  $('#spaces').replaceChildren(...(Object.keys(SPACES) as Space[]).map(id => h('button', { 'aria-pressed': id === current, 'data-space-id': id, onclick: () => choose(id) }, icon(SPACES[id].icon), tr(SPACES[id].label))));
}
