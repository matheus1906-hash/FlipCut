// Arquivos estragados de propósito, aos milhares: abrir um deles só pode dar um projeto válido ou um erro, nunca travar nem escapar do formato.
import { describe, expect, it } from 'vitest';
import { parseCaptions } from '../../src/core/captions';
import { importXml } from '../../src/core/imports/xmeml';
import { parseCube } from '../../src/core/lut';
import { layersAt } from '../../src/core/plan';
import { parsePlugin } from '../../src/core/plugins';
import { projectDuration } from '../../src/core/project';
import { parseProject } from '../../src/core/validate';
import { Kit, fx, look, push } from '../../src/core/catalog/kit';
import { add, sample } from '../core/helpers';

const ROUNDS = Number(process.env.FUZZ ?? 1500);
/** Sorteio repetível: uma falha acontece de novo com a mesma rodada. */
function dice(seed: number) {
  let s = seed >>> 0 || 1;
  const next = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 2 ** 32; };
  return { next, pick: <T>(list: readonly T[]) => list[Math.floor(next() * list.length)] };
}
const NASTY: readonly unknown[] = [null, true, -1, 0, 1e308, -1e308, 1e-320, 2 ** 53, '', '__proto__', 'constructor', '../../x', '<img src=x onerror=alert(1)>', 'url(https://mal.example)', '\0', '\u202e', 'a'.repeat(5000), [], {}, [[[]]], { toString: 1 }, Array(3000).fill(0)];

type Box = Record<string, unknown>;
function places(node: unknown, found: [Box, string][] = []): [Box, string][] {
  if (node && typeof node === 'object') for (const k of Object.keys(node)) { found.push([node as Box, k]); places((node as Box)[k], found); }
  return found;
}
const numbers = (node: unknown): number[] => typeof node === 'number' ? [node] : node && typeof node === 'object' ? Object.values(node).flatMap(numbers) : [];

function film() {
  const p = sample();
  add(p, 'main', 'a');
  const k = new Kit({ label: 'x', size: [1920, 800], fps: 24 }, p.media.filter(m => m.kind === 'video'), new Map(), t => t);
  k.main(0, 2, { nodes: look('war'), effects: [fx('grain')], keys: push(2) });
  k.main(0, 2, {}, ['whip', 0.4]);
  k.scene('film-explosion', 2, 'BOOM');
  k.title('cinema', 'Olá', 0.2, 1);
  k.adjust(0, 3, { effects: [fx('glow')] });
  return JSON.stringify(k.p);
}

describe('milhares de arquivos estragados', () => {
  const good = film();
  it('a base é um projeto que abre', () => { expect(() => parseProject(good)).not.toThrow(); });

  it('projeto com qualquer campo trocado', () => {
    let refused = 0;
    for (let i = 1; i <= ROUNDS; i++) {
      const d = dice(i * 7919), p = JSON.parse(good) as unknown, spots = places(p);
      for (let n = 1 + Math.floor(d.next() * 3); n; n--) { const [box, key] = d.pick(spots); if (d.next() < 0.2) delete box[key]; else box[key] = structuredClone(d.pick(NASTY)); }
      let opened;
      try { opened = parseProject(JSON.stringify(p)); } catch (e) { expect(e, `rodada ${i}`).toBeInstanceOf(Error); refused++; continue; }
      expect(numbers(opened).every(Number.isFinite), `rodada ${i}`).toBe(true);
      const end = projectDuration(opened);
      for (const t of [0, end / 2, end]) expect(() => layersAt(opened, t), `rodada ${i}`).not.toThrow();
    }
    expect(refused).toBeGreaterThan(ROUNDS / 3);
    expect(({} as Box).polluted).toBeUndefined();
    expect(Object.keys(Object.prototype)).toEqual([]);
  });

  const TEXTS: [string, string, (t: string) => unknown][] = [
    ['projeto', good, parseProject],
    ['legenda', '1\n00:00:01,000 --> 00:00:02,500\nOlá\n\n2\n00:00:03,000 --> 00:00:04,000\nMundo', parseCaptions],
    ['LUT', 'TITLE "x"\nLUT_3D_SIZE 2\n' + '0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1', parseCube],
    ['plugin', '/*{"INPUTS":[{"NAME":"inputImage","TYPE":"image"},{"NAME":"v","TYPE":"float","MIN":0,"MAX":1}]}*/\nvoid main(){ gl_FragColor = IMG_THIS_PIXEL(inputImage)*v; }', t => parsePlugin('a.fs', t)],
    ['XML', '<?xml version="1.0"?><!DOCTYPE xmeml><xmeml version="5"><sequence><name>A</name><duration>50</duration><rate><timebase>25</timebase></rate><media><video><track><clipitem id="c"><name>a</name><start>0</start><end>25</end><in>0</in><out>25</out><file id="f"><name>a.mp4</name></file></clipitem></track></video></media></sequence></xmeml>', importXml],
  ];
  it.each(TEXTS)('%s com letras trocadas, cortadas e repetidas', (_, text, parse) => {
    const start = performance.now();
    for (let i = 1; i <= ROUNDS; i++) {
      const d = dice(i * 104_729);
      let t = text;
      for (let n = 1 + Math.floor(d.next() * 4); n; n--) {
        const a = Math.floor(d.next() * t.length), b = a + Math.floor(d.next() * 40), kind = d.next();
        t = kind < 0.3 ? t.slice(0, a) + t.slice(b) : kind < 0.6 ? t.slice(0, a) + d.pick(['<', '>', '"', '{', '}', '&', '\0', '-->', '9'.repeat(400), '\u{1f600}', '/*', ']]>']) + t.slice(a) : kind < 0.9 ? t.slice(0, b) + t.slice(a, b).repeat(50) + t.slice(b) : t.slice(0, a);
      }
      try { parse(t); } catch (e) { expect(e, `rodada ${i}`).toBeInstanceOf(Error); }
    }
    expect(performance.now() - start).toBeLessThan(ROUNDS * 25);
  });

  it('textos feitos para travar terminam depressa', () => {
    const bombs: [string, () => unknown][] = [
      ['chaves aninhadas', () => parseProject('['.repeat(200_000))],
      ['marcas aninhadas', () => importXml('<a>'.repeat(100_000))],
      ['entidades em cascata', () => importXml(`<!DOCTYPE x [<!ENTITY a "${'x'.repeat(1000)}"><!ENTITY b "${'&a;'.repeat(1000)}">]><xmeml>${'&b;'.repeat(1000)}</xmeml>`)],
      ['espaços sem fim', () => parseCube(`TITLE${' '.repeat(300_000)}x`)],
      ['setas sem fim', () => parseCaptions('-->\n'.repeat(100_000))],
      ['comentário aberto', () => parsePlugin('a.fs', '/*{'.repeat(30_000))],
      ['marcas abertas na legenda', () => parseCaptions(`1\n00:00:01,000 --> 00:00:02,000\n${'<'.repeat(100_000)}`)],
    ];
    for (const [name, run] of bombs) {
      const start = performance.now();
      try { run(); } catch (e) { expect(e, name).toBeInstanceOf(Error); }
      expect(performance.now() - start, name).toBeLessThan(2000);
    }
  });
});
