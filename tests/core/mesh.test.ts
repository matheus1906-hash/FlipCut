import { describe, expect, it } from 'vitest';
import * as M from '../../src/core/mesh';
import { bridge, crossed, outline, slice, type V2 } from '../../src/core/mesh-cut';
import { MODIFIERS, makeModifier, type Context } from '../../src/core/modifiers';
import blender from './blender-meshes.json';

const cube = M.cube(), grid = M.grid(4), still: Context = { t: 1, other: null };
const measure = (m: M.Mesh) => ({
  points: m.points.length, faces: m.faces.length, edges: M.edgesOf(m).size,
  area: m.faces.reduce((s, f) => s + M.size(M.areaNormal(m, f)) / 2, 0),
  volume: m.faces.reduce((s, f) => s + M.triangulate(m, f).reduce((v, [a, b, c]) => v + M.dot(m.points[a], M.cross(m.points[b], m.points[c])) / 6, 0), 0),
  low: [0, 1, 2].map(i => Math.min(...m.points.map(p => p[i]))), high: [0, 1, 2].map(i => Math.max(...m.points.map(p => p[i]))),
});
const bumpy = M.move(grid, (p, i) => [p[0], p[1], i % 3 ? 0 : 0.3]);
const ridge: M.Mesh = { points: grid.points.map(([x, y], i) => [x, y, 0.1 * (2 - Math.abs(i % 5 - 2))]), faces: grid.faces };
const whole = (m: M.Mesh, at: M.V3, n: M.V3) => slice(m, new Set(m.faces.keys()), at, n).mesh, edges = (...pairs: [number, number][]) => new Set(pairs.map(([a, b]) => M.edgeKey(a, b)));
const pair = M.join(cube, M.move(cube, p => [p[0], p[1], p[2] + 2])), facing = new Set([1, 6]);
const open: M.Mesh = { points: pair.points, faces: pair.faces.filter((_, i) => !facing.has(i)) }, tube = bridge(open, outline(pair, facing))!.mesh;
const made: Record<string, M.Mesh> = {
  'bevel-edge': M.bevel(cube, 0.1, edges([0, 1])), 'bevel-top': M.bevel(cube, 0.1, edges([4, 5], [5, 6], [6, 7], [7, 4])), 'bevel-two': M.bevel(cube, 0.1, edges([4, 5], [5, 6])), 'bevel-corner': M.bevel(cube, 0.1, edges([6, 5], [6, 7], [6, 2])),
  'knife-cube': whole(cube, [0, 0.1, 0], [0.3, 1, 0.2]), 'knife-corner': whole(cube, [0, 0, 0], [1, -1, 0]), 'knife-ridge': whole(ridge, [0, 0.03, 0], [0.4, 1, 0]), 'bridge-cubes': tube,
  'subdivide-cube-1': M.subdivide(cube), 'subdivide-cube-2': M.subdivide(M.subdivide(cube)), 'subdivide-cube-3': M.subdivide(M.subdivide(M.subdivide(cube))),
  'subdivide-flat-2': M.subdivide(M.subdivide(cube, false), false), 'subdivide-grid-2': M.subdivide(M.subdivide(grid)),
  'bevel-cube': M.bevel(cube, 0.1), 'solidify-grid': M.solidify(grid, 0.2), 'solidify-cube': M.solidify(cube, 0.1), 'triangulate-cube': { points: cube.points, faces: cube.faces.flatMap(f => M.triangulate(cube, f)) },
  'mirror-x': M.mirror(M.move(cube, p => [p[0] + 0.5, p[1], p[2]]), 0), 'smooth-grid': M.relax(bumpy, 0.25, 4),
  'extrude-cube': M.extrude(cube, new Set([1]), 0.4).mesh, 'inset-cube': M.inset(cube, new Set([1]), 0.2, 0.1), 'loopcut-cube': M.loopCut(cube, '0_1'), 'poke-cube': M.poke(cube, new Set([1])),
  'bisect-cube': M.bisect(cube, [0, 0.1, 0], [0.3, 1, 0.2], true), 'merge-cube': M.mergePoints(cube, new Set([4, 5])),
  'icosphere-3': M.icosphere(0.5, 2), uvsphere: M.uvSphere(), cone: M.cylinder(0.5, 1, 32, 0),
};

