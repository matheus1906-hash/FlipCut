import { EFFECTS, defaultValues, effectById } from '../core/catalog/effects';
import type { Effect, Side } from '../core/types';
import { formatNumber, tr } from '../i18n';
import { h } from './dom';
import type { Fields } from './fields';
import { openGallery } from './gallery';
import { icon, type IconName } from './icons';

const show = (min: number, max: number) => (v: number) => max - min <= 2 && max <= 1 ? `${Math.round(v * 100)}%` : formatNumber(v, max - min > 20 ? 0 : 1);

/** Efeitos do clipe, aplicados de cima para baixo. */
export function effectsPage(f: Fields, side: Side): Node[] {
  const add = () => openGallery('Efeitos', EFFECTS, id => ({ effects: [{ type: id, on: true, values: defaultValues(effectById(id)!) }] }),
    id => f.change(s => { s.effects.push({ type: id, on: true, values: defaultValues(effectById(id)!) }); }));
  const move = (from: number, to: number) => f.change(s => { s.effects.splice(to, 0, ...s.effects.splice(from, 1)); });
  const tool = (name: IconName, label: string, disabled: boolean, onclick: () => void) =>
    h('button', { className: 'icon', title: tr(label), 'aria-label': tr(label), disabled, onclick }, icon(name));

  const card = (e: Effect, i: number) => {
    const type = effectById(e.type)!;
    return h('section', { className: `effect${e.on ? '' : ' off'}` },
      h('header', {},
        h('label', {}, h('input', { type: 'checkbox', checked: e.on, onchange: () => f.change(s => { s.effects[i].on = !s.effects[i].on; }) }), tr(type.label)),
        tool('up', 'Mover para cima', i === 0, () => move(i, i - 1)), tool('down', 'Mover para baixo', i === side.effects.length - 1, () => move(i, i + 1)),
        tool('trash', 'Apagar efeito', false, () => f.change(s => { s.effects.splice(i, 1); }))),
      ...type.params.map((q, k) => f.slider({ label: q.label, min: q.min, max: q.max, reset: q.initial, step: (q.max - q.min) / 200, show: show(q.min, q.max) },
        e.values[k], (s, v) => { s.effects[i].values[k] = v; })));
  };
  return [h('button', { className: 'wide', onclick: add }, icon('plus'), tr('Adicionar efeito')),
    ...(side.effects.length ? side.effects.map(card) : [h('p', { className: 'empty' }, tr('Combine quantos efeitos quiser. A ordem muda o resultado.'))])];
}
