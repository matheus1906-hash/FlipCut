import { beforeEach, describe, expect, it } from 'vitest';
import * as M from '../src/model';
import { Store } from '../src/store';

let p: M.Project;
const video = (id: string, duration: number): M.Media =>
  ({ id, name: id, kind: 'video', duration, width: 10, height: 10, hasAudio: true, thumb: '' });
const add = (track: M.TrackId, media: string, at = Infinity) => {
  const c = M.makeClip(M.makeSide(p.media.find(m => m.id === media)!));
  M.insertClip(p, track, c, at);
  return c;
};
const layout = (t: M.TrackId) => p.tracks[t].map(c => [c.start, M.clipEnd(c)]);

beforeEach(() => {
  p = M.newProject();
  p.media.push(video('a', 10), video('b', 4), { ...video('s', 20), kind: 'audio' });
});

describe('trilha magnética', () => {
  it('encosta os clipes e fecha buracos ao apagar', () => {
    const a = add('main', 'a'); add('main', 'b');
    expect(layout('main')).toEqual([[0, 10], [10, 14]]);
    M.removeClip(p, a.id);
    expect(layout('main')).toEqual([[0, 4]]);
  });
  it('reordena nos dois sentidos', () => {
    const a = add('main', 'a'), b = add('main', 'b');
    M.moveClip(p, a.id, 'main', 3);
    expect(p.tracks.main.map(c => c.id)).toEqual([b.id, a.id]);
    M.moveClip(p, a.id, 'main', 1);
    expect(p.tracks.main.map(c => c.id)).toEqual([a.id, b.id]);
  });
});

describe('trilhas livres', () => {
  it('mantém buracos e empurra colisões', () => {
    add('overlay', 'b', 2); add('overlay', 'b', 4);
    expect(layout('overlay')).toEqual([[2, 6], [6, 10]]);
  });
  it('não aceita áudio em trilha de vídeo', () => {
    const s = add('audio', 's', 0);
    M.moveClip(p, s.id, 'main', 0);
    expect(p.tracks.main).toHaveLength(0);
    expect(p.tracks.audio).toHaveLength(1);
  });
  it('mover da principal para a sobreposição fecha o buraco', () => {
    const a = add('main', 'a'); add('main', 'b');
    M.moveClip(p, a.id, 'overlay', 1);
    expect(layout('main')).toEqual([[0, 4]]);
    expect(layout('overlay')).toEqual([[1, 11]]);
  });
});

describe('aparar, cortar e velocidade', () => {
  it('respeita os limites da mídia', () => {
    const a = add('main', 'a');
    M.trimClip(p, a.id, 'end', 5);
    expect(M.activeSide(a).duration).toBe(10);
    M.trimClip(p, a.id, 'start', 3);
    expect(M.activeSide(a)).toMatchObject({ in: 3, duration: 7 });
    M.trimClip(p, a.id, 'start', -9);
    expect(M.activeSide(a)).toMatchObject({ in: 0, duration: 10 });
  });
  it('o corte continua do mesmo ponto da mídia', () => {
    const a = add('main', 'a');
    M.setSpeed(p, a.id, 2);
    expect(M.clipEnd(a)).toBe(5);
    const right = M.findClip(p, M.splitClip(p, a.id, 2))!.clip;
    expect(M.sourceTime(right, 2)).toBe(4);
    expect(layout('main')).toEqual([[0, 2], [2, 5]]);
  });
  it('não corta na borda', () => {
    const a = add('main', 'a');
    expect(M.splitClip(p, a.id, 0)).toBeNull();
    expect(M.splitClip(p, a.id, 10)).toBeNull();
  });
});

describe('flip', () => {
  it('guarda ajustes independentes em cada lado', () => {
    const a = add('main', 'a'), b = add('main', 'b');
    M.flipClip(p, a.id);
    M.replaceMedia(p, a.id, p.media[1]);
    M.activeSide(a).color.exposure = 1;
    expect(b.start).toBe(4);
    M.flipClip(p, a.id);
    expect(M.activeSide(a)).toMatchObject({ mediaId: 'a', duration: 10, color: { exposure: 0 } });
    expect(b.start).toBe(10);
  });
  it('cortar além do fim do lado oculto descarta só esse lado', () => {
    const a = add('main', 'a');
    M.flipClip(p, a.id); M.replaceMedia(p, a.id, p.media[1]); M.flipClip(p, a.id);
    const right = M.findClip(p, M.splitClip(p, a.id, 6))!.clip;
    expect(right.sides[1]).toBeNull();
    expect(a.sides[1]!.duration).toBe(4);
  });
  it('cortar no lado B funciona quando o A é mais curto', () => {
    const b = add('main', 'b');
    M.flipClip(p, b.id); M.replaceMedia(p, b.id, p.media[0]); M.trimClip(p, b.id, 'end', 6);
    const right = M.findClip(p, M.splitClip(p, b.id, 7))!.clip;
    expect(M.activeSide(right)).toMatchObject({ mediaId: 'a', in: 7, duration: 3 });
  });
});

describe('histórico', () => {
  it('um gesto contínuo é um único passo', () => {
    const s = new Store();
    s.live(q => { q.name = 'x'; }); s.live(q => { q.name = 'xy'; }); s.commit();
    s.undo();
    expect(s.project.name).toBe('Projeto sem título');
    expect(s.canUndo).toBe(false);
    s.redo();
    expect(s.project.name).toBe('xy');
  });
});