describe('malhas conferidas com o Blender', () => {
  for (const [name, mesh] of Object.entries(made)) it(name, () => {
    const want = (blender as unknown as Record<string, ReturnType<typeof measure>>)[name], got = measure(mesh);
    for (const k of ['points', 'faces', 'edges'] as const) expect([k, got[k]]).toEqual([k, want[k]]);
    // Faces tortas podem ser divididas por qualquer diagonal, e o volume muda um pouco com ela.
    for (const k of name === 'subdivide-cube-1' ? ['area'] as const : ['area', 'volume'] as const) expect(got[k], k).toBeCloseTo(want[k], 3);
    if (name !== 'uvsphere' && name !== 'cone') for (const k of ['low', 'high'] as const) got[k].forEach((v, i) => expect(v, k).toBeCloseTo(want[k][i], 3));
  });
});

/** Fechada: cada aresta tem duas faces, que a percorrem em sentidos opostos. */
const sealed = (m: M.Mesh) => { const runs = m.faces.flatMap(f => f.map((a, i) => `${a}>${f[(i + 1) % f.length]}`)); return new Set(runs).size === runs.length && [...M.edgesOf(m).values()].every(x => x.length === 2); };

describe('chanfro por aresta, faca e ponte', () => {
  const ball = M.icosphere(0.5, 1), box = M.subdivide(cube, false), keys = [...M.edgesOf(box).keys()];
  it('o chanfro mantém a malha fechada em qualquer escolha de arestas', () => {
    expect(sealed(M.bevel(ball, 0.05))).toBe(true);
    for (let n = 0; n < 60; n++) { const some = new Set(keys.filter((_, i) => (i * 7 + n * 13) % 11 < 1 + n % 9)), m = M.bevel(box, 0.04, some); expect(sealed(m), `escolha ${n}`).toBe(true); expect(measure(m).volume).toBeGreaterThan(0.9); }
  });
  it('aresta que vai de borda a borda recua o mesmo tanto em toda a extensão', () => {
    const m = M.bevel(ridge, 0.05, edges([2, 7], [7, 12], [12, 17], [17, 22])), strip = m.points.filter(p => Math.abs(p[0]) < 0.2);
    expect([m.points.length, m.faces.length, strip.length]).toEqual([30, 20, 10]); for (const p of strip) expect(Math.abs(p[0])).toBeCloseTo(0.05 / Math.hypot(1, 0.4), 6);
  });
  it('largura enorme não vira a peça do avesso', () => { const m = M.bevel(box, 9, new Set(keys.slice(0, 5))); expect(sealed(m)).toBe(true); expect(measure(m).volume).toBeGreaterThan(0.6); });
  it('a faca corta só as faces escolhidas e as vizinhas continuam coladas', () => {
    const { mesh, points } = slice(cube, new Set([1]), [0.1, 0, 0], [1, 0.2, 0]);
    expect([mesh.points.length, mesh.faces.length, points.size]).toEqual([10, 7, 2]); expect(sealed(mesh)).toBe(true); expect(measure(mesh).volume).toBeCloseTo(1);
    for (let n = 0; n < 30; n++) { const m = slice(ball, new Set(ball.faces.flatMap((_, i) => (i + n) % 3 ? [i] : [])), [0.01 * n - 0.1, 0.03, 0], [Math.sin(n), Math.cos(n), 0.4]).mesh; expect(sealed(m)).toBe(true); expect(measure(m).area).toBeCloseTo(measure(ball).area, 6); }
  });
  it('face em forma de U é cortada nas duas pernas', () => {
    const u: M.Mesh = { points: [[0, 0, 0], [3, 0, 0], [3, 2, 0], [2, 2, 0], [2, 1, 0], [1, 1, 0], [1, 2, 0], [0, 2, 0]], faces: [[0, 1, 2, 3, 4, 5, 6, 7]] }, { mesh } = slice(u, new Set([0]), [0, 1.5, 0], [0, 1, 0]);
    expect(mesh.faces.length).toBe(3); expect(measure(mesh).area).toBeCloseTo(5);
  });
  it('acha as faces debaixo do traço', () => {
    const flat = grid.points.map(([x, y]): V2 => [x, y]);
    expect(crossed(grid, flat, [-0.4, 0.1], [0.4, 0.1])).toEqual([8, 9, 10, 11]); expect(crossed(grid, flat, [-0.4, 0.1], [-0.35, 0.12])).toEqual([8]); expect(crossed(grid, flat.map(() => null), [-1, 0], [1, 0])).toEqual([]);
  });
  it('a ponte fecha contornos de tamanhos diferentes e recusa o que não dá', () => {
    expect(sealed(tube)).toBe(true);
    const round = M.lathe([[0.5, 0], [0.5, 1]], 12), square = M.lathe([[0.3, 2], [0.3, 3]], 5), both = M.join(round, square);
    const loops = new Set([...edges(...Array.from({ length: 12 }, (_, i): [number, number] => [12 + i, 12 + (i + 1) % 12])), ...edges(...Array.from({ length: 5 }, (_, i): [number, number] => [24 + i, 24 + (i + 1) % 5]))]);
    const made = bridge(both, loops)!; expect(made.faces.length).toBe(16); const sides = made.mesh.faces.flatMap(f => f.map((a, i) => `${a}>${f[(i + 1) % f.length]}`)); expect(new Set(sides).size).toBe(sides.length); expect(M.borders(made.mesh).length).toBe(2);
    expect(bridge(cube, edges([0, 1]))).toBeNull(); expect(bridge(cube, edges([0, 1], [0, 3], [0, 4]))).toBeNull();
  });
});

