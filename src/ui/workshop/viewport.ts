// Vista da bancada: câmera, seleção, guias e transformações. Desenha com o mesmo motor da prévia e da exportação.
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import * as M from '../../core/mesh';
import type { Mesh } from '../../core/mesh';
import { crossed, type V2 } from '../../core/mesh-cut';
import { type Scene3D } from '../../core/scene';
import { drawn } from '../../engine/geometry';
import type { Frame } from '../../engine/renderer';
import { curveOf } from '../../engine/rig';
import type { Stage3D } from '../../engine/stage3d';
import { tr } from '../../i18n';
import type { MeshSession } from './mesh-session';
import { Modal, type Act } from './modal';

const KEY = 'bancada', NEAR = 14;
const [CHOSEN, LAST, GUIDE] = ['#ffb224', '#fff1c9', '#7f8796'];
export const VIEWS = { front: [0, 0, 1], back: [0, 0, -1], right: [1, 0, 0], left: [-1, 0, 0], top: [0, 1, 0], bottom: [0, -1, 0] } as const;
export type View = keyof typeof VIEWS;

export interface ViewHooks {
  scene: () => Scene3D; time: () => number; duration: () => number; aspect: () => number;
  chosen: () => string[]; session: () => MeshSession | null;
  frameOf: (id: string) => Frame | null;
  pick: (id: string | null, add: boolean) => void;
  /** Mudança de um objeto: matriz nova no mundo. */
  place: (changes: Map<string, T.Matrix4>) => void;
  shape: (mesh: Mesh) => void;
  /** Fim de uma ação; `keep` falso desfaz. */
  settle: (keep: boolean) => void;
  say: (text: string) => void;
  /** Corte com a faca: faces, um ponto e a direção do plano, na medida da malha. */
  cut: (faces: Set<number>, at: M.V3, n: M.V3) => void;
  /** A vista saiu da câmera do vídeo. */
  left: () => void;
}

export class Viewport {
  readonly root = document.createElement('div');
  readonly canvas = document.createElement('canvas');
  tool: Act | null = null;
  snap = false;
  /** Alcance da edição suave; 0 desliga. */
  soft = 0;
  shading: 'ready' | 'solid' | 'wire' = 'ready';
  throughCamera = false;
  private persp = new T.PerspectiveCamera(40, 1, 0.05, 500);
  private ortho = new T.OrthographicCamera(-1, 1, 1, -1, -500, 500);
  private camera: T.PerspectiveCamera | T.OrthographicCamera = this.persp;
  private orbit: OrbitControls;
  private gizmo: TransformControls;
  private handle = new T.Object3D();
  private guides = new T.Group();
  private over = new T.Group();
  private modal: Modal | null = null;
  private start: { pivot: T.Vector3; inverse: T.Matrix4; worlds: Map<string, T.Matrix4>; mesh: Mesh | null; space: T.Matrix4 } | null = null;
  private asked = 0;
  private at = new T.Vector2();
  private down: { x: number; y: number; box: boolean } | null = null;
  private band = document.createElement('div');
  private blade = document.createElement('div');
  /** Faca na mão: o começo do traço e se atravessa a peça. */
  private knife: { from: T.Vector2 | null; through: boolean } | null = null;
  private watcher: ResizeObserver;

