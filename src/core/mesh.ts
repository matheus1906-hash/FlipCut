// Malha de polígonos: pontos e faces de qualquer número de lados. As operações devolvem malhas novas e não mudam a original.
// Os resultados são conferidos com os do Blender em tests/core/mesh.test.ts.

export type V3 = [number, number, number];
export interface Mesh { points: V3[]; faces: number[][] }

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const size = (a: V3) => Math.hypot(...a);
export const unit = (a: V3): V3 => { const n = size(a); return n > 1e-12 ? mul(a, 1 / n) : [0, 0, 0]; };
export const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const mean = (list: V3[]): V3 => mul(list.reduce(add, [0, 0, 0]), 1 / Math.max(1, list.length));

export const edgeKey = (a: number, b: number) => a < b ? `${a}_${b}` : `${b}_${a}`;
export const ends = (key: string) => key.split('_').map(Number) as [number, number];
const loop = (face: number[]) => face.map((a, i) => [a, face[(i + 1) % face.length]] as [number, number]);
/** Faces de cada aresta. */
export function edgesOf(m: Mesh): Map<string, number[]> {
  const edges = new Map<string, number[]>();
  m.faces.forEach((face, f) => { for (const [a, b] of loop(face)) { const k = edgeKey(a, b), list = edges.get(k); if (list) list.push(f); else edges.set(k, [f]); } });
  return edges;
}
/** Direção da face pelo método de Newell: vale também para polígonos que não são planos. O tamanho é o dobro da área. */
export function areaNormal(m: Mesh, face: number[]): V3 {
  const n: V3 = [0, 0, 0];
  for (const [i, j] of loop(face)) {
    const a = m.points[i], b = m.points[j];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
}
export const faceNormal = (m: Mesh, face: number[]) => unit(areaNormal(m, face));
export const faceCenter = (m: Mesh, face: number[]) => mean(face.map(i => m.points[i]));
/** Ângulo da face em cada um dos seus cantos. */
function cornerAngle(m: Mesh, face: number[], i: number) {
  const p = m.points[face[i]], a = unit(sub(m.points[face[(i + face.length - 1) % face.length]], p)), b = unit(sub(m.points[face[(i + 1) % face.length]], p));
  return Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
}
/** Direção de cada ponto: média das faces, pesada pelo ângulo. */
export function pointNormals(m: Mesh): V3[] {
  const out: V3[] = m.points.map(() => [0, 0, 0]);
  for (const face of m.faces) { const n = faceNormal(m, face); face.forEach((p, i) => { out[p] = add(out[p], mul(n, cornerAngle(m, face, i))); }); }
  return out.map(unit);
}
export const clone = (m: Mesh): Mesh => ({ points: m.points.map(p => [...p] as V3), faces: m.faces.map(f => [...f]) });
export const join = (...list: Mesh[]): Mesh => {
  const out: Mesh = { points: [], faces: [] };
  for (const m of list) { const at = out.points.length; for (const p of m.points) out.points.push([...p]); for (const f of m.faces) out.faces.push(f.map(i => i + at)); }
  return out;
};
export const move = (m: Mesh, fn: (p: V3, i: number) => V3): Mesh => ({ points: m.points.map(fn), faces: m.faces });
export const flip = (m: Mesh): Mesh => ({ points: m.points, faces: m.faces.map(f => [...f].reverse()) });
/** Joga fora pontos que nenhuma face usa. */
export function clean(m: Mesh): Mesh {
  const place = new Map<number, number>(), points: V3[] = [];
  const faces = m.faces.filter(f => f.length > 2).map(f => f.map(i => { let at = place.get(i); if (at === undefined) { at = points.push(m.points[i]) - 1; place.set(i, at); } return at; }));
  return { points, faces };
}
/** Une pontos a menos de `reach` um do outro. */
export function weld(m: Mesh, reach = 1e-4): Mesh {
  const cells = new Map<string, number[]>(), points: V3[] = [], step = Math.max(reach, 1e-9) * 2;
  const map = m.points.map(p => {
    const c = p.map(v => Math.floor(v / step));
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const i of cells.get(`${c[0] + x},${c[1] + y},${c[2] + z}`) ?? []) if (size(sub(points[i], p)) <= reach) return i;
    const i = points.push(p) - 1, key = c.join(), cell = cells.get(key);
    if (cell) cell.push(i); else cells.set(key, [i]);
    return i;
  });
  return { points, faces: m.faces.map(f => f.map(i => map[i]).filter((v, i, all) => v !== all[(i + 1) % all.length])).filter(f => f.length > 2) };
}
/** Vira para fora as faces de cada pedaço fechado. */
export function outward(m: Mesh): Mesh {
  const edges = edgesOf(m), faces = m.faces.map(f => [...f]), seen = new Set<number>();
  for (let start = 0; start < faces.length; start++) {
    if (seen.has(start)) continue;
    const island = [start];
    seen.add(start);
    for (const f of island) for (const [a, b] of loop(faces[f])) for (const g of edges.get(edgeKey(a, b))!) if (!seen.has(g)) {
      seen.add(g); island.push(g);
      if (loop(faces[g]).some(([c, d]) => c === a && d === b)) faces[g].reverse(); // vizinhas percorrem a mesma aresta em sentidos opostos
    }
    const volume = island.reduce((sum, f) => sum + dot(areaNormal({ points: m.points, faces }, faces[f]), faceCenter(m, faces[f])), 0);
    if (volume < 0) for (const f of island) faces[f].reverse();
  }
  return { points: m.points, faces };
}

