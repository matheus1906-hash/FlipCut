import { SLOT } from '../core/catalog/scenes';
import { keyedAt } from '../core/animate';
import type { EffectParam } from '../core/catalog/define';
import { MODIFIERS, makeModifier, modifierById, type ModifierGroup } from '../core/modifiers';
import { RULES, makeRule, ruleById } from '../core/rules';
import { BACKDROPS, BODIES, CAMERAS, FINISHES, HAS_SCREEN, LAMPS, LAYOUTS, LIGHTS, MOTIONS, PINS, SOLIDS, TEXTURES, cameraAt, isHyper, isShape, isSimulation, makeSolid, makeSurface, nameOfSolid, solidAt, wouldLoop, type CameraKey, type Scene3D, type Solid, type SolidKey, type SolidKind, type Surface } from '../core/scene';
import { duplicate, flipKey, keyOn, remove, setKeyed, tree } from '../core/scene-edit';
import type { Keyframe, Media, Side } from '../core/types';
import { tr } from '../i18n';
import { h, toast } from './dom';
import { degrees, percent, type Fields } from './fields';
import { icon, type IconName } from './icons';

const plain2 = (v: number) => v.toFixed(2);
const MAX_MEDIA = 24;

type Part = 'object' | 'modifiers' | 'surface' | 'rules' | 'physics' | 'world';
const PARTS: Record<Part, [string, IconName]> = { object: ['Objeto', 'cube'], modifiers: ['Modificadores', 'layers'], surface: ['Material', 'palette'], rules: ['Regras e parentesco', 'link'], physics: ['Física', 'bolt'], world: ['Câmera, luz e fundo', 'eye'] };
type Tunable = { values: number[]; keys?: Keyframe[][] };
export interface SceneHooks {
  actionsOf: (mediaId: string) => string[];
  /** Tempo dentro do clipe. */
  time: () => number;
  /** Abre a bancada; ausente quando já se está nela. */
  open?: () => void;
  /** Avisa a bancada de que outro objeto foi escolhido aqui. */
  picked?: (id: string | null) => void;
  toMesh?: (id: string) => void;
}

/** Editor da cena 3D: objetos, modificadores, materiais, regras, física, câmera, luz e fundo. */
export class ScenePage {
  private index = 0;
  private part: Part = 'object';

  constructor(private f: Fields, private redraw: () => void, private hooks: SceneHooks) {}

  /** Escolhe o objeto mostrado nos ajustes. */
  choose(scene: Scene3D, id: string | null) { const i = scene.solids.findIndex(s => s.id === id); if (i >= 0) { this.index = i; if (this.part === 'world') this.part = 'object'; } }

  render(side: Side): Node[] {
    const scene = side.scene!;
    this.index = Math.max(0, Math.min(this.index, scene.solids.length - 1));
    const solid = scene.solids[this.index], part = solid ? this.part : 'world';
    const tabs = h('div', { className: 'parts', role: 'tablist' }, ...(Object.keys(PARTS) as Part[]).map(k => h('button', { className: 'icon', role: 'tab', 'aria-selected': k === part, title: tr(PARTS[k][0]), 'aria-label': tr(PARTS[k][0]), onclick: () => { this.part = k; this.redraw(); } }, icon(PARTS[k][1]))));
    const open = this.hooks.open;
    const body: Record<Part, () => Node[]> = { object: () => this.objectPart(solid), modifiers: () => this.modifierPart(scene, solid), surface: () => this.surfacePart(solid), rules: () => this.rulePart(scene, solid), physics: () => this.physicsPart(scene, solid), world: () => this.sceneFields(scene) };
    return [...(open ? [h('button', { className: 'primary wide', onclick: open }, icon('cube'), tr('Abrir a bancada 3D')), this.list(scene)] : []), tabs, h('h2', {}, tr(PARTS[part][0])), ...body[part]()];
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
    return h('div', { className: 'solids' }, ...this.rows(scene, x => scene.solids.indexOf(x) === this.index, x => { this.index = scene.solids.indexOf(x); if (this.part === 'world') this.part = 'object'; this.redraw(); }), add);
  }

