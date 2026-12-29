import { MOST_TERMS, parseTerms, showTerms, type Term } from '../core/dictionary';
import { tr } from '../i18n';
import { $, download, h, toast } from './dom';

const KEY = 'flipcut-dicionario', LARGEST = 1024 * 1024;

/** Nomes que valem em todos os projetos deste computador. */
export const ownTerms = (): Term[] => parseTerms(localStorage.getItem(KEY) ?? '');
export const keepTerms = (terms: Term[]) => localStorage.setItem(KEY, showTerms(terms));

/** Abre os dois dicionários lado a lado: o do projeto e o da pessoa. */
export function openDictionary(project: Term[], onSave: (project: Term[]) => void) {
  const list = (label: string, hint: string, terms: Term[], file: string) => {
    const box = h('textarea', { value: showTerms(terms), rows: 11, spellcheck: false, 'aria-label': tr(label), placeholder: 'Victor Krauss = Vítor Kraus\nMercado Livre' });
    const count = h('small', { role: 'status' }), show = () => { count.textContent = tr('Nomes: {n}', { n: parseTerms(box.value).length }); };
    const input = h('input', { type: 'file', accept: '.txt,.csv,text/plain', hidden: true });
    input.onchange = async () => {
      const [chosen] = input.files!;
      input.value = '';
      if (!chosen) return;
      if (chosen.size > LARGEST) { toast(tr('Esta lista é grande demais. O limite é {n} nomes.', { n: MOST_TERMS })); return; }
      box.value = showTerms(parseTerms(`${box.value}\n${await chosen.text()}`));
      show();
    };
    box.oninput = show;
    show();
    return { box, root: h('section', {}, h('h3', {}, tr(label)), h('p', { className: 'hint' }, tr(hint)), box, h('div', { className: 'node-tools' }, count, input,
      h('button', { onclick: () => input.click() }, tr('Importar lista')), h('button', { onclick: () => download(new Blob([`${showTerms(parseTerms(box.value))}\n`], { type: 'text/plain' }), file) }, tr('Exportar lista')))) };
  };
  const here = list('Dicionário do projeto', 'Vale só neste projeto e vai junto com ele.', project, 'dicionario-do-projeto.txt');
  const mine = list('Meu dicionário', 'Vale em todos os projetos deste computador.', ownTerms(), 'meu-dicionario.txt');
  const dialog = h('dialog', { id: 'dictionary', className: 'wide' }, h('h2', {}, tr('Dicionário de nomes')),
    h('p', { className: 'hint' }, tr('Um nome por linha, escrito como deve sair. Depois do sinal de igual, escreva os erros que a legenda costuma cometer, separados por vírgula.')),
    h('div', { className: 'pair' }, here.root, mine.root),
    h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Cancelar')), h('button', { className: 'primary', onclick: () => {
      keepTerms(parseTerms(mine.box.value));
      onSave(parseTerms(here.box.value));
      dialog.close();
      toast(tr('Dicionário guardado.'));
    } }, tr('Guardar'))));
  dialog.onclose = () => dialog.remove();
  $('body').append(dialog);
  dialog.showModal();
}