  constructor(private stage: Stage3D, private hooks: ViewHooks) {
    this.canvas = stage.canvas as HTMLCanvasElement;
    this.canvas.tabIndex = 0;
    this.root.className = 'view3d';
    this.band.className = 'band'; this.band.hidden = true;
    this.blade.className = 'blade'; this.blade.hidden = true;
    this.root.append(this.canvas, this.band, this.blade);
    this.persp.position.set(5, 3.6, 7);
    this.orbit = new OrbitControls(this.persp, this.canvas);
    this.orbit.mouseButtons = { LEFT: T.MOUSE.ROTATE, MIDDLE: T.MOUSE.ROTATE, RIGHT: T.MOUSE.PAN };
    this.orbit.zoomToCursor = true;
    this.orbit.addEventListener('change', () => { this.syncOrtho(); this.ask(); });
    this.orbit.addEventListener('start', () => { if (this.throughCamera) { this.adoptEye(); this.hooks.left(); } });
    this.gizmo = new TransformControls(this.persp, this.canvas);
    this.gizmo.setSize(0.85);
    this.gizmo.addEventListener('change', () => this.ask());
    this.gizmo.addEventListener('dragging-changed', e => { this.orbit.enabled = !e.value; if (e.value) this.begin(); else if (this.start) { this.start = null; this.hooks.settle(true); this.refresh(); } });
    this.gizmo.addEventListener('objectChange', () => { if (this.start) { this.handle.updateMatrix(); this.apply(this.handle.matrix.clone().multiply(this.start.inverse)); } });
    this.guides.add(this.grid(), this.over);
    this.canvas.addEventListener('pointerdown', e => this.press(e), { capture: true });
    this.canvas.addEventListener('pointermove', e => this.hover(e));
    this.canvas.addEventListener('pointerup', e => this.release(e));
    this.canvas.oncontextmenu = e => e.preventDefault();
    this.watcher = new ResizeObserver(() => this.ask());
    this.watcher.observe(this.root);
  }

  dispose() { this.watcher.disconnect(); cancelAnimationFrame(this.asked); this.orbit.dispose(); this.gizmo.dispose(); this.wipe(); this.root.remove(); }
  get busy() { return !!this.modal || !!this.knife; }

  /** Redesenha no próximo quadro da tela. */
  ask() { this.asked ||= requestAnimationFrame(() => { this.asked = 0; this.draw(); }); }

  private get size() { const { clientWidth: width, clientHeight: height } = this.root; return { width: Math.max(2, width), height: Math.max(2, height) }; }
  /** Câmera em uso: a da bancada ou a do vídeo. */
  private get eye(): T.PerspectiveCamera | T.OrthographicCamera {
    if (!this.throughCamera) return this.camera;
    const { width, height } = this.size;
    return this.stage.eye(KEY, this.hooks.scene(), this.hooks.time(), this.hooks.duration(), width / height);
  }

  private draw() {
    const { width, height } = this.size, ratio = Math.min(2, devicePixelRatio);
    this.stage.gl.setPixelRatio(1);
    this.stage.resize(Math.round(width * ratio), Math.round(height * ratio));
    this.canvas.style.width = `${width}px`; this.canvas.style.height = `${height}px`;
    this.persp.aspect = width / height; this.persp.updateProjectionMatrix();
    this.syncOrtho();
    const scene = this.hooks.scene(), t = this.hooks.time();
    this.gizmo.camera = this.eye;
    this.stage.view(KEY, scene, t, this.hooks.duration(), this.eye, this.hooks.frameOf, this.guides, this.shading);
  }
  private syncOrtho() {
    const d = this.persp.position.distanceTo(this.orbit.target), { width, height } = this.size, h = Math.tan(this.persp.fov * Math.PI / 360) * d, w = h * width / height;
    Object.assign(this.ortho, { left: -w, right: w, top: h, bottom: -h });
    this.ortho.position.copy(this.persp.position); this.ortho.quaternion.copy(this.persp.quaternion);
    this.ortho.updateProjectionMatrix(); this.ortho.updateMatrixWorld();
  }

  // Vistas

