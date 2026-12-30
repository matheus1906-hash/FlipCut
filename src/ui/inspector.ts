import { keyAt, setValue, toggleKey, valueAt } from '../core/animate';
import { allTransitions, transitionById } from '../core/catalog/transitions';
import * as edit from '../core/edit';
import { activeSide, clamp, findClip, isTimed, mediaOf } from '../core/project';
import type { Store } from '../core/store';
import type { AnimatedProp, Blend, Clip, Media, Side, Track } from '../core/types';
import type { Renderer } from '../engine/renderer';
import { formatNumber, tr } from '../i18n';
import { ColorPage, windowFields } from './color-page';
import { TEXT_ANIMATION_NAMES, TEXT_FONT_NAMES, TEXT_STYLE_NAMES } from './text-names';
import { $, h } from './dom';
import { effectsPage, graphicFields, isGraphic } from './effects-page';
import { Fields, decibels, degrees, percent, seconds, signed, type Range } from './fields';
import { openGallery } from './gallery';
import { icon } from './icons';
import { chromaFields } from './chroma';
import { MASTER, channelOf } from '../core/desk';
import { ChannelPanel } from './channel-panel';
import { ScenePage } from './scene-page';
import { SoundRack } from './sound-rack';
import { CURVE_LABELS, trackName } from './timeline';
import type { Library } from '../engine/library';
import type { Player } from '../engine/player';
import { openTrackDialog } from './track-dialog';
import type { Scopes } from './scopes';

type Tab = 'scene' | 'image' | 'color' | 'effects' | 'sound';
const TABS: [Tab, string][] = [['scene', '3D'], ['image', 'Imagem'], ['color', 'Cor'], ['effects', 'Efeitos'], ['sound', 'Som']];
const BLEND_LABELS: Record<Blend, string> = {
  normal: 'Normal', darken: 'Escurecer', multiply: 'Multiplicar', burn: 'Queimar cores', linearburn: 'Queimar linear', lighten: 'Clarear', screen: 'Tela', dodge: 'Subexpor cores', add: 'Somar luz',
  overlay: 'Sobrepor', softlight: 'Luz suave', hardlight: 'Luz forte', vividlight: 'Luz viva', difference: 'Diferença', exclusion: 'Exclusão', subtract: 'Subtrair', divide: 'Dividir',
  hue: 'Matiz', saturation: 'Saturação', color: 'Cor', luminosity: 'Brilho',
  linearlight: 'Luz linear', pinlight: 'Luz pontual', hardmix: 'Mistura sólida', darkercolor: 'Cor mais escura', lightercolor: 'Cor mais clara', dissolve: 'Dissolver',
};
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4];

/** Onde a área de trabalho muda o que o painel mostra. */
export type Focus = 'clip' | 'color' | 'sound';

interface Selection { clip: Clip; side: Side; track: Track; media: Media | null }

const fadeLimit = (side: Side) => Math.max(0.5, Math.min(10, side.duration));

export class Inspector {
  private root = $('#inspector');
  private tab: Tab = 'image';
  private fields: Fields;
  private colorPage: ColorPage;
  /** Atualizam os controles animados quando o cursor anda. */
  private followers: (() => void)[] = [];

  private scenePage: ScenePage;
  readonly rack: SoundRack;
  private channels: ChannelPanel;
  private focus: Focus = 'clip';
  private lastClip = '';
  /** Canal da mesa em edição; null mostra o clipe selecionado. */
  channel: string | null = null;

  constructor(private store: Store, private scopes: Scopes, renderer: Renderer, private player: Player, private lib: Library, private selected: () => string | null,
    private time: () => number, private flip: () => void, private refreshView: () => void) {
    this.fields = new Fields(store, selected);
    this.scenePage = new ScenePage(this.fields, () => this.render(), { actionsOf: id => renderer.scenes?.actionsOf(id) ?? [], time: () => this.clipTime(), open: () => void this.openWorkshop() });
    this.rack = new SoundRack(store, this.fields);
    this.channels = new ChannelPanel(store, this.fields, time);
    this.colorPage = new ColorPage(this.fields, scopes, renderer, () => { this.render(); this.refreshView(); });
  }

