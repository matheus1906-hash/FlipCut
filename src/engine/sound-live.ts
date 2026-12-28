// Etapas de som de estúdio, calculadas amostra a amostra. Tudo o que oscila ou sorteia depende só do tempo do
// projeto (`at`): blocos exportados em separado saem iguais ao som inteiro e se emendam sem estalo.
import type { StudioMode } from '../core/catalog/audio';

declare const sampleRate: number;

export type Process = (x: Float32Array, y: Float32Array, n: number) => void;
type Maker = (v: number[], at: number) => Process;

export const lin = (db: number) => 10 ** (db / 20);
export const toDb = (v: number) => 20 * Math.log10(Math.max(v, 1e-6));
/** Quanto do valor anterior fica a cada amostra, para um tempo em segundos. */
export const hold = (seconds: number) => Math.exp(-1 / Math.max(1, seconds * sampleRate));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const onePole = (f: number) => 1 - Math.exp(-2 * Math.PI * f / sampleRate);

/** Sorteio de -1 a 1 que depende só do número pedido. */
function chance(n: number) {
  let t = Math.imul(n ^ n >>> 15, 0x2c1b3c6d);
  t ^= t >>> 12;
  t = Math.imul(t, 0x297a2d39);
  t ^= t >>> 15;
  return (t >>> 0) / 2147483648 - 1;
}
/** O mesmo sorteio, passando suavemente de um valor ao outro `rate` vezes por segundo. */
function drift(position: number, rate: number, salt: number) {
  const at = position * rate / sampleRate, i = Math.floor(at), k = at - i, s = k * k * (3 - 2 * k);
  return chance(i * 31 + salt) * (1 - s) + chance((i + 1) * 31 + salt) * s;
}

/** Visita cada amostra com o seu lugar no tempo do projeto. */
function each(at: number, fn: (l: number, r: number, position: number) => void, out: Float64Array): Process {
  let position = Math.round(at * sampleRate);
  return (x, y, n) => {
    for (let i = 0; i < n; i++) { fn(x[i], y[i], position++); x[i] = out[0]; y[i] = out[1]; }
  };
}

/** Som dos últimos segundos, lido em qualquer ponto do passado. */
class Line {
  private data: Float32Array;
  private head = 0;
  constructor(seconds: number) { this.data = new Float32Array(Math.ceil(seconds * sampleRate) + 4); }
  write(v: number) { this.head = (this.head + 1) % this.data.length; this.data[this.head] = v; }
  read(delay: number) {
    const size = this.data.length, d = clamp(delay, 0, size - 3), whole = Math.floor(d), k = d - whole;
    const a = (this.head - whole + size) % size;
    return this.data[a] * (1 - k) + this.data[(a - 1 + size) % size] * k;
  }
}
const pair = (seconds: number) => [new Line(seconds), new Line(seconds)] as const;

/** Entrada e saída curtas de um trecho, para o corte não estalar. */
const edges = (q: number, length: number, fade = 0.003 * sampleRate) => clamp(Math.min(q, length - 1 - q) / Math.min(fade, length / 3), 0, 1);

