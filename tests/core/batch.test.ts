import { describe, expect, it } from 'vitest';
import { buildCut, channelsFor, noData, readData, seenKey, settled, titleFrom } from '../../src/core/batch';
import { captionClips } from '../../src/core/captions';
import { findMoments, questionsIn } from '../../src/core/highlights';
import { blockers, hasAiNote, kitById, packageOf } from '../../src/core/post';
import { activeSide, mainTrack } from '../../src/core/project';
import { LEVELS_PER_SECOND } from '../../src/core/silence';
import type { Media } from '../../src/core/types';
import { validateProject } from '../../src/core/validate';

const media: Media = { id: 'm1', name: 'v.mp4', size: 10, kind: 'video', duration: 60, width: 1920, height: 1080, hasAudio: true, thumb: '' };
const look = { from: 10, to: 30, fps: 30, framing: null, captions: [{ start: 1, end: 2, text: 'oi gente' }], language: 'pt', terms: [] };

describe('dados que acompanham o vídeo', () => {
  it('lê o mesmo formato que o programa entrega', () => {
    const p = buildCut('a', media, kitById('find')!, { ...noData(), values: { title: 'Caneca', product: 'Caneca térmica', price: 'R$ 10', link: 'https://x.com/a', number: '3', tags: 'a b' }, verified: true }, look);
    const pack = packageOf(p, { id: 'shorts', label: 'Shorts' }, { arquivos: { video: 'v', capa: null, legenda: null }, duracao: 1, largura: 1, altura: 1, bytes: 1, sha256: null, criado_em: '' });
    const back = readData(pack);
    expect(back.values).toMatchObject({ title: 'Caneca', product: 'Caneca térmica', price: 'R$ 10', link: 'https://x.com/a', number: '3', tags: '#a #b' });
    expect(back.verified).toBe(false);
  });
  it('ignora tipos errados e nunca marca a conferência sozinho', () => {
    for (const bad of [null, 'x', 3, [], { titulo: { a: 1 }, hashtags: 'x', achado: [], conferido: 'sim', publicidade: 'não', etiqueta: 9 }]) expect(readData(bad)).toEqual(noData());
    expect(readData({ conferido: true, etiqueta: 'Achado', titulo: 5 })).toMatchObject({ verified: true, tag: 'find', values: { title: '5' } });
  });
  it('tira o título do nome só quando ele diz alguma coisa', () => {
    expect(titleFrom('bella_no-parque.mp4')).toBe('Bella no parque');
    expect(titleFrom('20261230_cafe da vovó.mov')).toBe('Cafe da vovó');
    for (const none of ['VID_20261230_101010.mp4', 'IMG-4432.MOV', '2026-12-30 10-10-10.mkv']) expect(titleFrom(none), none).toBe('');
  });
});

describe('montar um corte', () => {
  it('sai em pé, com o trecho certo, legenda e textos do kit', () => {
    const p = buildCut('live 1', media, kitById('live')!, { ...noData(), values: { title: 'O susto' }, ai: true }, look), [clip] = mainTrack(p).clips;
    expect([p.width, p.height, activeSide(clip).in, activeSide(clip).duration]).toEqual([1080, 1920, 10, 20]);
    expect(captionClips(p)).toHaveLength(1);
    const texts = p.tracks.flatMap(t => t.clips.map(c => activeSide(c).text));
    expect(texts).toEqual(expect.arrayContaining(['O susto', 'GRAVADO', 'FEITO COM IA']));
    expect(hasAiNote(p)).toBe(true);
    expect(p.checks!.some(c => c.done)).toBe(false);
    expect(validateProject(structuredClone(p)).tracks).toEqual(p.tracks);
  });
  it('achado sem preço conferido continua preso', () => {
    const kit = kitById('find')!, values = { number: '1', product: 'Caneca', price: 'R$ 10', link: 'https://x.com/a' };
    expect(blockers(buildCut('a', media, kit, noData(), look)).map(b => b.kind)).toEqual(['field', 'field', 'field', 'field']);
    expect(blockers(buildCut('a', media, kit, { ...noData(), values }, look))).toEqual([{ kind: 'verify' }]);
    expect(blockers(buildCut('a', media, kit, { ...noData(), values, verified: true }, look))).toEqual([]);
  });
  it('só oferece canais em que a duração cabe', () => { expect(channelsFor(['shorts', 'tiktok', 'reels'], 300).map(a => a.id)).toEqual(['tiktok']); });
});

it('a pasta vigiada espera o arquivo parar de crescer e não repete', () => {
  const a = { name: 'a.mp4', size: 5, modified: 1 }, grown = { ...a, size: 9, modified: 2 };
  expect(settled([], [a], new Set())).toEqual([]);
  expect(settled([a], [grown], new Set())).toEqual([]);
  expect(settled([grown], [grown], new Set())).toEqual([grown]);
  expect(settled([grown], [grown], new Set([seenKey(grown)]))).toEqual([]);
});

describe('momentos de uma gravação longa', () => {
  const LONG = 600, levels = Float32Array.from({ length: LONG * LEVELS_PER_SECOND }, (_, i) => { const t = i / LEVELS_PER_SECOND; return t >= 200 && t < 203 ? 0.6 : t % 6 < 4 ? 0.05 : 0.0005; });
  const o = { length: 30, most: 5, marks: [], words: [] };
  it('acha onde o som sobe e corta nos silêncios', () => {
    const list = findMoments(levels, LONG, o), hit = list.find(m => m.clues.some(c => c.kind === 'burst'))!;
    expect(hit.from).toBeLessThan(200); expect(hit.to).toBeGreaterThan(203);
    expect(hit.to - hit.from).toBeGreaterThan(28); expect(hit.to - hit.from).toBeLessThan(39);
  });
  it('o que a pessoa marcou sempre entra, sem sobrepor trechos', () => {
    const list = findMoments(levels, LONG, { ...o, marks: [50, 400] });
    for (const t of [50, 400]) expect(list.some(m => m.from <= t && m.to > t && m.clues.some(c => c.kind === 'mark'))).toBe(true);
    for (let i = 1; i < list.length; i++) expect(list[i].from).toBeGreaterThanOrEqual(list[i - 1].to);
  });
  it('usa perguntas da fala e não inventa pista onde não há', () => {
    const words = [' Tudo', ' bem.', ' Você', ' faria', ' isso?'].map((text, i) => ({ text, start: 300 + i, end: 300.8 + i }));
    expect(questionsIn(words)).toEqual([{ t: 302, text: 'Você faria isso?' }]);
    expect(findMoments(levels, LONG, { ...o, words }).some(m => m.clues.some(c => c.kind === 'question'))).toBe(true);
    expect(findMoments(new Float32Array(LONG * LEVELS_PER_SECOND), LONG, o)).toEqual([]);
  });
  it('duas horas de gravação levam pouco tempo', () => {
    const big = Float32Array.from({ length: 7200 * LEVELS_PER_SECOND }, (_, i) => levels[i % levels.length]), began = performance.now();
    findMoments(big, 7200, { ...o, most: 12 });
    expect(performance.now() - began).toBeLessThan(8000);
  });
});
