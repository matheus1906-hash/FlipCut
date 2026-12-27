import { SLOT } from '../core/catalog/scenes';
import { BACKDROPS, CAMERAS, FINISHES, HAS_SCREEN, LAYOUTS, LIGHTS, MOTIONS, SOLIDS, isHyper, isSimulation, makeSolid, type Scene3D, type Solid, type SolidKind } from '../core/scene';
import type { Media, Side } from '../core/types';
import { tr } from '../i18n';
import { h } from './dom';
import { degrees, percent, type Fields } from './fields';
import { icon } from './icons';

const plain2 = (v: number) => v.toFixed(2);
const MAX_MEDIA = 24;

/** Editor da cena 3D: objetos, câmera, luz e fundo. */
export class ScenePage {
  private index = 0;

  constructor(private f: Fields, private redraw: () => void, private actionsOf: (mediaId: string) => string[]) {}

  render(side: Side): Node[] {
    const scene = side.scene!;
    this.index = Math.min(this.index, scene.solids.length - 1);
    const solid = scene.solids[this.index];
    return [this.list(scene), ...(solid ? this.solidFields(solid) : []), ...this.sceneFields(scene)];
  }

  private edit(live: boolean, fn: (s: Scene3D) => void) {
    const apply = (s: Side) => { if (s.scene) fn(s.scene); };
    if (live) this.f.live(apply); else this.f.change(apply);
  }

  private list(scene: Scene3D) {
    const add = this.f.select<SolidKind | ''>('', { '': 'Adicionar objeto', ...SOLIDS } as Record<SolidKind | '', string>, kind => {
      if (!kind) return;
      this.index = scene.solids.length;
      this.edit(false, s => { s.solids.push(makeSolid(kind)); });
    });
    return h('div', { className: 'solids' }, ...scene.solids.map((x, i) => h('div', { className: `solid${i === this.index ? ' chosen' : ''}` },
      h('button', { onclick: () => { this.index = i; this.redraw(); } }, tr(SOLIDS[x.kind]), ...(x.text ? [h('small', {}, x.text.slice(0, 18))] : [])),
      h('button', { className: 'icon', title: tr('Duplicar objeto'), 'aria-label': tr('Duplicar objeto'), onclick: () => this.edit(false, s => { s.solids.splice(i + 1, 0, { ...structuredClone(x), x: x.x + 0.6 }); }) }, icon('copy')),
      h('button', { className: 'icon', title: tr('Apagar objeto'), 'aria-label': tr('Apagar objeto'), onclick: () => this.edit(false, s => { s.solids.splice(i, 1); }) }, icon('trash')))), add);
  }

  private solidFields(x: Solid): Node[] {
    const { f, index } = this;
    const live = (fn: (s: Solid) => void) => this.edit(true, s => { if (s.solids[index]) fn(s.solids[index]); });
    const change = (fn: (s: Solid) => void) => { live(fn); f.store.commit(); };
    const num = (key: 'x' | 'y' | 'z' | 'rx' | 'ry' | 'rz' | 'size' | 'thick' | 'spread' | 'speed' | 'amount' | 'count', label: string, min: number, max: number, reset: number, show = plain2, step = 0.01) =>
      f.slider({ label, min, max, reset, show, step }, x[key], (s, v) => { const t = s.scene?.solids[index]; if (t) t[key] = v; });
    const pick = <T extends string>(label: string, value: T, options: Record<T, string>, set: (s: Solid, v: T) => void) => f.row(label, f.select(value, options, v => change(s => set(s, v))));
    const color = (label: string, key: 'color' | 'accent') => f.color(label, x[key], (s, v) => { const t = s.scene?.solids[index]; if (t) t[key] = v; });
    const nodes: Node[] = [];
    if (x.kind === 'text') {
      const area = h('textarea', { value: x.text, rows: 2, maxLength: 200, 'aria-label': tr('Texto') });
      area.oninput = () => live(s => { s.text = area.value; });
      area.onchange = () => f.store.commit();
      nodes.push(area);
    }
    if (HAS_SCREEN.has(x.kind)) nodes.push(this.mediaPicker(x, change, m => m.kind === 'image' || m.kind === 'video', false));
    if (x.kind === 'model') nodes.push(this.mediaPicker(x, change, m => m.kind === 'model', true));
    const actions = x.kind === 'model' ? this.actionsOf(x.media[0]) : [];
    if (actions.length) nodes.push(pick('Animação do modelo', x.action || actions[0], Object.fromEntries(actions.map(a => [a, a])), (s, v) => { s.action = v; }));
    if (isSimulation(x.kind)) return [...nodes,
      color('Cor', 'color'), ...x.kind === 'rain' || x.kind === 'debris' ? [] : [color('Segunda cor', 'accent')],
      num('size', 'Tamanho', 0.1, 6, 1), num('amount', 'Força', 0, 3, 1), num('speed', 'Velocidade', 0.05, 3, 1), num('spread', 'Abertura', 0.2, 4, 1), num('thick', 'Espessura', 0.01, 1.5, 0.25), num('count', 'Quantidade', 1, 150, 40, v => String(Math.round(v)), 1),
      ...x.kind === 'debris' || x.kind === 'explosion' ? [f.check('Sem gravidade', x.motion === 'float', s => { const t = s.scene?.solids[index]; if (t) t.motion = t.motion === 'float' ? 'none' : 'float'; })] : [],
      f.title('Posição e giro'), num('x', 'Horizontal', -6, 6, 0), num('y', 'Vertical', -4, 4, 0), num('z', 'Profundidade', -20, 4, 0),
      num('rx', 'Giro para a frente', -180, 180, 0, degrees, 1), num('ry', 'Giro para o lado', -180, 180, 0, degrees, 1), num('rz', 'Inclinação', -180, 180, 0, degrees, 1)];
    if (isHyper(x.kind)) return [...nodes,
      h('p', { className: 'hint' }, tr('Forma de quatro dimensões: ela gira também no eixo que não enxergamos, e o que se vê é a sombra dela em 3D.')),
      pick('Acabamento', x.finish, FINISHES, (s, v) => { s.finish = v; }), color('Cor', 'color'), color('Segunda cor', 'accent'),
      num('size', 'Tamanho', 0.1, 6, 1), num('thick', 'Espessura', 0.01, 1.5, 0.25), num('speed', 'Velocidade', -3, 3, 1), num('amount', 'Abertura', 0.2, 2, 1),
      ...x.kind === 'hopf' ? [num('count', 'Quantidade', 6, 60, 24, v => String(Math.round(v)), 1)] : [],
      f.title('Posição e giro'), num('x', 'Horizontal', -6, 6, 0), num('y', 'Vertical', -4, 4, 0), num('z', 'Profundidade', -20, 4, 0),
      num('rx', 'Giro para a frente', -180, 180, 0, degrees, 1), num('ry', 'Giro para o lado', -180, 180, 0, degrees, 1), num('rz', 'Inclinação', -180, 180, 0, degrees, 1)];
    return [...nodes,
      pick('Acabamento', x.finish, FINISHES, (s, v) => { s.finish = v; }), color('Cor', 'color'), color('Segunda cor', 'accent'),
      num('size', 'Tamanho', 0.1, 6, 1), num('thick', 'Espessura', 0.01, 1.5, 0.25),
      f.title('Posição e giro'), num('x', 'Horizontal', -6, 6, 0), num('y', 'Vertical', -4, 4, 0), num('z', 'Profundidade', -20, 4, 0),
      num('rx', 'Giro para a frente', -180, 180, 0, degrees, 1), num('ry', 'Giro para o lado', -180, 180, 0, degrees, 1), num('rz', 'Inclinação', -180, 180, 0, degrees, 1),
      f.title('Movimento'), pick('Movimento', x.motion, MOTIONS, (s, v) => { s.motion = v; }), num('speed', 'Velocidade', -3, 3, 1), num('amount', 'Alcance', 0, 3, 1),
      f.title('Cópias'), pick('Arrumação', x.layout, LAYOUTS, (s, v) => { s.layout = v; }), num('count', 'Quantidade', 1, 150, 1, v => String(Math.round(v)), 1), num('spread', 'Distância', 0.2, 4, 1)];
  }