class Biquad {
  private b0 = 0; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0;
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  /** Passa-faixa com ganho 1 no centro. */
  band(f: number, q: number) {
    const w = 2 * Math.PI * Math.min(f, sampleRate * 0.45) / sampleRate, alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
    this.b0 = alpha / a0; this.b1 = 0; this.b2 = -alpha / a0; this.a1 = -2 * Math.cos(w) / a0; this.a2 = (1 - alpha) / a0;
    return this;
  }
  run(x: number) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

/** Muda o tom por grãos presos ao relógio do projeto. */
class Shifter {
  private line: Line;
  private ratios = [1, 1];
  private last = -1;
  constructor(private length: number, private most = 2) { this.line = new Line((length * Math.max(1, most) + length) / sampleRate + 0.01); }
  run(v: number, position: number, ratio: number) {
    this.line.write(v);
    const half = this.length / 2, index = Math.floor(position / half);
    if (index !== this.last) { this.ratios[index & 1] = clamp(ratio, 0.25, this.most); this.last = index; }
    let out = 0;
    for (const i of [index, index - 1]) {
      const age = position - i * half, r = this.ratios[i & 1];
      // Quem lê mais rápido precisa começar mais atrás, para nunca alcançar o presente.
      out += this.line.read(Math.max(0, r - 1) * this.length + age * (1 - r)) * Math.sin(Math.PI * age / this.length) ** 2;
    }
    return out;
  }
}

const SCALES = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 10], [0, 2, 4, 7, 9], [0, 3, 5, 7, 10], [0]];
const DECIMATE = 4, LISTEN = 320;
/** Afina a voz na nota mais próxima da escala. */
const tune: Maker = ([key, scale, speed, amount, semitones], at) => {
  const rate = sampleRate / DECIMATE, minLag = Math.floor(rate / 700), maxLag = Math.ceil(rate / 70), size = LISTEN + maxLag;
  const heard = new Float32Array(size), flat = new Float32Array(size), length = Math.round(0.036 * sampleRate), out = new Float64Array(2);
  const voices = [new Shifter(length, 4), new Shifter(length, 4)], notes = SCALES[Math.round(scale)] ?? SCALES[0], glide = hold(0.002 + (1 - speed) * 0.25), cut = onePole(1800);
  let head = 0, soft = 0, wanted = 0, now = 0;
  const nearest = (midi: number) => {
    let best = midi, gap = 99;
    for (let octave = -1; octave <= 1; octave++) for (const n of notes) {
      const note = Math.floor((midi - key) / 12) * 12 + key + n + octave * 12;
      if (Math.abs(note - midi) < gap) { gap = Math.abs(note - midi); best = note; }
    }
    return best;
  };
  const listen = () => {
    let power = 0;
    for (let i = 0; i < size; i++) { flat[i] = heard[(head + i) % size]; power += flat[i] ** 2; }
    if (power / size < 1e-5) return;
    let best = 0, lag = 0;
    const score = (l: number) => {
      let s = 0, a = 1e-9, b = 1e-9;
      for (let i = 0; i < LISTEN; i++) { const u = flat[i], v = flat[i + l]; s += u * v; a += u * u; b += v * v; }
      return s / Math.sqrt(a * b);
    };
    let before = score(minLag - 1), here = score(minLag);
    for (let l = minLag; l < maxLag; l++) {
      const next = score(l + 1);
      // Um pico mais longo só ganha se for bem melhor: evita cair uma oitava.
      if (here > before && here >= next && here > best * 1.06) { best = here; lag = l + 0.5 * (before - next) / (before - 2 * here + next || 1); }
      before = here; here = next;
    }
    if (best < 0.72) { wanted = 0; return; }
    const midi = 69 + 12 * Math.log2(rate / lag / 440);
    wanted = (nearest(midi) - midi) * amount;
  };
  return each(at, (l, r, position) => {
    soft += ((l + r) / 2 - soft) * cut;
    if (position % DECIMATE === 0) { heard[head] = soft; head = (head + 1) % size; }
    if (position % 512 === 0) listen();
    now = wanted + (now - wanted) * glide;
    const ratio = 2 ** ((now + semitones) / 12);
    out[0] = voices[0].run(l, position, ratio); out[1] = voices[1].run(r, position, ratio);
  }, out);
};

const VOICES = 16;
/** A fala molda um sintetizador. */
const vocode: Maker = ([pitch, wave, mix, bright], at) => {
  const out = new Float64Array(2), fall = hold(0.018), top = 3800 + bright * 4200;
  const bands = Array.from({ length: VOICES }, (_, i) => { const f = 140 * (top / 140) ** (i / (VOICES - 1)); return { f, ear: new Biquad().band(f, 4.5), mouth: new Biquad().band(f, 4.5), level: 0 }; });
  const notes = wave === 3 ? [1, 1.26, 1.498, 2] : wave === 4 ? [1, 1.189, 1.498, 2] : [1];
  return each(at, (l, r, position) => {
    const voice = (l + r) / 2, hiss = chance(position);
    let source = 0;
    for (const n of notes) { const k = position * pitch * n / sampleRate % 1; source += wave === 1 ? (k < 0.5 ? 1 : -1) : wave === 2 ? hiss : 2 * k - 1; }
    source /= Math.sqrt(notes.length);
    let sum = 0;
    for (const b of bands) {
      const heard = Math.abs(b.ear.run(voice));
      b.level = heard > b.level ? heard + (b.level - heard) * 0.99 : heard + (b.level - heard) * fall;
      sum += b.mouth.run(b.f > 3200 ? source * 0.4 + hiss * 0.8 : source) * b.level;
    }
    const wet = Math.tanh(sum * 9);
    out[0] = l * (1 - mix) + wet * mix; out[1] = r * (1 - mix) + wet * mix;
  }, out);
};

