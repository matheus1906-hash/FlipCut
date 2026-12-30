// Bancada 3D: tela cheia para montar, modelar e animar a cena do clipe escolhido.
import * as T from 'three';
import { valueSets } from './menus';
import { clone, type Mesh } from '../../core/mesh';
import { activeSide, findClip } from '../../core/project';
import { modifierById } from '../../core/modifiers';
import { CAMERA_KEYS, SOLIDS, SOLID_KEYS, isShape, nameOfSolid, solidAt, wouldLoop, type Camera, type CameraKey, type Scene3D, type Solid, type SolidKey, type SolidKind } from '../../core/scene';
import { addSolid, dropMoment, duplicate, easeMoment, keyAll, momentsOf, moveMoment, remove, setKeyed } from '../../core/scene-edit';
import type { Ease, Keyframe, Side } from '../../core/types';
import type { Library } from '../../engine/library';
import type { Frame } from '../../engine/renderer';
import { turnsTogether } from '../../engine/rig';
import { Stage3D } from '../../engine/stage3d';
import { tr } from '../../i18n';
import { download, h, messageOf, safeFileName, toast, trackPointer } from '../dom';
import type { Fields } from '../fields';
import { icon, type IconName } from '../icons';
import { ScenePage } from '../scene-page';
import { EASE_NAMES, Graph, type Channel } from './graph';
import { MeshSession, type Element } from './mesh-session';
import { STAGE_KEY, Viewport, type View } from './viewport';

/** Nomes das propriedades no gráfico. */
const SOLID_NAMES: Record<SolidKey, string> = { x: 'Horizontal', y: 'Vertical', z: 'Profundidade', rx: 'Giro para a frente', ry: 'Giro para o lado', rz: 'Inclinação', size: 'Tamanho', sx: 'Largura', sy: 'Altura', sz: 'Fundo' };
const CAMERA_NAMES: Record<CameraKey, string> = { x: 'Horizontal', y: 'Vertical', z: 'Profundidade', tx: 'Olha para X', ty: 'Olha para Y', tz: 'Olha para Z', roll: 'Inclinação', zoom: 'Zoom', blur: 'Desfoque do fundo', focus: 'Distância do foco (0 = automática)' };
let current: Workshop | null = null;

/** Abre a bancada no clipe escolhido. */
export async function openWorkshop(f: Fields, lib: Library, time: () => number, seek: (t: number) => void) {
  if (current) return;
  const found = findClip(f.store.project, f.selected());
  if (!found || !activeSide(found.clip).scene) return;
  const scene = activeSide(found.clip).scene!;
  try {
    const stage = await Stage3D.create([scene], id => lib.files.get(id) ?? null, document.createElement('canvas'));
    current = new Workshop(f, lib, stage, found.clip.start, time() - found.clip.start, seek);
  } catch (e) { console.error(e); toast(messageOf(e)); }
}

class Workshop {
  private root = h('section', { id: 'workshop', role: 'dialog', 'aria-modal': true, 'aria-label': tr('Bancada 3D') });
  private view: Viewport;
  private page: ScenePage;
  private outline = h('div', { className: 'outline' });
  private side = h('div', { className: 'props' });
  private tools = h('div', { className: 'tools', role: 'toolbar' });
  private bar = h('div', { className: 'bar' });
  private strip = h('div', { className: 'moments' });
  private status = h('div', { className: 'status', role: 'status' });
  private chosen: string[] = [];
  private session: MeshSession | null = null;
  private t: number;
  private playing = 0;
  private graph: Graph | null = null;
  /** Largura do próximo chanfro. */
  private edge = 0.06;
  private pictures = new Map<string, HTMLImageElement>();
  private onKey = (e: KeyboardEvent) => this.key(e);
  private unwatch: () => void;
  private preparing = Promise.resolve();

