// Cria os sons e as músicas que vêm com o FlipCut. São calculados aqui, do zero: não dependem da licença de ninguém.
// Uso: node scripts/build-sounds.mjs   (precisa do ffmpeg para gravar em MP3)
import { execFileSync } from 'node:child_process';

const RATE = 44_100, TAU = Math.PI * 2;
let seed = 1;
const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };
const env = (t, attack, fall) => t < 0 ? 0 : Math.min(1, t / attack) * Math.exp(-Math.max(0, t - attack) / fall);
const sine = (f, t) => Math.sin(TAU * f * t);
const note = n => 440 * 2 ** ((n - 69) / 12);

/** `fn(t)` devolve [esquerdo, direito] ou um número. */
function render(seconds, fn) {
  seed = 7;
  const out = new Float32Array(Math.round(seconds * RATE) * 2);
  for (let i = 0; i < out.length / 2; i++) { const v = fn(i / RATE), [l, r] = Array.isArray(v) ? v : [v, v]; out[i * 2] = l; out[i * 2 + 1] = r; }
  return out;
}
/** Filtro passa-baixa simples com corte variável. */
const lowpass = () => { let y = 0, z = 0; return (x, f) => { const k = 1 - Math.exp(-TAU * f / RATE); y += (x - y) * k; z += (y - z) * k; return z; }; };

const EFFECTS = {
  passagem: () => { const l = lowpass(), r = lowpass(); return render(0.9, t => { const k = Math.exp(-(((t - 0.42) / 0.16) ** 2)), f = 300 + 5200 * k, pan = Math.min(1, t / 0.85); return [l(noise(), f) * k * (1.5 - pan) * 1.6, r(noise(), f) * k * (0.5 + pan) * 1.6]; }); },
  'passagem-rapida': () => { const f = lowpass(); return render(0.4, t => f(noise(), 900 + 9000 * Math.exp(-(((t - 0.16) / 0.06) ** 2))) * Math.exp(-(((t - 0.16) / 0.07) ** 2)) * 1.7); },
  impacto: () => { const f = lowpass(); return render(2.2, t => (sine(48, t + 0.03 * Math.exp(-t * 18)) * env(t, 0.003, 0.5) + f(noise(), 2400 * Math.exp(-t * 9) + 80) * env(t, 0.002, 0.16) * 1.4) * 0.8); },
  estouro: () => render(0.16, t => sine(520 + 900 * Math.exp(-t * 40), t) * env(t, 0.002, 0.03) * 0.8),
  clique: () => render(0.08, t => (noise() * env(t, 0.0005, 0.004) + sine(2100, t) * env(t, 0.0005, 0.006)) * 0.6),
  sino: () => render(2.4, t => [1, 2.01, 2.98, 4.2].reduce((s, m, i) => s + sine(1175 * m, t) * env(t, 0.002, 0.7 / (i + 1)) / (i + 1.4), 0) * 0.45),
  acerto: () => render(0.9, t => ([76, 83].reduce((s, n, i) => s + sine(note(n), t) * env(t - i * 0.11, 0.004, 0.22), 0)) * 0.42),
  erro: () => render(0.6, t => (Math.sign(sine(155, t)) * 0.3 + Math.sign(sine(147, t)) * 0.3) * (t % 0.28 < 0.2 ? 1 : 0) * (t < 0.5 ? 0.6 : 0)),
  suspense: () => { const f = lowpass(); return render(3, t => { const k = (t / 3) ** 2; return (f(noise(), 200 + 7000 * k) * 0.8 + sine(110 * 2 ** (t * 0.9), t) * 0.16) * k * (t > 2.96 ? (3 - t) / 0.04 : 1); }); },
  descida: () => render(1.6, t => sine(900 * Math.exp(-t * 1.3) / 1.3 * -1, t) * env(t, 0.01, 0.6) * 0.5),
  falha: () => render(0.7, t => { const cell = Math.floor(t * 34), on = Math.sin(cell * 91.7) > -0.2; return on ? Math.sign(sine(180 + 1400 * Math.abs(Math.sin(cell * 12.9)), t)) * 0.28 * (t < 0.6 ? 1 : 0) + noise() * 0.05 : 0; }),
  camera: () => render(0.35, t => noise() * (env(t, 0.001, 0.012) + env(t - 0.11, 0.001, 0.02)) * 0.7),
  tecla: () => render(0.12, t => (noise() * env(t, 0.0005, 0.006) * 0.5 + sine(240, t) * env(t, 0.001, 0.014) * 0.5)),
  coracao: () => render(1, t => (sine(52, t) * env(t, 0.008, 0.07) + sine(46, t) * env(t - 0.24, 0.008, 0.09)) * 0.95),
  brilho: () => render(1.8, t => [84, 88, 91, 96, 100, 103].reduce((s, n, i) => s + sine(note(n), t) * env(t - i * 0.07, 0.002, 0.4), 0) * 0.17),
  chuva: () => { const l = lowpass(), r = lowpass(); return render(8, t => { const e = Math.min(1, t, 8 - t); return [l(noise(), 3800) * e * 0.6 + (Math.abs(noise()) > 0.9996 ? 0.25 : 0) * e, r(noise(), 3800) * e * 0.6]; }); },
  vento: () => { const l = lowpass(), r = lowpass(); return render(8, t => { const e = Math.min(1, t, 8 - t), g = 420 + 260 * Math.sin(t * 0.9) + 120 * Math.sin(t * 2.3); return [l(noise(), g) * e * 2, r(noise(), g * 1.1) * e * 2]; }); },
};

