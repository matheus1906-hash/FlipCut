import type { Side } from '../core/types';

const FONT = '"Inter", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
const HIGHLIGHT = '#ffb224';
const TYPING = 0.7; // fração do clipe usada para digitar o texto
const CACHE = 24;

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
    const key = [width, height, s.textStyle, s.textColor, current, typed, s.text].join('|');
    let canvas = this.cache.get(key);
    if (!canvas) {
      if (this.cache.size >= CACHE) this.cache.delete(this.cache.keys().next().value!);
      canvas = this.draw(s, s.text.slice(0, typed), current, width, height);
      this.cache.set(key, canvas);
    }
    return canvas;
  }

  private draw(s: Side, text: string, current: number, width: number, height: number) {
    const canvas = new OffscreenCanvas(width, height);
    const g = canvas.getContext('2d')!;
    const size = Math.min(width, height) * 0.1;
    g.font = `800 ${size}px ${FONT}`;
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const lines = wrap(g, text, width * 0.88);
    const space = g.measureText(' ').width;
    lines.forEach((line, i) => {
      const y = height / 2 + (i - (lines.length - 1) / 2) * size * 1.25;
      const total = g.measureText(line.map(w => w.text).join(' ')).width;
      let x = (width - total) / 2;
      if (s.textStyle === 'box' && line.length) {
        g.fillStyle = 'rgba(12,13,16,.82)';
        g.beginPath();
        g.roundRect(x - size * 0.3, y - size * 0.62, total + size * 0.6, size * 1.25, size * 0.16);
        g.fill();
      }
      for (const word of line) {
        this.word(g, word, x, y, size, s, word.index === current);
        x += g.measureText(word.text).width + space;
      }
    });
    return canvas;
  }

  private word(g: OffscreenCanvasRenderingContext2D, w: Word, x: number, y: number, size: number, s: Side, active: boolean) {
    if (s.textStyle === 'outline' || s.textStyle === 'karaoke') {
      g.strokeStyle = '#0b0c0e'; g.lineWidth = size * 0.18;
      g.strokeText(w.text, x, y);
    }
    g.shadowColor = s.textStyle === 'title' ? 'rgba(0,0,0,.5)' : 'transparent';
    g.shadowBlur = size * 0.18;
    g.fillStyle = active ? HIGHLIGHT : s.textColor;
    g.fillText(w.text, x, y);
  }
}