  constructor(private f: Fields, private lib: Library, private stage: Stage3D, private clipStart: number, t: number, private seek: (t: number) => void) {
    this.t = Math.min(Math.max(0, t), this.length);
    this.page = new ScenePage(f, () => this.panel(), { actionsOf: id => stage.actionsOf(id), time: () => this.t, toMesh: id => this.toMesh(id) });
    this.view = new Viewport(stage, {
      scene: () => this.scene, time: () => this.t, duration: () => this.length, aspect: () => f.store.project.width / f.store.project.height, chosen: () => this.chosen, session: () => this.session, frameOf: id => this.picture(id),
      pick: (id, add) => this.pick(id, add), place: changes => this.place(changes), shape: mesh => this.live(s => { const x = this.main(s); if (x) x.mesh = mesh; }),
      settle: () => { f.store.commit(); this.render(); }, say: text => { this.status.textContent = text; }, left: () => this.menuBar(), cut: (faces, at, n) => this.operate(() => this.session!.knife(faces, at, n), 'O traço não passou por nenhuma face inteira.'),
    });
    const left = h('aside', {}, h('header', { className: 'strip-head' }, h('b', {}, tr('Objetos'))), this.outline), right = h('aside', {}, h('header', { className: 'strip-head' }, h('b', {}, tr('Ajustes'))), this.side);
    this.view.root.append(this.tools, this.status);
    this.root.append(this.bar, left, this.view.root, right, this.strip);
    document.body.append(this.root);
    document.body.classList.add('in-workshop');
    addEventListener('keydown', this.onKey, { capture: true });
    this.unwatch = f.store.onChange(live => this.changed(live));
    this.chosen = this.scene.solids.slice(0, 1).map(s => s.id);
    this.render();
    this.view.frame();
    this.view.canvas.focus();
  }

  private get data(): Side | null { const found = findClip(this.f.store.project, this.f.selected()); return found ? activeSide(found.clip) : null; }
  private get scene(): Scene3D { return this.data!.scene!; }
  private get length() { return this.data?.duration ?? 1; }
  /** Objeto principal da escolha: o último clicado. */
  private main(s = this.scene): Solid | null { const id = this.chosen.at(-1); return s.solids.find(x => x.id === id) ?? null; }
  private live(fn: (s: Scene3D) => void) { this.f.live(side => { if (side.scene) fn(side.scene); }); }
  private change(fn: (s: Scene3D) => void) { this.live(fn); this.f.store.commit(); }

  close() {
    if (current !== this) return;
    this.stop(); this.leaveMesh();
    current = null;
    this.unwatch();
    removeEventListener('keydown', this.onKey, { capture: true });
    this.graph?.dispose(); this.view.dispose(); this.stage.dispose();
    this.root.remove();
    document.body.classList.remove('in-workshop');
    this.seek(this.clipStart + this.t);
  }

  private changed(live: boolean) {
    // Desfazer pode ter tirado o clipe ou a cena do lugar.
    if (!this.data?.scene) { this.close(); return; }
    this.preparing = this.preparing.then(() => this.stage.prepare([this.scene], id => this.lib.files.get(id) ?? null)).then(() => this.view.ask(), e => { console.error(e); toast(messageOf(e)); });
    if (live) { this.view.ask(); return; }
    this.chosen = this.chosen.filter(id => this.scene.solids.some(s => s.id === id));
    if (this.session) { const x = this.main(); if (!x?.mesh) this.session = null; else if (x.mesh !== this.session.mesh) { this.session.swap(x.mesh); } }
    this.render();
  }

  private picture(id: string): Frame | null {
    const m = this.f.store.project.media.find(x => x.id === id);
    if (!m || m.kind !== 'image' && m.kind !== 'video') return null;
    let img = this.pictures.get(id);
    if (!img) { img = new Image(); img.onload = () => this.view.ask(); img.src = m.kind === 'image' ? this.lib.urls.get(id) ?? m.thumb : m.thumb; this.pictures.set(id, img); }
    return img.complete && img.naturalWidth ? { image: img, width: img.naturalWidth, height: img.naturalHeight, still: true } : null;
  }

  // Tela

  private render() { this.menuBar(); this.toolBar(); this.panel(); this.list(); this.moments(); this.view.refresh(); }
  private panel() {
    const at = this.side.scrollTop;
    this.page.choose(this.scene, this.chosen.at(-1) ?? null);
    this.side.replaceChildren(...(this.session ? this.meshPanel() : this.page.render(this.data!)));
    this.side.scrollTop = at;
  }
  private list() { this.outline.replaceChildren(...this.page.rows(this.scene, s => this.chosen.includes(s.id), (s, e) => this.pick(s.id, e.shiftKey || e.ctrlKey || e.metaKey))); }

