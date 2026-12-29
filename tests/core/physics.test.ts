import * as T from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import * as M from '../../src/core/mesh';
import { makeRule } from '../../src/core/rules';
import { inOrder, makeBody, makeScene, makeSolid, wouldLoop, type Body, type Solid } from '../../src/core/scene';
import { Bake, loadPhysics, type Actor } from '../../src/engine/physics';
import { Rig } from '../../src/engine/rig';

const FLOOR = -1.2;
const act = (solid: Solid, mesh: M.Mesh, index = 0): Actor => ({ solid, index, mesh, at: () => new T.Matrix4().makeTranslation(solid.x, solid.y, solid.z) });
const body = (kind: Body['kind'], over: Partial<Body> = {}, y = 0) => makeSolid('mesh', { y, body: makeBody({ kind, ...over }) });
const placeOf = (m: T.Matrix4) => new T.Vector3().setFromMatrixPosition(m);

describe('física', () => {
  beforeAll(loadPhysics);
  it('queda livre segue a conta da gravidade, e a caixa para no chão', () => {
    const s = body('solid', { bounce: 0 }, 3), a = act(s, M.cube()), bake = new Bake(makeScene([s], { floor: true }), [a]);
    expect(placeOf(bake.matrix(a, 0.5)).y).toBeCloseTo(3 - 9.8 * 0.25 / 2, 1);
    expect(placeOf(bake.matrix(a, 4)).y).toBeCloseTo(FLOOR + 0.5, 1);
  });
  it('voltar no tempo dá exatamente o mesmo resultado', () => {
    const list = [0, 1, 2, 3].map(i => { const s = body('solid', {}, i * 1.2); s.x = i * 0.2; return s; }), make = () => { const actors = list.map((s, i) => act(s, M.icosphere(0.4, 1), i)); return { actors, bake: new Bake(makeScene(list, { floor: true }), actors) }; };
    const [x, y] = [make(), make()];
    y.bake.matrix(y.actors[0], 6);
    for (const i of [0, 1, 2, 3]) expect(y.bake.matrix(y.actors[i], 1.7).elements).toEqual(x.bake.matrix(x.actors[i], 1.7).elements);
  });
  it('pano preso em cima balança, não estica nem atravessa a bola', () => {
    const flag = body('cloth', { pin: 'top' }, 1), ball = body('fixed', {}, 0.2), cloth = act(flag, M.grid(16, 16, 2, 2)), round = act(ball, M.icosphere(0.5, 3), 1);
    cloth.at = () => new T.Matrix4().makeTranslation(0, 1.2, 0.3);
    const bake = new Bake(makeScene([flag, ball], { wind: -4 }), [cloth, round]), shape = bake.shape(cloth, 3)!;
    expect(shape.flat().every(Number.isFinite)).toBe(true);
    for (const [k] of M.edgesOf(cloth.mesh)) { const [i, j] = M.ends(k); expect(M.size(M.sub(shape[i], shape[j]))).toBeLessThan(0.125 * 1.15); }
    for (const p of shape) expect(M.size(M.sub(p, [0, 0.2, 0]))).toBeGreaterThan(0.47);
    expect(shape[16 * 17][1]).toBeCloseTo(2.2, 2);
  });
  it('gelatina bate no chão e volta à forma', () => {
    const s = body('soft', { stiff: 0.6 }, 1), a = act(s, M.icosphere(0.5, 2)), bake = new Bake(makeScene([s], { floor: true }), [a]), p = bake.shape(a, 5)!;
    const span = (i: number) => Math.max(...p.map(q => q[i])) - Math.min(...p.map(q => q[i]));
    expect(Math.min(...p.map(q => q[1]))).toBeCloseTo(FLOOR, 1);
    expect(span(0)).toBeGreaterThan(0.85); expect(span(0)).toBeLessThan(1.3); expect(span(1)).toBeGreaterThan(0.6);
  });
});

describe('pais e regras', () => {
  const at = (scene: ReturnType<typeof makeScene>, i: number, t = 0) => new Rig(scene).world(i, t);
  it('filho acompanha o pai girado, e o círculo não trava', () => {
    const a = makeSolid('empty', { rz: 90 }), b = makeSolid('box', { x: 1, parent: a.id });
    expect(placeOf(at(makeScene([b, a]), 0)).distanceTo(new T.Vector3(0, 1, 0))).toBeLessThan(1e-6);
    a.parent = b.id;
    expect(Number.isFinite(at(makeScene([b, a]), 0).elements[12])).toBe(true);
    expect(inOrder([b, a]).length).toBe(2);
    a.parent = '';
    expect(wouldLoop(makeScene([a, b]), a.id, b.id)).toBe(true);
  });
  it('olhar para, seguir caminho e keyframes', () => {
    const goal = makeSolid('empty', { x: 5 }), eye = makeSolid('box', { rules: [{ ...makeRule('aim'), target: goal.id }] }), road = makeSolid('path', { mesh: { points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]], faces: [] } });
    const car = makeSolid('box', { rules: [{ ...makeRule('path'), values: [0.5, 0, 1, 1], target: road.id }] }), key = makeSolid('box', { keys: { x: [{ t: 0, v: 0, ease: 'linear' }, { t: 2, v: 4, ease: 'linear' }] } });
    const s = makeScene([goal, eye, road, car, key]);
    expect(new T.Vector3(0, 0, 1).transformDirection(at(s, 1)).x).toBeCloseTo(1);
    expect(placeOf(at(s, 3)).x).toBeCloseTo(1);
    expect(new T.Vector3(1, 0, 0).transformDirection(at(s, 3)).x).toBeCloseTo(1);
    expect(placeOf(at(s, 4, 1)).x).toBeCloseTo(2);
  });
});
