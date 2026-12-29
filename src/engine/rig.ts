// Onde cada objeto está em cada instante: keyframes, pais e regras. Não guarda nada do quadro anterior.
import * as T from 'three';
import { clouds } from '../core/noise';
import { ruleById, type Rule } from '../core/rules';
import { solidAt, type Scene3D, type Solid } from '../core/scene';

const RAD = Math.PI / 180;
/** Nestes arranjos a rotação gira o conjunto; nos outros, cada peça. */
const TURNS_TOGETHER = new Set<Solid['layout']>(['single', 'grid', 'ring', 'globe', 'helix']);
export const turnsTogether = (s: Solid) => TURNS_TOGETHER.has(s.layout);
interface Place { at: T.Vector3; turn: T.Quaternion; scale: T.Vector3 }
const split = (m: T.Matrix4): Place => { const x = { at: new T.Vector3(), turn: new T.Quaternion(), scale: new T.Vector3() }; m.decompose(x.at, x.turn, x.scale); return x; };
const LOOK = new T.Matrix4(), UP = new T.Vector3(0, 1, 0), FRONT = new T.Quaternion().setFromAxisAngle(UP, -Math.PI / 2);

export function curveOf(s: Solid): T.CatmullRomCurve3 | null {
  const points = s.mesh?.points ?? [];
  return points.length > 1 ? new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)), s.closed, 'centripetal') : null;
}

export class Rig {
  private index: Map<string, number>;
  private curves = new Map<number, T.CatmullRomCurve3 | null>();
  /** Posição vinda da física, quando houver. */
  moved: ((index: number, t: number) => T.Matrix4 | null) | null = null;

  constructor(readonly scene: Scene3D) { this.index = new Map(scene.solids.map((s, i) => [s.id, i])); }

  world(i: number, t: number, busy: readonly number[] = []): T.Matrix4 {
    const s = this.scene.solids[i], step = s.rules.find(r => r.on && r.type === 'steps');
    if (step) t = Math.floor(t * step.values[0] + 1e-6) / step.values[0];
    const fallen = this.moved?.(i, t);
    if (fallen) return fallen;
    const v = solidAt(s, t), k = v.size / s.size, turn = turnsTogether(s) ? new T.Euler(v.rx * RAD, v.ry * RAD, v.rz * RAD) : new T.Euler();
    let out = new T.Matrix4().compose(new T.Vector3(v.x, v.y, v.z), new T.Quaternion().setFromEuler(turn), s.layout === 'single' ? new T.Vector3(v.sx * k, v.sy * k, v.sz * k) : new T.Vector3(k, k, k));
    const inside = [...busy, i], parent = this.find(s.parent, inside);
    if (parent !== null) out = this.world(parent, t, inside).clone().multiply(out);
    if (!s.rules.some(r => r.on)) return out;
    const place = split(out);
    for (const r of s.rules) if (r.on) this.apply(r, place, t, inside);
    return out.compose(place.at, place.turn, place.scale);
  }

  private find(id: string, busy: readonly number[]): number | null { const i = id ? this.index.get(id) : undefined; return i === undefined || busy.includes(i) ? null : i; }

  /** Ponto do caminho no mundo. */
  private along(i: number, k: number, t: number, busy: readonly number[]) {
    if (!this.curves.has(i)) this.curves.set(i, curveOf(this.scene.solids[i]));
    const curve = this.curves.get(i);
    if (!curve) return null;
    const m = this.world(i, t, busy);
    return { at: curve.getPointAt(k).applyMatrix4(m), forward: curve.getTangentAt(k).transformDirection(m) };
  }

  private apply({ type, values: v, target }: Rule, p: Place, t: number, busy: readonly number[]) {
    const i = this.find(target, busy);
    if (ruleById(type)?.needs && i === null) return;
    const other = (time = t) => split(this.world(i!, time, busy)), pull = (way: number, a: number, b: number, c: number) => new T.Vector3(a, b, c).multiplyScalar(way);
    switch (type) {
      case 'aim': {
        const to = other().at;
        if (v[1] > 0.5) to.y = p.at.y;
        if (to.distanceToSquared(p.at) > 1e-9) p.turn.slerp(new T.Quaternion().setFromRotationMatrix(LOOK.lookAt(to, p.at, UP)), v[0]);
        break;
      }
      case 'path': {
        const raw = v[0] + v[1] * t, on = this.along(i!, v[3] > 0.5 ? raw - Math.floor(raw) : T.MathUtils.clamp(raw, 0, 1), t, busy);
        if (!on) break;
        p.at.copy(on.at);
        if (v[2] > 0.5) p.turn.premultiply(new T.Quaternion().setFromRotationMatrix(LOOK.lookAt(on.forward, new T.Vector3(), UP)).multiply(FRONT));
        break;
      }
      case 'copy-place': p.at.lerp(other().at.add(pull(1, v[1], v[2], v[3])), v[0]); break;
      case 'copy-turn': p.turn.slerp(other().turn, v[0]); break;
      case 'copy-size': p.scale.lerp(other().scale, v[0]); break;
      case 'distance': { const c = other().at, way = p.at.clone().sub(c), d = way.length(); if (d > 1e-6 && (v[1] < 0.5 || d > v[0])) p.at.copy(c).addScaledVector(way, v[0] / d); break; }
      case 'lag': p.at.copy(other(t - v[0]).at).add(pull(1, v[1], v[2], v[3])); break;
      case 'limit': p.at.clamp(new T.Vector3(Math.min(v[0], v[1]), Math.min(v[2], v[3]), Math.min(v[4], v[5])), new T.Vector3(Math.max(v[0], v[1]), Math.max(v[2], v[3]), Math.max(v[4], v[5]))); break;
      case 'spin': p.turn.multiply(new T.Quaternion().setFromEuler(new T.Euler(v[0] * RAD * t, v[1] * RAD * t, v[2] * RAD * t))); break;
      case 'shake': {
        const w = (k: number) => clouds(t * v[2], k * 7.3, v[3], 2) * 1.6;
        p.at.add(pull(v[0], w(1), w(2), w(3)));
        p.turn.multiply(new T.Quaternion().setFromEuler(new T.Euler(w(4) * v[1] * RAD, w(5) * v[1] * RAD, w(6) * v[1] * RAD)));
        break;
      }
      default: break;
    }
  }
}
