const SAMPLE = { width: 96, height: 128 };
const INTERVAL = 120; // ms entre leituras: medir demais atrasaria a reprodução

/** Parada RGB: distribuição de luz de cada canal ao longo da largura da imagem. */
export class Scopes {
  readonly canvas = document.createElement('canvas');
  private sample = document.createElement('canvas');
  private last = 0;

  constructor(private view: HTMLCanvasElement) {
    this.canvas.className = 'scope';
    this.canvas.width = SAMPLE.width * 3;
    this.canvas.height = 100;
    this.sample.width = SAMPLE.width;
    this.sample.height = SAMPLE.height;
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
    const out = g.createImageData(this.canvas.width, this.canvas.height);
    for (let i = 0; i < pixels.length; i += 4) {
      const x = (i / 4) % width;
      for (let ch = 0; ch < 3; ch++) {
        const y = Math.round((1 - pixels[i + ch] / 255) * (out.height - 1));
        const at = (y * out.width + x + ch * width) * 4;
        for (let k = 0; k < 3; k++) out.data[at + k] = Math.min(255, out.data[at + k] + (k === ch ? 80 : 26));
        out.data[at + 3] = 255;
      }
    }
    g.putImageData(out, 0, 0);
  }
}
