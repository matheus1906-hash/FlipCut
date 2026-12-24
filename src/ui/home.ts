import * as projects from '../engine/projects';
import type { ProjectCard } from '../engine/projects';
import { LOCALES, locale, localeTag, tr, type Locale } from '../i18n';
import { isDesktop } from '../engine/services';
import { $, h, messageOf, plain, toast } from './dom';
import { icon, type IconName } from './icons';
import { openMenu } from './menu';
import { looksForUpdates, setLooksForUpdates } from './update-bar';

const SKIP = 'flipcut-abrir-ultimo';
const FORMATS: [string, string, number, number][] = [['16:9', 'YouTube e cinema', 1920, 1080], ['9:16', 'TikTok, Reels e Shorts', 1080, 1920], ['1:1', 'Quadrado', 1080, 1080], ['4:5', 'Feed do Instagram', 1080, 1350], ['21:9', 'Tela larga', 2560, 1080]];
/** Quem prefere cair direto na edição pula esta tela. */
export const skipsHome = () => localStorage.getItem(SKIP) === '1';

export interface HomeHooks {
  create(width: number, height: number): void;
  open(id: string): void;
  openFile(): void;
  importEdit(): void;
  templates(): void;
  share(id: string): Promise<void>;
  language(l: Locale): void;
  /** Mudou de nome: o que está aberto também precisa mudar. */
  renamed(id: string, name: string): void;
  /** Um projeto foi apagado: se era o aberto, a edição precisa saber. */
  removed(id: string): void;
}

const showDuration = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Primeira tela: os projetos guardados e os jeitos de começar um novo. */
export class Home {
  readonly root = h('div', { id: 'home' });
  private words = '';

  constructor(private hooks: HomeHooks) {}

  async show() {
    this.root.hidden = false;
    if (!this.root.isConnected) $('body').append(this.root);
    document.body.classList.add('at-home');
    await this.render();
  }
  hide() { this.root.hidden = true; document.body.classList.remove('at-home'); }
  get visible() { return !this.root.hidden && this.root.isConnected; }

  async render() {
    let cards: ProjectCard[] = [];
    try { cards = await projects.list(); } catch (e) { console.error(e); toast(messageOf(e)); }
    const big = (name: IconName, title: string, detail: string, id: string, run: () => void) => h('button', { className: 'way', 'data-start': id, onclick: run }, icon(name), h('b', {}, tr(title)), h('span', {}, tr(detail)));
    const search = h('input', { type: 'search', placeholder: tr('Buscar projeto'), 'aria-label': tr('Buscar projeto'), value: this.words });
    const list = h('div', { className: 'projects' });
    const draw = () => {
      const found = cards.filter(c => plain(tr(c.name)).includes(plain(this.words)));
      list.replaceChildren(...found.length ? found.map(c => this.card(c)) : [h('p', { className: 'empty' }, tr(cards.length ? 'Nada encontrado. Tente outra palavra.' : 'Seus projetos aparecem aqui. Tudo o que você editar é salvo sozinho.'))]);
    };
    search.oninput = () => { this.words = search.value; draw(); };
    const language = h('select', { 'aria-label': tr('Idioma') }, ...Object.entries(LOCALES).map(([id, name]) => h('option', { value: id, selected: id === locale() }, name)));
    language.onchange = () => { this.hooks.language(language.value as Locale); void this.render(); };
    const skip = h('input', { type: 'checkbox', checked: skipsHome(), onchange: () => localStorage.setItem(SKIP, skip.checked ? '1' : '0') });
    const updates = h('input', { type: 'checkbox', checked: looksForUpdates(), onchange: () => setLooksForUpdates(updates.checked) });
    draw();
    this.root.replaceChildren(
      h('header', {}, h('h1', {}, h('img', { src: 'icon.svg', alt: '', width: 34, height: 34 }), 'FlipCut'), h('span', { className: 'space' }), ...isDesktop() ? [h('label', { className: 'check' }, updates, tr('Avisar quando sair versão nova'))] : [], h('label', { className: 'check' }, skip, tr('Abrir direto no último projeto')), language),
      h('section', { className: 'starts' },
        h('div', { className: 'new' }, h('b', {}, tr('Novo projeto')), h('div', { className: 'formats' }, ...FORMATS.map(([ratio, use, w, height]) => {
          const shape = h('i');
          shape.style.aspectRatio = `${w} / ${height}`;
          if (w >= height) shape.style.width = '34px'; else shape.style.height = '34px';
          return h('button', { 'data-format': ratio, title: tr(use), onclick: () => this.hooks.create(w, height) }, h('span', { className: 'shape' }, shape), h('b', {}, ratio), h('span', {}, tr(use)));
        }))),
        h('div', { className: 'others' }, big('template', 'Começar de um modelo', 'Edições prontas para trocar as mídias', 'templates', () => this.hooks.templates()),
          big('sparkle', 'Trazer uma edição pronta', 'Do CapCut, Premiere, DaVinci ou um vídeo já editado', 'import', () => this.hooks.importEdit()), big('folder', 'Abrir arquivo', 'Projeto recebido de alguém', 'file', () => this.hooks.openFile()))),
      h('section', { className: 'mine' }, h('div', { className: 'toolbar' }, h('h2', {}, tr('Meus projetos')), h('span', { className: 'space' }), search), list));
  }

