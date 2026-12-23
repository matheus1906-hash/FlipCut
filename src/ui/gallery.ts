import type { Side } from '../core/types';
import { tr } from '../i18n';
import { $, h, messageOf, plain, toast } from './dom';
import { Thumbs } from './thumbs';

export interface GalleryItem { id: string; label: string; category: string }
type Sample = (id: string) => Partial<Side> | { transition: string };

const RESTING = 0.45; // ponto da animação mostrado na miniatura parada
const LOOP = 1600;

/** Catálogo com busca, categorias e prévia animada ao passar o mouse. */
export function openGallery(title: string, items: readonly GalleryItem[], sample: Sample, onPick: (id: string) => void) {
  const search = h('input', { type: 'search', placeholder: tr('Buscar'), 'aria-label': tr('Buscar') });
  const chips = h('div', { className: 'chips', role: 'group', 'aria-label': tr('Categorias') });
  const grid = h('div', { className: 'gallery' });
  const dialog = h('dialog', { className: 'catalog' }, h('header', {}, h('h2', {}, tr(title)), search,
    h('button', { onclick: () => dialog.close() }, tr('Fechar'))), chips, grid);
  let category = '', thumbs: Thumbs | null = null, playing = 0;
  const waiting: [CanvasRenderingContext2D, string][] = [];

  const paint = (g: CanvasRenderingContext2D, id: string, at: number) => {
    try { thumbs?.draw(g, sample(id), at); } catch (e) { console.error(`Prévia de ${id}: ${messageOf(e)}`); }
  };
  /** Poucas por quadro: preparar todos os shaders de uma vez travaria a tela. */
  const work = () => {
    if (!dialog.isConnected) return;
    const limit = performance.now() + 10;
    while (waiting.length && performance.now() < limit) { const [g, id] = waiting.shift()!; if (g.canvas.isConnected) paint(g, id, RESTING); }
    if (waiting.length) requestAnimationFrame(work);
  };
  const visible = new IntersectionObserver(entries => {
    const idle = !waiting.length;
    for (const e of entries) if (e.isIntersecting) {
      visible.unobserve(e.target);
      const canvas = e.target as HTMLCanvasElement;
      waiting.push([canvas.getContext('2d')!, canvas.dataset.id!]);
    }
    if (idle && waiting.length) requestAnimationFrame(work);
  }, { root: grid, rootMargin: '120px' });

  const animate = (g: CanvasRenderingContext2D, id: string) => {
    const start = performance.now(), turn = ++playing;
    const frame = (now: number) => {
      if (turn !== playing || !dialog.isConnected) return;
      paint(g, id, Math.min(1, Math.max(0, now - start) % LOOP / (LOOP * 0.85)));
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  };
  const card = ({ id, label }: GalleryItem) => {
    const canvas = h('canvas', { width: 192, height: 108, 'data-id': id });
    const stop = () => { playing++; paint(canvas.getContext('2d')!, id, RESTING); };
    const play = () => animate(canvas.getContext('2d')!, id);
    visible.observe(canvas);
    return h('button', { 'data-item': id, onpointerenter: play, onpointerleave: stop, onfocus: play, onblur: stop,
      onclick: () => { dialog.close(); onPick(id); } }, canvas, h('span', {}, tr(label)));
  };
  const list = () => {
    playing++;
    visible.disconnect();
    waiting.length = 0;
    const words = plain(search.value).split(/\s+/);
    const found = items.filter(i => (!category || i.category === category) && words.every(w => plain(`${tr(i.label)} ${i.label}`).includes(w)));
    grid.replaceChildren(...found.length ? found.map(card) : [h('p', { className: 'hint' }, tr('Nada encontrado. Tente outra palavra.'))]);
    grid.scrollTop = 0;
  };
  const showChips = () => {
    const names = [...new Set(items.map(i => i.category))].filter(Boolean);
    chips.hidden = names.length < 2;
    chips.replaceChildren(...['', ...names].map(name => h('button', { 'aria-pressed': name === category,
      onclick: () => { category = name; showChips(); list(); } }, name ? tr(name) : tr('Tudo'))));
  };
  search.oninput = list;
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  dialog.onclose = () => { visible.disconnect(); thumbs?.dispose(); dialog.remove(); };
  $('body').append(dialog);
  dialog.showModal();
  showChips();
  Thumbs.create($<HTMLCanvasElement>('#view')).then(t => { thumbs = t; list(); }).catch((e: unknown) => { list(); toast(messageOf(e)); });
}
