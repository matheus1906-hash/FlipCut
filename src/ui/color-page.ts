import { CAMERA_PROFILES } from '../core/catalog/cameras';
import { LOOKS, nodeFromLook } from '../core/catalog/looks';
import { hexToRgb, rgbToHsl } from '../core/color';
import { makeNode, neutralCurves } from '../core/project';
import { FILMS } from '../core/catalog/films';
import { LEVEL_CURVES, type ColorNode, type CurveName, type Side, type Tone, type WheelName, type Window } from '../core/types';
import type { Renderer } from '../engine/renderer';
import { tr } from '../i18n';
import { curveEditor } from './curve-editor';
import { h, toast } from './dom';
import { degrees, percent, signed, type Fields } from './fields';
import { openGallery } from './gallery';
import { icon, type IconName } from './icons';
import { dropLook, keepLook, ownLooks } from './own-looks';
import { SCOPES, type ScopeKind, type Scopes } from './scopes';
import { colorWheel } from './wheel';

const TONE_LABELS: Record<Tone, string> = {
  exposure: 'Exposição', contrast: 'Contraste', shadows: 'Sombras', highlights: 'Realces',
  temperature: 'Temperatura', tint: 'Matiz', saturation: 'Saturação', vibrance: 'Cor viva', hueShift: 'Girar as cores', detail: 'Presença',
};
const WHEEL_SETS = { main: 'Principais', ranges: 'Por faixa de luz' } as const;
const WHEELS: Record<keyof typeof WHEEL_SETS, [WheelName, string][]> = {
  main: [['lift', 'Sombras'], ['gamma', 'Médios'], ['gain', 'Luzes'], ['offset', 'Tudo']],
  ranges: [['dark', 'Só sombras'], ['middle', 'Só médios'], ['bright', 'Só luzes']],
};
const OWN = 'Meus visuais';
const CURVES: Record<CurveName, string> = {
  luma: 'Brilho', red: 'Vermelho', green: 'Verde', blue: 'Azul', hueHue: 'Matiz por matiz', hueSat: 'Saturação por matiz', hueLum: 'Brilho por matiz', satSat: 'Saturação por saturação', lumSat: 'Saturação por brilho', satLum: 'Brilho por saturação',
};
const LEVELS = Object.fromEntries(LEVEL_CURVES.map(c => [c, true]));
const CURVE_COLORS: Partial<Record<CurveName, string>> = { red: '#ff6b61', green: '#5fd38a', blue: '#6ea2ff' };
export const SHAPES: Record<Window['shape'], string> = { none: 'Imagem inteira', ellipse: 'Elipse', rect: 'Retângulo', linear: 'Degradê' };

/** Controles de uma janela; servem para nós de cor e para o recorte do clipe. */
export function windowFields(f: Fields, w: Window, of: (s: Side) => Window | undefined): Node[] {
  const slider = (key: 'x' | 'y' | 'width' | 'height' | 'rotation' | 'feather', label: string, min: number, max: number, reset: number) =>
    f.slider({ label, min, max, reset, show: key === 'rotation' ? degrees : percent, step: key === 'rotation' ? 1 : 0.01 }, w[key], (s, v) => { const t = of(s); if (t) t[key] = v; });
  return [
    f.choice('Forma', w.shape, SHAPES, (s, v) => { const t = of(s); if (t) t.shape = v; }),
    ...(w.shape === 'none' ? [] : [
      slider('x', 'Posição X', 0, 1, 0.5), slider('y', 'Posição Y', 0, 1, 0.5), slider('width', 'Largura', 0.02, 2, 0.6), slider('height', 'Altura', 0.02, 2, 0.6),
      slider('rotation', 'Giro', -180, 180, 0), slider('feather', 'Suavidade', 0, 1, 0.2),
      f.check('Inverter área', w.invert, s => { const t = of(s); if (t) t.invert = !t.invert; }),
    ]),
  ];
}

