import { describe, expect, it } from 'vitest';
import { CAPTION_STYLES, addCaptions, bestPlace, captionBox, captionClips, captionFile, fitCaption, parseCaptions, placeOf, restyleCaptions, rewriteCaptions, toAss, withoutCaptions, type CaptionStyle } from '../../src/core/captions';
import { PLATFORMS, coveredBy, overlap } from '../../src/core/platforms';
import { activeSide } from '../../src/core/project';
import { BODY_SIZE, heads, readBodies, readFaces } from '../../src/core/subjects';
import { parseProject } from '../../src/core/validate';
import { boxOnScreen } from '../../src/engine/subjects';
import { sample } from './helpers';

const tall = () => ({ ...sample(), width: 1080, height: 1920 });
const LINES = [{ start: 1, end: 2, text: 'Olá pessoal', timing: [0, 0.5] }, { start: 2, end: 4, text: 'essa é a Bella', timing: [0, 0.2, 0.4, 0.6] }];
const styles = Object.keys(CAPTION_STYLES) as CaptionStyle[];

describe('legenda no vídeo vertical', () => {
  it.each(styles)('%s fica fora das áreas cobertas em todas as plataformas', style => {
    const p = tall();
    for (const text of ['oi', 'uma frase curta aqui', 'inconstitucionalissimamente', 'palavra '.repeat(Math.floor(CAPTION_STYLES[style].maxChars / 8)).trim()]) for (const place of ['low', 'middle', 'high'] as const) {
      const box = captionBox(p, { ...fitCaption(p, style, text, place), text });
      for (const platform of PLATFORMS) for (const area of coveredBy(platform)) expect(overlap(box, area), `${platform.id} ${place} ${text}`).toBeLessThan(1e-4);
    }
  });
  it('no vídeo deitado, os estilos antigos continuam no mesmo lugar', () => {
    expect(fitCaption(sample(), 'words', 'uma legenda')).toMatchObject({ textStyle: 'karaoke', scale: 0.7, y: 0.34, textAnimation: 'pop' });
    expect(fitCaption(sample(), 'phrases', 'uma legenda')).toMatchObject({ textStyle: 'box', scale: 0.5, y: 0.38 });
  });
  it('reconhece a altura em que a legenda está', () => {
    for (const style of styles) for (const place of ['low', 'middle', 'high'] as const) expect(placeOf(tall(), style, { text: 'oi pessoal', y: fitCaption(tall(), style, 'oi pessoal', place).y })).toBe(place);
  });
  it('sai de cima do rosto', () => {
    const p = tall(), low = captionBox(p, { ...fitCaption(p, 'shorts', 'palavra palavra'), text: 'palavra palavra' });
    expect(bestPlace(p, 'shorts', [])).toBe('low');
    expect(bestPlace(p, 'shorts', [{ box: low, weight: 1 }])).toBe('high');
    expect(bestPlace(p, 'shorts', [{ box: { x: 0, y: 0.1, width: 1, height: 0.3 }, weight: 1 }])).toBe('low');
  });
});

describe('arquivos de legenda', () => {
  const p = tall();
  addCaptions(p, LINES, 'shorts');
  it('SRT e VTT voltam iguais', () => {
    for (const kind of ['srt', 'vtt'] as const) expect(parseCaptions(captionFile(p, kind)).map(c => [c.start, c.end, c.text])).toEqual(LINES.map(c => [c.start, c.end, c.text]));
    expect(captionFile(p, 'vtt')).toMatch(/^WEBVTT\n\n00:00:01\.000 --> 00:00:02\.000\n/);
  });
  it('conta o tempo a partir do trecho exportado', () => {
    expect(captionFile(p, 'srt', { from: 1.5, to: 3 })).toBe('1\n00:00:00,000 --> 00:00:00,500\nOlá pessoal\n\n2\n00:00:00,500 --> 00:00:01,500\nessa é a Bella\n');
  });
  it('ASS leva lugar, cor e tempo de cada palavra, sem aceitar comandos vindos do texto', () => {
    const ass = toAss(p);
    expect(ass).toContain('PlayResX: 1080'); expect(ass).toContain('{\\k50}Olá {\\k50}pessoal'); expect(ass).toMatch(/Dialogue: 0,0:00:01\.00,0:00:02\.00,Legenda/);
    const q = tall(); addCaptions(q, [{ start: 0, end: 1, text: 'a{\\p1}b\nc' }], 'phrases');
    expect(toAss(q)).toContain('a(/p1)b\\Nc');
  });
  it('linha vazia no texto não parte a legenda em duas', () => {
    const q = tall(); addCaptions(q, [{ start: 0, end: 1, text: 'a\n\nb --> c' }]);
    expect(parseCaptions(captionFile(q, 'srt'))).toHaveLength(1);
  });
  it('tira da imagem sem mudar o projeto', () => {
    expect(captionClips(withoutCaptions(p))).toEqual([]); expect(captionClips(p)).toHaveLength(2);
  });
});

