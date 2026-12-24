// Volume percebido conforme a ITU-R BS.1770: o mesmo número que as plataformas de vídeo usam para nivelar tudo.

/** Alvos usados por cada destino, em LUFS. */
export const LOUDNESS_TARGETS = { web: -14, podcast: -16, tv: -23, cinema: -27 } as const;
export type LoudnessTarget = keyof typeof LOUDNESS_TARGETS;
const SILENCE = -70;

/** Filtros da norma para 48 kHz: realce de agudos da cabeça e corte de graves. */
const STAGES = [
  { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [-1.69065929318241, 0.73248077421585] },
  { b: [1, -2, 1], a: [-1.99004745483398, 0.99007225036621] },
];
const RATE = 48_000, STEP = RATE / 10;

/** Recebe o som em pedaços, a 48 kHz, e mede o conjunto. */
export class LoudnessMeter {
  private state = [0, 1].map(() => STAGES.map(() => [0, 0]));
  private steps: number[] = [];
  private sum = 0;
  private count = 0;
  peak = 0;

  add(channels: Float32Array[]) {
    for (let i = 0; i < channels[0].length; i++) {
      for (let ch = 0; ch < channels.length; ch++) {
        let v = channels[ch][i];
        this.peak = Math.max(this.peak, Math.abs(v));
        for (let k = 0; k < STAGES.length; k++) {
          const { a, b } = STAGES[k], s = this.state[ch][k];
          const out = b[0] * v + s[0];
          s[0] = b[1] * v - a[0] * out + s[1];
          s[1] = b[2] * v - a[1] * out;
          v = out;
        }
        this.sum += v * v;
      }
      if (++this.count === STEP) { this.steps.push(this.sum / STEP); this.sum = 0; this.count = 0; }
    }
  }

  /** LUFS integrado, ou null quando só há silêncio. */
  get lufs(): number | null {
    const blocks: number[] = []; // janelas de 400 ms a cada 100 ms
    for (let i = 3; i < this.steps.length; i++) blocks.push((this.steps[i] + this.steps[i - 1] + this.steps[i - 2] + this.steps[i - 3]) / 4);
    const toLufs = (power: number) => -0.691 + 10 * Math.log10(power);
    const mean = (list: number[]) => list.reduce((s, v) => s + v, 0) / list.length;
    const loud = blocks.filter(v => v > 0 && toLufs(v) > SILENCE);
    if (!loud.length) return null;
    const gate = toLufs(mean(loud)) - 10;
    return toLufs(mean(loud.filter(v => toLufs(v) > gate)));
  }
}
