import { allEffects, defaultValues, effectById } from '../core/catalog/effects';
import { SAMPLES } from '../core/catalog/samples';
import { allTransitions } from '../core/catalog/transitions';
import { activeSide, findClip } from '../core/project';
import type { Store } from '../core/store';
import { tr } from '../i18n';
import { $, h, toast } from './dom';
import { Fields, seconds } from './fields';
import { gallery } from './gallery';
import { icon } from './icons';

type Tab = 'transition' | 'effect' | 'sound';
const TABS: Record<Tab, string> = { transition: 'Transição', effect: 'Efeito', sound: 'Som' };
const PLACES = { cut: 'Só na passagem', before: 'No clipe de antes', after: 'No clipe de depois' } as const;
type Place = keyof typeof PLACES;
const LONGEST = 3, FIRST = 0.7;

export interface CutHooks {
  effect(id: string, place: Place, cut: { before: string; after: string; time: number; duration: number }): void;
  sound(id: string, time: number): Promise<void>;
  watch(time: number): void;
}

/** Tudo o que pode acontecer entre duas cenas: transição, efeito rápido e som. */
export function openCutDialog(store: Store, before: string, after: string, hooks: CutHooks) {
  let tab: Tab = 'transition', place: Place = 'cut', flash = 0.6;
  const clip = () => findClip(store.project, after)?.clip ?? null;
  const time = () => clip()?.start ?? 0;
  const body = h('div', { className: 'catalog-body' }), options = h('div', { className: 'options' }), tabs = h('div', { className: 'switch' });
  const dialog = h('dialog', { className: 'at-cut' }, h('header', {}, h('h2', {}, tr('Entre estas duas cenas')),
    h('button', { onclick: () => { dialog.close(); hooks.watch(time()); } }, icon('play'), tr('Ver como ficou')), h('button', { className: 'primary', onclick: () => dialog.close() }, tr('Pronto'))), tabs, options, body);
  const f = new Fields(store, () => after);

  const longest = () => {
    const [a, b] = [before, after].map(id => findClip(store.project, id)?.clip);
    return a && b ? Math.min(LONGEST, activeSide(a).duration, activeSide(b).duration) : LONGEST;
  };
  const setTransition = (type: string) => store.update(p => { const c = findClip(p, after)?.clip; if (c) c.transition = { type, duration: Math.min(c.transition?.duration ?? FIRST, longest()) }; });
  const everywhere = () => {
    const { transition } = clip() ?? {};
    if (!transition) return;
    const count = store.update(p => {
      const { track } = findClip(p, after)!;
      const cuts = track.clips.filter((_, i) => i > 0);
      for (const c of cuts) c.transition = { type: transition.type, duration: Math.min(transition.duration, activeSide(c).duration / 2) };
      return cuts.length;
    });
    toast(tr('Transição usada em {count} cortes.', { count }));
  };
  const mark = () => {
    const now = clip()?.transition?.type;
    for (const el of body.querySelectorAll<HTMLElement>('[data-item]')) if (tab === 'transition' && el.dataset.item === now) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
  };
  const drawOptions = () => {
    const { transition } = clip() ?? {};
    const length = (value: number, max: number, set: (v: number) => void) => {
      const { input, output } = f.range({ label: 'Duração', min: 0.1, max, reset: Math.min(FIRST, max), step: 0.05, show: seconds }, value, set);
      return h('div', { className: 'field' }, h('span', {}, tr('Duração')), input, output);
    };
    if (tab === 'transition') {
      options.replaceChildren(...transition ? [
        length(transition.duration, longest(), v => store.live(p => { const t = findClip(p, after)?.clip.transition; if (t) t.duration = v; })),
        h('button', { onclick: everywhere }, tr('Usar em todos os cortes')),
        h('button', { onclick: () => { store.update(p => { const c = findClip(p, after)?.clip; if (c) c.transition = null; }); drawOptions(); } }, icon('trash'), tr('Tirar a transição')),
      ] : [h('span', { className: 'hint' }, tr('Escolha como uma cena vira a outra.'))]);
    } else if (tab === 'effect') {
      options.replaceChildren(h('label', { className: 'row' }, h('span', {}, tr('Onde')), f.select(place, PLACES, v => { place = v; drawOptions(); })), ...(place === 'cut' ? [length(flash, 2, v => { flash = v; })] : []));
    } else options.replaceChildren(h('span', { className: 'hint' }, tr('O som entra bem na hora do corte.')));
    mark();
  };
  const show = (next: Tab) => {
    tab = next;
    tabs.replaceChildren(...(Object.keys(TABS) as Tab[]).map(t => h('button', { 'aria-pressed': t === tab, 'data-tab': t, onclick: () => show(t) }, tr(TABS[t]))));
    const shelf = {
      transition: () => gallery(allTransitions(), { sample: id => ({ transition: id }), onPick: id => { setTransition(id); drawOptions(); } }),
      effect: () => gallery(allEffects(), { sample: id => ({ effects: [{ type: id, on: true, values: defaultValues(effectById(id)!) }] }),
        onPick: id => { hooks.effect(id, place, { before, after, time: time(), duration: flash }); toast(tr('Efeito adicionado: {name}.', { name: tr(effectById(id)!.label) })); } }),
      sound: () => gallery(SAMPLES.filter(s => s.category === 'Efeitos sonoros'), { onPick: id => void hooks.sound(id, time()) }),
    }[tab]();
    body.replaceChildren(shelf);
    drawOptions();
  };
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  dialog.onclose = () => { store.commit(); dialog.remove(); };
  $('body').append(dialog);
  dialog.showModal();
  show(tab);
}
