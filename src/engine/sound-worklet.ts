// Etapas de som que dependem de cada amostra. Roda na linha de áudio, sem acesso a mais nada do app.
import type { LiveMode } from '../core/catalog/audio';
import { STUDIO, hold, lin, toDb, type Process } from './sound-live';

declare const sampleRate: number;
declare function registerProcessor(name: string, type: unknown): void;
declare class AudioWorkletProcessor { readonly port: MessagePort }

interface Options { mode: LiveMode; values: number[]; at: number }

/** Os dois canais recebem o mesmo ganho, para a imagem estéreo não andar. */
function gained(gainOf: (peak: number) => number): Process {
  return (x, y, n) => {
    for (let i = 0; i < n; i++) {
      const g = gainOf(Math.max(Math.abs(x[i]), Math.abs(y[i])));
      x[i] *= g; y[i] *= g;
    }
  };
}

const perChannel = (make: () => (v: number) => number): Process => {
  const [a, b] = [make(), make()];
  return (x, y, n) => { for (let i = 0; i < n; i++) { x[i] = a(x[i]); y[i] = b(y[i]); } };
};

function gate([threshold, range, attack, release]: number[]) {
  const open = lin(threshold), floor = lin(-range), up = hold(attack / 1000), down = hold(release / 1000), fall = hold(0.02);
  let level = 0, g = 1;
  return gained(peak => {
    level = Math.max(peak, level * fall);
    const target = level > open ? 1 : Math.max(floor, (level / open) ** 3);
    g = target + (g - target) * (target > g ? up : down);
    return g;
  });
}

function limit([ceiling, release]: number[]) {
  const top = lin(ceiling), up = hold(release / 1000);
  let g = 1;
  return gained(peak => {
    const need = peak * g > top ? top / peak : 1;
    g = need < g ? need : 1 + (g - 1) * up;
    return Math.min(g, peak > 0 ? top / peak : 1);
  });
}

function level([target, most, speed]: number[]) {
  const slow = hold(speed), limitDb = most;
  let power = lin(target) ** 2, g = 1;
  return gained(peak => {
    const p = peak * peak * 0.5;
    if (p > 1e-6) power = p + (power - p) * slow; // o silêncio não conta: levantaria o ruído de fundo
    const db = Math.max(-limitDb, Math.min(limitDb, target - toDb(Math.sqrt(power))));
    const wanted = lin(db);
    g = wanted + (g - wanted) * slow;
    return g;
  });
}

function transient([attack, sustain]: number[]) {
  const fast = hold(0.002), slow = hold(0.03), fallFast = hold(0.06), fallSlow = hold(0.35);
  let a = 0, b = 0, c = 0, d = 0;
  return gained(peak => {
    a = peak > a ? peak + (a - peak) * fast : peak + (a - peak) * fallFast;
    b = peak > b ? peak + (b - peak) * slow : peak + (b - peak) * fallFast;
    c = Math.max(peak, c * fallSlow);
    d = Math.max(peak, d * fallFast);
    const hit = Math.min(1, Math.max(0, toDb(a + 1e-4) - toDb(b + 1e-4)) / 12);
    const ring = Math.min(1, Math.max(0, toDb(c + 1e-4) - toDb(d + 1e-4)) / 18);
    return lin(attack * hit * 12 + sustain * ring * 12);
  });
}

/** Seis faixas que somadas devolvem o som original; cada uma abaixa quando só resta o ruído medido nela. */
function denoise([depth, sensitivity]: number[]): Process {
  const cuts = [250, 700, 1800, 4000, 8000].map(f => 1 - Math.exp(-2 * Math.PI * f / sampleRate));
  const floor = lin(-depth), margin = lin(sensitivity), fall = hold(0.05), rise = hold(6), drop = hold(0.25), up = hold(0.004), down = hold(0.09);
  const bands = cuts.length + 1;
  const state = [new Float64Array(cuts.length), new Float64Array(cuts.length)];
  const envelope = new Float64Array(bands), noise = new Float64Array(bands).fill(0.003), gain = new Float64Array(bands).fill(1);
  const parts = [new Float64Array(bands), new Float64Array(bands)];
  return (x, y, n) => {
    for (let i = 0; i < n; i++) {
      for (let ch = 0; ch < 2; ch++) {
        let rest = ch ? y[i] : x[i];
        for (let b = 0; b < cuts.length; b++) {
          state[ch][b] += (rest - state[ch][b]) * cuts[b];
          parts[ch][b] = state[ch][b];
          rest -= state[ch][b];
        }
        parts[ch][bands - 1] = rest;
      }
      let left = 0, right = 0;
      for (let b = 0; b < bands; b++) {
        const v = Math.max(Math.abs(parts[0][b]), Math.abs(parts[1][b]));
        envelope[b] = v + (envelope[b] - v) * fall;
        // O piso acompanha o trecho mais baixo: desce rápido e sobe bem devagar.
        noise[b] = Math.max(1e-6, envelope[b] + (noise[b] - envelope[b]) * (envelope[b] < noise[b] ? drop : rise));
        const target = Math.max(floor, Math.min(1, (envelope[b] / (noise[b] * margin)) ** 2));
        gain[b] = target + (gain[b] - target) * (target > gain[b] ? up : down);
        left += parts[0][b] * gain[b];
        right += parts[1][b] * gain[b];
      }
      x[i] = left; y[i] = right;
    }
  };
}