const VOWELS = [[730, 1090, 2440], [530, 1840, 2480], [270, 2290, 3010], [570, 840, 2410], [300, 870, 2240]];
const vowel: Maker = ([from, to, rate, mix], at) => {
  const filters = [0, 1].map(() => [0, 1, 2].map(() => new Biquad())), out = new Float64Array(2), a = VOWELS[Math.round(from)], b = VOWELS[Math.round(to)];
  return each(at, (l, r, position) => {
    if (position % 32 === 0) {
      const k = 0.5 - 0.5 * Math.cos(2 * Math.PI * rate * position / sampleRate);
      for (const side of filters) side.forEach((f, i) => f.band(a[i] + (b[i] - a[i]) * k, 7 + i * 2));
    }
    [l, r].forEach((v, ch) => { const [p, q, s] = filters[ch]; out[ch] = v * (1 - mix) + (p.run(v) + q.run(v) * 0.8 + s.run(v) * 0.5) * 3 * mix; });
  }, out);
};

const HILBERT = [[0.6923878, 0.9360654322959, 0.988229522686, 0.9987488452737], [0.4021921162426, 0.856171088242, 0.9722909545651, 0.9952884791278]];
/** Soma o mesmo número de hertz a tudo: diferente de mudar o tom, desafina os harmônicos. */
const shift: Maker = ([hertz, mix], at) => {
  const out = new Float64Array(2);
  const chain = (row: number[]) => {
    const s = row.map(a => ({ a: a * a, x1: 0, x2: 0, y1: 0, y2: 0 }));
    return (v: number) => { for (const c of s) { const y = c.a * (v + c.y2) - c.x2; c.x2 = c.x1; c.x1 = v; c.y2 = c.y1; c.y1 = y; v = y; } return v; };
  };
  const sides = [0, 1].map(() => ({ a: chain(HILBERT[0]), b: chain(HILBERT[1]), late: 0 }));
  return each(at, (l, r, position) => {
    const w = 2 * Math.PI * (position * hertz / sampleRate % 1), c = Math.cos(w), s = Math.sin(w);
    [l, r].forEach((v, ch) => { const side = sides[ch], re = side.late, im = side.b(v); side.late = side.a(v); out[ch] = v * (1 - mix) + (re * c + im * s) * mix; });
  }, out);
};

/** Repete o primeiro pedaço de cada compasso curto. */
const repeat: Maker = ([bpm, division, times, mix], at) => {
  const step = Math.round(60 / bpm / division * sampleRate), count = Math.round(times), lines = pair(step * count / sampleRate + 0.01), out = new Float64Array(2);
  return each(at, (l, r, position) => {
    const q = position % (step * count), turn = Math.floor(q / step), k = turn ? edges(q % step, step) : 1;
    [l, r].forEach((v, ch) => { lines[ch].write(v); out[ch] = turn ? v * (1 - mix) + lines[ch].read(turn * step) * k * mix : v; });
  }, out);
};

const backward: Maker = ([length, mix], at) => {
  const size = Math.round(length / 1000 * sampleRate), lines = pair(size * 2 / sampleRate + 0.01), out = new Float64Array(2);
  return each(at, (l, r, position) => {
    const q = position % size, k = edges(q, size, 0.012 * sampleRate);
    [l, r].forEach((v, ch) => { lines[ch].write(v); out[ch] = v * (1 - mix) + lines[ch].read(2 * q + 1) * k * mix; });
  }, out);
};

