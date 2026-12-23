export const SCOPES = { parade: 'Parada RGB', waveform: 'Forma de onda', vector: 'Vetorscópio', histogram: 'Histograma' } as const;
export type ScopeKind = keyof typeof SCOPES;

const SAMPLE = { width: 96, height: 128 };
const VIEW = { width: 288, height: 120 };
const INTERVAL = 120; // ms entre leituras: medir demais atrasaria a reprodução

type Plot = (x: number, y: number, rgb: [number, number, number]) => void;

/** Instrumentos de medição da imagem. */
export class Scopes {
  kind: ScopeKind = 'parade';
  readonly canvas = document.createElement('canvas');
  private sample = document.createElement('canvas');
  private last = 0;

  constructor(private view: HTMLCanvasElement) {
    this.canvas.className = 'scope';
    Object.assign(this.canvas, VIEW);
    Object.assign(this.sample, SAMPLE);
  }

  update(force = false) {
    const now = performance.now();
    if (!this.canvas.isConnected || !this.view.width || (!force && now - this.last < INTERVAL)) return;
    this.last = now;
    const { width, height } = SAMPLE;
    const input = this.sample.getContext('2d', { willReadFrequently: true })!;
    input.drawImage(this.view, 0, 0, width, height);
    const pixels = input.getImageData(0, 0, width, height).data;
    const g = this.canvas.getContext('2d')!;
    if (this.kind === 'histogram') { this.histogram(g, pixels); return; }
    const out = g.createImageData(VIEW.width, VIEW.height);
    const plot: Plot = (x, y, rgb) => {
      const at = (Math.min(VIEW.height - 1, Math.max(0, Math.round(y))) * VIEW.width + Math.min(VIEW.width - 1, Math.max(0, Math.round(x)))) * 4;
      for (let k = 0; k < 3; k++) out.data[at + k] = Math.min(255, out.data[at + k] + rgb[k]);
      out.data[at + 3] = 255;
    };
    for (let i = 0; i < pixels.length; i += 4) this.point(plot, (i / 4) % width, pixels[i], pixels[i + 1], pixels[i + 2]);
    g.putImageData(out, 0, 0);
    if (this.kind === 'vector') this.vectorGuides(g);
  }

  private point(plot: Plot, x: number, r: number, g: number, b: number) {
    const level = (v: number) => (1 - v / 255) * (VIEW.height - 1);
    if (this.kind === 'parade') {
      [r, g, b].forEach((v, ch) => plot(x + ch * SAMPLE.width, level(v), [ch === 0 ? 80 : 26, ch === 1 ? 80 : 26, ch === 2 ? 80 : 26]));
    } else if (this.kind === 'waveform') plot(x * 3, level(0.2126 * r + 0.7152 * g + 0.0722 * b), [70, 95, 80]);
    else {
      const cb = (-0.1146 * r - 0.3854 * g + 0.5 * b) / 255, cr = (0.5 * r - 0.4542 * g - 0.0458 * b) / 255;
      plot(VIEW.width / 2 + cb * VIEW.height, VIEW.height / 2 - cr * VIEW.height, [r / 3 + 20, g / 3 + 20, b / 3 + 20]);
    }
  }

  private vectorGuides(g: CanvasRenderingContext2D) {
    const [cx, cy, r] = [VIEW.width / 2, VIEW.height / 2, VIEW.height / 2 - 2];
    g.strokeStyle = '#ffffff40';
    g.beginPath(); g.arc(cx, cy, r, 0, 7); g.moveTo(cx - r, cy); g.lineTo(cx + r, cy); g.moveTo(cx, cy - r); g.lineTo(cx, cy + r); g.stroke();
    // Linha da pele: tons de pele de qualquer pessoa caem perto dela.
    g.strokeStyle = '#ffb22499';
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx - r * Math.sin(0.576), cy - r * Math.cos(0.576)); g.stroke();
  }

  private histogram(g: CanvasRenderingContext2D, pixels: Uint8ClampedArray) {
    const bins = [0, 1, 2].map(() => new Uint32Array(72));
    for (let i = 0; i < pixels.length; i += 4) for (let ch = 0; ch < 3; ch++) bins[ch][Math.min(71, pixels[i + ch] * 72 >> 8)]++;
    // Fora os extremos: uma área toda preta esconderia o resto.
    const top = Math.max(1, ...bins.map(b => Math.max(...b.subarray(1, 71))));
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#08090a'; g.fillRect(0, 0, VIEW.width, VIEW.height);
    g.globalCompositeOperation = 'lighter';
    ['#c23b34', '#2f9a54', '#3a63d0'].forEach((color, ch) => {
      g.fillStyle = color;
      bins[ch].forEach((n, i) => { const y = Math.min(1, n / top) * VIEW.height; g.fillRect(i * 4, VIEW.height - y, 4, y); });
    });
    g.globalCompositeOperation = 'source-over';
  }
}
