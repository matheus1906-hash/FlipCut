import { describe, expect, it } from 'vitest';
import { CREW } from '../../src/core/catalog/crew';
import { toEdl } from '../../src/core/edl';
import { animaticClips, castOf, makeFilm, makeShot, progressOf, readScript, shotListCsv, shotsFrom } from '../../src/core/film';
import { mainTrack, makeClip, makeSide, newProject } from '../../src/core/project';
import { validateProject } from '../../src/core/validate';
import { SPACES } from '../../src/ui/spaces';
import app from '../../src/ui/app.ts?raw';

const SCRIPT = `INT. LABORATÓRIO - NOITE
Faíscas saem de um PORTAL aberto na parede.

ANA (V.O.)
(baixo)
Não chegue perto disso.

BRUNO
Tarde demais.

2. EXT. TELHADO DO PRÉDIO - DIA
O robô salta e uma explosão ilumina a rua.

ANA
Corre!`;

describe('roteiro', () => {
  const scenes = readScript(SCRIPT);
  it('separa cenas, ações e falas', () => {
    expect(scenes.map(s => [s.place, s.time, s.inside])).toEqual([['LABORATÓRIO', 'NOITE', true], ['TELHADO DO PRÉDIO', 'DIA', false]]);
    expect(scenes[0].beats.map(b => [b.kind, b.who, b.text])).toEqual([['action', undefined, 'Faíscas saem de um PORTAL aberto na parede.'], ['speech', 'ANA', 'Não chegue perto disso.'], ['speech', 'BRUNO', 'Tarde demais.']]);
    expect(castOf(scenes)).toEqual([['ANA', 2], ['BRUNO', 1]]);
  });
  it('marca as etapas de efeito que o texto pede', () => {
    const shots = shotsFrom(scenes);
    expect(shots).toHaveLength(5);
    expect(shots[3].states).toMatchObject({ fx: 'todo', model: 'todo', track: 'todo', comp: 'todo' });
    expect(shots[1].states).toMatchObject({ fx: 'none', model: 'none' });
  });
  it('texto livre, sem cabeçalho, também serve', () => { expect(shotsFrom(readScript('Um carro passa.\n\nA porta fecha.'))).toHaveLength(2); expect(readScript('')).toEqual([]); });
});

describe('planos', () => {
  it('andamento ignora o que não se aplica', () => {
    const shot = makeShot(); for (const k of Object.keys(shot.states) as (keyof typeof shot.states)[]) shot.states[k] = 'none';
    shot.states.shoot = 'done'; shot.states.color = 'todo';
    expect(progressOf([shot])).toBe(0.5); expect(progressOf([])).toBe(0);
  });
  it('a planilha não deixa texto virar fórmula', () => { expect(shotListCsv([makeShot({ action: '=HYPERLINK("x")' })], t => t)).toContain(`"'=HYPERLINK(""x"")"`); });
  it('vira linha do tempo sem buracos e continua válido', () => {
    const p = newProject(), shots = shotsFrom(readScript(SCRIPT));
    p.film = { ...makeFilm(), script: SCRIPT, shots, team: { camera: 'Ana' } };
    mainTrack(p).clips = animaticClips(p, shots, (s, n) => `${n} ${s.action}`);
    expect(validateProject(structuredClone(p))).toMatchObject(p);
    mainTrack(p).clips.slice(1).forEach((c, i) => { const a = mainTrack(p).clips[i]; expect(c.start).toBeCloseTo(a.start + a.sides[0].duration, 6); });
  });
});

it('a lista de cortes traz origem, destino, fusão e velocidade', () => {
  const p = { ...newProject(), fps: 25 }, media = { id: 'm', name: 'cena.mov', kind: 'video' as const, size: 1, duration: 60, width: 1920, height: 1080, hasAudio: true, thumb: '' };
  p.media = [media];
  mainTrack(p).clips = [makeClip(makeSide(media, { in: 2, duration: 4 })), makeClip(makeSide(media, { in: 10, duration: 2, speed: 2 }), { start: 4, transition: { type: 'dissolve', duration: 1 } })];
  const text = toEdl(p);
  expect(text).toContain('00:00:02:00 00:00:06:00 01:00:00:00 01:00:04:00');
  expect(text).toContain('D    025 00:00:10:00 00:00:14:00 01:00:04:00 01:00:06:00');
  expect(text).toContain('* FROM CLIP NAME: cena.mov'); expect(text).toMatch(/M2 .*050\.0/);
});

it('cada área da equipe leva a uma ferramenta que existe', () => {
  for (const { go } of CREW) {
    const [kind, name] = go.split(':');
    if (kind === 'space') expect(Object.keys(SPACES)).toContain(name);
    else if (kind === 'command') expect(app).toContain(`id: '${name}'`);
    else expect(['script', 'shots', 'animatic', 'samples']).toContain(name);
  }
});