/** Falhas sorteadas: some, gagueja, volta de trás para frente ou perde qualidade. */
const glitch: Maker = ([rate, amount, kind], at) => {
  const size = Math.round(sampleRate / rate), lines = pair(size * 2 / sampleRate + 0.01), out = new Float64Array(2), held = [0, 0];
  return each(at, (l, r, position) => {
    const slot = Math.floor(position / size), q = position % size, hit = (chance(slot * 7 + 3) + 1) / 2 < amount;
    const what = kind >= 1 ? Math.round(kind) : 1 + Math.floor((chance(slot * 13 + 5) + 1) * 2 * 0.9999), tiny = Math.round(size / (3 + Math.floor((chance(slot * 17) + 1) * 4))), k = edges(q, size);
    [l, r].forEach((v, ch) => {
      const line = lines[ch];
      line.write(v);
      if (position % 24 === 0) held[ch] = Math.round(v * 10) / 10;
      const broken = what === 1 ? 0 : what === 2 ? line.read(Math.floor(q / tiny) * tiny) * (q < tiny ? 1 : edges(q % tiny, tiny)) : what === 3 ? line.read(2 * q + 1) : held[ch];
      out[ch] = hit ? v * (1 - k) + broken * k : v;
    });
  }, out);
};

/** Ruído de época por baixo do som. Cala junto com ele, para não soar com o projeto parado. */
const noise: Maker = ([kind, volume], at) => {
  const gain = lin(volume), fall = hold(1.2), out = new Float64Array(2), type = Math.round(kind), s = [new Float64Array(6), new Float64Array(6)], c = [onePole(90), onePole(700), onePole(2600)];
  let awake = 0;
  const grain = (position: number, ch: number, every: number, odds: number, decay: number, salt: number) => {
    const slot = Math.floor(position / every), v = chance(slot * 5 + salt + ch * 977);
    return Math.abs(v) < odds ? Math.sign(v) * Math.exp(-(position % every) / decay) * (0.4 + Math.abs(chance(slot * 11 + salt)) * 0.6) : 0;
  };
  const make = (position: number, ch: number) => {
    const w = chance(position * 2 + ch), m = s[ch];
    m[0] += (w - m[0]) * c[0]; m[1] += (w - m[1]) * c[1]; m[2] += (w - m[2]) * c[2];
    if (type === 0) return w * 0.5;
    if (type === 1) return m[0] * 3 + m[1] * 1.4 + m[2] * 0.7 + w * 0.12;
    if (type === 2) return m[0] * 9;
    if (type === 3) return grain(position, 0, 260, 0.035, 14, 1) * 0.9 + grain(position, 0, 5200, 0.12, 70, 2) + m[1] * 0.25;
    if (type === 4) return m[2] * 0.7 + grain(position, ch, 420, 0.22, 60, 3) * w * 0.8;
    if (type === 5) return (m[2] - m[0]) * (1.1 + drift(position, 3, 9)) + (chance(Math.floor(position / 4800) + 40) > 0.75 ? Math.sin(position * 0.19) * 0.12 : 0);
    if (type === 6) return m[1] * 2 * (1 + 0.25 * Math.sin(2 * Math.PI * 24 * position / sampleRate)) + 0.12 * Math.sin(2 * Math.PI * 118 * position / sampleRate);
    if (type === 7) return m[1] * 2.6 * (0.55 + 0.45 * drift(position, 0.35, 21 + ch)) + w * 0.03;
    return m[0] * 4 + grain(position, ch, 3600, 0.16, 120, 6) * w * 1.3 + grain(position, 1 - ch, 900, 0.05, 25, 7) * 0.7;
  };
  return each(at, (l, r, position) => {
    const peak = Math.max(Math.abs(l), Math.abs(r)) > 1e-5 ? 1 : 0;
    awake = peak > awake ? peak + (awake - peak) * 0.999 : awake * fall;
    out[0] = l + make(position, 0) * gain * awake; out[1] = r + make(position, 1) * gain * awake;
  }, out);
};