// Formas básicas

export function cube(w = 1, h = 1, d = 1): Mesh {
  const p = (x: number, y: number, z: number): V3 => [x * w / 2, y * h / 2, z * d / 2];
  return { points: [p(-1, -1, -1), p(1, -1, -1), p(1, 1, -1), p(-1, 1, -1), p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)], faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [1, 2, 6, 5], [0, 4, 7, 3]] };
}
export function grid(columns = 10, rows = columns, w = 1, h = w): Mesh {
  const points: V3[] = [], faces: number[][] = [], at = (x: number, y: number) => y * (columns + 1) + x;
  for (let y = 0; y <= rows; y++) for (let x = 0; x <= columns; x++) points.push([(x / columns - 0.5) * w, (y / rows - 0.5) * h, 0]);
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) faces.push([at(x, y), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)]);
  return { points, faces };
}
/** Gira um perfil (raio, altura) em torno do eixo vertical; raio zero vira uma ponta só. */
export function lathe(profile: [number, number][], turns = 32): Mesh {
  const points: V3[] = [], faces: number[][] = [];
  const rings = profile.map(([r, y]) => Array.from({ length: Math.abs(r) < 1e-9 ? 1 : turns }, (_, i) => { const a = i / turns * 2 * Math.PI; return points.push([Math.sin(a) * r, y, Math.cos(a) * r]) - 1; }));
  for (let k = 1; k < rings.length; k++) for (let i = 0; i < turns; i++) {
    const pick = (ring: number[], n: number) => ring[n % ring.length], face = [pick(rings[k - 1], i), pick(rings[k - 1], i + 1), pick(rings[k], i + 1), pick(rings[k], i)];
    const sides = face.filter((v, n) => v !== face[(n + 1) % 4]);
    if (sides.length > 2) faces.push(sides);
  }
  return { points, faces };
}
export function cylinder(r = 0.5, h = 1, sides = 32, top = r): Mesh {
  const m = lathe([[r, -h / 2], [top, h / 2]], sides);
  m.faces.push(Array.from({ length: sides }, (_, i) => sides - 1 - i));
  if (top) m.faces.push(Array.from({ length: sides }, (_, i) => sides + i));
  return m;
}
export const uvSphere = (r = 0.5, sides = 32, rows = 16): Mesh => lathe(Array.from({ length: rows + 1 }, (_, i) => { const a = i / rows * Math.PI; return [i === 0 || i === rows ? 0 : Math.sin(a) * r, -Math.cos(a) * r]; }), sides);
export function icosphere(r = 0.5, times = 2): Mesh {
  const t = (1 + Math.sqrt(5)) / 2;
  let m: Mesh = { points: [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]],
    faces: [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]] };
  for (let i = 0; i < times; i++) m = splitTriangles(m);
  return move(m, p => mul(unit(p), r));
}
function splitTriangles(m: Mesh): Mesh {
  const points = [...m.points], middles = new Map<string, number>();
  const middle = (a: number, b: number) => { const k = edgeKey(a, b); let i = middles.get(k); if (i === undefined) { i = points.push(mix(m.points[a], m.points[b], 0.5)) - 1; middles.set(k, i); } return i; };
  return { points, faces: m.faces.flatMap(([a, b, c]) => { const [x, y, z] = [middle(a, b), middle(b, c), middle(c, a)]; return [[a, x, z], [x, b, y], [z, y, c], [x, y, z]]; }) };
}
export function torus(r = 0.5, tube = 0.2, sides = 48, rows = 16): Mesh {
  const points: V3[] = [], faces: number[][] = [], at = (i: number, k: number) => i % sides * rows + k % rows;
  for (let i = 0; i < sides; i++) for (let k = 0; k < rows; k++) { const a = i / sides * 2 * Math.PI, b = k / rows * 2 * Math.PI, w = r + Math.cos(b) * tube; points.push([Math.cos(a) * w, Math.sin(a) * w, Math.sin(b) * tube]); }
  for (let i = 0; i < sides; i++) for (let k = 0; k < rows; k++) faces.push([at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)]);
  return { points, faces };
}

