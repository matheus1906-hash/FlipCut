import { describe, expect, it } from 'vitest';
import { addCaptions, captionsOf, removeCaptions } from '../../src/core/captions';
import { splitClip } from '../../src/core/edit';
import { activeSide } from '../../src/core/project';
import { SPEECH_RATE, clipsWithSound, groupWords, levelSpeech, placeWords, splitSpeech, type Word } from '../../src/core/speech';
import { parseProject } from '../../src/core/validate';
import { spokenWord } from '../../src/engine/titles';
import { add, sample, track } from './helpers';

/** Som de teste: pares [segundos, volume]. */
const sound = (...parts: [number, number][]) => Float32Array.from(
  parts.flatMap(([seconds, level]) => Array.from({ length: seconds * SPEECH_RATE }, (_, i) => level * Math.sin(i / 5))));
const seconds = (parts: [number, number][]) => parts.map(([a, b]) => [a / SPEECH_RATE, b / SPEECH_RATE]);
const say = (text: string, from = 0, each = 0.3): Word[] =>
  text.split(' ').map((w, i) => ({ text: ` ${w}`, start: from + i * each, end: from + (i + 1) * each }));
const LIMITS = { maxChars: 30, maxSeconds: 3 };

describe('trechos de fala', () => {
  it('ignora silêncio e som vazio', () => {
    expect(splitSpeech(new Float32Array(0))).toEqual([]);
    expect(splitSpeech(sound([10, 0]))).toEqual([]);
  });
  it('separa falas com pausa longa entre elas', () => {
    const [a, b, ...rest] = seconds(splitSpeech(sound([4, 0], [3, 0.1], [8, 0], [2, 0.1], [4, 0])));
    expect(rest).toEqual([]);
    expect(a[0]).toBeCloseTo(3.8, 1); expect(a[1]).toBeCloseTo(7.2, 1);
    expect(b[0]).toBeCloseTo(14.8, 1); expect(b[1]).toBeCloseTo(17.2, 1);
  });
  it('acha fala muito baixa quando o fundo é silencioso', () => {
    expect(splitSpeech(sound([5, 0.0002], [3, 0.004], [5, 0.0002]))).toHaveLength(1);
  });
  it('corta fala longa no ponto mais quieto, sem perder nem repetir som', () => {
    const parts = seconds(splitSpeech(sound([22, 0.1], [0.4, 0.01], [30, 0.1])));
    expect(parts[0][1]).toBeGreaterThan(21.9); expect(parts[0][1]).toBeLessThan(22.5);
    for (const [a, b] of parts) expect(b - a).toBeLessThanOrEqual(30);
    parts.slice(1).forEach(([a], i) => expect(a - parts[i][1]).toBeLessThan(0.05));
    expect(parts.at(-1)![1]).toBeCloseTo(52.4, 1);
  });
  it('aproxima quem fala baixo de quem fala alto', () => {
    const out = levelSpeech(sound([3, 0.5], [3, 0.01]));
    const peak = (at: number) => Math.max(...out.subarray(at * SPEECH_RATE, (at + 1) * SPEECH_RATE));
    expect(peak(1) / peak(4)).toBeLessThan(1.5);
    expect(Math.max(...out)).toBeLessThanOrEqual(1);
  });
});

describe('palavras em legendas', () => {
  it('respeita frases, pausas, largura e tempo', () => {
    const got = groupWords([...say('Olá mundo. Tudo bem'), ...say('com você', 5), ...say('uma frase bem comprida que não cabe inteira aqui', 8)], LIMITS);
    expect(got.slice(0, 3).map(c => c.text)).toEqual(['Olá mundo.', 'Tudo bem', 'com você']);
    for (const c of got) { expect(c.text.length).toBeLessThanOrEqual(30); expect(c.end).toBeGreaterThan(c.start); }
    got.slice(1).forEach((c, i) => expect(c.start).toBeGreaterThanOrEqual(got[i].end));
  });
  it('junta japonês sem inserir espaços e conta ideogramas em dobro', () => {
    const words = [...'今日はとてもいい天気ですね散歩に行きましょう'].map((text, i) => ({ text, start: i / 10, end: (i + 1) / 10 }));
    const got = groupWords(words, LIMITS);
    expect(got.map(c => c.text).join('')).toBe('今日はとてもいい天気ですね散歩に行きましょう');
    expect(got[0].text.length).toBe(15);
    expect(got[0].timing).toHaveLength(1);
  });
  it('guarda o momento de cada palavra e segue esse momento no destaque', () => {
    const [c] = groupWords([{ text: ' um', start: 1, end: 1.4 }, { text: ' dois', start: 2, end: 2.75 }], LIMITS);
    expect(c.timing).toEqual([0, 0.5]);
    expect([0, 0.49, 0.5, 1].map(t => spokenWord(c.timing, 2, t))).toEqual([0, 0, 1, 1]);
    // Texto reescrito com outra quantidade de palavras: volta ao ritmo constante.
    expect(spokenWord(c.timing, 4, 0.5)).toBe(2);
  });
});

describe('legendas no projeto', () => {
  it('leva os tempos da mídia para a linha do tempo, com velocidade e corte', () => {
    const p = sample(), clip = add(p, 'video', 'b');
    activeSide(clip).speed = 2;
    clip.start = 10;
    expect(placeWords(clip, [{ text: ' a', start: 2, end: 3 }, { text: ' b', start: 7.9, end: 9 }, { text: ' c', start: 8.5, end: 9 }]))
      .toEqual([{ text: ' a', start: 11, end: 11.5 }, { text: ' b', start: 13.95, end: 14 }]);
  });
  it('escolhe os clipes certos para cada alcance', () => {
    const p = sample(), a = add(p, 'main', 'a'), b = add(p, 'main', 'b');
    expect(clipsWithSound(p, 'clip', b.id)).toEqual([b]);
    expect(clipsWithSound(p, 'videos', null)).toEqual([a, b]);
    activeSide(a).volume = 0;
    expect(clipsWithSound(p, 'all', null)).toEqual([b]);
    track(p, 'main').muted = true;
    expect(clipsWithSound(p, 'all', null)).toEqual([]);
  });
  it('troca as legendas antigas, sobrevive a salvar e abrir, e recusa tempos inválidos', () => {
    const p = sample();
    addCaptions(p, groupWords(say('um dois três.'), LIMITS));
    removeCaptions(p);
    expect(captionsOf(p)).toEqual([]);
    addCaptions(p, groupWords(say('quatro cinco.'), LIMITS), 'phrases');
    const again = parseProject(JSON.stringify(p));
    expect(captionsOf(again).map(c => c.text)).toEqual(['quatro cinco.']);
    const side = again.tracks.flatMap(t => t.clips).map(activeSide).find(s => s.text)!;
    expect(side.timing).toHaveLength(2);
    expect(side.textStyle).toBe('box');
    side.timing = ['x'] as unknown as number[];
    expect(() => parseProject(JSON.stringify(again))).toThrow();
  });
  it('dividir a legenda descarta os tempos, que não valem mais', () => {
    const p = sample();
    addCaptions(p, groupWords(say('um dois três quatro', 0, 0.5), LIMITS));
    const clip = p.tracks.flatMap(t => t.clips).find(c => activeSide(c).text)!;
    splitClip(p, clip.id, clip.start + 1);
    expect(p.tracks.flatMap(t => t.clips).filter(c => activeSide(c).text).map(c => activeSide(c).timing)).toEqual([[], []]);
  });
});
