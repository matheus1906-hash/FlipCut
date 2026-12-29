// Vários desenhos somados em um quadro: borrão de movimento, desfoque da lente, sombras macias e bordas perfeitas saem todos da mesma soma.
import * as T from 'three';

/** Sequência que preenche o espaço por igual, sem sorteio: o mesmo quadro sai sempre idêntico. */
const spread = (i: number, base: number) => { let f = 1, r = 0; for (let n = i; n > 0; n = Math.floor(n / base)) { f /= base; r += f * (n % base); } return r; };

export interface Shot {
  samples: number; width: number; height: number;
  /** Prepara a cena para uma amostra: `k` é o momento dentro do obturador, de 0 a 1; `light` move as luzes. */
  before: (k: number, light: [number, number]) => void;
  blur: () => { radius: number; distance: number };
}

export class Lens {
  private one: T.WebGLRenderTarget | null = null;
  private sum: T.WebGLRenderTarget | null = null;
  private sheet = new T.Mesh(new T.PlaneGeometry(2, 2));
  private stage = new T.Scene();
  private flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private adding = plate('vec4 c = texture2D(image, spot); gl_FragColor = vec4(min(c.rgb, vec3(40.)), c.a) * share;', { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendEquation: T.AddEquation, transparent: true });
  private showing = plate('gl_FragColor = texture2D(image, spot);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>', { toneMapped: true, blending: T.NoBlending });

  constructor(private gl: T.WebGLRenderer) { this.sheet.frustumCulled = false; this.stage.add(this.sheet); }

  dispose() { this.one?.dispose(); this.sum?.dispose(); this.adding.dispose(); this.showing.dispose(); this.sheet.geometry.dispose(); }

  render(world: T.Scene, camera: T.PerspectiveCamera, shot: Shot) {
    const { gl } = this, { samples, width, height } = shot, auto = gl.autoClear;
    if (this.sum?.width !== width || this.sum.height !== height) {
      this.one?.dispose(); this.sum?.dispose();
      this.one = new T.WebGLRenderTarget(width, height, { type: T.HalfFloatType, samples: 4 });
      this.sum = new T.WebGLRenderTarget(width, height, { type: T.FloatType, depthBuffer: false });
    }
    gl.setRenderTarget(this.sum); gl.setClearColor(0, 0); gl.clear();
    for (let i = 0; i < samples; i++) {
      shot.before((i + 0.5) / samples, [spread(i + 1, 5), (i + 0.5) / samples]);
      const { radius, distance } = shot.blur(), a = spread(i + 1, 3) * 2 * Math.PI, r = Math.sqrt((i + 0.5) / samples) * radius, [x, y] = [Math.cos(a) * r, Math.sin(a) * r], e = camera.projectionMatrix.elements;
      // Anda na lente mantendo no lugar tudo que está na distância do foco; e meio pixel para alisar as bordas.
      camera.translateX(x); camera.translateY(y);
      camera.updateMatrixWorld();
      e[8] += -e[0] * x / distance + (spread(i + 1, 2) - 0.5) * 2 / width;
      e[9] += -e[5] * y / distance + (spread(i + 1, 7) - 0.5) * 2 / height;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      gl.setRenderTarget(this.one);
      gl.autoClear = true;
      gl.render(world, camera);
      this.pass(this.adding, this.one!.texture, 1 / samples, this.sum);
    }
    this.pass(this.showing, this.sum.texture, 1, null);
    gl.autoClear = auto;
  }

  private pass(material: T.ShaderMaterial, image: T.Texture, share: number, to: T.WebGLRenderTarget | null) {
    material.uniforms.image.value = image; material.uniforms.share.value = share;
    this.sheet.material = material;
    this.gl.setRenderTarget(to);
    this.gl.autoClear = to === null;
    this.gl.render(this.stage, this.flat);
  }
}
const plate = (body: string, over: Partial<T.ShaderMaterialParameters>) => new T.ShaderMaterial({
  uniforms: { image: { value: null }, share: { value: 1 } }, depthTest: false, depthWrite: false, toneMapped: false, ...over,
  vertexShader: 'varying vec2 spot; void main() { spot = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `uniform sampler2D image; uniform float share; varying vec2 spot; void main() { ${body} }`,
});
