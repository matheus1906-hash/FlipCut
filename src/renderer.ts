import { TRACKS, activeSide, clipAt, mediaOf, type Clip, type Media, type Project, type Side } from './model';

export interface Frame { image: TexImageSource; width: number; height: number }
export type FrameProvider = (clip: Clip, side: Side, media: Media) => Frame | null;

const VERT = `#version 300 es
in vec2 pos; out vec2 uv;
uniform vec2 size, offset; uniform float mirror;
void main() {
  uv = vec2(mirror > .5 ? 1. - pos.x : pos.x, pos.y);
  vec2 p = (pos * 2. - 1.) * size + offset;
  gl_Position = vec4(p.x, -p.y, 0, 1);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D tex; uniform float opacity;
uniform float exposure, contrast, saturation, temperature, tint, shadows, highlights;
void main() {
  vec4 t = texture(tex, uv);
  vec3 c = t.a > 0. ? t.rgb / t.a : vec3(0);
  // Exposição e balanço de branco em luz linear, como numa câmera.
  vec3 gain = exp2(vec3(exposure * 2. + temperature * .4 + tint * .15,
                        exposure * 2. - tint * .3,
                        exposure * 2. - temperature * .4 + tint * .15));
  c = pow(pow(c, vec3(2.2)) * gain, vec3(1. / 2.2));
  float l = clamp(dot(c, vec3(.2126, .7152, .0722)), 0., 1.);
  c += shadows * .35 * (1. - l) * (1. - l) * l * 3.;
  c += highlights * .35 * l * l;
  c = (c - .5) * (contrast >= 0. ? 1. + contrast : 1. + contrast * .8) + .5;
  l = dot(c, vec3(.2126, .7152, .0722));
  c = mix(vec3(l), c, 1. + saturation);
  float a = t.a * opacity;
  o = vec4(clamp(c, 0., 1.) * a, a);
}`;

const UNIFORMS = ['size', 'offset', 'mirror', 'opacity', 'exposure', 'contrast', 'saturation',
  'temperature', 'tint', 'shadows', 'highlights'] as const;

/** Compõe um instante do projeto num canvas. O preview e a exportação usam este mesmo código. */
export class Renderer {
  private gl: WebGL2RenderingContext;
  private u = {} as Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
  private titles = new Map<string, HTMLCanvasElement>();

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, alpha: false });
    if (!gl) throw new Error('Este navegador não tem suporte a WebGL 2.');
    this.gl = gl;
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      gl.attachShader(prog, sh);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'shader');
    gl.useProgram(prog);
    for (const n of UNIFORMS) this.u[n] = gl.getUniformLocation(prog, n);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const pos = gl.getAttribLocation(prog, 'pos');
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  dispose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }

  render(p: Project, t: number, frameOf: FrameProvider) {
    const { gl, canvas } = this;
    if (canvas.width !== p.width || canvas.height !== p.height) {
      canvas.width = p.width; canvas.height = p.height;
    }
    gl.viewport(0, 0, p.width, p.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (const track of [...TRACKS].reverse()) {
      if (track === 'audio') continue;
      const clip = clipAt(p.tracks[track], t);
      if (!clip) continue;
      const side = activeSide(clip);
      const media = mediaOf(p, side);
      const frame = media ? frameOf(clip, side, media) : this.title(p, side);
      if (frame) this.draw(p, side, frame);
    }
  }

  private draw(p: Project, s: Side, f: Frame) {
    const { gl, u } = this;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, f.image);
    const fit = Math.min(p.width / f.width, p.height / f.height) * s.scale;
    gl.uniform2f(u.size, f.width * fit / p.width, f.height * fit / p.height);
    gl.uniform2f(u.offset, s.x * 2, s.y * 2);
    gl.uniform1f(u.mirror, s.mirror ? 1 : 0);
    gl.uniform1f(u.opacity, s.opacity);
    for (const [k, v] of Object.entries(s.color)) gl.uniform1f(u[k as keyof typeof s.color], v);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private title(p: Project, s: Side): Frame {
    const key = [p.width, p.height, s.textColor, s.text].join('|');
    let c = this.titles.get(key);
    if (!c) {
      if (this.titles.size > 40) this.titles.clear();
      c = document.createElement('canvas');
      c.width = p.width; c.height = p.height;
      const g = c.getContext('2d')!;
      const size = Math.min(p.width, p.height) * 0.1;
      g.font = `700 ${size}px "Helvetica Neue", Arial, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = s.textColor;
      g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = size * 0.2;
      const lines = s.text.split('\n');
      lines.forEach((line, i) => g.fillText(line, p.width / 2,
        p.height / 2 + (i - (lines.length - 1) / 2) * size * 1.15, p.width * 0.94));
      this.titles.set(key, c);
    }
    return { image: c, width: c.width, height: c.height };
  }
}