  /** Linhas da árvore de objetos; a bancada usa as mesmas. */
  rows(scene: Scene3D, chosen: (s: Solid) => boolean, pick: (s: Solid, e: MouseEvent) => void): HTMLElement[] {
    const tool = (name: IconName, title: string, run: () => void) => h('button', { className: 'icon', title: tr(title), 'aria-label': tr(title), onclick: run }, icon(name));
    return tree(scene).map(({ solid: x, depth }) => {
      const label = h('button', { onclick: (e: MouseEvent) => pick(x, e), ondblclick: () => this.rename(x, label) }, tr(nameOfSolid(x)).slice(0, 40), ...(x.name ? [h('small', {}, tr(SOLIDS[x.kind]))] : []));
      label.style.paddingLeft = `${8 + depth * 14}px`;
      return h('div', { className: `solid${chosen(x) ? ' chosen' : ''}${x.hidden ? ' off' : ''}` }, label,
        tool(x.hidden ? 'hidden' : 'eye', x.hidden ? 'Mostrar objeto' : 'Esconder objeto', () => this.edit(false, s => { for (const y of s.solids) if (y.id === x.id) y.hidden = !y.hidden; })),
        tool('copy', 'Duplicar objeto', () => this.edit(false, s => { duplicate(s, [x.id], 0.6); })), tool('trash', 'Apagar objeto', () => this.edit(false, s => { remove(s, new Set([x.id])); })));
    });
  }
  private rename(x: Solid, label: HTMLElement) {
    const input = h('input', { value: x.name || tr(nameOfSolid(x)), maxLength: 80, 'aria-label': tr('Nome') });
    let done = false;
    const save = (keep: boolean) => { if (done) return; done = true; if (keep) this.edit(false, s => { for (const y of s.solids) if (y.id === x.id) y.name = input.value.trim(); }); else this.redraw(); };
    input.onblur = () => save(true);
    input.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') save(true); if (e.key === 'Escape') save(false); };
    label.replaceWith(input);
    input.select();
  }

  // Peças comuns

