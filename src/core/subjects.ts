// Entende a resposta dos dois detectores: YuNet, para rostos de gente, e YOLOX, para pessoas e animais de corpo inteiro.
import type { Box } from './platforms';

export type SubjectKind = 'face' | 'person' | 'animal';
export interface Subject { kind: SubjectKind; score: number; box: Box; /** Centro estimado da cabeça, nos bichos: nenhuma das redes a encontra. */ head?: { x: number; y: number } }

export const FACE_SIZE = 640, BODY_SIZE = 416;
const FACE_STEPS = [8, 16, 32], FACE_SURE = 0.7, BODY_SURE = 0.35, SAME = 0.45;
/** Classes do COCO que interessam: pessoa e os animais, de pássaro a girafa. */
const PERSON = 0, ANIMALS = [14, 23], CLASSES = 80;

const area = (b: Box) => b.width * b.height;
function shared(a: Box, b: Box) {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h / (area(a) + area(b) - w * h) : 0;
}
/** O detector acha o mesmo rosto várias vezes: fica o mais certo de cada grupo. */
function strongest(found: Subject[]): Subject[] {
  const kept: Subject[] = [];
  for (const s of found.sort((a, b) => b.score - a.score)) if (!kept.some(k => k.kind === s.kind && shared(k.box, s.box) > SAME)) kept.push(s);
  return kept;
}
/** De pixels da entrada para frações da imagem, que ocupa `wide` × `tall` do quadro de entrada. */
const inside = (x: number, y: number, w: number, h: number, wide: number, tall: number): Box => {
  const left = Math.max(0, x / wide), top = Math.max(0, y / tall);
  return { x: left, y: top, width: Math.max(0, Math.min(1, (x + w) / wide) - left), height: Math.max(0, Math.min(1, (y + h) / tall) - top) };
};

export function readFaces(out: Record<string, Float32Array>, wide: number, tall: number): Subject[] {
  const found: Subject[] = [];
  for (const step of FACE_STEPS) {
    const across = FACE_SIZE / step, sure = out[`cls_${step}`], there = out[`obj_${step}`], boxes = out[`bbox_${step}`];
    for (let i = 0; i < sure.length; i++) {
      const score = Math.sqrt(Math.min(1, Math.max(0, sure[i])) * Math.min(1, Math.max(0, there[i])));
      if (!(score >= FACE_SURE)) continue;
      const x = (i % across + boxes[i * 4]) * step, y = (Math.floor(i / across) + boxes[i * 4 + 1]) * step, w = Math.exp(boxes[i * 4 + 2]) * step, h = Math.exp(boxes[i * 4 + 3]) * step;
      found.push({ kind: 'face', score, box: inside(x - w / 2, y - h / 2, w, h, wide, tall) });
    }
  }
  return strongest(found);
}

export function readBodies(out: Float32Array, wide: number, tall: number): Subject[] {
  const found: Subject[] = [], each = CLASSES + 5;
  let i = 0;
  for (const step of [8, 16, 32]) for (let row = 0, across = BODY_SIZE / step; row < across; row++) for (let col = 0; col < across; col++, i += each) {
    if (!(out[i + 4] >= BODY_SURE)) continue;
    let best = 0;
    for (let c = 1; c < CLASSES; c++) if (out[i + 5 + c] > out[i + 5 + best]) best = c;
    const score = out[i + 4] * out[i + 5 + best], animal = best >= ANIMALS[0] && best <= ANIMALS[1];
    if (!(score >= BODY_SURE) || best !== PERSON && !animal) continue;
    const x = (col + out[i]) * step, y = (row + out[i + 1]) * step, w = Math.exp(out[i + 2]) * step, h = Math.exp(out[i + 3]) * step;
    found.push({ kind: animal ? 'animal' : 'person', score, box: inside(x - w / 2, y - h / 2, w, h, wide, tall) });
  }
  return strongest(found);
}

/**
 * Estima a cabeça de um bicho: olhos, nariz e boca são a parte mais detalhada da metade de cima do corpo.
 * `gray` é a imagem em cinza, com `width` × `height` pixels.
 */
export function headInside(gray: Float32Array, width: number, height: number, box: Box): { x: number; y: number } {
  const x0 = Math.max(1, Math.floor(box.x * width)), x1 = Math.min(width - 2, Math.ceil((box.x + box.width) * width)), y0 = Math.max(1, Math.floor(box.y * height)), y1 = Math.min(height - 2, Math.ceil((box.y + box.height * 0.62) * height));
  const side = Math.max(4, Math.round(Math.min(x1 - x0, (y1 - y0) * 1.3) * 0.5)), w = x1 - x0 + 1, h = y1 - y0 + 1;
  if (w <= side || h < 4) return { x: box.x + box.width / 2, y: box.y + box.height * 0.35 };
  // Soma acumulada do contraste, para medir cada janela de uma vez.
  const sum = new Float64Array((w + 1) * (h + 1)), tall = Math.min(side, h);
  for (let y = 0; y < h; y++) for (let x = 0, line = 0; x < w; x++) {
    const i = (y + y0) * width + x + x0, gx = gray[i + 1] - gray[i - 1], gy = gray[i + width] - gray[i - width];
    line += gx * gx + gy * gy;
    sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + line;
  }
  let best = -1, at = { x: 0, y: 0 };
  for (let y = 0; y + tall <= h; y += 2) for (let x = 0; x + side <= w; x += 2) {
    const v = sum[(y + tall) * (w + 1) + x + side] - sum[y * (w + 1) + x + side] - sum[(y + tall) * (w + 1) + x] + sum[y * (w + 1) + x];
    if (v > best) { best = v; at = { x, y }; }
  }
  return { x: (at.x + x0 + side / 2) / width, y: (at.y + y0 + tall / 2) / height };
}

/** A parte que não pode ser coberta: o rosto inteiro ou, num corpo sem rosto visto, o alto dele. */
export function heads(found: Subject[]): Box[] {
  const faces = found.filter(s => s.kind === 'face').map(s => s.box);
  const within = (f: Box, b: Box) => f.x + f.width / 2 > b.x && f.x + f.width / 2 < b.x + b.width && f.y + f.height / 2 > b.y && f.y + f.height / 2 < b.y + b.height;
  return [...faces, ...found.filter(s => s.kind !== 'face' && !faces.some(f => within(f, s.box))).map(({ kind, box }) => ({ ...box, height: Math.min(box.height, kind === 'animal' ? box.height * 0.5 : Math.max(box.height * 0.3, Math.min(box.height, box.width * 0.6))) }))];
}
