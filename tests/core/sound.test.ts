import { describe, expect, it } from 'vitest';
import { SoundProbe, soundIssues } from '../../src/core/sound-check';
import { reachOf, stretch } from '../../src/core/stretch';
import { CEILING, VOICES, beatsIn, cutOnBeats, markBeats, musicClip, placeParts, setGain, silencesOf, treatVoice } from '../../src/core/voice';
import { DEFAULT_SILENCE } from '../../src/core/silence';
import { activeSide, clipEnd, mainTrack, makeChannel } from '../../src/core/project';
import { validateProject } from '../../src/core/validate';
import { add, sample } from './helpers';

const RATE = 48_000;
const tone = (seconds: number, level: number, f = 300) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => Math.sin(2 * Math.PI * f * i / RATE) * level);
const heard = (...parts: Float32Array[][]) => { const p = new SoundProbe(); for (const x of parts) p.add(x); return p.result; };
const kinds = (h: ReturnType<typeof heard>) => soundIssues(h, -14).map(i => i.kind);

describe('conferência do som', () => {
  it('som bom não gera aviso', () => { const t = tone(4, 0.28); expect(kinds(heard([t, t]))).toEqual([]); });
  it('avisa estouro, com o momento', () => {
    const ok = tone(2, 0.2), hot = tone(0.5, 1.6).map(v => Math.max(-1, Math.min(1, v))), h = heard([ok, ok], [hot, hot]);
    expect(kinds(h)[0]).toBe('clipped'); expect(h.clipped[0]).toBeCloseTo(2, 1);
  });
  it('avisa muito baixo e um lado só', () => { const t = tone(3, 0.02); expect(kinds(heard([t, new Float32Array(t.length)]))).toEqual(['oneSide', 'quiet']); });
  it('avisa silêncio no começo e vídeo mudo', () => {
    const t = tone(3, 0.28), z = new Float32Array(RATE * 1.5), h = heard([z, z], [t, t]);
    expect(kinds(h)).toEqual(['lateStart']); expect(h.opening).toBeCloseTo(1.5, 1);
    expect(kinds(heard([z, z]))).toEqual(['silent']);
  });
});

describe('volume geral', () => {
  it('só usa o limitador quando o pico passaria do teto', () => {
    const m = makeChannel(); setGain(m, 4, 0.2); expect(m.audio).toEqual([]);
    setGain(m, 6, 0.9); expect(m.audio.map(e => e.type)).toEqual(['limiter']);
    expect(m.audio[0].values[0] + 20 * Math.log10(m.volume)).toBeCloseTo(CEILING, 5);
    setGain(m, -1, 0.5); expect(m.audio).toHaveLength(1); // já segurava picos: tirar traria todos de volta
  });
  it('gravação muito baixa sobe o que faltar pela entrada do limitador', () => {
    const m = makeChannel(), sum = () => 20 * Math.log10(m.volume) + (m.audio[0]?.values[1] ?? 0);
    setGain(m, 20, 0.05); expect(sum()).toBeCloseTo(20, 5); expect(m.audio[0].values[0] + 20 * Math.log10(m.volume)).toBeLessThanOrEqual(CEILING + 1e-9);
    setGain(m, -3, 0.8); expect(sum()).toBeCloseTo(17, 5);
  });
});