  private mark(on: boolean, some: boolean, flip: () => void) {
    return h('button', { className: `icon key${on ? ' on' : some ? ' some' : ''}`, title: tr(on ? 'Apagar este keyframe' : 'Gravar um keyframe aqui'), 'aria-label': tr('Keyframe'), 'aria-pressed': on, onclick: flip }, icon('key'));
  }
  /** Valor de um objeto que aceita keyframes. */
  private animated(x: Solid, key: SolidKey, label: string, min: number, max: number, reset: number, show = plain2, step = 0.01) {
    const t = this.hooks.time(), at = this.index, list = x.keys[key];
    const row = this.f.slider({ label, min, max, reset, show, step }, solidAt(x, t)[key], (s, v) => { const o = s.scene?.solids[at]; if (o) setKeyed(o, key, t, v); });
    row.append(this.mark(keyOn(list, t), !!list?.length, () => this.edit(false, s => { const o = s.solids[at]; if (o) flipKey(o, key, t); })));
    row.classList.add('keyed');
    return row;
  }
  private place(x: Solid): Node[] {
    const n = (key: SolidKey, label: string, min: number, max: number) => this.animated(x, key, label, min, max, 0), a = (key: SolidKey, label: string) => this.animated(x, key, label, -360, 360, 0, degrees, 1), z = (key: SolidKey, label: string) => this.animated(x, key, label, 0.01, 6, 1);
    return [this.f.title('Posição e giro'), n('x', 'Horizontal', -10, 10), n('y', 'Vertical', -6, 6), n('z', 'Profundidade', -20, 6), a('rx', 'Giro para a frente'), a('ry', 'Giro para o lado'), a('rz', 'Inclinação'),
      this.f.title('Escala'), this.animated(x, 'size', 'Tamanho', 0.1, 6, 1), z('sx', 'Largura'), z('sy', 'Altura'), z('sz', 'Fundo')];
  }
  /** Controles de um modificador ou de uma regra. */
  private params(params: EffectParam[], x: Tunable, find: (s: Scene3D) => Tunable | undefined, t: number): Node[] {
    return params.map((q, i) => {
      if (q.steps) return this.f.row(q.label, this.f.select(String(Math.round(x.values[i])), Object.fromEntries(q.steps.map((s, k) => [String(k), s])), v => this.edit(false, s => { const o = find(s); if (o) o.values[i] = +v; })));
      const whole = Number.isInteger(q.initial) && q.max - q.min >= 20 && q.min >= 0 && !q.unit, show = (v: number) => q.unit === '%' ? percent(v / (q.max > 2 ? 100 : 1)) : `${whole ? Math.round(v) : v.toFixed(Math.abs(q.max) <= 0.5 ? 3 : 2)}${q.unit ? ` ${q.unit}` : ''}`;
      const list = x.keys?.[i], now = keyedNow(list, x.values[i], t);
      const row = this.f.slider({ label: q.label, min: q.min, max: q.max, reset: q.initial, show, step: whole ? 1 : (q.max - q.min) / 1000 }, now, (s, v) => { const o = s.scene && find(s.scene); if (!o) return; if (o.keys?.[i]?.length) o.keys[i] = putKey(o.keys[i], t, v); else o.values[i] = v; });
      if (x.keys) {
        row.classList.add('keyed');
        row.append(this.mark(keyOn(list, t), !!list?.length, () => this.edit(false, s => { const o = find(s); if (!o?.keys) return; const box = { v: o.values[i], keys: { v: o.keys[i] ?? [] } as Partial<Record<'v', Keyframe[]>> }; flipKey(box, 'v', t); while (o.keys.length < params.length) o.keys.push([]); o.keys[i] = box.keys.v ?? []; o.values[i] = box.v; })));
      }
      return row;
    });
  }
  private targetPicker(scene: Scene3D, x: Solid, value: string, fits: (s: Solid) => boolean, set: (id: string) => void, none = 'Escolha um objeto') {
    const options = scene.solids.filter(s => s.id !== x.id && fits(s) && (s.id === value || !wouldLoop(scene, x.id, s.id)));
    const el = h('select', { onchange: () => set(el.value) }, h('option', { value: '' }, tr(none)), ...options.map((s, i) => h('option', { value: s.id, selected: s.id === value }, `${tr(nameOfSolid(s)).slice(0, 30)} · ${scene.solids.indexOf(s) + 1 || i}`)));
    return el;
  }
  /** Cartão de um item da pilha, com ligar, mover e apagar. */
  private card<T extends { on: boolean }>(label: string, item: T, i: number, listOf: (s: Solid) => T[], ...fields: Node[]) {
    const at = this.index, change = (fn: (list: T[]) => void) => this.edit(false, s => { const o = s.solids[at]; if (o) fn(listOf(o)); });
    const tool = (name: IconName, title: string, run: (list: T[]) => void) => h('button', { className: 'icon', title: tr(title), 'aria-label': tr(title), onclick: () => change(run) }, icon(name));
    const swap = (list: T[], to: number) => { if (to >= 0 && to < list.length) [list[i], list[to]] = [list[to], list[i]]; };
    return h('section', { className: `stack-item${item.on ? '' : ' off'}` }, h('header', {}, h('b', {}, tr(label)), tool(item.on ? 'eye' : 'hidden', item.on ? 'Desligar' : 'Ligar', l => { l[i].on = !l[i].on; }), tool('up', 'Aplicar antes', l => swap(l, i - 1)), tool('down', 'Aplicar depois', l => swap(l, i + 1)), tool('trash', 'Remover', l => { l.splice(i, 1); })), ...fields);
  }

  // Partes