/** Página de cor: nós em sequência, cada um com rodas, curvas, seleção e LUT. */
export class ColorPage {
  private nodeId = '';
  private curve: CurveName = 'luma';
  private showing = false;
  private wheelSet: keyof typeof WHEEL_SETS = 'main';

  constructor(private f: Fields, private scopes: Scopes, private renderer: Renderer, private redraw: () => void) {}

  /** Sai do destaque da seleção quando a página fecha ou o clipe muda. */
  leave() { this.showing = false; this.renderer.highlighted = null; }

  private nodeOf(side: Side) {
    const node = side.nodes.find(n => n.id === this.nodeId) ?? side.nodes[0] ?? null;
    if (node?.id !== this.nodeId) this.leave();
    this.nodeId = node?.id ?? '';
    this.renderer.highlighted = this.showing ? this.nodeId : null;
    return node;
  }

  /** Tudo numa coluna, para a área Editar. */
  render(side: Side): Node[] {
    const node = this.nodeOf(side);
    return [...this.scope(), this.strip(side), ...this.profile(side),
      ...(node ? [this.nodeTools(node), this.wheels(node), ...this.tones(node), ...this.curveFields(node), ...this.selectionFields(node), ...this.lutFields(node)] : [])];
  }

  /** Coluna da direita na área Cor: medição, nós e a área em que o nó age. */
  side(side: Side): Node[] {
    const node = this.nodeOf(side);
    return [...this.scope(), this.strip(side), ...this.profile(side), ...(node ? [this.nodeTools(node), ...this.selectionFields(node), ...this.lutFields(node)] : [])];
  }

  /** Mesa larga da área Cor: rodas, tons e curvas lado a lado. */
  desk(side: Side): Node[] {
    const node = this.nodeOf(side);
    if (!node) return [h('p', { className: 'empty' }, tr('Crie um nó de cor para começar.'))];
    const part = (name: string, ...nodes: Node[]) => h('div', { className: `desk-part ${name}-part` }, ...nodes);
    return [part('wheels', h('h2', {}, tr('Rodas de cor')), this.wheels(node)), part('tone', h('h2', {}, tr('Luz e tom')), ...this.tones(node)), part('curve', ...this.curveFields(node))];
  }

  private scope() {
    const scope = this.f.select<ScopeKind>(this.scopes.kind, SCOPES, k => { this.scopes.kind = k; this.scopes.update(true); });
    scope.setAttribute('aria-label', tr('Instrumento de medição'));
    return [this.scopes.canvas, h('div', { className: 'scope-kind' }, scope)];
  }

  private profile(side: Side): Node[] {
    if (!side.mediaId) return [];
    return [this.f.choice('Câmera', side.profile, { '': 'Vídeo comum', ...Object.fromEntries(CAMERA_PROFILES.map(p => [p.id, p.label])) }, (s, v) => { s.profile = v; })];
  }

  private edit(live: boolean, fn: (n: ColorNode) => void) {
    const apply = (s: Side) => { const n = s.nodes.find(x => x.id === this.nodeId); if (n) fn(n); };
    if (live) this.f.live(apply); else this.f.change(apply);
  }

  private strip(side: Side) {
    const chip = (n: ColorNode, i: number) => h('button', {
      className: `node${n.on ? '' : ' off'}`, 'aria-pressed': n.id === this.nodeId, title: tr(n.name.replace(/^Nó \d+$/, 'Nó')),
      onclick: () => { this.leave(); this.nodeId = n.id; this.redraw(); },
    }, String(i + 1));
    const add = (n: ColorNode) => { this.nodeId = n.id; this.f.change(s => { s.nodes.push(n); }); };
    const own = ownLooks(), byId = (id: string): ColorNode => {
      const mine = own.find(n => n.id === id);
      return mine ? { ...structuredClone(mine), id: makeNode().id } : nodeFromLook(LOOKS.find(l => l.id === id)!);
    };
    const looks = [...own.map(n => ({ id: n.id, label: n.name, category: OWN })), ...LOOKS];
    return h('div', { className: 'nodes', role: 'group', 'aria-label': tr('Nós de cor') }, ...side.nodes.map(chip),
      h('button', { className: 'icon', title: tr('Novo nó'), 'aria-label': tr('Novo nó'), onclick: () => add(makeNode(`Nó ${side.nodes.length + 1}`)) }, icon('plus')),
      h('span', { className: 'space' }),
      h('button', { onclick: () => openGallery('Visuais de cor', looks, id => ({ nodes: [byId(id)] }), id => add(byId(id))) }, `${tr('Visuais')} (${looks.length})`));
  }