// Subdivisão

/** Catmull-Clark, com as bordas abertas tratadas como curvas. `smooth` falso só divide, sem arredondar. */
export function subdivide(m: Mesh, smooth = true): Mesh {
  const edges = edgesOf(m), n = m.points.length, centers = m.faces.map(f => faceCenter(m, f)), points: V3[] = [], ids = new Map<string, number>();
  const around: number[][] = m.points.map(() => []), spokes: string[][] = m.points.map(() => []);
  m.faces.forEach((f, i) => f.forEach(p => around[p].push(i)));
  for (const key of edges.keys()) for (const p of ends(key)) spokes[p].push(key);
  for (let i = 0; i < n; i++) {
    const p = m.points[i], border = spokes[i].filter(k => edges.get(k)!.length !== 2);
    if (!smooth || !around[i].length) { points.push(p); continue; }
    if (border.length) { points.push(border.length === 2 ? add(mul(p, 0.75), mul(mean(border.map(k => { const [a, b] = ends(k); return m.points[a === i ? b : a]; })), 0.25)) : p); continue; }
    const k = around[i].length, faces = mean(around[i].map(f => centers[f])), middles = mean(spokes[i].map(key => { const [a, b] = ends(key); return mix(m.points[a], m.points[b], 0.5); }));
    points.push(mul(add(add(faces, mul(middles, 2)), mul(p, k - 3)), 1 / k));
  }
  for (const [key, faces] of edges) {
    const [a, b] = ends(key), half = mix(m.points[a], m.points[b], 0.5);
    ids.set(key, points.push(smooth && faces.length === 2 ? mix(half, mix(centers[faces[0]], centers[faces[1]], 0.5), 0.5) : half) - 1);
  }
  const out: number[][] = [];
  m.faces.forEach((f, i) => {
    const c = points.push(centers[i]) - 1;
    f.forEach((p, k) => out.push([p, ids.get(edgeKey(p, f[(k + 1) % f.length]))!, c, ids.get(edgeKey(f[(k + f.length - 1) % f.length], p))!]));
  });
  return { points, faces: out };
}

// Modelagem sobre uma seleção de faces

