import { makeTexture } from './gl';

/** Imagem de trabalho dentro da placa de vídeo. */
export interface Target { texture: WebGLTexture; buffer: WebGLFramebuffer; width: number; height: number; idle: number }

const MAX_IDLE = 90; // quadros sem uso antes de devolver a memória
const DEEP_LIMIT = 4096 * 2304; // acima disso, 16 bits por canal ocupariam memória demais

/** Reaproveita imagens de trabalho entre quadros: criar e apagar a cada um causaria engasgos. */
export class Targets {
  private free: Target[] = [];
  private canGoDeep: boolean;

  constructor(private gl: WebGL2RenderingContext, private wantsDeep: boolean) {
    this.canGoDeep = gl.getExtension('EXT_color_buffer_float') !== null || gl.getExtension('EXT_color_buffer_half_float') !== null;
  }

  setDeep(deep: boolean) {
    if (deep === this.wantsDeep) return;
    this.wantsDeep = deep;
    this.discard(() => true);
  }

  take(width: number, height: number): Target {
    const i = this.free.findIndex(t => t.width === width && t.height === height);
    const target = i >= 0 ? this.free.splice(i, 1)[0] : this.create(width, height);
    target.idle = 0;
    return target;
  }

  give(target: Target) { this.free.push(target); }

  /** Chamado uma vez por quadro: apaga o que ficou parado. */
  sweep() { this.discard(t => ++t.idle > MAX_IDLE); }

  private discard(when: (t: Target) => boolean) {
    this.free = this.free.filter(t => {
      if (!when(t)) return true;
      this.gl.deleteTexture(t.texture);
      this.gl.deleteFramebuffer(t.buffer);
      return false;
    });
  }

  private create(width: number, height: number): Target {
    const { gl } = this;
    const deep = this.wantsDeep && this.canGoDeep && width * height <= DEEP_LIMIT;
    const texture = makeTexture(gl);
    gl.texStorage2D(gl.TEXTURE_2D, levelsOf(width, height), deep ? gl.RGBA16F : gl.RGBA8, width, height);
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, buffer, width, height, idle: 0 };
  }
}

const levelsOf = (width: number, height: number) => Math.floor(Math.log2(Math.max(width, height))) + 1;
