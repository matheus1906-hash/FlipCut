import * as projects from '../engine/projects';
import type { ProjectCard } from '../engine/projects';
import { TEMPLATES, stillOf } from '../core/catalog/templates';
import type { MachineInfo } from '../engine/machine';
import { LOCALES, formatNumber, locale, localeTag, tr, type Locale } from '../i18n';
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
  /** Projeto em pé, já com o painel do Short aberto. */
  shorts(): void;
  /** Vários vídeos de uma vez, cortes de live e pasta vigiada. */
  batch(): void;
  space(): void;
  versions(id: string, name: string): Promise<void>;
  /** Começa um projeto já com este modelo escolhido. */
  template(id: string): void;
  machine(): MachineInfo;
  share(id: string): Promise<void>;
  language(l: Locale): void;
  /** Mudou de nome: o que está aberto também precisa mudar. */
  renamed(id: string, name: string): void;
  /** Um projeto foi apagado: se era o aberto, a edição precisa saber. */
  removed(id: string): void;
}

const WELCOME = 'capa.webp';
const AS_LIST = 'flipcut-lista', asList = () => localStorage.getItem(AS_LIST) === '1';
const ORDERS = {
  recent: { label: 'Mais recentes', by: (a: ProjectCard, b: ProjectCard) => b.updated - a.updated },
  name: { label: 'Nome', by: (a: ProjectCard, b: ProjectCard) => tr(a.name).localeCompare(tr(b.name), localeTag()) },
  long: { label: 'Mais longos', by: (a: ProjectCard, b: ProjectCard) => b.duration - a.duration },
};
type Order = keyof typeof ORDERS;
const showDate = (at: number) => new Date(at).toLocaleString(localeTag(), { dateStyle: 'medium', timeStyle: 'short' });
const showDuration = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Primeira tela: os projetos guardados e os jeitos de começar um novo. */
export class Home {
  readonly root = h('div', { id: 'home' });
  private words = '';
  private order: Order = 'recent';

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
    this.root.replaceChildren(this.sidebar(), h('div', { className: 'desk-home', role: 'main' }, ...this.notice(cards), h('section', { className: 'starts' }, this.hero(cards), this.formats()), this.mine(cards), this.models()));
    void this.showSpace();
  }

  private sidebar() {
    const way = (name: IconName, label: string, id: string, run?: () => void) => h('button', { className: 'way', 'data-start': id, ...run ? { onclick: run } : { 'aria-current': 'page' } }, icon(name), tr(label));
    const language = h('select', { 'aria-label': tr('Idioma') }, ...Object.entries(LOCALES).map(([id, name]) => h('option', { value: id, selected: id === locale() }, name)));
    language.onchange = () => { this.hooks.language(language.value as Locale); void this.render(); };
    const check = (label: string, on: boolean, set: (on: boolean) => void) => {
      const input = h('input', { type: 'checkbox', checked: on, onchange: () => set(input.checked) });
      return h('label', { className: 'check' }, input, tr(label));
    };
    const { cores, memoryGB, gpu } = this.hooks.machine();
    return h('aside', { className: 'side' }, h('h1', {}, h('img', { src: 'icon.svg', alt: '', width: 30, height: 30 }), 'FlipCut'),
      way('home', 'Meus projetos', 'projects'), way('phone', 'Montar um Short', 'shorts', () => this.hooks.shorts()), way('list', 'Preparar vários vídeos', 'batch', () => this.hooks.batch()), way('template', 'Começar de um modelo', 'templates', () => this.hooks.templates()),
      way('film', 'Trazer uma edição pronta', 'import', () => this.hooks.importEdit()), way('folder', 'Abrir arquivo', 'file', () => this.hooks.openFile()),
      h('footer', {}, check('Abrir direto no último projeto', skipsHome(), on => localStorage.setItem(SKIP, on ? '1' : '0')),
        ...isDesktop() ? [check('Avisar quando sair versão nova', looksForUpdates(), setLooksForUpdates)] : [], language,
        h('dl', {}, h('div', {}, h('dt', {}, tr('Este computador')), h('dd', { title: gpu }, tr('{cores} núcleos, {memory} GB', { cores, memory: formatNumber(memoryGB, 0) })), ...gpu ? [h('dd', { title: gpu }, gpu)] : []),
          h('div', {}, h('dt', {}, tr('Espaço usado pelos projetos')), this.space, h('button', { 'data-start': 'space', onclick: () => this.hooks.space() }, tr('Espaço e segurança'))))));
  }
  /** Projeto que estava aberto quando o programa parou de repente. */
  recovered: { id: string; name: string; at: number } | null = null;
  private notice(cards: ProjectCard[]): Node[] {
    const { recovered: r } = this;
    if (!r || !cards.some(c => c.id === r.id)) return [];
    const gone = () => { this.recovered = null; box.remove(); };
    const box = h('div', { className: 'recovered', role: 'alert' }, h('p', {}, tr('O FlipCut fechou sem avisar. A edição de "{name}" foi recuperada como estava em {time}.', { name: tr(r.name), time: showDate(r.at) })), h('button', { className: 'primary', 'data-recover': '', onclick: () => { gone(); this.hooks.open(r.id); } }, tr('Continuar editando')), h('button', { onclick: gone }, tr('Dispensar')));
    return [box];
  }
  private space = h('dd');
  private async showSpace() {
    const { usage = 0 } = await navigator.storage?.estimate?.() ?? {};
    this.space.textContent = `${formatNumber(usage / 1e9, 1)} GB`;
  }

  /** O projeto mais recente em destaque; na primeira vez, um convite para começar. */
  private hero([last]: ProjectCard[]) {
    const cover = (picture: string, soft: boolean) => {
      const layers = [h('span', { className: `cover${soft ? ' soft' : ''}` }), ...soft ? [h('span', { className: 'whole' })] : [], h('span', { className: 'shade' })];
      for (const l of layers.slice(0, -1)) l.style.backgroundImage = `url(${picture})`;
      return layers;
    };
    const go = (label: string) => h('span', { className: 'go' }, icon('play'), tr(label));
    if (!last) return h('button', { className: 'last', onclick: () => this.hooks.create(1920, 1080) }, ...cover(WELCOME, false), h('strong', {}, tr('Seu primeiro vídeo começa aqui')), h('small', {}, tr('Tudo o que você editar é salvo sozinho neste computador.')), go('Criar projeto'));
    return h('button', { className: 'last', title: tr(last.name), onclick: () => this.hooks.open(last.id) }, ...last.thumb ? cover(last.thumb, true) : cover(WELCOME, false),
      h('strong', {}, tr(last.name)), h('small', {}, `${showDate(last.updated)} · ${showDuration(last.duration)}`), go('Continuar editando'));
  }

  private formats() {
    return h('div', { className: 'new' }, h('h2', {}, tr('Novo projeto')), h('div', { className: 'formats' }, ...FORMATS.map(([ratio, use, w, height]) => {
      const shape = h('i');
      shape.style.aspectRatio = `${w} / ${height}`;
      if (w >= height) shape.style.width = '30px'; else shape.style.height = '30px';
      return h('button', { 'data-format': ratio, title: tr(use), onclick: () => this.hooks.create(w, height) }, h('span', { className: 'shape' }, shape), h('b', {}, ratio), h('span', {}, tr(use)));
    })));
  }

  private mine(cards: ProjectCard[]) {
    const search = h('input', { type: 'search', placeholder: tr('Buscar projeto'), 'aria-label': tr('Buscar projeto'), value: this.words });
    const list = h('div', { className: 'projects' });
    const order = h('select', { 'aria-label': tr('Ordenar') }, ...Object.entries(ORDERS).map(([id, { label }]) => h('option', { value: id, selected: id === this.order }, tr(label))));
    const shape = h('button', { className: 'icon', title: tr('Mostrar em lista'), 'aria-label': tr('Mostrar em lista'), onclick: () => { localStorage.setItem(AS_LIST, asList() ? '0' : '1'); draw(); } }, icon('list'));
    const draw = () => {
      const found = cards.filter(c => plain(tr(c.name)).includes(plain(this.words))).sort(ORDERS[this.order].by);
      list.classList.toggle('list', asList());
      shape.setAttribute('aria-pressed', String(asList()));
      list.replaceChildren(...found.length ? found.map(c => this.card(c)) : [h('p', { className: 'empty' }, tr(cards.length ? 'Nada encontrado. Tente outra palavra.' : 'Seus projetos aparecem aqui. Tudo o que você editar é salvo sozinho.'))]);
    };
    search.oninput = () => { this.words = search.value; draw(); };
    order.onchange = () => { this.order = order.value as Order; draw(); };
    draw();
    return h('section', { className: 'mine' }, h('div', { className: 'toolbar' }, h('h2', {}, tr('Meus projetos')), h('span', { className: 'space' }), search, order, shape), list);
  }

  private models() {
    return h('section', { className: 'mine' }, h('div', { className: 'toolbar' }, h('h2', {}, tr('Modelos para começar')), h('span', { className: 'space' }), h('button', { onclick: () => this.hooks.templates() }, tr('Ver todos'))),
      h('div', { className: 'models' }, ...TEMPLATES.filter(t => !t.theme).slice(0, 18).map(t => h('button', { 'data-model': t.id, onclick: () => this.hooks.template(t.id) }, h('img', { src: stillOf(t), alt: '', loading: 'lazy' }), tr(t.label)))));
  }

  private card(c: ProjectCard) {
    const when = showDate(c.updated), name = tr(c.name);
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
      item('undo', 'Versões anteriores', 'versions', () => { menu.close(); void this.hooks.versions(c.id, tr(c.name)).catch((e: unknown) => { console.error(e); toast(messageOf(e)); }); }),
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
