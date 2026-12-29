// Ponte entre as malhas de polígonos (core/mesh.ts) e a placa de vídeo.
import * as T from 'three';
import { ADDITION, Brush, Evaluator, INTERSECTION, SUBTRACTION } from 'three-bvh-csg';
import * as M from '../core/mesh';
import type { Mesh, V3 } from '../core/mesh';
import { MAX_POINTS, modifierById, modifierValues, type Modifier } from '../core/modifiers';

/** Malha pronta para desenhar. `owner` diz de qual face veio cada triângulo. */
export interface Drawn { geometry: T.BufferGeometry; owner: Uint32Array }

/** `rest`: a forma antes de mexer, para a foto acompanhar um pano que se dobra. */
export function drawn(m: Mesh, smooth: number, rest: Mesh = m): Drawn {
  const normals = m.faces.map(f => M.faceNormal(m, f)), areas = m.faces.map(f => M.areaNormal(m, f)), around: number[][] = m.points.map(() => []);
  m.faces.forEach((f, i) => { for (const p of f) around[p].push(i); });
  const count = m.faces.reduce((n, f) => n + f.length - 2, 0) * 3, limit = Math.cos(smooth * Math.PI / 180);
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), uv = new Float32Array(count * 2), owner = new Uint32Array(count / 3);
  const low = [0, 1, 2].map(a => rest.points.reduce((v, q) => Math.min(v, q[a]), Infinity)), wide = [0, 1, 2].map(a => rest.points.reduce((v, q) => Math.max(v, q[a]), -Infinity) - low[a] || 1), spot = (q: V3, a: number) => (q[a] - low[a]) / wide[a];
  let at = 0;
  m.faces.forEach((face, f) => {
    const n = normals[f], corner = new Map<number, V3>();
    for (const p of face) {
      if (smooth <= 0 || corner.has(p)) continue;
      let sum: V3 = [0, 0, 0];
      for (const g of around[p]) if (g === f || M.dot(normals[g], n) >= limit) sum = M.add(sum, areas[g]);
      corner.set(p, M.unit(sum));
    }
    // A foto entra pelo lado para onde a face está virada, como em uma projeção de caixa.
    const r = rest === m ? n : M.faceNormal(rest, face), main = Math.abs(r[0]) > Math.abs(r[1]) && Math.abs(r[0]) > Math.abs(r[2]) ? 0 : Math.abs(r[1]) > Math.abs(r[2]) ? 1 : 2, back = r[main] < 0;
    for (const tri of M.triangulate(m, face)) {
      owner[at / 3] = f;
      for (const p of tri) {
        const q = m.points[p], w = corner.get(p) ?? n, o = rest.points[p], x = spot(o, 0), y = spot(o, 1), z = spot(o, 2);
        position.set(q, at * 3); normal.set(w, at * 3);
        // A imagem chega com o topo primeiro, então a altura entra invertida.
        uv.set(main === 0 ? [back ? z : 1 - z, 1 - y] : main === 1 ? [x, back ? 1 - z : z] : [back ? 1 - x : x, 1 - y], at * 2);
        at++;
      }
    }
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
  return { geometry, owner };
}

/** Lê uma geometria de triângulos e junta os pares que formam quadriláteros, para poder modelar por cima. */
export function meshFrom(geometry: T.BufferGeometry, matrix?: T.Matrix4): Mesh {
  const at = geometry.getAttribute('position'), index = geometry.getIndex(), v = new T.Vector3(), count = index?.count ?? at.count, points: V3[] = [], faces: number[][] = [];
  for (let i = 0; i < at.count; i++) { v.fromBufferAttribute(at, i); if (matrix) v.applyMatrix4(matrix); points.push([v.x, v.y, v.z]); }
  for (let i = 0; i + 2 < count; i += 3) faces.push([0, 1, 2].map(k => index ? index.getX(i + k) : i + k));
  return quads(M.clean(M.weld({ points, faces }, 1e-5)));
}
/** Une pares de triângulos vizinhos quase no mesmo plano, dos mais parecidos com um retângulo aos menos. */
export function quads(m: Mesh): Mesh {
  const normals = m.faces.map(f => M.faceNormal(m, f)), pairs: { score: number; f: number; g: number; quad: number[] }[] = [];
  for (const [key, list] of M.edgesOf(m)) {
    if (list.length !== 2 || m.faces[list[0]].length !== 3 || m.faces[list[1]].length !== 3) continue;
    const [f, g] = list, flat = M.dot(normals[f], normals[g]);
    if (flat < 0.94) continue;
    const [a, b] = M.ends(key), face = m.faces[f], far = m.faces[g].find(p => p !== a && p !== b)!, i = face.findIndex(p => p !== a && p !== b), quad = [face[i], face[(i + 1) % 3], far, face[(i + 2) % 3]];
    const corners = quad.map((p, k) => { const u = M.unit(M.sub(m.points[quad[(k + 1) % 4]], m.points[p])), w = M.unit(M.sub(m.points[quad[(k + 3) % 4]], m.points[p])); return Math.abs(M.dot(u, w)); });
    if (Math.max(...corners) < 0.8) pairs.push({ score: Math.max(...corners) - flat, f, g, quad });
  }
  const used = new Set<number>(), out: number[][] = [];
  for (const { f, g, quad } of pairs.sort((x, y) => x.score - y.score)) if (!used.has(f) && !used.has(g)) { used.add(f).add(g); out.push(quad); }
  return { points: m.points, faces: [...out, ...m.faces.filter((_, i) => !used.has(i))] };
}

const scissors = new Evaluator();
scissors.useGroups = false;
scissors.attributes = ['position', 'normal'];
const OPERATIONS = [SUBTRACTION, ADDITION, INTERSECTION];
/** Soma, corte ou interseção de dois sólidos fechados. */
export function combine(a: Mesh, b: Mesh, operation: number): Mesh {
  if (!a.faces.length || !b.faces.length) return a;
  const brush = (m: Mesh) => { const { geometry } = drawn(m, 0); geometry.deleteAttribute('uv'); const x = new Brush(geometry); x.updateMatrixWorld(); return x; };
  const [x, y] = [brush(a), brush(b)], out = scissors.evaluate(x, y, OPERATIONS[operation] ?? SUBTRACTION);
  const mesh = meshFrom(out.geometry);
  for (const g of [x.geometry, y.geometry, out.geometry]) g.dispose();
  return mesh;
}

/** Aplica a pilha, na ordem. `other` devolve a malha do alvo já no espaço deste objeto. */
export function modified(m: Mesh, list: Modifier[], t: number, other: (id: string) => Mesh | null): Mesh {
  for (const x of list) {
    const type = x.on && modifierById(x.type);
    if (!type || m.points.length > MAX_POINTS) continue;
    const values = modifierValues(x, t), target = type.needs ? other(x.target) : null;
    m = x.type === 'boolean' ? (target ? combine(m, target, Math.round(values[0])) : m) : type.apply(m, values, { t, other: target });
  }
  return m;
}
