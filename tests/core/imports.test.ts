import { describe, expect, it } from 'vitest';
import { alike, findPassages, joinTexts, rebuild, type Look } from '../../src/core/imports/breakdown';
import { importCapcut } from '../../src/core/imports/capcut';
import { baseName, fitMedia } from '../../src/core/imports/edit';
import { matchEffect, matchLook, matchTextMove, matchTransition } from '../../src/core/imports/names';
import { importXml } from '../../src/core/imports/xmeml';
import { parseXml } from '../../src/core/imports/xml';
import { effectById } from '../../src/core/catalog/effects';
import { transitionById } from '../../src/core/catalog/transitions';
import { activeSide, clipEnd, mainTrack } from '../../src/core/project';
import type { Media } from '../../src/core/types';

const range = (start: number, duration: number) => ({ start: start * 1e6, duration: duration * 1e6 });
const place = (over = {}) => ({ scale: { x: 1, y: 1 }, rotation: 0, transform: { x: 0, y: 0 }, flip: { vertical: false, horizontal: false }, alpha: 1, ...over });
const draft = {
  fps: 30, canvas_config: { width: 1080, height: 1920 },
  tracks: [
    { type: 'video', flag: 0, segments: [
      { material_id: 'v1', target_timerange: range(0, 3), source_timerange: range(1, 6), speed: 2, volume: 0.5, clip: place({ scale: { x: 1.5, y: 1.5 }, transform: { x: 0.4, y: 0.2 } }), extra_material_refs: ['t1', 'c1', 'f1'] },
      { material_id: 'p1', target_timerange: range(3, 2), source_timerange: range(0, 2), clip: place(), common_keyframes: [{ property_type: 'KFTypeScaleX', keyframe_list: [{ time_offset: 0, values: [1] }, { time_offset: 2e6, values: [1.3], curveType: 'FreeCurveInOut' }] }] },
      { material_id: 'v1', target_timerange: range(6, 1), source_timerange: range(0, 1), clip: place(), reverse: true }] },
    { type: 'video', flag: 3, segments: [{ material_id: 'v2', target_timerange: range(1, 2), source_timerange: range(0, 2), clip: place({ alpha: 0.5 }), extra_material_refs: ['b1'] }] },
    { type: 'text', segments: [{ material_id: 'x1', target_timerange: range(0.5, 2), clip: place({ transform: { x: 0, y: -0.6 } }), extra_material_refs: ['a1'] }] },
    { type: 'effect', segments: [{ material_id: 'e1', target_timerange: range(0, 2) }] },
    { type: 'sticker', segments: [{ material_id: 's1', target_timerange: range(0, 2), clip: place() }] },
    { type: 'audio', segments: [{ material_id: 'm1', target_timerange: range(0, 7), source_timerange: range(0, 7), volume: 0.3, extra_material_refs: ['af'] }] },
  ],
  materials: {
    videos: [{ id: 'v1', type: 'video', path: 'C:\\Videos\\praia 1.mp4', duration: 20e6, width: 1920, height: 1080, has_audio: true }, { id: 'p1', type: 'photo', path: '/Users/a/foto.jpg', width: 1000, height: 1000 }, { id: 'v2', type: 'video', path: 'D:/x/verde.mp4', duration: 5e6, width: 1080, height: 1920 }],
    audios: [{ id: 'm1', path: 'C:/m/musica.mp3', duration: 60e6 }], stickers: [{ id: 's1', name: 'Foguinho' }],
    texts: [{ id: 'x1', type: 'text', content: JSON.stringify({ text: 'Olá, mundo', styles: [{ size: 12, fill: { content: { solid: { color: [1, 1, 0] } } }, font: { path: 'C:/f/Anton-Regular.ttf' }, strokes: [{ content: { solid: { color: [0, 0, 1] } } }] }] }) }],
    transitions: [{ id: 't1', name: 'Pull in', duration: 466666 }], chromas: [{ id: 'c1', color: '#00ff00', intensity_value: 0.4 }], effects: [{ id: 'f1', type: 'filter', name: 'Vintage', value: 0.6 }, { id: 'b1', type: 'mix_mode', name: 'Screen' }],
    video_effects: [{ id: 'e1', type: 'video_effect', name: 'VHS Horror' }], material_animations: [{ id: 'a1', animations: [{ type: 'in', name: 'Typewriter', duration: 5e5 }] }], audio_fades: [{ id: 'af', fade_in_duration: 1e6, fade_out_duration: 2e6 }],
  },
};

