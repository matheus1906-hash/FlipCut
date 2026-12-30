import { CREW, type Crew } from '../core/catalog/crew';
import { CAMERA_MOVES, SHOT_SIZES, STAGES, STATES, castOf, makeFilm, makeShot, progressOf, readScript, shotListCsv, shotsFrom, type CameraMove, type Film, type Shot, type ShotSize, type Stage, type State } from '../core/film';
import { GAPS, STORY_FIELDS, gapsIn, makeStoryScene, nameOf, shotsOfStory, type StoryScene } from '../core/story';
import { mediaById } from '../core/project';
import type { Media, Project } from '../core/types';
import type { Library } from '../engine/library';
import { formatNumber, tr } from '../i18n';
import { $, download, h, messageOf, safeFileName, toast } from './dom';
import { icon } from './icons';
import { openSketch } from './sketch-dialog';

type Tab = 'story' | 'script' | 'shots' | 'team';
const TABS: [Tab, string][] = [['story', 'História'], ['script', 'Roteiro'], ['shots', 'Planos'], ['team', 'Equipe']];
const EXAMPLE = 'INT. LABORATÓRIO - NOITE\n\nA cientista encara a máquina desligada. Uma luz pisca.\n\nLIA\nFuncionou. Eu acho.\n\nEXT. TELHADO - NOITE\n\nUma explosão ilumina a cidade. Lia corre até a beirada.\n\nLIA\nIsso não estava no plano.';

interface Hooks {
  project(): Project;
  update(change: (p: Project) => void): void;
  addPicture(file: File): Promise<Media>;
  chooseMedia(done: (m: Media) => void): void;
  /** Abre área, comando ou prateleira: `tipo:nome`. */
  go(where: string): void;
  animatic(): void;
}

/** Área de produção: do roteiro à lista de planos e à equipe. Tudo fica guardado no projeto. */
export class FilmPage {
  private root = $('#film');
  private tab: Tab = 'script';
  constructor(private lib: Library, private hooks: Hooks) {}

  private get film() { return this.hooks.project().film ?? makeFilm(); }
  private change(fn: (f: Film) => void) { this.hooks.update(p => { p.film ??= makeFilm(); fn(p.film); }); }
  private shot(id: string, fn: (s: Shot) => void) { this.change(f => { const s = f.shots.find(x => x.id === id); if (s) fn(s); }); }

  open(tab: Tab) { this.tab = tab; this.render(); }

  render() {
    if (this.root.hidden) return;
    const { film } = this, top = this.root.querySelector('.film-body')?.scrollTop ?? 0, seconds = film.shots.reduce((n, s) => n + s.seconds, 0);
    const body = h('div', { className: 'film-body' }, ...{ story: () => this.story(film), script: () => this.script(film), shots: () => this.shots(film), team: () => this.team(film) }[this.tab]());
    this.root.replaceChildren(h('header', {}, h('div', { className: 'switch' }, ...TABS.map(([id, label]) => h('button', { 'aria-pressed': id === this.tab, 'data-film': id, onclick: () => this.open(id) }, tr(label)))),
      h('span', { className: 'hint' }, tr('{shots} planos · {time} · {done}% pronto', { shots: film.shots.length, time: `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`, done: Math.round(progressOf(film.shots) * 100) })), h('span', { className: 'space' }),
      ...(this.tab === 'shots' ? [h('button', { onclick: () => this.change(f => { f.shots.push(makeShot({ scene: f.shots.at(-1)?.scene ?? '' })); }) }, icon('plus'), tr('Plano novo')),
        h('button', { disabled: !film.shots.length, onclick: () => download(new Blob([shotListCsv(film.shots, tr)], { type: 'text/csv' }), `${safeFileName(tr(this.hooks.project().name))}.csv`) }, tr('Baixar planilha')),
        h('button', { className: 'primary', disabled: !film.shots.length, onclick: () => this.hooks.animatic() }, tr('Pôr na linha do tempo'))] : [])), body);
    body.scrollTop = top;
  }

