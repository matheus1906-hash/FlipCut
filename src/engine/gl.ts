/** Programa WebGL com o quadrado padrão no atributo 0 e as posições dos uniforms guardadas. */
export class Program {
  private program: WebGLProgram;
  private shaders: WebGLShader[];
  private uniforms = new Map<string, WebGLUniformLocation | null>();
  private checked = false;

  /** Só pede a compilação: ela segue em paralelo até alguém precisar do resultado. */
  constructor(private gl: WebGL2RenderingContext, vertex: string, fragment: string, private parallel: { COMPLETION_STATUS_KHR: number } | null) {
    this.program = gl.createProgram();
    this.shaders = ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const).map(([type, source]) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(this.program, shader);
      return shader;
    });
    gl.bindAttribLocation(this.program, 0, 'pos');
    gl.linkProgram(this.program);
  }

  /** Pode ser usado sem travar a tela? */
  get ready(): boolean { return this.checked || !this.parallel || !!this.gl.getProgramParameter(this.program, this.parallel.COMPLETION_STATUS_KHR); }

  use() {
    if (!this.checked) this.check();
    this.gl.useProgram(this.program);
  }

  private check() {
    const { gl, program } = this;
    if (!gl.isContextLost() && !gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(this.shaders.map(s => gl.getShaderInfoLog(s)).find(Boolean) ?? gl.getProgramInfoLog(program) ?? 'shader');
    }
    for (const s of this.shaders) gl.deleteShader(s);
    this.checked = true;
  }

  /** Liga cada textura 2D a uma entrada do shader, na ordem dada. */
  bind(textures: Record<string, WebGLTexture>) {
    const { gl } = this;
    Object.entries(textures).forEach(([name, texture], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(this.at(name), unit);
    });
    gl.activeTexture(gl.TEXTURE0);
  }

  float(name: string, value: number) { this.gl.uniform1f(this.at(name), value); }
  int(name: string, value: number | boolean) { this.gl.uniform1i(this.at(name), Number(value)); }

  at(name: string) {
    if (!this.uniforms.has(name)) this.uniforms.set(name, this.gl.getUniformLocation(this.program, name));
    return this.uniforms.get(name)!;
  }
}

/** Textura 2D suave e sem repetição, já ligada. */
export function makeTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
  for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
  return texture;
}
