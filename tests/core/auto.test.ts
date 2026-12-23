import { describe, expect, it } from 'vitest';
import { sampleCurve } from '../../src/core/curves';
import { balancedTones, matchNode, tonesOf } from '../../src/core/match';
import { duckClip, levelClips } from '../../src/core/mix';
import { activeSide } from '../../src/core/project';
import { validateProject } from '../../src/core/validate';
import { valueAt } from '../../src/core/animate';
import { add, sample } from './helpers';

/** Rampa de cinza com um ganho por canal: simula uma luz colorida. */
const ramp = (gains: [number, number, number]) => Uint8ClampedArray.from({ length: 256 * 4 }, (_, i) => i % 4 === 3 ? 255 : (20 + (i >> 2) * 0.7) * gains[i % 4]);

describe('cor automática', () => {
  const warm = tonesOf(ramp([1, 0.8, 0.5]))!, neutral = tonesOf(ramp([1, 1, 1]))!;
  const apply = (points: { x: number; y: number }[], v: number) => sampleCurve(points, 256, x => x)[Math.round(v * 255)];

  it('não mede uma tela preta', () => expect(tonesOf(new Uint8ClampedArray(400))).toBeNull());
  it('iguala um plano quente a um neutro', () => {
    const { curves } = matchNode(warm, neutral, 'x');
    for (const i of [2, 3, 4]) {
      expect(apply(curves.red, warm[0][i])).toBeCloseTo(neutral[0][i], 1);
      expect(apply(curves.blue, warm[2][i])).toBeCloseTo(neutral[2][i], 1);
    }
  });
  it('o equilíbrio deixa os três canais iguais', () => {
    const { curves } = matchNode(warm, balancedTones(warm), 'x');
    const [r, g, b] = (['red', 'green', 'blue'] as const).map((c, ch) => apply(curves[c], warm[ch][3]));
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(0.04);
  });
  it('as curvas nunca invertem os tons', () => {
    for (const points of Object.values(matchNode(warm, balancedTones(warm), 'x').curves)) {
      const s = sampleCurve(points, 256, x => x);
      expect(s.every((v, i) => !i || v >= s[i - 1] - 1e-4)).toBe(true);
    }
  });
});

describe('volume automático', () => {
  // Fala entre 2 s e 4 s do vídeo "a"; música constante em "s".
  const levels: Record<string, Float32Array> = {
    a: Float32Array.from({ length: 500 }, (_, i) => i >= 100 && i < 200 ? 0.1 : 0), s: new Float32Array(1000).fill(0.4),
  };
  it('baixa a música só durante a fala e gera um projeto válido', () => {
    const p = sample();
    add(p, 'main', 'a');
    const music = add(p, 'audio', 's', 0);
    expect(duckClip(p, music.id, id => levels[id])).toBe(1);
    const side = activeSide(music);
    expect(valueAt(side, 'volume', 1)).toBe(1);
    expect(valueAt(side, 'volume', 3)).toBeLessThan(0.3);
    expect(valueAt(side, 'volume', 6)).toBe(1);
    expect(validateProject(JSON.parse(JSON.stringify(p)))).toEqual(p);
    // Repetir não abaixa mais ainda.
    duckClip(p, music.id, id => levels[id]);
    expect(valueAt(side, 'volume', 1)).toBe(1);
  });
  it('nivela os clipes sem mexer em volume zerado', () => {
    const p = sample();
    const speech = add(p, 'main', 'a'), music = add(p, 'audio', 's', 0);
    expect(levelClips(p, id => levels[id])).toBe(2);
    expect(0.1 * activeSide(speech).volume).toBeCloseTo(0.4 * activeSide(music).volume, 3);
    activeSide(music).volume = 0;
    expect(levelClips(p, id => levels[id])).toBe(1);
  });
});
