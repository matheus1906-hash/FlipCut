// Física calculada em passos fixos a partir do início do clipe: o mesmo instante dá sempre o mesmo resultado, em qualquer computador.
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import * as T from 'three';
import { cross, dot, edgesOf, ends, sub, type Mesh, type V3 } from '../core/mesh';
import type { Scene3D, Solid } from '../core/scene';

const RATE = 60, SUBSTEPS = 4, CLOTH_STEPS = 10;
const FLOOR = -1.2, SKIN = 0.02;
/** Panos maiores que isto deixam de ser simulados: a conta não terminaria a tempo. */
export const MAX_CLOTH = 6000;

/** Peça que participa da simulação. `at` diz onde a animação a coloca. */
export interface Actor { solid: Solid; index: number; mesh: Mesh; at: (t: number) => T.Matrix4 }
type Frame = Float32Array;

let engine: Promise<void> | null = null;
export const loadPhysics = () => engine ??= RAPIER.init();

interface Rigid { actor: Actor; body: RAPIER.RigidBody; scale: T.Vector3; free: boolean }
interface Soft { actor: Actor; now: Float32Array; speed: Float32Array; rest: Float32Array; /** Pares de pontos ligados, com o comprimento e a folga de cada ligação. */ pairs: Int32Array; ties: Float32Array; faces: number[][]; pinned: Uint8Array; /** Quanto cada ponto ainda pode andar sem chegar perto de um obstáculo. */ clear: Float32Array; turn: T.Quaternion }

export class Bake {
  private world: RAPIER.World;
  private rigid: Rigid[] = [];
  private soft: Soft[] = [];
  private frames: Frame[][] = [];
  private fields: Actor[];
  private place: Map<Actor, number>;

  constructor(private scene: Scene3D, actors: Actor[]) {
    this.world = new RAPIER.World({ x: 0, y: -scene.gravity, z: 0 });
    this.world.timestep = 1 / RATE / SUBSTEPS;
    if (scene.floor) this.world.createCollider(RAPIER.ColliderDesc.cuboid(500, 5, 500).setTranslation(0, FLOOR - 5, 0).setFriction(0.8).setRestitution(0.3));
    this.fields = actors.filter(a => a.solid.body.kind === 'field');
    for (const a of actors) {
      const { kind } = a.solid.body;
      if (kind === 'solid' || kind === 'fixed') this.addRigid(a); else if (kind === 'cloth' || kind === 'soft') this.addSoft(a);
    }
    this.place = new Map([...this.rigid.map(r => r.actor), ...this.soft.map(s => s.actor)].map((a, i) => [a, i]));
    this.frames.push(this.snapshot());
  }
  dispose() { this.world.free(); this.frames = []; }
  has(a: Actor) { return this.place.has(a); }

  private addRigid(actor: Actor) {
    const { kind, mass, bounce, grip } = actor.solid.body, p = pieces(actor.at(0)), free = kind === 'solid' && actor.solid.body.start <= 0;
    const body = this.world.createRigidBody((free ? RAPIER.RigidBodyDesc.dynamic() : RAPIER.RigidBodyDesc.kinematicPositionBased()).setTranslation(p.at.x, p.at.y, p.at.z).setRotation(p.turn));
    const points = Float32Array.from(actor.mesh.points.flatMap(q => [q[0] * p.scale.x, q[1] * p.scale.y, q[2] * p.scale.z]));
    const shape = kind === 'solid' ? RAPIER.ColliderDesc.convexHull(points) : RAPIER.ColliderDesc.trimesh(points, Uint32Array.from(actor.mesh.faces.flatMap(f => f.slice(2).flatMap((c, i) => [f[0], f[i + 1], c]))), RAPIER.TriMeshFlags.ORIENTED);
    if (!shape) return;
    this.world.createCollider(shape.setMass(mass).setRestitution(bounce).setFriction(grip), body);
    this.rigid.push({ actor, body, scale: p.scale, free });
  }

