import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../../src/core/catalog/effects';
import { LOOKS, nodeFromLook } from '../../src/core/catalog/looks';
import { TRANSITIONS } from '../../src/core/catalog/transitions';
import { isNeutral, rgbToHsl } from '../../src/core/color';
import { sampleCurve, sampleHueCurve } from '../../src/core/curves';
import { spansBetween } from '../../src/core/plan';
import { activeSide, makeNode } from '../../src/core/project';
import { DraftGovernor, Pace, QualityGovernor, budgetFor, frameCacheBytes, workersFor } from '../../src/core/resources';
import { validateProject } from '../../src/core/validate';
import { add, sample, track } from './helpers';

describe('curvas', () => {
  const line = (x: number) => x;
  it('sem pontos, não altera', () => {
    expect([...sampleCurve([], 3, line)]).toEqual([0, 0.5, 1]);
    expect(sampleHueCurve([], 4).every(v => v === 0.5)).toBe(true);
  });
  it('passa pelos pontos e nunca ondula', () => {
    const s = sampleCurve([{ x: 0, y: 0 }, { x: 0.25, y: 0.1 }, { x: 0.75, y: 0.9 }, { x: 1, y: 1 }], 101, line);
    expect(s[25]).toBeCloseTo(0.1); expect(s[75]).toBeCloseTo(0.9);
    for (let i = 1; i < s.length; i++) expect(s[i]).toBeGreaterThanOrEqual(s[i - 1]);
  });
  it('a curva de matiz fecha a volta', () => {
    const s = sampleHueCurve([{ x: 0.02, y: 0.9 }, { x: 0.5, y: 0.5 }], 256);
    expect(Math.abs(s[0] - s[255])).toBeLessThan(0.03);
  });
});

describe('nós e catálogos', () => {
  it('nó novo é neutro; qualquer ajuste deixa de ser', () => {
    expect(isNeutral(makeNode())).toBe(true);
    expect(isNeutral({ ...makeNode(), exposure: 0.1 })).toBe(false);
    for (const look of LOOKS) expect(isNeutral(nodeFromLook(look)), look.id).toBe(false);
  });
  it('ids únicos e valores iniciais dentro da faixa', () => {
    for (const list of [EFFECTS, TRANSITIONS, LOOKS]) expect(new Set(list.map(x => x.id)).size).toBe(list.length);
    for (const e of EFFECTS) {
      expect(e.params.length, e.id).toBeLessThanOrEqual(e.category === 'Gráficos' ? 8 : 4);
      for (const p of e.params) expect(p.initial >= p.min && p.initial <= p.max, `${e.id}: ${p.label}`).toBe(true);
    }
  });
  it('converte cores para o qualificador', () => {
    expect(rgbToHsl([0, 1, 0])[0]).toBeCloseTo(1 / 3);
    expect(rgbToHsl([0.5, 0.5, 0.5])[1]).toBe(0);
  });
});

describe('projetos', () => {
  it('abre projetos da versão 0.2, com uma cor por clipe', () => {
    const p = structuredClone(sample()) as any;
    add(p, 'main', 'a');
    const side = p.tracks[1].clips[0].sides[0];
    const { id: _id, name: _name, on: _on, mix: _mix, curves: _c, window: _w, qualifier: _q, ...old } = side.nodes[0];
    side.color = { ...old, exposure: 0.4 };
    for (const key of ['nodes', 'effects', 'mask', 'adjust']) delete side[key];
    const [node] = activeSide(validateProject(p).tracks[1].clips[0]).nodes;
    expect(node).toMatchObject({ exposure: 0.4, on: true, mix: 1 });
  });
  it('guarda efeito desconhecido, recusa nome inválido e limita os valores', () => {
    const p = sample();
    const side = activeSide(add(p, 'main', 'a'));
    side.effects = [{ type: 'pixelate', on: true, values: [99] }];
    expect(activeSide(validateProject(structuredClone(p)).tracks[1].clips[0]).effects[0].values).toEqual([1]);
    // Um plugin que falta não pode impedir o projeto de abrir, mas o nome dele precisa ser simples.
    side.effects = [{ type: 'plugin-ausente', on: true, values: [2] }];
    expect(activeSide(validateProject(structuredClone(p)).tracks[1].clips[0]).effects[0]).toEqual(side.effects[0]);
    side.effects = [{ type: '../fora', on: true, values: [] }];
    expect(() => validateProject(p)).toThrow();
  });
});