  private tool(name: IconName, label: string, on: boolean, run: () => void) { return h('button', { className: 'icon', title: tr(label), 'aria-label': tr(label), 'aria-pressed': on, onclick: run }, icon(name)); }
  private menuBar() {
    const { view } = this, act = (label: string, run: () => void, title = '') => h('button', { onclick: () => { run(); this.view.canvas.focus(); }, title: tr(title || label) }, tr(label));
    const add = h('select', { 'aria-label': tr('Adicionar'), onchange: () => { this.add(add.value as SolidKind); add.value = ''; } }, h('option', { value: '' }, tr('Adicionar')), ...valueSets.map(([group, kinds]) => h('optgroup', { label: tr(group) }, ...kinds.map(k => h('option', { value: k }, tr(SOLIDS[k]))))));
    const look = h('select', { 'aria-label': tr('Vista'), onchange: () => { const v = look.value; if (v === 'camera') view.camView(true); else if (v === 'free') { view.camView(false); view.flat(false); } else view.look(v as View); view.refresh(); view.canvas.focus(); } },
      ...Object.entries({ free: 'Vista livre', camera: 'Câmera do vídeo', front: 'De frente', back: 'De trás', right: 'Da direita', left: 'Da esquerda', top: 'De cima', bottom: 'De baixo' }).map(([v, l]) => h('option', { value: v, selected: v === 'camera' ? view.throughCamera : v === 'free' }, tr(l))));
    const shade = h('select', { 'aria-label': tr('Aparência'), onchange: () => { view.shading = shade.value as typeof view.shading; view.ask(); } }, ...Object.entries({ ready: 'Resultado final', solid: 'Só a forma', wire: 'Aramado' }).map(([v, l]) => h('option', { value: v, selected: v === view.shading }, tr(l))));
    const x = this.main();
    this.bar.replaceChildren(h('b', {}, tr('Bancada 3D')), add, ...(x ? [h('button', { 'aria-pressed': !!this.session, title: 'Tab', onclick: () => this.toggleMesh() }, icon('points'), tr(this.session ? 'Sair da edição' : 'Editar a forma'))] : []),
      h('span', { className: 'space' }), look, act('Usar esta vista na câmera', () => this.cameraHere(), 'A câmera do vídeo passa a olhar daqui'), shade, act('Exportar GLB', () => void this.exportModel(), 'Salva a cena para abrir em outros programas 3D'), act('Atalhos', () => this.help()),
      h('button', { className: 'primary', onclick: () => this.close() }, tr('Pronto')));
  }
  private toolBar() {
    const { view, session } = this, pickTool = (act: typeof view.tool) => { view.tool = view.tool === act ? null : act; this.toolBar(); view.refresh(); };
    const parts: [Element, IconName, string][] = this.onPath ? [] : [['point', 'points', 'Pontos (1)'], ['edge', 'edges', 'Arestas (2)'], ['face', 'faces', 'Faces (3)']];
    this.tools.replaceChildren(this.tool('move', 'Mover (G)', view.tool === 'move', () => pickTool('move')), this.tool('rotate', 'Girar (R)', view.tool === 'rotate', () => pickTool('rotate')), this.tool('scale', 'Escalar (S)', view.tool === 'scale', () => pickTool('scale')),
      this.tool('snap', 'Encaixar em medidas redondas', view.snap, () => { view.snap = !view.snap; this.toolBar(); view.refresh(); }), this.tool('aim', 'Aproximar do escolhido (.)', false, () => view.frame()),
      ...(session && parts.length ? [h('hr'), ...parts.map(([e, i, l]) => this.tool(i, l, session.element === e, () => { session.setElement(e); this.toolBar(); view.refresh(); }))] : []));
  }

