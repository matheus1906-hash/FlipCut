import { $, h } from './dom';

const GAP = 6;
let closeOpen: (() => void) | null = null;

/** Janelinha presa a um botão. Fecha ao clicar fora ou com Esc. */
export function openMenu(anchor: HTMLElement, content: (close: () => void) => Node[], className = '') {
  closeOpen?.();
  const menu = h('div', { className: `menu ${className}`, role: 'dialog' });
  const ctl = new AbortController(), options = { signal: ctl.signal, capture: true };
  const close = () => { ctl.abort(); menu.remove(); if (closeOpen === close) closeOpen = null; };
  closeOpen = close;
  menu.append(...content(close));
  $('body').append(menu);
  // Abre para o lado em que couber.
  const from = anchor.getBoundingClientRect(), { offsetWidth: w, offsetHeight: height } = menu;
  menu.style.left = `${Math.max(GAP, Math.min(innerWidth - w - GAP, from.left + from.width / 2 - w / 2))}px`;
  menu.style.top = `${from.bottom + GAP + height < innerHeight ? from.bottom + GAP : Math.max(GAP, from.top - height - GAP)}px`;
  addEventListener('pointerdown', e => { if (!menu.contains(e.target as Node)) close(); }, options);
  addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); anchor.focus(); } }, options);
  menu.querySelector<HTMLElement>('button, input')?.focus({ preventScroll: true });
  return { menu, close };
}
