import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SAMPLES } from '../src/core/catalog/samples';
import { SCENES } from '../src/core/catalog/scenes';
import { TEMPLATES, buildTemplate } from '../src/core/catalog/templates';
import { TITLES, sideOfTitle } from '../src/core/catalog/titles';
import { LOOKS } from '../src/core/catalog/looks';
import { allTransitions } from '../src/core/catalog/transitions';
import { makeClip, newProject, projectDuration, mainTrack, clipEnd } from '../src/core/project';
import type { Media } from '../src/core/types';
import { validateProject } from '../src/core/validate';

const media = (id: string, duration = 12): Media => {
  const video = SAMPLES.find(s => s.id === id)?.file.endsWith('.mp4');
  return { id, name: id, kind: video ? 'video' : 'audio', size: 1, duration, width: video ? 1280 : 0, height: video ? 720 : 0, hasAudio: true, thumb: '' };
};
const unique = (ids: string[]) => expect(new Set(ids).size).toBe(ids.length);

describe('modelos prontos', () => {
  it.each(TEMPLATES.map(t => [t.id, t] as const))('%s monta um projeto válido', (_, t) => {
    const p = buildTemplate(t, t.clips.map(c => media(c)), new Map(t.sounds.map(s => [s, media(s)])), x => x);
    expect(validateProject(structuredClone(p))).toEqual(p);
    expect(projectDuration(p)).toBeGreaterThan(2);
    // Sem buracos pretos na trilha principal.
    const { clips } = mainTrack(p);
    clips.slice(1).forEach((c, i) => expect(c.start).toBeCloseTo(clipEnd(clips[i]), 3));
    const types = new Set(allTransitions().map(x => x.id));
    for (const c of p.tracks.flatMap(x => x.clips)) if (c.transition) expect(types).toContain(c.transition.type);
  });
  it('aceitam uma única foto e um vídeo muito curto da pessoa', () => {
    const photo: Media = { ...media('foto', 0), kind: 'image', width: 3000, height: 4000, hasAudio: false }, brief: Media = { ...media('curto', 0.8), kind: 'video', width: 640, height: 480 };
    for (const t of TEMPLATES) for (const m of [photo, brief]) validateProject(structuredClone(buildTemplate(t, [m], new Map(), x => x)));
  });
  it('só pedem exemplos que existem, e todo exemplo e prévia está na pasta', () => {
    const known = new Set(SAMPLES.map(s => s.id));
    for (const t of TEMPLATES) for (const id of [...t.clips, ...t.sounds]) expect(known).toContain(id);
    for (const s of SAMPLES) expect(existsSync(`public/samples/${s.file}`)).toBe(true);
    for (const x of [...TEMPLATES, ...SCENES, ...SAMPLES.filter(s => s.file.endsWith('.mp4'))]) for (const end of ['', '-a']) expect(existsSync(`public/stills/${x.id}${end}.webp`), x.id).toBe(true);
  });
});

it('títulos e visuais não repetem identificador e viram clipes válidos', () => {
  unique(TITLES.map(t => t.id)); unique(LOOKS.map(l => l.id)); unique(SAMPLES.map(s => s.id)); unique(TEMPLATES.map(t => t.id));
  for (const t of TITLES) { const p = newProject(); p.tracks[0].clips = [makeClip(sideOfTitle(t, 'Olá'))]; validateProject(structuredClone(p)); }
});
