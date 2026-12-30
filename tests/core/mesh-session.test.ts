import * as T from 'three';
import { describe, expect, it } from 'vitest';
import * as M from '../../src/core/mesh';
import { MeshSession } from '../../src/ui/workshop/mesh-session';
import { Modal } from '../../src/ui/workshop/modal';

const closed = (m: M.Mesh) => [...M.edgesOf(m).values()].every(f => f.length === 2);
const volumeOf = (m: M.Mesh) => m.faces.reduce((sum, f) => sum + f.slice(2).reduce((v, _, i) => v + M.dot(m.points[f[0]], M.cross(m.points[f[i + 1]], m.points[f[i + 2]])) / 6, 0), 0);
const top = (m: M.Mesh) => new Set(m.points.flatMap((p, i) => p[1] > 0.4 ? [i] : []));
const cube = () => new MeshSession(M.cube(1));

describe('desfazer com algo escolhido', () => {
  it('solta faces e arestas que não existem mais e mantém as que existem', () => {
    const s = new MeshSession(M.cube()); s.element = 'face'; s.faces = new Set([1]); s.bevel(0.1); expect(s.faces.size).toBe(4); s.swap(M.cube()); expect([...s.faces]).toEqual([]); expect(s.region().size).toBe(0);
    s.faces = new Set([2]); s.swap(M.cube()); expect([...s.faces]).toEqual([2]);
    s.setElement('edge'); s.swap({ points: M.cube().points, faces: [[4, 5, 6, 7]] }); expect(s.empty).toBe(true);
  });
});

describe('escolha na malha', () => {
  it('troca de elemento sem perder a escolha', () => {
    const s = cube();
    s.take(top(s.mesh));
    s.setElement('edge'); expect(s.edges.size).toBe(4);
    s.setElement('face'); expect(s.faces.size).toBe(1);
    s.setElement('point'); expect(s.points).toEqual(top(s.mesh));
  });
  it('tudo, nada, inverter, aumentar e diminuir', () => {
    const s = cube();
    s.all(); expect(s.points.size).toBe(8);
    s.all(); expect(s.points.size).toBe(0);
    s.take(top(s.mesh)); s.invert(); expect(s.points.size).toBe(4);
    s.grow(true); expect(s.points.size).toBe(8);
    s.take(new Set([0])); s.grow(true); expect(s.points.size).toBe(4);
    s.grow(false); expect(s.points).toEqual(new Set([0]));
    s.linked(); expect(s.points.size).toBe(8);
  });
  it('o anel dá a volta no cubo e o corte passa por ele', () => {
    const s = cube();
    s.setElement('edge');
    s.toggle([...M.edgesOf(s.mesh).keys()][0], false);
    s.ring(); expect(s.edges.size).toBe(4);
    expect(s.cut()).toBe(true);
    expect([s.mesh.points.length, s.mesh.faces.length, s.edges.size]).toEqual([12, 10, 4]);
    expect(closed(s.mesh)).toBe(true);
  });
});

describe('operações', () => {
  it('puxar, encolher e copiar mantêm a face nova escolhida', () => {
    const s = cube();
    s.setElement('face'); s.take(top(s.mesh));
    s.extrude(1);
    expect(Math.max(...s.mesh.points.map(p => p[1]))).toBeCloseTo(1.5);
    expect(s.faces.size).toBe(1);
    s.inset(0.2); expect(s.faces.size).toBe(1); expect(closed(s.mesh)).toBe(true);
    const before = s.mesh.points.length;
    s.duplicate(); expect(s.mesh.points.length).toBe(before + 4); expect(s.faces.size).toBe(1);
  });
  it('apagar uma face e tampar devolve um cubo fechado, virado para fora', () => {
    const s = cube(), volume = volumeOf(s.mesh);
    s.setElement('face'); s.take(top(s.mesh)); s.remove();
    expect(closed(s.mesh)).toBe(false);
    s.setElement('point'); s.take(top(s.mesh)); s.fill();
    expect(closed(s.mesh)).toBe(true);
    expect(volume).toBeCloseTo(1);
    expect(volumeOf(s.mesh)).toBeCloseTo(volume);
  });
  it('apagar pontos, juntar e desfazer a escolha', () => {
    const s = cube();
    s.take(top(s.mesh)); s.merge();
    expect(s.mesh.points.length).toBe(5);
    expect(closed(s.mesh)).toBe(true);
    s.take(new Set([0])); s.remove();
    expect(s.mesh.points.length).toBeLessThan(5);
    for (const f of s.mesh.faces) for (const i of f) expect(s.mesh.points[i]).toBeDefined();
  });
  it('alcance suave move menos quem está longe', () => {
    const s = new MeshSession(M.grid(2, 2, 8, 8)), from = s.mesh, c = from.points.findIndex(p => M.size(p) < 1e-6);
    s.take(new Set([c]));
    s.moveSoft(from, p => [p[0], p[1] + 1, p[2]], 0.8);
    const up = s.mesh.points.map((p, i) => p[1] - from.points[i][1]);
    expect(up[c]).toBeCloseTo(1);
    for (const [i, p] of from.points.entries()) { const d = M.size(p); if (d >= 0.8) expect(up[i]).toBe(0); else if (d > 0) { expect(up[i]).toBeGreaterThan(0); expect(up[i]).toBeLessThan(1); } }
  });
});

describe('mover, girar e escalar pelo teclado', () => {
  const camera = new T.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 0, 5); camera.updateMatrixWorld();
  const start = (act: 'move' | 'rotate' | 'scale') => new Modal(act, new T.Vector3(1, 0, 0), camera, { width: 400, height: 400 }, new T.Vector2(300, 200));
  const type = (m: Modal, ...keys: string[]) => { for (const key of keys) m.key({ key, shiftKey: key === 'Z' } as KeyboardEvent); return m; };
  const put = (m: Modal, p: M.V3, snap = false) => new T.Vector3(...p).applyMatrix4(m.matrix(snap).matrix).toArray().map(v => Math.round(v * 1e4) / 1e4 + 0);
  it('eixo e medida exata', () => {
    expect(put(type(start('move'), 'y', '1', '.', '5'), [1, 0, 0])).toEqual([1, 1.5, 0]);
    expect(put(type(start('move'), 'y', '2', '-'), [1, 0, 0])).toEqual([1, -2, 0]);
    expect(put(type(start('rotate'), 'z', '9', '0'), [2, 0, 0])).toEqual([1, 1, 0]);
    expect(put(type(start('scale'), 'x', '3'), [2, 1, 1])).toEqual([4, 1, 1]);
    expect(put(type(start('scale'), 'Z', '3'), [2, 1, 1])).toEqual([4, 3, 1]);
  });
  it('o objeto segue o ponteiro e respeita o eixo', () => {
    const m = start('move'); m.pointer(new T.Vector2(340, 160));
    const free = put(m, [1, 0, 0]); expect(free[0]).toBeGreaterThan(1); expect(free[1]).toBeGreaterThan(0); expect(free[2]).toBe(0);
    type(m, 'x'); expect(put(m, [1, 0, 0])).toEqual([free[0], 0, 0]);
    const round = put(m, [1, 0, 0], true)[0]; expect(round * 4 % 1).toBe(0);
  });
});
