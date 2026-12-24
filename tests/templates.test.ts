import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SAMPLES, isPicture } from '../src/core/catalog/samples';
import { SCENES } from '../src/core/catalog/scenes';
import { TEMPLATES, buildTemplate, stillOf } from '../src/core/catalog/templates';
import { TITLES, sideOfTitle } from '../src/core/catalog/titles';
import { LOOKS } from '../src/core/catalog/looks';
import { allTransitions } from '../src/core/catalog/transitions';
import { makeClip, newProject, projectDuration, mainTrack, clipEnd } from '../src/core/project';
import type { Media } from '../src/core/types';
import { validateProject } from '../src/core/validate';

const media = (id: string, duration = 12): Media => {
  const sample = SAMPLES.find(s => s.id === id), picture = !!sample && isPicture(sample), still = picture && !sample.file.endsWith('.mp4');
  return { id, name: id, kind: still ? 'image' : picture ? 'video' : 'audio', size: 1, duration: still ? 0 : duration, width: picture ? 1280 : 0, height: picture ? 720 : 0, hasAudio: !still, thumb: '' };
};
const unique = (ids: string[]) => expect(new Set(ids).size).toBe(ids.length);

describe('modelos prontos', () => {
  it('são mais de dois mil, e nenhum é cópia de outro', () => {
    expect(TEMPLATES.length).toBeGreaterThan(2000);
    const built = TEMPLATES.map(t => { const p = buildTemplate(t, t.clips.map(c => media(c)), new Map(t.sounds.map(s => [s, media(s)])), x => x); return JSON.stringify([p.width, p.height, p.tracks]).replaceAll(/"id":"[^"]*"/g, ''); });
    expect(new Set(built).size).toBe(built.length);
  });
  const types = new Set(allTransitions().map(x => x.id));
  // Um teste por técnica: cada um passa por todos os temas dela.
  it.each([...TEMPLATES.reduce((m, t) => m.set(t.id.split('--')[0], [...m.get(t.id.split('--')[0]) ?? [], t]), new Map<string, (typeof TEMPLATES)[number][]>())])('%s monta projetos válidos', (_, list) => { for (const t of list) check(t); });
  const check = (t: (typeof TEMPLATES)[number]) => {
    const p = buildTemplate(t, t.clips.map(c => media(c)), new Map(t.sounds.map(s => [s, media(s)])), x => x);
    expect(validateProject(structuredClone(p))).toEqual(p);
    expect(projectDuration(p)).toBeGreaterThan(2);
    // Sem buracos pretos na trilha principal.
    const { clips } = mainTrack(p);
    clips.slice(1).forEach((c, i) => expect(c.start).toBeCloseTo(clipEnd(clips[i]), 3));
    for (const c of p.tracks.flatMap(x => x.clips)) if (c.transition) expect(types).toContain(c.transition.type);
  };
  it('aceitam uma única foto e um vídeo muito curto da pessoa', () => {
    const photo: Media = { ...media('foto', 0), kind: 'image', width: 3000, height: 4000, hasAudio: false }, brief: Media = { ...media('curto', 0.8), kind: 'video', width: 640, height: 480 };
    for (const t of TEMPLATES) for (const m of [photo, brief]) validateProject(structuredClone(buildTemplate(t, [m], new Map(), x => x)));
  });
  it('só pedem exemplos que existem, e todo exemplo e prévia está na pasta', () => {
    const known = new Set(SAMPLES.map(s => s.id));
    for (const t of TEMPLATES) for (const id of [...t.clips, ...t.sounds]) expect(known).toContain(id);
    for (const s of SAMPLES) expect(existsSync(`public/samples/${s.file}`), s.file).toBe(true);
    for (const x of [...TEMPLATES.filter(t => !t.theme), ...SCENES, ...SAMPLES.filter(s => s.file.endsWith('.mp4'))]) for (const end of ['', '-a']) expect(existsSync(`public/stills/${x.id}${end}.webp`), x.id).toBe(true);
    for (const t of TEMPLATES.filter(x => x.theme)) for (const file of [stillOf(t), `stills/${t.preview}-a.webp`]) expect(existsSync(`public/${file}`), file).toBe(true);
  });
});

it('títulos e visuais não repetem identificador e viram clipes válidos', () => {
  unique(TITLES.map(t => t.id)); unique(LOOKS.map(l => l.id)); unique(SAMPLES.map(s => s.id)); unique(TEMPLATES.map(t => t.id));
  for (const t of TITLES) { const p = newProject(); p.tracks[0].clips = [makeClip(sideOfTitle(t, 'Olá'))]; validateProject(structuredClone(p)); }
});
