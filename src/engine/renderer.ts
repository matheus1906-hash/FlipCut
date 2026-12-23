import { gradeOf, hexToRgb } from '../core/color';
import type { Lut } from '../core/lut';
import { layersAt, type Layer } from '../core/plan';
import { TONES, type Blend, type Project } from '../core/types';
import { Blur } from './blur';
import { Program, makeTexture } from './gl';
import { FRAGMENT, VERTEX } from './shaders';
import { Titles } from './titles';

export interface Frame { image: TexImageSource; width: number; height: number }
export type FrameProvider = (layer: Layer) => Frame | null;
export type LutProvider = (id: string) => Lut | null;

const FILL_BLUR = 0.9;

/** Compõe um instante do projeto num canvas. O preview e a exportação usam este mesmo código. */
export class Renderer {
  private gl: WebGL2RenderingContext;
  private program!: Program;
  private blur!: Blur;
  private image!: WebGLTexture;
  private luts = new Map<Lut, WebGLTexture>();
  private titles = new Titles();

  constructor(readonly canvas: HTMLCanvasElement, private lutOf: LutProvider) {
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('Este computador não oferece WebGL 2.');
    this.gl = gl;
    this.setup();
    // O sistema pode retirar a GPU (suspensão, troca de placa); recria tudo na volta.
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { this.luts.clear(); this.setup(); });
  }

  dispose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }

  render(p: Project, t: number, frameOf: FrameProvider, width = p.width, height = p.height) {
    const { gl, canvas } = this;
    if (gl.isContextLost()) return;
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(this.at('frame'), width, height);
    for (const layer of layersAt(p, t)) {
      const frame = layer.media ? frameOf(layer) : this.title(layer, width, height);
      if (frame) this.draw(layer, frame);
    }
  }

  private setup() {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.activeTexture(gl.TEXTURE0);
    this.blur = new Blur(gl);
    this.image = makeTexture(gl);
    this.program = new Program(gl, VERTEX, FRAGMENT);
    this.program.use();
    gl.uniform1i(this.at('image'), 0);
    gl.uniform1i(this.at('lut'), 1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.clearColor(0, 0, 0, 1);
    gl.enable(gl.BLEND);
  }

  private at(name: string) { return this.program.at(name); }

  private title(l: Layer, width: number, height: number): Frame {
    return { image: this.titles.get(l.side, l.progress, width, height), width, height };
  }

  private draw(l: Layer, f: Frame) {
    const { gl } = this;
    const fill = l.side.fillBlur && l.media !== null;
    const mipmaps = fill || l.side.blur > 0;
    gl.bindTexture(gl.TEXTURE_2D, this.image);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, f.image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mipmaps) gl.generateMipmap(gl.TEXTURE_2D);

    this.setBlend(l.side.blend);
    this.setColor(l);
    gl.uniform1f(this.at('opacity'), l.opacity);
    gl.uniform1f(this.at('reveal'), l.reveal);
    gl.uniform1i(this.at('mirror'), l.side.mirror ? 1 : 0);

    const { width: w, height: h } = this.canvas;
    const [contain, cover] = [Math.min(w / f.width, h / f.height), Math.max(w / f.width, h / f.height)];
    if (fill) this.quad(f, cover * 1.1, 0, 0, 0, FILL_BLUR);
    this.quad(f, contain * l.scale, l.x, l.y, l.rotation, l.side.blur);
  }

  private quad(f: Frame, scale: number, x: number, y: number, degrees: number, blur: number) {
    const { gl, canvas } = this;
    let texture = this.image;
    if (blur > 0) {
      texture = this.blur.apply(this.image, f.width, f.height, blur);
      this.program.use();
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform2f(this.at('size'), f.width * scale, f.height * scale);
    gl.uniform2f(this.at('offset'), x, y);
    gl.uniform1f(this.at('rotation'), degrees * Math.PI / 180);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private setBlend(mode: Blend) {
    const { gl } = this;
    const factors: Record<Blend, [number, number]> = {
      normal: [gl.ONE, gl.ONE_MINUS_SRC_ALPHA],
      multiply: [gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA],
      screen: [gl.ONE, gl.ONE_MINUS_SRC_COLOR],
      add: [gl.ONE, gl.ONE],
    };
    gl.blendFunc(...factors[mode]);
  }

  private setColor({ side: { color, chroma } }: Layer) {
    const { gl } = this;
    for (const tone of TONES) gl.uniform1f(this.at(tone), color[tone]);
    for (const [name, rgb] of Object.entries(gradeOf(color))) gl.uniform3f(this.at(name), ...rgb);
    gl.uniform1f(this.at('vignette'), color.vignette);
    gl.uniform1i(this.at('keyOn'), chroma.on ? 1 : 0);
    if (chroma.on) {
      gl.uniform3f(this.at('keyColor'), ...hexToRgb(chroma.color));
      gl.uniform1f(this.at('keySimilarity'), chroma.similarity);
      gl.uniform1f(this.at('keySoftness'), chroma.softness);
    }
    const lut = color.lutId ? this.lutOf(color.lutId) : null;
    gl.uniform1f(this.at('lutMix'), lut ? color.lutMix : 0);
    if (lut) {
      this.bindLut(lut);
      gl.uniform1f(this.at('lutSize'), lut.size);
    }
  }

  private bindLut(lut: Lut) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE1);
    const known = this.luts.get(lut);
    if (known) gl.bindTexture(gl.TEXTURE_3D, known);
    else {
      const texture = gl.createTexture();
      this.luts.set(lut, texture);
      gl.bindTexture(gl.TEXTURE_3D, texture);
      // Estas opções de envio não valem para texturas 3D.
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, lut.size, lut.size, lut.size, 0, gl.RGB, gl.FLOAT, lut.data);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, wrap, gl.CLAMP_TO_EDGE);
      for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, filter, gl.LINEAR);
    }
    gl.activeTexture(gl.TEXTURE0);
  }
}
