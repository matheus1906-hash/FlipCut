import { describe, expect, it } from 'vitest';
import { setValue, toggleKey, valueAt } from '../../src/core/animate';
import { addCaptions, captionsOf, parseCaptions, toSrt } from '../../src/core/captions';
import { gradeOf } from '../../src/core/color';
import { splitClip } from '../../src/core/edit';
import { parseCube } from '../../src/core/lut';
import { gainAt, layersAt, spansOf, visualsAt } from '../../src/core/plan';
import { activeSide, findClip, makeNode, makeSide, newProject } from '../../src/core/project';
import { findSilences } from '../../src/core/silence';
import { Store } from '../../src/core/store';
import { add, sample, track } from './helpers';

describe('keyframes', () => {
  it('interpolam e seguram nas pontas', () => {
    const s = makeSide(null);
    toggleKey(s, 'x', 1);
    setValue(s, 'x', 3, 1);
    expect([0, 1, 2, 3, 9].map(t => valueAt(s, 'x', t))).toEqual([0, 0, 0.5, 1, 1]);
    toggleKey(s, 'x', 1); toggleKey(s, 'x', 3);
    expect(s.keys.x).toBeUndefined();
    expect(s.x).toBe(1);
  });
  it('a animação não pula no ponto do corte', () => {
    const p = sample();
    const a = add(p, 'main', 'a');
    toggleKey(activeSide(a), 'x', 0); setValue(activeSide(a), 'x', 10, 1);
    const before = valueAt(activeSide(a), 'x', 6);
    const right = findClip(p, splitClip(p, a.id, 5))!.clip;
    expect(valueAt(activeSide(right), 'x', 1)).toBeCloseTo(before);
  });
});

describe('plano de composição', () => {
  it('na transição, o clipe anterior continua por baixo', () => {
    const p = sample();
    const a = add(p, 'main', 'a'), b = add(p, 'main', 'b');
    b.transition = { type: 'dissolve', duration: 1 };
    const mid = layersAt(p, 10.5);
    expect(mid.map(l => l.clip.id)).toEqual([a.id, b.id]);
    expect(visualsAt(p, 10.5)[0].transition).toMatchObject({ type: 'dissolve', k: 0.5 });
    expect(mid[0].source).toBeCloseTo(9.98);
    expect(layersAt(p, 11.1)).toHaveLength(1);
  });
  it('trilha oculta não aparece e a muda não soa', () => {
    const p = sample();
    add(p, 'main', 'a');
    const main = track(p, 'main');
    main.hidden = true; main.muted = true;
    expect(layersAt(p, 1)).toEqual([]);
    expect(gainAt(main, spansOf(p, main)[0], 1)).toBe(0);
  });
  it('aplica fades', () => {
    const p = sample();
    Object.assign(activeSide(add(p, 'main', 'a')), { fadeIn: 2, fadeOut: 2 });
    const main = track(p, 'main'), [span] = spansOf(p, main);
    expect([0, 1, 5, 9].map(t => gainAt(main, span, t))).toEqual([0, 0.5, 1, 0.5]);
  });
});

describe('cor', () => {
  it('rodas neutras não alteram a imagem', () => {
    const g = gradeOf(makeNode());
    expect(g.gamma).toEqual([1, 1, 1]);
    expect(g.gain).toEqual([1, 1, 1]);
    expect(g.lift.every(v => v === 0)).toBe(true);
  });
  it('lê LUT .cube e recusa as defeituosas', () => {
    const body = Array(8).fill('0 0.5 1').join('\n');
    expect(parseCube(`TITLE "x"\n# c\nLUT_3D_SIZE 2\n${body}`).data).toHaveLength(24);
    for (const bad of ['', 'LUT_3D_SIZE 999', 'LUT_1D_SIZE 4', 'LUT_3D_SIZE 2\n0 0 0', `LUT_3D_SIZE 2\n${body}\n0 0 0`, 'LUT_3D_SIZE 2\n0 x 0']) {
      expect(() => parseCube(bad)).toThrow();
    }
  });
});

describe('legendas', () => {
  const srt = '1\r\n00:00:01,000 --> 00:00:02,500\r\nOlá <i>mundo</i>\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nDuas\r\nlinhas\r\n';
  it('ida e volta preserva tempos e texto', () => {
    const p = newProject();
    addCaptions(p, parseCaptions(srt));
    expect(parseCaptions(toSrt(captionsOf(p)))).toEqual([
      { start: 1, end: 2.5, text: 'Olá mundo' }, { start: 3, end: 4, text: 'Duas\nlinhas' }]);
  });
  it('aceita WebVTT e recusa arquivo sem legendas', () => {
    expect(parseCaptions('WEBVTT\n\n00:01.000 --> 00:02.000 align:start\noi')).toEqual([{ start: 1, end: 2, text: 'oi' }]);
    expect(() => parseCaptions('nada aqui')).toThrow();
  });
});

it('encontra silêncios com respiro, ignorando pausas curtas', () => {
  const levels = new Float32Array(500).fill(0.2);
  levels.fill(0, 100, 200); levels.fill(0, 300, 310);
  const [range, ...rest] = findSilences(levels);
  expect(range[0]).toBeCloseTo(2.12); expect(range[1]).toBeCloseTo(3.88);
  expect(rest).toEqual([]);
});

it('um gesto contínuo é um único passo no histórico', () => {
  const s = new Store();
  s.live(q => { q.name = 'x'; }); s.live(q => { q.name = 'xy'; });
  s.undo();
  expect(s.project.name).toBe('Projeto sem título');
  expect(s.canUndo).toBe(false);
  s.redo();
  expect(s.project.name).toBe('xy');
});
