import { tr } from '../i18n';
import { h, messageOf, plain, toast } from './dom';
import { icon } from './icons';

export interface SoundItem { id: string; label: string; detail?: string; category: string; seconds: number; note?: string; title?: string; tags?: string[] }
interface Options {
  /** O som em si, buscado só ao ouvir ou usar. */
  load(id: string, signal: AbortSignal): Promise<Blob>;
  add(id: string, blob: Blob): Promise<void>;
  filters?: { tag: string; label: string }[];
  about?: Node;
}
const PAGE = 60;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Um som por vez no app inteiro. */
const player = new Audio();
let playing: { stop(): void } | null = null;
export const stopPreview = () => playing?.stop();

/** Lista de sons para ouvir e usar, com busca, estilos e filtros. Linhas entram aos poucos: são milhares. */
export function soundList(items: readonly SoundItem[], { load, add, filters = [], about }: Options) {
  const search = h('input', { type: 'search', placeholder: `${tr('Buscar')} (${items.length})`, 'aria-label': tr('Buscar') });
  const chips = h('div', { className: 'chips', role: 'group', 'aria-label': tr('Categorias') }), list = h('div', { className: 'sounds' }), more = h('div');
  const active = new Set<string>();
  let category = '', found: readonly SoundItem[] = items, shown = 0, last: { id: string; blob: Blob } | null = null;
  const names = [...new Set(items.map(i => i.category))];
  const get = async (id: string, signal: AbortSignal) => {
    if (last?.id !== id) last = { id, blob: await load(id, signal) };
    return last.blob;
  };
  const row = (item: SoundItem) => {
    const name = tr(item.label), listen = h('button', { className: 'icon', 'aria-label': tr('Ouvir {name}', { name }), title: tr('Ouvir') }, icon('play'));
    const bar = h('i'), use = h('button', { className: 'icon', 'aria-label': tr('Usar {name}', { name }), title: tr('Colocar na linha do tempo') }, icon('plus'));
    const fail = (e: unknown) => { if (!(e instanceof DOMException && e.name === 'AbortError')) toast(messageOf(e)); };
    listen.onclick = async () => {
      const mine = el.classList.contains('on');
      playing?.stop();
      if (mine) return;
      const ctl = new AbortController();
      let url = '';
      const me = { stop() { ctl.abort(); player.pause(); player.ontimeupdate = player.onended = null; if (url) URL.revokeObjectURL(url); el.classList.remove('on', 'busy'); listen.replaceChildren(icon('play')); bar.style.width = '0'; if (playing === me) playing = null; } };
      playing = me;
      el.classList.add('on', 'busy');
      listen.replaceChildren(icon('pause'));
      try {
        const blob = await get(item.id, ctl.signal);
        if (playing !== me) return;
        url = URL.createObjectURL(blob);
        player.src = url;
        player.ontimeupdate = () => { bar.style.width = `${100 * player.currentTime / (player.duration || 1)}%`; };
        player.onended = me.stop;
        el.classList.remove('busy');
        await player.play();
      } catch (e) { if (playing === me) { me.stop(); fail(e); } }
    };
    use.onclick = async () => {
      playing?.stop();
      use.disabled = true;
      el.classList.add('busy');
      try { await add(item.id, await get(item.id, new AbortController().signal)); } catch (e) { fail(e); } finally { use.disabled = false; el.classList.remove('busy'); }
    };
    const el = h('div', { className: 'sound', title: item.title ?? name }, listen, h('span', {}, h('b', {}, name), h('small', {}, [item.detail, clock(item.seconds), item.note].filter(Boolean).join(' · '))), use, bar);
    return el;
  };
  const grow = () => { list.append(...found.slice(shown, shown += PAGE).map(row)); list.append(more); };
  const end = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting) && shown < found.length) { grow(); end.unobserve(more); end.observe(more); } }, { root: list, rootMargin: '400px' });
  const show = () => {
    playing?.stop();
    const words = plain(search.value).split(/\s+/);
    found = items.filter(i => (!category || i.category === category) && [...active].every(t => i.tags?.includes(t)) && (!words[0] || words.every(w => plain(`${tr(i.label)} ${i.detail ?? ''} ${tr(i.category)}`).includes(w))));
    shown = 0;
    list.replaceChildren(...found.length ? [] : [h('p', { className: 'hint' }, tr('Nada encontrado. Tente outra palavra.'))]);
    list.scrollTop = 0;
    grow();
    end.unobserve(more); end.observe(more);
  };
  const showChips = () => {
    chips.replaceChildren(...['', ...names].map(n => h('button', { 'aria-pressed': n === category, onclick: () => { category = n; showChips(); show(); } }, tr(n || 'Tudo'))),
      ...filters.map(f => h('button', { className: 'filter', 'aria-pressed': active.has(f.tag), onclick: () => { if (!active.delete(f.tag)) active.add(f.tag); showChips(); show(); } }, tr(f.label))));
  };
  search.oninput = show;
  showChips();
  show();
  return h('div', { className: 'catalog-body' }, h('div', { className: 'finder' }, search), chips, ...(about ? [about] : []), list);
}