/** Músicas: acordes, baixo, batida e melodia, num compasso que se repete sem emenda. */
function music({ bpm, bars, chords, kick, snare, hat, pluck, pad, bass, swing = 0 }) {
  const beat = 60 / bpm, length = bars * 4 * beat, f = lowpass(), g = lowpass(), seedOf = i => Math.abs(Math.sin(i * 127.1) * 43758.5) % 1;
  return render(length, t => {
    const at = t / beat, bar = Math.floor(at / 4), chord = chords[bar % chords.length], step = at * 2, i = Math.floor(step), off = i % 2 ? swing * beat : 0, tNote = (step - i) * beat / 2 - off;
    const inBeat = at % 1 * beat, b = Math.floor(at) % 4;
    const duck = kick ? 1 - 0.55 * Math.exp(-inBeat * 9) : 1;
    let l = 0, r = 0;
    if (pad) { const x = chord.reduce((s, n) => s + sine(note(n), t) + 0.5 * sine(note(n) * 1.004, t) + 0.22 * sine(note(n) * 2, t), 0) * pad * 0.09 * duck; l += x; r += x; }
    if (pluck) { const n = chord[Math.floor(seedOf(i % 16 + 3) * chord.length)] + 12 * (1 + (seedOf(i % 16 + 40) > 0.7 ? 1 : 0)), x = (sine(note(n), t) + 0.35 * sine(note(n) * 2, t)) * env(tNote, 0.003, 0.16) * pluck * (seedOf(i % 16 + 9) > 0.25 ? 0.3 : 0), pan = 0.5 + 0.35 * Math.sin(i * 1.7); l += x * (1 - pan) * 2; r += x * pan * 2; }
    if (bass) { const x = f(Math.sign(sine(note(chord[0] - 24), t)) * 0.5, 320) * bass * env(tNote + 0.02, 0.01, 0.3) * duck; l += x; r += x; }
    if (kick?.includes(b)) { const x = sine(52, inBeat + 0.035 * Math.exp(-inBeat * 26)) * env(inBeat, 0.002, 0.13) * 0.85; l += x; r += x; }
    if (snare?.includes(b)) { const x = (g(noise(), 6500) * 0.8 + sine(190, inBeat) * 0.3) * env(inBeat, 0.001, 0.075) * 0.75; l += x; r += x; }
    if (hat) { const x = noise() * env(tNote, 0.001, i % 2 ? 0.035 : 0.014) * hat * 0.16; l += x * 0.8; r += x * 1.2; }
    return [Math.tanh(l * 0.9), Math.tanh(r * 0.9)];
  });
}
const MUSIC = {
  'musica-animada': () => music({ bpm: 120, bars: 8, chords: [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 67]], kick: [0, 1, 2, 3], snare: [1, 3], hat: 0.9, pluck: 1, pad: 0.6, bass: 0.8 }),
  'musica-calma': () => music({ bpm: 76, bars: 6, chords: [[57, 60, 64, 71], [53, 57, 60, 67], [60, 64, 67, 74]], kick: [0, 2], snare: [1, 3], hat: 0.4, pluck: 0.8, pad: 1, bass: 0.6, swing: 0.12 }),
  'musica-tensa': () => music({ bpm: 96, bars: 6, chords: [[50, 53, 57], [50, 53, 58], [48, 51, 55]], kick: [0], hat: 0.35, pad: 1.3, bass: 1 }),
};

for (const [name, make] of Object.entries({ ...EFFECTS, ...MUSIC })) {
  const samples = make();
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  const target = name.startsWith('musica') ? 0.7 : 0.85;
  for (let i = 0; i < samples.length; i++) samples[i] *= target / peak;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', name.startsWith('musica') ? '128k' : '96k', '-map_metadata', '-1',
    new URL(`../public/samples/${name}.mp3`, import.meta.url).pathname], { input: Buffer.from(samples.buffer) });
}