  private modifierPart(scene: Scene3D, x: Solid): Node[] {
    if (!isShape(x.kind)) return [h('p', { className: 'hint' }, tr('Este tipo de objeto não aceita modificadores. Use uma forma, um texto ou uma malha.'))];
    const at = this.index, t = this.hooks.time(), groups: ModifierGroup[] = ['Gerar', 'Deformar', 'Espalhar'];
    const add = h('select', { 'aria-label': tr('Adicionar modificador'), onchange: () => { const id = add.value; this.edit(false, s => { s.solids[at]?.modifiers.push(makeModifier(id)); }); } }, h('option', { value: '' }, tr('Adicionar modificador')),
      ...groups.map(g => h('optgroup', { label: tr(g) }, ...MODIFIERS.filter(m => m.group === g).map(m => h('option', { value: m.id }, tr(m.label))))));
    return [h('p', { className: 'hint' }, tr('Aplicados de cima para baixo. A forma original continua guardada.')), ...x.modifiers.map((m, i) => {
      const type = modifierById(m.type)!, find = (s: Scene3D) => s.solids[at]?.modifiers[i];
      const target = type.needs ? [this.f.row(type.needs === 'path' ? 'Caminho' : 'Objeto', this.targetPicker(scene, x, m.target, s => type.needs === 'path' ? s.kind === 'path' : isShape(s.kind), id => this.edit(false, s => { const o = find(s); if (o) o.target = id; })))] : [];
      return this.card(type.label, m, i, s => s.modifiers, ...target, ...this.params(type.params, m, find, t));
    }), add];
  }

  private surfacePart(x: Solid): Node[] {
    const { f, index } = this, change = (fn: (s: Solid) => void) => this.edit(false, s => { if (s.solids[index]) fn(s.solids[index]); });
    if (isSimulation(x.kind) || x.kind === 'empty' || x.kind === 'model') return [h('p', { className: 'hint' }, tr('Este objeto traz a própria aparência.'))];
    const color = (label: string, key: 'color' | 'accent') => f.color(label, x[key], (s, v) => { const o = s.scene?.solids[index]; if (o) o[key] = v; }), colors = [color('Cor', 'color'), color('Segunda cor', 'accent')];
    if (x.kind === 'lamp') return [colors[0]];
    const kind = f.row('Tipo', f.select(x.surface ? 'own' : 'ready', { ready: 'Acabamento pronto', own: 'Material físico' }, v => change(s => { s.surface = v === 'own' ? makeSurface() : null; })));
    if (!x.surface) return [kind, f.row('Acabamento', f.select(x.finish, FINISHES, v => change(s => { s.finish = v; }))), ...colors];
    const m = x.surface, num = (key: Exclude<keyof Surface, 'texture'>, label: string, max: number, reset: number, min = 0, show: (v: number) => string = percent) => f.slider({ label, min, max, reset, show }, m[key], (s, v) => { const o = s.scene?.solids[index]; if (o?.surface) o.surface = { ...o.surface, [key]: v }; });
    return [kind, ...colors, num('rough', 'Aspereza', 1, 0.4), num('metal', 'Metal', 1, 0), num('clear', 'Verniz', 1, 0), num('glass', 'Vidro', 1, 0), num('ior', 'Desvio da luz', 2.5, 1.45, 1, plain2), num('alpha', 'Opacidade', 1, 1), num('glow', 'Brilho próprio', 10, 0, 0, plain2), num('velvet', 'Veludo', 1, 0), num('rainbow', 'Furta-cor', 1, 0),
      f.title('Textura'), f.row('Desenho', f.select(m.texture, TEXTURES, v => change(s => { if (s.surface) s.surface = { ...s.surface, texture: v }; }))), num('scale', 'Repetição', 20, 3, 0.1, plain2), num('blur', 'Maciez', 1, 0.3), num('bump', 'Relevo', 2, 0, -2, plain2)];
  }

  private rulePart(scene: Scene3D, x: Solid): Node[] {
    const at = this.index, t = this.hooks.time();
    const add = h('select', { 'aria-label': tr('Adicionar regra'), onchange: () => { const id = add.value; this.edit(false, s => { s.solids[at]?.rules.push(makeRule(id)); }); } }, h('option', { value: '' }, tr('Adicionar regra')), ...RULES.map(r => h('option', { value: r.id }, tr(r.label))));
    return [this.f.row('Acompanha', this.targetPicker(scene, x, x.parent, () => true, id => this.edit(false, s => { if (s.solids[at]) s.solids[at].parent = id; }), 'Ninguém')),
      h('p', { className: 'hint' }, tr('Quem acompanha outro objeto anda, gira e cresce junto com ele.')), ...x.rules.map((r, i) => {
        const type = ruleById(r.type)!, find = (s: Scene3D) => s.solids[at]?.rules[i];
        const target = type.needs ? [this.f.row(type.needs === 'path' ? 'Caminho' : 'Objeto', this.targetPicker(scene, x, r.target, s => type.needs === 'any' || s.kind === 'path', id => this.edit(false, s => { const o = find(s); if (o) o.target = id; })))] : [];
        return this.card(type.label, r, i, s => s.rules, ...target, ...this.params(type.params, r, find, t));
      }), add];
  }