  look(view: View) { const d = this.persp.position.distanceTo(this.orbit.target); this.throughCamera = false; this.persp.position.copy(this.orbit.target).addScaledVector(new T.Vector3(...VIEWS[view]), d).add(new T.Vector3(0, 0, view === 'top' || view === 'bottom' ? 1e-4 * d : 0)); this.orbit.update(); this.flat(true); }
  flat(on = this.camera === this.persp) { this.camera = on ? this.ortho : this.persp; this.ask(); }
  camView(on: boolean) { this.throughCamera = on; this.ask(); }
  /** Aproxima do que está escolhido, ou de tudo. */
  frame() {
    const ids = this.hooks.chosen(), scene = this.hooks.scene(), box = new T.Box3();
    scene.solids.forEach((s, i) => { if (!ids.length ? s.kind !== 'terrain' && s.kind !== 'ocean' && s.kind !== 'dust' : ids.includes(s.id)) { const o = this.stage.partsOf(KEY, i); if (o) box.expandByObject(o); box.expandByPoint(new T.Vector3().setFromMatrixPosition(this.stage.matrixOf(KEY, i, this.hooks.time()))); } });
    if (box.isEmpty()) return;
    const c = box.getCenter(new T.Vector3()), r = Math.min(40, Math.max(0.6, box.getSize(new T.Vector3()).length() / 2)), way = this.persp.position.clone().sub(this.orbit.target).normalize();
    this.throughCamera = false;
    this.orbit.target.copy(c); this.persp.position.copy(c).addScaledVector(way, r / Math.sin(this.persp.fov * Math.PI / 360) * 1.1);
    this.orbit.update(); this.ask();
  }
  /** Começa a girar de onde a câmera do vídeo está. */
  private adoptEye() { const e = this.eye as T.PerspectiveCamera, d = this.persp.position.distanceTo(this.orbit.target); this.throughCamera = false; this.persp.position.copy(e.position); this.orbit.target.copy(e.position).addScaledVector(e.getWorldDirection(new T.Vector3()), d); this.camera = this.persp; this.orbit.update(); }
  /** Posição e alvo da vista, para virar a câmera do vídeo. */
  stand() { return { at: this.persp.position.toArray(), to: this.orbit.target.toArray() }; }

  // Guias

