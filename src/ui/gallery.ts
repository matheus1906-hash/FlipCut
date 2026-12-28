import type { Side } from '../core/types';
import { tr } from '../i18n';
import { $, h, messageOf, plain, toast } from './dom';
import { Thumbs } from './thumbs';

/** Sem `category`, aparece em todas. `still`: miniatura pronta, para o que é pesado demais para desenhar na hora. */
export interface GalleryItem { id: string; label: string; category: string; still?: string; /** Versão animada, se não for a do próprio `still`. */ motion?: string; /** Assunto: segunda linha do cartão e segundo filtro. */ detail?: string }
export type Sample = Partial<Side> | { transition: string };
export interface GalleryOptions {
  onPick: (id: string) => void;
  /** Amostra desenhada com a imagem do projeto. */
  sample?: (id: string) => Sample;
  /** Tipo do item ao ser arrastado para a linha do tempo. */
  drag?: string;
  /** Botões extras no topo, como o de instalar plugins. */
  tools?: Node[];
  /** Nome do filtro que junta os itens pelo `detail`. */
  details?: string;
  /** Cartões em pé, para prévias de vídeo vertical. */
  tall?: boolean;
}
const PAGE = 90; // cartões por vez: há catálogos com milhares
/** Item de catálogo arrastado: `tipo:id`. */
export const ITEM_DRAG = 'application/x-flipcut-item';

const RESTING = 0.45; // ponto da animação mostrado na miniatura parada
const LOOP = 1600;
/** Tempo por quadro gasto com miniaturas: o resto fica para a edição. */
const BUDGET = 6;

let thumbs: Thumbs | null = null;
/** Um só desenhista para o app inteiro: cada contexto de vídeo a mais ocupa memória da placa. */
function sharedThumbs() {
  thumbs ??= new Thumbs();
  thumbs.retake($<HTMLCanvasElement>('#view'));
  return thumbs;
}

