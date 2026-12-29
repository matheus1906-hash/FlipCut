import { describe, expect, it } from 'vitest';
import * as M from '../../src/core/mesh';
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
const made: Record<string, M.Mesh> = {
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