  private physicsPart(scene: Scene3D, x: Solid): Node[] {
    const { f, index } = this, b = x.body;
    const num = (key: 'mass' | 'bounce' | 'grip' | 'stiff' | 'pull' | 'start', label: string, min: number, max: number, reset: number, show = plain2) => f.slider({ label, min, max, reset, show }, b[key], (s, v) => { const o = s.scene?.solids[index]; if (o) o.body[key] = v; });
    const world = (key: 'gravity' | 'wind', label: string, min: number, max: number, reset: number) => f.slider({ label, min, max, reset, show: plain2, step: 0.1 }, scene[key], (s, v) => { if (s.scene) s.scene[key] = v; });
    const soft = b.kind === 'cloth' || b.kind === 'soft', lives = b.kind === 'solid' || soft;
    return [f.row('Comportamento', f.select(b.kind, BODIES, v => {
      if ((v === 'cloth' || v === 'soft') && !isShape(x.kind)) { toast(tr('Pano e gelatina precisam de uma forma ou de uma malha.')); this.redraw(); return; }
      this.edit(false, s => { if (s.solids[index]) s.solids[index].body.kind = v; });
    })), ...(soft ? [h('p', { className: 'hint' }, tr('Precisa de pontos para dobrar: use uma malha dividida ou o modificador Subdividir.'))] : []),
    ...(b.kind === 'solid' ? [num('mass', 'Peso', 0.1, 50, 1)] : []), ...(b.kind === 'solid' || b.kind === 'fixed' ? [num('bounce', 'Quique', 0, 1, 0.3, percent)] : []), ...(lives || b.kind === 'fixed' ? [num('grip', 'Atrito', 0, 2, 0.5)] : []),
    ...(soft ? [num('stiff', 'Firmeza', 0, 1, 0.7, percent)] : []), ...(b.kind === 'cloth' ? [f.row('Preso', f.select(b.pin, PINS, v => this.edit(false, s => { if (s.solids[index]) s.solids[index].body.pin = v; })))] : []),
    ...(b.kind === 'field' ? [num('pull', 'Força', -50, 50, 5)] : []), ...(lives ? [num('start', 'Solta em (s)', 0, 20, 0)] : []),
    f.title('Mundo'), world('gravity', 'Gravidade', -10, 30, 9.8), world('wind', 'Vento', -30, 30, 0), h('p', { className: 'hint' }, tr('Ligue o chão em Câmera, luz e fundo para os objetos pararem nele.'))];
  }

