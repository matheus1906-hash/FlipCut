import { activeSide, findClip } from '../core/project';
import type { Store } from '../core/store';
import type { Side } from '../core/types';
import { formatNumber, tr } from '../i18n';
import { h } from './dom';

export const percent = (v: number) => `${Math.round(v * 100)}%`;
export const signed = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}`;
export const degrees = (v: number) => `${Math.round(v)}°`;
export const seconds = (v: number) => `${formatNumber(v, 1)} s`;
export const decibels = (v: number) => `${v > 0 ? '+' : ''}${formatNumber(v, 1)} dB`;

export interface Range { label: string; min: number; max: number; reset: number; show: (v: number) => string; step?: number }

/** Controles ligados ao lado ativo do clipe selecionado. */
export class Fields {
  constructor(readonly store: Store, readonly selected: () => string | null) {}

  live(fn: (s: Side) => void) {
    const id = this.selected();
    this.store.live(p => { const f = findClip(p, id); if (f) fn(activeSide(f.clip)); });
  }

  change(fn: (s: Side) => void) { this.live(fn); this.store.commit(); }

  row(label: string, control: Node) { return h('label', { className: 'row' }, h('span', {}, tr(label)), control); }
  title(text: string) { return h('h2', {}, tr(text)); }
  button(label: string, onclick: () => void) { return h('button', { onclick }, tr(label)); }

  check(label: string, checked: boolean, toggle: (s: Side) => void) {
    return h('label', { className: 'check' }, h('input', { type: 'checkbox', checked, onchange: () => this.change(toggle) }), tr(label));
  }

  select<T extends string>(value: T, labels: Record<T, string>, onPick: (v: T) => void) {
    const el = h('select', {}, ...Object.entries<string>(labels).map(([v, label]) => h('option', { value: v, selected: v === value }, tr(label))));
    el.onchange = () => onPick(el.value as T);
    return el;
  }

  choice<T extends string>(label: string, value: T, labels: Record<T, string>, set: (s: Side, v: T) => void) {
    return this.row(label, this.select(value, labels, v => this.change(s => set(s, v))));
  }

  color(label: string, value: string, set: (s: Side, v: string) => void) {
    const input = h('input', { type: 'color', value });
    input.oninput = () => this.live(s => set(s, input.value));
    input.onchange = () => this.store.commit();
    return this.row(label, input);
  }

  range(r: Range, value: number, apply: (v: number) => void) {
    const input = h('input', { type: 'range', min: r.min, max: r.max, step: r.step ?? 0.01, value, title: tr('Clique duplo volta ao padrão'), 'aria-label': tr(r.label) });
    const output = h('output', {}, r.show(value));
    const set = (v: number) => { output.textContent = r.show(v); apply(v); };
    input.oninput = () => set(+input.value);
    input.onchange = () => this.store.commit();
    input.ondblclick = () => { input.value = String(r.reset); set(r.reset); this.store.commit(); };
    return { input, output };
  }

  slider(r: Range, value: number, set: (s: Side, v: number) => void) {
    const { input, output } = this.range(r, value, v => this.live(s => set(s, v)));
    return h('div', { className: 'field' }, h('span', { title: tr(r.label) }, tr(r.label)), input, output);
  }
}
