import { sampleCurve, sampleHueCurve, sampleLevelCurve } from '../core/curves';
import { clamp } from '../core/project';
import type { Point } from '../core/types';
import { tr } from '../i18n';
import { svg, trackPointer } from './dom';

const [W, H] = [240, 150];
const GRAB = 0.04;
const STEPS = 96;

/** Curva editável: clique cria um ponto, arrastar move, clique duplo apaga. */
/** `tone`: neutra na diagonal. `hue` e `level`: neutras no meio; a de matiz dá a volta. */
export type CurveKind = 'tone' | 'hue' | 'level';

export function curveEditor(points: Point[], kind: CurveKind, color: string, onInput: (p: Point[]) => void, onCommit: () => void) {
  let current = points.map(p => ({ ...p }));
  const line = svg('path', { fill: 'none', stroke: color, 'stroke-width': 2 });
  const dots = svg('g', { fill: '#fff' });
  const grid = [1, 2, 3].flatMap(i => [
    svg('path', { d: `M${W * i / 4} 0V${H}`, stroke: '#ffffff18' }), svg('path', { d: `M0 ${H * i / 4}H${W}`, stroke: '#ffffff18' })]);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: `curve${kind === 'tone' ? '' : ` by-${kind}`}`, role: 'application',
    'aria-label': tr('Curva: clique para criar um ponto, clique duplo para apagar') }, ...grid, line, dots);

  const draw = () => {
    const ys = kind === 'hue' ? sampleHueCurve(current, STEPS) : kind === 'level' ? sampleLevelCurve(current, STEPS) : sampleCurve(current, STEPS, x => x);
    line.setAttribute('d', [...ys].map((y, i) => `${i ? 'L' : 'M'}${(i / (STEPS - 1) * W).toFixed(1)} ${((1 - clamp(y, 0, 1)) * H).toFixed(1)}`).join(''));
    dots.replaceChildren(...current.map(p => svg('circle', { cx: p.x * W, cy: (1 - p.y) * H, r: 4.5 })));
  };
  const at = (e: MouseEvent): Point => {
    const box = root.getBoundingClientRect();
    return { x: clamp((e.clientX - box.left) / box.width, 0, 1), y: clamp(1 - (e.clientY - box.top) / box.height, 0, 1) };
  };
  const near = (p: Point) => current.findIndex(q => Math.hypot(q.x - p.x, (q.y - p.y) * H / W) < GRAB);
  /** O primeiro ponto ganha âncoras, para a mudança ficar só naquela região. */
  const start = (p: Point): Point[] => kind === 'hue'
    ? [{ x: (p.x + 5 / 6) % 1, y: 0.5 }, { x: (p.x + 1 / 6) % 1, y: 0.5 }] : kind === 'level' ? [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }] : [{ x: 0, y: 0 }, { x: 1, y: 1 }];

  root.addEventListener('pointerdown', e => {
    if ((e as PointerEvent).button !== 0) return;
    e.preventDefault();
    const p = at(e as PointerEvent);
    if (!current.length) current = start(p);
    let i = near(p);
    if (i < 0) i = current.push(p) - 1;
    draw();
    onInput(current.map(q => ({ ...q })));
    trackPointer(ev => { current[i] = at(ev); draw(); onInput(current.map(q => ({ ...q }))); }, onCommit);
  });
  root.addEventListener('dblclick', e => {
    const i = near(at(e as MouseEvent));
    if (i < 0) return;
    current.splice(i, 1);
    draw();
    onInput(current.map(q => ({ ...q })));
    onCommit();
  });
  draw();
  return root;
}