it('acha clipes por busca, incluindo o que sai na transição', () => {
  const p = sample();
  const clips = [add(p, 'main', 'b'), add(p, 'main', 'b'), add(p, 'main', 'b')];
  clips[1].transition = { type: 'dissolve', duration: 1 };
  const at = (t: number) => spansBetween(p, track(p, 'main'), t, t).map(s => clips.indexOf(s.clip));
  expect([0, 4.5, 5.5, 9, 12].map(at)).toEqual([[0], [0, 1], [1], [2], []]);
});

describe('uso da máquina', () => {
  it('sempre deixa núcleos e memória para o sistema', () => {
    for (const cores of [2, 4, 8, 16, 32]) for (const memoryGB of [4, 8, 16, 64]) for (const usage of ['light', 'balanced', 'max'] as const) {
      const b = budgetFor({ cores, memoryGB }, usage);
      expect(b.reservedCores).toBeGreaterThanOrEqual(1);
      expect(memoryGB - b.memoryGB).toBeGreaterThanOrEqual(2);
      expect(workersFor(b, 7680, 4320)).toBeGreaterThanOrEqual(1);
    }
  });
  it('máquina melhor e mais permissão significam mais exportações simultâneas', () => {
    const count = (cores: number, usage: 'light' | 'max') => workersFor(budgetFor({ cores, memoryGB: 32 }, usage), 1920, 1080);
    expect(count(16, 'max')).toBeGreaterThan(count(16, 'light'));
    expect(count(16, 'max')).toBeGreaterThan(count(4, 'max'));
  });
  /** Simula uma máquina cujo ritmo depende de quantos trabalhos correm juntos. */
  const settle = (speedOf: (workers: number) => number, first: number, most: number) => {
    const pace = new Pace(first, most);
    for (let now = 1, i = 0; i < 20000; i++) pace.frame(now += 1000 / speedOf(pace.workers));
    return pace.workers;
  };
  it('a exportação soma trabalhos enquanto o ritmo sobe e para onde a máquina rende mais', () => {
    expect(settle(n => 10 * n, 2, 12)).toBe(12);
    expect(settle(n => 10 * Math.min(n, 5), 2, 12)).toBe(5);
    expect(settle(n => 40 - 5 * n, 3, 12)).toBe(3);
  });
  it('depois de uma recusa da placa, não insiste', () => {
    const pace = new Pace(4, 8);
    pace.refuse(3);
    for (let now = 1, i = 0; i < 5000; i++) expect(pace.frame(now += 5)).toBe(0);
    expect(pace.workers).toBe(3);
  });
  it('os quadros guardados nunca passam da memória liberada', () => {
    for (const memoryGB of [4, 8, 16, 128]) { const b = budgetFor({ cores: 8, memoryGB }, 'max'); expect(frameCacheBytes(b)).toBeLessThanOrEqual(b.memoryGB * 2 ** 29); }
  });
  it('a nitidez cai rápido e volta devagar', () => {
    const g = new QualityGovernor(1);
    for (let i = 0; i < 6; i++) g.report(30, 16);
    expect(g.scale).toBe(0.75);
    for (let i = 0; i < 119; i++) g.report(2, 16);
    expect(g.scale).toBe(0.75);
    g.report(2, 16);
    expect(g.scale).toBe(1);
  });
});

describe('nitidez durante um arraste', () => {
  it('cai quando os quadros demoram e volta ao soltar', () => {
    const g = new DraftGovernor();
    for (const t of [1000, 1016, 1032, 1048]) g.report(true, t);
    expect(g.scale).toBe(1);
    for (const t of [1100, 1150, 1200]) g.report(true, t);
    expect(g.scale).toBe(0.5);
    g.report(false, 1250);
    expect(g.scale).toBe(1);
  });
  it('mão parada não conta como lentidão', () => {
    const g = new DraftGovernor();
    for (const t of [1000, 2000, 3000, 4000, 5000]) g.report(true, t);
    expect(g.scale).toBe(1);
  });
});
