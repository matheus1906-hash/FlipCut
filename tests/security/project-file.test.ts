import { describe, expect, it } from 'vitest';
import { InvalidProject, parseProject, validateProject } from '../../src/core/validate';
import { toggleKey } from '../../src/core/animate';
import { activeSide } from '../../src/core/project';
import { add, sample } from '../core/helpers';

function valid() {
  const p = sample();
  const clip = add(p, 'main', 'a');
  toggleKey(activeSide(clip), 'x', 1);
  return structuredClone(p) as any;
}

describe('arquivo de projeto não confiável', () => {
  it('um projeto válido sobrevive à ida e volta', () => {
    const p = valid();
    expect(parseProject(JSON.stringify(p))).toEqual(p);
  });

  it.each<[string, (p: any) => void]>([
    ['miniatura apontando para a rede', p => { p.media[0].thumb = 'https://mal.example/rastreio.png'; }],
    ['CSS escondido na miniatura', p => { p.media[0].thumb = 'data:image/jpeg;base64,AA);background:url(https://x'; }],
    ['SVG na miniatura', p => { p.media[0].thumb = 'data:image/svg+xml;base64,AAAA'; }],
    ['HTML no id', p => { p.media[0].id = '"><img src=x onerror=alert(1)>'; }],
    ['cor com CSS', p => { p.tracks[1].clips[0].sides[0].textColor = 'red;}*{}'; }],
    ['número como texto', p => { p.width = '1920'; }],
    ['número nulo (NaN em JSON)', p => { p.tracks[1].clips[0].start = null; }],
    ['lado A ausente', p => { p.tracks[1].clips[0].sides[0] = null; }],
    ['mídia inexistente', p => { p.tracks[1].clips[0].sides[0].mediaId = 'fantasma'; }],
    ['LUT inexistente', p => { p.tracks[1].clips[0].sides[0].nodes[0].lutId = 'fantasma'; }],
    ['ids repetidos', p => { p.media[1].id = p.media[0].id; }],
    ['sem trilha principal', p => { p.tracks.splice(1, 1); }],
    ['trilhas demais', p => { p.tracks = Array(201).fill(p.tracks[0]); }],
    ['texto gigante', p => { p.name = 'x'.repeat(1e5); }],
    ['blend desconhecido', p => { p.tracks[1].clips[0].sides[0].blend = 'constructor'; }],
  ])('recusa: %s', (_, corrupt) => {
    const p = valid();
    corrupt(p);
    expect(() => validateProject(p)).toThrow(InvalidProject);
  });

  it('limita valores extremos que travariam a renderização', () => {
    const p = valid();
    p.width = 1e9; p.fps = 1e9;
    p.tracks[1].clips[0].sides[0].speed = 0;
    const out = validateProject(p);
    expect([out.width, out.fps, activeSide(out.tracks[1].clips[0]).speed]).toEqual([8192, 240, 0.1]);
  });

  it('ignora campos estranhos e não polui protótipos', () => {
    const json = JSON.stringify(valid()).replace('{', '{"__proto__":{"admin":true},"constructor":{"prototype":{"admin":true}},"extra":1,');
    const out = parseProject(json);
    expect(({} as any).admin).toBeUndefined();
    expect((out as any).admin).toBeUndefined();
    expect(out).not.toHaveProperty('extra');
  });

  it('entradas aleatórias nunca escapam como outro erro', () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const junk = [null, true, -1, 1e308, '', 'x', [], {}, [[]], { length: 5 }];
    for (let i = 0; i < 3000; i++) {
      const p = valid();
      let at = p;
      for (let d = 0; d < 8; d++) {
        const keys = Object.keys(at);
        if (!keys.length) break;
        const k = keys[rnd(keys.length)];
        if (rnd(3) === 0 || typeof at[k] !== 'object' || !at[k]) { at[k] = junk[rnd(junk.length)]; break; }
        at = at[k];
      }
      try { validateProject(p); } catch (e) { expect(e).toBeInstanceOf(InvalidProject); }
    }
  });
});