describe('projeto do CapCut', () => {
  const { project: p, wanted, report } = importCapcut(JSON.stringify(draft), 'Praia'), main = mainTrack(p);
  it('traz cortes, velocidade, posição, som e os vazios da linha do tempo', () => {
    expect([p.name, p.width, p.height, p.fps]).toEqual(['Praia', 1080, 1920, 30]);
    expect(main.clips.map(c => [c.start, clipEnd(c)])).toEqual([[0, 3], [3, 5], [5, 6], [6, 7]]);
    const first = activeSide(main.clips[0]);
    expect(first).toMatchObject({ in: 1, speed: 2, volume: 0.5, scale: 1.5, x: 0.2, y: -0.1 });
    expect(first.chroma).toMatchObject({ on: true, color: '#00ff00', similarity: 0.4 });
    expect(first.nodes).toHaveLength(2);
    expect(activeSide(main.clips[2])).toMatchObject({ adjust: true, mediaId: null });
    expect(wanted.map(w => w.fileName)).toEqual(['praia 1.mp4', 'foto.jpg', 'verde.mp4', 'musica.mp3']);
  });
  it('passa a transição para o clipe que entra e mantém os quadros-chave', () => {
    expect(main.clips[1].transition).toEqual({ type: 'zoom-in', duration: 0.466666 });
    expect(activeSide(main.clips[1]).keys.scale).toEqual([{ t: 0, v: 1, ease: 'linear' }, { t: 2, v: 1.3, ease: 'smooth' }]);
  });
  it('traz texto, camadas, efeitos e música em trilhas próprias', () => {
    const sides = p.tracks.filter(t => t !== main).flatMap(t => t.clips.map(activeSide));
    expect(sides.find(s => s.text === 'Olá, mundo')).toMatchObject({ textColor: '#ffff00', textBack: '#0000ff', textStyle: 'outline', textFont: 'impact', textAnimation: 'type', scale: 1, y: 0.3 });
    expect(sides.find(s => s.blend === 'screen')).toMatchObject({ opacity: 0.5 });
    expect(sides.find(s => s.adjust)?.effects[0].type).toBe('vhs');
    expect(sides.find(s => s.fadeOut === 2)).toMatchObject({ volume: 0.3, fadeIn: 1 });
  });
  it('conta com franqueza o que ficou parecido e o que se perdeu', () => {
    const fate = (what: string) => report.find(f => f.what === what)?.fate;
    expect([fate('Textos'), fate('Efeitos'), fate('Adesivos'), fate('Vídeo de trás para frente')]).toEqual(['full', 'near', 'lost', 'lost']);
  });
  it('explica quando o projeto está cifrado e recusa o que não é projeto', () => {
    expect(() => importCapcut('8f2a#!binário')).toThrow(/cifrado/);
    expect(() => importCapcut('{"a":1}')).toThrow(/não é um projeto/);
  });
  it('aguenta campos trocados, ausentes e valores absurdos', () => {
    const wild = [null, -1, 1e300, 'x', [], {}, { start: 'a' }];
    for (let i = 0; i < 400; i++) {
      const copy = JSON.parse(JSON.stringify(draft)), spots: [Record<string, unknown>, string][] = [];
      const walk = (o: Record<string, unknown>) => { for (const k of Object.keys(o)) { spots.push([o, k]); if (o[k] && typeof o[k] === 'object') walk(o[k] as Record<string, unknown>); } };
      walk(copy);
      const [o, k] = spots[i * 7919 % spots.length];
      o[k] = wild[i % wild.length];
      try { importCapcut(JSON.stringify(copy)); } catch (e) { expect((e as Error).message).toMatch(/CapCut|vazio/); }
    }
  });
  it('ajusta os clipes à duração real do arquivo achado', () => {
    const copy = structuredClone(p), id = wanted[0].media.id;
    fitMedia(copy, id, { ...wanted[0].media, id: 'outro', duration: 4 });
    expect(activeSide(mainTrack(copy).clips[0])).toMatchObject({ in: 1, duration: 1.5 });
    expect(copy.media[0].id).toBe(id);
  });
});

