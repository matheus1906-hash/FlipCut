import type { Program } from './gl';
import type { Target, Targets } from './targets';

const SPREAD = 0.02; // distância entre leituras no desfoque máximo, em relação à largura

/** Desfoca numa versão reduzida: detalhes finos somem de qualquer jeito, e o custo cai muito. */
export function blur(gl: WebGL2RenderingContext, program: Program, targets: Targets,
  source: Pick<Target, 'texture' | 'width' | 'height'>, amount: number): Target {
  const { width, height } = source;
  const step = Math.max(1, amount * SPREAD * width);
  const shrink = Math.max(1, step / 2);
  const out = targets.take(Math.max(1, Math.round(width / shrink)), Math.max(1, Math.round(height / shrink)));
  gl.bindTexture(gl.TEXTURE_2D, source.texture);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER, out.buffer);
  gl.viewport(0, 0, out.width, out.height);
  program.use();
  gl.uniform2f(program.at('spread'), step / width, step / height);
  gl.uniform1f(program.at('lod'), Math.log2(step));
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  return out;
}