  private story(film: Film): Node[] {
    const scenes = film.story ?? [], change = (fn: (list: StoryScene[]) => void) => this.change(f => {
      f.story ??= [];
      const names = new Map(f.story.map((s, i) => [s.id, nameOf(s, i)]));
      fn(f.story);
      // Mudou o nome ou a ordem: os planos já criados acompanham a cena deles.
      const now = new Map(f.story.map((s, i) => [names.get(s.id), nameOf(s, i)]));
      for (const s of f.shots) s.scene = now.get(s.scene) ?? s.scene;
    });
    const set = (id: string, key: Exclude<keyof StoryScene, 'id'>, v: string) => change(list => { const s = list.find(x => x.id === id); if (s) s[key] = v; });
    const field = (s: StoryScene, key: Exclude<keyof StoryScene, 'id'>, label: string, hint: string, long = true) => {
      const input = long ? h('textarea', { value: s[key], rows: 2, maxLength: key === 'line' ? 3000 : 1000, placeholder: tr(hint), 'data-story': key }) : h('input', { value: s[key], maxLength: key === 'who' ? 80 : 200, placeholder: tr(hint), 'data-story': key });
      input.onchange = () => set(s.id, key, input.value);
      return h('label', {}, h('span', {}, tr(label)), input);
    };
    const tool = (name: Parameters<typeof icon>[0], label: string, onclick: () => void, disabled = false) => h('button', { className: 'icon', title: tr(label), 'aria-label': tr(label), disabled, onclick }, icon(name));
    const move = (i: number, to: number) => change(list => { list.splice(to, 0, ...list.splice(i, 1)); });
    const card = (s: StoryScene, i: number) => h('article', { className: 'scene-card', 'data-scene': s.id }, h('header', {}, h('b', {}, String(i + 1)), tool('up', 'Mover para cima', () => move(i, i - 1), i === 0), tool('down', 'Mover para baixo', () => move(i, i + 1), i === scenes.length - 1), tool('trash', 'Apagar cena', () => change(list => { list.splice(i, 1); }))),
      field(s, 'title', 'Nome da cena', 'Bella acha a caixa', false), field(s, 'hook', STORY_FIELDS.hook, 'O que prende antes de tudo?'), field(s, 'goal', STORY_FIELDS.goal, 'O que esta cena precisa mostrar?'), field(s, 'who', 'Quem fala', 'Bella', false), field(s, 'line', STORY_FIELDS.line, 'O que é dito?'), field(s, 'turn', STORY_FIELDS.turn, 'O que muda até o fim?'));
    const p = this.hooks.project(), limit = p.height > p.width ? 60 : 600, gaps = gapsIn(scenes, limit), shots = shotsOfStory(scenes), seconds = shots.reduce((n, x) => n + x.seconds, 0), titles = new Set(scenes.map((s, i) => nameOf(s, i)));
    // Refazer troca só os planos desta história: os do roteiro e os criados à mão ficam.
    const make = () => { this.change(f => { const old = titles; f.shots = [...f.shots.filter(s => !old.has(s.scene)), ...shotsOfStory(f.story ?? [], f.shots)]; }); this.open('shots'); };
    return [h('div', { className: 'story' }, h('div', { className: 'scene-cards' }, ...scenes.map(card), h('button', { className: 'wide', 'data-add-scene': '', onclick: () => change(list => { list.push(makeStoryScene()); }) }, icon('plus'), tr('Cena nova'))),
      h('aside', {}, h('button', { className: 'primary wide', 'data-make-story': '', disabled: !shots.length, onclick: make }, tr('Criar o storyboard da história')), h('p', { className: 'hint' }, tr('{n} planos, uns {seconds} s. O tempo é estimado pelo tamanho do texto.', { n: shots.length, seconds: formatNumber(seconds, 1) })),
        ...gaps.length ? [h('h3', {}, tr('Vale conferir')), h('ul', { className: 'gaps' }, ...gaps.map(g => h('li', { 'data-gap': g.gap }, tr(GAPS[g.gap], { names: g.names.join(', '), limit, seconds: Math.round(g.seconds) }))))] : [], h('p', { className: 'hint' }, tr('Cada parte preenchida vira um plano. Depois, em Planos, desenhe ou escolha a filmagem e ponha tudo na linha do tempo.'))))];
  }

  private script(film: Film): Node[] {
    const area = h('textarea', { value: film.script, spellcheck: false, placeholder: tr(EXAMPLE), 'aria-label': tr('Roteiro') });
    area.onchange = () => this.change(f => { f.script = area.value; });
    const file = h('input', { type: 'file', accept: '.txt,.fountain', hidden: true });
    file.onchange = () => { void file.files![0]?.text().then(t => this.change(f => { f.script = t.slice(0, 500_000); }), (e: unknown) => toast(messageOf(e))); };
    const scenes = readScript(film.script), make = () => {
      const text = area.value || tr(EXAMPLE), shots = shotsFrom(readScript(text));
      if (!shots.length) { toast(tr('Escreva uma cena primeiro.')); return; }
      // Refazer pelo roteiro mantém o que já existe para o mesmo plano: desenho, etapas e ajustes.
      this.change(f => { f.script = text; const old = new Map(f.shots.map(s => [`${s.scene}|${s.action}`, s])); f.shots = shots.map(s => old.get(`${s.scene}|${s.action}`) ?? s); });
      this.open('shots');
    };
    return [h('div', { className: 'script' }, area, h('aside', {},
      h('button', { className: 'primary wide', onclick: make }, tr(film.shots.length ? 'Atualizar os planos pelo roteiro' : 'Criar os planos do roteiro')), h('button', { className: 'wide', onclick: () => file.click() }, tr('Abrir arquivo de roteiro')), file,
      h('p', { className: 'hint' }, tr('Cada cena começa com INT. ou EXT. Antes da fala vai o nome do personagem em maiúsculas.')),
      ...(scenes.length ? [h('h3', {}, tr('Cenas')), h('ol', {}, ...scenes.map(s => h('li', {}, s.heading || tr('Sem cabeçalho')))), h('h3', {}, tr('Personagens')), h('ul', {}, ...castOf(scenes).map(([who, n]) => h('li', {}, `${who} · ${tr('{n} falas', { n })}`)))] : [])))];
  }