  /** Uma ou várias mídias: numa parede de telas, cada tela mostra a próxima da lista. */
  private mediaPicker(x: Solid, change: (fn: (s: Solid) => void) => void, fits: (m: Media) => boolean, single: boolean) {
    const options = this.f.store.project.media.filter(fits), chosen = x.media.filter(id => id !== SLOT);
    if (!options.length) return h('p', { className: 'hint' }, tr(single ? 'Importe um modelo 3D (GLB, FBX, OBJ, STL, PLY ou BVH) para usá-lo aqui.' : 'Importe fotos ou vídeos para colocá-los nesta superfície.'));
    return h('fieldset', { className: 'pictures' }, h('legend', {}, tr(single ? 'Modelo' : 'Fotos e vídeos')), ...options.map(m => {
      const on = chosen.includes(m.id), el = h('button', { 'aria-pressed': on, title: m.name, onclick: () => change(s => { s.media = single ? [m.id] : (on ? chosen.filter(id => id !== m.id) : [...chosen, m.id].slice(0, MAX_MEDIA)); }) }, m.thumb ? '' : m.name);
      if (m.thumb) el.style.backgroundImage = `url(${m.thumb})`;
      return el;
    }));
  }

  private sceneFields(s: Scene3D): Node[] {
    const { f } = this;
    const cam = (key: 'distance' | 'height' | 'zoom' | 'speed', label: string, min: number, max: number, reset: number) =>
      f.slider({ label, min, max, reset, show: plain2 }, s.camera[key], (x, v) => { if (x.scene) x.scene.camera[key] = v; });
    const color = (label: string, key: 'color' | 'accent') => f.color(label, s[key], (x, v) => { if (x.scene) x.scene[key] = v; });
    const pick = <T extends string>(label: string, value: T, options: Record<T, string>, set: (x: Scene3D, v: T) => void) => f.row(label, f.select(value, options, v => this.edit(false, x => set(x, v))));
    return [f.title('Câmera'), pick('Movimento', s.camera.move, CAMERAS, (x, v) => { x.camera.move = v; }), cam('distance', 'Distância', 1.5, 20, 6), cam('height', 'Altura', -3, 6, 0.4), cam('zoom', 'Zoom', 0.4, 3, 1), cam('speed', 'Velocidade', 0, 3, 1),
      f.title('Luz e fundo'), pick('Luz', s.light, LIGHTS, (x, v) => { x.light = v; }), f.slider({ label: 'Força da luz', min: 0, max: 3, reset: 1, show: percent }, s.brightness, (x, v) => { if (x.scene) x.scene.brightness = v; }),
      pick('Fundo', s.backdrop, BACKDROPS, (x, v) => { x.backdrop = v; }), color('Cor do alto', 'color'), color('Cor de baixo', 'accent'),
      f.slider({ label: 'Neblina', min: 0, max: 1, reset: 0, show: percent }, s.fog, (x, v) => { if (x.scene) x.scene.fog = v; }), f.check('Chão com reflexo', s.floor, x => { if (x.scene) x.scene.floor = !x.scene.floor; })];
  }
}