/** Rotação irregular de fita ou disco. */
const wow: Maker = ([rate, depth, flutter], at) => {
  const lines = pair(0.08), out = new Float64Array(2), base = 0.022 * sampleRate;
  return each(at, (l, r, position) => {
    const late = base + (drift(position, rate, 4) * depth * 0.016 + Math.sin(2 * Math.PI * 8.3 * position / sampleRate) * flutter * 0.0009) * sampleRate;
    [l, r].forEach((v, ch) => { lines[ch].write(v); out[ch] = lines[ch].read(late); });
  }, out);
};

/** O disco vai parando no fim de cada intervalo. */
const brake: Maker = ([every, length], at) => {
  const period = Math.round(every * sampleRate), size = Math.min(period * 0.9, length * sampleRate), lines = pair(size / 2 / sampleRate + 0.02), out = new Float64Array(2);
  return each(at, (l, r, position) => {
    const q = position % period, u = Math.max(0, q - (period - size)), k = u / size, g = Math.min(u ? 1 - k ** 5 : 1, q / (0.004 * sampleRate), 1);
    [l, r].forEach((v, ch) => { lines[ch].write(v); out[ch] = lines[ch].read(size * k * k / 2) * g; });
  }, out);
};

const steady = (at: number, gainOf: (position: number) => number, smooth = 0.002): Process => {
  const out = new Float64Array(2), k = hold(smooth);
  let g = -1;
  return each(at, (l, r, position) => { const want = gainOf(position); g = g < 0 ? want : want + (g - want) * k; out[0] = l * g; out[1] = r * g; }, out);
};
/** A música abaixa a cada batida e volta a subir. */
const pump: Maker = ([bpm, depth, curve], at) => {
  const beat = 60 / bpm * sampleRate;
  return steady(at, position => 1 - depth * (1 - Math.min(1, position % beat / beat / 0.85) ** curve));
};
const PATTERNS = ['1010101010101010', '1110111011101110', '1101101011011010', '1001001010010010', '1111000011110000', '1011011010110110', '1000100010101010', '1110010011100100'];
const pattern: Maker = ([bpm, which, smooth], at) => {
  const step = 60 / bpm / 4 * sampleRate, row = PATTERNS[Math.round(which)] ?? PATTERNS[0];
  return steady(at, position => { const i = position / step; return row[Math.floor(i) % 16] === '1' && i % 1 < 0.9 ? 1 : 0; }, 0.001 + smooth * 0.03);
};

/** Divide em faixas que somadas devolvem o original e ajusta o volume de cada uma. */
function byBand(cuts: number[], gainOf: (band: number, level: number) => number, fall: number, smooth: number): Process {
  const k = cuts.map(onePole), bands = cuts.length + 1, state = [0, 1].map(() => new Float64Array(cuts.length * 2)), parts = [0, 1].map(() => new Float64Array(bands));
  const level = new Float64Array(bands), gain = new Float64Array(bands).fill(1), down = hold(fall), slow = hold(smooth);
  return (x, y, n) => {
    for (let i = 0; i < n; i++) {
      for (let ch = 0; ch < 2; ch++) {
        let rest = ch ? y[i] : x[i];
        const s = state[ch];
        for (let b = 0; b < cuts.length; b++) { s[b * 2] += (rest - s[b * 2]) * k[b]; s[b * 2 + 1] += (s[b * 2] - s[b * 2 + 1]) * k[b]; parts[ch][b] = s[b * 2 + 1]; rest -= s[b * 2 + 1]; }
        parts[ch][bands - 1] = rest;
      }
      let l = 0, r = 0;
      for (let b = 0; b < bands; b++) {
        level[b] = Math.max(Math.abs(parts[0][b]), Math.abs(parts[1][b]), level[b] * down);
        gain[b] = gainOf(b, level[b]) * (1 - slow) + gain[b] * slow;
        l += parts[0][b] * gain[b]; r += parts[1][b] * gain[b];
      }
      x[i] = l; y[i] = r;
    }
  };
}
/** Três faixas puxadas para o mesmo nível: o baixo sobe e o alto desce. */
const bands: Maker = ([amount, ...tones]) => byBand([160, 2800], (b, v) => {
  const now = toDb(v), room = clamp((now + 66) / 14, 0, 1); // o quase silêncio fica quieto
  return lin(clamp((-23 - now) * 0.62, -20, 14) * amount * room + tones[b]);
}, 0.06, 0.012);
/** Abaixa a cauda que sobra depois de cada som. */
const deverb: Maker = ([amount]) => {
  const slow = new Float64Array(4), fall = hold(0.45);
  return byBand([400, 1600, 5000], (b, v) => { slow[b] = Math.max(v, slow[b] * fall); return lin(-clamp((toDb(slow[b]) - toDb(v) - 2) * 1.6, 0, 26) * amount); }, 0.025, 0.012);
};
const upward: Maker = ([amount]) => byBand([1200], (_, v) => { const now = toDb(v); return lin(clamp((-20 - now) * 0.6, 0, 16) * amount * clamp((now + 64) / 12, 0, 1)); }, 0.08, 0.02);

