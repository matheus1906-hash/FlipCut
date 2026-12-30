import { expect, it } from 'vitest';
import { Fourier, separate, wavOf } from '../../src/core/separate';

const RATE = 16_000, SECONDS = 16;
const ratio = (want: Float32Array, got: Float32Array) => { let s = 0, e = 0; for (let i = RATE; i < want.length - RATE; i++) { s += want[i] ** 2; e += (want[i] - got[i]) ** 2; } return 10 * Math.log10(s / e); };
/** Acordes que se repetem a cada 2 s e uma voz que nunca repete, com tom e formantes mudando. */
function scene() {
  const n = RATE * SECONDS, music = new Float32Array(n), voice = new Float32Array(n), notes = [[220, 277, 330], [196, 247, 294], [175, 220, 262], [196, 247, 330]];
  let turn = 0, seed = 7;
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  let pitch = 140, goal = 140, form = 700, aim = 700, loud = 0, want = 1;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, beat = t % 0.5;
    for (const f of notes[Math.floor(t * 2) % 4]) music[i] += Math.sin(2 * Math.PI * f * t) * Math.exp(-beat * 3) * 0.09;
    if (i % 2400 === 0) { goal = 110 + next() * 130; aim = 400 + next() * 1500; want = next() > 0.25 ? 1 : 0; }
    pitch += (goal - pitch) * 0.0006; form += (aim - form) * 0.0008; loud += (want - loud) * 0.002; turn += pitch / RATE;
    for (let h = 1; h < 24; h++) { const f = pitch * h, a = 1 / (1 + ((f - form) / 200) ** 2) + 0.35 / (1 + ((f - 2600) / 400) ** 2); voice[i] += Math.sin(2 * Math.PI * h * turn) * a * loud * 0.12; }
  }
  return { music, voice };
}

it('a transformada vai e volta', () => {
  const re = Float64Array.from({ length: 64 }, (_, i) => Math.sin(i) + i % 5), im = new Float64Array(64), before = re.slice(), f = new Fourier(64);
  f.run(re, im); f.run(re, im, 1);
  re.forEach((v, i) => expect(v / 64).toBeCloseTo(before[i], 9));
});
it('separa voz e música, e as duas somadas devolvem o original', () => {
  const { music: soft, voice } = scene(), music = soft.map(v => v * 2), mix = music.map((v, i) => v + voice[i]), done = separate([mix], RATE);
  const before = ratio(voice, mix), after = ratio(voice, done.voice[0]);
  expect(after - before).toBeGreaterThan(3);
  for (let i = 0; i < mix.length; i += 97) expect(done.voice[0][i] + done.music[0][i]).toBeCloseTo(mix[i], 5);
});
it('em estéreo, o que está só de um lado vai para a música', () => {
  const { music, voice } = scene(), l = music.map((v, i) => v * 1.6 + voice[i]), r = music.map((v, i) => v * 0.2 + voice[i]), done = separate([l, r], RATE);
  expect(ratio(voice, done.voice[0]) - ratio(voice, l)).toBeGreaterThan(5);
});
it('escreve um WAV válido', () => { const w = wavOf([new Float32Array(10), new Float32Array(10)], 48_000); expect(new TextDecoder().decode(w.subarray(0, 4))).toBe('RIFF'); expect(w.length).toBe(84); });
