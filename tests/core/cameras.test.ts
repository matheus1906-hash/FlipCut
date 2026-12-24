import { describe, expect, it } from 'vitest';
import { CAMERA_PROFILES, toLinear } from '../../src/core/catalog/cameras';
import reference from '../fixtures/camera-log.json';

// Valores calculados pela biblioteca Colour Science (Python), independente do FlipCut.
describe('perfis de câmera', () => {
  it.each(CAMERA_PROFILES.map(p => [p.id, p] as const))('%s decodifica como a referência', (id, profile) => {
    const expected = (reference.linear as Record<string, number[]>)[id.replace('-cine', '')];
    reference.x.forEach((x, i) => expect(Math.abs(toLinear(profile, x) - expected[i])).toBeLessThan(1e-3 + Math.abs(expected[i]) * 2e-3));
  });
  it('o branco continua branco', () => {
    for (const { id, matrix } of CAMERA_PROFILES) for (const r of [0, 3, 6]) expect(Math.abs(matrix[r] + matrix[r + 1] + matrix[r + 2] - 1), id).toBeLessThan(2e-3);
  });
});
