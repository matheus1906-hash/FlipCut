import type { Fate, Finding, ImportedEdit } from '../core/imports/edit';
import { CAPCUT_FILES, importCapcut } from '../core/imports/capcut';
import { rebuild } from '../core/imports/breakdown';
import { importXml } from '../core/imports/xmeml';
import { breakDown, type Phase } from '../engine/breakdown';
import { probe } from '../engine/library';
import { LOCALES, locale, tr } from '../i18n';
import { $, h, messageOf, toast } from './dom';
import { icon, type IconName } from './icons';

const TEXT_LIMIT = 200 * 1024 * 1024;
const FATES: Record<Fate, string> = { full: 'Veio igual', near: 'Veio parecido', lost: 'Precisa ser refeito' };
const PHASES: Record<Phase, string> = { watching: 'Procurando cortes e passagens: {percent}%', reading: 'Lendo os textos da imagem: {percent}%', listening: 'Ouvindo a fala: {percent}%' };
type Open = (edit: ImportedEdit, files: Map<string, File>) => Promise<void>;

/** Traz uma edição pronta: projeto de outro programa, com os elementos soltos, ou vídeo já exportado, que é desmontado. */
export function openImportDialog(cores: number, onOpen: Open) {
  const body = h('div', { className: 'steps' }), ctl = new AbortController();
  const dialog = h('dialog', { className: 'importing' }, h('div', { className: 'toolbar' }, h('h2', {}, tr('Trazer uma edição pronta')), h('span', { className: 'space' }), h('button', { onclick: () => dialog.close() }, tr('Fechar'))), body);
  const fail = (e: unknown) => { if (ctl.signal.aborted) return; console.error(e); toast(messageOf(e)); choose(); };
  const pick = (accept: string, folder: boolean, done: (files: File[]) => void) => {
    const input = h('input', { type: 'file', accept, multiple: folder, hidden: true });
    if (folder) input.webkitdirectory = true;
    input.onchange = () => { done([...input.files ?? []]); input.remove(); };
    dialog.append(input);
    input.click();
  };

  const choose = () => {
    const way = (id: string, name: IconName, title: string, detail: string, run: () => void) => h('button', { className: 'way', 'data-way': id, onclick: run }, icon(name), h('b', {}, tr(title)), h('span', {}, tr(detail)));
    body.replaceChildren(
      way('capcut', 'folder', 'Projeto do CapCut', 'Escolha a pasta do projeto. Cada corte, texto, transição e animação vem separado.', () => pick('', true, fromFolder)),
      way('xml', 'file', 'Premiere, DaVinci Resolve ou Vegas', 'No outro programa, exporte como "Final Cut Pro XML" e escolha o arquivo aqui.', () => pick('.xml', false, fromXml)),
      way('video', 'film', 'Vídeo já exportado', 'A análise separa cenas, textos, fala e som. O que foi gravado dentro da imagem não volta a ser o original.', () => pick('video/*,.mkv,.mov', false, fromVideo)),
      h('details', {}, h('summary', {}, tr('Onde fica a pasta do projeto do CapCut?')), h('p', { className: 'hint' }, tr('No Windows: AppData, Local, CapCut, User Data, Projects, com.lveditor.draft. No Mac: Filmes, CapCut, User Data, Projects, com.lveditor.draft. Cada projeto é uma pasta. O CapCut do celular não guarda uma pasta que dê para abrir: nesse caso, use o vídeo exportado.'))));
  };

  const fromFolder = async (files: File[]) => {
    const drafts = files.filter(f => CAPCUT_FILES.test(f.name) && f.size < TEXT_LIMIT).sort((a, b) => a.webkitRelativePath.split('/').length - b.webkitRelativePath.split('/').length || b.size - a.size);
    try {
      if (!drafts.length) throw new Error('não achei um projeto do CapCut nesta pasta');
      let problem: unknown;
      for (const draft of drafts) try { found(importCapcut(await draft.text(), draft.webkitRelativePath.split('/').at(-2) ?? ''), files); return; } catch (e) { problem ??= e; }
      throw problem;
    } catch (e) { fail(e); }
  };
  const fromXml = async ([file]: File[]) => {
    if (!file) return;
    try { if (file.size > TEXT_LIMIT) throw new Error('arquivo de projeto grande demais'); found(importXml(await file.text()), []); } catch (e) { fail(e); }
  };

  const fromVideo = ([file]: File[]) => {
    if (!file) return;
    const check = (label: string, id: string) => { const input = h('input', { type: 'checkbox', checked: true, 'data-option': id }); return { input, label: h('label', { className: 'check' }, input, tr(label)) }; };
    const texts = check('Ler os textos da imagem e criar textos editáveis', 'texts'), cover = check('Cobrir o texto original com desfoque, para o novo aparecer no lugar', 'cover'), speech = check('Criar legendas a partir da fala', 'speech'), split = check('Separar o som da imagem', 'split');
    const language = h('select', { 'aria-label': tr('Idioma dos textos e da fala') }, ...Object.entries(LOCALES).map(([id, name]) => h('option', { value: id, selected: id === locale() }, name)));
    const progress = h('progress', { max: 1, value: 0, hidden: true }), status = h('p', { className: 'hint', role: 'status' }, tr('Feito no seu computador: nada é enviado.')), go = h('button', { className: 'primary', 'data-go': '' }, tr('Analisar'));
    go.onclick = async () => {
      for (const c of [texts.input, cover.input, speech.input, split.input, language, go]) c.disabled = true;
      progress.hidden = false;
      try {
        const media = await probe(file);
        const parts = await breakDown(media, file, { texts: texts.input.checked, speech: speech.input.checked, language: language.value, cores }, (phase, ratio) => {
          progress.value = ratio;
          status.textContent = tr(PHASES[phase], { percent: Math.floor(ratio * 100) });
        }, ctl.signal);
        ctl.signal.throwIfAborted();
        found(rebuild(media, parts.fps, parts, { cover: cover.input.checked, split: split.input.checked }), [file]);
      } catch (e) { fail(e); }
    };
    body.replaceChildren(h('h3', {}, file.name), texts.label, h('label', { className: 'row' }, h('span', {}, tr('Idioma dos textos e da fala')), language), cover.label, speech.label, split.label, status, progress, h('div', { className: 'buttons' }, h('button', { onclick: choose }, tr('Voltar')), go));
  };

  /** Mostra tudo o que foi achado e procura os arquivos que a edição usa. */
  const found = (edit: ImportedEdit, given: File[]) => {
    const files = new Map<string, File>(), missing = h('div');
    const match = (list: File[]) => {
      const byName = new Map(list.map(f => [f.name.toLowerCase(), f]));
      for (const w of edit.wanted) { const file = byName.get(w.fileName.toLowerCase()); if (file) files.set(w.media.id, file); }
      const left = edit.wanted.filter(w => !files.has(w.media.id));
      missing.replaceChildren(...left.length ? [h('p', {}, tr('Faltam {count} arquivos que esta edição usa. Mostre a pasta onde eles estão.', { count: left.length })),
        h('p', { className: 'hint' }, left.slice(0, 6).map(w => w.fileName).join(', ') + (left.length > 6 ? '…' : '')), h('button', { 'data-find': '', onclick: () => pick('', true, match) }, icon('folder'), tr('Procurar numa pasta'))]
        : [h('p', { className: 'hint' }, tr('Todos os arquivos foram encontrados.'))]);
    };
    const open = h('button', { className: 'primary', 'data-open': '' }, tr('Abrir para editar'));
    open.onclick = async () => {
      open.disabled = true;
      try { await onOpen(edit, files); dialog.close(); } catch (e) { open.disabled = false; toast(messageOf(e)); }
    };
    const line = (f: Finding) => h('li', { className: f.fate }, h('b', {}, tr(f.what)), h('span', {}, f.count > 1 ? `×${f.count}` : ''), f.details.length ? h('small', {}, f.details.slice(0, 8).map(d => tr(d)).join(' · ') + (f.details.length > 8 ? '…' : '')) : '');
    const groups = (Object.keys(FATES) as Fate[]).flatMap(fate => { const list = edit.report.filter(f => f.fate === fate); return list.length ? [h('h3', { className: fate }, tr(FATES[fate])), h('ul', { className: 'report' }, ...list.map(line))] : []; });
    match(given);
    body.replaceChildren(h('div', { className: 'found' }, ...groups), missing, h('div', { className: 'buttons' }, h('button', { onclick: choose }, tr('Voltar')), open));
  };

  dialog.onclose = () => { ctl.abort(); dialog.remove(); };
  choose();
  $('body').append(dialog);
  dialog.showModal();
}
