import { Program, makeTexture } from './gl';
import { BLUR_FRAGMENT, BLUR_VERTEX } from './shaders';

const SPREAD = 0.02; // distância entre leituras no desfoque máximo, em relação à largura

/** Desfoca uma textura numa versão reduzida: detalhes finos somem de qualquer jeito, e o custo cai muito. */
export class Blur {
  private program: Program;
  private texture: WebGLTexture;
  private buffer: WebGLFramebuffer;

  constructor(private gl: WebGL2RenderingContext) {
    this.program = new Program(gl, BLUR_VERTEX, BLUR_FRAGMENT);
    this.texture = makeTexture(gl);
    this.buffer = gl.createFramebuffer();
  }

  /** `source` precisa ter mipmaps. Quem chama religa o próprio programa e a área de desenho. */
  apply(source: WebGLTexture, width: number, height: number, amount: number): WebGLTexture {
    const { gl, program } = this;
    const step = Math.max(1, amount * SPREAD * width);
    const shrink = Math.max(1, step / 2);
    const [w, h] = [width, height].map(v => Math.max(1, Math.round(v / shrink)));
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    program.use();
    gl.uniform2f(program.at('spread'), step / width, step / height);
    gl.uniform1f(program.at('lod'), Math.log2(step));
    gl.bindTexture(gl.TEXTURE_2D, source);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return this.texture;
  }
}
