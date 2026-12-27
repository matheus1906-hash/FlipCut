// Formas de quatro dimensões. Os pontos vivem em (x, y, z, w), giram também nos planos que passam por w
// e só então são projetados no espaço de três dimensões, como a sombra de um objeto numa parede.
import * as T from 'three';
import type { HyperKind, Solid } from '../core/scene';
import type { Simulation } from './simulations';

type Trash = { dispose(): void }[];
export type Point4 = readonly [number, number, number, number];
/** Distância do olho na quarta dimensão: quanto menor, mais a parte de trás encolhe. */
const EYE = 2.6;

const signs = (n: number): number[][] => n ? signs(n - 1).flatMap(s => [[...s, -1], [...s, 1]]) : [[]];
const far = (a: Point4, b: Point4) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]);
/** Liga cada par de vértices à menor distância: nos polítopos regulares, são exatamente as arestas. */
function edgesOf(points: Point4[]): [number, number][] {
  const least = Math.min(...points.slice(1).map(q => far(points[0], q)));
  return points.flatMap((a, i) => points.slice(i + 1).flatMap((b, j): [number, number][] => far(a, b) < least + 1e-6 ? [[i, i + 1 + j]] : []));
}
const simplex: Point4[] = [[1, 1, 1, -1 / Math.sqrt(5)], [1, -1, -1, -1 / Math.sqrt(5)], [-1, 1, -1, -1 / Math.sqrt(5)], [-1, -1, 1, -1 / Math.sqrt(5)], [0, 0, 0, 4 / Math.sqrt(5)]].map(p => p.map(v => v / Math.sqrt(3.2)) as unknown as Point4);
const axes: Point4[] = [0, 1, 2, 3].flatMap(i => [-1, 1].map(s => [0, 1, 2, 3].map(k => k === i ? s : 0) as unknown as Point4));
const cube: Point4[] = signs(4).map(s => s.map(v => v / 2) as unknown as Point4);
const pairs: Point4[] = [0, 1, 2, 3].flatMap(i => [0, 1, 2, 3].filter(j => j > i).flatMap(j => signs(2).map(([a, b]) => [0, 1, 2, 3].map(k => (k === i ? a : k === j ? b : 0) / Math.SQRT2) as unknown as Point4)));

/** Os corpos regulares: vértices à distância 1 do centro. */
export const POLYTOPES = { simplex, orthoplex: axes, tesseract: cube, icositetrachoron: pairs } as const;
export const polytopeEdges = (kind: keyof typeof POLYTOPES) => edgesOf(POLYTOPES[kind]);

/** Dois giros ao mesmo tempo, em planos que só se tocam no centro: não existe isso em três dimensões. */
export function turn4([x, y, z, w]: Point4, a: number, b: number): Point4 {
  const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
  return [x * ca - w * sa, y * cb - z * sb, y * sb + z * cb, x * sa + w * ca];
}
/** Projeção em perspectiva da quarta dimensão. */
export const project4 = ([x, y, z, w]: Point4): [number, number, number] => { const k = EYE / (EYE - w); return [x * k, y * k, z * k]; };

/** Os dois ângulos avançam em ritmos diferentes, para a forma demorar a se repetir. */
const angles = (t: number) => [t * 0.55, t * 0.34] as const;

/** Barras e nós de um polítopo, movidos a cada quadro. */
function frame(kind: keyof typeof POLYTOPES, s: Solid, material: (color: string, accent: string) => T.Material, trash: Trash): Simulation {
  const points = POLYTOPES[kind], edges = polytopeEdges(kind), radius = 0.012 + s.thick * 0.09;
  const bar = new T.CylinderGeometry(1, 1, 1, 10, 1, true), ball = new T.IcosahedronGeometry(1, 3), skin = material(s.color, s.accent), knob = material(s.accent, s.color);
  const bars = new T.InstancedMesh(bar, skin, edges.length), balls = new T.InstancedMesh(ball, knob, points.length), group = new T.Group(), pose = new T.Object3D(), up = new T.Vector3(0, 1, 0), way = new T.Vector3();
  for (const mesh of [bars, balls]) { mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); trash.push(mesh); }
  trash.push(bar, ball, skin, knob);
  return { object: group, animate: t => {
    const spun = points.map(p => turn4(p, ...angles(t))), at = spun.map(p => new T.Vector3(...project4(p)).multiplyScalar(1.12 * s.amount));
    // O que está mais perto na quarta dimensão fica mais grosso.
    const near = spun.map(p => EYE / (EYE - p[3]));
    at.forEach((p, i) => { pose.position.copy(p); pose.quaternion.identity(); pose.scale.setScalar(radius * 2.1 * near[i]); pose.updateMatrix(); balls.setMatrixAt(i, pose.matrix); });
    edges.forEach(([a, b], i) => {
      way.subVectors(at[b], at[a]); const long = way.length(), wide = radius * (near[a] + near[b]) / 2;
      pose.position.addVectors(at[a], at[b]).multiplyScalar(0.5); pose.quaternion.setFromUnitVectors(up, way.normalize()); pose.scale.set(wide, long, wide); pose.updateMatrix(); bars.setMatrixAt(i, pose.matrix);
    });
    bars.instanceMatrix.needsUpdate = balls.instanceMatrix.needsUpdate = true;
  } };
}

