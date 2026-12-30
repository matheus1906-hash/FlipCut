// Espaço usado, limpeza do que pode ser refeito, mídias sem cópia e cópia de segurança. Nada aqui toca nos arquivos originais da pessoa.
import { makePack } from '../core/pack';
import { canUseOriginals, readFile, setUsesOriginals, usesOriginals } from '../engine/media-files';
import { list, load } from '../engine/projects';
import { clearLevels, clearLight, clearUnused, measureSpace, type ProjectSpace } from '../engine/space';
import { localeTag, tr } from '../i18n';
import { today } from './deliver';
import { $, h, messageOf, safeFileName, toast } from './dom';
import { showBytes } from './export-panel';
import { canPickFolder, placeIn, wasCancelled, type Folder } from './save-file';

const LAST = 'flipcut-copia-de-seguranca';
const size = (n: number) => n ? showBytes(n) : '0 MB';

export function openSpaceDialog(o: { /** Guarda o que está aberto. */ save(): Promise<void>; /** Projeto aberto: as cópias leves dele estão em uso. */ current(): string | null; changed(): void }) {
  const body = h('div', { className: 'space-body' }), status = h('p', { className: 'hint', role: 'status' }), ctl = new AbortController();
  const fail = (e: unknown) => { if (wasCancelled(e) || ctl.signal.aborted) return; console.error(e); toast(messageOf(e)); };
  const act = (label: string, id: string, run: () => Promise<unknown>, off = false) => { const b = h('button', { 'data-space': id, disabled: off, onclick: () => { b.disabled = true; void run().then(draw, fail).finally(() => { b.disabled = false; o.changed(); }); } }, tr(label)); return b; };
  const row = (s: ProjectSpace, most: number) => {
    const bar = h('i'); bar.style.width = `${Math.max(1, (s.own + s.light) / most * 100)}%`;
    const parts = [tr('Mídias: {size}', { size: size(s.own) }), ...s.shared ? [tr('Divididas com outros projetos: {size}', { size: size(s.shared) })] : [], ...s.linked ? [tr('Usadas de onde estão: {size}', { size: size(s.linked) })] : [], ...s.light ? [tr('Cópias leves: {size}', { size: size(s.light) })] : []];
    return h('article', { 'data-space-project': s.card.id }, h('div', { className: 'space-name' }, h('b', {}, tr(s.card.name)), h('span', {}, size(s.own + s.light))), h('div', { className: 'space-bar', 'aria-hidden': 'true' }, bar), h('small', {}, parts.join(' · ')),
      ...s.light && s.card.id !== o.current() ? [act('Apagar cópias leves', 'light-one', () => clearLight(s.media))] : []);
  };
  const draw = async () => {
    const s = await measureSpace(), most = Math.max(1, ...s.projects.map(p => p.own + p.light)), open = s.projects.find(p => p.card.id === o.current())?.media ?? [], others = s.projects.flatMap(p => p.media).filter(id => !open.includes(id)), last = localStorage.getItem(LAST);
    const originals = h('input', { type: 'checkbox', checked: usesOriginals(), disabled: !canUseOriginals(), 'data-originals': '' }); originals.onchange = () => setUsesOriginals(originals.checked);
    const withMedia = h('input', { type: 'checkbox', checked: true });
    body.replaceChildren(
      h('section', {}, h('h3', {}, tr('Ocupado agora: {size}', { size: size(s.total) })), h('div', { className: 'space-list' }, ...s.projects.map(p => row(p, most)), ...s.projects.length ? [] : [h('p', { className: 'hint' }, tr('Seus projetos aparecem aqui. Tudo o que você editar é salvo sozinho.'))])),
      h('section', {}, h('h3', {}, tr('Limpar sem perder nada')), h('p', { className: 'hint' }, tr('O FlipCut refaz estas partes quando precisar. Seus arquivos originais e seus projetos não mudam.')),
        h('div', { className: 'pair wrap' }, act('Apagar as cópias leves dos outros projetos', 'light', () => clearLight(others), !s.light), act('Apagar as medidas de som', 'levels', clearLevels, !s.levels),
          act('Apagar mídias sem uso', 'unused', async () => { if (!confirm(tr('Apagar {n} mídias que nenhum projeto, versão ou biblioteca usa? São {size}.', { n: s.unused.ids.length, size: size(s.unused.bytes) }))) return; await o.save(); const freed = await clearUnused(); toast(tr('Espaço liberado: {size}.', { size: size(freed) })); }, !s.unused.ids.length)),
        h('small', { 'data-unused': s.unused.ids.length }, tr('Sem uso: {n} mídias, {size}.', { n: s.unused.ids.length, size: size(s.unused.bytes) }))),
      h('section', {}, h('h3', {}, tr('Projetos mais leves')), h('label', { className: 'check' }, originals, tr('Usar os arquivos onde estão, sem copiar')),
        h('p', { className: 'hint' }, tr('Vale para as próximas mídias. Ocupa menos espaço, mas se você mover ou apagar o arquivo, o projeto pede para achá-lo de novo. Vídeo de câmera que precisa de conversão continua sendo copiado.'))),
      h('section', {}, h('h3', {}, tr('Cópia de segurança')), h('p', { className: 'hint' }, last ? tr('Última cópia: {date}.', { date: new Date(+last).toLocaleString(localeTag(), { dateStyle: 'medium', timeStyle: 'short' }) }) : tr('Você ainda não fez nenhuma cópia.')),
        h('label', { className: 'check' }, withMedia, tr('Levar também os vídeos, fotos e sons')), act('Copiar todos os projetos para uma pasta', 'backup', () => backup(withMedia.checked), !canPickFolder() || !s.projects.length),
        h('p', { className: 'hint' }, tr('Escolha um disco externo ou a pasta da sua nuvem. Para voltar, use Abrir arquivo.'))));
  };
  const backup = async (media: boolean) => {
    const root = await (window as unknown as { showDirectoryPicker(x: object): Promise<Folder> }).showDirectoryPicker({ id: 'copia', mode: 'readwrite' });
    await o.save();
    const now = new Date(), folder = await root.getDirectoryHandle(`FlipCut ${today(now)} ${String(now.getHours()).padStart(2, '0')}h${String(now.getMinutes()).padStart(2, '0')}`, { create: true }) as Folder, cards = await list(), lost: string[] = [];
    let done = 0;
    for (const [i, c] of cards.entries()) {
      status.textContent = tr('Copiando {n} de {total}: {name}', { n: i + 1, total: cards.length, name: tr(c.name) });
      let place: ReturnType<typeof placeIn> | null = null;
      try {
        const project = await load(c.id), files = new Map<string, Blob>();
        if (media) for (const m of project.media) { const file = await readFile(m.id); if (file) files.set(m.id, file); else lost.push(m.name); }
        place = placeIn(folder, `${safeFileName(tr(c.name)).slice(0, 80)}.flipcutpack`);
        await makePack(project, files).stream().pipeTo((await place.open())!, { signal: ctl.signal });
        done++;
      } catch (e) { await place?.drop().catch(() => {}); if (ctl.signal.aborted) throw e; console.error(e); toast(`${tr(c.name)}: ${messageOf(e)}`); }
    }
    status.textContent = lost.length ? tr('Estas mídias não estavam no computador e ficaram de fora: {names}.', { names: lost.slice(0, 8).join(', ') }) : '';
    if (done === cards.length) localStorage.setItem(LAST, String(Date.now()));
    toast(tr('Cópia pronta: {done} de {total} projetos.', { done, total: cards.length }));
  };
  const dialog = h('dialog', { id: 'space', className: 'wide' }, h('h2', {}, tr('Espaço e segurança')), body, status, h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Fechar'))));
  dialog.onclose = () => { ctl.abort(); dialog.remove(); };
  $('body').append(dialog);
  dialog.showModal();
  void draw().catch(fail);
}