/** Puxa a região selecionada, criando paredes só no contorno dela. Devolve também as faces que ficaram na ponta. */
export function extrude(m: Mesh, chosen: ReadonlySet<number>, distance: number, apart = false): { mesh: Mesh; faces: number[] } {
  const points = [...m.points], faces = m.faces.map(f => [...f]);
  const lift = (group: number[]) => {
    const part: Mesh = { points: m.points, faces: group.map(f => m.faces[f]) }, inside = edgesOf(part), map = new Map<number, number>();
    const normals = new Map<number, V3>();
    for (const f of part.faces) { const n = faceNormal(m, f); for (const p of f) normals.set(p, add(normals.get(p) ?? [0, 0, 0], n)); }
    for (const [p, n] of normals) map.set(p, points.push(add(m.points[p], mul(unit(n), distance))) - 1);
    for (const f of group) {
      for (const [a, b] of loop(m.faces[f])) if (inside.get(edgeKey(a, b))!.length === 1) faces.push([a, b, map.get(b)!, map.get(a)!]);
      faces[f] = m.faces[f].map(p => map.get(p)!);
    }
  };
  if (apart) for (const f of chosen) lift([f]); else if (chosen.size) lift([...chosen]);
  return { mesh: { points, faces }, faces: [...chosen] };
}
/** Encolhe cada face para dentro dela mesma, com uma moldura em volta. `raise` levanta o miolo. */
export function inset(m: Mesh, chosen: ReadonlySet<number>, width: number, raise = 0): Mesh {
  const points = [...m.points], faces = m.faces.map(f => [...f]);
  for (const f of chosen) {
    const face = m.faces[f], n = faceNormal(m, face);
    const inner = face.map((_, i) => points.push(add(inward(m, face, i, n, width), mul(n, raise))) - 1);
    face.forEach((p, i) => { const k = (i + 1) % face.length; faces.push([p, face[k], inner[k], inner[i]]); });
    faces[f] = inner;
  }
  return { points, faces };
}
/** Canto da face deslocado para dentro, à mesma distância dos dois lados. */
function inward(m: Mesh, face: number[], i: number, n: V3, width: number): V3 {
  const p = m.points[face[i]], a = unit(sub(p, m.points[face[(i + face.length - 1) % face.length]])), b = unit(sub(m.points[face[(i + 1) % face.length]], p));
  const [u, v] = [cross(n, a), cross(n, b)], k = 1 + dot(u, v);
  return add(p, mul(add(u, v), width / Math.max(0.15, k)));
}
/** Chanfra as arestas escolhidas, ou todas. Bordas abertas ficam como estão. */
export function bevel(m: Mesh, width: number, chosen?: ReadonlySet<string>): Mesh {
  const edges = edgesOf(m), length = (k: string) => { const [a, b] = ends(k); return size(sub(m.points[a], m.points[b])); };
  const cut = new Set([...edges].flatMap(([k, faces]) => faces.length === 2 && (!chosen || chosen.has(k)) ? [k] : []));
  if (!cut.size) return m;
  const touched = new Set([...cut].flatMap(ends)), near = [...edges.keys()].filter(k => ends(k).some(p => touched.has(p)));
  const limit = near.reduce((least, k) => Math.min(least, length(k)), Infinity) * 0.49, w = Math.min(width, limit);
  const points = [...m.points], faces: number[][] = [], slid = new Map<string, number>(), corners = new Map<string, number[]>();
  /** Ponto que anda pela aresta não escolhida; as duas faces dela usam o mesmo. */
  const slide = (p: number, to: number, angle: number) => {
    const key = `${p}>${to}`; let i = slid.get(key);
    if (i === undefined) { i = points.push(add(m.points[p], mul(unit(sub(m.points[to], m.points[p])), Math.min(w / Math.max(0.15, Math.sin(angle)), length(edgeKey(p, to)) * 0.49)))) - 1; slid.set(key, i); }
    return i;
  };
  const turns = m.faces.map(face => face.map((p, i) => { const before = face[(i + face.length - 1) % face.length], after = face[(i + 1) % face.length]; return { p, before, after, a: cut.has(edgeKey(before, p)), b: cut.has(edgeKey(p, after)) }; }));
  // Primeiro as faces encostadas numa aresta escolhida: são elas que decidem onde ficam os pontos novos.
  turns.forEach((turn, f) => turn.forEach(({ p, before, after, a, b }, i) => {
    if (a && b) corners.set(`${f}:${p}`, [points.push(inward(m, m.faces[f], i, faceNormal(m, m.faces[f]), w)) - 1]);
    else if (a || b) corners.set(`${f}:${p}`, [slide(p, a ? after : before, cornerAngle(m, m.faces[f], i))]);
  }));
  turns.forEach((turn, f) => {
    for (const { p, before, after, a, b } of turn) if (!a && !b) { const l = slid.get(`${p}>${before}`), r = slid.get(`${p}>${after}`); corners.set(`${f}:${p}`, l === undefined && r === undefined ? [p] : [l ?? p, r ?? p]); }
    faces.push(turn.flatMap(({ p }) => corners.get(`${f}:${p}`)!));
  });
  const corner = (f: number, p: number) => corners.get(`${f}:${p}`)![0];
  for (const key of cut) {
    const [a, b] = ends(key), [f, g] = loop(m.faces[edges.get(key)![0]]).some(([x, y]) => x === a && y === b) ? edges.get(key)! : [...edges.get(key)!].reverse();
    faces.push([corner(f, b), corner(f, a), corner(g, a), corner(g, b)]);
  }
  for (const { point, faces: ring } of fans(m, edges, touched)) {
    const around = ring.flatMap(f => [...corners.get(`${f}:${point}`)!].reverse()), cap = around.filter((v, i) => v !== around[(i + 1) % around.length]);
    if (new Set(cap).size > 2) faces.push(cap);
  }
  return clean({ points, faces });
}
/** Faces em volta de cada ponto, em ordem; numa borda, de uma ponta à outra. */
function fans(m: Mesh, edges: Map<string, number[]>, only: ReadonlySet<number>): { point: number; faces: number[] }[] {
  const around = new Map<number, number[]>(), out: { point: number; faces: number[] }[] = [];
  m.faces.forEach((f, i) => { for (const p of f) if (only.has(p)) around.set(p, [...around.get(p) ?? [], i]); });
  for (const [point, list] of around) {
    const next = (f: number, way: 1 | -1) => { const face = m.faces[f], i = face.indexOf(point), pair = edges.get(edgeKey(point, face[(i + face.length + way) % face.length]))!; return pair.length === 2 ? pair.find(g => g !== f) : undefined; };
    let first = list[0], open = false;
    for (let f: number | undefined = first, n = 0; n <= list.length; n++) { f = next(f!, 1); if (f === undefined) { open = true; break; } if (f === list[0]) break; first = f; }
    if (!open) first = list[0];
    const order = [first];
    for (let f = next(first, -1); f !== undefined && f !== first && order.length < list.length; f = next(f, -1)) order.push(f);
    if (order.length === list.length) out.push({ point, faces: order });
  }
  return out;
}
/** Corte em anel: divide a sequência de quadriláteros que passa pela aresta. `at` diz onde, de 0 a 1. */
export function loopCut(m: Mesh, edge: string, at = 0.5): Mesh {
  const edges = edgesOf(m), points = [...m.points], faces = m.faces.map(f => [...f]), cuts = new Map<string, number>(), done = new Set<number>();
  const cut = (a: number, b: number) => { const k = edgeKey(a, b); let i = cuts.get(k); if (i === undefined) { i = points.push(mix(m.points[a], m.points[b], at)) - 1; cuts.set(k, i); } return i; };
  const walk = (a: number, b: number) => {
    for (;;) {
      const f = edges.get(edgeKey(a, b))?.find(x => !done.has(x) && m.faces[x].length === 4);
      if (f === undefined) return;
      done.add(f);
      const q = m.faces[f], i = q.findIndex((p, k) => (p === a && q[(k + 1) % 4] === b) || (p === b && q[(k + 1) % 4] === a));
      const [p0, p1, p2, p3] = [0, 1, 2, 3].map(k => q[(i + k) % 4]), forward = p0 === a;
      const c1 = forward ? cut(p0, p1) : cut(p1, p0), c2 = forward ? cut(p3, p2) : cut(p2, p3);
      faces[f] = [p0, c1, c2, p3];
      faces.push([c1, p1, p2, c2]);
      [a, b] = forward ? [p3, p2] : [p2, p3];
    }
  };
  const [a, b] = ends(edge);
  walk(a, b); walk(a, b); // para um lado e para o outro
  return { points, faces };
}
export const removeFaces = (m: Mesh, chosen: ReadonlySet<number>): Mesh => clean({ points: m.points, faces: m.faces.filter((_, i) => !chosen.has(i)) });
/** Apaga pontos e tudo que encosta neles. */
export const removePoints = (m: Mesh, chosen: ReadonlySet<number>): Mesh => clean({ points: m.points, faces: m.faces.filter(f => !f.some(p => chosen.has(p))) });
/** Junta os pontos escolhidos no centro deles. */
export function mergePoints(m: Mesh, chosen: ReadonlySet<number>): Mesh {
  if (chosen.size < 2) return m;
  const center = mean([...chosen].map(i => m.points[i])), [first] = chosen, points = [...m.points];
  points[first] = center;
  return clean({ points, faces: m.faces.map(f => f.map(p => chosen.has(p) ? first : p).filter((v, i, all) => v !== all[(i + 1) % all.length])).filter(f => f.length > 2) });
}
/** Divide cada face escolhida em triângulos que se encontram no centro. */
export function poke(m: Mesh, chosen: ReadonlySet<number>): Mesh {
  const points = [...m.points];
  return { points, faces: m.faces.flatMap((f, i) => { if (!chosen.has(i)) return [f]; const c = points.push(faceCenter(m, f)) - 1; return loop(f).map(([a, b]) => [a, b, c]); }) };
}
/** Contornos abertos, cada um na ordem em que dá a volta. */
export function borders(m: Mesh): number[][] {
  const next = new Map<number, number>(), edges = edgesOf(m), out: number[][] = [];
  for (const face of m.faces) for (const [a, b] of loop(face)) if (edges.get(edgeKey(a, b))!.length === 1) next.set(b, a); // ao contrário: é o lado de fora do buraco
  while (next.size) {
    const [start] = next.keys(), ring: number[] = [];
    for (let p: number | undefined = start; p !== undefined && next.has(p);) { ring.push(p); const to: number = next.get(p)!; next.delete(p); p = to; }
    if (ring.length > 2) out.push(ring);
  }
  return out;
}
export const fillHoles = (m: Mesh): Mesh => ({ points: m.points, faces: [...m.faces, ...borders(m)] });
/** Aproxima cada ponto da média dos vizinhos. */
export function relax(m: Mesh, amount = 0.5, times = 1, chosen?: ReadonlySet<number>): Mesh {
  const near: number[][] = m.points.map(() => []);
  for (const key of edgesOf(m).keys()) { const [a, b] = ends(key); near[a].push(b); near[b].push(a); }
  let points = m.points;
  for (let i = 0; i < times; i++) { const from = points; points = from.map((p, k) => near[k].length && (!chosen || chosen.has(k)) ? mix(p, mean(near[k].map(n => from[n])), amount) : p); }
  return { points, faces: m.faces };
}
/** Corta a malha por um plano e guarda o lado para onde `n` aponta; `fill` tampa o corte. */
export function bisect(m: Mesh, at: V3, n: V3, fill = false): Mesh {
  const side = m.points.map(p => dot(sub(p, at), n)), points = [...m.points], cuts = new Map<string, number>();
  const cut = (a: number, b: number) => { const k = edgeKey(a, b); let i = cuts.get(k); if (i === undefined) { i = points.push(mix(m.points[a], m.points[b], side[a] / (side[a] - side[b]))) - 1; cuts.set(k, i); } return i; };
  const faces = m.faces.map(f => loop(f).flatMap(([a, b]) => [...(side[a] >= -1e-9 ? [a] : []), ...(side[a] > 1e-9 && side[b] < -1e-9 || side[a] < -1e-9 && side[b] > 1e-9 ? [cut(a, b)] : [])])).filter(f => f.length > 2);
  const out = clean({ points, faces });
  if (!fill) return out;
  return { points: out.points, faces: [...out.faces, ...borders(out).filter(r => r.every(p => Math.abs(dot(sub(out.points[p], at), n)) < 1e-6))] };
}
/** Dá espessura à superfície: duplica, vira a cópia e fecha as bordas. */
export function solidify(m: Mesh, thickness: number, offset = -1): Mesh {
  const normals = pointNormals(m), n = m.points.length, out = thickness * (offset + 1) / 2, into = out - thickness, edges = edgesOf(m);
  // Nos cantos, andar um pouco mais mantém a parede com a mesma espessura.
  const reach = m.points.map(() => 0), count = m.points.map(() => 0);
  for (const f of m.faces) { const fn = faceNormal(m, f); for (const p of f) { reach[p] += 1 / Math.max(0.2, dot(fn, normals[p])); count[p]++; } }
  const at = (d: number) => m.points.map((p, i) => add(p, mul(normals[i], d * reach[i] / Math.max(1, count[i]))));
  const faces = [...m.faces, ...m.faces.map(f => f.map(p => p + n).reverse())];
  for (const f of m.faces) for (const [a, b] of loop(f)) if (edges.get(edgeKey(a, b))!.length === 1) faces.push([b, a, a + n, b + n]);
  return { points: [...at(out), ...at(into)], faces };
}
/** Troca cada aresta por uma vareta. */
export function wireframe(m: Mesh, thickness: number): Mesh {
  const normals = pointNormals(m), points: V3[] = [], faces: number[][] = [], up = m.points.map((p, i) => points.push(add(p, mul(normals[i], thickness / 2))) - 1), down = m.points.map((p, i) => points.push(sub(p, mul(normals[i], thickness / 2))) - 1);
  for (const face of m.faces) {
    const n = faceNormal(m, face), inner = face.map((_, i) => points.push(inward(m, face, i, n, thickness / 2)) - 1);
    face.forEach((p, i) => { const k = (i + 1) % face.length, q = face[k]; faces.push([up[p], up[q], inner[k], inner[i]], [down[q], down[p], inner[i], inner[k]]); });
  }
  return { points, faces };
}
/** Espelha no eixo dado e solda o que encosta no espelho. */
export function mirror(m: Mesh, axis: 0 | 1 | 2, reach = 1e-3): Mesh {
  // Parede encostada no espelho ficaria escondida dentro da peça.
  const half = clean({ points: m.points, faces: m.faces.filter(f => f.some(p => Math.abs(m.points[p][axis]) > reach)) });
  return weld(join(half, flip(move(half, p => { const q = [...p] as V3; q[axis] = -q[axis]; return q; }))), reach);
}