  private grid() {
    const g = new T.Group(), fine = new T.GridHelper(40, 80, '#3a3f4a', '#2a2d35'), wide = new T.GridHelper(40, 8, '#4b5160', '#3c414d');
    for (const x of [fine, wide]) { x.position.y = -1.2; (x.material as T.Material).transparent = true; (x.material as T.Material).depthWrite = false; }
    (fine.material as T.Material).opacity = 0.5;
    const line = (a: [number, number, number], b: [number, number, number], color: string) => new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(...a), new T.Vector3(...b)]), new T.LineBasicMaterial({ color, transparent: true, opacity: 0.75 }));
    g.add(fine, wide, line([-20, -1.199, 0], [20, -1.199, 0], '#e0525e'), line([0, -1.199, -20], [0, -1.199, 20], '#4a8df0'));
    return g;
  }
  private wipe() { this.over.traverse(o => { const m = o as T.Mesh; if (m.geometry) m.geometry.dispose(); if (m.material) for (const x of [m.material].flat()) x.dispose(); }); this.over.clear(); }

  /** Refaz contornos, pontos e alça depois de qualquer mudança. */
  refresh() {
    const scene = this.hooks.scene(), t = this.hooks.time(), ids = this.hooks.chosen(), session = this.hooks.session();
    this.wipe();
    // A forma pode ter mudado: desenha antes de medir.
    this.stage.view(KEY, scene, t, this.hooks.duration(), this.eye, this.hooks.frameOf, this.guides, this.shading);
    scene.solids.forEach((s, i) => {
      const on = ids.includes(s.id), m = this.stage.matrixOf(KEY, i, t);
      if (s.hidden) return;
      const sign = s.kind === 'lamp' ? lampSign(s.lamp.kind, s.lamp.angle) : s.kind === 'empty' ? crossSign() : s.kind === 'path' ? pathSign(curveOf(s)) : s.body.kind === 'field' ? ringSign() : null;
      if (sign) { for (const x of sign) { (x.material as T.LineBasicMaterial).color.set(on ? CHOSEN : s.kind === 'lamp' ? '#ffe08a' : GUIDE); x.applyMatrix4(m); x.userData.sign = s.id; this.over.add(x); } }
      if (on && !session) {
        const parts = this.stage.partsOf(KEY, i);
        if (parts && !sign) { const box = new T.BoxHelper(parts, ids[ids.length - 1] === s.id ? CHOSEN : '#c98a1c'); (box.material as T.Material).depthTest = false; box.renderOrder = 5; this.over.add(box); }
      }
    });
    if (scene.camera.move === 'free' && !this.throughCamera) this.over.add(cameraSign(this.stage.eye(KEY, scene, t, this.hooks.duration(), this.hooks.aspect())));
    if (session) this.cage(session);
    this.hold();
    this.ask();
  }

  /** Pontos, arestas e faces da malha em edição. */
  private cage(s: MeshSession) {
    const m = this.space(), p = s.chosen(), at = (i: number) => new T.Vector3(...s.mesh.points[i]).applyMatrix4(m), lines: T.Vector3[] = [], lit: T.Vector3[] = [], line = s.mesh.faces.length === 0;
    if (line) s.mesh.points.slice(1).forEach((_, i) => lines.push(at(i), at(i + 1)));
    for (const key of M.edgesOf(s.mesh).keys()) { const [a, b] = M.ends(key), on = s.element === 'edge' ? s.edges.has(key) : p.has(a) && p.has(b); (on ? lit : lines).push(at(a), at(b)); }
    const strokes = (list: T.Vector3[], color: string, order: number) => { const x = new T.LineSegments(new T.BufferGeometry().setFromPoints(list), new T.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: order > 6 ? 1 : 0.55 })); x.renderOrder = order; this.over.add(x); };
    strokes(lines, '#0b0c10', 6); strokes(lit, CHOSEN, 7);
    if (s.element === 'point' || line) for (const [on, color, size] of [[false, '#0b0c10', 5], [true, LAST, 8]] as const) {
      const x = new T.Points(new T.BufferGeometry().setFromPoints(s.mesh.points.flatMap((_, i) => p.has(i) === on ? [at(i)] : [])), new T.PointsMaterial({ color, size: size * Math.min(2, devicePixelRatio), sizeAttenuation: false, depthTest: false, transparent: true }));
      x.renderOrder = 8; this.over.add(x);
    }
    const faces = [...s.region()];
    if (faces.length) {
      const { geometry } = drawn({ points: s.mesh.points, faces: faces.map(f => s.mesh.faces[f]) }, 0), x = new T.Mesh(geometry.applyMatrix4(m), new T.MeshBasicMaterial({ color: CHOSEN, transparent: true, opacity: 0.32, depthTest: false, side: T.DoubleSide }));
      x.renderOrder = 6; this.over.add(x);
    }
  }
  /** Espaço da malha em edição no mundo. */
  private space() {
    const scene = this.hooks.scene(), i = scene.solids.findIndex(s => s.id === this.hooks.chosen().at(-1)), s = scene.solids[i];
    const m = this.stage.matrixOf(KEY, i, this.hooks.time()).clone();
    return s && s.kind !== 'path' ? m.scale(new T.Vector3().setScalar(s.size)) : m;
  }

  // Alça e ações

  private pivotOf(): T.Vector3 | null {
    const session = this.hooks.session();
    if (session) { const p = [...session.chosen()]; return p.length ? new T.Vector3(...M.mean(p.map(i => session.mesh.points[i]))).applyMatrix4(this.space()) : null; }
    const scene = this.hooks.scene(), ids = this.hooks.chosen(), at = scene.solids.flatMap((s, i) => ids.includes(s.id) ? [new T.Vector3().setFromMatrixPosition(this.stage.matrixOf(KEY, i, this.hooks.time()))] : []);
    return at.length ? at.reduce((a, b) => a.add(b), new T.Vector3()).multiplyScalar(1 / at.length) : null;
  }
  private hold() {
    const pivot = this.tool && !this.modal ? this.pivotOf() : null, helper = this.gizmo.getHelper();
    if (!pivot || !this.tool) { this.gizmo.detach(); this.guides.remove(helper, this.handle); return; }
    if (this.start) return;
    this.handle.position.copy(pivot); this.handle.quaternion.identity(); this.handle.scale.setScalar(1); this.handle.updateMatrix();
    this.guides.add(this.handle, helper);
    this.gizmo.setMode(this.tool === 'move' ? 'translate' : this.tool === 'rotate' ? 'rotate' : 'scale');
    this.gizmo.setTranslationSnap(this.snap ? 0.25 : null); this.gizmo.setRotationSnap(this.snap ? Math.PI / 36 : null); this.gizmo.setScaleSnap(this.snap ? 0.1 : null);
    this.gizmo.attach(this.handle);
  }

  private begin() {
    const pivot = this.pivotOf();
    if (!pivot) return false;
    const scene = this.hooks.scene(), ids = this.hooks.chosen(), t = this.hooks.time(), session = this.hooks.session();
    this.handle.updateMatrix();
    this.start = { pivot, inverse: this.handle.matrix.clone().invert(), worlds: new Map(scene.solids.flatMap((s, i) => ids.includes(s.id) ? [[s.id, this.stage.matrixOf(KEY, i, t).clone()] as const] : [])), mesh: session?.mesh ?? null, space: session ? this.space() : new T.Matrix4() };
    return true;
  }
  private apply(change: T.Matrix4) {
    const { start } = this, session = this.hooks.session();
    if (!start) return;
    if (session && start.mesh) {
      const local = start.space.clone().invert().multiply(change).multiply(start.space), v = new T.Vector3(), put = (p: M.V3): M.V3 => { v.set(...p).applyMatrix4(local); return [v.x, v.y, v.z]; };
      session.mesh = start.mesh;
      if (this.soft > 0) session.moveSoft(start.mesh, put, this.soft); else session.move(put);
      this.hooks.shape(session.mesh);
    } else this.hooks.place(new Map([...start.worlds].map(([id, m]) => [id, change.clone().multiply(m)])));
    this.refresh();
  }

  /** Começa a mover, girar ou escalar com o ponteiro, sem apertar o botão. */
  run(act: Act) {
    if (this.busy) return;
    this.eye.updateMatrixWorld();
    if (!this.begin()) return;
    this.modal = new Modal(act, this.start!.pivot, this.eye, this.size, this.at);
    this.orbit.enabled = false;
    this.refresh();
    this.step();
  }
  private step() { if (!this.modal) return; const { matrix, label } = this.modal.matrix(this.snap); this.apply(matrix); this.hooks.say(label); }
  /** Tecla durante uma ação. Verdadeiro se foi usada. */
  key(e: KeyboardEvent): boolean {
    if (this.knife) return this.knifeKey(e);
    if (!this.modal) return false;
    if (e.key === 'Enter' || e.key === ' ') this.finish(true); else if (e.key === 'Escape') this.finish(false); else if (this.modal.key(e)) this.step();
    return true;
  }
  private finish(keep: boolean) {
    const session = this.hooks.session();
    if (!keep && this.start) { if (session && this.start.mesh) { session.mesh = this.start.mesh; this.hooks.shape(session.mesh); } else this.hooks.place(this.start.worlds); }
    this.modal = null; this.start = null; this.orbit.enabled = true;
    this.hooks.say(''); this.hooks.settle(keep); this.refresh();
  }

  // Faca

  /** Pega a faca: um clique começa o traço e o seguinte corta. */
  takeKnife() {
    if (this.busy || !this.hooks.session()) return;
    this.knife = { from: null, through: false };
    this.orbit.enabled = false; this.canvas.style.cursor = 'crosshair';
    this.tellKnife();
  }
  dropKnife() {
    if (!this.knife) return;
    this.knife = null; this.blade.hidden = true; this.orbit.enabled = true; this.canvas.style.cursor = '';
    this.hooks.say(''); this.refresh();
  }
  private tellKnife() { this.hooks.say(tr(this.knife!.through ? 'Faca: clique no começo e no fim. Atravessa a peça (Z muda). Shift alinha. Esc larga.' : 'Faca: clique no começo e no fim. Só o que está à vista (Z muda). Shift alinha. Esc larga.')); }
  private knifeKey(e: KeyboardEvent) {
    if (e.key === 'Escape' || e.key === 'Enter') this.dropKnife(); else if (e.key.toLowerCase() === 'z' && !e.ctrlKey && !e.metaKey) { this.knife!.through = !this.knife!.through; this.tellKnife(); }
    return true;
  }
  /** Fim do traço; com Shift, só em ângulos de 45 graus. */
  private tip(at: T.Vector2, straight: boolean) {
    const { from } = this.knife!;
    if (!straight || !from) return at.clone();
    const d = at.clone().sub(from), a = Math.round(d.angle() / (Math.PI / 4)) * Math.PI / 4;
    return from.clone().add(new T.Vector2(Math.cos(a), Math.sin(a)).multiplyScalar(d.length()));
  }
  private stroke(to: T.Vector2) {
    const { from } = this.knife!;
    this.blade.hidden = !from;
    if (from) Object.assign(this.blade.style, { left: `${from.x}px`, top: `${from.y}px`, width: `${from.distanceTo(to)}px`, transform: `rotate(${Math.atan2(to.y - from.y, to.x - from.x)}rad)` });
  }
  private cutTo(to: T.Vector2) {
    const session = this.hooks.session(), { from, through } = this.knife!;
    this.dropKnife();
    if (!session || !from || from.distanceTo(to) < 4) return;
    const m = this.space(), { eye } = this, { width, height } = this.size, ray = (p: T.Vector2) => { const r = new T.Raycaster(); r.setFromCamera(new T.Vector2(p.x / width * 2 - 1, 1 - p.y / height * 2), eye); return r; };
    const flat = session.mesh.points.map((p): V2 | null => { const q = this.onScreen(new T.Vector3(...p).applyMatrix4(m)); return q && [q.x, q.y]; }), a = ray(from).ray, b = ray(to).ray, inverse = m.clone().invert();
    // O plano passa pelos dois pontos da tela e segue para dentro da cena.
    const [p, q, deep] = [a.at(1, new T.Vector3()), b.at(1, new T.Vector3()), a.at(5, new T.Vector3())].map(v => v.applyMatrix4(inverse)), n = q.sub(p).cross(deep.sub(p));
    let faces = new Set(crossed(session.mesh, flat, [from.x, from.y], [to.x, to.y]));
    if (!through) faces = this.seen(session.mesh, m, from, to, faces, ray);
    this.hooks.cut(faces, [p.x, p.y, p.z], [n.x, n.y, n.z]);
  }
  /** Das faces dadas, as que aparecem ao longo do traço, sem nada na frente. */
  private seen(mesh: Mesh, m: T.Matrix4, from: T.Vector2, to: T.Vector2, faces: Set<number>, ray: (p: T.Vector2) => T.Raycaster) {
    const { geometry, owner } = drawn(mesh, 0), body = new T.Mesh(geometry.applyMatrix4(m), new T.MeshBasicMaterial({ side: T.DoubleSide })), found = new Set<number>(), steps = Math.min(400, Math.ceil(from.distanceTo(to) / 2));
    for (let i = 0; i <= steps; i++) { const hit = ray(from.clone().lerp(to, i / steps)).intersectObject(body)[0]; if (hit?.faceIndex != null && faces.has(owner[hit.faceIndex])) found.add(owner[hit.faceIndex]); }
    geometry.dispose(); body.material.dispose();
    return found;
  }

  // Ponteiro

  private place(e: PointerEvent) { const box = this.canvas.getBoundingClientRect(); return new T.Vector2(e.clientX - box.left, e.clientY - box.top); }
  private press(e: PointerEvent) {
    this.canvas.focus();
    if (this.modal) { e.stopImmediatePropagation(); this.finish(e.button === 0); return; }
    if (this.knife) { e.stopImmediatePropagation(); if (e.button !== 0) this.dropKnife(); else if (this.knife.from) this.cutTo(this.tip(this.place(e), e.shiftKey)); else this.knife.from = this.place(e); return; }
    if (e.button !== 0 || (this.gizmo.axis && this.gizmo.object)) return;
    this.down = { x: e.clientX, y: e.clientY, box: e.shiftKey };
    if (e.shiftKey) { this.orbit.enabled = false; this.canvas.setPointerCapture(e.pointerId); }
  }
  private hover(e: PointerEvent) {
    this.at.copy(this.place(e));
    if (this.modal) { this.modal.pointer(this.at); this.step(); return; }
    if (this.knife) { this.stroke(this.tip(this.at, e.shiftKey)); return; }
    if (this.down?.box && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 4) {
      const box = this.canvas.getBoundingClientRect(), [x, y] = [Math.min(e.clientX, this.down.x) - box.left, Math.min(e.clientY, this.down.y) - box.top];
      this.band.hidden = false;
      Object.assign(this.band.style, { left: `${x}px`, top: `${y}px`, width: `${Math.abs(e.clientX - this.down.x)}px`, height: `${Math.abs(e.clientY - this.down.y)}px` });
    }
  }
  private release(e: PointerEvent) {
    const { down } = this;
    this.down = null;
    if (!down || e.button !== 0) return;
    if (down.box) this.orbit.enabled = true;
    if (!this.band.hidden) { this.band.hidden = true; const box = this.canvas.getBoundingClientRect(); this.inside(new T.Box2().setFromPoints([new T.Vector2(down.x - box.left, down.y - box.top), this.place(e)])); return; }
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) this.click(this.place(e), e.shiftKey);
  }
  private onScreen(p: T.Vector3) { const v = p.clone().project(this.eye), { width, height } = this.size; return v.z > 1 ? null : new T.Vector2((v.x + 1) / 2 * width, (1 - v.y) / 2 * height); }

  /** Tudo dentro do retângulo. */
  private inside(box: T.Box2) {
    const session = this.hooks.session();
    if (session) {
      const m = this.space(), hit = new Set(session.mesh.points.flatMap((p, i) => { const q = this.onScreen(new T.Vector3(...p).applyMatrix4(m)); return q && box.containsPoint(q) ? [i] : []; }));
      session.take(new Set([...session.chosen(), ...hit]));
    } else this.hooks.scene().solids.forEach((s, i) => { const q = this.onScreen(new T.Vector3().setFromMatrixPosition(this.stage.matrixOf(KEY, i, this.hooks.time()))); if (q && box.containsPoint(q) && !s.hidden && !this.hooks.chosen().includes(s.id)) this.hooks.pick(s.id, true); });
    this.refresh();
  }

  private click(at: T.Vector2, add: boolean) {
    const session = this.hooks.session(), ray = new T.Raycaster(), { width, height } = this.size;
    ray.setFromCamera(new T.Vector2(at.x / width * 2 - 1, 1 - at.y / height * 2), this.eye);
    if (session) { this.element(session, at, ray, add); this.refresh(); return; }
    // Luzes e pontos de apoio não têm corpo: valem pela proximidade na tela.
    const scene = this.hooks.scene(), near = scene.solids.flatMap((s, i) => {
      if (s.hidden || s.kind !== 'lamp' && s.kind !== 'empty' && s.kind !== 'path') return [];
      const m = this.stage.matrixOf(KEY, i, this.hooks.time()), points = s.kind === 'path' ? curveOf(s)?.getSpacedPoints(60).map(p => p.applyMatrix4(m)) ?? [] : [new T.Vector3().setFromMatrixPosition(m)];
      return [{ id: s.id, d: Math.min(...points.map(p => this.onScreen(p)?.distanceTo(at) ?? Infinity)) }];
    }).filter(x => x.d < NEAR).sort((a, b) => a.d - b.d)[0];
    const hit = near ? null : this.stage.pick(KEY, ray);
    this.hooks.pick(near?.id ?? (hit ? scene.solids[hit.index].id : null), add);
  }
  private element(s: MeshSession, at: T.Vector2, ray: T.Raycaster, add: boolean) {
    const m = this.space(), screen = s.mesh.points.map(p => this.onScreen(new T.Vector3(...p).applyMatrix4(m))), eye = ray.ray.origin, far = (i: number) => new T.Vector3(...s.mesh.points[i]).applyMatrix4(m).distanceTo(eye);
    // Entre os que estão perto do ponteiro, vence o da frente.
    const best = <K>(list: { key: K; d: number; z: number }[]) => list.filter(x => x.d < NEAR).sort((a, b) => a.d + a.z * 1.5 - b.d - b.z * 1.5)[0]?.key;
    let item: number | string | undefined;
    if (s.element === 'point') item = best(screen.flatMap((q, i) => q ? [{ key: i, d: q.distanceTo(at), z: far(i) }] : []));
    else if (s.element === 'edge') item = best([...M.edgesOf(s.mesh).keys()].flatMap(key => { const [a, b] = M.ends(key), [p, q] = [screen[a], screen[b]]; if (!p || !q) return []; const v = q.clone().sub(p), k = T.MathUtils.clamp(at.clone().sub(p).dot(v) / (v.lengthSq() || 1), 0, 1); return [{ key, d: p.clone().addScaledVector(v, k).distanceTo(at), z: (far(a) + far(b)) / 2 }]; }));
    else {
      const { geometry, owner } = drawn(s.mesh, 0), body = new T.Mesh(geometry.applyMatrix4(m), new T.MeshBasicMaterial({ side: T.DoubleSide })), hit = ray.intersectObject(body)[0];
      if (hit?.faceIndex != null) item = owner[hit.faceIndex];
      geometry.dispose(); body.material.dispose();
    }
    if (item === undefined) { if (!add) s.clear(); } else s.toggle(item, add);
  }
}

