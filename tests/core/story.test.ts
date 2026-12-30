import { describe, expect, it } from 'vitest';
import { breaksBetween, isPlainMove, sightOf } from '../../src/core/continuity';
import { media as makeMedia, sample } from './helpers';
import { makeClip, makeSide, mainTrack } from '../../src/core/project';
import { emptyIndex, joinThings, matches, search, tagsOf } from '../../src/core/search';
import { isStill } from '../../src/engine/search-index';
import { gapsIn, makeStoryScene, shotsOfStory } from '../../src/core/story';
import type { Subject } from '../../src/core/subjects';
import { THINGS, readThings } from '../../src/core/things';
import type { Media } from '../../src/core/types';

const say = (s: string) => s;
describe('busca', () => {
  it('ignora acento e caixa, e aceita começo de palavra', () => {
    expect(matches('Olha o CÃO na praça', 'cao praca')).toBe(true);
    expect(matches('cachorro', 'cach')).toBe(true);
    expect(matches('escachorro', 'cach')).toBe(false);
    expect(matches('犬が走る', '走る')).toBe(true);
    expect(matches('qualquer coisa', ' ! ')).toBe(false);
  });
  it('junta o mesmo objeto visto seguido, mesmo com uma falha no meio', () => {
    const looks = [[16], [16], [], [16], [], [], [], [16, 0]].map((ids, i) => ({ t: i + 0.5, ids }));
    expect(joinThings(looks, 1, 8).filter(x => x.id === 16).map(x => [x.from, x.to])).toEqual([[0, 4.5], [7, 8]]);
  });
  it('acha por fala, texto, objeto e cena, e diz onde está na edição', () => {
    const p = sample(), media: Media = { ...makeMedia('passeio', 20), name: 'IMG_1.mp4' };
    p.media = [media];
    for (const t of p.tracks) t.clips = [];
    mainTrack(p).clips = [makeClip(makeSide(media, { in: 8, duration: 4 }), { start: 3 })];
    const index = { ...emptyIndex(1), speech: [{ from: 9, to: 11, text: 'olha essa caneca' }], texts: [{ from: 0, to: 2, text: 'PROMOÇÃO' }], things: [{ from: 10, to: 12, id: THINGS.indexOf('cachorro') }], scenes: [{ from: 0, to: 5, tags: ['dark' as const] }] };
    const find = (q: string) => search(p, new Map([['passeio', index]]), q, say).map(x => [x.kind, x.at]);
    expect(find('caneca')).toEqual([['speech', 4]]);
    expect(find('promocao')).toEqual([['text', null]]);
    expect(find('cão')).toEqual([['thing', 5]]);
    expect(find('cena escura')).toEqual([['scene', null]]);
    expect(find('img')).toEqual([['name', 3]]);
    expect(find('girafa')).toEqual([]);
  });
  it('dá nome à cor e à luz da cena', () => {
    const flat = (r: number, g: number, b: number) => Uint8ClampedArray.from(Array.from({ length: 64 }, () => [r, g, b, 255]).flat());
    expect(tagsOf(flat(10, 10, 12), 1)).toEqual(['dark', 'gray']);
    expect(tagsOf(flat(40, 90, 230), 0)).toEqual(['blue', 'empty']);
    expect(tagsOf(flat(240, 240, 240), 1)).toEqual(['bright', 'gray']);
  });
  it('lê as classes da rede sem repetir e sem palpite fraco', () => {
    const out = new Float32Array(3 * 85), put = (row: number, there: number, id: number, sure: number) => { out[row * 85 + 4] = there; out[row * 85 + 5 + id] = sure; };
    put(0, 0.9, 16, 0.9); put(1, 0.9, 16, 0.8); put(2, 0.5, 41, 0.5);
    expect(readThings(out)).toEqual([16]);
  });
});

