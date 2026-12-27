// Quadros prontos da visualização, guardados na memória até um limite.
import { visualsAt } from './plan';
import { activeSide } from './project';
import type { Clip, Project } from './types';

/** Resumo de um texto em 53 bits: iguais dão o mesmo número, diferentes quase nunca. */
export function digest(text: string): number {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909);
  b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

/** Diz do que cada quadro é feito, para saber se um guardado ainda vale depois de uma mudança. */
export class Signatures {
  private clips = new Map<Clip, string>();
  private frames = new Map<number, string>();
  constructor(private p: Project) {}

  of(index: number): string {
    let known = this.frames.get(index);
    if (known === undefined) this.frames.set(index, known = this.describe(index));
    return known;
  }

  /** Vazio quando não vale guardar: nada na tela, ou um vídeo simples que já toca liso. */
  private describe(index: number): string {
    const { p } = this, visuals = visualsAt(p, index / p.fps);
    const heavy = visuals.length > 1 || visuals.some(v => {
      const { side: s } = v.layer;
      return v.transition || s.scene || s.effects.some(e => e.on) || s.blur || s.chroma.on || s.profile || s.nodes.length > 1;
    });
    if (!heavy) return '';
    return [p.width, p.height, p.fps, index, ...visuals.map(v => `${this.clip(v.layer.clip)}${v.transition ? `<${v.transition.from ? this.clip(v.transition.from.clip) : ''}` : ''}`)].join('|');
  }

  private clip(c: Clip): string {
    let known = this.clips.get(c);
    if (!known) this.clips.set(c, known = String(digest(JSON.stringify([c.start, c.transition, activeSide(c)]))));
    return known;
  }
}

interface Kept { signature: string; data: ArrayBuffer }

export class FrameStore {
  private frames = new Map<number, Kept>();
  private bytes = 0;
  constructor(private limit: number) {}

  setLimit(limit: number) { this.limit = limit; this.trim(0); }
  get(index: number, signature: string): ArrayBuffer | null {
    const kept = this.frames.get(index);
    return kept && signature && kept.signature === signature ? kept.data : null;
  }
  has(index: number, signature: string) { return this.get(index, signature) !== null; }
  /** Guarda um quadro; se faltar espaço, saem primeiro os que já passaram e depois os mais distantes. */
  put(index: number, signature: string, data: ArrayBuffer, cursor: number) {
    this.drop(index);
    this.frames.set(index, { signature, data });
    this.bytes += data.byteLength;
    this.trim(cursor);
  }
  /** Quantos quadros deste tamanho cabem ao todo. */
  room(frameBytes: number) { return Math.floor(this.limit / frameBytes); }
  clear() { this.frames.clear(); this.bytes = 0; }

  /** Trechos seguidos de quadros que ainda valem, em segundos. */
  ranges(signatures: Signatures, fps: number): [number, number][] {
    const list: [number, number][] = [];
    for (const i of [...this.frames.keys()].sort((a, b) => a - b)) {
      if (!this.has(i, signatures.of(i))) { this.drop(i); continue; }
      const last = list.at(-1);
      if (last && Math.abs(last[1] - i / fps) < 1e-6) last[1] = (i + 1) / fps; else list.push([i / fps, (i + 1) / fps]);
    }
    return list;
  }

  private drop(index: number) {
    const kept = this.frames.get(index);
    if (!kept) return;
    this.bytes -= kept.data.byteLength;
    this.frames.delete(index);
  }
  private trim(cursor: number) {
    if (this.bytes <= this.limit) return;
    const distance = (i: number) => i < cursor ? 1e9 + cursor - i : i - cursor;
    for (const i of [...this.frames.keys()].sort((a, b) => distance(b) - distance(a))) { this.drop(i); if (this.bytes <= this.limit * 0.95) return; }
  }
}
