import { describe, expect, it } from 'vitest';
import { SCENES } from '../../src/core/catalog/scenes';
import { cube } from '../../src/core/mesh';
import { makeModifier } from '../../src/core/modifiers';
import { makeRule } from '../../src/core/rules';
import { makeScene, makeSolid, solidAt } from '../../src/core/scene';
import { dropMoment, duplicate, flipKey, keyAll, momentsOf, moveMoment, remove, setKeyed, tree } from '../../src/core/scene-edit';
import { makeClip, makeSide, newProject } from '../../src/core/project';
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
