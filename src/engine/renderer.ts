import { effectById, type EffectType } from '../core/catalog/effects';
import { transitionById } from '../core/catalog/transitions';
import { profileById } from '../core/catalog/cameras';
import { hexToRgb } from '../core/color';
import type { Lut } from '../core/lut';
import { visualsAt, type Layer, type Visual } from '../core/plan';
import { fullWindow } from '../core/project';
import { BLENDS, KEY_MODES, type Blend, type Project, type Side } from '../core/types';
import { blur } from './blur';
import { Program, makeTexture } from './gl';
import { filmLut } from './films';
import { Grading, setWindow } from './grading';
import { BLUR_FRAGMENT, FULL_VERTEX, KEY_FRAGMENT, PLACE_FRAGMENT, PLACE_VERTEX, PRESENT_FRAGMENT, effectFragment, profileFragment, transitionFragment } from './shaders';
import { Targets, type Target } from './targets';
import { Titles } from './titles';

export interface Frame { image: TexImageSource; width: number; height: number; /** A imagem não muda entre quadros: vai para a placa uma vez só. */ still?: boolean }
export interface RendererOptions { /** Cor em 16 bits por canal. */ deep?: boolean; /** Mantém a imagem na tela entre desenhos; quem captura logo depois de desenhar dispensa. */ keep?: boolean }
interface Still { texture: WebGLTexture; pixels: number; mipped: boolean; idle: number }
export type FrameProvider = (layer: Layer) => Frame | null;
export type LutProvider = (id: string) => Lut | null;
type Picture = Pick<Target, 'texture' | 'width' | 'height'>;
type Place = { width: number; height: number; x: number; y: number; rotation: number; tilt?: [number, number, number] };
/** Desenha as cenas 3D; carregado só quando um projeto usa alguma. */
export interface SceneSource { actionsOf(mediaId: string): string[]; draw(l: Layer, width: number, height: number, frameOf: FrameProvider): Frame | null; dispose(): void }

const FILL_BLUR = 0.9;
/** A partir desta redução, a imagem precisa de versões menores para não serrilhar. */
const MIPMAP_RATIO = 1.6;
const NO_MASK = fullWindow();
/** Imagens paradas guardadas na placa: quanto cabe, em pixels, e quantos quadros esperam sem uso. */
const STILL_PIXELS = 96e6, STILL_IDLE = 120;

/** Compõe um instante do projeto num canvas. O preview e a exportação usam este mesmo código. */
export class Renderer {
  /** Nó de cor cuja seleção aparece em destaque, para ajustar janela e qualificador. */
  highlighted: string | null = null;
  /** Mostra a metade esquerda sem cor nem efeitos, para comparar. */
  comparing = false;
  private bare = false;
  private gl: WebGL2RenderingContext;
  private image!: WebGLTexture;
  private targets!: Targets;
  private grading!: Grading;
  private programs = new Map<string, Program>();
  private titles = new Titles();
  private parallel: { COMPLETION_STATUS_KHR: number } | null = null;
  private fence: WebGLSync | null = null;
  scenes: SceneSource | null = null;
  private deep: boolean;
  private stills = new Map<TexImageSource, Still>();

