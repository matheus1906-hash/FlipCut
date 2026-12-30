// Edição de malha: o que está escolhido e as operações sobre isso. Não conhece a tela.
import * as M from '../../core/mesh';
import type { Mesh, V3 } from '../../core/mesh';
import { bridge, outline, slice } from '../../core/mesh-cut';

export type Element = 'point' | 'edge' | 'face';

export class MeshSession {
  element: Element = 'point';
  points = new Set<number>();
  edges = new Set<string>();
  faces = new Set<number>();

  constructor(public mesh: Mesh) {}

  /** Troca a malha por outra, ao desfazer: a escolha só continua se ainda valer nela. */
  swap(mesh: Mesh) {
    this.mesh = mesh;
    const edges = this.edges.size ? M.edgesOf(mesh) : null;
    if ([...this.points].some(i => i >= mesh.points.length) || [...this.faces].some(i => i >= mesh.faces.length) || [...this.edges].some(k => !edges!.has(k))) this.clear();
  }
  /** Pontos que se movem com a escolha atual. */
  chosen(): Set<number> {
    if (this.element === 'point') return this.points;
    if (this.element === 'edge') return new Set([...this.edges].flatMap(M.ends));
    return new Set([...this.faces].flatMap(f => this.mesh.faces[f] ?? []));
  }
  /** Faces cercadas pela escolha, em qualquer modo. */
  region(): Set<number> {
    if (this.element === 'face') return this.faces;
    const p = this.chosen();
    return new Set(this.mesh.faces.flatMap((f, i) => f.every(x => p.has(x)) ? [i] : []));
  }
  get empty() { return !this.chosen().size; }
  clear() { this.points = new Set(); this.edges = new Set(); this.faces = new Set(); }

  setElement(to: Element) {
    const p = this.chosen(), faces = this.region();
    this.element = to;
    this.take(p, faces);
  }
  /** Escolhe a partir de pontos, no modo atual. */
  take(p: ReadonlySet<number>, faces?: ReadonlySet<number>) {
    this.clear();
    if (this.element === 'point') this.points = new Set(p);
    else if (this.element === 'edge') this.edges = new Set([...M.edgesOf(this.mesh).keys()].filter(k => M.ends(k).every(i => p.has(i))));
    else this.faces = new Set(faces ?? this.mesh.faces.flatMap((f, i) => f.every(x => p.has(x)) ? [i] : []));
  }
  all() { const every = this.chosen().size === this.mesh.points.length; if (every) this.clear(); else this.take(new Set(this.mesh.points.keys())); }
  invert() { const p = this.chosen(), f = this.region(); this.take(new Set([...this.mesh.points.keys()].filter(i => !p.has(i))), new Set([...this.mesh.faces.keys()].filter(i => !f.has(i)))); }
  toggle(item: number | string, add: boolean) {
    const set = (this.element === 'point' ? this.points : this.element === 'edge' ? this.edges : this.faces) as Set<number | string>, had = set.has(item);
    if (!add) this.clear();
    const now = (this.element === 'point' ? this.points : this.element === 'edge' ? this.edges : this.faces) as Set<number | string>;
    if (had && add) now.delete(item); else now.add(item);
  }
  /** Tudo que está ligado ao que foi escolhido. */
  linked() {
    const p = new Set(this.chosen()), near = new Map<number, number[]>();
    for (const f of this.mesh.faces) for (const a of f) near.set(a, [...near.get(a) ?? [], ...f]);
    for (const a of p) for (const b of near.get(a) ?? []) p.add(b);
    this.take(p);
  }
  grow(out: boolean) {
    const p = this.chosen(), edges = [...M.edgesOf(this.mesh).keys()].map(M.ends), next = new Set(p);
    for (const [a, b] of edges) if (p.has(a) !== p.has(b)) { if (out) next.add(a).add(b); else next.delete(p.has(a) ? a : b); }
    this.take(next);
  }
  /** Anel de arestas que passa pela escolhida, atravessando quadriláteros. */
  ring() {
    if (this.element !== 'edge') return;
    const edges = M.edgesOf(this.mesh), found = new Set(this.edges);
    for (const key of found) for (const f of edges.get(key) ?? []) {
      const q = this.mesh.faces[f], [a, b] = M.ends(key);
      if (q.length === 4) { const [c, d] = q.filter(p => p !== a && p !== b); found.add(M.edgeKey(c, d)); }
    }
    this.edges = found;
  }

  move(fn: (p: V3, i: number) => V3) { const p = this.chosen(); this.mesh = M.move(this.mesh, (q, i) => p.has(i) ? fn(q, i) : q); }
  /** Move também o que está por perto, cada vez menos com a distância. `from` é a malha antes do movimento. */
  moveSoft(from: Mesh, fn: (p: V3) => V3, reach: number) {
    const p = [...this.chosen()], limit = Math.max(1e-6, reach), chosen = new Set(p);
    this.mesh = M.move(from, (q, i) => {
      if (chosen.has(i)) return fn(q);
      const d = p.reduce((m, k) => Math.min(m, M.size(M.sub(from.points[k], q))), Infinity) / limit;
      return d >= 1 ? q : M.mix(q, fn(q), (1 - d * d) ** 2);
    });
  }

  // Operações: cada uma devolve se mudou algo.

