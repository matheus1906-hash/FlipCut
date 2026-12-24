import { describe, expect, it } from 'vitest';
import { InvalidProject, validateProject } from '../../src/core/validate';
import { PLUGIN_LIMIT, parsePlugin } from '../../src/core/plugins';
import { effectById } from '../../src/core/catalog/effects';
import { transitionById } from '../../src/core/catalog/transitions';
import { makeScene, makeSolid } from '../../src/core/scene';
import { activeSide } from '../../src/core/project';
import { add, sample } from '../core/helpers';

const isf = (info: object, body = 'void main(){ gl_FragColor = IMG_THIS_PIXEL(inputImage); }') => `/*${JSON.stringify(info)}*/\n${body}`;
const image = { NAME: 'inputImage', TYPE: 'image' };

describe('plugin não confiável', () => {
  it.each<[string, string, string]>([
    ['arquivo gigante', 'a.fs', ' '.repeat(PLUGIN_LIMIT + 1)],
    ['texto qualquer', 'a.fs', 'alert(1)'],
    ['JSON quebrado', 'a.fs', '/*{"INPUTS":[*/ void main(){}'],
    ['nome de controle com código', 'a.fs', isf({ INPUTS: [image, { NAME: 'x\n#define main', TYPE: 'float' }] })],
    ['controles demais', 'a.fs', isf({ INPUTS: [image, ...Array.from({ length: 200 }, (_, i) => ({ NAME: `p${i}`, TYPE: 'float' }))] })],
    ['imagem de fora', 'a.fs', isf({ INPUTS: [image, { NAME: 'outra', TYPE: 'image' }] })],
    ['arquivo importado', 'a.fs', isf({ INPUTS: [image], IMPORTED: { logo: { PATH: '/etc/passwd' } } })],
    ['textura externa em transição', 'a.glsl', 'uniform sampler2D luma; vec4 transition(vec2 p){ return vec4(0.); }'],
  ])('recusa: %s', (_, name, text) => { expect(() => parsePlugin(name, text)).toThrow(); });

  it('nunca toma o lugar de um efeito ou transição do app', () => {
    for (const name of ['invert.fs', '../../invert.fs', '__proto__.fs', 'constructor.fs']) {
      const { type } = parsePlugin(name, isf({ INPUTS: [image] }));
      expect(type.id).toMatch(/^isf-[a-z0-9-]+$/);
      expect(effectById(type.id) ?? null).toBeNull();
    }
    const { type } = parsePlugin('dissolve.glsl', 'vec4 transition(vec2 p){ return mix(getFromColor(p), getToColor(p), progress); }');
    expect(type.id).toBe('glt-dissolve');
    expect(transitionById(type.id) ?? null).toBeNull();
  });

  it('limites absurdos viram números que os controles aceitam', () => {
    const { type } = parsePlugin('a.fs', isf({ INPUTS: [image, { NAME: 'v', TYPE: 'float', MIN: 5, MAX: -5, DEFAULT: 'x' }] }));
    const [p] = (type as { params: { min: number; max: number; initial: number }[] }).params;
    expect(p.max).toBeGreaterThan(p.min);
    expect(p.initial).toBeGreaterThanOrEqual(p.min);
    expect(p.initial).toBeLessThanOrEqual(p.max);
  });
});

describe('cena 3D não confiável', () => {
  const withScene = (change: (s: any) => void) => {
    const p = sample(), side = activeSide(add(p, 'main', 'a'));
    side.scene = makeScene([makeSolid('box')]);
    const copy = structuredClone(p) as any;
    change(copy.tracks.flatMap((t: any) => t.clips)[0].sides[0].scene);
    return copy;
  };
  it('uma cena válida passa', () => { expect(() => validateProject(withScene(() => {}))).not.toThrow(); });
  it.each<[string, (s: any) => void]>([
    ['objetos demais', s => { s.solids = Array(5000).fill(s.solids[0]); }],
    ['objeto desconhecido', s => { s.solids[0].kind = '__proto__'; }],
    ['acabamento desconhecido', s => { s.solids[0].finish = 'constructor'; }],
    ['mídia que não existe', s => { s.solids[0].media = ['fantasma']; }],
  ])('recusa: %s', (_, change) => { expect(() => validateProject(withScene(change))).toThrow(InvalidProject); });
  it('quantidade de cópias tem teto', () => {
    const p = validateProject(withScene(s => { s.solids[0].count = 1e9; }));
    expect(activeSide(p.tracks.flatMap(t => t.clips)[0]).scene!.solids[0].count).toBeLessThanOrEqual(500);
  });
});