  /** Tempo do cursor dentro do clipe escolhido. */
  private clipTime() { const found = findClip(this.store.project, this.selected()); return found ? Math.min(Math.max(0, this.time() - found.clip.start), activeSide(found.clip).duration) : 0; }
  /** A bancada carrega o motor 3D inteiro, então só vem quando é aberta. */
  async openWorkshop() {
    this.player.pause();
    const { openWorkshop } = await import('./workshop/workshop');
    await openWorkshop(this.fields, this.lib, this.time, t => { this.player.seek(t); this.render(); });
  }

  onFrame() { for (const f of this.followers) f(); }

  setFocus(focus: Focus, tab?: Tab) { this.focus = focus; if (tab) this.tab = tab; this.render(); }

  /** Rodas, tons e curvas do clipe, para a mesa larga da área Cor. */
  colorDesk(): Node[] {
    const found = findClip(this.store.project, this.selected());
    if (!found || found.track.kind === 'audio') return [h('p', { className: 'empty' }, tr('Selecione um clipe na linha do tempo para tratar a cor.'))];
    return this.colorPage.desk(activeSide(found.clip));
  }

  private soundFocus(found: { clip: Clip; track: Track } | null): Node[] {
    const p = this.store.project, clip = found && mediaOf(p, activeSide(found.clip))?.hasAudio ? found.clip : null;
    if (this.channel && !channelOf(p, this.channel)) this.channel = null;
    const id = this.channel;
    const pick = this.fields.select(id ?? '', { '': clip ? 'Clipe selecionado' : 'Nenhum clipe', ...Object.fromEntries([...p.tracks.map(t => [t.id, trackName(t)]), ...p.buses.map(b => [b.id, b.name])]), [MASTER]: 'Geral' }, v => { this.channel = v || null; this.render(); });
    pick.setAttribute('aria-label', tr('Canal'));
    const body = id ? [...this.channels.render(id), ...this.rack.render(channelOf(p, id)!.audio, q => channelOf(q, id)?.audio ?? null)]
      : found && clip ? this.soundPage({ ...found, side: activeSide(clip), media: mediaOf(p, activeSide(clip)) }) : [h('p', { className: 'empty' }, tr('Clique num clipe com som ou no nome de um canal da mesa.'))];
    return [this.fields.row('Tratar', pick), ...body];
  }

  /** Faixa do alto: o que está sendo ajustado. */
  private head(found: { clip: Clip } | null) {
    const side = found && activeSide(found.clip), name = side && (mediaOf(this.store.project, side)?.name ?? side.text.replace(/\n/g, ' '));
    return h('header', { className: 'strip-head' }, h('b', {}, name || tr(side?.adjust ? 'Camada de ajuste' : side?.scene ? 'Cena 3D' : 'Ajustes do clipe')), ...side ? [h('small', {}, `${formatNumber(side.duration, 1)} s`)] : []);
  }

  private place(key: string, ...nodes: Node[]) {
    const old = this.root.querySelector<HTMLElement>('.page'), scroll = old?.dataset.key === key ? old.scrollTop : 0;
    const page = h('div', { className: 'page' }, ...nodes);
    page.dataset.key = key;
    return { page, settle: () => { page.scrollTop = scroll; this.scopes.update(true); } };
  }

  render() {
    this.followers = [];
    const found = findClip(this.store.project, this.selected());
    this.root.classList.toggle('side-b', found?.clip.active === 1);
    if (this.focus === 'sound') {
      this.colorPage.leave();
      const { page, settle } = this.place(`sound:${this.channel ?? this.selected()}`, ...this.soundFocus(found));
      this.root.replaceChildren(this.head(this.channel ? null : found), page);
      settle();
      return;
    }
    if (!found) {
      this.colorPage.leave();
      this.root.replaceChildren(this.head(null), h('div', { className: 'empty' }, h('p', {}, tr('Selecione um clipe na linha do tempo para ajustar imagem, cor e som.'))));
      return;
    }
    const side = activeSide(found.clip);
    const sel: Selection = { ...found, side, media: mediaOf(this.store.project, side) };
    const tabs = TABS.filter(([id]) => this.supports(id, sel));
    if (!tabs.some(([id]) => id === this.tab)) this.tab = tabs[0]?.[0] ?? 'image';
    if (this.focus === 'color' && found.track.kind !== 'audio') {
      const { page, settle } = this.place(`color:${found.clip.id}`, ...this.colorPage.side(side));
      this.root.replaceChildren(this.head(found), this.sides(sel), page);
      settle();
      return;
    }
    // Quem escolhe uma cena 3D quer mexer nela, não no enquadramento.
    if (side.scene && found.clip.id !== this.lastClip) this.tab = 'scene';
    this.lastClip = found.clip.id;
    if (this.tab !== 'color') this.colorPage.leave();
    const pages: Record<Tab, () => Node[]> = {
      scene: () => this.scenePage.render(side), image: () => this.imagePage(sel), color: () => this.colorPage.render(side), effects: () => effectsPage(this.fields, side), sound: () => this.soundPage(sel),
    };
    const { page, settle } = this.place(`${this.tab}:${found.clip.id}`, ...pages[this.tab]());
    this.root.replaceChildren(this.head(found), this.sides(sel), h('div', { className: 'tabs', role: 'tablist' }, ...tabs.map(([id, label]) =>
      h('button', { role: 'tab', 'aria-selected': id === this.tab, onclick: () => { this.tab = id; this.render(); this.refreshView(); } }, tr(label)))), page);
    settle();
  }

