import { describe, expect, it } from 'vitest';
import { flipClip } from '../../src/core/edit';
import { DEFAULT_CHECKS, addOpening, hasTwoOpenings, markOpening, openingIssues, useOpening, withOpening, type OpeningFacts } from '../../src/core/opening';
import { activeSide, clipEnd, mainTrack, makeClip, makeSide, projectDuration } from '../../src/core/project';
import { setEnd, setTitle, titleOf } from '../../src/core/shorts';
import type { Project } from '../../src/core/types';
import { parseProject } from '../../src/core/validate';
import { sample } from './helpers';

function video(): Project {
  const p = { ...sample(), width: 1080, height: 1920 }, [media] = p.media;
  mainTrack(p).clips = [makeClip(makeSide(media, { duration: 3 }), { start: 0 }), makeClip(makeSide(media, { duration: 6 }), { start: 3 })];
  setTitle(p, 'Olha isso'); setEnd(p, ['a', 'b']);
  return p;
}
const good: OpeningFacts = { look: { light: 0.5, contrast: 0.6, detail: 0.4 }, subjects: 1, change: 1.5, sound: 0.4 };

describe('duas aberturas', () => {
  it('a tela final A/B não conta como abertura', () => { const p = video(); mainTrack(p).clips.pop(); expect(hasTwoOpenings(p)).toBe(false); });
  it('cria a B no primeiro clipe e no título e troca tudo junto', () => {
    const p = video(); addOpening(p);
    expect(hasTwoOpenings(p)).toBe(true); expect(mainTrack(p).clips.map(c => c.active)).toEqual([1, 0]);
    titleOf(p)!.text = 'Outra ideia'; activeSide(mainTrack(p).clips[0]).duration = 2; useOpening(p, 1);
    const a = withOpening(p, 0), b = withOpening(p, 1);
    expect([titleOf(a)!.text, titleOf(b)!.text]).toEqual(['Olha isso', 'Outra ideia']); expect(titleOf(p)!.text).toBe('Outra ideia');
    expect(projectDuration(a)).toBeCloseTo(9); expect(clipEnd(mainTrack(a).clips[1])).toBeCloseTo(9); expect(mainTrack(a).clips[1].start).toBeCloseTo(3); expect(mainTrack(withOpening(a, 1)).clips[1].start).toBeCloseTo(2);
  });
  it('aberturas misturadas ficam todas do mesmo lado', () => { const p = video(); addOpening(p); flipClip(p, mainTrack(p).clips[0].id); useOpening(p, 1); expect(mainTrack(p).clips[0].active).toBe(1); });
  it('marcas não se repetem', () => { const p = video(); p.markers = [3, 7]; markOpening(p); markOpening(p); expect(p.markers).toEqual([1, 3, 5, 7]); });
});

describe('avisos da abertura', () => {
  const kinds = (over: Partial<OpeningFacts>, p = video()) => openingIssues(p, { ...good, ...over }).map(i => i.kind);
  it('em ordem, não inventa problema', () => expect(kinds({})).toEqual([]));
  it.each([[{ look: { ...good.look, light: 0.05 } }, 'dark'], [{ look: { ...good.look, light: 0.95 } }, 'bright'], [{ look: { ...good.look, detail: 0.01 } }, 'blurry'], [{ subjects: 0 }, 'alone'], [{ change: null }, 'still'], [{ change: 4 }, 'still'], [{ sound: 0 }, 'silent']] as const)('avisa: %o', (over, kind) => expect(kinds(over)).toEqual([kind]));
  it('texto demais e texto rápido demais', () => {
    const p = video(); setTitle(p, 'palavra '.repeat(14).trim());
    expect(kinds({}, p)).toEqual(['wordy', 'fast']);
  });
});

describe('lista antes de publicar', () => {
  it('vai e volta no arquivo; projeto antigo continua sem ela', () => {
    const p = video(); expect(parseProject(JSON.stringify(p)).checks).toBeUndefined();
    p.checks = DEFAULT_CHECKS.map((text, i) => ({ text, done: i === 1 })); expect(parseProject(JSON.stringify(p)).checks).toEqual(p.checks);
    expect(() => parseProject(JSON.stringify({ ...p, checks: [{ text: 'x'.repeat(500), done: true }] }))).toThrow();
  });
});
