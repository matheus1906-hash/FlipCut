// Mover, girar e escalar com o teclado, como no Blender: a tecla começa, X/Y/Z prende no eixo, números dão a medida exata.
import * as T from 'three';

export type Act = 'move' | 'rotate' | 'scale';
const AXES = [new T.Vector3(1, 0, 0), new T.Vector3(0, 1, 0), new T.Vector3(0, 0, 1)];
const UNITS: Record<Act, string> = { move: 'm', rotate: '°', scale: '×' };

export class Modal {
  /** Eixo escolhido; com `flat`, o plano sem ele. */
  axis: number | null = null;
  flat = false;
  typed = '';
  private at = new T.Vector2();
  private from: T.Vector2;
  private spun = 0;

  constructor(readonly act: Act, private pivot: T.Vector3, private camera: T.Camera, private box: { width: number; height: number }, start: T.Vector2) { this.from = start.clone(); this.at.copy(start); }

  pointer(at: T.Vector2) {
    const c = this.screen(), angle = (p: T.Vector2) => Math.atan2(-(p.y - c.y), p.x - c.x);
    let turn = angle(at) - angle(this.at);
    if (turn > Math.PI) turn -= 2 * Math.PI; if (turn < -Math.PI) turn += 2 * Math.PI;
    this.spun += turn;
    this.at.copy(at);
  }
  /** Devolve verdadeiro se a tecla era para esta ação. */
  key(e: KeyboardEvent): boolean {
    const k = e.key.toLowerCase(), i = ['x', 'y', 'z'].indexOf(k);
    if (i >= 0) { const same = this.axis === i && this.flat === e.shiftKey; this.axis = same ? null : i; this.flat = !same && e.shiftKey; return true; }
    if (/^[\d.,]$/.test(k)) { this.typed += k === ',' ? '.' : k; return true; }
    if (k === '-') { this.typed = this.typed.startsWith('-') ? this.typed.slice(1) : `-${this.typed}`; return true; }
    if (k === 'backspace') { this.typed = this.typed.slice(0, -1); return true; }
    return false;
  }
  private get number() { const v = Number(this.typed); return this.typed && this.typed !== '-' && Number.isFinite(v) ? v : null; }
  private screen(p = this.pivot) { const v = p.clone().project(this.camera); return new T.Vector2((v.x + 1) / 2 * this.box.width, (1 - v.y) / 2 * this.box.height); }
  private ray(p: T.Vector2) { const r = new T.Raycaster(); r.setFromCamera(new T.Vector2(p.x / this.box.width * 2 - 1, 1 - p.y / this.box.height * 2), this.camera as T.PerspectiveCamera); return r.ray; }
  private front() { return this.camera.getWorldDirection(new T.Vector3()); }

  /** Mudança desde o começo, no mundo. `snap` arredonda a medida. */
  matrix(snap: boolean): { matrix: T.Matrix4; label: string } {
    const n = this.number, out = new T.Matrix4(), around = (m: T.Matrix4) => new T.Matrix4().makeTranslation(this.pivot).multiply(m).multiply(new T.Matrix4().makeTranslation(this.pivot.clone().negate())), name = this.axis === null ? '' : this.flat ? ` ${'XYZ'.replace('XYZ'[this.axis], '')}` : ` ${'XYZ'[this.axis]}`;
    const round = (v: number, step: number) => snap ? Math.round(v / step) * step : v;
    if (this.act === 'move') {
      let d = new T.Vector3();
      if (n !== null) d = this.flat ? new T.Vector3(n, n, n).sub(AXES[this.axis!].clone().multiplyScalar(n)) : AXES[this.axis ?? 0].clone().multiplyScalar(n);
      else {
        const plane = new T.Plane().setFromNormalAndCoplanarPoint(this.flat ? AXES[this.axis!] : this.axis === null ? this.front() : this.facing(AXES[this.axis]), this.pivot), a = this.ray(this.from).intersectPlane(plane, new T.Vector3()), b = this.ray(this.at).intersectPlane(plane, new T.Vector3());
        if (a && b) d = b.sub(a);
        if (this.axis !== null && !this.flat) d = AXES[this.axis].clone().multiplyScalar(d.dot(AXES[this.axis]));
        d.set(round(d.x, 0.25), round(d.y, 0.25), round(d.z, 0.25));
      }
      return { matrix: out.makeTranslation(d), label: `${d.toArray().map(v => v.toFixed(3)).join('  ')}${name}` };
    }
    if (this.act === 'rotate') {
      const axis = this.axis === null ? this.front().negate() : AXES[this.axis], way = this.axis !== null && axis.dot(this.front()) > 0 ? -1 : 1, angle = n !== null ? n : round(this.spun * 180 / Math.PI * way, 5);
      return { matrix: around(out.makeRotationAxis(axis, angle * Math.PI / 180)), label: `${angle.toFixed(1)}${UNITS.rotate}${name}` };
    }
    const c = this.screen(), k = n !== null ? n : round(this.at.distanceTo(c) / Math.max(8, this.from.distanceTo(c)), 0.1), s = [0, 1, 2].map(i => this.axis === null || (i === this.axis) !== this.flat ? k : 1);
    return { matrix: around(out.makeScale(s[0], s[1], s[2])), label: `${UNITS.scale}${k.toFixed(3)}${name}` };
  }
  /** Plano que contém o eixo e está mais de frente para quem olha. */
  private facing(axis: T.Vector3) { const f = this.front(), n = f.sub(axis.clone().multiplyScalar(f.dot(axis))); return n.lengthSq() < 1e-6 ? AXES[(AXES.indexOf(axis) + 1) % 3].clone() : n.normalize(); }
}