  private supports(tab: Tab, { track, media, side }: Selection) {
    if (tab === 'sound') return !!media?.hasAudio;
    if (tab === 'scene') return !!side.scene;
    return track.kind !== 'audio';
  }

  private sides({ clip }: Selection) {
    const button = (i: 0 | 1) => h('button', {
      className: i ? 'b' : 'a', 'aria-pressed': clip.active === i, onclick: () => { if (clip.active !== i) this.flip(); },
    }, tr(i && !clip.sides[1] ? 'Criar lado B' : i ? 'Lado B' : 'Lado A'));
    return h('div', { className: 'sides' }, button(0), button(1));
  }

  private imagePage(sel: Selection): Node[] {
    const { clip, side, media } = sel;
    return [
      ...(side.adjust ? [this.adjustHint(), this.durationField(clip, side)] : side.scene ? [this.durationField(clip, side)] : media ? this.mediaFields(sel) : this.textFields(side)),
      ...(isGraphic(side) ? [this.fields.title('Gráfico'), ...graphicFields(this.fields, side)] : []),
      this.fields.title('Enquadramento'),
      ...(media?.kind === 'video' ? [this.fields.button('Seguir e estabilizar', () => openTrackDialog(this.store, this.lib, clip.id, this.time()))] : []),
      this.animated('scale', { label: 'Tamanho', min: 0.1, max: 4, reset: 1, show: percent }),
      this.animated('x', { label: 'Horizontal', min: -1, max: 1, reset: 0, show: signed }),
      this.animated('y', { label: 'Vertical', min: -1, max: 1, reset: 0, show: signed }),
      this.animated('rotation', { label: 'Rotação', min: -180, max: 180, step: 1, reset: 0, show: degrees }),
      this.animated('tiltY', { label: 'Virar para o lado', min: -90, max: 90, step: 1, reset: 0, show: degrees }),
      this.animated('tiltX', { label: 'Deitar', min: -90, max: 90, step: 1, reset: 0, show: degrees }),
      this.animated('depth', { label: 'Profundidade', min: -3, max: 0.8, reset: 0, show: signed }),
      this.animated('opacity', { label: 'Opacidade', min: 0, max: 1, reset: 1, show: percent }),
      ...(clip.transition ? [] : [this.fields.slider({ label: 'Surgir', min: 0, max: fadeLimit(side), reset: 0, show: seconds }, side.showIn, (s, v) => { s.showIn = v; })]),
      this.fields.slider({ label: 'Sumir', min: 0, max: fadeLimit(side), reset: 0, show: seconds }, side.showOut, (s, v) => { s.showOut = v; }),
      ...this.fadeCurves(clip, side.showIn, side.showOut),
      this.fields.check('Espelhar', side.mirror, s => { s.mirror = !s.mirror; }),
      ...(media ? [this.fields.check('Preencher o fundo com desfoque', side.fillBlur, s => { s.fillBlur = !s.fillBlur; })] : []),
      this.fields.title('Composição'),
      this.fields.choice('Mistura', side.blend, BLEND_LABELS, (s, v) => { s.blend = v; }),
      this.fields.slider({ label: 'Desfoque', min: 0, max: 1, reset: 0, show: percent }, side.blur, (s, v) => { s.blur = v; }),
      ...(media ? chromaFields(this.fields, clip, side, this.player) : []),
      this.fields.title('Recorte'),
      ...windowFields(this.fields, side.mask, s => s.mask),
      this.fields.title('Entrada'),
      ...this.transitionFields(clip),
      ...this.linkField(sel),
    ];
  }