/** Oitava abaixo dos graves, somada ao som. */
const sub: Maker = ([frequency, amount], at) => {
  const low = [0, 0, 0], k = onePole(frequency), octave = new Shifter(Math.round(0.09 * sampleRate), 1), out = new Float64Array(2);
  return each(at, (l, r, position) => {
    low[0] += ((l + r) / 2 - low[0]) * k; low[1] += (low[0] - low[1]) * k;
    low[2] += (octave.run(low[1], position, 0.5) - low[2]) * k;
    const extra = low[2] * amount * 3.2;
    out[0] = l + extra; out[1] = r + extra;
  }, out);
};
/** Cria harmônicos novos só nos agudos. */
const excite: Maker = ([frequency, amount]) => {
  const k = onePole(frequency), make = () => { let a = 0, b = 0; return (v: number) => { a += (v - a) * k; const t = Math.tanh((v - a) * (3 + amount * 14)); const u = t * t * Math.sign(t) * 0.5 + t * 0.5; b += (u - b) * k; return v + (u - b) * amount * 0.35; }; };
  const [left, right] = [make(), make()];
  return (x, y, n) => { for (let i = 0; i < n; i++) { x[i] = left(x[i]); y[i] = right(y[i]); } };
};
const monobass: Maker = ([frequency]) => {
  const k = onePole(frequency);
  let a = 0, b = 0;
  return (x, y, n) => { for (let i = 0; i < n; i++) { a += ((x[i] - y[i]) / 2 - a) * k; b += (a - b) * k; x[i] -= b; y[i] += b; } };
};
/** Uma faixa só abaixa (ou sobe) quando passa do limiar. */
const dynamic: Maker = ([frequency, width, threshold, amount]) => {
  const f = [new Biquad().band(frequency, width), new Biquad().band(frequency, width)], fall = hold(0.05), smooth = hold(0.006);
  let level = 0, g = 1;
  return (x, y, n) => {
    for (let i = 0; i < n; i++) {
      const a = f[0].run(x[i]), b = f[1].run(y[i]);
      level = Math.max(Math.abs(a), Math.abs(b), level * fall);
      const want = lin(-Math.sign(amount) * Math.min(Math.abs(amount), Math.max(0, toDb(level) - threshold)));
      g = want + (g - want) * smooth;
      x[i] += a * (g - 1); y[i] += b * (g - 1);
    }
  };
};
const expand: Maker = ([threshold, ratio, release], at) => {
  const fall = hold(release / 1000), up = hold(0.003), out = new Float64Array(2);
  let level = 0, g = 1;
  return each(at, (l, r) => {
    level = Math.max(Math.abs(l), Math.abs(r), level * fall);
    const want = lin(clamp((toDb(level) - threshold) * (ratio - 1), -60, 0));
    g = want + (g - want) * up;
    out[0] = l * g; out[1] = r * g;
  }, out);
};

