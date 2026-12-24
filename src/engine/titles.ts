import type { Side } from '../core/types';
import { FONT_SIZE, familyOf } from './fonts';

const HIGHLIGHT = '#ffb224';
const TYPING = 0.7; // fração do clipe usada para digitar o texto
const CACHE = 24;
/** Quanto da largura o texto ocupa antes de quebrar a linha, e a altura de cada linha. */
const ROOM = 0.88, LINE = 1.25;

type Word = { text: string; index: number };

function wrap(g: OffscreenCanvasRenderingContext2D, text: string, width: number): Word[][] {
  let index = 0;
  return text.split('\n').flatMap(paragraph => {
    const lines: Word[][] = [[]];
    for (const word of paragraph.split(' ').filter(Boolean)) {
      const line = lines[lines.length - 1];
      const joined = [...line.map(w => w.text), word].join(' ');
      if (line.length && g.measureText(joined).width > width) lines.push([]);
      lines[lines.length - 1].push({ text: word, index: index++ });
    }
    return lines;
  });
}

/** Palavra dita neste momento. Se o texto foi reescrito e os tempos não batem mais, divide por igual. */
export function spokenWord(timing: number[], words: number, progress: number): number {
  if (timing.length !== words) return Math.min(words - 1, Math.floor(progress * words));
  return Math.max(0, timing.findLastIndex(t => t <= progress));
}

/** Desenha títulos e legendas, reaproveitando os que não mudaram. */
export class Titles {
  private cache = new Map<string, OffscreenCanvas>();

  get(s: Side, progress: number, width: number, height: number): OffscreenCanvas {
    const typed = s.textAnimation === 'type' ? Math.ceil(s.text.length * Math.min(1, progress / TYPING)) : s.text.length;
    const words = s.text.split(/\s+/).filter(Boolean).length;
    const current = s.textStyle === 'karaoke' ? spokenWord(s.timing, words, progress) : -1;
    // Palavras entrando uma a uma: as que ainda não chegaram ficam guardando lugar.
    const shown = s.textAnimation === 'words' ? spokenWord(s.timing, words, Math.min(1, progress / TYPING)) : words;
    const key = [width, height, s.textStyle, s.textFont, s.textColor, s.textBack, current, typed, shown, s.text].join('|');
    let canvas = this.cache.get(key);
    if (!canvas) {
      if (this.cache.size >= CACHE) this.cache.delete(this.cache.keys().next().value!);
      canvas = this.draw(s, s.text.slice(0, typed), current, shown, width, height);
      this.cache.set(key, canvas);
    }
    return canvas;
  }

  private draw(s: Side, text: string, current: number, shown: number, width: number, height: number) {
    const canvas = new OffscreenCanvas(width, height);
    const g = canvas.getContext('2d')!;
    const size = Math.min(width, height) * 0.1 * (FONT_SIZE[s.textFont] ?? 1);
    g.font = `${size}px ${familyOf(s.textFont)}`;
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const lines = wrap(g, text, width * ROOM);
    const space = g.measureText(' ').width;
    lines.forEach((line, i) => {
      const y = height / 2 + (i - (lines.length - 1) / 2) * size * LINE;
      const total = g.measureText(line.map(w => w.text).join(' ')).width;
      let x = (width - total) / 2;
      if ((s.textStyle === 'box' || s.textStyle === 'tape') && line.length && line[0].index <= shown) this.back(g, s, x, y, total, size);
      for (const word of line) {
        if (word.index <= shown) this.word(g, word, x, y, size, s, word.index === current);
        x += g.measureText(word.text).width + space;
      }
    });
    return canvas;
  }

  /** Fundo da linha: caixa arredondada ou fita reta, como a de um marca-texto. */
  private back(g: OffscreenCanvasRenderingContext2D, s: Side, x: number, y: number, total: number, size: number) {
    const tape = s.textStyle === 'tape';
    g.fillStyle = s.textBack;
    g.globalAlpha = tape ? 1 : 0.86;
    g.beginPath();
    g.roundRect(x - size * 0.3, y - size * (tape ? 0.58 : 0.62), total + size * 0.6, size * (tape ? 1.12 : LINE), size * (tape ? 0 : 0.16));
    g.fill();
    g.globalAlpha = 1;
  }

  private word(g: OffscreenCanvasRenderingContext2D, w: Word, x: number, y: number, size: number, s: Side, active: boolean) {
    const plainShadow = () => { g.shadowColor = 'transparent'; g.shadowBlur = 0; };
    plainShadow();
    if (s.textStyle === 'outline' || s.textStyle === 'karaoke') {
      g.strokeStyle = s.textBack; g.lineWidth = size * 0.18;
      g.strokeText(w.text, x, y);
    }
    if (s.textStyle === 'hollow') {
      g.strokeStyle = s.textColor; g.lineWidth = size * 0.045;
      g.strokeText(w.text, x, y);
      return;
    }
    if (s.textStyle === 'solid') {
      // Volume: a letra repetida na diagonal, da mais funda para a da frente.
      g.fillStyle = s.textBack;
      for (let d = 8; d > 0; d--) g.fillText(w.text, x + d * size * 0.014, y + d * size * 0.014);
    }
    if (s.textStyle === 'neon') {
      g.shadowColor = s.textBack; g.fillStyle = s.textBack;
      for (const blur of [0.7, 0.35, 0.16]) { g.shadowBlur = size * blur; g.fillText(w.text, x, y); }
    }
    if (s.textStyle === 'title') { g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = size * 0.18; }
    g.fillStyle = active ? HIGHLIGHT : s.textColor;
    g.fillText(w.text, x, y);
  }
}
