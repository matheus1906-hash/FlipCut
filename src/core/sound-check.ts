// Problemas de som que se escutam no celular, medidos na mistura final. Nada aqui é nota: cada aviso diz o que foi medido.
import { LoudnessMeter } from './loudness';

const RATE = 48_000, STEP = RATE / 20;
/** Três amostras seguidas no teto já soam como estalo. */
const FULL = 0.999, RUN = 3;
const HEARD = 10 ** (-50 / 20);
const FEW = 20;

export interface Heard {
  lufs: number | null; peak: number;
  /** Força média de cada lado, em decibéis. */
  sides: [number, number];
  /** Quando o som estoura, no máximo `FEW` momentos separados por mais de 1 s. */
  clipped: number[]; bursts: number;
  /** Silêncio antes do primeiro som, em segundos; a duração toda quando nada soa. */
  opening: number; duration: number;
}

/** Recebe a mistura em pedaços, a 48 kHz, na ordem. */
export class SoundProbe {
  private meter = new LoudnessMeter();
  private power = [0, 0];
  private run = [0, 0];
  private at = 0;
  private window = 0;
  private opening = -1;
  private clipped: number[] = [];
  private bursts = 0;

  add(channels: Float32Array[]) {
    this.meter.add(channels);
    const [l, r] = [channels[0], channels[1] ?? channels[0]];
    for (let i = 0; i < l.length; i++, this.at++) {
      for (const ch of [0, 1]) {
        const v = Math.abs(ch ? r[i] : l[i]);
        this.power[ch] += v * v; this.window += v * v;
        this.run[ch] = v >= FULL ? this.run[ch] + 1 : 0;
        if (this.run[ch] === RUN) this.burst(this.at / RATE);
      }
      if (this.at % STEP === STEP - 1) { if (this.opening < 0 && Math.sqrt(this.window / STEP / 2) > HEARD) this.opening = (this.at + 1 - STEP) / RATE; this.window = 0; }
    }
  }
  private burst(t: number) { this.bursts++; if (this.clipped.length < FEW && t - (this.clipped.at(-1) ?? -9) > 1) this.clipped.push(t); }

  get result(): Heard {
    const db = (p: number) => 10 * Math.log10(Math.max(1e-12, p / Math.max(1, this.at))), duration = this.at / RATE;
    return { lufs: this.meter.lufs, peak: this.meter.peak, sides: [db(this.power[0]), db(this.power[1])], clipped: this.clipped, bursts: this.bursts, opening: this.opening < 0 ? duration : this.opening, duration };
  }
}

export type SoundIssue =
  | { kind: 'silent' }
  | { kind: 'clipped'; t: number; n: number }
  | { kind: 'quiet' | 'loud'; lufs: number }
  | { kind: 'oneSide'; left: boolean }
  | { kind: 'lateStart'; seconds: number };

const LOW = 6, HIGH = 4, LONELY = 20, LATE = 0.7;

/** Avisos da mistura, do mais grave ao menos grave. */
export function soundIssues(h: Heard, target: number): SoundIssue[] {
  if (h.lufs === null) return h.duration ? [{ kind: 'silent' }] : [];
  const found: SoundIssue[] = [];
  if (h.bursts) found.push({ kind: 'clipped', t: h.clipped[0], n: h.clipped.length });
  if (Math.abs(h.sides[0] - h.sides[1]) > LONELY) found.push({ kind: 'oneSide', left: h.sides[0] > h.sides[1] });
  if (h.lufs < target - LOW) found.push({ kind: 'quiet', lufs: h.lufs });
  if (h.lufs > target + HIGH) found.push({ kind: 'loud', lufs: h.lufs });
  if (h.opening > LATE) found.push({ kind: 'lateStart', seconds: h.opening });
  return found;
}