/** Nuvem de pedacinhos do que acabou de soar. */
const grain: Maker = ([size, spread, semitones, mix], at) => {
  const length = Math.round(size / 1000 * sampleRate), hop = Math.max(1, Math.round(length / 3)), ratio = 2 ** (semitones / 12), back = Math.max(0, ratio - 1) * length;
  const lines = pair(spread + (back + length) / sampleRate + 0.02), out = new Float64Array(2);
  return each(at, (l, r, position) => {
    lines[0].write(l); lines[1].write(r);
    let a = 0, b = 0;
    const now = Math.floor(position / hop);
    for (let i = now; i > now - 3; i--) {
      const age = position - i * hop;
      if (age >= length) continue;
      const late = back + (chance(i * 3) + 1) / 2 * spread * sampleRate + age * (1 - ratio), w = Math.sin(Math.PI * age / length) ** 2, side = chance(i * 3 + 1) * 0.8;
      a += lines[0].read(late) * w * (1 - side); b += lines[1].read(late) * w * (1 + side);
    }
    out[0] = l * (1 - mix) + a * mix * 0.75; out[1] = r * (1 - mix) + b * mix * 0.75;
  }, out);
};

const CHORDS = [[0, 12, 19, 24], [0, 4, 7, 12], [0, 3, 7, 12], [0, 5, 7, 12], [0, 4, 7, 11], [0, 3, 7, 10], [0, 3, 6, 9]];
/** Cordas invisíveis que vibram junto com o som. */
const chord: Maker = ([root, kind, ring, mix], at) => {
  const out = new Float64Array(2), strings = (CHORDS[Math.round(kind)] ?? CHORDS[0]).map((n, i) => { const f = 110 * 2 ** ((root + n) / 12); return { line: new Line(0.05), delay: sampleRate / f - 1, feedback: Math.exp(-6.9 / (f * (0.15 + ring * 4))), soft: 0, side: i % 2 ? 0.35 : -0.35 }; });
  return each(at, (l, r) => {
    let a = 0, b = 0;
    for (const s of strings) { const v = s.line.read(s.delay); s.soft += (v - s.soft) * 0.72; s.line.write((l + r) / 2 * (1 - s.feedback) * 5 + s.soft * s.feedback); a += v * (1 - s.side); b += v * (1 + s.side); }
    out[0] = l * (1 - mix) + Math.tanh(a * 0.6) * mix; out[1] = r * (1 - mix) + Math.tanh(b * 0.6) * mix;
  }, out);
};

