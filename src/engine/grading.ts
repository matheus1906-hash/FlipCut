import { gradeOf, isNeutral } from '../core/color';
import { sampleCurve, sampleHueCurve, sampleLevelCurve } from '../core/curves';
import type { Lut } from '../core/lut';
import { ALL_CURVES, TONES, WINDOW_SHAPES, type ColorNode, type Curves, type HUE_CURVES, type LEVEL_CURVES, type TONE_CURVES, type Window } from '../core/types';
import { Program, makeTexture } from './gl';
import { FULL_VERTEX, NODE_FRAGMENT } from './shaders';

const CURVE_SIZE = 256;
const CURVE_ROWS = 3;
const CURVE_CACHE = 64;
const LUT_UNIT = 2;

const isFlat = (c: Curves) => ALL_CURVES.every(name => !c[name].length);

export function setWindow(program: Program, gl: WebGL2RenderingContext, w: Window, aspect: number) {
  program.int('wShape', WINDOW_SHAPES.indexOf(w.shape));
  program.float('aspect', aspect);
  if (w.shape === 'none') return;
  gl.uniform2f(program.at('wCenter'), w.x, w.y);
  gl.uniform2f(program.at('wSize'), w.width, w.height);
  program.float('wRotation', w.rotation * Math.PI / 180);
  program.float('wFeather', w.feather);
  program.int('wInvert', w.invert);
}

/** Aplica um nó de cor e guarda curvas e LUTs já enviadas à placa de vídeo. */
export class Grading {
  private program: Program;
  private luts = new Map<Lut, WebGLTexture>();
  private curves = new Map<string, WebGLTexture>();

  constructor(private gl: WebGL2RenderingContext) { this.program = new Program(gl, FULL_VERTEX, NODE_FRAGMENT, null); }

  /** Nós que realmente mudam a imagem; `highlighted` aparece mesmo neutro, para mostrar a seleção. */
  static active(nodes: ColorNode[], highlighted: string | null) {
    return nodes.filter(n => n.id === highlighted || !isNeutral(n));
  }

  /** Prepara o shader; quem chama escolhe o destino e desenha. */
  use(node: ColorNode, image: WebGLTexture, aspect: number, lut: Lut | null, showSelection: boolean) {
    const { gl, program } = this;
    const curved = !isFlat(node.curves);
    program.use();
    program.bind({ image, curves: curved ? this.curvesTexture(node.curves) : image });
    program.int('curvesOn', curved);
    program.float('amount', node.mix);
    for (const tone of TONES) program.float(tone, node[tone]);
    for (const [name, rgb] of Object.entries(gradeOf(node))) gl.uniform3f(program.at(name), ...rgb);
    program.float('pivot', node.pivot);
    program.float('vignette', node.vignette);
    setWindow(program, gl, node.window, aspect);
    this.setQualifier(node);
    program.int('showSelection', showSelection);
    program.int('lut', LUT_UNIT);
    program.float('lutMix', lut ? node.lutMix : 0);
    if (lut) { this.bindLut(lut); program.float('lutSize', lut.size); }
  }

  private setQualifier({ qualifier: q }: ColorNode) {
    this.program.int('qualifierOn', q.on);
    if (!q.on) return;
    for (const name of ['hue', 'hueWidth', 'satMin', 'satMax', 'lumMin', 'lumMax', 'softness'] as const) this.program.float(name, q[name]);
  }

  private curvesTexture(c: Curves): WebGLTexture {
    const key = JSON.stringify(c);
    const known = this.curves.get(key);
    if (known) return known;
    if (this.curves.size >= CURVE_CACHE) {
      const [oldest, texture] = this.curves.entries().next().value!;
      this.gl.deleteTexture(texture);
      this.curves.delete(oldest);
    }
    const tone = (name: (typeof TONE_CURVES)[number]) => sampleCurve(c[name], CURVE_SIZE, x => x);
    const hue = (name: (typeof HUE_CURVES)[number]) => sampleHueCurve(c[name], CURVE_SIZE);
    const level = (name: (typeof LEVEL_CURVES)[number]) => sampleLevelCurve(c[name], CURVE_SIZE);
    const rows = [[tone('red'), tone('green'), tone('blue'), tone('luma')], [hue('hueHue'), hue('hueSat'), hue('hueLum'), null], [level('satSat'), level('lumSat'), level('satLum'), null]];
    const data = new Float32Array(CURVE_SIZE * CURVE_ROWS * 4);
    rows.forEach((channels, row) => channels.forEach((values, ch) => values?.forEach((v, i) => { data[(row * CURVE_SIZE + i) * 4 + ch] = v; })));
    const texture = this.upload(gl => {
      const t = makeTexture(gl);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, CURVE_SIZE, CURVE_ROWS, 0, gl.RGBA, gl.FLOAT, data);
      return t;
    });
    this.curves.set(key, texture);
    return texture;
  }

  private bindLut(lut: Lut) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + LUT_UNIT);
    let texture = this.luts.get(lut);
    if (texture) gl.bindTexture(gl.TEXTURE_3D, texture);
    else {
      texture = this.upload(() => {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_3D, t);
        gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, lut.size, lut.size, lut.size, 0, gl.RGB, gl.FLOAT, lut.data);
        for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, wrap, gl.CLAMP_TO_EDGE);
        for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, filter, gl.LINEAR);
        return t;
      });
      this.luts.set(lut, texture);
    }
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Dados numéricos não passam pelo ajuste de transparência usado nas imagens. */
  private upload(create: (gl: WebGL2RenderingContext) => WebGLTexture) {
    const { gl } = this;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const texture = create(gl);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    return texture;
  }
}
