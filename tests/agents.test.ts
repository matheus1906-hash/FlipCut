import { describe, expect, it } from 'vitest';
import { FULL_EDIT, carryOut, propose, type Context } from '../src/core/agents/team';
import { beatsOf, type Facts, type Shot } from '../src/core/agents/facts';
import { INTENTS, MODEL_ACCURACY, secondsIn, understand } from '../src/core/agents/intent';
import { activeSide, clipEnd, mainTrack, makeClip, makeSide, newProject, projectDuration } from '../src/core/project';
import type { Media, Project } from '../src/core/types';
import type { Tones } from '../src/core/match';
import { validateProject } from '../src/core/validate';

const video: Media = { id: 'v', name: 'v', kind: 'video', size: 1, duration: 12, width: 1920, height: 1080, hasAudio: true, thumb: '' };
const song: Media = { ...video, id: 'm', name: 'm', kind: 'audio', duration: 20, width: 0, height: 0 };
const ramp = (low: number, high: number) => [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1].map(k => low + (high - low) * k);
const shot = (t: number, over: Partial<Shot> = {}): Shot => ({ t, tones: [ramp(0.05, 0.9), ramp(0.05, 0.85), ramp(0.03, 0.7)] as Tones, luma: 0.4, saturation: 0.4, sharp: 0.1, motion: 0.02, ...over });
const facts: Facts = { shots: Array.from({ length: 24 }, (_, i) => shot(i * 0.5, i >= 10 && i < 13 ? { sharp: 0.02 } : {})), cuts: [4] };
/** Fala com sílabas, e uma pausa de dois segundos. */
const speech = Float32Array.from({ length: 600 }, (_, i) => i >= 300 && i < 400 ? 0.0005 : i % 20 < 14 ? 0.12 : 0.002);
/** 120 batidas por minuto. */
const music = Float32Array.from({ length: 1000 }, (_, i) => 0.05 + 0.3 * Math.exp(-(i % 25) / 5));

function setup(): Context {
  const p: Project = { ...newProject(), media: [video, song] };
  mainTrack(p).clips = [makeClip(makeSide(video, { duration: 12 }))];
  p.tracks.find(t => t.kind === 'audio')!.clips = [makeClip(makeSide(song, { duration: 20 }))];
  return { project: p, factsOf: id => id === 'v' ? facts : undefined, levelsOf: id => id === 'v' ? speech : music, seconds: null, title: 'Teste' };
}
const run = (intents: Parameters<typeof propose>[0], over: Partial<Context> = {}) => {
  const c = { ...setup(), ...over }, plan = propose(intents, c), after = structuredClone(c.project);
  carryOut(after, plan);
  validateProject(structuredClone(after));
  return { plan, after, before: c.project };
};

describe('agentes', () => {
  it.each(INTENTS.map(i => [i]))('%s: a proposta não mexe no projeto e o resultado é válido', intent => {
    const c = setup(), copy = structuredClone(c.project);
    propose([intent], c);
    expect(c.project).toEqual(copy);
    run([intent]);
  });
  it('corta a pausa da fala sem deixar migalhas', () => {
    const { after } = run(['silence']);
    expect(projectDuration({ ...after, tracks: [mainTrack(after)] })).toBeCloseTo(10.12, 1);
    for (const c of mainTrack(after).clips) expect(activeSide(c).duration).toBeGreaterThan(0.3);
  });
  it('tira só o trecho fora de foco', () => {
    const { after } = run(['badshots']);
    const used = mainTrack(after).clips.map(c => [activeSide(c).in, activeSide(c).in + activeSide(c).duration]);
    expect(used.some(([a, b]) => a < 5.5 && b > 5.5)).toBe(false);
    expect(used.reduce((n, [a, b]) => n + b - a, 0)).toBeGreaterThan(9.5);
  });
  it('encurta para a duração pedida, com a música junto', () => {
    const { after } = run(['shorten'], { seconds: 6 });
    expect(clipEnd(mainTrack(after).clips.at(-1)!)).toBeCloseTo(6, 1);
    expect(projectDuration(after)).toBeCloseTo(6, 1);
  });
  it('põe os cortes na batida', () => {
    const c = setup();
    mainTrack(c.project).clips = [0, 1, 2].map(i => makeClip(makeSide(video, { in: i * 3, duration: 2.2 }), { start: i * 2.2 }));
    const { after } = run(['beat'], { project: c.project });
    for (const x of mainTrack(after).clips.slice(0, -1)) expect(clipEnd(x) * 2 % 1, 'meio segundo por batida').toSatisfy((v: number) => v < 0.1 || v > 0.9);
  });
  it('o Diretor não aplica nada duas vezes', () => {
    const first = run(FULL_EDIT), second = run(['colorfix', 'motion', 'voice'], { project: first.after });
    expect(second.plan).toEqual([]);
  });
  it('o Revisor avisa que não há som e acha clipe de um quadro', () => {
    const c = setup();
    c.project.tracks.find(t => t.kind === 'audio')!.clips = [];
    mainTrack(c.project).clips = [makeClip(makeSide({ ...video, hasAudio: false }, { duration: 2, volume: 0 })), makeClip(makeSide(video, { duration: 0.1, volume: 0 }), { start: 2 })];
    expect(run(['review'], { project: c.project }).plan.map(x => x.title.text)).toEqual(expect.arrayContaining(['O projeto não tem som', 'Clipes com menos de 5 quadros: {count}']));
  });
});

it('acha as batidas de uma música', () => {
  const beats = beatsOf(music), gaps = beats.slice(1).map((b, i) => b - beats[i]);
  expect(gaps.length).toBeGreaterThan(30);
  for (const g of gaps) expect(g).toBeCloseTo(0.5, 1);
  expect(beatsOf(new Float32Array(1000))).toEqual([]);
});

describe('pedidos escritos', () => {
  it('separa vários pedidos numa frase', () => {
    expect(understand('tira os silêncios, coloca legenda e deixa em preto e branco').intents.sort()).toEqual(['captions', 'mono', 'silence']);
    expect(understand('add subtitles, black and white').intents.sort()).toEqual(['captions', 'mono']);
  });
  it('lê a duração', () => {
    for (const [text, s] of [['deixa com 30 segundos', 30], ['shorten to 1 min 20 sec', 80], ['30秒に短くして', 30], ['em um minuto', 60], ['corta os silêncios', null]] as const) expect(secondsIn(text)).toBe(s);
  });
  it('não inventa tarefa para conversa fora do assunto', () => {
    for (const text of ['previsão do tempo', 'who is the president', '', '😀😀', 'a'.repeat(5000)]) expect(understand(text).intents).toEqual([]);
  });
  it('o modelo publicado mantém o acerto medido', () => { expect(MODEL_ACCURACY).toBeGreaterThan(0.8); });
});