  constructor(readonly canvas: HTMLCanvasElement | OffscreenCanvas, private lutOf: LutProvider, { deep = true, keep = true }: RendererOptions = {}) {
    this.deep = deep;
    // Só a imagem pronta chega à tela: suavização de bordas e profundidade nela seriam trabalho jogado fora.
    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: keep, alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error('Este computador não oferece WebGL 2.');
    this.gl = gl;
    this.setup();
    // O sistema pode retirar a GPU (suspensão, troca de placa); recria tudo na volta.
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => this.setup());
  }

  /** Cor em 16 bits por canal: degradês mais suaves, mais memória de vídeo. */
  setDeep(deep: boolean) { this.deep = deep; this.targets.setDeep(deep); }

  dispose() { this.scenes?.dispose(); this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }

  /** A placa de vídeo ainda está no quadro anterior? */
  get busy() {
    const { gl, fence } = this;
    if (!fence || gl.isContextLost()) return false;
    if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return true;
    gl.deleteSync(fence);
    this.fence = null;
    return false;
  }

  render(p: Project, t: number, frameOf: FrameProvider, width = p.width, height = p.height) {
    const { gl, canvas, targets } = this;
    if (gl.isContextLost()) return;
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const visuals = visualsAt(p, t);
    this.show(visuals, width, height, frameOf);
    if (this.comparing) {
      this.bare = true;
      gl.enable(gl.SCISSOR_TEST);
      this.show(visuals, width, height, frameOf);
      gl.disable(gl.SCISSOR_TEST);
      this.bare = false;
    }
    targets.sweep();
    this.sweepStills();
    if (this.fence) gl.deleteSync(this.fence);
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }

  /** Põe na tela um quadro já pronto, guardado na memória. */
  showReady({ data, width, height }: { data: Uint8Array; width: number; height: number }) {
    const { gl, canvas } = this;
    if (gl.isContextLost()) return;
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.image);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    this.present({ texture: this.image, width, height });
    if (this.fence) gl.deleteSync(this.fence);
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }

  private show(visuals: Visual[], width: number, height: number, frameOf: FrameProvider) {
    const { gl } = this;
    gl.scissor(0, 0, width, height);
    const base = this.blank(width, height, 1);
    for (const visual of visuals) this.compose(visual, base, frameOf);
    if (this.bare) gl.scissor(0, 0, width >> 1, height);
    this.present(base);
    this.targets.give(base);
  }

  private setup() {
    const { gl } = this;
    this.parallel = gl.getExtension('KHR_parallel_shader_compile') as typeof this.parallel;
    this.programs.clear();
    this.stills.clear();
    this.fence = null;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.targets = new Targets(gl, this.deep);
    this.grading = new Grading(gl);
    this.image = makeTexture(gl);
  }

  /** Cada shader é preparado na primeira vez em que é usado. */
  private program(key: string, fragment: () => string, vertex = FULL_VERTEX) {
    const program = this.prepare(key, fragment, vertex);
    program.use();
    return program;
  }

  private prepare(key: string, fragment: () => string, vertex = FULL_VERTEX) {
    let program = this.programs.get(key);
    if (!program) {
      program = new Program(this.gl, vertex, fragment(), this.parallel);
      this.programs.set(key, program);
    }
    return program;
  }

  /** Adianta a preparação de efeitos e transições que vão aparecer. Devolve true quando desenhar não trava mais. */
  warm(effects: string[], transition?: string): boolean {
    const list = effects.flatMap(id => { const e = effectById(id); return e ? [this.prepare(`e:${e.id}`, () => effectFragment(e))] : []; });
    const t = transition && transitionById(transition);
    if (t) list.push(this.prepare(`t:${t.id}`, () => transitionFragment(t)));
    return list.every(p => p.ready);
  }

  private blank(width: number, height: number, alpha: 0 | 1): Target {
    const { gl } = this;
    const target = this.targets.take(width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.buffer);
    gl.clearColor(0, 0, 0, alpha);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return target;
  }

  private drawTo(target: Pick<Target, 'width' | 'height'> & { buffer: WebGLFramebuffer | null }) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.buffer);
    gl.viewport(0, 0, target.width, target.height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private compose({ layer, transition }: Visual, base: Target, frameOf: FrameProvider) {
    const type = transition && transitionById(transition.type);
    // Uma camada de ajuste não tem imagem própria para a transição deformar: ela entra aos poucos.
    if (!type || layer.side.adjust) {
      this.paint(transition ? { ...layer, opacity: layer.opacity * transition.k } : layer, base, layer.side.blend, frameOf);
      return;
    }
    const { width, height } = base;
    const from = this.blank(width, height, 0), to = this.blank(width, height, 0), out = this.targets.take(width, height);
    if (transition.from) this.paint(transition.from, from, 'normal', frameOf);
    this.paint(layer, to, 'normal', frameOf);
    const program = this.program(`t:${type.id}`, () => transitionFragment(type));
    const plugin = !!type.module;
    program.bind(plugin ? { flipFrom: from.texture, flipTo: to.texture } : { from: from.texture, to: to.texture });
    program.float(plugin ? 'ratio' : 'aspect', width / height);
    program.float(plugin ? 'progress' : 'k', transition.k);
    this.drawTo(out);
    this.place(out, { width, height, x: 0, y: 0, rotation: 0 }, null, 1, layer.side.blend, base);
    for (const t of [from, to, out]) this.targets.give(t);
  }

  /** Trata a imagem de uma camada e a coloca sobre `onto`. */
  private paint(l: Layer, onto: Target, mode: Blend, frameOf: FrameProvider) {
    const { width: w, height: h } = onto;
    if (l.side.adjust) {
      const adjusted = this.develop(l, onto);
      if (adjusted) this.place(adjusted, { width: w, height: h, x: 0, y: 0, rotation: 0 }, l.side, l.opacity, mode, onto, false);
      if (adjusted) this.targets.give(adjusted);
      return;
    }
    const frame = l.side.scene ? this.scenes?.draw(l, w, h, frameOf) : l.media ? frameOf(l) : { image: this.titles.get(l.side, l.progress, w, h), width: w, height: h, still: true };
    if (!frame?.width || !frame.height) return;
    const contain = Math.min(w / frame.width, h / frame.height), cover = Math.max(w / frame.width, h / frame.height);
    const source = this.upload(frame, contain * l.scale);
    // Trabalha só com os pixels que vão aparecer: um 4K num preview pequeno custa como um vídeo pequeno.
    const ratio = Math.min(1, Math.max(contain * l.scale, l.side.fillBlur ? contain : 0));
    const developed = this.develop(l, source, Math.max(1, Math.ceil(frame.width * ratio)), Math.max(1, Math.ceil(frame.height * ratio)));
    const picture: Picture = developed ?? source;
    if (l.side.fillBlur && l.media) {
      const soft = blur(this.gl, this.program('blur', () => BLUR_FRAGMENT), this.targets, picture, FILL_BLUR);
      this.place(soft, { width: frame.width * cover * 1.1, height: frame.height * cover * 1.1, x: 0, y: 0, rotation: 0 }, null, l.opacity, mode, onto);
      this.targets.give(soft);
    }
    const scale = contain * l.scale;
    this.place(picture, { width: frame.width * scale, height: frame.height * scale, x: l.x, y: l.y, rotation: l.rotation, tilt: [l.tiltX, l.tiltY, l.depth] }, l.side, l.opacity, mode, onto);
    if (developed) this.targets.give(developed);
  }

  private upload(f: Frame, scale: number): Picture {
    const { gl } = this;
    const shrinks = scale * MIPMAP_RATIO < 1;
    let still = f.still ? this.stills.get(f.image) : undefined;
    const known = !!still;
    if (f.still && !still) this.stills.set(f.image, still = { texture: makeTexture(gl), pixels: f.width * f.height, mipped: false, idle: 0 });
    if (still) still.idle = 0;
    const texture = still?.texture ?? this.image;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (!known) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, f.image);
    if (shrinks && !still?.mipped) { gl.generateMipmap(gl.TEXTURE_2D); if (still) still.mipped = true; }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, shrinks ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    return { texture, width: f.width, height: f.height };
  }

  /** Solta as imagens paradas há muito tempo; se passar do limite, também as que não entraram neste quadro. */
  private sweepStills() {
    let pixels = 0;
    for (const s of this.stills.values()) pixels += s.pixels;
    for (const [image, s] of this.stills) if (++s.idle > (pixels > STILL_PIXELS ? 1 : STILL_IDLE)) {
      this.gl.deleteTexture(s.texture);
      this.stills.delete(image);
      pixels -= s.pixels;
    }
  }

  /** Recorte por cor, nós, efeitos e desfoque, nesta ordem. Devolve null quando não há nada a fazer. */
  private develop(l: Layer, source: Picture, width = source.width, height = source.height): Target | null {
    const { side } = l;
    const aspect = width / height;
    let current: Target | null = null;
    const pass = (prepare: (input: WebGLTexture) => void) => {
      const out = this.targets.take(width, height);
      prepare((current ?? source).texture);
      this.gl.disable(this.gl.BLEND);
      this.drawTo(out);
      if (current) this.targets.give(current);
      current = out;
    };
    if (side.chroma.on) pass(input => this.useKey(side, input, aspect));
    const profile = side.profile ? profileById(side.profile) : null;
    if (profile) pass(input => this.program(`c:${profile.id}`, () => profileFragment(profile)).bind({ image: input }));
    if (this.bare) return current;
    for (const node of Grading.active(side.nodes, this.highlighted)) {
      pass(input => this.grading.use(node, input, aspect, node.film ? filmLut(node.film) : node.lutId ? this.lutOf(node.lutId) : null, node.id === this.highlighted));
    }
    for (const effect of side.effects) {
      const type = effect.on && effectById(effect.type);
      if (type) pass(input => this.useEffect(type, effect.values, input, aspect, l.local));
    }
    if (side.blur > 0) {
      const input: Picture = current ?? source;
      this.gl.disable(this.gl.BLEND);
      const soft = blur(this.gl, this.program('blur', () => BLUR_FRAGMENT), this.targets, input, side.blur);
      if (current) this.targets.give(current);
      current = soft;
    }
    return current;
  }

  private useKey({ chroma }: Side, image: WebGLTexture, aspect: number) {
    const program = this.program('key', () => KEY_FRAGMENT);
    program.bind({ image });
    this.gl.uniform3f(program.at('keyColor'), ...hexToRgb(chroma.color));
    program.float('similarity', chroma.similarity);
    program.float('softness', chroma.softness);
    program.float('spill', chroma.spill);
    program.float('shrink', chroma.shrink);
    program.float('smoothness', chroma.smooth);
    program.float('aspect', aspect);
    program.int('mode', KEY_MODES.indexOf(chroma.mode));
  }

  private useEffect(type: EffectType, values: number[], image: WebGLTexture, aspect: number, time: number) {
    const program = this.program(`e:${type.id}`, () => effectFragment(type));
    const plugin = !!type.module;
    program.bind({ [plugin ? 'flipImage' : 'image']: image });
    program.float(plugin ? 'flipAspect' : 'aspect', aspect);
    program.float(plugin ? 'flipTime' : 'time', time);
    type.params.forEach((q, i) => program.float(`${plugin ? 'flipP' : 'p'}${i}`, values[i] ?? q.initial));
  }

  private place(picture: Picture, at: Place, side: Side | null, opacity: number, mode: Blend, onto: Target, mirrored = side?.mirror ?? false) {
    const { gl } = this;
    const native = this.nativeBlend(mode);
    const behind = native ? null : this.copy(onto);
    const program = this.program('place', () => PLACE_FRAGMENT, PLACE_VERTEX);
    program.bind({ image: picture.texture, behind: (behind ?? picture).texture });
    program.int('mode', native ? -1 : BLENDS.indexOf(mode));
    program.float('opacity', opacity);
    program.int('mirror', mirrored);
    setWindow(program, gl, side?.mask ?? NO_MASK, at.width / at.height);
    gl.uniform2f(program.at('frame'), onto.width, onto.height);
    gl.uniform2f(program.at('size'), at.width, at.height);
    gl.uniform2f(program.at('offset'), at.x, at.y);
    program.float('rotation', at.rotation * Math.PI / 180);
    const [tiltX, tiltY, depth] = at.tilt ?? [0, 0, 0];
    gl.uniform3f(program.at('tilt'), tiltX * Math.PI / 180, tiltY * Math.PI / 180, depth);
    if (native) { gl.enable(gl.BLEND); gl.blendFunc(...native); } else gl.disable(gl.BLEND);
    this.drawTo(onto);
    gl.disable(gl.BLEND);
    if (behind) this.targets.give(behind);
  }

  /** Misturas que a placa de vídeo faz sozinha, sem copiar o fundo. */
  private nativeBlend(mode: Blend): [number, number] | null {
    const { gl } = this;
    if (mode === 'normal') return [gl.ONE, gl.ONE_MINUS_SRC_ALPHA];
    if (mode === 'multiply') return [gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA];
    return mode === 'screen' ? [gl.ONE, gl.ONE_MINUS_SRC_COLOR] : null;
  }

  private copy(source: Target): Target {
    const { gl } = this;
    const { width, height } = source;
    const copy = this.targets.take(width, height);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, source.buffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, copy.buffer);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    return copy;
  }

  private present(base: Picture) {
    const program = this.program('present', () => PRESENT_FRAGMENT);
    program.bind({ image: base.texture });
    this.drawTo({ buffer: null, width: base.width, height: base.height });
  }
}
