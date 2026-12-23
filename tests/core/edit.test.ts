import { beforeEach, describe, expect, it } from 'vitest';
import * as E from '../../src/core/edit';
import { activeSide, clipEnd, findClip, sourceTime } from '../../src/core/project';
import type { Project } from '../../src/core/types';
import { add, layout, sample, track } from './helpers';

let p: Project;
beforeEach(() => { p = sample(); });
const get = (id: string | null) => findClip(p, id)!.clip;

describe('trilha magnética', () => {
  it('encosta os clipes e fecha buracos ao apagar', () => {
    const a = add(p, 'main', 'a'); add(p, 'main', 'b');
    expect(layout(p, 'main')).toEqual([[0, 10], [10, 14]]);
    E.removeClip(p, a.id);
    expect(layout(p, 'main')).toEqual([[0, 4]]);
  });
  it('reordena nos dois sentidos', () => {
    const a = add(p, 'main', 'a'), b = add(p, 'main', 'b');
    const order = () => track(p, 'main').clips.map(c => c.id);
    E.moveClip(p, a.id, track(p, 'main').id, 3);
    expect(order()).toEqual([b.id, a.id]);
    E.moveClip(p, a.id, track(p, 'main').id, 1);
    expect(order()).toEqual([a.id, b.id]);
  });
});

describe('clipes conectados', () => {
  it('acompanham a principal ao apagar, aparar e mudar velocidade', () => {
    const a = add(p, 'main', 'b'), b = add(p, 'main', 'a');
    const title = add(p, 'video', 'b', 6);
    E.trimClip(p, b.id, 'start', 1);
    expect(title.start).toBe(5);
    E.removeClip(p, a.id);
    expect(title.start).toBe(1);
    E.setSpeed(p, b.id, 0.5);
    expect(title.start).toBe(2);
  });
  it('desconectado fica parado', () => {
    const a = add(p, 'main', 'b'); add(p, 'main', 'a');
    const music = add(p, 'audio', 's', 5);
    music.linked = false;
    E.removeClip(p, a.id);
    expect(music.start).toBe(5);
  });
  it('mover o próprio clipe conectado funciona', () => {
    add(p, 'main', 'a');
    const title = add(p, 'video', 'b', 1);
    E.moveClip(p, title.id, track(p, 'video').id, 4);
    expect(title.start).toBe(4);
  });
});

describe('trilhas livres', () => {
  it('mantêm buracos e empurram colisões', () => {
    add(p, 'video', 'b', 2); add(p, 'video', 'b', 4);
    expect(layout(p, 'video')).toEqual([[2, 6], [6, 10]]);
  });
  it('áudio não entra em trilha de vídeo', () => {
    const s = add(p, 'audio', 's', 0);
    E.moveClip(p, s.id, track(p, 'main').id, 0);
    expect(track(p, 'main').clips).toHaveLength(0);
  });
});

describe('trim', () => {
  it('respeita os limites da mídia', () => {
    const a = add(p, 'main', 'a');
    E.trimClip(p, a.id, 'end', 5);
    expect(activeSide(a).duration).toBe(10);
    E.trimClip(p, a.id, 'start', 3);
    expect(activeSide(a)).toMatchObject({ in: 3, duration: 7 });
    E.trimClip(p, a.id, 'start', -9);
    expect(activeSide(a)).toMatchObject({ in: 0, duration: 10 });
  });
  it('roll move só o ponto de corte', () => {
    const a = add(p, 'main', 'a'), b = add(p, 'main', 'a');
    E.trimClip(p, a.id, 'end', -3); E.trimClip(p, b.id, 'start', 4);
    E.rollEdit(p, b.id, 2);
    expect(layout(p, 'main')).toEqual([[0, 9], [9, 13]]);
    expect(activeSide(b).in).toBe(6);
    E.rollEdit(p, b.id, 99);
    expect(layout(p, 'main')).toEqual([[0, 10], [10, 13]]);
  });
  it('slip troca o trecho sem mover o clipe', () => {
    const a = add(p, 'main', 'a');
    E.trimClip(p, a.id, 'end', -6);
    E.slipClip(p, a.id, 99);
    expect(activeSide(a)).toMatchObject({ in: 6, duration: 4 });
  });
});

describe('corte', () => {
  it('continua do mesmo ponto da mídia', () => {
    const a = add(p, 'main', 'a');
    E.setSpeed(p, a.id, 2);
    const right = get(E.splitClip(p, a.id, 2));
    expect(sourceTime(right, 2)).toBe(4);
    expect(layout(p, 'main')).toEqual([[0, 2], [2, 5]]);
  });
  it('não corta na borda', () => {
    const a = add(p, 'main', 'a');
    expect(E.splitClip(p, a.id, 0)).toBeNull();
    expect(E.splitClip(p, a.id, 10)).toBeNull();
  });
  it('não compartilha ajustes entre as partes', () => {
    const a = add(p, 'main', 'a');
    const right = get(E.splitClip(p, a.id, 5));
    activeSide(right).nodes[0].exposure = 1;
    expect(activeSide(a).nodes[0].exposure).toBe(0);
  });
});

describe('flip', () => {
  it('guarda ajustes independentes em cada lado', () => {
    const a = add(p, 'main', 'a'), b = add(p, 'main', 'b');
    E.flipClip(p, a.id);
    E.replaceMedia(p, a.id, p.media[1]);
    activeSide(a).nodes[0].exposure = 1;
    expect(b.start).toBe(4);
    E.flipClip(p, a.id);
    expect(activeSide(a)).toMatchObject({ mediaId: 'a', duration: 10, nodes: [{ exposure: 0 }] });
    expect(b.start).toBe(10);
  });
  it('cortar além do fim do lado oculto descarta só esse lado', () => {
    const a = add(p, 'main', 'a');
    E.flipClip(p, a.id); E.replaceMedia(p, a.id, p.media[1]); E.flipClip(p, a.id);
    expect(get(E.splitClip(p, a.id, 6)).sides[1]).toBeNull();
    expect(a.sides[1]!.duration).toBe(4);
  });
});

describe('som separado e remoção de trechos', () => {
  it('separa o som em outra trilha e silencia o vídeo', () => {
    const a = add(p, 'main', 'a');
    add(p, 'audio', 's', 0);
    const sound = findClip(p, E.detachAudio(p, a.id))!;
    expect(sound.track).not.toBe(track(p, 'audio'));
    expect(activeSide(sound.clip)).toMatchObject({ mediaId: 'a', volume: 1 });
    expect(activeSide(a).volume).toBe(0);
  });
  it('remove silêncios no começo, meio e fim', () => {
    const a = add(p, 'main', 'a'); add(p, 'main', 'b');
    expect(E.removeRanges(p, a.id, [[0, 1], [4, 6], [9, 10]])).toBe(3);
    const pieces = track(p, 'main').clips.slice(0, -1).map(c => [activeSide(c).in, activeSide(c).duration]);
    expect(pieces).toEqual([[1, 3], [6, 3]]);
    expect(layout(p, 'main').at(-1)).toEqual([6, 10]);
  });
  it('em trilha livre, junta os pedaços', () => {
    const s = add(p, 'audio', 's', 3);
    E.removeRanges(p, s.id, [[5, 10]]);
    expect(layout(p, 'audio')).toEqual([[3, 8], [8, 18]]);
  });
  it('duplica logo depois do original', () => {
    const b = add(p, 'main', 'b');
    const copy = get(E.duplicateClip(p, b.id));
    expect([copy.start, clipEnd(copy)]).toEqual([4, 8]);
  });
});