  private objectPart(x: Solid): Node[] {
    const convert = this.hooks.toMesh;
    if (x.kind === 'lamp') {
      const { f, index } = this, num = (key: 'power' | 'angle' | 'soft', label: string, min: number, max: number, reset: number, show = plain2) => f.slider({ label, min, max, reset, show }, x.lamp[key], (s, v) => { const o = s.scene?.solids[index]; if (o) o.lamp[key] = v; });
      return [f.row('Tipo', f.select(x.lamp.kind, LAMPS, v => this.edit(false, s => { if (s.solids[index]) s.solids[index].lamp.kind = v; }))), f.color('Cor', x.color, (s, v) => { const o = s.scene?.solids[index]; if (o) o.color = v; }), num('power', 'Força', 0, 10, 1), ...(x.lamp.kind === 'spot' ? [num('angle', 'Abertura', 1, 89, 45, degrees)] : []), num('soft', 'Maciez da sombra', 0, 1, 0.5, percent), ...this.place(x)];
    }
    if (x.kind === 'empty') return [h('p', { className: 'hint' }, tr('Não aparece no vídeo. Serve de pai, alvo ou ponto de foco para os outros.')), ...this.place(x)];
    if (x.kind === 'path') return [h('p', { className: 'hint' }, tr('Na bancada, aperte Tab para mover, criar e apagar os pontos do caminho.')), this.f.check('Caminho fechado', x.closed, s => { const o = s.scene?.solids[this.index]; if (o) o.closed = !o.closed; }), this.f.slider({ label: 'Espessura', min: 0, max: 1.5, reset: 0.12, show: plain2 }, x.thick, (s, v) => { const o = s.scene?.solids[this.index]; if (o) o.thick = v; }), ...this.place(x)];
    return [...(isShape(x.kind) ? [this.f.slider({ label: 'Alisar até', min: 0, max: 180, reset: 35, show: degrees, step: 1 }, x.smooth, (s, v) => { const o = s.scene?.solids[this.index]; if (o) o.smooth = v; }), ...(convert && x.kind !== 'mesh' ? [this.f.button('Converter em malha editável', () => convert(x.id))] : [])] : []), ...this.solidFields(x)];
  }

