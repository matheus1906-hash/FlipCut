// Faca e ponte: cortar faces por uma linha traçada na tela e ligar dois contornos.
import { add, cross, edgeKey, edgesOf, ends, mix, size, sub, type Mesh, type V3 } from './mesh';

export type V2 = readonly [number, number];
const TOUCH = 1e-6;
const turn = (a: V2, b: V2, c: V2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const meet = (a: V2, b: V2, c: V2, d: V2) => turn(a, b, c) * turn(a, b, d) <= 0 && turn(c, d, a) * turn(c, d, b) <= 0;
function within(shape: V2[], p: V2) {
  let inside = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) if (shape[i][1] > p[1] !== shape[j][1] > p[1] && p[0] < (shape[j][0] - shape[i][0]) * (p[1] - shape[i][1]) / (shape[j][1] - shape[i][1]) + shape[i][0]) inside = !inside;
  return inside;
}
/** Faces por onde passa o traço de `a` a `b`. `flat` é cada ponto na tela; null fica atrás da câmera. */
export function crossed(m: Mesh, flat: readonly (V2 | null)[], a: V2, b: V2): number[] {
  return m.faces.flatMap((face, f) => {
    const shape = face.map(p => flat[p]);
    if (shape.some(p => !p)) return [];
    const s = shape as V2[];
    return s.some((p, i) => meet(a, b, p, s[(i + 1) % s.length])) || within(s, a) ? [f] : [];
  });
}
/**
 * Divide as faces escolhidas pelo plano que passa em `at` com direção `n`. A face inteira é dividida: o corte nunca termina no meio dela.
 * As vizinhas ganham os mesmos pontos na aresta, e a malha continua fechada. Devolve os pontos do corte.
 */
export function slice(m: Mesh, chosen: ReadonlySet<number>, at: V3, n: V3): { mesh: Mesh; points: Set<number> } {
  const scale = size(n) || 1, side = m.points.map(p => { const d = sub(p, at), v = (d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) / scale; return Math.abs(v) < TOUCH ? 0 : v; });
  const points = [...m.points], cuts = new Map<string, number>(), used = new Set<number>();
  for (const f of chosen) m.faces[f].forEach((a, i, face) => {
    const b = face[(i + 1) % face.length], key = edgeKey(a, b);
    if (side[a] * side[b] < 0 && !cuts.has(key)) cuts.set(key, points.push(mix(m.points[a], m.points[b], side[a] / (side[a] - side[b]))) - 1);
  });
  const fresh = new Set(cuts.values()), faces: number[][] = [], extra: number[][] = [];
  m.faces.forEach((face, f) => {
    const whole = face.flatMap((a, i) => { const c = cuts.get(edgeKey(a, face[(i + 1) % face.length])); return c === undefined ? [a] : [a, c]; });
    let pieces = [whole];
    if (chosen.has(f)) {
      // Ao longo da linha do corte, as travessias vêm aos pares: entra na face, sai dela.
      const on = whole.filter(i => fresh.has(i) || side[i] === 0), way = cross(n, normalOf(m, face)), along = (i: number) => { const d = sub(points[i], points[on[0]]); return d[0] * way[0] + d[1] * way[1] + d[2] * way[2]; };
      const order = new Map(on.map(i => [i, along(i)]));
      on.sort((x, y) => order.get(x)! - order.get(y)!);
      for (let i = 0; i + 1 < on.length; i += on.length > 2 ? 2 : 1) pieces = pieces.flatMap(piece => split(piece, on[i], on[i + 1], used));
    }
    faces.push(pieces[0]); extra.push(...pieces.slice(1));
  });
  return used.size ? { mesh: { points, faces: [...faces, ...extra] }, points: used } : { mesh: m, points: used };
}
function normalOf(m: Mesh, face: number[]): V3 {
  let n: V3 = [0, 0, 0];
  for (let i = 1; i + 1 < face.length; i++) n = add(n, cross(sub(m.points[face[i]], m.points[face[0]]), sub(m.points[face[i + 1]], m.points[face[0]])));
  return n;
}
/** Divide um polígono em dois pela diagonal entre `a` e `b`; se eles já são vizinhos, não há o que dividir. */
function split(face: number[], a: number, b: number, used: Set<number>): number[][] {
  const [i, j] = [face.indexOf(a), face.indexOf(b)].sort((x, y) => x - y);
  if (i < 0 || j - i < 2 || i + face.length - j < 2) return [face];
  used.add(a).add(b);
  return [face.slice(i, j + 1), [...face.slice(j), ...face.slice(0, i + 1)]];
}