/** Catálogo com busca, categorias e prévia animada ao passar o mouse. */
export function gallery(items: readonly GalleryItem[], { onPick, sample, drag, tools = [], details, tall = false }: GalleryOptions) {
  const search = h('input', { type: 'search', placeholder: `${tr('Buscar')} (${items.length})`, 'aria-label': tr('Buscar') });
  const chips = h('div', { className: 'chips', role: 'group', 'aria-label': tr('Categorias') });
  const grid = h('div', { className: tall ? 'gallery tall' : 'gallery' });
  const artist = sample ? sharedThumbs() : null;
  let category = '', detail = '', playing = 0, scheduled = false, found: readonly GalleryItem[] = items, shown = 0;
  let waiting: [HTMLCanvasElement, string][] = [];

  const paint = (canvas: HTMLCanvasElement, id: string, at: number) => {
    try { artist!.draw(canvas.getContext('2d')!, sample!(id), at); } catch (e) { console.error(`Prévia de ${id}: ${messageOf(e)}`); }
  };
  /** Poucas por quadro, e só as que a placa de vídeo já terminou de preparar. */
  const work = () => {
    scheduled = false;
    if (!grid.isConnected) { waiting = []; return; }
    const limit = performance.now() + BUDGET, later: typeof waiting = [];
    while (waiting.length && performance.now() < limit) {
      const [canvas, id] = waiting.shift()!;
      if (!canvas.isConnected) continue;
      if (artist!.ready(sample!(id))) paint(canvas, id, RESTING); else later.push([canvas, id]);
    }
    waiting.push(...later);
    schedule();
  };
  const schedule = () => { if (waiting.length && !scheduled) { scheduled = true; requestAnimationFrame(work); } };
  const visible = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) {
      visible.unobserve(e.target);
      const canvas = e.target as HTMLCanvasElement;
      waiting.push([canvas, canvas.dataset.id!]);
    }
    schedule();
  }, { root: grid, rootMargin: '120px' });

  const animate = (canvas: HTMLCanvasElement, id: string) => {
    const start = performance.now(), turn = ++playing;
    const frame = (now: number) => {
      if (turn !== playing || !canvas.isConnected) return;
      paint(canvas, id, Math.min(1, Math.max(0, now - start) % LOOP / (LOOP * 0.85)));
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  };
  const picture = ({ id, still, motion = still?.replace('.webp', '-a.webp') }: GalleryItem): [HTMLElement | null, object] => {
    if (still) {
      // A versão animada só é baixada e tocada com o mouse em cima.
      const image = h('img', { src: still, alt: '', loading: 'lazy', width: 192, height: 108, draggable: false }), play = () => { image.src = motion!; }, stop = () => { image.src = still; };
      return [image, { onpointerenter: play, onpointerleave: stop, onfocus: play, onblur: stop }];
    }
    if (!sample) return [null, {}];
    const canvas = h('canvas', { width: 192, height: 108, 'data-id': id });
    const stop = () => { playing++; paint(canvas, id, RESTING); };
    const play = () => animate(canvas, id);
    visible.observe(canvas);
    return [canvas, { onpointerenter: play, onpointerleave: stop, onfocus: play, onblur: stop }];
  };
  const card = (item: GalleryItem) => {
    const [image, hover] = picture(item), name = tr(item.label), about = item.detail ? tr(item.detail) : '';
    return h('button', { 'data-item': item.id, title: about ? `${name} · ${about}` : name, draggable: !!drag, ...hover, onclick: () => onPick(item.id),
      ondragstart: (e: DragEvent) => { if (drag) e.dataTransfer?.setData(ITEM_DRAG, `${drag}:${item.id}`); } }, ...(image ? [image] : []), h('span', {}, name, ...(about ? [h('small', {}, about)] : [])));
  };
  const more = h('i', { className: 'more' });
  const grow = () => { grid.append(...found.slice(shown, shown += PAGE).map(card)); if (shown < found.length) { grid.append(more); end.unobserve(more); end.observe(more); } else more.remove(); };
  const end = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) grow(); }, { root: grid, rootMargin: '500px' });
  const list = () => {
    playing++;
    visible.disconnect();
    waiting = [];
    const words = plain(search.value).split(/\s+/);
    found = items.filter(i => (!category || !i.category || i.category === category) && (!detail || i.detail === detail) && words.every(w => plain(`${tr(i.label)} ${i.label} ${i.detail ? tr(i.detail) : ''}`).includes(w)));
    shown = 0;
    grid.replaceChildren(...found.length ? [] : [h('p', { className: 'hint' }, tr('Nada encontrado. Tente outra palavra.'))]);
    grid.classList.toggle('names', !sample && !items.some(i => i.still));
    grid.scrollTop = 0;
    grow();
  };
  const showChips = () => {
    const names = [...new Set(items.map(i => i.category))].filter(Boolean);
    chips.hidden = names.length < 2;
    chips.replaceChildren(...['', ...names].map(name => h('button', { 'aria-pressed': name === category,
      onclick: () => { category = name; showChips(); list(); } }, name ? tr(name) : tr('Tudo'))));
  };
  search.oninput = list;
  if (details) {
    const pick = h('select', { 'aria-label': tr(details) }, h('option', { value: '' }, `${tr(details)}: ${tr('Tudo')}`), ...[...new Set(items.map(i => i.detail))].filter(d => d !== undefined).map(d => h('option', { value: d }, tr(d))));
    pick.onchange = () => { detail = pick.value; list(); };
    tools = [pick, ...tools];
  }
  showChips();
  list();
  return h('div', { className: 'catalog-body' }, h('div', { className: 'finder' }, search, ...tools), chips, grid);
}

/** O mesmo catálogo numa janela, para escolher um único item. */
export function openGallery(title: string, items: readonly GalleryItem[], sample: ((id: string) => Sample) | undefined, onPick: (id: string) => void) {
  const dialog = h('dialog', { className: 'catalog' });
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  dialog.onclose = () => dialog.remove();
  $('body').append(dialog);
  dialog.showModal();
  try {
    dialog.append(h('header', {}, h('h2', {}, tr(title)), h('button', { onclick: () => dialog.close() }, tr('Fechar'))),
      gallery(items, { sample, onPick: id => { dialog.close(); onPick(id); } }));
    dialog.querySelector('input')?.focus();
  } catch (e) { dialog.close(); toast(messageOf(e)); }
}
