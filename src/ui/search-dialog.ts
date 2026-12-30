// Busca dentro das mídias do projeto. A análise roda aqui, com progresso, e pode ser cancelada sem perder o que já foi feito.
import { search, type Hit, type HitKind, type MediaIndex } from '../core/search';
import type { Media, Project } from '../core/types';
import type { Library } from '../engine/library';
import { Indexer, loadIndex, partsLeft, type Part } from '../engine/search-index';
import { locale, localeTag, tr } from '../i18n';
import { LANGUAGES } from './caption-dialog';
import { $, h, messageOf, toast } from './dom';
import { wasCancelled } from './save-file';

const PARTS: Record<Part, [string, string]> = { things: ['Objetos e cenas', 'Procurando objetos'], texts: ['Texto na imagem', 'Lendo textos'], speech: ['Fala', 'Ouvindo a fala'] };
const KINDS: Record<HitKind, string> = { speech: 'Fala', text: 'Texto na imagem', thing: 'Objeto', scene: 'Cena', caption: 'Texto na edição', name: 'Nome do arquivo' };
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const TYPING = 150;

export interface SearchHooks { project(): Project; cores(): number; go(t: number): void; place(m: Media, from: number, to: number): void }
let wanted = new Set<Part>(['things', 'texts']);

export function openSearchDialog(lib: Library, hooks: SearchHooks) {
  const indexes = new Map<string, MediaIndex>(), box = h('input', { type: 'search', maxLength: 120, placeholder: tr('cachorro, "leve agora", cena escura…'), 'aria-label': tr('O que procurar') }), list = h('div', { className: 'hits', role: 'list' }), work = h('div', { className: 'search-work' }), status = h('p', { className: 'hint', role: 'status' });
  const names = new Intl.DisplayNames([localeTag()], { type: 'language' }), language = h('select', { 'aria-label': tr('Idioma da fala e dos textos') }, ...LANGUAGES.map(id => h('option', { value: id, selected: id === (hooks.project().speech?.language || locale()) }, names.of(id) ?? id)));
  let running: AbortController | null = null, typing = 0;

  const row = (x: Hit) => {
    const thumb = h('span', { className: 'picture' }); if (x.media?.thumb) thumb.style.backgroundImage = `url(${x.media.thumb})`;
    const span = x.media && (x.media.kind === 'video' || x.media.kind === 'audio') && x.kind !== 'name' ? ` · ${clock(x.from)}–${clock(x.to)}` : '';
    const usable = x.media && ['video', 'image', 'audio'].includes(x.media.kind);
    return h('article', { role: 'listitem', 'data-hit': x.kind }, thumb, h('div', {}, h('b', {}, x.label.replaceAll('\n', ' ')), h('small', {}, `${tr(KINDS[x.kind])}${x.media ? ` · ${x.media.name}` : ''}${span}`)),
      ...x.at !== null ? [h('button', { 'data-hit-go': x.at, onclick: () => { hooks.go(x.at!); dialog.close(); } }, tr('Ir para {time}', { time: clock(x.at) }))] : [],
      ...usable ? [h('button', { 'data-hit-place': '', onclick: () => { hooks.place(x.media!, x.from, x.to); dialog.close(); } }, tr('Pôr na linha do tempo'))] : []);
  };
  const find = () => {
    const query = box.value.trim(), hits = query ? search(hooks.project(), indexes, query, tr) : [];
    list.replaceChildren(...hits.map(row));
    if (!running) status.textContent = !query ? '' : hits.length ? tr('Resultados: {n}', { n: hits.length }) : tr('Nada encontrado. Confira se as mídias já foram analisadas.');
  };
  box.oninput = () => { clearTimeout(typing); typing = window.setTimeout(find, TYPING); };

  const waiting = () => hooks.project().media.flatMap(m => { const parts = partsLeft(m, indexes.get(m.id) ?? null, wanted), file = lib.files.get(m.id); return parts.length && file ? [{ media: m, file, parts }] : []; });
  const drawWork = () => {
    const left = waiting();
    if (running) { work.replaceChildren(h('button', { onclick: () => running?.abort() }, tr('Parar'))); return; }
    work.replaceChildren(...(Object.keys(PARTS) as Part[]).map(p => { const on = h('input', { type: 'checkbox', checked: wanted.has(p), 'data-part': p }); on.onchange = () => { wanted = new Set(wanted); if (on.checked) wanted.add(p); else wanted.delete(p); drawWork(); }; return h('label', { className: 'check' }, on, tr(PARTS[p][0])); }), language,
      h('button', { className: 'primary', 'data-analyze': '', disabled: !left.length, onclick: () => void analyze(left) }, left.length ? tr('Analisar mídias: {n}', { n: left.length }) : tr('Tudo analisado')));
  };
  const analyze = async (jobs: ReturnType<typeof waiting>) => {
    const ctl = running = new AbortController(), indexer = new Indexer(hooks.cores(), language.value, ctl.signal);
    drawWork();
    try {
      for (const [i, { media, file, parts }] of jobs.entries()) {
        try { indexes.set(media.id, await indexer.run(media, file, parts, (part, r) => { status.textContent = tr('{what} em {name}: {percent}% ({n} de {total})', { what: tr(PARTS[part][1]), name: media.name, percent: Math.floor(r * 100), n: i + 1, total: jobs.length }); })); }
        catch (e) { if (ctl.signal.aborted) throw e; console.error(e); toast(`${media.name}: ${messageOf(e)}`); }
        find();
      }
    } catch (e) { if (!wasCancelled(e)) { console.error(e); toast(messageOf(e)); } } finally {
      indexer.close(); running = null;
      for (const { media } of jobs) { const kept = await loadIndex(media); if (kept) indexes.set(media.id, kept); }
      status.textContent = ''; drawWork(); find();
    }
  };
  const dialog = h('dialog', { id: 'search', className: 'wide' }, h('h2', {}, tr('Buscar no projeto')), box, status, list, h('details', { open: true }, h('summary', {}, tr('Analisar as mídias')), work, h('p', { className: 'hint' }, tr('Tudo roda neste computador, e o resultado fica guardado. O reconhecimento erra às vezes: confira antes de usar. São 80 tipos de objeto.'))),
    h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Fechar'))));
  dialog.onclose = () => { running?.abort(); clearTimeout(typing); dialog.remove(); };
  $('body').append(dialog); dialog.showModal(); box.focus();
  void Promise.all(hooks.project().media.map(async m => { const kept = await loadIndex(m); if (kept) indexes.set(m.id, kept); })).then(() => { drawWork(); find(); }, (e: unknown) => toast(messageOf(e)));
}