  private addSoft(actor: Actor) {
    const { mesh, solid } = actor, n = mesh.points.length, { pin, kind, stiff } = solid.body;
    if (n > MAX_CLOTH || !n) return;
    const now = placed(mesh, actor.at(0)), pinned = new Uint8Array(n), pairs: number[] = [], ties: number[] = [], faces = mesh.faces, edges = edgesOf(mesh);
    const range = (a: number) => mesh.points.reduce(([l, h], q) => [Math.min(l, q[a]), Math.max(h, q[a])], [Infinity, -Infinity]), up = range(1)[1] - range(1)[0] > 1e-3 ? 1 : 2, [low, high] = range(up), [left, right] = range(0);
    if (kind === 'cloth') mesh.points.forEach((q, i) => {
      const top = high - q[up] < (high - low) * 0.02 + 1e-6, side = Math.min(q[0] - left, right - q[0]) < (right - left) * 0.02 + 1e-6;
      if (pin === 'top' && top || pin === 'corners' && top && side || pin === 'left' && q[0] - left < (right - left) * 0.02 + 1e-6) pinned[i] = 1;
    });
    const link = (a: number, b: number, soft: number) => { pairs.push(a * 3, b * 3); ties.push(Math.hypot(now[a * 3] - now[b * 3], now[a * 3 + 1] - now[b * 3 + 1], now[a * 3 + 2] - now[b * 3 + 2]), soft); };
    for (const [key, list] of edges) {
      const [a, b] = ends(key);
      link(a, b, 0);
      // Liga os pontos opostos de faces vizinhas: é o que resiste à dobra.
      if (list.length === 2) { const far = list.map(f => faces[f].filter(p => p !== a && p !== b)); if (far[0].length && far[1].length) link(far[0][0], far[1][far[1].length - 1], 2e-3 * (1 - stiff) ** 2 + 1e-6); }
    }
    for (const f of faces) if (f.length === 4) { link(f[0], f[2], 1e-6); link(f[1], f[3], 1e-6); }
    this.soft.push({ actor, now, speed: new Float32Array(n * 3), rest: now.slice(), pairs: Int32Array.from(pairs), ties: Float32Array.from(ties), faces, pinned, clear: new Float32Array(n), turn: new T.Quaternion() });
  }

  private step() {
    const from = this.frames.length - 1, time = (from + 1) / RATE;
    for (const r of this.rigid) if (!r.free) {
      const { start, kind } = r.actor.solid.body;
      if (kind === 'solid' && time > start) { this.release(r, time); continue; }
      const p = pieces(r.actor.at(time));
      r.body.setNextKinematicTranslation(p.at); r.body.setNextKinematicRotation(p.turn);
    }
    // O alvo do corpo guiado vale para o passo inteiro; por isso ele é dividido só depois.
    const guided = this.rigid.filter(r => !r.free).map(r => ({ body: r.body, a: { ...r.body.translation() }, b: { ...r.body.nextTranslation() }, q: quaternion(r.body.rotation()), w: quaternion(r.body.nextRotation()) }));
    for (let i = 1; i <= SUBSTEPS; i++) {
      const k = i / SUBSTEPS;
      for (const g of guided) { g.body.setNextKinematicTranslation({ x: g.a.x + (g.b.x - g.a.x) * k, y: g.a.y + (g.b.y - g.a.y) * k, z: g.a.z + (g.b.z - g.a.z) * k }); g.body.setNextKinematicRotation(g.q.clone().slerp(g.w, k)); }
      for (const r of this.rigid) if (r.free) this.push(r, time);
      this.world.step();
    }
    for (const s of this.soft) this.bend(s, time);
    this.frames.push(this.snapshot());
  }

  /** Deixa de seguir a animação e passa a cair, com a velocidade que tinha. */
  private release(r: Rigid, time: number) {
    const a = pieces(r.actor.at(time - 2 / RATE)), b = pieces(r.actor.at(time - 1 / RATE)), v = b.at.clone().sub(a.at).multiplyScalar(RATE), q = b.turn.clone().multiply(a.turn.invert());
    const angle = 2 * Math.acos(Math.min(1, Math.abs(q.w))), axis = new T.Vector3(q.x, q.y, q.z).multiplyScalar(q.w < 0 ? -1 : 1).normalize();
    r.free = true;
    r.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    r.body.setLinvel(v, true); r.body.setAngvel(axis.multiplyScalar(angle * RATE), true);
  }

  private push(r: Rigid, time: number) {
    r.body.resetForces(false);
    const m = r.body.mass(), at = r.body.translation(), f = new T.Vector3(this.scene.wind * 0.25 * m, 0, 0);
    this.pull(new T.Vector3(at.x, at.y, at.z), time, f, m);
    if (f.lengthSq()) r.body.addForce(f, true);
  }
  private pull(at: T.Vector3, time: number, out: T.Vector3, mass: number) {
    for (const field of this.fields) { const way = pieces(field.at(time)).at.sub(at), d = way.lengthSq(); out.addScaledVector(way.normalize(), field.solid.body.pull * mass / (d + 0.5)); }
  }