describe('velocidade sem mudar o tom', () => {
  const pitch = (d: Float32Array) => { let n = 0; for (let i = 1; i < d.length; i++) if (d[i - 1] < 0 && d[i] >= 0) n++; return n / (d.length / RATE); };
  for (const speed of [0.5, 1.5, 2]) it(`${speed}x mantém 300 Hz e o tamanho`, () => {
    const source = tone(8, 0.5), out = stretch({ channels: [source], start: 0, rate: RATE }, speed, 0, 3)[0];
    expect(out.length).toBe(3 * RATE);
    expect(pitch(out)).toBeGreaterThan(297); expect(pitch(out)).toBeLessThan(303);
    const power = Math.sqrt(out.reduce((s, v) => s + v * v, 0) / out.length); expect(power).toBeGreaterThan(0.33); expect(power).toBeLessThan(0.37);
  });
  it('blocos separados saem iguais ao trecho inteiro', () => {
    let seed = 3; const source = Float32Array.from({ length: 30 * RATE }, (_, i) => Math.sin(i * 0.03 + Math.sin(i / 9000) * 20) * 0.4 + (seed = seed * 16807 % 2147483647) / 2147483647 * 0.05), speed = 1.4;
    const cut = (from: number, to: number) => { const [a, b] = reachOf(speed, from, to), low = Math.max(0, Math.round(a * RATE)), piece = source.subarray(low, Math.round(b * RATE)); return stretch({ channels: [piece], start: low / RATE, rate: RATE }, speed, from, to)[0]; };
    const whole = cut(0, 16), late = cut(9, 11);
    let worst = 0; for (let i = 0; i < late.length; i++) worst = Math.max(worst, Math.abs(late[i] - whole[9 * RATE + i]));
    expect(worst).toBeLessThan(1e-6);
  });
});

describe('voz, silêncio e ritmo', () => {
  it('trata a voz sem apagar outros efeitos, e tira depois', () => {
    const p = sample(), c = add(p, 'main', 'a'), s = activeSide(c);
    s.audio = [{ type: 'echo', on: true, values: [300, 0.3, 4000, 0.2] }];
    for (const id of Object.keys(VOICES) as (keyof typeof VOICES)[]) for (const k of [0, 0.5, 1]) { expect(treatVoice(p, [c.id], id, k)).toBe(1); validateProject(JSON.parse(JSON.stringify(p))); }
    expect(s.audio.at(-1)!.type).toBe('echo'); expect(s.audio.filter(e => e.type === 'denoise')).toHaveLength(1);
    treatVoice(p, [c.id], null); expect(s.audio.map(e => e.type)).toEqual(['echo']);
    s.volume = 0; expect(treatVoice(p, [c.id], 'host')).toBe(0);
  });
  it('conta só os silêncios do trecho usado', () => {
    const p = sample(), c = add(p, 'main', 'a'), s = activeSide(c), levels = Float32Array.from({ length: 500 }, (_, i) => i >= 100 && i < 200 ? 0.1 : 0);
    s.in = 1; s.duration = 4;
    const found = silencesOf(c, levels, DEFAULT_SILENCE);
    expect(found).toHaveLength(2); expect(found[0][0]).toBe(1); expect(found[1][1]).toBe(5);
    expect(silencesOf(c, levels, { ...DEFAULT_SILENCE, minDuration: 2.5 })).toHaveLength(1);
  });
  it('acha a batida de 120 por minuto, marca e corta', () => {
    const p = sample(), c = add(p, 'main', 'a'), music = add(p, 'audio', 's', 0), levels = Float32Array.from({ length: 1000 }, (_, i) => i % 25 < 3 ? 0.5 : 0.05);
    expect(musicClip(p, () => levels)).toBe(music);
    const beats = beatsIn(music, levels, 2);
    expect(beats[1] - beats[0]).toBeCloseTo(1, 1);
    markBeats(p, beats); expect(p.markers.length).toBe(beats.length);
    const before = mainTrack(p).clips.length, end = clipEnd(c), cuts = cutOnBeats(p, c.id, beats);
    expect(cuts).toBeGreaterThan(2); expect(mainTrack(p).clips.length).toBe(before + cuts); expect(clipEnd(mainTrack(p).clips.at(-1)!)).toBeCloseTo(end, 3);
  });
  it('voz e música estimadas entram em trilhas próprias e o original fica mudo', () => {
    const p = sample(), c = add(p, 'main', 'a'), base = p.media.find(m => m.id === 's')!, part = (id: string) => ({ ...base, id, name: `${id}.wav` });
    const made = placeParts(p, c.id, part('v'), part('m'), ['Voz', 'Música']);
    expect(made).toHaveLength(2); expect(activeSide(c).volume).toBe(0); expect(p.tracks.filter(t => ['Voz', 'Música'].includes(t.name))).toHaveLength(2);
    validateProject(JSON.parse(JSON.stringify(p)));
  });
});