describe('modificadores', () => {
  const base = M.subdivide(M.subdivide(cube, false), false), other = M.icosphere(0.3, 1), path: M.Mesh = { points: [[0, 0, 0], [1, 1, 0], [2, 0, 1]], faces: [] };
  for (const type of MODIFIERS) it(`${type.label}: faz efeito, só com números válidos, e não muda a malha de origem`, () => {
    const before = JSON.stringify(base), context = { ...still, other: type.needs === 'path' ? path : other };
    for (const values of [type.params.map(p => p.initial), type.params.map(p => p.min), type.params.map(p => p.max)]) {
      if (['radial', 'array', 'subdivide', 'hair', 'scatter'].includes(type.id) && values[0] === type.params[0].max) continue; // só é lento
      const m = type.apply(base, values, context);
      expect(m.points.flat().every(Number.isFinite)).toBe(true);
      expect(m.faces.every(f => f.length > 2 && f.every(i => i >= 0 && i < m.points.length))).toBe(true);
    }
    expect(JSON.stringify(base)).toBe(before);
    if (type.id !== 'boolean' && type.id !== 'weld') expect(JSON.stringify(type.apply(base, makeModifier(type.id).values, context))).not.toBe(before);
  });
  it('dobrar preserva o comprimento do eixo e fecha uma volta inteira', () => {
    const rod = M.move(M.subdivide(M.subdivide(M.subdivide(M.cube(1, 0.01, 0.01), false), false), false), p => [p[0] * 4, p[1], p[2]]), bend = MODIFIERS.find(m => m.id === 'bend')!;
    const ring = bend.apply(rod, [360, 0], still), left = ring.points.filter((_, i) => rod.points[i][0] < -1.999), right = ring.points.filter((_, i) => rod.points[i][0] > 1.999);
    expect(M.size(M.sub(M.mean(left), M.mean(right)))).toBeLessThan(0.02);
    expect(M.size(M.sub(M.mean(ring.points.filter((_, i) => Math.abs(rod.points[i][0]) < 1e-6)), M.mean(left)))).toBeCloseTo(4 / Math.PI, 1);
  });
  it('face com reentrância é dividida sem sair do contorno', () => {
    const l: M.Mesh = { points: [[0, 0, 0], [2, 0, 0], [2, 1, 0], [1, 1, 0], [1, 2, 0], [0, 2, 0]], faces: [[0, 1, 2, 3, 4, 5]] };
    const tris = M.triangulate(l, l.faces[0]);
    expect(tris.length).toBe(4);
    expect(measure({ points: l.points, faces: tris }).area).toBeCloseTo(3);
  });
  it('faces viradas ao contrário voltam para fora', () => {
    const wrong = { points: cube.points, faces: cube.faces.map((f, i) => i % 2 ? [...f].reverse() : f) };
    expect(measure(M.outward(wrong)).volume).toBeCloseTo(1);
  });
});