/** Superfícies que só fecham sem se cortar em quatro dimensões. `u` e `v` vão de 0 a 1. */
const SURFACES = {
  /** Rosca plana: todo ponto está à mesma distância dos dois eixos. */
  clifford: (u: number, v: number): Point4 => [Math.cos(u * 6.2832) * Math.SQRT1_2, Math.cos(v * 6.2832) * Math.SQRT1_2, Math.sin(v * 6.2832) * Math.SQRT1_2, Math.sin(u * 6.2832) * Math.SQRT1_2],
  /** Garrafa de Klein: sem lado de dentro nem de fora. */
  klein: (u: number, v: number): Point4 => { const a = u * 6.2832, b = v * 6.2832, r = 0.62 + 0.3 * Math.cos(b); return [r * Math.cos(a), r * Math.sin(a), 0.3 * Math.sin(b) * Math.cos(a / 2), 0.3 * Math.sin(b) * Math.sin(a / 2)]; },
} as const;

function surface(kind: keyof typeof SURFACES, s: Solid, material: (color: string, accent: string) => T.Material, trash: Trash): Simulation {
  const [across, along] = [96, 48], at = SURFACES[kind], geometry = new T.PlaneGeometry(1, 1, across, along), where = geometry.getAttribute('position'), skin = material(s.color, s.accent);
  const home = Array.from({ length: where.count }, (_, i) => at(i % (across + 1) / across, Math.floor(i / (across + 1)) / along));
  const [a, b, mixed] = [new T.Color(s.color), new T.Color(s.accent), new T.Color()], colors = new Float32Array(where.count * 3);
  home.forEach((_, i) => mixed.copy(a).lerp(b, (Math.floor(i % (across + 1) / 6) + Math.floor(Math.floor(i / (across + 1)) / 6)) % 2).toArray(colors, i * 3));
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  if ('color' in skin && !('emissive' in skin && s.finish === 'glow')) { skin.vertexColors = true; (skin.color as T.Color).set('#ffffff'); }
  skin.side = T.DoubleSide;
  const mesh = new T.Mesh(geometry, skin);
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; trash.push(geometry, skin);
  return { object: mesh, animate: t => {
    home.forEach((p, i) => { const [x, y, z] = project4(turn4(p, ...angles(t))); where.setXYZ(i, x * 1.35 * s.amount, y * 1.35 * s.amount, z * 1.35 * s.amount); });
    where.needsUpdate = true; geometry.computeVertexNormals();
  } };
}

/** Fibração de Hopf: cada ponto de uma esfera comum vira um círculo da esfera de quatro dimensões, e todos se entrelaçam. */
function hopf(s: Solid, material: (color: string, accent: string) => T.Material, trash: Trash): Simulation {
  const STEPS = 96, rings = Math.max(6, Math.min(60, s.count > 1 ? s.count : 24)), group = new T.Group(), sides = 6, radius = 0.01 + s.thick * 0.05;
  const [a, b] = [new T.Color(s.color), new T.Color(s.accent)];
  const strands = Array.from({ length: rings }, (_, i) => {
    const geometry = new T.BufferGeometry(), index: number[] = [], skin = material(`#${a.clone().lerp(b, Math.abs(i / rings * 2 - 1)).getHexString()}`, s.accent);
    geometry.setAttribute('position', new T.BufferAttribute(new Float32Array((STEPS + 1) * sides * 3), 3)); geometry.setAttribute('normal', new T.BufferAttribute(new Float32Array((STEPS + 1) * sides * 3), 3));
    for (let k = 0; k < STEPS; k++) for (let j = 0; j < sides; j++) { const p = k * sides + j, q = k * sides + (j + 1) % sides; index.push(p, q, p + sides, q, q + sides, p + sides); }
    geometry.setIndex(index); trash.push(geometry, skin);
    const mesh = new T.Mesh(geometry, skin); mesh.castShadow = true; mesh.frustumCulled = false; group.add(mesh);
    return geometry;
  });
  const point = new T.Vector3(), ahead = new T.Vector3(), out = new T.Vector3(), side = new T.Vector3(), normal = new T.Vector3();
  return { object: group, animate: t => {
    const [turn, tilt] = angles(t);
    strands.forEach((geometry, i) => {
      // Base: uma linha que ondula em volta da esfera comum.
      const phi = i / rings * 2 * Math.PI + turn, theta = Math.PI / 2 + Math.sin(phi * 3 + tilt * 2) * 0.55 * s.amount, c = Math.cos(theta / 2), d = Math.sin(theta / 2);
      const on = (k: number): [number, number, number] => { const v = k / STEPS * 2 * Math.PI, w = d * Math.sin(v), m = 0.62 / (1.0001 - w * 0.92); return [c * Math.cos(v + phi) * m, d * Math.cos(v) * m, c * Math.sin(v + phi) * m]; };
      const where = geometry.getAttribute('position'), facing = geometry.getAttribute('normal');
      for (let k = 0; k <= STEPS; k++) {
        point.set(...on(k)); ahead.set(...on(k + 0.5)).sub(point).normalize();
        out.copy(point).normalize(); side.crossVectors(ahead, out).normalize(); out.crossVectors(side, ahead);
        for (let j = 0; j < sides; j++) { const f = j / sides * 2 * Math.PI; normal.copy(out).multiplyScalar(Math.cos(f)).addScaledVector(side, Math.sin(f)); facing.setXYZ(k * sides + j, normal.x, normal.y, normal.z); where.setXYZ(k * sides + j, point.x + normal.x * radius, point.y + normal.y * radius, point.z + normal.z * radius); }
      }
      where.needsUpdate = facing.needsUpdate = true;
    });
  } };
}

/** Desenha a forma pedida. `material` vem de quem monta a cena, para os acabamentos serem os mesmos do resto. */
export function hyperSolid(s: Solid & { kind: HyperKind }, material: (color: string, accent: string) => T.Material, trash: Trash): Simulation {
  if (s.kind === 'hopf') return hopf(s, material, trash);
  return s.kind === 'clifford' || s.kind === 'klein' ? surface(s.kind, s, material, trash) : frame(s.kind, s, material, trash);
}