export interface Chain { points: number[]; closed: boolean }
/** Junta arestas soltas em linhas. Devolve null se alguma se ramifica. */
export function chains(edges: Iterable<string>): Chain[] | null {
  const near = new Map<number, number[]>(), out: Chain[] = [];
  for (const key of edges) { const [a, b] = ends(key); near.set(a, [...near.get(a) ?? [], b]); near.set(b, [...near.get(b) ?? [], a]); }
  if ([...near.values()].some(x => x.length > 2)) return null;
  const seen = new Set<number>(), walk = (start: number) => {
    const points = [start];
    seen.add(start);
    for (let p: number | undefined = start; (p = near.get(p!)!.find(q => !seen.has(q))) !== undefined;) { seen.add(p); points.push(p); }
    out.push({ points, closed: points.length > 2 && near.get(start)!.includes(points.at(-1)!) });
  };
  for (const [p, list] of near) if (list.length === 1 && !seen.has(p)) walk(p); // linhas abertas começam numa ponta
  for (const p of near.keys()) if (!seen.has(p)) walk(p);
  return out;
}
/** Contornos de um grupo de faces. */
export function outline(m: Mesh, faces: ReadonlySet<number>): Set<string> {
  return new Set([...edgesOf({ points: m.points, faces: [...faces].map(f => m.faces[f]) })].flatMap(([k, list]) => list.length === 1 ? [k] : []));
}
/** Liga duas linhas de arestas com faces novas. Contagens diferentes são completadas com triângulos. Devolve null se não houver exatamente duas linhas parecidas. */
export function bridge(m: Mesh, edges: ReadonlySet<string>): { mesh: Mesh; faces: number[] } | null {
  const lines = chains(edges);
  if (lines?.length !== 2 || lines[0].closed !== lines[1].closed) return null;
  const { closed } = lines[0], [a, b] = lines.map(l => l.points).sort((x, y) => y.length - x.length), at = (i: number) => m.points[i];
  // A linha menor é virada e girada até ficar o mais perto possível da maior.
  const turns = closed ? b.length : 1, pick = (list: number[], k: number) => list[Math.floor(k * list.length / a.length) % list.length];
  let best: number[] = b, least = Infinity;
  for (const way of [b, [...b].reverse()]) for (let r = 0; r < turns; r++) {
    const line = [...way.slice(r), ...way.slice(0, r)], far = a.reduce((sum, p, k) => sum + size(sub(at(p), at(pick(line, k)))) ** 2, 0);
    if (far < least - 1e-9) { least = far; best = line; }
  }
  const n = closed ? a.length : a.length - 1, k = closed ? best.length : best.length - 1, faces: number[][] = [];
  for (let i = 0, j = 0; i < n || j < k;) {
    const [p, q, r, s] = [a[i % a.length], a[(i + 1) % a.length], best[(j + 1) % best.length], best[j % best.length]], x = (i + 1) / n, y = (j + 1) / k;
    if (Math.abs(x - y) < 1e-9) { faces.push([p, q, r, s]); i++; j++; } else if (x < y) { faces.push([p, q, s]); i++; } else { faces.push([p, r, s]); j++; }
  }
  // As vizinhas percorrem a mesma aresta no sentido contrário: se a primeira que houver corre igual, vira tudo.
  const taken = new Set(m.faces.flatMap(f => f.map((x, i) => `${x}>${f[(i + 1) % f.length]}`)));
  if (faces.some(f => f.some((x, i) => edges.has(edgeKey(x, f[(i + 1) % f.length])) && taken.has(`${x}>${f[(i + 1) % f.length]}`)))) for (const f of faces) f.reverse();
  return { mesh: { points: m.points, faces: [...m.faces, ...faces] }, faces: faces.map((_, i) => m.faces.length + i) };
}