  private shots(film: Film): Node[] {
    if (!film.shots.length) return [h('p', { className: 'empty' }, tr('Nenhum plano ainda. Escreva o roteiro ou crie um plano.'))];
    const board = h('div', { className: 'stages' }, ...(Object.keys(STAGES) as Stage[]).map(x => h('label', {}, tr(STAGES[x]), h('progress', { max: 1, value: progressOf(film.shots, x) }))));
    return [board, h('div', { className: 'shots' }, ...film.shots.map((s, i) => this.card(s, i, film.shots.length)))];
  }

  private card(s: Shot, i: number, count: number) {
    const media = s.picture ? mediaById(this.hooks.project(), s.picture) : null, url = media && (media.thumb || (media.kind === 'image' ? this.lib.urls.get(media.id) : ''));
    const options = <T extends string>(from: Record<T, string>, value: T, label: string, set: (v: T) => void) => {
      const el = h('select', { 'aria-label': tr(label), title: tr(label) }, ...(Object.keys(from) as T[]).map(v => h('option', { value: v, selected: v === value }, tr(from[v]))));
      el.onchange = () => set(el.value as T);
      return el;
    };
    const action = h('textarea', { value: s.action, rows: 3, maxLength: 2000, 'aria-label': tr('O que acontece') }), seconds = h('input', { type: 'number', min: 0.5, max: 600, step: 0.5, value: s.seconds, 'aria-label': tr('Segundos') });
    action.onchange = () => this.shot(s.id, x => { x.action = action.value; });
    seconds.onchange = () => this.shot(s.id, x => { x.seconds = Math.min(600, Math.max(0.5, Number(seconds.value) || 3)); });
    const tool = (name: Parameters<typeof icon>[0], label: string, onclick: () => void, disabled = false) => h('button', { className: 'icon', title: tr(label), 'aria-label': tr(label), disabled, onclick }, icon(name));
    const move = (to: number) => this.change(f => { f.shots.splice(to, 0, ...f.shots.splice(i, 1)); });
    const draw = () => openSketch(url || null, file => { void this.hooks.addPicture(file).then(m => this.shot(s.id, x => { x.picture = m.id; }), (e: unknown) => toast(messageOf(e))); });
    return h('article', { className: 'shot', 'data-shot': s.id },
      h('header', {}, h('b', {}, String(i + 1)), h('span', { title: s.scene }, s.scene), tool('up', 'Mover para cima', () => move(i - 1), i === 0), tool('down', 'Mover para baixo', () => move(i + 1), i === count - 1), tool('trash', 'Apagar plano', () => this.change(f => { f.shots.splice(i, 1); }))),
      h('div', { className: 'frame' }, url ? h('img', { src: url, alt: '' }) : h('p', { className: 'hint' }, tr('Sem desenho')), h('div', {}, h('button', { onclick: draw }, tr('Desenhar')), h('button', { onclick: () => this.hooks.chooseMedia(m => this.shot(s.id, x => { x.picture = m.id; })) }, tr('Usar mídia')))),
      action, h('div', { className: 'row' }, options<ShotSize>(SHOT_SIZES, s.size, 'Enquadramento', v => this.shot(s.id, x => { x.size = v; })), options<CameraMove>(CAMERA_MOVES, s.move, 'Câmera', v => this.shot(s.id, x => { x.move = v; })), seconds),
      h('details', {}, h('summary', {}, tr('Etapas'), h('progress', { max: 1, value: progressOf([s]) })), ...(Object.keys(STAGES) as Stage[]).map(x => h('label', { className: `stage ${s.states[x]}` }, h('span', {}, tr(STAGES[x])), options<State>(STATES, s.states[x], STAGES[x], v => this.shot(s.id, y => { y.states[x] = v; }))))));
  }

  private team(film: Film): Node[] {
    const card = (c: Crew) => {
      const who = h('input', { value: film.team[c.id] ?? '', placeholder: tr('Quem cuida disto'), maxLength: 200, 'aria-label': `${tr(c.label)}: ${tr('Quem cuida disto')}` });
      who.onchange = () => this.change(f => { f.team[c.id] = who.value; });
      return h('article', { className: 'crew' }, h('h3', {}, tr(c.label)), h('p', {}, tr(c.does)), h('p', { className: 'hint' }, tr(c.here)), h('div', { className: 'row' }, who, h('button', { onclick: () => this.hooks.go(c.go) }, tr('Abrir'))));
    };
    const phases = [...new Set(CREW.map(c => c.phase))];
    return [h('p', {}, tr('As áreas de uma grande produção e onde cada trabalho acontece aqui dentro. {n} áreas.', { n: formatNumber(CREW.length) })), ...phases.flatMap(p => [h('h2', {}, tr(p)), h('div', { className: 'crews' }, ...CREW.filter(c => c.phase === p).map(card))])];
  }
}