const xml = `<?xml version="1.0"?><!DOCTYPE xmeml><xmeml version="5"><sequence id="s"><name>Corte &amp; cola</name><rate><timebase>25</timebase><ntsc>FALSE</ntsc></rate><media><video><format><samplecharacteristics><width>1920</width><height>1080</height></samplecharacteristics></format>
<track><clipitem id="a"><name>a</name><start>0</start><end>-1</end><in>50</in><out>160</out><rate><timebase>25</timebase></rate><file id="f1"><name>a.mp4</name><pathurl>file://localhost/C%3a/v/entrevista%201.mp4</pathurl><duration>1000</duration><rate><timebase>25</timebase></rate><media><video/><audio/></media></file>
<filter><effect><name>Basic Motion</name><effectid>basic</effectid><parameter><parameterid>scale</parameterid><value>150</value></parameter><parameter><parameterid>center</parameterid><value><horiz>0.25</horiz><vert>-0.1</vert></value></parameter></effect></filter></clipitem>
<transitionitem><start>100</start><end>110</end><effect><name>Cross Dissolve</name></effect></transitionitem>
<clipitem id="b"><name>b</name><start>-1</start><end>200</end><in>0</in><out>100</out><file id="f2"><pathurl>file:///v/b.mov</pathurl></file><filter><effect><name>Gaussian Blur</name><effectid>x</effectid></effect></filter></clipitem></track></video>
<audio><track><clipitem><start>0</start><end>100</end><in>50</in><file id="f1"/></clipitem></track><track><clipitem><start>0</start><end>100</end><in>50</in><file id="f1"/></clipitem></track></audio></media></sequence></xmeml>`;

describe('XML do Premiere e do DaVinci', () => {
  it('traz clipes, posição, transição e o som uma vez só', () => {
    const { project: p, wanted } = importXml(xml), [a, b] = mainTrack(p).clips;
    expect([p.name, p.fps]).toEqual(['Corte & cola', 25]);
    expect([a.start, clipEnd(a), b.start, clipEnd(b)]).toEqual([0, 4, 4, 8]);
    expect(activeSide(a)).toMatchObject({ in: 2, scale: 1.5, x: 0.25, y: -0.1, volume: 0 });
    expect(b.transition).toEqual({ type: 'dissolve', duration: 0.4 });
    expect(activeSide(b).effects[0].type).toBe('frosted');
    expect(p.tracks.filter(t => t.kind === 'audio').flatMap(t => t.clips)).toHaveLength(1);
    expect(wanted.map(w => w.fileName)).toEqual(['entrevista 1.mp4', 'b.mov']);
  });
  it('não expande entidades nem aceita XML quebrado', () => {
    expect(() => parseXml('<!DOCTYPE a [<!ENTITY x "xx">]><a>&x;</a>')).toThrow(/segurança/);
    expect(() => parseXml('<a><b></a>')).toThrow(/incompleto/);
    expect(() => parseXml('<a>'.repeat(5000))).toThrow();
    expect(() => importXml('<fcpxml version="1.9"></fcpxml>')).toThrow(/Final Cut Pro 7 XML/);
  });
});

describe('nomes de outros editores', () => {
  it('sempre leva a algo que existe aqui', () => {
    for (const n of ['Cross Dissolve', 'Dip to Black', 'Whip', 'Page Turn', 'Pull in', '闪黑', 'Zzz', 'Barn Doors']) expect(transitionById(matchTransition(n)!.id), n).toBeTruthy();
    for (const n of ['VHS Horror', 'Camera Shake', 'Heart', 'Lens Flare', 'Gaussian Blur', 'Mosaic', 'Snow', 'Old Film', 'Fish Eye', 'Film Frame']) expect(effectById(matchEffect(n)!.id), n).toBeTruthy();
    expect(matchLook('Vintage')!.id).toBe('seventies');
    expect(matchTextMove('Typewriter').id).toBe('type');
    expect(baseName('C:\\a\\b c.mp4')).toBe('b c.mp4');
  });
});