describe('texto parado', () => {
  const frame = (dots: number, noise = 0) => { const out = new Uint8ClampedArray(160 * 90 * 4).fill(100 + noise); for (let i = 0; i < dots; i++) out[i * 4 + 1] = 255; return out; };
  it('ruído não conta como mudança, letra nova conta', () => { expect(isStill(frame(0), frame(0, 8))).toBe(true); expect(isStill(frame(0), frame(30))).toBe(false); });
});

describe('continuidade', () => {
  const W = 40, H = 40, body: Subject = { kind: 'person', score: 1, box: { x: 0.25, y: 0.1, width: 0.5, height: 0.9 } };
  const draw = (back: number[], shirt: number[]) => { const out = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out.set([...(x >= 10 && x < 30 && y >= 4 ? shirt : back), 255], (y * W + x) * 4); return out; };
  const look = (back: number[], shirt: number[], who: Subject[] = [body]) => sightOf(draw(back, shirt), W, H, who);
  const room = [120, 150, 110], street = [70, 90, 200], red = [200, 30, 30], blue = [30, 60, 200];
  it('não acusa o mesmo plano nem um pequeno ruído de cor', () => {
    expect(breaksBetween(look(room, red), look(room, red))).toEqual([]);
    expect(breaksBetween(look(room, red), look([124, 151, 114], [205, 36, 34]))).toEqual([]);
  });
  it('vê a roupa trocar no mesmo lugar e em outro lugar', () => {
    expect(breaksBetween(look(room, red), look(room, blue))).toEqual(['clothes']);
    expect(breaksBetween(look(room, red), look(street, blue))).toContain('clothes');
  });
  it('trocar só de cenário é um corte normal', () => { const list = breaksBetween(look(room, red), look(street, red)); expect(list).toEqual(['place']); expect(isPlainMove(list)).toBe(true); });
  it('vê a luz cair no mesmo cenário sem culpar a roupa', () => expect(breaksBetween(look([150, 160, 145], red), look([90, 96, 87], [110, 16, 16]))).toEqual(['light']));
  it('vê quem aparece trocar, e quando some alguém', () => {
    expect(breaksBetween(look(room, red), look(room, red, [{ ...body, kind: 'animal' }]))).toEqual(['who']);
    expect(breaksBetween(look(room, red), look(room, red, [body, { ...body, box: { x: 0, y: 0.5, width: 0.1, height: 0.2 } }]))).toEqual(['count']);
  });
});

describe('história', () => {
  const scenes = [makeStoryScene({ title: 'A caixa', hook: 'Um barulho no escuro', goal: 'Bella procura', who: 'Bella', line: 'Quem está aí?', turn: 'A caixa abre sozinha' }), makeStoryScene({ title: 'Fuga', goal: 'Ela corre' })];
  it('cada parte preenchida vira um plano, na ordem de quem assiste', () => {
    const shots = shotsOfStory(scenes);
    expect(shots.map(s => s.action)).toEqual(['Um barulho no escuro', 'Bella procura', 'Bella: Quem está aí?', 'A caixa abre sozinha', 'Ela corre']);
    expect(shots.map(s => s.scene)).toEqual([...Array.from({ length: 4 }, () => '1. A caixa'), '2. Fuga']);
  });
  it('refazer mantém o desenho do plano que não mudou', () => { const old = shotsOfStory(scenes); old[1].picture = 'foto'; expect(shotsOfStory([{ ...scenes[0], turn: 'Outra coisa' }], old).map(s => s.picture)).toEqual([null, 'foto', null, null]); });
  it('aponta só o que falta de fato', () => {
    expect(gapsIn(scenes, 60)).toEqual([]);
    expect(gapsIn([], 60)).toEqual([]);
    expect(gapsIn([makeStoryScene({ title: 'X', line: 'palavra '.repeat(60) })], 20).map(g => g.gap)).toEqual(['noHook', 'noTurn', 'noGoal', 'talky', 'long']);
  });
});