  private meshPanel(): Node[] {
    const s = this.session!, { view } = this, op = (label: string, keys: string, run: () => boolean) => h('button', { title: keys, onclick: () => { this.operate(run); view.canvas.focus(); } }, tr(label), h('kbd', {}, keys));
    const width = h('input', { type: 'range', min: 0.01, max: 0.5, step: 0.01, value: this.edge, 'aria-label': tr('Largura do chanfro') }), wide = h('output', {}, this.edge.toFixed(2));
    width.oninput = () => { this.edge = +width.value; wide.textContent = this.edge.toFixed(2); };
    const soft = h('input', { type: 'range', min: 0, max: 4, step: 0.05, value: view.soft, 'aria-label': tr('Alcance suave') }), shown = h('output', {}, view.soft.toFixed(2));
    soft.oninput = () => { view.soft = +soft.value; shown.textContent = view.soft.toFixed(2); };
    // Um caminho só tem pontos: as operações de face o desmanchariam.
    if (this.onPath) return [h('p', { className: 'hint' }, tr('Clique para escolher; Shift junta mais; arraste com Shift para pegar vários.')), h('p', {}, tr('{points} pontos', { points: s.mesh.points.length })),
      h('div', { className: 'ops' }, op('Criar ponto', 'E', () => this.pull()), op('Inverter a escolha', 'Ctrl+I', () => { s.invert(); return true; }), h('button', { title: 'X', onclick: () => this.removeChosen() }, tr('Apagar'), h('kbd', {}, 'X')))];
    return [h('p', { className: 'hint' }, tr('Clique para escolher; Shift junta mais; arraste com Shift para pegar vários.')), h('p', {}, tr('{points} pontos, {faces} faces', { points: s.mesh.points.length, faces: s.mesh.faces.length })),
      h('div', { className: 'field' }, h('span', {}, tr('Alcance suave')), soft, shown), h('div', { className: 'field' }, h('span', {}, tr('Largura do chanfro')), width, wide),
      h('div', { className: 'ops' }, op('Puxar', 'E', () => this.pull()), op('Encolher para dentro', 'I', () => s.inset(0.1)), op('Cortar em anel', 'Ctrl+R', () => s.cut()), op('Escolher o anel', 'Alt+R', () => { s.ring(); return true; }), op(s.empty ? 'Chanfrar tudo' : 'Chanfrar a escolha', 'Ctrl+B', () => s.bevel(this.edge)), h('button', { title: 'K', onclick: () => this.takeKnife() }, tr('Faca'), h('kbd', {}, 'K')), op('Ponte entre contornos', 'Shift+E', () => s.bridge()), op('Subdividir', 'D', () => s.subdivide(false)), op('Dividir arredondando', 'Shift+S', () => s.subdivide(true)),
        op('Dividir em triângulos', 'P', () => s.poke()), op('Criar face ou tampar', 'F', () => s.fill()), op('Juntar no centro', 'M', () => s.merge()), op('Alisar', 'L', () => s.relax()), op('Copiar parte', 'Shift+D', () => s.duplicate()), op('Escolher ligados', 'Ctrl+L', () => { s.linked(); return true; }),
        op('Aumentar a escolha', '+', () => { s.grow(true); return true; }), op('Diminuir a escolha', '−', () => { s.grow(false); return true; }), op('Inverter a escolha', 'Ctrl+I', () => { s.invert(); return true; }), op('Virar para o outro lado', 'Alt+N', () => s.flip()), op('Virar tudo para fora', 'Shift+N', () => s.outward()), op('Soldar pontos juntos', 'Alt+M', () => s.weld()), op('Apagar', 'X', () => s.remove()))];
  }