  private adjustHint() { return h('p', { className: 'empty' }, tr('Cor e efeitos desta camada valem para tudo o que está embaixo dela.')); }

  private mediaFields({ clip, side, media, track }: Selection): Node[] {
    const p = this.store.project;
    const options = p.media.filter(m => m.kind !== 'lut' && m.kind !== 'model' && (m.kind === 'audio') === (track.kind === 'audio'));
    const pick = h('select', { 'aria-label': tr('Mídia deste lado') }, ...options.map(m => h('option', { value: m.id, selected: m.id === media!.id }, m.name)));
    pick.onchange = () => {
      const chosen = p.media.find(m => m.id === pick.value);
      if (chosen) this.store.update(q => edit.replaceMedia(q, clip.id, chosen));
    };
    const nodes: Node[] = [this.fields.row('Mídia', pick), this.durationField(clip, side)];
    if (isTimed(media)) {
      const speed = h('select', {}, ...SPEEDS.map(v => h('option', { value: v, selected: v === side.speed }, `${formatNumber(v, 2)}x`)));
      speed.onchange = () => this.store.update(q => edit.setSpeed(q, clip.id, +speed.value));
      nodes.push(this.fields.row('Velocidade', speed));
      if (side.speed !== 1 && media!.hasAudio) nodes.push(this.fields.check('Manter o tom da voz', !!side.keepPitch, s => { if (s.keepPitch) delete s.keepPitch; else s.keepPitch = true; }));
    }
    return nodes;
  }

  private textFields(side: Side): Node[] {
    const area = h('textarea', { value: side.text, 'aria-label': tr('Texto'), rows: 3 });
    area.oninput = () => this.fields.live(s => { s.text = area.value; });
    area.onchange = () => this.store.commit();
    return [
      area,
      this.fields.choice('Estilo', side.textStyle, TEXT_STYLE_NAMES, (s, v) => { s.textStyle = v; }),
      this.fields.choice('Animação', side.textAnimation, TEXT_ANIMATION_NAMES, (s, v) => { s.textAnimation = v; }),
      this.fields.choice('Fonte', side.textFont, TEXT_FONT_NAMES, (s, v) => { s.textFont = v; }),
      this.fields.color('Cor', side.textColor, (s, v) => { s.textColor = v; }),
      ...side.textStyle === 'title' || side.textStyle === 'plain' || side.textStyle === 'hollow' ? [] : [this.fields.color('Cor de trás', side.textBack, (s, v) => { s.textBack = v; })],
      this.durationField(findClip(this.store.project, this.selected())!.clip, side),
    ];
  }

  private durationField(clip: Clip, side: Side) {
    const input = h('input', { type: 'number', min: 0.1, step: 0.1, value: side.duration.toFixed(2) });
    input.onchange = () => this.store.update(p => edit.setDuration(p, clip.id, +input.value || side.duration));
    return this.fields.row('Duração (s)', input);
  }

  private transitionFields(clip: Clip) {
    const current = clip.transition && transitionById(clip.transition.type);
    const set = (type: string | null) => this.store.update(p => {
      const c = findClip(p, clip.id)!.clip;
      c.transition = type ? { type, duration: c.transition?.duration ?? 0.5 } : null;
    });
    const pick = h('button', { className: 'pick', onclick: () => openGallery('Transições', allTransitions(), id => ({ transition: id }), set) }, current ? tr(current.label) : clip.transition ? tr('{name} (plugin não instalado)', { name: clip.transition.type }) : tr('Escolher'));
    const duration = h('input', { type: 'number', min: 0.1, max: 10, step: 0.1, value: clip.transition?.duration ?? 0.5,
      disabled: !clip.transition, 'aria-label': tr('Duração da transição em segundos') });
    duration.onchange = () => this.store.update(p => {
      const c = findClip(p, clip.id)!.clip;
      if (c.transition) c.transition.duration = clamp(+duration.value || 0.5, 0.1, 10);
    });
    const nodes: Node[] = [h('div', { className: 'row' }, h('span', {}, tr('Transição')), h('span', { className: 'pair' }, pick, duration))];
    if (clip.transition) nodes.push(h('div', { className: 'node-tools' },
      this.fields.button('Tirar transição', () => set(null)), this.fields.button('Usar em todos os cortes', () => this.spreadTransition(clip))));
    return nodes;
  }

