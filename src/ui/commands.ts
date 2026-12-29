import { tr } from '../i18n';
import { $, h, plain } from './dom';
import { icon, type IconName } from './icons';

export interface Command {
  id: string; label: string; run: () => unknown;
  /** Atalhos como "mod+shift+z"; "mod" é Ctrl, ou Command no Mac. */
  keys?: string[]; icon?: IconName; enabled?: () => boolean;
}

/** O teclado do MacBook não tem Home, End nem Del. */
export const MAC = navigator.platform.startsWith('Mac');
const KEY_NAMES: Record<string, string> = {
  mod: MAC ? '⌘' : 'Ctrl', shift: MAC ? '⇧' : 'Shift', space: 'Espaço', arrowleft: '←', arrowright: '→', delete: 'Del', backspace: '⌫', home: 'Home', end: 'End',
};
export const showKeys = (combo: string) => combo.split('+').map(k => tr(KEY_NAMES[k] ?? k.toUpperCase())).join(' ');

const TYPING = 'textarea, select, input:not([type=range]):not([type=checkbox])';

/** Lista única de ações: alimenta botões, atalhos e a busca de comandos. */
export class Commands {
  private buttons: [HTMLButtonElement, Command][] = [];

  constructor(readonly all: Command[]) {
    addEventListener('keydown', e => this.onKey(e));
  }

  get(id: string) { return this.all.find(c => c.id === id)!; }

  /** Põe botões de ícone, na ordem dada, dentro de `parent`. */
  mount(parent: HTMLElement, ids: string[], withText = false) {
    for (const id of ids) {
      const c = this.get(id);
      const button = h('button', { id: document.getElementById(`cmd-${id}`) ? '' : `cmd-${id}`, 'data-cmd': id, onclick: () => c.run() }, icon(c.icon!));
      if (withText) button.append(h('span')); else button.className = 'icon';
      parent.append(button);
      this.buttons.push([button, c]);
    }
  }

  /** Escreve os nomes no idioma atual. */
  translate() {
    for (const [button, c] of this.buttons) {
      const label = tr(c.label);
      button.title = c.keys ? `${label} (${showKeys(c.keys[0])})` : label;
      button.setAttribute('aria-label', label);
      const text = button.querySelector('span');
      if (text) text.textContent = label;
    }
  }

  refresh() { for (const [button, c] of this.buttons) button.disabled = c.enabled ? !c.enabled() : false; }

  private onKey(e: KeyboardEvent) {
    const el = e.target as HTMLElement;
    if (document.querySelector('dialog[open]') || e.altKey) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key === ' ' ? 'space' : e.key.toLowerCase();
    if (el.matches(TYPING) && !(mod && key === 'k')) return;
    if (el.matches('input[type=range], [role=slider]') && key.startsWith('arrow')) return;
    // Enter e espaço num botão com foco continuam sendo do botão, exceto o espaço, que reproduz.
    const combo = [mod && 'mod', e.shiftKey && 'shift', key].filter(Boolean).join('+');
    const command = this.all.find(c => c.keys?.includes(combo));
    if (!command) return;
    e.preventDefault();
    if (command.enabled?.() ?? true) command.run();
  }
}

/** Busca de comandos: tudo que o app faz, a poucas letras de distância. */
export function openPalette(commands: Command[]) {
  const input = h('input', { type: 'text', placeholder: tr('O que você quer fazer?'), 'aria-label': tr('Buscar comando') });
  const list = h('div', { className: 'results' });
  const dialog = h('dialog', { className: 'palette' }, input, list);
  let found: Command[] = [], index = 0;

  const choose = (c: Command | undefined) => { dialog.close(); if (c) c.run(); };
  const draw = () => {
    list.replaceChildren(...found.length ? found.map((c, i) => h('button', {
      className: i === index ? 'current' : '', onclick: () => choose(c),
    }, ...(c.icon ? [icon(c.icon)] : []), h('span', {}, tr(c.label)), ...(c.keys ? [h('kbd', {}, showKeys(c.keys[0]))] : [])))
      : [h('p', { className: 'hint' }, tr('Nenhum comando encontrado. Tente outra palavra.'))]);
    list.querySelector('.current')?.scrollIntoView({ block: 'nearest' });
  };
  const search = () => {
    const words = plain(input.value).split(/\s+/);
    found = commands.filter(c => (c.enabled?.() ?? true) && words.every(w => plain(tr(c.label)).includes(w)));
    index = 0;
    draw();
  };
  input.oninput = search;
  dialog.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); choose(found[index]); return; }
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step || !found.length) return;
    e.preventDefault();
    index = (index + step + found.length) % found.length;
    draw();
  };
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  dialog.onclose = () => dialog.remove();
  $('body').append(dialog);
  dialog.showModal();
  search();
}