  /** Linha com os keyframes do objeto, ou da câmera quando nada está escolhido. */
  private moments() {
    const x = this.main(), owner = x ?? this.scene.camera, d = this.length, line = h('div', { className: 'line' }), head = h('span', { className: 'head' }), clock = h('output', {}, `${this.t.toFixed(2)} s`);
    const edit = (fn: (o: { keys: object; modifiers?: Solid['modifiers'] }) => void) => this.change(s => fn(x ? this.main(s)! : s.camera));
    const show = () => { head.style.left = `${this.t / d * 100}%`; clock.textContent = `${this.t.toFixed(2)} s`; };
    this.showTime = () => { show(); this.graph?.moveHead(); };
    const at = (e: MouseEvent) => { const box = line.getBoundingClientRect(); return Math.round(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * d * 60) / 60; };
    line.onpointerdown = e => { if (e.button !== 0) return; this.go(at(e)); trackPointer(ev => this.go(at(ev)), () => this.arrive()); };
    for (const t of momentsOf(owner)) {
      const dot = h('button', { className: `moment${Math.abs(t - this.t) < 1 / 120 ? ' on' : ''}`, title: `${t.toFixed(2)} s`, 'aria-label': `${tr('Keyframe')} ${t.toFixed(2)} s` });
      dot.style.left = `${t / d * 100}%`;
      dot.onpointerdown = e => { e.stopPropagation(); let to = t; trackPointer(ev => { to = at(ev); dot.style.left = `${to / d * 100}%`; }, () => { if (to !== t) edit(o => moveMoment(o, t, to)); this.go(to); this.arrive(); }); };
      dot.oncontextmenu = e => { e.preventDefault(); edit(o => dropMoment(o, t)); };
      line.append(dot);
    }
    line.append(head);
    const ease = this.f.select<Ease | ''>('', { '': 'Ritmo', ...EASE_NAMES } as Record<Ease | '', string>, v => { if (v && !this.graph?.ease(v)) edit(o => easeMoment(o, this.t, v)); });
    this.strip.replaceChildren(h('button', { className: 'icon', title: tr('Tocar ou pausar'), 'aria-label': tr('Tocar ou pausar'), onclick: () => this.toggle() }, icon(this.playing ? 'pause' : 'play')), clock, line,
      h('button', { title: tr(x ? 'Grava posição, giro e escala (I)' : 'Grava o enquadramento da câmera'), onclick: () => this.record() }, icon('key'), tr(x ? 'Gravar aqui' : 'Gravar câmera')), ease, h('button', { 'data-graph': '', 'aria-pressed': !!this.graph, onclick: () => this.toggleGraph() }, tr('Curvas')));
    show();
    this.graph?.show(this.channels());
  }
  private showTime = () => {};
  /** Tudo que está animado no objeto, ou na câmera quando nada está escolhido. */
  private channels(): Channel[] {
    const x = this.main(), list = (keys: Partial<Record<string, Keyframe[]>>, order: readonly string[], names: Record<string, string>) => order.flatMap(k => keys[k]?.length ? [{ id: k, label: tr(names[k]), keys: keys[k] }] : []);
    if (!x) return list(this.scene.camera.keys, CAMERA_KEYS, CAMERA_NAMES);
    return [...list(x.keys, SOLID_KEYS, SOLID_NAMES), ...x.modifiers.flatMap((m, i) => { const type = modifierById(m.type)!; return m.keys.flatMap((keys, n) => keys.length ? [{ id: `${i}:${n}`, label: `${tr(type.label)}: ${tr(type.params[n].label)}`, keys }] : []); })];
  }
  private writeKeys(id: string, keys: Keyframe[], done: boolean) {
    this.live(s => {
      const x = this.main(s), [i, n] = id.split(':').map(Number);
      if (id.includes(':')) { if (x?.modifiers[i]) x.modifiers[i].keys[n] = keys; } else (x ?? s.camera as Camera & { keys: object }).keys[id as 'x'] = keys;
    });
    if (done) { this.f.store.commit(); this.arrive(); }
  }
  private toggleGraph() {
    if (this.graph) { this.graph.dispose(); this.graph.root.remove(); this.graph = null; }
    else { this.graph = new Graph({ time: () => this.t, length: () => this.length, seek: (t, done) => { this.go(t); if (done) this.arrive(); }, write: (id, keys, done) => this.writeKeys(id, keys, done) }); this.root.append(this.graph.root); }
    this.root.classList.toggle('with-graph', !!this.graph);
    this.moments();
  }
  private go(t: number) { this.t = t; this.showTime(); this.view.ask(); }
  /** O tempo parou: contornos e valores se atualizam. */
  private arrive() { this.panel(); this.moments(); this.view.refresh(); }
  private toggle() {
    if (this.playing) { this.stop(); this.arrive(); return; }
    let last = performance.now();
    const step = (now: number) => { this.go((this.t + (now - last) / 1000) % this.length); last = now; this.playing = requestAnimationFrame(step); };
    this.playing = requestAnimationFrame(step);
    this.moments();
  }
  private stop() { cancelAnimationFrame(this.playing); this.playing = 0; }

  // Objetos

