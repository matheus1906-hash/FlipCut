import { LOOKS, nodeFromLook } from '../core/catalog/looks';
import { hexToRgb, rgbToHsl } from '../core/color';
import { makeNode, neutralCurves } from '../core/project';
import type { ColorNode, CurveName, Side, Tone, WheelName, Window } from '../core/types';
import type { Renderer } from '../engine/renderer';
import { tr } from '../i18n';
import { curveEditor } from './curve-editor';
import { h } from './dom';
import { degrees, percent, signed, type Fields } from './fields';
import { openGallery } from './gallery';
import { icon } from './icons';
import { SCOPES, type ScopeKind, type Scopes } from './scopes';
import { colorWheel } from './wheel';

const TONE_LABELS: Record<Tone, string> = {
  exposure: 'Exposição', contrast: 'Contraste', shadows: 'Sombras', highlights: 'Realces',
  temperature: 'Temperatura', tint: 'Matiz', saturation: 'Saturação',
};
const WHEELS: [WheelName, string][] = [['lift', 'Sombras'], ['gamma', 'Médios'], ['gain', 'Luzes']];
const CURVES: Record<CurveName, string> = {
  luma: 'Brilho', red: 'Vermelho', green: 'Verde', blue: 'Azul', hueHue: 'Matiz por matiz', hueSat: 'Saturação por matiz', hueLum: 'Brilho por matiz',
};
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

  constructor(private f: Fields, private scopes: Scopes, private renderer: Renderer, private redraw: () => void) {}

  /** Sai do destaque da seleção quando a página fecha ou o clipe muda. */
  leave() { this.showing = false; this.renderer.highlighted = null; }

  render(side: Side): Node[] {
    const node = side.nodes.find(n => n.id === this.nodeId) ?? side.nodes[0] ?? null;
    if (node?.id !== this.nodeId) this.leave();
    this.nodeId = node?.id ?? '';
    this.renderer.highlighted = this.showing ? this.nodeId : null;
    const scope = this.f.select<ScopeKind>(this.scopes.kind, SCOPES, k => { this.scopes.kind = k; this.scopes.update(true); });
    scope.setAttribute('aria-label', tr('Instrumento de medição'));
    return [this.scopes.canvas, h('div', { className: 'scope-kind' }, scope), this.strip(side), ...(node ? this.nodeFields(node) : [])];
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
    return h('div', { className: 'nodes', role: 'group', 'aria-label': tr('Nós de cor') }, ...side.nodes.map(chip),
      h('button', { className: 'icon', title: tr('Novo nó'), 'aria-label': tr('Novo nó'), onclick: () => add(makeNode(`Nó ${side.nodes.length + 1}`)) }, icon('plus')),
      h('span', { className: 'space' }),
      h('button', { onclick: () => openGallery('Visuais de cor', LOOKS.map(l => ({ id: l.id, label: l.label, category: '' })),
        id => ({ nodes: [nodeFromLook(LOOKS.find(l => l.id === id)!)] }), id => add(nodeFromLook(LOOKS.find(l => l.id === id)!))) }, tr('Visuais')));
  }

  private nodeFields(n: ColorNode): Node[] {
    const { f } = this;
    const nodeOf = (s: Side) => s.nodes.find(x => x.id === n.id)!;
    const slide = (label: string, value: number, min: number, reset: number, set: (x: ColorNode, v: number) => void) =>
      f.slider({ label, min, max: 1, reset, show: min < 0 ? signed : percent }, value, (s, v) => set(nodeOf(s), v));
    return [
      h('div', { className: 'node-tools' },
        f.check('Ligado', n.on, s => { const x = nodeOf(s); x.on = !x.on; }),
        f.button('Zerar cor', () => this.edit(false, x => Object.assign(x, makeNode(x.name), { id: x.id }))),
        f.button('Apagar nó', () => f.change(s => { s.nodes = s.nodes.filter(x => x.id !== n.id); }))),
      slide('Intensidade', n.mix, 0, 1, (x, v) => { x.mix = v; }),
      h('div', { className: 'wheels' }, ...WHEELS.map(([name, label]) =>
        colorWheel(tr(label), n[name], w => this.edit(true, x => { x[name] = w; }), () => f.store.commit()))),
      ...Object.entries(TONE_LABELS).map(([tone, label]) => slide(label, n[tone as Tone], -1, 0, (x, v) => { x[tone as Tone] = v; })),
      slide('Vinheta', n.vignette, 0, 0, (x, v) => { x.vignette = v; }),
      ...this.curveFields(n), ...this.selectionFields(n, nodeOf), ...this.lutFields(n),
    ];
  }

  private curveFields(n: ColorNode): Node[] {
    const { f, curve } = this;
    return [f.title('Curvas'),
      f.row('Curva', f.select(curve, CURVES, c => { this.curve = c; this.redraw(); })),
      curveEditor(n.curves[curve], curve.startsWith('hue'), CURVE_COLORS[curve] ?? '#eef0f3',
        points => this.edit(true, x => { x.curves[curve] = points; }), () => f.store.commit()),
      f.button('Zerar curvas', () => this.edit(false, x => { x.curves = neutralCurves(); }))];
  }

  private selectionFields(n: ColorNode, nodeOf: (s: Side) => ColorNode): Node[] {
    const { f } = this;
    const q = n.qualifier;
    const slide = (key: Exclude<keyof typeof q, 'on'>, label: string, reset: number) =>
      f.slider({ label, min: 0, max: 1, reset, show: percent }, q[key], (s, v) => { nodeOf(s).qualifier[key] = v; });
    const pick = h('input', { type: 'color', value: '#4caf50' });
    pick.onchange = () => this.edit(false, x => { x.qualifier.hue = rgbToHsl(hexToRgb(pick.value))[0]; });
    const limited = q.on || n.window.shape !== 'none';
    const show = h('input', { type: 'checkbox', checked: this.showing });
    show.onchange = () => { this.showing = show.checked; this.redraw(); };
    return [f.title('Área do nó'), ...windowFields(f, n.window, s => nodeOf(s).window),
      f.check('Só nesta cor', q.on, s => { const x = nodeOf(s); x.qualifier.on = !x.qualifier.on; }),
      ...(q.on ? [f.row('Cor', pick), slide('hue', 'Matiz', 0.33), slide('hueWidth', 'Alcance', 0.12), slide('satMin', 'Saturação mín.', 0.15), slide('satMax', 'Saturação máx.', 1),
        slide('lumMin', 'Brilho mín.', 0), slide('lumMax', 'Brilho máx.', 1), slide('softness', 'Suavidade', 0.1)] : []),
      ...(limited ? [h('label', { className: 'check' }, show, tr('Mostrar a área selecionada'))] : [])];
  }

  private lutFields(n: ColorNode): Node[] {
    const { f } = this;
    const luts = f.store.project.media.filter(m => m.kind === 'lut');
    return [f.title('LUT'),
      f.row('Arquivo .cube', f.select(n.lutId ?? '', { '': 'Nenhum', ...Object.fromEntries(luts.map(m => [m.id, m.name])) }, v => this.edit(false, x => { x.lutId = v || null; }))),
      ...(n.lutId ? [f.slider({ label: 'Força da LUT', min: 0, max: 1, reset: 1, show: percent }, n.lutMix, (s, v) => { s.nodes.find(x => x.id === n.id)!.lutMix = v; })] : [])];
  }
}
