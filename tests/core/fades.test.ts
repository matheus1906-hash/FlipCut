import { expect, test } from 'vitest';
import { moveKeys } from '../../src/core/animate';
import { duplicateClips, moveClips, removeClips } from '../../src/core/edit';
import { clearFade, curveAt, fadesOf, pictureFade, setFadeCurve, stretchFade } from '../../src/core/fades';
import { activeSide, mainTrack, makeClip, makeSide, newProject } from '../../src/core/project';
import { FADE_CURVES, type Media, type Project } from '../../src/core/types';
import { parseProject } from '../../src/core/validate';

const video: Media = { id: 'v', name: 'v.mp4', kind: 'video', size: 1, duration: 60, width: 640, height: 360, hasAudio: true, thumb: '' };
/** Três clipes de 2 s na principal e um texto preso ao segundo. */
function project(): Project {
  const p = newProject();
  p.media = [video];
  mainTrack(p).clips = [0, 1, 2].map(i => ({ ...makeClip(makeSide(video, { duration: 2 }), { start: i * 2 }), id: `m${i}` }));
  p.tracks.find(t => t.kind === 'video')!.clips = [{ ...makeClip(makeSide(null, { text: 'oi', duration: 1 }), { start: 2.5 }), id: 't' }];
  return p;
}
const starts = (p: Project) => Object.fromEntries(p.tracks.flatMap(t => t.clips).map(c => [c.id, c.start]));
const order = (p: Project) => mainTrack(p).clips.map(c => c.id);

test('toda curva começa em 0, termina em 1 e nunca volta', () => {
  for (const c of FADE_CURVES) {
    const at = Array.from({ length: 41 }, (_, i) => curveAt(c, i / 40));
    expect(at[0]).toBeCloseTo(0); expect(at[40]).toBeCloseTo(1);
    at.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(at[i] - 1e-9));
  }
});
test('esticar a entrada muda imagem e som, sem passar por cima da saída', () => {
  const p = project();
  expect(stretchFade(p, 'm0', 'in', 0.5)).toBeCloseTo(0.5);
  expect(activeSide(mainTrack(p).clips[0])).toMatchObject({ showIn: 0.5, fadeIn: 0.5 });
  stretchFade(p, 'm0', 'out', 9);
  expect(fadesOf(p, 'm0')).toMatchObject({ in: 0.5, out: 1.5 });
  expect(pictureFade(activeSide(mainTrack(p).clips[0]), 0.25)).toBeCloseTo(0.5);
  clearFade(p, 'm0', 'out');
  expect(fadesOf(p, 'm0').out).toBe(0);
});
test('a transição estica até o tamanho do clipe e guarda o ritmo ao salvar', () => {
  const p = project();
  mainTrack(p).clips[1].transition = { type: 'dissolve', duration: 0.5 };
  stretchFade(p, 'm1', 'cross', 9);
  setFadeCurve(p, 'm1', 'cross', 'sharp');
  expect(parseProject(JSON.stringify(p)).tracks.flatMap(t => t.clips).find(c => c.id === 'm1')!.transition).toEqual({ type: 'dissolve', duration: 2, curve: 'sharp' });
  stretchFade(p, 'm1', 'cross', -9);
  expect(fadesOf(p, 'm1').cross).toBeCloseTo(0.05);
});
test('um ponto de animação arrastado não passa pelo vizinho', () => {
  const s = makeSide(null, { duration: 4, keys: { x: [{ t: 0, v: 0, ease: 'smooth' }, { t: 1, v: 1, ease: 'smooth' }, { t: 2, v: 0, ease: 'smooth' }], y: [{ t: 1, v: 1, ease: 'smooth' }] } });
  expect(moveKeys(s, 1, 1.5)).toBeCloseTo(1.5);
  expect(s.keys.y![0].t).toBeCloseTo(1.5);
  expect(moveKeys(s, 1.5, 3)).toBeLessThan(2);
  expect(moveKeys(s, 2, 99)).toBe(4);
});
test('apagar vários fecha os espaços da principal', () => {
  const p = project();
  removeClips(p, new Set(['m0', 't']));
  expect(starts(p)).toEqual({ m1: 0, m2: 2 });
});
test('mover vários juntos', () => {
  const free = project();
  moveClips(free, new Set(['t']), 1);
  expect(starts(free).t).toBeCloseTo(3.5);
  moveClips(free, new Set(['t']), -99);
  expect(starts(free).t).toBe(0);
  const p = project();
  moveClips(p, new Set(['m0', 'm1', 't']), 3);
  expect(order(p)).toEqual(['m2', 'm0', 'm1']);
  expect(starts(p).t).toBeCloseTo(4.5); // continua preso ao segundo clipe
});
test('duplicar vários mantém as distâncias', () => {
  const p = project(), made = duplicateClips(p, new Set(['m1', 't']));
  expect(made).toHaveLength(2);
  expect(order(p).slice(0, 2)).toEqual(['m0', 'm1']);
  const at = starts(p), sorted = made.map(id => at[id]).sort((a, b) => a - b);
  expect(sorted[0]).toBeCloseTo(4); expect(sorted[1]).toBeCloseTo(4.5);
});
