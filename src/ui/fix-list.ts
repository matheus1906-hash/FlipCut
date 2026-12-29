import type { Fix } from '../core/dictionary';
import { tr } from '../i18n';
import { h } from './dom';

export interface Suggestion { fix: Fix; /** O trecho em volta, para decidir com contexto. */ around: string }

/** Lista "antes → depois". Nada muda sem a marca da pessoa; as dúvidas começam desmarcadas. */
export function fixList(list: Suggestion[]) {
  const chosen = new Set(list.filter(s => s.fix.sure));
  const root = h('div', { className: 'fixes', role: 'group', 'aria-label': tr('Correções sugeridas') }, ...list.map(s => {
    const input = h('input', { type: 'checkbox', checked: chosen.has(s) });
    input.onchange = () => { if (input.checked) chosen.add(s); else chosen.delete(s); };
    return h('label', { className: 'fix' }, input, h('span', {}, h('del', {}, s.fix.from), ' → ', h('ins', {}, s.fix.to), ...(s.fix.sure ? [] : [' ', h('b', { className: 'doubtful' }, tr('confira'))]), h('small', {}, s.around)));
  }));
  return { root, chosen };
}
export const around = (words: string[], { at, count }: Fix) => `${at > 4 ? '… ' : ''}${words.slice(Math.max(0, at - 4), at + count + 4).join(' ').replace(/\s+/g, ' ').trim()}${at + count + 4 < words.length ? ' …' : ''}`;
