import { describe, expect, it } from 'vitest';
import { frameFrom } from '../../src/engine/exporter';
import { sizesFor } from '../../src/engine/formats';
import { splitFrames } from '../../src/engine/segments';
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

describe('exportar só um trecho', () => {
  it('divide o trecho sem buracos nem sobras', () => {
    const pieces = splitFrames(500, 24, 3, 1200);
    expect(pieces[0].from).toBe(1200);
    expect(pieces.at(-1)!.to).toBe(1700);
    for (let i = 1; i < pieces.length; i++) expect(pieces[i].from).toBe(pieces[i - 1].to);
  });
  it('não leva um quadro do clipe de antes', () => {
    expect(frameFrom(5.008, 24)).toBe(121);
    expect(frameFrom(5, 24)).toBe(120);
    expect(frameFrom(0.1 + 0.2, 30)).toBe(9); // sobra de conta não conta como quadro
  });
  it('oferece o tamanho exato só para formatos fora do padrão', () => {
    expect(sizesFor({ width: 1920, height: 800 })[0]).toEqual([800, '1920 × 800']);
    expect(sizesFor({ width: 1080, height: 1920 })[0][0]).toBe(144);
  });
});