// Sinais de objetos sem corpo

const strokes = (...points: number[][]) => [new T.LineSegments(new T.BufferGeometry().setFromPoints(points.map(p => new T.Vector3(...p))), new T.LineBasicMaterial({ depthTest: false, transparent: true }))];
const ring = (r: number, z: number, axis = 2) => Array.from({ length: 48 }, (_, i) => [i >> 1, (i >> 1) + (i & 1)]).map(([a, b], i) => { const w = (i & 1 ? b : a) / 24 * 2 * Math.PI, p = [Math.cos(w) * r, Math.sin(w) * r]; return axis === 2 ? [p[0], p[1], z] : axis === 1 ? [p[0], z, p[1]] : [z, p[0], p[1]]; });
const crossSign = () => strokes([-.3, 0, 0], [.3, 0, 0], [0, -.3, 0], [0, .3, 0], [0, 0, -.3], [0, 0, .3]);
const ringSign = () => strokes(...ring(1.1, 0, 1), ...ring(1.4, 0, 1));
const pathSign = (c: T.CatmullRomCurve3 | null) => { const p = c?.getPoints(120).map(v => v.toArray()) ?? []; return strokes(...p.slice(1).flatMap((q, i) => [p[i], q])); };
function lampSign(kind: string, angle: number) {
  const base = ring(0.16, 0), r = Math.tan(Math.min(80, angle) * Math.PI / 180) * 1.2;
  if (kind === 'spot') return strokes(...base, ...ring(r, 1.2), [0, 0, 0], [r, 0, 1.2], [0, 0, 0], [-r, 0, 1.2], [0, 0, 0], [0, r, 1.2], [0, 0, 0], [0, -r, 1.2]);
  if (kind === 'panel') return strokes([-.8, -.5, 0], [.8, -.5, 0], [.8, -.5, 0], [.8, .5, 0], [.8, .5, 0], [-.8, .5, 0], [-.8, .5, 0], [-.8, -.5, 0], [0, 0, 0], [0, 0, .7]);
  return strokes(...base, ...ring(0.16, 0, 1), ...(kind === 'sun' ? [[0, 0, 0], [0, 0, 1.4]] : ring(0.3, 0, 1)));
}
function cameraSign(camera: T.PerspectiveCamera) {
  const h = Math.tan(camera.fov * Math.PI / 360) * 0.9, w = h * camera.aspect, c = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => [x, y, -0.9]);
  const [line] = strokes(...c.flatMap((p, i) => [p, c[(i + 1) % 4], [0, 0, 0], p]), [-w * .4, h * 1.1, -.9], [0, h * 1.6, -.9], [0, h * 1.6, -.9], [w * .4, h * 1.1, -.9]);
  camera.updateMatrixWorld();
  (line.material as T.LineBasicMaterial).color.set('#e8e8ec');
  line.applyMatrix4(camera.matrixWorld);
  return line;
}
export const STAGE_KEY = KEY;
