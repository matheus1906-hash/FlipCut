import { allEffects, defaultValues, effectById } from '../core/catalog/effects';
import type { EffectParam } from '../core/catalog/define';
import type { Effect, Side } from '../core/types';
import { formatNumber, tr } from '../i18n';
import { h } from './dom';
import type { Fields } from './fields';
import { openGallery } from './gallery';
import { icon, type IconName } from './icons';

/** Mostra o valor na unidade do parâmetro. */
const show = ({ min, max, unit }: EffectParam) => (v: number) =>
  unit === '%' || !unit && max - min <= 2 && max <= 1 ? `${Math.round(v * 100)}%`
    : unit === 'Hz' && v >= 1000 ? `${formatNumber(v / 1000, 1)} kHz` : `${formatNumber(v, max - min > 20 ? 0 : 1)}${unit ? ` ${unit}` : ''}`;
/** Frequências andam por oitavas: metade do controle fica nos graves e médios, como no ouvido. */
const LOG = { to: (q: EffectParam, v: number) => Math.log(v / q.min) / Math.log(q.max / q.min), from: (q: EffectParam, k: number) => q.min * (q.max / q.min) ** k };
const isWide = (q: EffectParam) => q.unit === 'Hz' && q.min > 0 && q.max / q.min > 8;

interface Card {
  effect: Effect; index: number; count: number;
  /** null quando o efeito não está instalado neste computador. */
  label: string | null; params: EffectParam[];
  /** Primeiro parâmetro mostrado como controle; os anteriores aparecem em `extra`. */
  from?: number; extra?: Node[];
  live(fn: (list: Effect[]) => void): void; change(fn: (list: Effect[]) => void): void;
}

/** Cartão de um efeito, de imagem ou de som: ligar, mudar a ordem, apagar e ajustar. */
export function effectCard(f: Fields, { effect: e, index: i, count, label, params, from = 0, extra = [], live, change }: Card) {
  const tool = (name: IconName, title: string, disabled: boolean, onclick: () => void) =>
    h('button', { className: 'icon', title: tr(title), 'aria-label': tr(title), disabled, onclick }, icon(name));
  const move = (to: number) => change(l => { l.splice(to, 0, ...l.splice(i, 1)); });
  const control = (q: EffectParam, k: number) => {
    const set = (v: number) => live(l => { l[i].values[k] = v; });
    if (q.steps) return f.row(q.label, f.select(String(Math.round(e.values[k])), Object.fromEntries(q.steps.map((s, n) => [String(n + q.min), s])), v => change(l => { l[i].values[k] = Number(v); })));
    const wide = isWide(q), text = show(q);
    const { input, output } = f.range(wide ? { label: q.label, min: 0, max: 1, reset: LOG.to(q, q.initial), step: 0.002, show: v => text(LOG.from(q, v)) }
      : { label: q.label, min: q.min, max: q.max, reset: q.initial, step: (q.max - q.min) / 200, show: text }, wide ? LOG.to(q, e.values[k]) : e.values[k], v => set(wide ? LOG.from(q, v) : v));
    return h('div', { className: 'field' }, h('span', { title: tr(q.label) }, tr(q.label)), input, output);
  };
  return h('section', { className: `effect${e.on ? '' : ' off'}` },
    h('header', {},
      h('label', {}, h('input', { type: 'checkbox', checked: e.on, onchange: () => change(l => { l[i].on = !l[i].on; }) }), label ? tr(label) : tr('{name} (plugin não instalado)', { name: e.type })),
      tool('up', 'Mover para cima', i === 0, () => move(i - 1)), tool('down', 'Mover para baixo', i === count - 1, () => move(i + 1)),
      tool('trash', 'Apagar efeito', false, () => change(l => { l.splice(i, 1); }))),
    ...extra, ...params.slice(from).map((q, k) => control(q, k + from)));
}

/** Efeitos do clipe, aplicados de cima para baixo. */
export function effectsPage(f: Fields, side: Side): Node[] {
  const fresh = (id: string): Effect => ({ type: id, on: true, values: defaultValues(effectById(id)!) });
  const add = () => openGallery('Efeitos', allEffects(), id => ({ effects: [fresh(id)] }), id => f.change(s => { s.effects.push(fresh(id)); }));
  const card = (e: Effect, index: number) => {
    const type = effectById(e.type);
    return effectCard(f, { effect: e, index, count: side.effects.length, label: type?.label ?? null, params: type?.params ?? [],
      live: fn => f.live(s => fn(s.effects)), change: fn => f.change(s => fn(s.effects)) });
  };
  return [h('button', { className: 'wide', onclick: add }, icon('plus'), tr('Adicionar efeito')),
    ...(side.effects.length ? side.effects.map(card) : [h('p', { className: 'empty' }, tr('Combine quantos efeitos quiser. A ordem muda o resultado.'))])];
}
