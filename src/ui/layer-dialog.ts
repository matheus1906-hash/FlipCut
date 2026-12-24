import { SCENES } from '../core/catalog/scenes';
import { TITLES } from '../core/catalog/titles';
import { neutralKey } from '../core/project';
import { BLENDS, type Blend, type ChromaKey, type Media, type Side } from '../core/types';
import { tr } from '../i18n';
import { PRESETS as KEYS } from './chroma';
import { $, h } from './dom';
import { gallery } from './gallery';
import type { ItemKind } from './apply';

type Tab = 'media' | 'title' | 'scene' | 'adjust';
const TABS: Record<Tab, string> = { media: 'Vídeo ou imagem', title: 'Título', scene: '3D', adjust: 'Ajuste' };
/** Lugar da camada: tamanho em relação à tela e centro, com a tela indo de -0,5 a 0,5. */
export const PLACES = {
  full: ['Tela inteira', 1, 0, 0], center: ['No centro', 0.5, 0, 0], topleft: ['Canto de cima, à esquerda', 0.32, -0.31, -0.31], topright: ['Canto de cima, à direita', 0.32, 0.31, -0.31],
  bottomleft: ['Canto de baixo, à esquerda', 0.32, -0.31, 0.31], bottomright: ['Canto de baixo, à direita', 0.32, 0.31, 0.31], left: ['Metade esquerda', 0.5, -0.25, 0], right: ['Metade direita', 0.5, 0.25, 0],
  bottom: ['Embaixo', 0.45, 0, 0.26], top: ['Em cima', 0.45, 0, -0.26],
} as const satisfies Record<string, readonly [string, number, number, number]>;
type Place = keyof typeof PLACES;
const BACKGROUNDS: Record<string, string> = {
  '': 'Manter o fundo', auto: 'Achar a cor sozinho', 'Estúdio verde': 'Fundo verde', 'Estúdio azul': 'Fundo azul', 'Papel ou parede branca': 'Fundo branco', 'Fundo preto': 'Fundo preto', 'Fogo, fumaça e luzes': 'Fogo, fumaça e luzes',
};
const BLENDINGS: Partial<Record<Blend, string>> = { normal: 'Normal', screen: 'Clarear', multiply: 'Multiplicar', add: 'Somar', overlay: 'Sobrepor' };

export interface LayerHooks {
  media: Media[];
  /** Cor do fundo de uma mídia, medida nas bordas da miniatura. */
  backdrop(m: Media): Promise<string | null>;
  add(m: Media, over: Partial<Side>): void;
  item(kind: ItemKind, id: string): void;
  adjust(): void;
  importFiles(): void;
}

/** Uma camada por cima da edição, já com lugar, mistura e fundo escolhidos. */
export function openLayerDialog(hooks: LayerHooks) {
  const pictures = hooks.media.filter(m => m.kind === 'video' || m.kind === 'image');
  let chosen: Media | null = pictures[0] ?? null, place: Place = 'bottomright', background = '', blend: Blend = 'normal';
  const tabs = h('div', { className: 'switch' }), body = h('div', { className: 'catalog-body' });
  const dialog = h('dialog', { className: 'add-layer' }, h('header', {}, h('h2', {}, tr('Nova camada por cima')), h('button', { onclick: () => dialog.close() }, tr('Fechar'))), tabs, body);

  const select = (label: string, value: string, options: Record<string, string>, set: (v: string) => void) => {
    const el = h('select', {}, ...Object.entries(options).map(([v, text]) => h('option', { value: v, selected: v === value }, tr(text))));
    el.onchange = () => set(el.value);
    return h('label', { className: 'row' }, h('span', {}, tr(label)), el);
  };
  const media = () => {
    const add = async () => {
      if (!chosen) return;
      const [, scale, x, y] = PLACES[place], color = background === 'auto' ? await hooks.backdrop(chosen) : null;
      const key: Partial<ChromaKey> | undefined = background === 'auto' ? { ...KEYS['Estúdio verde'], ...(color ? { color } : {}) } : KEYS[background];
      dialog.close();
      hooks.add(chosen, { scale, x, y, blend, fillBlur: false, ...(key ? { chroma: { ...neutralKey(), ...key, on: true } } : {}) });
    };
    const choices = h('div', { className: 'choices' }, ...pictures.map(m => {
      const thumb = h('span', { className: 'thumb' });
      thumb.style.backgroundImage = `url(${m.thumb})`;
      return h('button', { className: 'card', 'aria-pressed': m === chosen, title: m.name, onclick: () => { chosen = m; show('media'); } }, thumb, h('span', { className: 'label' }, m.name));
    }));
    const places = h('div', { className: 'places', role: 'group', 'aria-label': tr('Lugar na tela') }, ...(Object.keys(PLACES) as Place[]).map(id => {
      const [label, scale, x, y] = PLACES[id], mark = h('i');
      Object.assign(mark.style, { width: `${scale * 100}%`, height: `${scale * 100}%`, left: `${(x + 0.5 - scale / 2) * 100}%`, top: `${(y + 0.5 - scale / 2) * 100}%` });
      return h('button', { 'aria-pressed': id === place, 'data-place': id, title: tr(label), 'aria-label': tr(label), onclick: () => { place = id; show('media'); } }, mark);
    }));
    return [h('div', { className: 'columns' },
      h('div', {}, pictures.length ? choices : h('p', { className: 'empty' }, tr('Importe um vídeo ou uma imagem para pôr por cima.')), h('button', { className: 'wide', onclick: () => { dialog.close(); hooks.importFiles(); } }, tr('Importar outro arquivo'))),
      h('div', {}, h('span', { className: 'hint' }, tr('Lugar na tela')), places,
        select('Fundo', background, BACKGROUNDS, v => { background = v; }), select('Mistura', blend, BLENDINGS as Record<string, string>, v => { blend = BLENDS.find(b => b === v)!; }),
        h('p', { className: 'hint' }, tr('Depois de adicionar, tudo pode ser mudado no painel da direita, em Imagem.')),
        h('button', { className: 'primary wide', disabled: !chosen, onclick: () => void add() }, tr('Adicionar camada'))))];
  };
  const pick = (kind: ItemKind) => (id: string) => { dialog.close(); hooks.item(kind, id); };
  const show = (tab: Tab) => {
    tabs.replaceChildren(...(Object.keys(TABS) as Tab[]).map(t => h('button', { 'aria-pressed': t === tab, 'data-tab': t, onclick: () => show(t) }, tr(TABS[t]))));
    body.replaceChildren(...{
      media,
      title: () => [gallery(TITLES, { onPick: pick('title') })],
      scene: () => [gallery(SCENES.map(s => ({ ...s, still: `stills/${s.id}.webp` })), { onPick: pick('scene') })],
      adjust: () => [h('p', {}, tr('Uma camada de ajuste não tem imagem: a cor e os efeitos dela valem para tudo o que está embaixo.')), h('button', { className: 'primary wide', onclick: () => { dialog.close(); hooks.adjust(); } }, tr('Adicionar camada'))],
    }[tab]());
  };
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  dialog.onclose = () => dialog.remove();
  $('body').append(dialog);
  dialog.showModal();
  show('media');
}
