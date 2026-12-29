import { describe, expect, it } from 'vitest';
import { STRIP_TICK, stripTime } from '../../src/engine/filmstrips';

describe('quadrinhos da linha do tempo', () => {
  it('zooms parecidos usam os mesmos quadros', () => {
    expect(stripTime(10.1, 1.1, 60)).toBe(stripTime(10.1, 1.9, 60));
    expect(stripTime(10.1, 0.01, 60)).toBe(10);
  });
  it('nunca pede um instante fora do vídeo', () => {
    for (const t of [-5, 0, 3.99, 4, 900]) for (const step of [0.001, 0.3, 7, 1000]) {
      const at = stripTime(t, step, 4.1);
      expect(at).toBeGreaterThanOrEqual(0);
      expect(at).toBeLessThanOrEqual(4.1);
      expect(at % STRIP_TICK).toBe(0);
    }
  });
});