  private set(mesh: Mesh, faces?: Iterable<number>) {
    const changed = mesh !== this.mesh;
    this.mesh = mesh;
    if (faces) { const f = new Set(faces), p = new Set([...f].flatMap(i => mesh.faces[i] ?? [])); this.take(p, f); } else this.clear();
    return changed;
  }
  extrude(distance = 0, apart = false) {
    const faces = this.region();
    if (faces.size) { const out = M.extrude(this.mesh, faces, distance, apart); return this.set(out.mesh, out.faces); }
    return false;
  }
  inset(width: number, raise = 0) { const f = this.region(); return f.size > 0 && this.set(M.inset(this.mesh, f, width, raise), [...f]); }
  /** Chanfra as arestas escolhidas; sem escolha, a peça inteira. */
  bevel(width: number) {
    const some = this.lines(), before = this.mesh.faces.length, mesh = M.bevel(this.mesh, width, this.empty ? undefined : some);
    if (mesh === this.mesh) return false;
    this.element = 'face';
    return this.set(mesh, Array.from({ length: mesh.faces.length - before }, (_, i) => before + i));
  }
  /** Arestas da escolha, em qualquer modo. */
  private lines(): Set<string> {
    if (this.element === 'edge') return this.edges;
    const p = this.chosen();
    return new Set([...M.edgesOf(this.mesh).keys()].filter(k => M.ends(k).every(i => p.has(i))));
  }
  /** Liga dois contornos. Faces escolhidas somem e o contorno delas vira a boca da ponte. */
  bridge() {
    const faces = this.region(), rest: Mesh = { points: this.mesh.points, faces: this.mesh.faces.filter((_, i) => !faces.has(i)) }, made = bridge(rest, faces.size ? outline(this.mesh, faces) : this.lines());
    if (!made) return false;
    const added = made.faces.length, mesh = M.clean(made.mesh);
    this.element = 'face';
    return this.set(mesh, Array.from({ length: added }, (_, i) => mesh.faces.length - added + i));
  }
  /** Corta as faces dadas pelo plano e deixa escolhida a linha do corte. */
  knife(faces: ReadonlySet<number>, at: V3, n: V3) {
    const { mesh, points } = slice(this.mesh, faces, at, n);
    if (!points.size) return false;
    this.mesh = mesh; this.element = 'edge';
    this.take(points);
    return true;
  }
  subdivide(smooth: boolean) { return this.set(M.subdivide(this.mesh, smooth)); }
  cut(at = 0.5) {
    const edge = this.element === 'edge' ? [...this.edges][0] : undefined;
    if (!edge) return false;
    const before = this.mesh.points.length, mesh = M.loopCut(this.mesh, edge, at);
    this.mesh = mesh;
    this.take(new Set([...mesh.points.keys()].filter(i => i >= before)));
    return mesh.points.length > before;
  }
  poke() { const f = this.region(); return f.size > 0 && this.set(M.poke(this.mesh, f)); }
  merge() { const p = this.chosen(); return p.size > 1 && this.set(M.mergePoints(this.mesh, p)); }
  relax() { this.mesh = M.relax(this.mesh, 0.5, 1, this.chosen()); return true; }
  flip() { const f = this.region(); this.mesh = { points: this.mesh.points, faces: this.mesh.faces.map((x, i) => f.has(i) ? [...x].reverse() : x) }; return f.size > 0; }
  outward() { return this.set(M.outward(this.mesh)); }
  weld() { return this.set(M.weld(this.mesh, 1e-3)); }
  /** Uma face com os pontos escolhidos, na ordem em que dão a volta; sem escolha, tampa todos os buracos. */
  fill() {
    const p = [...this.chosen()];
    if (p.length < 3) return this.set(M.fillHoles(this.mesh));
    const center = M.mean(p.map(i => this.mesh.points[i])), normal = M.unit(p.reduce<V3>((n, i, k) => M.add(n, M.cross(M.sub(this.mesh.points[i], center), M.sub(this.mesh.points[p[(k + 1) % p.length]], center))), [0, 0, 0]));
    const first = M.unit(M.sub(this.mesh.points[p[0]], center)), up = M.size(normal) ? normal : [0, 1, 0] as V3, side = M.cross(up, first);
    const angle = (i: number) => { const v = M.sub(this.mesh.points[i], center); return Math.atan2(M.dot(v, side), M.dot(v, first)); };
    const face = p.sort((a, b) => angle(a) - angle(b)), edges = M.edgesOf(this.mesh), taken = new Set(this.mesh.faces.flatMap(f => f.map((a, i) => `${a}>${f[(i + 1) % f.length]}`)));
    // O lado de fora é o que combina com a vizinha: arestas vizinhas correm em sentidos opostos.
    if (face.some((a, i) => edges.has(M.edgeKey(a, face[(i + 1) % face.length])) && taken.has(`${a}>${face[(i + 1) % face.length]}`))) face.reverse();
    return this.set({ points: this.mesh.points, faces: [...this.mesh.faces, face] }, [this.mesh.faces.length]);
  }
  duplicate() {
    const f = [...this.region()], map = new Map<number, number>(), points = [...this.mesh.points], start = this.mesh.faces.length;
    if (!f.length) return false;
    const faces = f.map(i => this.mesh.faces[i].map(p => { let at = map.get(p); if (at === undefined) { at = points.push([...this.mesh.points[p]]) - 1; map.set(p, at); } return at; }));
    return this.set({ points, faces: [...this.mesh.faces, ...faces] }, faces.map((_, i) => start + i));
  }
  remove() {
    if (this.empty) return false;
    if (this.element === 'face') return this.set(M.removeFaces(this.mesh, this.faces));
    if (this.element === 'point') return this.set(M.removePoints(this.mesh, this.points));
    return this.set(M.clean({ points: this.mesh.points, faces: this.mesh.faces.filter(f => !f.some((a, i) => this.edges.has(M.edgeKey(a, f[(i + 1) % f.length])))) }));
  }
}
