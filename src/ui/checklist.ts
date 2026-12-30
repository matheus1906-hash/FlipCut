import { DEFAULT_CHECKS, LONGEST_CHECK, MOST_CHECKS, type CheckItem } from '../core/opening';
import type { Store } from '../core/store';
import type { Project } from '../core/types';
import { tr } from '../i18n';
import { h, toast } from './dom';
import { icon } from './icons';

const KEY = 'flipcut-conferir';
/** A lista guardada pela pessoa, ou a que vem no programa. */
function usual(): CheckItem[] {
  try {
    const own: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (Array.isArray(own)) return own.filter((x): x is string => typeof x === 'string').slice(0, MOST_CHECKS).map(text => ({ text: text.slice(0, LONGEST_CHECK), done: false }));
  } catch { /* lista estragada: vale a do programa */ }
  return DEFAULT_CHECKS.map(text => ({ text: tr(text), done: false }));
}
export const checksOfProject = (p: Project) => p.checks ?? usual();
export const pendingChecks = (p: Project) => p.checks ? p.checks.filter(c => !c.done).length : 0;

/** Lista para conferir antes de publicar: marca, edita, tira e acrescenta. */
export function checklist(store: Store, redraw: () => void): Node[] {
  const items = checksOfProject(store.project);
  const change = (edit: (list: CheckItem[]) => CheckItem[]) => { store.update(p => { p.checks = edit(structuredClone(checksOfProject(p))); }); redraw(); };
  const fresh = h('input', { type: 'text', maxLength: LONGEST_CHECK, placeholder: tr('Acrescentar um item'), 'aria-label': tr('Acrescentar um item') });
  fresh.onchange = () => { const text = fresh.value.trim(); if (text && items.length < MOST_CHECKS) change(list => [...list, { text, done: false }]); };
  return [h('ul', { className: 'checks' }, ...items.map((item, i) => {
    const box = h('input', { type: 'checkbox', checked: item.done, 'aria-label': item.text }), words = h('textarea', { rows: 1, value: item.text, maxLength: LONGEST_CHECK, 'aria-label': tr('Texto do item') });
    box.onchange = () => change(list => list.map((x, n) => n === i ? { ...x, done: box.checked } : x));
    words.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); words.blur(); } };
    words.onchange = () => change(list => words.value.trim() ? list.map((x, n) => n === i ? { ...x, text: words.value.replace(/\s+/g, ' ').trim() } : x) : list.filter((_, n) => n !== i));
    return h('li', { className: item.done ? 'done' : '' }, box, words, h('button', { className: 'tool', title: tr('Tirar da lista'), 'aria-label': tr('Tirar da lista'), onclick: () => change(list => list.filter((_, n) => n !== i)) }, icon('close')));
  })), fresh, h('button', { 'data-usual': '', onclick: () => { localStorage.setItem(KEY, JSON.stringify(checksOfProject(store.project).map(c => c.text))); toast(tr('Esta lista vai aparecer nos próximos projetos.')); } }, tr('Usar esta lista nos próximos'))];
}