describe('revisão', () => {
  it('reescreve, apaga a vazia e troca o visual sem perder o tempo', () => {
    const p = tall(); addCaptions(p, LINES, 'words');
    const [a, b] = captionClips(p);
    expect(rewriteCaptions(p, new Map([[a.id, ' '], [b.id, 'essa é a linda Bella']]))).toBe(2);
    const [left, ...rest] = captionClips(p);
    expect(rest).toEqual([]); expect(activeSide(left).timing).toEqual([0, 0.2, 0.4, 0.6, 0.6]);
    restyleCaptions(p, 'contrast', 'high');
    expect(activeSide(left)).toMatchObject({ textStyle: 'tape', text: 'essa é a linda Bella', duration: 2 }); expect(activeSide(left).y).toBeLessThan(0);
  });
  it('guarda idioma e nomes no projeto; projeto antigo abre sem eles', () => {
    const p = tall(); p.speech = { language: 'pt', style: 'shorts', terms: [{ text: 'Bella', also: ['Bela'] }] };
    expect(parseProject(JSON.stringify(p)).speech).toEqual(p.speech);
    expect(parseProject(JSON.stringify(tall())).speech).toBeUndefined();
    expect(() => parseProject(JSON.stringify({ ...p, speech: { language: '../x', style: 'shorts', terms: [] } }))).toThrow();
  });
});

describe('rostos e personagens', () => {
  it('lê a resposta do detector de rostos e junta repetidos', () => {
    const out: Record<string, Float32Array> = {};
    for (const s of [8, 16, 32]) { const n = (640 / s) ** 2; out[`cls_${s}`] = new Float32Array(n); out[`obj_${s}`] = new Float32Array(n); out[`bbox_${s}`] = new Float32Array(n * 4); }
    for (const i of [20 * 10 + 10, 20 * 10 + 11]) { out.cls_32[i] = 0.9; out.obj_32[i] = 0.9; out.bbox_32.set([i % 20 === 10 ? 0 : -1, 0, Math.log(4), Math.log(4)], i * 4); }
    const found = readFaces(out, 640, 640);
    expect(found).toHaveLength(1);
    expect(found[0].box.x).toBeCloseTo(0.4); expect(found[0].box.width).toBeCloseTo(0.2);
  });
  it('acha cachorro, ignora cadeira e protege a cabeça', () => {
    const out = new Float32Array(3549 * 85), at = 52 * 52 + 26 * 26 + 13 * 6 + 6;
    const put = (i: number, label: number) => out.set([0.5, 0.5, Math.log(6), Math.log(8), 0.9], i * 85) as undefined ?? out.set([0.95], i * 85 + 5 + label);
    put(at, 16); put(at + 5, 56);
    const found = readBodies(out, BODY_SIZE, BODY_SIZE);
    expect(found.map(s => s.kind)).toEqual(['animal']);
    expect(heads(found)[0].height).toBeCloseTo(found[0].box.height / 2);
  });
  it('leva o rosto da mídia para o quadro vertical', () => {
    const box = boxOnScreen({ width: 1080, height: 1920 }, { width: 1920, height: 1080 }, { scale: 1, x: 0, y: 0 }, { x: 0.25, y: 0, width: 0.5, height: 1 });
    expect(box.x).toBeCloseTo(0.25); expect(box.height).toBeCloseTo(1080 * 1080 / 1920 / 1920);
  });
});
