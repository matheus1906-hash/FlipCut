import { describe, expect, it } from 'vitest';
import { hexToInk, inkToHex } from '../../src/core/catalog/effects-graphics';
import { EFFECTS, effectById } from '../../src/core/catalog/effects';
import { GRAPHICS, sideOfGraphic } from '../../src/core/catalog/graphics';
import { SCENES } from '../../src/core/catalog/scenes';
import { TRANSITIONS } from '../../src/core/catalog/transitions';
import { POLYTOPES, polytopeEdges, turn4 } from '../../src/engine/hyper';

describe('formas de quatro dimensões', () => {
  it.each([['tesseract', 16, 32], ['simplex', 5, 10], ['orthoplex', 8, 24], ['icositetrachoron', 24, 96]] as const)('%s tem os vértices e as arestas certos', (kind, points, edges) => {
    expect(POLYTOPES[kind]).toHaveLength(points);
    expect(polytopeEdges(kind)).toHaveLength(edges);
  });
  it('girar não muda o tamanho', () => {
    for (const p of POLYTOPES.tesseract) expect(Math.hypot(...turn4(p, 1.7, 0.6))).toBeCloseTo(Math.hypot(...p), 9);
  });
});

describe('gráficos prontos', () => {
  it('todos usam um efeito que existe, com valores dentro do limite', () => {
    for (const g of GRAPHICS) for (const e of sideOfGraphic(g).effects) {
      const type = effectById(e.type);
      expect(type, g.id).toBeTruthy();
      expect(e.values, g.id).toHaveLength(type!.params.length);
      e.values.forEach((v, i) => { expect(v, `${g.id} ${type!.params[i].label}`).toBeGreaterThanOrEqual(type!.params[i].min); expect(v, `${g.id} ${type!.params[i].label}`).toBeLessThanOrEqual(type!.params[i].max); });
    }
  });
  it('a cor escolhida volta igual', () => {
    for (const hex of ['#ffb224', '#4fc9de', '#ffffff', '#000000', '#7a1fa2']) {
      const back = inkToHex(hexToInk(hex));
      for (const i of [1, 3, 5]) expect(Math.abs(parseInt(back.slice(i, i + 2), 16) - parseInt(hex.slice(i, i + 2), 16))).toBeLessThanOrEqual(3);
    }
  });
  it('nenhum código se repete no catálogo', () => {
    for (const list of [GRAPHICS, EFFECTS, TRANSITIONS, SCENES] as { id: string }[][]) expect(new Set(list.map(x => x.id)).size).toBe(list.length);
  });
});
