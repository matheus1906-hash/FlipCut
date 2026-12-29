import * as T from 'three';
import { describe, expect, it } from 'vitest';
import * as M from '../../src/core/mesh';
import { combine, drawn, meshFrom } from '../../src/engine/geometry';

const volume = (m: M.Mesh) => m.faces.reduce((s, f) => s + M.triangulate(m, f).reduce((v, [a, b, c]) => v + M.dot(m.points[a], M.cross(m.points[b], m.points[c])) / 6, 0), 0);
const at = (m: M.Mesh, x: number) => M.move(m, p => [p[0] + x, p[1] + 0.13, p[2] + 0.07]);

describe('geometria', () => {
  it('soma, corta e intersecta sólidos com o volume certo', () => {
    const a = M.cube(), b = at(M.cube(), 0.5), shared = 0.5 * 0.87 * 0.93;
    expect(volume(combine(a, b, 0))).toBeCloseTo(1 - shared, 4);
    expect(volume(combine(a, b, 1))).toBeCloseTo(2 - shared, 4);
    expect(volume(combine(a, b, 2))).toBeCloseTo(shared, 4);
  });
  it('uma caixa de triângulos volta a ter seis lados, e arestas vivas continuam vivas', () => {
    const box = meshFrom(new T.BoxGeometry(1, 1, 1));
    expect([box.points.length, box.faces.length, box.faces[0].length]).toEqual([8, 6, 4]);
    const { geometry, owner } = drawn(box, 35), n = geometry.getAttribute('normal');
    expect(owner.length).toBe(12);
    for (let i = 0; i < n.count; i++) expect(Math.max(...[n.getX(i), n.getY(i), n.getZ(i)].map(Math.abs))).toBeCloseTo(1);
    const round = drawn(M.uvSphere(1), 60).geometry, p = round.getAttribute('position'), s = round.getAttribute('normal');
    for (let i = 0; i < p.count; i++) expect(p.getX(i) * s.getX(i) + p.getY(i) * s.getY(i) + p.getZ(i) * s.getZ(i)).toBeGreaterThan(0.98);
  });
});
