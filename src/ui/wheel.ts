import { clamp } from '../core/project';
import type { Wheel } from '../core/types';
import { tr } from '../i18n';
import { h, trackPointer } from './dom';

const NUDGE = 0.02;

/** Roda de cor com controle de nível embaixo. Clique duplo zera. */
export function colorWheel(label: string, value: Wheel, onInput: (w: Wheel) => void, onCommit: () => void) {
  const w = { ...value };
  const dot = h('span', { className: 'dot' });
  const disc = h('div', { className: 'disc', tabIndex: 0, role: 'slider', 'aria-label': tr('Cor: {name}', { name: label }), title: tr('Clique duplo zera') }, dot);
  const level = h('input', { type: 'range', min: -1, max: 1, step: 0.01, value: w.level, 'aria-label': tr('Nível: {name}', { name: label }) });

  const show = () => {
    dot.style.left = `${50 + w.x * 50}%`;
    dot.style.top = `${50 - w.y * 50}%`;
    disc.setAttribute('aria-valuetext', `${Math.round(w.x * 100)}, ${Math.round(w.y * 100)}`);
  };
  const set = (x: number, y: number) => {
    const r = Math.max(1, Math.hypot(x, y));
    w.x = x / r; w.y = y / r;
    show();
    onInput({ ...w });
  };
  disc.onpointerdown = e => {
    if (e.button !== 0) return;
    e.preventDefault();
    disc.focus();
    const box = disc.getBoundingClientRect();
    const [x0, y0] = [w.x, w.y];
    // Movimento relativo e mais lento que o mouse: ajuste fino, como numa mesa de cor.
    trackPointer(ev => set(x0 + (ev.clientX - e.clientX) / box.width, y0 - (ev.clientY - e.clientY) / box.height), onCommit);
  };
  disc.ondblclick = () => { set(0, 0); onCommit(); };
  disc.onkeydown = e => {
    const step = { ArrowLeft: [-NUDGE, 0], ArrowRight: [NUDGE, 0], ArrowUp: [0, NUDGE], ArrowDown: [0, -NUDGE] }[e.key];
    if (!step) return;
    e.preventDefault();
    set(clamp(w.x + step[0], -1, 1), clamp(w.y + step[1], -1, 1));
    onCommit();
  };
  level.oninput = () => { w.level = +level.value; onInput({ ...w }); };
  level.onchange = onCommit;
  level.ondblclick = () => { level.value = '0'; w.level = 0; onInput({ ...w }); onCommit(); };
  show();
  return h('div', { className: 'wheel' }, h('span', {}, label), disc, level);
}