/** Cena lisa com um desenho próprio. */
const picture = (seed: number) => Uint8Array.from({ length: 300 }, (_, i) => (Math.sin(i * (seed + 1.3)) * 0.5 + 0.5) * 200 + 25);
const film = (frames: Uint8Array[], step = 0.1): Look[] => frames.map((small, i) => ({ t: i * step, small, luma: small.reduce((a, b) => a + b, 0) / small.length / 255, far: i && small !== frames[i - 1] ? Math.min(1, small.reduce((a, b, k) => a + Math.abs(b - frames[i - 1][k]), 0) / small.length / 100) : 0 }));
const mix = (a: Uint8Array, b: Uint8Array, k: number) => a.map((v, i) => v + (b[i] - v) * k);

describe('vídeo já exportado', () => {
  const [a, b, c] = [picture(1), picture(2), picture(3)], black = new Uint8Array(300);
  const hold = (x: Uint8Array, n: number) => Array.from({ length: n }, () => x);
  it('separa corte seco, fusão e passagem pelo preto', () => {
    const looks = film([...hold(a, 20), ...hold(b, 20), ...[1, 2, 3, 4, 5].map(k => mix(b, c, k / 6)), ...hold(c, 20), ...[1, 2, 3].map(k => mix(c, black, k / 4)), ...hold(black, 3), ...[1, 2, 3].map(k => mix(black, a, k / 4)), ...hold(a, 20)]);
    const found = findPassages(looks);
    expect(found.map(f => f.kind)).toEqual(['cut', 'dissolve', 'black']);
    expect(found[0].from).toBeCloseTo(2);
    expect(found[1].from).toBeGreaterThan(3.7); expect(found[1].to).toBeLessThan(4.8);
  });
  it('não inventa cortes numa cena que só se mexe', () => {
    const moving = Array.from({ length: 60 }, (_, i) => Uint8Array.from({ length: 300 }, (_x, k) => (Math.sin((k + i * 0.2) * 0.2) * 0.5 + 0.5) * 200));
    expect(findPassages(film(moving))).toEqual([]);
  });
  it('junta leituras do mesmo texto, mesmo com uma letra errada', () => {
    const at = (text: string, sure = 90) => ({ text, sure, x: 0.5, y: 0.8, width: 0.4, height: 0.1, color: '#ffffff' });
    expect(alike('Bom dia', 'B0m dia')).toBeGreaterThan(0.5);
    const texts = joinTexts([{ t: 0.5, texts: [at('PROMOCÃO HOJE', 70)] }, { t: 1.5, texts: [at('PROMOÇÃO HOJE')] }, { t: 2.5, texts: [at('Siga')] }], 1, 3);
    expect(texts.map(t => [t.text, t.start, t.end])).toEqual([['PROMOÇÃO HOJE', 0, 2], ['Siga', 2, 3]]);
  });
  it('monta um projeto em que cada parte é um clipe', () => {
    const media: Media = { id: 'm', name: 'pronto.mp4', kind: 'video', size: 1, duration: 10, width: 1920, height: 1080, hasAudio: true, thumb: '' };
    const { project: p } = rebuild(media, 30, { passages: [{ kind: 'cut', from: 3, to: 3 }, { kind: 'dissolve', from: 6, to: 6.5 }], bars: { top: 0.12, bottom: 0.12, left: 0, right: 0 }, captions: [],
      texts: [{ text: 'Um', start: 0, end: 2, x: 0.5, y: 0.2, width: 0.2, height: 0.08, color: '#ffffff' }, { text: 'Dois', start: 1, end: 3, x: 0.5, y: 0.8, width: 0.2, height: 0.08, color: '#ffffff' }] }, { cover: true, split: true });
    expect(mainTrack(p).clips.map(x => x.start)).toEqual([0, 3, 6, 6.5]);
    expect(mainTrack(p).clips.every(x => activeSide(x).volume === 0)).toBe(true);
    expect(p.tracks.filter(t => t.kind === 'video')).toHaveLength(4);
    expect(p.tracks.at(-1)!.clips).toHaveLength(1);
  });
});