/** Baixa só a parte aguda (ou, com frequência negativa, só a grave) quando ela passa do limiar. */
function deess([frequency, threshold, amount]: number[]): Process {
  const cut = 1 - Math.exp(-2 * Math.PI * Math.abs(frequency) / sampleRate), limitLevel = lin(threshold), fall = hold(0.04), smooth = hold(0.003);
  let l = 0, r = 0, l2 = 0, r2 = 0, envelope = 0, g = 1;
  return (x, y, n) => {
    for (let i = 0; i < n; i++) {
      l += (x[i] - l) * cut; r += (y[i] - r) * cut;
      l2 += (l - l2) * cut; r2 += (r - r2) * cut;
      const [a, b] = frequency > 0 ? [x[i] - l2, y[i] - r2] : [l2, r2];
      envelope = Math.max(Math.abs(a), Math.abs(b), envelope * fall);
      const over = Math.max(0, toDb(envelope) - toDb(limitLevel));
      const target = lin(-Math.min(amount, over * 0.8));
      g = target + (g - target) * smooth;
      x[i] += a * (g - 1); y[i] += b * (g - 1);
    }
  };
}

function crush([bits, every]: number[], at: number) {
  const steps = 2 ** (bits - 1), period = Math.max(1, Math.round(every));
  let held = [0, 0], count = Math.round(at * sampleRate) % period;
  const process: Process = (x, y, n) => {
    for (let i = 0; i < n; i++) {
      if (count === 0) held = [Math.round(x[i] * steps) / steps, Math.round(y[i] * steps) / steps];
      count = (count + 1) % period;
      x[i] = held[0]; y[i] = held[1];
    }
  };
  return process;
}

/** Zumbido da rede elétrica: um corte muito estreito em cada harmônico. */
const hum = ([base, count]: number[]) => perChannel(() => {
  const filters = Array.from({ length: count }, (_, k) => {
    const w = 2 * Math.PI * base * (k + 1) / sampleRate, r = 1 - 6 * Math.PI / sampleRate, c = -2 * Math.cos(w);
    const scale = (1 + r) / 2;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return (v: number) => {
      const out = scale * (v + c * x1 + x2) - r * c * y1 - r * r * y2;
      x2 = x1; x1 = v; y2 = y1; y1 = out;
      return out;
    };
  });
  return v => filters.reduce((s, f) => f(s), v);
});

/** Filtro que abre com a força do som. */
function follow([sensitivity, q]: number[]): Process {
  const up = hold(0.01), down = hold(0.12), damping = 1 / q;
  let envelope = 0;
  const low = [0, 0], band = [0, 0];
  return (x, y, n) => {
    for (let i = 0; i < n; i++) {
      const peak = Math.max(Math.abs(x[i]), Math.abs(y[i]));
      envelope = peak + (envelope - peak) * (peak > envelope ? up : down);
      const f = 2 * Math.sin(Math.PI * Math.min(5000, 300 + envelope * sensitivity * 9000) / sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const v = ch ? y[i] : x[i];
        low[ch] += f * band[ch];
        const high = v - low[ch] - damping * band[ch];
        band[ch] += f * high;
        const out = v * 0.25 + band[ch] * 1.2;
        if (ch) y[i] = out; else x[i] = out;
      }
    }
  };
}

function slice([bpm, open]: number[], at: number) {
  const period = 60 / bpm / 4 * sampleRate, smooth = hold(0.002);
  let position = at * sampleRate % period, g = 1;
  return gained(() => {
    position = (position + 1) % period;
    const target = position < period * open ? 1 : 0;
    g = target + (g - target) * smooth;
    return g;
  });
}

const MAKERS: Record<LiveMode, (v: number[], at: number) => Process> = { gate, limit, level, transient, denoise, deess, crush, hum, follow, slice, ...STUDIO };

registerProcessor('flipcut-live', class extends AudioWorkletProcessor {
  private run: Process;
  private left = new Float32Array(128);
  private right = new Float32Array(128);
  private alive = true;

  constructor({ processorOptions: { mode, values, at } }: { processorOptions: Options }) {
    super();
    this.run = MAKERS[mode](values, at);
    this.port.onmessage = () => { this.alive = false; };
  }

  process([input]: Float32Array[][], [output]: Float32Array[][]) {
    const n = output[0].length;
    if (n !== this.left.length) { this.left = new Float32Array(n); this.right = new Float32Array(n); }
    if (input.length) { this.left.set(input[0]); this.right.set(input[1] ?? input[0]); } else { this.left.fill(0); this.right.fill(0); }
    this.run(this.left, this.right, n);
    output[0].set(this.left);
    output[1]?.set(this.right);
    return this.alive;
  }
});

/** Abaixa a primeira entrada enquanto a segunda soa. */
registerProcessor('flipcut-duck', class extends AudioWorkletProcessor {
  private alive = true;
  private g = 1;
  private level = 0;
  private open: number; private floor: number; private down: number; private up: number;
  private fall = hold(0.05);

  constructor({ processorOptions: o }: { processorOptions: { threshold: number; depth: number; attack: number; release: number } }) {
    super();
    this.open = lin(o.threshold); this.floor = lin(-o.depth); this.down = hold(o.attack); this.up = hold(o.release);
    this.port.onmessage = () => { this.alive = false; };
  }

  process([input, key]: Float32Array[][], [output]: Float32Array[][]) {
    const n = output[0].length, [a, b] = [input[0], input[1] ?? input[0]], [k, l] = [key[0], key[1] ?? key[0]];
    for (let i = 0; i < n; i++) {
      this.level = Math.max(k ? Math.max(Math.abs(k[i]), Math.abs(l[i])) : 0, this.level * this.fall);
      const target = this.level > this.open ? this.floor : 1, c = target < this.g ? this.down : this.up;
      this.g = target + (this.g - target) * c;
      output[0][i] = a ? a[i] * this.g : 0;
      output[1][i] = b ? b[i] * this.g : 0;
    }
    return this.alive;
  }
});