  private slide(n: ColorNode, label: string, value: number, min: number, reset: number, set: (x: ColorNode, v: number) => void) {
    return this.f.slider({ label, min, max: 1, reset, show: min < 0 ? signed : percent }, value, (s, v) => { const x = s.nodes.find(y => y.id === n.id); if (x) set(x, v); });
  }

  private nodeTools(n: ColorNode) {
    const { f } = this;
    const shift = (s: Side, by: number) => {
      const at = s.nodes.findIndex(x => x.id === n.id), to = at + by;
      if (to >= 0 && to < s.nodes.length) s.nodes.splice(to, 0, ...s.nodes.splice(at, 1));
    };
    return h('div', {}, h('div', { className: 'node-tools' },
      f.check('Ligado', n.on, s => { const x = s.nodes.find(y => y.id === n.id)!; x.on = !x.on; }),
      this.tool('up', 'Aplicar antes', s => shift(s, -1)), this.tool('down', 'Aplicar depois', s => shift(s, 1)),
      this.tool('copy', 'Duplicar nó', s => { const at = s.nodes.findIndex(x => x.id === n.id), copy = { ...structuredClone(s.nodes[at]), id: makeNode().id }; s.nodes.splice(at + 1, 0, copy); this.nodeId = copy.id; }),
      f.button('Guardar visual', () => { keepLook(n, `${tr('Meu visual')} ${ownLooks().length + 1}`); toast(tr('Guardado em Visuais, na categoria Meus visuais.')); this.redraw(); }),
      ...(ownLooks().length ? [f.select('', { '': 'Apagar visual guardado', ...Object.fromEntries(ownLooks().map(l => [l.id, l.name])) }, id => { if (id) dropLook(id); this.redraw(); })] : []),
      f.button('Zerar cor', () => this.edit(false, x => Object.assign(x, makeNode(x.name), { id: x.id }))),
      f.button('Apagar nó', () => f.change(s => { s.nodes = s.nodes.filter(x => x.id !== n.id); }))), this.slide(n, 'Intensidade', n.mix, 0, 1, (x, v) => { x.mix = v; }));
  }

  private tool(name: IconName, title: string, run: (s: Side) => void) {
    return h('button', { className: 'icon', title: tr(title), 'aria-label': tr(title), onclick: () => this.f.change(run) }, icon(name));
  }

  private wheels(n: ColorNode) {
    const set = this.f.select(this.wheelSet, WHEEL_SETS, v => { this.wheelSet = v; this.redraw(); });
    set.setAttribute('aria-label', tr('Rodas de cor'));
    return h('div', {}, h('div', { className: 'wheel-set' }, set), h('div', { className: `wheels ${this.wheelSet}` }, ...WHEELS[this.wheelSet].map(([name, label]) =>
      colorWheel(tr(label), n[name], w => this.edit(true, x => { x[name] = w; }), () => this.f.store.commit()))));
  }

  private tones(n: ColorNode): Node[] {
    return [...Object.entries(TONE_LABELS).map(([tone, label]) => this.slide(n, label, n[tone as Tone], -1, 0, (x, v) => { x[tone as Tone] = v; })),
      this.slide(n, 'Centro do contraste', n.pivot, 0, 0.5, (x, v) => { x.pivot = v; }), this.slide(n, 'Vinheta', n.vignette, 0, 0, (x, v) => { x.vignette = v; })];
  }