  private solidFields(x: Solid): Node[] {
    const { f, index } = this;
    const live = (fn: (s: Solid) => void) => this.edit(true, s => { if (s.solids[index]) fn(s.solids[index]); });
    const change = (fn: (s: Solid) => void) => { live(fn); f.store.commit(); };
    const num = (key: 'thick' | 'spread' | 'speed' | 'amount' | 'count', label: string, min: number, max: number, reset: number, show = plain2, step = 0.01) =>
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
    const actions = x.kind === 'model' ? this.hooks.actionsOf(x.media[0]) : [];
    if (actions.length) nodes.push(pick('Animação do modelo', x.action || actions[0], Object.fromEntries(actions.map(a => [a, a])), (s, v) => { s.action = v; }));
    if (isSimulation(x.kind)) return [...nodes,
      color('Cor', 'color'), ...x.kind === 'rain' || x.kind === 'debris' ? [] : [color('Segunda cor', 'accent')],
      num('amount', 'Força', 0, 3, 1), num('speed', 'Velocidade', 0.05, 3, 1), num('spread', 'Abertura', 0.2, 4, 1), num('thick', 'Espessura', 0.01, 1.5, 0.25), num('count', 'Quantidade', 1, 150, 40, v => String(Math.round(v)), 1),
      ...x.kind === 'debris' || x.kind === 'explosion' ? [f.check('Sem gravidade', x.motion === 'float', s => { const t = s.scene?.solids[index]; if (t) t.motion = t.motion === 'float' ? 'none' : 'float'; })] : [],
      ...this.place(x)];
    if (isHyper(x.kind)) return [...nodes,
      h('p', { className: 'hint' }, tr('Forma de quatro dimensões: ela gira também no eixo que não enxergamos, e o que se vê é a sombra dela em 3D.')),
      pick('Acabamento', x.finish, FINISHES, (s, v) => { s.finish = v; }), color('Cor', 'color'), color('Segunda cor', 'accent'),
      num('thick', 'Espessura', 0.01, 1.5, 0.25), num('speed', 'Velocidade', -3, 3, 1), num('amount', 'Abertura', 0.2, 2, 1),
      ...x.kind === 'hopf' ? [num('count', 'Quantidade', 6, 60, 24, v => String(Math.round(v)), 1)] : [],
      ...this.place(x)];
    return [...nodes,
      num('thick', 'Espessura', 0.01, 1.5, 0.25), ...this.place(x),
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
    const t = this.hooks.time(), now = cameraAt(s.camera, t), free = s.camera.move === 'free';
    const eye = (key: CameraKey, label: string, min: number, max: number, reset: number, show = plain2, step = 0.01) => {
      const list = s.camera.keys[key], row = f.slider({ label, min, max, reset, show, step }, now[key], (x, v) => { if (x.scene) setKeyed(x.scene.camera, key, t, v); });
      row.classList.add('keyed');
      row.append(this.mark(keyOn(list, t), !!list?.length, () => this.edit(false, x => flipKey(x.camera, key, t))));
      return row;
    };
    const num = (key: 'samples' | 'shutter' | 'corners' | 'sunHeight' | 'sunTurn', label: string, min: number, max: number, reset: number, show: (v: number) => string, step = 0.01) => f.slider({ label, min, max, reset, show, step }, s[key], (x, v) => { if (x.scene) x.scene[key] = v; });
    const sees = h('select', { onchange: () => this.edit(false, x => { x.camera.target = sees.value; }) }, h('option', { value: '' }, tr('Ninguém')), ...s.solids.map((x, i) => h('option', { value: x.id, selected: x.id === s.camera.target }, `${tr(nameOfSolid(x)).slice(0, 30)} · ${i + 1}`)));
    const photos = f.store.project.media.filter(m => m.kind === 'image' || m.kind === 'video'), photo = h('select', { onchange: () => this.edit(false, x => { x.photo = photo.value; }) }, h('option', { value: '' }, tr('Nenhum')), ...photos.map(m => h('option', { value: m.id, selected: m.id === s.photo }, m.name)));
    const backdrop = s.backdrop === 'sky' ? [num('sunHeight', 'Altura do sol', -5, 90, 18, degrees, 1), num('sunTurn', 'Direção do sol', -180, 180, 30, degrees, 1)] : s.backdrop === 'photo' ? [f.row('Foto de 360°', photo)] : [color('Cor do alto', 'color'), color('Cor de baixo', 'accent')];
    return [f.title('Câmera'), pick('Movimento', s.camera.move, CAMERAS, (x, v) => { x.camera.move = v; }), ...(free ? [eye('x', 'Horizontal', -20, 20, 0), eye('y', 'Vertical', -10, 20, 1.2), eye('z', 'Profundidade', -30, 30, 6), eye('tx', 'Olha para X', -20, 20, 0), eye('ty', 'Olha para Y', -10, 20, 0), eye('tz', 'Olha para Z', -30, 30, 0), eye('roll', 'Inclinação', -180, 180, 0, degrees, 1), eye('zoom', 'Zoom', 0.4, 5, 1)]
      : [cam('distance', 'Distância', 1.5, 20, 6), cam('height', 'Altura', -3, 6, 0.4), cam('zoom', 'Zoom', 0.4, 3, 1), cam('speed', 'Velocidade', 0, 3, 1)]), f.row('Olha sempre para', sees),
      f.title('Lente e qualidade'), num('samples', 'Amostras por quadro', 1, 64, 1, v => String(Math.round(v)), 1), ...(s.samples > 1 ? [num('shutter', 'Borrão de movimento', 0, 1, 0.5, percent), eye('blur', 'Desfoque do fundo', 0, 1, 0, percent), eye('focus', 'Distância do foco (0 = automática)', 0, 40, 0), num('corners', 'Sombra nos cantos', 0, 2, 0, percent)] : [h('p', { className: 'hint' }, tr('Acima de 1, a cena ganha borrão de movimento, desfoque da lente, sombras macias e bordas lisas. Demora mais para desenhar.'))]),
      f.title('Luz e fundo'), pick('Luz', s.light, LIGHTS, (x, v) => { x.light = v; }), f.slider({ label: 'Força da luz', min: 0, max: 3, reset: 1, show: percent }, s.brightness, (x, v) => { if (x.scene) x.scene.brightness = v; }),
      pick('Fundo', s.backdrop, BACKDROPS, (x, v) => { x.backdrop = v; }), ...backdrop,
      f.slider({ label: 'Neblina', min: 0, max: 1, reset: 0, show: percent }, s.fog, (x, v) => { if (x.scene) x.scene.fog = v; }), f.check('Chão com reflexo', s.floor, x => { if (x.scene) x.scene.floor = !x.scene.floor; })];
  }
}

const keyedNow = (list: Keyframe[] | undefined, still: number, t: number) => list?.length ? keyedAt(list, still, t) : still;
const putKey = (list: Keyframe[], t: number, v: number) => { const box = { v, keys: { v: list } as Partial<Record<'v', Keyframe[]>> }; setKeyed(box, 'v', t, v); return box.keys.v!; };