/** Triângulos de uma face, também quando ela tem reentrâncias. */
export function triangulate(m: Mesh, face: number[]): [number, number, number][] {
  if (face.length === 3) return [face as [number, number, number]];
  const n = faceNormal(m, face), axis = Math.abs(n[0]) > Math.abs(n[1]) && Math.abs(n[0]) > Math.abs(n[2]) ? 0 : Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2, sign = n[axis] < 0 ? -1 : 1;
  const flat = face.map(i => { const p = m.points[i]; return [p[(axis + 1) % 3], p[(axis + 2) % 3] * sign]; });
  const turn = (a: number, b: number, c: number) => (flat[b][0] - flat[a][0]) * (flat[c][1] - flat[a][1]) - (flat[b][1] - flat[a][1]) * (flat[c][0] - flat[a][0]);
  const left = face.map((_, i) => i), out: [number, number, number][] = [];
  while (left.length > 3) {
    let ear = left.findIndex((b, i) => {
      const a = left[(i + left.length - 1) % left.length], c = left[(i + 1) % left.length];
      return turn(a, b, c) > 1e-14 && !left.some(p => p !== a && p !== b && p !== c && turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0);
    });
    if (ear < 0) ear = 0; // polígono degenerado: qualquer divisão serve
    out.push([left[(ear + left.length - 1) % left.length], left[ear], left[(ear + 1) % left.length]]);
    left.splice(ear, 1);
  }
  out.push(left as [number, number, number]);
  return out.map(t => t.map(i => face[i]) as [number, number, number]);
}
