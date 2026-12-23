import { tr } from '../i18n';

export const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

type Props = Record<string, unknown>;

/** Cria um elemento. Textos entram sempre como texto, nunca como HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: (Node | string)[]) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k in el) (el as unknown as Props)[k] = v; else el.setAttribute(k, String(v));
  }
  el.append(...children);
  return el;
}

const NS = 'http://www.w3.org/2000/svg';
export function svg(tag: string, props: Record<string, string | number>, ...children: Node[]) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
}

let timer = 0;
export function toast(message: string) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(timer);
  timer = window.setTimeout(() => el.classList.remove('show'), 5000);
}

export const messageOf = (e: unknown) => tr(e instanceof Error ? e.message : String(e));

/** Texto sem acentos nem maiúsculas, para buscas. */
export const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function formatTime(t: number, fps: number) {
  const frames = Math.round(t * fps);
  const pad = (n: number) => String(Math.floor(n)).padStart(2, '0');
  return `${pad(frames / fps / 3600)}:${pad((frames / fps / 60) % 60)}:${pad((frames / fps) % 60)}:${pad(frames % fps)}`;
}

/** Acompanha o ponteiro até soltar, mesmo fora do elemento. */
export function trackPointer(move: (e: PointerEvent) => void, end: () => void = () => {}) {
  const ctl = new AbortController();
  const done = () => { ctl.abort(); end(); };
  const options = { signal: ctl.signal };
  addEventListener('pointermove', move, options);
  addEventListener('pointerup', done, options);
  addEventListener('pointercancel', done, options);
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// oxlint-disable-next-line no-control-regex -- remover caracteres de controle é o objetivo
export const safeFileName = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/^\.+/, '') || 'projeto';