  private pick(id: string | null, add: boolean) {
    this.leaveMesh();
    if (!add) this.chosen = id ? [id] : [];
    else if (id) this.chosen = this.chosen.includes(id) ? this.chosen.filter(x => x !== id) : [...this.chosen, id];
    this.render();
  }
  private add(kind: SolidKind) {
    if (!kind) return;
    let id = '';
    this.change(s => { id = addSolid(s, kind).id; });
    this.pick(id, false);
    this.view.canvas.focus();
  }
  private place(changes: Map<string, T.Matrix4>) {
    this.live(scene => {
      for (const [id, world] of changes) {
        const s = scene.solids.find(x => x.id === id);
        // Filho de alguém que também está sendo movido já vai junto.
        if (!s || changes.has(s.parent)) continue;
        this.settleAt(scene, s, world);
      }
    });
  }
  /** Faz o objeto ficar em `world`, descontando o pai. */
  private settleAt(scene: Scene3D, s: Solid, world: T.Matrix4) {
    const i = scene.solids.findIndex(x => x.id === s.parent), local = i >= 0 ? this.stage.matrixOf(STAGE_KEY, i, this.t).clone().invert().multiply(world) : world, at = new T.Vector3(), q = new T.Quaternion(), k = new T.Vector3();
    local.decompose(at, q, k);
    const now = solidAt(s, this.t), size = now.size / s.size, set = (key: Parameters<typeof setKeyed>[1] & keyof typeof now, v: number) => { if (Math.abs(now[key] - v) > 1e-6) setKeyed(s, key, this.t, v); };
    set('x', at.x); set('y', at.y); set('z', at.z);
    if (turnsTogether(s)) { const e = new T.Euler().setFromQuaternion(q); (['x', 'y', 'z'] as const).forEach(a => set(`r${a}`, near(e[a] * 180 / Math.PI, now[`r${a}`]))); }
    if (s.layout === 'single') { set('sx', k.x / size); set('sy', k.y / size); set('sz', k.z / size); } else set('size', now.size * k.x / (size || 1));
  }
  private parent() {
    const to = this.chosen.at(-1)!, kids = this.chosen.slice(0, -1).filter(id => !wouldLoop(this.scene, id, to));
    if (!kids.length) { toast(tr('Escolha os filhos primeiro e, por último, com Shift, quem eles vão acompanhar.')); return; }
    this.attach(kids, to);
  }
  /** Muda o pai sem o objeto sair do lugar. */
  private attach(ids: string[], to: string) {
    const worlds = new Map(this.scene.solids.flatMap((s, i) => ids.includes(s.id) ? [[s.id, this.stage.matrixOf(STAGE_KEY, i, this.t).clone()] as const] : []));
    this.change(scene => { for (const s of scene.solids) if (worlds.has(s.id)) { s.parent = to; this.settleAt(scene, s, worlds.get(s.id)!); } });
    toast(tr(to ? 'Agora eles acompanham o último escolhido.' : 'Objetos soltos.'));
  }
  private record() {
    if (this.main()) this.change(s => { for (const x of s.solids) if (this.chosen.includes(x.id)) keyAll(x, this.t); });
    else this.change(s => { if (s.camera.move !== 'free') Object.assign(s.camera, this.standing()); keyAll(s.camera, this.t); });
  }
  private standing() { const e = this.stage.eye(STAGE_KEY, this.scene, this.t, this.length, this.f.store.project.width / this.f.store.project.height), to = e.position.clone().add(e.getWorldDirection(new T.Vector3()).multiplyScalar(e.position.length() || 5)); return { move: 'free' as const, x: e.position.x, y: e.position.y, z: e.position.z, tx: to.x, ty: to.y, tz: to.z }; }
  private cameraHere() {
    const { at, to } = this.view.stand();
    this.change(({ camera: c }) => { c.move = 'free'; c.target = ''; (['x', 'y', 'z'] as const).forEach((k, i) => { setKeyed(c, k, this.t, at[i]); setKeyed(c, `t${k}`, this.t, to[i]); }); });
    toast(tr('A câmera do vídeo olha daqui. Sem nada escolhido, use Gravar câmera para animá-la.'));
  }
  private clear(what: 'g' | 'r' | 's') {
    const zero = { g: [['x', 0], ['y', 0], ['z', 0]], r: [['rx', 0], ['ry', 0], ['rz', 0]], s: [['sx', 1], ['sy', 1], ['sz', 1], ['size', 1]] } as const;
    this.change(s => { for (const x of s.solids) if (this.chosen.includes(x.id)) for (const [k, v] of zero[what]) setKeyed(x, k, this.t, v); });
  }

  // Malha

  private get onPath() { return this.main()?.kind === 'path'; }

  /** Troca a forma pronta por uma malha igual, que aceita edição ponto a ponto. */
  private toMesh(id: string): boolean {
    const i = this.scene.solids.findIndex(s => s.id === id), s = this.scene.solids[i];
    const mesh = s.kind === 'mesh' ? s.mesh : isShape(s.kind) ? this.stage.meshOf({ ...this.scene, solids: this.scene.solids.map(x => x === s ? { ...x, modifiers: [] } : x) }, i, this.t) : this.stage.meshOf(this.scene, i, this.t);
    if (!mesh || mesh.points.length > 60_000) { toast(tr(mesh ? 'Esta forma tem pontos demais para editar.' : 'Este tipo de objeto não pode ser editado ponto a ponto.')); return false; }
    this.change(scene => { const x = scene.solids[i]; x.name ||= tr(nameOfSolid(x)).slice(0, 60); x.mesh = clone(mesh); x.kind = 'mesh'; if (x.media.length && s.kind === 'model') x.media = []; });
    return true;
  }
  private toggleMesh() {
    if (this.session) { this.leaveMesh(); this.render(); return; }
    const x = this.main();
    if (!x) { toast(tr('Escolha um objeto primeiro.')); return; }
    if (x.kind !== 'mesh' && x.kind !== 'path') { if (!this.toMesh(x.id)) return; toast(tr('A forma virou malha editável. Desfazer volta ao que era.')); }
    this.chosen = [x.id];
    this.session = new MeshSession(this.main()!.mesh!);
    if (!this.view.tool) this.view.tool = 'move';
    this.render();
  }
  private leaveMesh() { this.view.dropKnife(); this.session = null; }
  private keepMesh() { const { session } = this; if (session) this.change(s => { const x = this.main(s); if (x) x.mesh = session.mesh; }); }
  private takeKnife() { this.view.takeKnife(); this.view.canvas.focus(); }
  private operate(run: () => boolean, why = 'Escolha antes o que mudar: arestas para cortar em anel, faces para puxar ou encolher.') {
    const s = this.session!, before = s.mesh;
    if (!run()) { toast(tr(why)); return; }
    if (s.mesh !== before) this.keepMesh();
    this.render();
  }
  /** Cria a parte nova e já começa a movê-la. */
  private pull(): boolean {
    const s = this.session!, x = this.main()!;
    if (x.kind === 'path') {
      const at = Math.max(...s.chosen(), 0), end = at === s.mesh.points.length - 1, points = [...s.mesh.points], next = points[at + 1] ?? points[at];
      points.splice(at + 1, 0, end ? [points[at][0] + 0.5, points[at][1], points[at][2]] : [0, 1, 2].map(k => (points[at][k] + next[k]) / 2) as Mesh['points'][number]);
      s.mesh = { points, faces: [] }; s.take(new Set([at + 1]));
      queueMicrotask(() => this.view.run('move'));
      return true;
    }
    if (!s.extrude(0)) return false;
    queueMicrotask(() => this.view.run('move'));
    return true;
  }
  private removeChosen() {
    const { session: s } = this;
    if (!s) { this.change(scene => remove(scene, new Set(this.chosen))); return; }
    if (this.main()?.kind === 'path') { const p = s.chosen(); if (s.mesh.points.length - p.size < 2) { toast(tr('Um caminho precisa de pelo menos dois pontos.')); return; } s.mesh = { points: s.mesh.points.filter((_, i) => !p.has(i)), faces: [] }; s.clear(); this.keepMesh(); this.render(); return; }
    this.operate(() => s.remove());
  }

