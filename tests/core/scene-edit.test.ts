import { describe, expect, it } from 'vitest';
import { keyedAt } from '../../src/core/animate';
import { SCENES } from '../../src/core/catalog/scenes';
import { cube } from '../../src/core/mesh';
import { makeModifier } from '../../src/core/modifiers';
import { makeRule } from '../../src/core/rules';
import { makeScene, makeSolid, solidAt } from '../../src/core/scene';
import { dropMoment, duplicate, flipKey, keyAll, momentsOf, moveMoment, remove, setKeyed, shiftKey, tree } from '../../src/core/scene-edit';
import { makeClip, makeSide, newProject } from '../../src/core/project';
import { EASES, type Ease, type Handles, type Keyframe } from '../../src/core/types';
import { validateProject } from '../../src/core/validate';

const wrap = (scene: ReturnType<typeof makeScene>) => { const p = newProject(); p.tracks.find(t => t.kind === 'main')!.clips = [makeClip(makeSide(null, { scene, duration: 5 }))]; return p; };

describe('edição da cena 3D', () => {
  it('keyframes: criar, mudar, mover e apagar', () => {
    const s = makeSolid('box', { x: 1 });
    flipKey(s, 'x', 0); setKeyed(s, 'x', 2, 5); setKeyed(s, 'y', 2, 3);
    expect([solidAt(s, 0).x, solidAt(s, 2).x, s.y]).toEqual([1, 5, 3]);
    moveMoment(s, 2, 1);
    expect(momentsOf(s)).toEqual([0, 1]);
    dropMoment(s, 1); flipKey(s, 'x', 0);
    expect([s.x, momentsOf(s)]).toEqual([1, []]);
    keyAll(s, 1);
    expect(Object.keys(s.keys).length).toBe(10);
  });
  it('copiar mantém as ligações internas; apagar solta quem dependia', () => {
    const a = makeSolid('empty'), b = makeSolid('box', { parent: a.id, rules: [{ ...makeRule('aim'), target: a.id }], modifiers: [{ ...makeModifier('boolean'), target: a.id }] }), scene = makeScene([a, b]);
    const [ca, cb] = duplicate(scene, [a.id, b.id]), copy = scene.solids.find(s => s.id === cb)!;
    expect([copy.parent, copy.rules[0].target, copy.modifiers[0].target]).toEqual([ca, ca, ca]);
    expect(tree(scene).map(x => x.depth)).toEqual([0, 1, 0, 1]);
    remove(scene, new Set([ca]));
    expect([copy.parent, copy.rules[0].target, b.parent]).toEqual(['', '', a.id]);
  });
  it('toda cena pronta passa pela validação sem perder nada', () => {
    for (const s of SCENES) { const scene = s.make(); for (const x of scene.solids) x.media = []; const p = wrap(scene); expect(validateProject(structuredClone(p)).tracks.flatMap(t => t.clips)[0].sides, s.id).toEqual(JSON.parse(JSON.stringify(p.tracks.flatMap(t => t.clips)[0].sides))); }
  });
  it('cena antiga abre com os campos novos; malha quebrada é recusada', () => {
    const { id, sx, mesh, modifiers, rules, surface, body, lamp, keys, ...old } = makeSolid('box');
    void [id, sx, mesh, modifiers, rules, surface, body, lamp, keys];
    const p = wrap(makeScene([old as ReturnType<typeof makeSolid>]));
    const open = (q: unknown) => validateProject(q).tracks.flatMap(t => t.clips)[0].sides[0].scene!.solids[0];
    expect(open(structuredClone(p)).sx).toBe(1);
    const bad = wrap(makeScene([makeSolid('mesh', { mesh: { ...cube(), faces: [[0, 1]] } })]));
    expect(() => open(bad)).toThrow();
    const far = wrap(makeScene([makeSolid('mesh', { mesh: { ...cube(), faces: [[0, 1, 99]] } })]));
    expect(Math.max(...open(far).mesh!.faces[0])).toBeLessThan(8);
    expect(() => open(wrap(makeScene([makeSolid('box', { modifiers: [{ ...makeModifier('twist'), type: '__proto__' }] })])))).toThrow();
  });
});

describe('ritmo entre dois pontos', () => {
  const at = (ease: Ease, k: number, curve?: Handles) => keyedAt([{ t: 0, v: 0, ease, ...(curve && { curve }) }, { t: 2, v: 10, ease: 'linear' }], 0, k * 2) / 10;
  it('todo ritmo sai de um valor e chega no outro', () => { for (const e of EASES) { expect(at(e, 0)).toBeCloseTo(0, 5); expect(at(e, 1)).toBe(1); } });
  it('cada um tem o seu jeito', () => { expect(at('in', 0.5)).toBeLessThan(0.2); expect(at('out', 0.5)).toBeGreaterThan(0.8); expect(at('back', 0.7)).toBeGreaterThan(1.02); expect(at('bounce', 0.5)).toBeCloseTo(0.765625); expect(at('elastic', 0.15)).toBeGreaterThan(1.1); });
  it('a curva à mão segue as alças; sem elas, é igual à suave', () => {
    for (const k of [0.1, 0.35, 0.5, 0.8]) { expect(at('curve', k)).toBeCloseTo(at('smooth', k), 5); expect(at('curve', k, [0.2, 0.2, 0.7, 0.7])).toBeCloseTo(k, 5); }
    expect(at('curve', 0.5, [0.42, 0, 1, 1])).toBeCloseTo(0.3153, 3); // o mesmo ease-in do CSS
    expect(at('curve', 0.6, [0.3, 1.8, 0.6, 1.4])).toBeGreaterThan(1.1);
  });
  it('um ponto não passa pelos vizinhos nem sai da cena', () => { const keys = [0, 1, 2].map((t): Keyframe => ({ t, v: t, ease: 'smooth' })); expect(shiftKey(keys, 1, 9, 5, 3)[1]).toMatchObject({ t: 2 - 1 / 60, v: 5 }); expect(shiftKey(keys, 0, -4, 0, 3)[0].t).toBe(0); expect(shiftKey(keys, 2, 8, 0, 3)[2].t).toBe(3); expect(keys[1].v).toBe(1); });
});