  private curveFields(n: ColorNode): Node[] {
    const { f, curve } = this;
    return [f.title('Curvas'),
      f.row('Curva', f.select(curve, CURVES, c => { this.curve = c; this.redraw(); })),
      curveEditor(n.curves[curve], curve.startsWith('hue') ? 'hue' : curve in LEVELS ? 'level' : 'tone', CURVE_COLORS[curve] ?? '#eef0f3',
        points => this.edit(true, x => { x.curves[curve] = points; }), () => f.store.commit()),
      f.button('Zerar curvas', () => this.edit(false, x => { x.curves = neutralCurves(); }))];
  }

  private selectionFields(n: ColorNode): Node[] {
    const { f } = this;
    const nodeOf = (s: Side) => s.nodes.find(x => x.id === n.id)!;
    const q = n.qualifier;
    const slide = (key: Exclude<keyof typeof q, 'on'>, label: string, reset: number) =>
      f.slider({ label, min: 0, max: 1, reset, show: percent }, q[key], (s, v) => { nodeOf(s).qualifier[key] = v; });
    const around = (hex: string) => this.edit(false, x => {
      const [hue, sat, lum] = rgbToHsl(hexToRgb(hex));
      Object.assign(x.qualifier, { on: true, hue, satMin: Math.max(0, sat - 0.3), satMax: Math.min(1, sat + 0.3), lumMin: Math.max(0, lum - 0.3), lumMax: Math.min(1, lum + 0.3) });
    });
    const pick = h('input', { type: 'color', value: '#4caf50' });
    pick.onchange = () => this.edit(false, x => { x.qualifier.hue = rgbToHsl(hexToRgb(pick.value))[0]; });
    // Conta-gotas do navegador: devolve a cor de qualquer ponto da tela; a pessoa pode desistir.
    const Dropper = (window as { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper;
    const dropper = Dropper ? [f.button('Escolher a cor na imagem', () => void new Dropper().open().then(c => around(c.sRGBHex), () => {}))] : [];
    const limited = q.on || n.window.shape !== 'none';
    const show = h('input', { type: 'checkbox', checked: this.showing });
    show.onchange = () => { this.showing = show.checked; this.redraw(); };
    return [f.title('Área do nó'), ...windowFields(f, n.window, s => nodeOf(s).window),
      f.check('Só nesta cor', q.on, s => { const x = nodeOf(s); x.qualifier.on = !x.qualifier.on; }),
      ...dropper,
      ...(q.on ? [f.row('Cor', pick), slide('hue', 'Matiz', 0.33), slide('hueWidth', 'Alcance', 0.12), slide('satMin', 'Saturação mín.', 0.15), slide('satMax', 'Saturação máx.', 1),
        slide('lumMin', 'Brilho mín.', 0), slide('lumMax', 'Brilho máx.', 1), slide('softness', 'Suavidade', 0.1)] : []),
      ...(limited ? [h('label', { className: 'check' }, show, tr('Mostrar a área selecionada'))] : [])];
  }

  private lutFields(n: ColorNode): Node[] {
    const { f } = this;
    const luts = f.store.project.media.filter(m => m.kind === 'lut');
    const films = [...new Set(FILMS.map(x => x.category))].map(category => h('optgroup', { label: tr(category) }, ...FILMS.filter(x => x.category === category).map(x => h('option', { value: x.id, selected: x.id === n.film }, tr(x.label)))));
    const film = h('select', { onchange: () => this.edit(false, x => { x.film = film.value; if (film.value) x.lutId = null; }) }, h('option', { value: '' }, tr('Nenhum')), ...films);
    return [f.title('Filme e LUT'), f.row('Perfil de filme', film),
      f.row('Arquivo .cube', f.select(n.lutId ?? '', { '': 'Nenhum', ...Object.fromEntries(luts.map(m => [m.id, m.name])) }, v => this.edit(false, x => { x.lutId = v || null; if (v) x.film = ''; }))),
      ...(n.lutId || n.film ? [f.slider({ label: 'Força da LUT', min: 0, max: 1, reset: 1, show: percent }, n.lutMix, (s, v) => { s.nodes.find(x => x.id === n.id)!.lutMix = v; })] : [])];
  }
}