/** Tempo em batidas, força e lado de cada repetição. */
const TAPS = [[[0.75, 0.8, -0.7], [1.5, 0.6, 0.7], [2, 0.45, 0]], [[0.5, 0.8, 0.6], [0.75, 0.6, -0.6], [1.5, 0.5, 0.2]], [[1 / 3, 0.7, -0.8], [2 / 3, 0.6, 0.8], [1, 0.55, 0]], [[0.25, 0.7, -0.8], [0.5, 0.6, 0.8], [0.75, 0.5, -0.4], [1, 0.4, 0.4]], [[1, 0.8, 0], [1.5, 0.4, -0.8], [3, 0.5, 0.8]]];
const taps: Maker = ([bpm, which, feedback, mix], at) => {
  const beat = 60 / bpm * sampleRate, row = TAPS[Math.round(which)] ?? TAPS[0], line = new Line(3 * 60 / bpm + 0.01), last = row[row.length - 1][0] * beat, out = new Float64Array(2);
  let soft = 0;
  return each(at, (l, r) => {
    soft += (line.read(last) - soft) * 0.4;
    line.write((l + r) / 2 + soft * feedback);
    let a = 0, b = 0;
    for (const [time, gain, side] of row) { const v = line.read(time * beat) * gain; a += v * (1 - side); b += v * (1 + side); }
    out[0] = l + a * mix; out[1] = r + b * mix;
  }, out);
};
/** Eco que se cala enquanto há voz e aparece nas pausas. */
const duckecho: Maker = ([time, feedback, duck, mix], at) => {
  const lines = pair(time / 1000 + 0.01), late = time / 1000 * sampleRate, fall = hold(0.12), out = new Float64Array(2), soft = [0, 0];
  let level = 0, g = 1;
  return each(at, (l, r) => {
    level = Math.max(Math.abs(l), Math.abs(r), level * fall);
    const want = 1 - duck * clamp((toDb(level) + 42) / 20, 0, 1);
    g = want + (g - want) * 0.9995;
    [l, r].forEach((v, ch) => { soft[ch] += (lines[ch].read(late) - soft[ch]) * 0.45; lines[ch].write((ch ? l : r) + soft[ch] * feedback); out[ch] = v + soft[ch] * mix * g; });
  }, out);
};
/** Fita gasta: o volume e o brilho falham de vez em quando. */
const dropout: Maker = ([amount, rate], at) => {
  const out = new Float64Array(2), low = [0, 0], k = onePole(900);
  return each(at, (l, r, position) => {
    const loss = clamp((drift(position, rate, 77) + drift(position, rate * 2.7, 78) * 0.6 + amount * 1.6 - 1) * 1.5, 0, 1) * amount;
    [l, r].forEach((v, ch) => { low[ch] += (v - low[ch]) * k; out[ch] = (v * (1 - loss) + low[ch] * loss) * (1 - loss * 0.75); });
  }, out);
};
/** Estalos muito mais rápidos que o som em volta viram uma linha suave. */
const declick: Maker = ([sensitivity], at) => {
  const out = new Float64Array(2), look = 24, limit = 14 - sensitivity * 10, fall = hold(0.02);
  const sides = [0, 1].map(() => ({ line: new Line(0.01), a: 0, b: 0, usual: 1e-3, bad: 0, soft: 0 }));
  return each(at, (l, r) => {
    [l, r].forEach((v, ch) => {
      const s = sides[ch], bend = Math.abs(v - 2 * s.a + s.b);
      s.b = s.a; s.a = v;
      s.line.write(v);
      if (bend > s.usual * limit + 0.004) s.bad = look * 2;
      s.usual = Math.min(bend, s.usual * 3) + (s.usual - Math.min(bend, s.usual * 3)) * fall + 1e-7;
      const late = s.line.read(look), k = s.bad > 0 ? Math.min(1, s.bad / 12) : 0;
      if (s.bad > 0) s.bad--;
      s.soft += (late - s.soft) * (k ? 0.06 : 0.5);
      out[ch] = late * (1 - k) + s.soft * k;
    });
  }, out);
};
/** Abre o som e, somado em mono, volta exatamente ao original. */
const widen: Maker = ([amount, time], at) => {
  const line = new Line(0.06), k = onePole(250), late = time / 1000 * sampleRate, out = new Float64Array(2);
  let low = 0;
  return each(at, (l, r) => { line.write((l + r) / 2); const v = line.read(late); low += (v - low) * k; const side = (v - low) * amount; out[0] = l + side; out[1] = r - side; }, out);
};

/** Som em volta da cabeça, para fones: cada ouvido escuta com o atraso, a força e a sombra da sua posição. */
const orbit: Maker = ([rate, angle, radius, height], at) => {
  const line = new Line(0.01), out = new Float64Array(2), soft = [0, 0], near = 1.15 / (0.6 + radius * 0.4), ear = 0.00032 * sampleRate, level = Math.cos(Math.atan2(height, radius));
  return each(at, (l, r, position) => {
    line.write((l + r) / 2);
    const turn = 2 * Math.PI * (angle / 360 + rate * position / sampleRate % 1), side = Math.sin(turn) * level, front = Math.cos(turn) * level;
    for (const ch of [0, 1]) {
      const toward = ch ? side : -side; // 1 quando a fonte está do lado deste ouvido
      const v = line.read(ear * (1.2 - toward));
      // O ouvido oposto e o som de trás perdem brilho; o que vem de cima ganha um pouco.
      soft[ch] += (v - soft[ch]) * clamp(0.62 + toward * 0.34 + front * 0.14 + height * 0.05, 0.08, 1);
      out[ch] = soft[ch] * near * (0.72 + toward * 0.42);
    }
  }, out);
};

export const STUDIO: Record<StudioMode, Maker> = {
  tune, vocode, vowel, shift, repeat, backward, glitch, noise, wow, brake, pump, pattern, bands, sub, excite, monobass, dynamic, expand, upward, grain, chord, taps, duckecho, dropout, deverb, declick, widen, orbit,
};