  // Teclado

  private key(e: KeyboardEvent) {
    const target = e.target as HTMLElement;
    if (document.querySelector('dialog[open]')) return;
    if (/^(input|textarea|select)$/i.test(target.tagName) && !(target instanceof HTMLInputElement && target.type === 'range')) { if (e.key !== 'Escape') { e.stopPropagation(); return; } target.blur(); }
    // Nada daqui pode chegar aos atalhos da linha do tempo, que está por baixo.
    e.stopPropagation();
    if (this.view.key(e)) { e.preventDefault(); return; }
    if (this.graph?.root.contains(target) && /^(arrow.*|delete|x|n|p)$/i.test(e.key) && !e.ctrlKey && !e.metaKey) { this.graph.key(e); return; }
    const mod = e.ctrlKey || e.metaKey, combo = `${mod ? 'ctrl+' : ''}${e.altKey ? 'alt+' : ''}${e.shiftKey ? 'shift+' : ''}${e.code.startsWith('Numpad') ? e.code.toLowerCase() : e.key.toLowerCase()}`, run = this.shortcuts()[combo];
    if (!run) return;
    e.preventDefault();
    run();
  }
  private shortcuts(): Record<string, (() => void) | undefined> {
    const { view, session: s, f } = this, element = (e: Element) => () => { s!.setElement(e); this.toolBar(); view.refresh(); }, op = (run: () => boolean) => () => this.operate(run), pickAll = () => { if (s) { s.all(); view.refresh(); } else { this.chosen = this.chosen.length === this.scene.solids.length ? [] : this.scene.solids.filter(x => !x.hidden).map(x => x.id); this.render(); } };
    const shared: Record<string, () => void> = {
      g: () => view.run('move'), r: () => view.run('rotate'), s: () => view.run('scale'), tab: () => this.toggleMesh(), a: pickAll, x: () => this.removeChosen(), delete: () => this.removeChosen(), '.': () => view.frame(), numpaddecimal: () => view.frame(), ' ': () => this.toggle(),
      'ctrl+z': () => f.store.undo(), 'ctrl+shift+z': () => f.store.redo(), 'ctrl+y': () => f.store.redo(), numpad1: () => view.look('front'), numpad3: () => view.look('right'), numpad7: () => view.look('top'), 'ctrl+numpad1': () => view.look('back'), 'ctrl+numpad3': () => view.look('left'), 'ctrl+numpad7': () => view.look('bottom'),
      numpad5: () => view.flat(), numpad0: () => { view.camView(!view.throughCamera); this.menuBar(); view.refresh(); }, z: () => { view.shading = view.shading === 'ready' ? 'solid' : view.shading === 'solid' ? 'wire' : 'ready'; this.menuBar(); view.ask(); },
      escape: () => { if (s) this.toggleMesh(); else this.close(); }, arrowleft: () => { this.go(Math.max(0, this.t - 1 / f.store.project.fps)); this.arrive(); }, arrowright: () => { this.go(Math.min(this.length, this.t + 1 / f.store.project.fps)); this.arrive(); },
    };
    if (s && this.onPath) return { ...shared, e: op(() => this.pull()), 'ctrl+i': op(() => { s.invert(); return true; }) };
    if (s) return { ...shared, 1: element('point'), 2: element('edge'), 3: element('face'), e: op(() => this.pull()), i: op(() => s.inset(0.1)), 'ctrl+r': op(() => s.cut()), 'alt+r': op(() => { s.ring(); return true; }), 'ctrl+b': op(() => s.bevel(this.edge)), k: () => this.takeKnife(), 'shift+e': op(() => s.bridge()), d: op(() => s.subdivide(false)), 'shift+s': op(() => s.subdivide(true)), p: op(() => s.poke()), f: op(() => s.fill()), m: op(() => s.merge()), l: op(() => s.relax()), 'shift+d': op(() => { const ok = s.duplicate(); if (ok) queueMicrotask(() => view.run('move')); return ok; }), 'ctrl+l': op(() => { s.linked(); return true; }), 'ctrl+i': op(() => { s.invert(); return true; }), 'shift++': op(() => { s.grow(true); return true; }), '+': op(() => { s.grow(true); return true; }), '-': op(() => { s.grow(false); return true; }), 'alt+n': op(() => s.flip()), 'shift+n': op(() => s.outward()), 'alt+m': op(() => s.weld()) };
    return { ...shared, 'shift+d': () => { let ids: string[] = []; this.change(x => { ids = duplicate(x, this.chosen); }); this.chosen = ids; this.render(); view.run('move'); }, i: () => this.record(), h: () => this.change(x => { for (const o of x.solids) if (this.chosen.includes(o.id)) o.hidden = true; }), 'alt+h': () => this.change(x => { for (const o of x.solids) o.hidden = false; }), 'ctrl+p': () => this.parent(), 'alt+p': () => this.attach(this.chosen, ''), 'alt+g': () => this.clear('g'), 'alt+r': () => this.clear('r'), 'alt+s': () => this.clear('s') };
  }
  private help() {
    const rows: [string, string][] = [['G / R / S', 'Mover, girar e escalar com o ponteiro'], ['X / Y / Z', 'Durante a ação, prende no eixo; com Shift, solta só ele'], ['0–9', 'Durante a ação, digita a medida exata'], ['Tab', 'Entra e sai da edição da forma'], ['1 / 2 / 3', 'Pontos, arestas e faces'], ['E / I', 'Puxar e encolher para dentro (na forma)'], ['Ctrl+R / Ctrl+B', 'Cortar em anel e chanfrar'], ['K', 'Faca: um clique no começo do traço e outro no fim'], ['Shift+E', 'Ponte entre dois contornos ou duas faces'], ['N / P', 'No gráfico, ponto seguinte e anterior; setas movem'], ['Shift+D', 'Copiar e já mover'], ['I', 'Gravar keyframe (no objeto)'], ['Ctrl+P / Alt+P', 'Acompanhar outro objeto e soltar'], ['Alt+G / Alt+R / Alt+S', 'Zerar posição, giro e escala'], ['H / Alt+H', 'Esconder e mostrar tudo'], ['Num 1 / 3 / 7 / 5 / 0', 'Frente, lado, cima, sem perspectiva e câmera'], ['Z', 'Troca a aparência: final, forma ou aramado'], ['.', 'Aproxima do escolhido'], ['A / X', 'Escolher tudo e apagar']];
    const box = h('dialog', { className: 'keys3d' }, h('h2', {}, tr('Atalhos da bancada')), h('dl', {}, ...rows.flatMap(([k, v]) => [h('dt', {}, h('kbd', {}, k)), h('dd', {}, tr(v))])), h('button', { className: 'primary', onclick: () => box.close() }, tr('Fechar')));
    box.onclose = () => box.remove();
    document.body.append(box);
    box.showModal();
  }

  private async exportModel() {
    try {
      const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
      const data = await new GLTFExporter().parseAsync(this.stage.worldOf(STAGE_KEY), { binary: true, onlyVisible: true });
      download(new Blob([data as ArrayBuffer], { type: 'model/gltf-binary' }), `${safeFileName(tr(this.f.store.project.name))}.glb`);
      toast(tr('Cena salva em GLB. Texturas calculadas viram cor lisa no arquivo.'));
    } catch (e) { console.error(e); toast(messageOf(e)); }
  }
}
/** Mesmo ângulo, na volta mais perto do valor de antes: o objeto não dá um giro à toa entre dois keyframes. */
const near = (v: number, before: number) => v + Math.round((before - v) / 360) * 360;