  private bend(s: Soft, time: number) {
    const h = 1 / RATE / CLOTH_STEPS, { now, speed, pairs, ties, pinned } = s, n = now.length / 3, body = s.actor.solid.body, before = new Float32Array(now.length), anchor = placed(s.actor.mesh, s.actor.at(time)), waiting = time <= body.start, rush = this.fastest() * h;
    s.clear.fill(0); // os obstáculos já andaram: tudo é medido de novo no começo do quadro
    if (waiting) { now.set(anchor); return; }
    const last = now.slice(), drag = body.kind === 'cloth' ? 0.35 : 0.1, force = new T.Vector3(), here = new T.Vector3();
    for (let step = 1; step <= CLOTH_STEPS; step++) {
      before.set(now);
      if (this.scene.wind && body.kind === 'cloth') this.blow(s, time + step * h, h);
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        if (pinned[i]) { for (let a = 0; a < 3; a++) now[k + a] = last[k + a] + (anchor[k + a] - last[k + a]) * step / CLOTH_STEPS; continue; }
        speed[k + 1] -= this.scene.gravity * h;
        if (this.fields.length) { this.pull(here.set(now[k], now[k + 1], now[k + 2]), time, force.set(0, 0, 0), 1); speed[k] += force.x * h; speed[k + 1] += force.y * h; speed[k + 2] += force.z * h; }
        for (let a = 0; a < 3; a++) { speed[k + a] *= 1 - drag * h; now[k + a] += speed[k + a] * h; }
      }
      for (let l = 0; l < pairs.length; l += 2) {
        const a = pairs[l], b = pairs[l + 1], wa = pinned[a / 3] ? 0 : 1, wb = pinned[b / 3] ? 0 : 1, w = wa + wb;
        if (!w) continue;
        const x = now[a] - now[b], y = now[a + 1] - now[b + 1], z = now[a + 2] - now[b + 2], d = Math.sqrt(x * x + y * y + z * z) || 1e-9, k = (d - ties[l]) / d / (w + ties[l + 1] / (h * h));
        now[a] -= x * k * wa; now[a + 1] -= y * k * wa; now[a + 2] -= z * k * wa;
        now[b] += x * k * wb; now[b + 1] += y * k * wb; now[b + 2] += z * k * wb;
      }
      if (body.kind === 'soft') this.keepShape(s, 0.02 + body.stiff ** 2 * 0.25);
      this.keepOut(s, before, h, rush);
      for (let k = 0; k < now.length; k++) speed[k] = (now[k] - before[k]) / h;
    }
  }

  /** O vento empurra mais quem está de frente para ele, e vem em rajadas. */
  private blow({ now, speed, faces }: Soft, time: number, h: number) {
    const gust = this.scene.wind * (0.7 + 0.5 * Math.sin(time * 1.7) * Math.sin(time * 0.6 + 1)), at = (i: number): V3 => [now[i * 3], now[i * 3 + 1], now[i * 3 + 2]];
    for (const f of faces) {
      const a = at(f[0]), normal = cross(sub(at(f[1]), a), sub(at(f[2]), a)), area = Math.hypot(...normal);
      if (area < 1e-12) continue;
      const air: V3 = [gust, 0.15 * gust * Math.sin(time * 3 + a[0] * 2), 0.35 * gust * Math.sin(time * 2.3 + a[1] * 1.7 + a[0])], k = dot(air, normal) / area * h * 1.6 / area;
      for (const i of f) for (let c = 0; c < 3; c++) speed[i * 3 + c] += normal[c] * k;
    }
  }

  /** Puxa a gelatina de volta à forma original, girada do jeito que ela está agora. */
  private keepShape(s: Soft, power: number) {
    const { now, rest, turn } = s, n = now.length / 3, c = [0, 0, 0], r = [0, 0, 0], a = Array.from({ length: 9 }, () => 0);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { c[k] += now[i * 3 + k] / n; r[k] += rest[i * 3 + k] / n; }
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) a[j * 3 + k] += (now[i * 3 + k] - c[k]) * (rest[i * 3 + j] - r[j]);
    const column = (m: T.Matrix4, i: number) => new T.Vector3().setFromMatrixColumn(m, i);
    for (let pass = 0; pass < 4; pass++) {
      const m = new T.Matrix4().makeRotationFromQuaternion(turn), w = new T.Vector3();
      let total = 1e-9;
      for (let i = 0; i < 3; i++) { const x = column(m, i), y = new T.Vector3(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]); w.add(new T.Vector3().crossVectors(x, y)); total += x.dot(y); }
      w.multiplyScalar(1 / Math.abs(total));
      const angle = w.length();
      if (angle < 1e-7) break;
      turn.premultiply(new T.Quaternion().setFromAxisAngle(w.multiplyScalar(1 / angle), angle)).normalize();
    }
    const v = new T.Vector3();
    for (let i = 0; i < n; i++) { v.set(rest[i * 3] - r[0], rest[i * 3 + 1] - r[1], rest[i * 3 + 2] - r[2]).applyQuaternion(turn); now[i * 3] += (v.x + c[0] - now[i * 3]) * power; now[i * 3 + 1] += (v.y + c[1] - now[i * 3 + 1]) * power; now[i * 3 + 2] += (v.z + c[2] - now[i * 3 + 2]) * power; }
  }

  /** Velocidade do obstáculo mais rápido. */
  private fastest() { return this.rigid.reduce((m, { body }) => { const v = body.linvel(), w = body.angvel(); return Math.max(m, Math.hypot(v.x, v.y, v.z) + Math.hypot(w.x, w.y, w.z) * 3); }, 0); }

  private keepOut({ now, pinned, actor, clear }: Soft, before: Float32Array, h: number, rush: number) {
    const grip = Math.min(1, actor.solid.body.grip * 30 * h), solid = this.rigid.length > 0;
    for (let i = 0; i < pinned.length; i++) {
      if (pinned[i]) continue;
      const k = i * 3, p = { x: now[k], y: now[k + 1], z: now[k + 2] };
      let touched = false;
      if (this.scene.floor && p.y < FLOOR + SKIN) { p.y = FLOOR + SKIN; touched = true; }
      clear[i] -= Math.hypot(p.x - before[k], p.y - before[k + 1], p.z - before[k + 2]) + rush;
      const hit = solid && clear[i] <= SKIN ? this.world.projectPoint(p, true) : null;
      if (hit) {
        let [x, y, z] = [p.x - hit.point.x, p.y - hit.point.y, p.z - hit.point.z];
        const d = Math.hypot(x, y, z);
        clear[i] = hit.isInside ? 0 : d;
        if (hit.isInside || d < SKIN && d > 1e-9) {
          if (hit.isInside && d <= SKIN * 20) { x = -x; y = -y; z = -z; }
          const way = d > 1e-9 ? SKIN / d : 0;
          if (!hit.isInside || d <= SKIN * 20) { p.x = hit.point.x + x * way; p.y = hit.point.y + y * way; p.z = hit.point.z + z * way; touched = true; }
        }
      }
      if (touched) { p.x += (before[k] - p.x) * grip; p.z += (before[k + 2] - p.z) * grip; }
      now[k] = p.x; now[k + 1] = p.y; now[k + 2] = p.z;
    }
  }

  private snapshot(): Frame[] {
    return [...this.rigid.map(({ body }) => { const p = body.translation(), q = body.rotation(); return Float32Array.of(p.x, p.y, p.z, q.x, q.y, q.z, q.w); }), ...this.soft.map(s => s.now.slice())];
  }

  private pair(actor: Actor, t: number) {
    const i = this.place.get(actor)!, at = Math.max(0, t) * RATE, k = Math.floor(at);
    while (this.frames.length < k + 2) this.step();
    return { a: this.frames[k][i], b: this.frames[k + 1][i], k: at - k };
  }

  /** Posição de um corpo rígido em `t`. */
  matrix(actor: Actor, t: number): T.Matrix4 {
    const { a, b, k } = this.pair(actor, t), { scale } = this.rigid[this.place.get(actor)!], q = (f: Frame) => new T.Quaternion(f[3], f[4], f[5], f[6]);
    return new T.Matrix4().compose(new T.Vector3(a[0], a[1], a[2]).lerp(new T.Vector3(b[0], b[1], b[2]), k), q(a).slerp(q(b), k), scale);
  }
  /** Pontos de um pano em `t`, já no mundo; null se o objeto não é mole. */
  shape(actor: Actor, t: number): V3[] | null {
    if (this.place.get(actor)! < this.rigid.length) return null;
    const { a, b, k } = this.pair(actor, t);
    return Array.from({ length: a.length / 3 }, (_, i) => [0, 1, 2].map(c => a[i * 3 + c] + (b[i * 3 + c] - a[i * 3 + c]) * k) as V3);
  }
}

const quaternion = (q: { x: number; y: number; z: number; w: number }) => new T.Quaternion(q.x, q.y, q.z, q.w);
const pieces = (m: T.Matrix4) => { const out = { at: new T.Vector3(), turn: new T.Quaternion(), scale: new T.Vector3() }; m.decompose(out.at, out.turn, out.scale); return out; };
function placed(m: Mesh, at: T.Matrix4) { const out = new Float32Array(m.points.length * 3), v = new T.Vector3(); m.points.forEach((p, i) => v.set(...p).applyMatrix4(at).toArray(out, i * 3)); return out; }
export const hasPhysics = (s: Scene3D) => s.solids.some(x => !x.hidden && x.body.kind !== 'none' && x.body.kind !== 'field' && (x.body.kind !== 'fixed' || s.solids.some(y => y.body.kind === 'solid' || y.body.kind === 'cloth' || y.body.kind === 'soft')));