  private spreadTransition({ id, transition }: Clip) {
    this.store.update(p => {
      for (const c of findClip(p, id)!.track.clips) if (c.start > 0) c.transition = { ...transition! };
    });
  }

  private linkField({ clip, track }: Selection): Node[] {
    if (track.kind === 'main') return [];
    const input = h('input', { type: 'checkbox', checked: clip.linked });
    input.onchange = () => this.store.update(p => { findClip(p, clip.id)!.clip.linked = input.checked; });
    return [h('label', { className: 'check' }, input, tr('Acompanhar a trilha principal'))];
  }

  /** Ritmo da entrada e da saída, só quando existem. */
  private fadeCurves({ sides, active, transition }: Clip, enter: number, leave: number): Node[] {
    const side = sides[active]!;
    return [...(enter && !transition ? [this.fields.choice('Ritmo da entrada', side.curveIn, CURVE_LABELS, (s, v) => { s.curveIn = v; })] : []),
      ...(leave ? [this.fields.choice('Ritmo da saída', side.curveOut, CURVE_LABELS, (s, v) => { s.curveOut = v; })] : [])];
  }

  private soundPage(sel: Selection): Node[] {
    const { side, track } = sel;
    const limit = fadeLimit(side);
    return [
      ...(track.kind === 'audio' ? this.mediaFields(sel) : []),
      this.animated('volume', { label: 'Volume', min: 0, max: 2, reset: 1, show: percent }),
      this.fields.slider({ label: 'Surgir', min: 0, max: limit, reset: 0, show: seconds }, side.fadeIn, (s, v) => { s.fadeIn = v; }),
      this.fields.slider({ label: 'Sumir', min: 0, max: limit, reset: 0, show: seconds }, side.fadeOut, (s, v) => { s.fadeOut = v; }),
      ...(track.kind === 'audio' ? this.fadeCurves(sel.clip, side.fadeIn, side.fadeOut) : []),
      this.fields.slider({ label: 'Esquerda e direita', min: -1, max: 1, reset: 0, show: signed }, side.pan, (s, v) => { s.pan = v; }),
      this.fields.title('Efeitos de som'),
      ...this.rack.render(side.audio, q => { const f = findClip(q, this.selected()); return f ? activeSide(f.clip).audio : null; }),
      this.fields.title('Ajuste rápido'),
      ...([['low', 'Graves'], ['mid', 'Médios'], ['high', 'Agudos']] as const).map(([band, label]) =>
        this.fields.slider({ label, min: -18, max: 18, step: 0.5, reset: 0, show: decibels }, side.eq[band], (s, v) => { s.eq[band] = v; })),
      this.fields.check('Melhorar voz', side.voice, s => { s.voice = !s.voice; }),
      ...(track.kind === 'audio' ? [this.fields.title('Entrada'), ...this.transitionFields(sel.clip), ...this.linkField(sel)] : []),
    ];
  }

  /** Controle com botão de keyframe. */
  private animated(prop: AnimatedProp, r: Range) {
    const now = () => {
      const { clip } = findClip(this.store.project, this.selected())!;
      const side = activeSide(clip);
      return { side, local: clamp(this.time() - clip.start, 0, side.duration) };
    };
    const { input, output } = this.fields.range(r, valueAt(now().side, prop, now().local), v => {
      const { local } = now();
      this.fields.live(s => setValue(s, prop, local, v));
    });
    const keyLabel = tr('Keyframe: {name}', { name: tr(r.label) });
    const key = h('button', { className: 'key', title: keyLabel, 'aria-label': keyLabel,
      onclick: () => { const { local } = now(); this.fields.change(s => toggleKey(s, prop, local)); } }, icon('key'));
    const follow = () => {
      const { side, local } = now();
      key.classList.toggle('animated', !!side.keys[prop]);
      key.setAttribute('aria-pressed', String(!!keyAt(side, prop, local)));
      if (!side.keys[prop] || document.activeElement === input && input.matches(':active')) return;
      const v = valueAt(side, prop, local);
      input.value = String(v);
      output.textContent = r.show(v);
    };
    follow();
    this.followers.push(follow);
    return h('div', { className: 'field' }, h('span', {}, tr(r.label)), input, output, key);
  }
}
