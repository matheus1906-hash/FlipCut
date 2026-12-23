export const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

type Props = Record<string, unknown>;

/** Cria um elemento. Textos entram sempre como texto, nunca como HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...kids: (Node | string)[]) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k in el) (el as unknown as Props)[k] = v; else el.setAttribute(k, String(v));
  }
  el.append(...kids);
  return el;
}

let timer = 0;
export function toast(msg: string) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(timer);
  timer = window.setTimeout(() => el.classList.remove('show'), 5000);
}

export function formatTime(t: number, fps: number) {
  const frames = Math.round(t * fps);
  const pad = (n: number) => String(Math.floor(n)).padStart(2, '0');
  return `${pad(frames / fps / 60)}:${pad((frames / fps) % 60)}:${pad(frames % fps)}`;
}
