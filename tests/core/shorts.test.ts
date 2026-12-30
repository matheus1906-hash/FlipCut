import { describe, expect, it } from 'vitest';
import { valueAt } from '../../src/core/animate';
import { captionBox } from '../../src/core/captions';
import { coverScore, differ, lookOf } from '../../src/core/picture';
import { PLATFORMS, coveredBy, overlap } from '../../src/core/platforms';
import { activeSide, clipEnd, mainTrack, makeClip, makeSide, makeTrack, projectDuration } from '../../src/core/project';
import { applyFraming, applyWhole, covers, framing, type Sight } from '../../src/core/reframe';
import { END_TRACK, SAMPLE_TITLE, SEAM_TRACK, endOf, makeLoop, setEnd, setTitle, shortsIssues, titleOf, withCover } from '../../src/core/shorts';
import { headInside, type Subject } from '../../src/core/subjects';
import type { Media, Project } from '../../src/core/types';
import { parseProject } from '../../src/core/validate';
import { sample } from './helpers';

const wide: Media = { id: 'largo', name: 'largo.mp4', kind: 'video', size: 1, duration: 60, width: 1920, height: 1080, hasAudio: true, thumb: '' };
const music: Media = { ...wide, id: 'musica', name: 'm.mp3', kind: 'audio', width: 0, height: 0 };
const face = (x: number, size = 0.12, kind: Subject['kind'] = 'face'): Subject => ({ kind, score: 0.9, box: { x: x - size / 2, y: 0.3, width: size, height: size } });
const see = (xs: (number | null)[], cuts: number[] = []): Sight[] => xs.map((x, i) => ({ t: i * 0.4, found: x === null ? [] : [face(x)], cut: cuts.includes(i) }));
function short(lengths = [6, 4], withMusic = true): Project {
  const p: Project = { ...sample(), width: 1080, height: 1920 };
  p.media = [wide, music];
  p.tracks = [{ ...makeTrack('main', 'Principal'), clips: [] }, { ...makeTrack('audio', 'Áudio 1'), clips: [] }];
  let at = 0;
  for (const [i, duration] of lengths.entries()) { mainTrack(p).clips.push(makeClip(makeSide(wide, { in: i * 10, duration, scale: 3.17 }), { start: at })); at += duration; }
  if (withMusic) p.tracks[1].clips.push(makeClip(makeSide(music, { duration: at }), { start: 0 }));
  return p;
}
/** Onde um ponto da filmagem aparece na largura da tela. */
const onScreen = (fx: number, x: number, scale: number) => 0.5 + x + (1080 / 1920) ** -1 * (1080 / 1920) * scale * (fx - 0.5);