  private card(c: ProjectCard) {
    const when = new Date(c.updated).toLocaleString(localeTag(), { dateStyle: 'medium', timeStyle: 'short' }), name = tr(c.name);
    const picture = h('span', { className: 'picture' });
    if (c.thumb) picture.style.backgroundImage = `url(${c.thumb})`;
    picture.append(h('span', { className: 'time' }, showDuration(c.duration)));
    const more = h('button', { className: 'icon', title: tr('Opções'), 'aria-label': `${tr('Opções')}: ${name}` }, icon('more'));
    more.onclick = () => this.options(more, c);
    return h('article', { 'data-project': c.id }, h('button', { className: 'open', title: name, onclick: () => this.hooks.open(c.id) }, picture, h('b', {}, name), h('small', {}, `${when} · ${c.width}×${c.height}`)), more);
  }

  private options(anchor: HTMLElement, c: ProjectCard) {
    const act = (work: () => Promise<unknown>) => async () => { menu.close(); try { await work(); await this.render(); } catch (e) { console.error(e); toast(messageOf(e)); } };
    const item = (name: IconName, label: string, id: string, onclick: () => void) => h('button', { 'data-do': id, onclick }, icon(name), tr(label));
    const menu = openMenu(anchor, () => [
      item('open', 'Abrir', 'open', () => { menu.close(); this.hooks.open(c.id); }),
      item('text', 'Mudar o nome', 'rename', () => { menu.close(); void this.ask(tr(c.name)).then(async name => { if (name) { await projects.rename(c.id, name); this.hooks.renamed(c.id, name); } await this.render(); }).catch((e: unknown) => { console.error(e); toast(messageOf(e)); }); }),
      item('copy', 'Duplicar', 'copy', act(() => projects.duplicate(c.id, tr('{name} (cópia)', { name: tr(c.name) }).slice(0, 80)))),
      item('share', 'Compartilhar', 'share', act(() => this.hooks.share(c.id))),
      item('trash', 'Apagar', 'delete', act(async () => {
        if (!confirm(tr('Apagar "{name}"? As cópias das mídias dele também saem do FlipCut. Seus arquivos originais não mudam.', { name: tr(c.name) }))) return;
        await projects.remove(c.id);
        this.hooks.removed(c.id);
      })),
    ]);
  }

  private ask(value: string) {
    return new Promise<string>(done => {
      const input = h('input', { value, maxLength: 80, 'aria-label': tr('Nome do projeto') });
      const form = h('form', { method: 'dialog' }, h('h2', {}, tr('Mudar o nome')), input, h('div', { className: 'buttons' }, h('button', { type: 'button', onclick: () => dialog.close() }, tr('Cancelar')), h('button', { className: 'primary' }, tr('Salvar'))));
      const dialog = h('dialog', { className: 'share' }, form);
      let answer = '';
      form.onsubmit = () => { answer = input.value.trim(); };
      dialog.onclose = () => { dialog.remove(); done(answer); };
      $('body').append(dialog);
      dialog.showModal();
      input.select();
    });
  }
}