describe('enquadramento vertical', () => {
  const p = { width: 1080, height: 1920 };
  it('preenche a tela e põe o rosto no centro', () => {
    const f = framing(p, wide, see([0.3, 0.3, 0.31]), 'auto'), s = makeSide(wide);
    applyFraming(s, f);
    expect(covers(p, wide, s, 0)).toBe(true); expect(onScreen(0.3, f.x, f.scale)).toBeCloseTo(0.5, 1); expect(f.keys.x).toEqual([]); expect(s.keys).toEqual({});
  });
  it('na beira da filmagem, não mostra faixa vazia', () => {
    for (const x of [0.01, 0.99]) { const s = makeSide(wide); applyFraming(s, framing(p, wide, see([x]), 'auto')); expect(covers(p, wide, s, 0)).toBe(true); }
  });
  it('acompanha quem anda, sem sair do quadro e sem tremer', () => {
    const path = Array.from({ length: 20 }, (_, i) => 0.2 + i * 0.03 + (i % 2 ? 0.006 : -0.006)), f = framing(p, wide, see(path), 'auto'), s = makeSide(wide, { duration: 8 });
    applyFraming(s, f);
    expect(f.keys.x.length).toBeLessThan(8);
    path.forEach((x, i) => expect(Math.abs(onScreen(x, valueAt(s, 'x', i * 0.4), f.scale) - 0.5), `quadro ${i}`).toBeLessThan(0.3));
    let last = Infinity;
    for (let t = 0; t < 8; t += 0.1) { const x = valueAt(s, 'x', t); expect(x).toBeLessThanOrEqual(last + 1e-9); last = x; expect(covers(p, wide, s, t)).toBe(true); }
  });
  it('na troca de cena pula na hora, em vez de deslizar', () => {
    const f = framing(p, wide, see([0.2, 0.2, 0.2, 0.8, 0.8, 0.8], [3]), 'auto'), s = makeSide(wide, { duration: 4 });
    applyFraming(s, f);
    expect(valueAt(s, 'x', 1.19)).toBe(valueAt(s, 'x', 0)); expect(valueAt(s, 'x', 1.21)).toBe(valueAt(s, 'x', 2)); expect(valueAt(s, 'x', 0)).not.toBe(valueAt(s, 'x', 2));
  });
  it('continua com a mesma pessoa e obedece à escolha', () => {
    const two = Array.from({ length: 6 }, (_, i) => ({ t: i * 0.4, cut: false, found: [face(0.25, 0.12 - i * 0.002), face(0.8, 0.11 + i * 0.004), face(0.5, 0.2, 'animal')] }));
    expect(framing(p, wide, two.map(s => ({ ...s, found: s.found.slice(0, 2) })), 'auto').keys.x).toEqual([]);
    expect(framing(p, wide, two, 'animal').x).toBeCloseTo(0, 1); expect(framing(p, wide, two, 'center').x).toBe(0);
  });
  it('sem ninguém fica no centro e diz que não achou; espelhado, inverte', () => {
    expect(framing(p, wide, see([null, null]), 'auto')).toMatchObject({ x: 0, seen: 0 });
    expect(framing(p, wide, see([0.3]), 'auto', true).x).toBeCloseTo(-framing(p, wide, see([0.3]), 'auto').x, 5);
  });
  it('estima a cabeça do bicho pela parte mais detalhada do alto do corpo', () => {
    const gray = new Float32Array(200 * 100).fill(120);
    for (let y = 20; y < 50; y++) for (let x = 140; x < 170; x++) gray[y * 200 + x] = (x >> 2) + (y >> 2) & 1 ? 230 : 20;
    const at = headInside(gray, 200, 100, { x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
    expect(Math.abs(at.x - 0.775)).toBeLessThan(0.08); expect(Math.abs(at.y - 0.35)).toBeLessThan(0.12);
    expect(headInside(gray, 200, 100, { x: 0.5, y: 0.5, width: 0.01, height: 0.01 }).x).toBeCloseTo(0.505);
  });
  it('imagem inteira usa o fundo desfocado', () => { const s = makeSide(wide, { scale: 3, x: 0.4, keys: { x: [{ t: 0, v: 1, ease: 'linear' }] } }); applyWhole(s); expect(s).toMatchObject({ scale: 1, x: 0, fillBlur: true, keys: {} }); });
});

describe('título e tela final', () => {
  it('ficam fora do que os aplicativos cobrem, mesmo longos', () => {
    const p = short();
    setTitle(p, 'Um título bem comprido que precisa quebrar em várias linhas para caber na tela'); setEnd(p, ['Qual você prefere?\nComente A ou B', 'inconstitucionalissimamente e mais palavras']);
    for (const side of [titleOf(p)!, ...endOf(p)!.sides]) for (const app of PLATFORMS) for (const area of coveredBy(app)) expect(overlap(captionBox(p, side!), area), `${side!.text} ${app.id}`).toBeLessThan(1e-3);
    expect(clipEnd(endOf(p)!)).toBeCloseTo(10); expect(parseProject(JSON.stringify(p))).toBeTruthy();
  });
  it('trocar o texto não empilha trilhas, e vazio tira', () => {
    const p = short(), before = p.tracks.length;
    setTitle(p, 'um'); setTitle(p, 'dois'); setEnd(p, ['a', 'b']); setEnd(p, ['c', '']);
    expect(p.tracks).toHaveLength(before + 2); expect(titleOf(p)!.text).toBe('dois'); expect(endOf(p)!.sides[1]).toBeNull();
    setTitle(p, ' '); setEnd(p, ['', '']); expect(p.tracks).toHaveLength(before);
  });
  it('o texto da capa não entra no projeto', () => { const p = short(), before = JSON.stringify(p), c = withCover(p, 0, 'CAPA'); expect(JSON.stringify(p)).toBe(before); expect(c.tracks[0].clips).toHaveLength(1); expect(withCover(p, 0, '')).toBe(p); });
});

describe('repetição sem corte', () => {
  it('o último quadro é o vizinho do primeiro, na imagem e no som', () => {
    const p = short();
    expect(makeLoop(p, 0.5)).toBeNull();
    const main = mainTrack(p).clips, seams = p.tracks.filter(t => t.name === SEAM_TRACK);
    expect(projectDuration(p)).toBeCloseTo(9.5); expect(seams.map(t => t.kind)).toEqual(['video', 'audio']); expect(p.tracks.indexOf(seams[0])).toBeLessThan(p.tracks.indexOf(mainTrack(p)));
    for (const t of seams) { const c = t.clips[0], s = activeSide(c); expect(clipEnd(c)).toBeCloseTo(9.5); expect(s.in + s.duration).toBeCloseTo(0.5); expect(s.showIn).toBeCloseTo(0.5); }
    expect(activeSide(main[0]).in).toBeCloseTo(0.5); expect(activeSide(main[main.length - 1]).fadeOut).toBeCloseTo(0.5);
    expect(makeLoop(p, 0.5)).toMatch(/já tem/);
  });
  it('recusa o que não dá para emendar, sem mexer em nada', () => {
    for (const [lengths, why] of [[[1], /curto demais/], [[6, 0.3], /último corte/]] as const) { const p = short([...lengths]), before = JSON.stringify(p); expect(makeLoop(p, 0.5)).toMatch(why); expect(JSON.stringify(p)).toBe(before); }
  });
  it('música que não chega ao fim não ganha emenda', () => { const p = short(); activeSide(p.tracks[1].clips[0]).duration = 5; makeLoop(p, 0.5); expect(p.tracks.filter(t => t.name === SEAM_TRACK)).toHaveLength(1); });
  it('legendas acompanham o corte do começo', () => { const p = short(); p.tracks.unshift({ ...makeTrack('video', 'Legendas'), clips: [makeClip(makeSide(null, { text: 'oi', duration: 1 }), { start: 2 })] }); makeLoop(p, 0.5); expect(p.tracks[0].clips[0].start).toBeCloseTo(1.5); });
});

describe('avisos do Short', () => {
  const kinds = (p: Project) => shortsIssues(p).map(i => i.kind);
  it('um Short em ordem só pede legendas', () => { const p = short(); setTitle(p, 'meu título'); setEnd(p, ['a', 'b']); expect(kinds(p)).toEqual(['noCaptions']); });
  it('mostra formato, duração, faixas, exemplo e tela final fora do lugar', () => {
    const p = short([100, 100]);
    expect(shortsIssues(p).filter(i => i.kind === 'long').map(i => i.kind === 'long' && i.app)).toEqual(['YouTube Shorts', 'Instagram Reels']);
    setTitle(p, SAMPLE_TITLE); setEnd(p, ['a', 'b']); mainTrack(p).clips.pop(); activeSide(mainTrack(p).clips[0]).scale = 1;
    const found = kinds(p); for (const k of ['bars', 'sampleTitle', 'movedEnd', 'noCaptions'] as const) expect(found).toContain(k);
    expect(kinds({ ...p, width: 1920, height: 1080 })).toContain('shape'); expect(kinds({ ...p, tracks: [makeTrack('main', 'Principal')] })).toEqual(['empty']);
    expect(p.tracks.some(t => t.name === END_TRACK)).toBe(true);
  });
  it('texto na área coberta', () => { const p = short(); p.tracks.unshift({ ...makeTrack('video', 'V'), clips: [makeClip(makeSide(null, { text: 'olá', y: 0.42, duration: 2 }), { start: 1 })] }); expect(shortsIssues(p).filter(i => i.kind === 'covered')).toHaveLength(3); });
});

describe('medidas da imagem', () => {
  const draw = (f: (x: number, y: number) => number) => { const d = new Uint8ClampedArray(64 * 64 * 4); for (let i = 0; i < 4096; i++) d.fill(f(i % 64, i >> 6), i * 4, i * 4 + 3); return d; };
  const sharp = draw((x, y) => (x >> 3) + (y >> 3) & 1 ? 230 : 25), soft = draw(x => 128 + 100 * Math.sin(x / 10)), dark = draw(() => 6);
  it('separa nítido, borrado e escuro', () => {
    expect(lookOf(sharp, 64, 64).detail).toBeGreaterThan(lookOf(soft, 64, 64).detail * 5); expect(lookOf(dark, 64, 64).light).toBeLessThan(0.05);
    expect(coverScore(lookOf(sharp, 64, 64), 1)).toBeGreaterThan(coverScore(lookOf(dark, 64, 64), 0));
  });
  it('compara imagens', () => { expect(differ(sharp, sharp)).toBe(0); expect(differ(sharp, dark)).toBeGreaterThan(0.3); });
});
