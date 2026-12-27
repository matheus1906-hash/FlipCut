// A tela é da pessoa: painéis com tamanho ajustável, que podem ser escondidos, e arrumações prontas.
import { clamp } from '../core/project';
import { tr } from '../i18n';
import { $, h, trackPointer } from './dom';
import { openMenu } from './menu';

/** Tamanhos em pixels. `lane` multiplica a altura das trilhas. */
export interface Layout { library: number; inspector: number; timeline: number; desk: number; lane: number; hidden: Panel[] }
export type Panel = 'library' | 'inspector' | 'timeline';
type Size = Exclude<keyof Layout, 'hidden' | 'lane'>;

const KEY = 'flipcut-tela';
export const DEFAULT: Layout = { library: 372, inspector: 306, timeline: 292, desk: 250, lane: 1, hidden: [] };
const LIMITS: Record<Size, [number, number]> = { library: [210, 900], inspector: [220, 700], timeline: [120, 1400], desk: [150, 700] };
const PANELS: Record<Panel, string> = { library: 'Biblioteca', inspector: 'Ajustes do clipe', timeline: 'Linha do tempo' };
/** Menor espaço que sobra para a visualização. */
const VIEW = { width: 280, height: 150 };
const STEP = 24;

export const PRESETS: { id: string; label: string; make: (w: number, h: number) => Partial<Layout> }[] = [
  { id: 'default', label: 'Padrão', make: () => ({}) },
  { id: 'timeline', label: 'Linha do tempo grande', make: (_, t) => ({ timeline: Math.round(t * 0.55), lane: 1.35 }) },
  { id: 'view', label: 'Visualização grande', make: (_, t) => ({ library: 250, inspector: 240, timeline: Math.max(150, Math.round(t * 0.2)), lane: 0.8 }) },
  { id: 'library', label: 'Biblioteca grande', make: w => ({ library: Math.round(w * 0.42), timeline: 230 }) },
  { id: 'clean', label: 'Só a imagem e o corte', make: () => ({ hidden: ['library', 'inspector'] }) },
];

/** Confere o que estava guardado: campos estranhos ou de outra versão voltam ao padrão. */
export function readLayout(saved: string | null): Layout {
  let v: Partial<Layout> = {};
  try { v = JSON.parse(saved ?? '{}') as Partial<Layout> ?? {}; } catch { /* guardado com defeito: usa o padrão */ }
  const size = (key: Size) => typeof v[key] === 'number' && Number.isFinite(v[key]) ? clamp(v[key], ...LIMITS[key]) : DEFAULT[key];
  return {
    library: size('library'), inspector: size('inspector'), timeline: size('timeline'), desk: size('desk'),
    lane: typeof v.lane === 'number' && Number.isFinite(v.lane) ? clamp(v.lane, 0.6, 3) : 1,
    hidden: Array.isArray(v.hidden) ? (Object.keys(PANELS) as Panel[]).filter(p => v.hidden!.includes(p)) : [],
  };
}

export class Workspace {
  private layout = readLayout(localStorage.getItem(KEY));

  constructor(private changed: () => void) {
    this.splitter('#split-library', 'library', 'x', 1);
    this.splitter('#split-inspector', 'inspector', 'x', -1);
    this.splitter('#split-timeline', 'timeline', 'y', -1);
    this.splitter('#split-desk', 'desk', 'y', -1);
    for (const b of document.querySelectorAll<HTMLElement>('[data-toggle]')) b.onclick = () => this.toggle(b.dataset.toggle as Panel);
    const lane = $<HTMLInputElement>('#lane-size');
    lane.oninput = () => this.set({ lane: +lane.value });
    lane.ondblclick = () => this.set({ lane: 1 });
    addEventListener('resize', () => this.apply());
    this.apply();
  }

  set(change: Partial<Layout>) {
    Object.assign(this.layout, change);
    localStorage.setItem(KEY, JSON.stringify(this.layout));
    this.apply();
    this.changed();
  }

  use(id: string) {
    const preset = PRESETS.find(p => p.id === id)!;
    this.set({ ...DEFAULT, hidden: [], ...preset.make(innerWidth, innerHeight) });
  }

  toggle(panel: Panel) {
    const { hidden } = this.layout;
    this.set({ hidden: hidden.includes(panel) ? hidden.filter(p => p !== panel) : [...hidden, panel] });
  }
  isHidden(panel: Panel) { return this.layout.hidden.includes(panel); }

  /** Só a imagem, na tela inteira do monitor. */
  async fullscreen() {
    if (document.fullscreenElement) await document.exitFullscreen(); else await $('#stage').requestFullscreen();
  }

  openMenu(anchor: HTMLElement) {
    openMenu(anchor, close => [
      h('h3', {}, tr('Arrumar a tela')),
      ...PRESETS.map(p => h('button', { 'data-layout': p.id, onclick: () => { this.use(p.id); close(); } }, tr(p.label))),
      h('h3', {}, tr('Mostrar')),
      ...(Object.keys(PANELS) as Panel[]).map(p => h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: !this.isHidden(p), 'data-panel': p, onchange: () => this.toggle(p) }), tr(PANELS[p]))),
      h('p', { className: 'hint' }, tr('Arraste as divisórias entre os painéis para mudar o tamanho. Clique duplo volta ao padrão.')),
    ]);
  }

  /** Aplica os tamanhos sem deixar a visualização sumir em janelas pequenas. */
  private apply() {
    const { layout: l } = this, root = document.documentElement.style, wide = innerWidth - 10, tall = innerHeight - 106;
    const inspector = this.isHidden('inspector') ? 0 : Math.min(l.inspector, Math.max(LIMITS.inspector[0], wide * 0.45));
    const library = Math.min(l.library, Math.max(LIMITS.library[0], wide - inspector - VIEW.width));
    root.setProperty('--library', `${library}px`);
    root.setProperty('--inspector', `${Math.min(inspector, Math.max(LIMITS.inspector[0], wide - library - VIEW.width))}px`);
    root.setProperty('--timeline', `${Math.min(l.timeline, Math.max(LIMITS.timeline[0], tall - VIEW.height))}px`);
    root.setProperty('--desk', `${Math.min(l.desk, tall * 0.45)}px`);
    root.setProperty('--lane', String(l.lane));
    for (const p of Object.keys(PANELS) as Panel[]) document.body.classList.toggle(`no-${p}`, this.isHidden(p));
    for (const b of document.querySelectorAll<HTMLElement>('[data-toggle]')) b.setAttribute('aria-pressed', String(!this.isHidden(b.dataset.toggle as Panel)));
    $<HTMLInputElement>('#lane-size').value = String(l.lane);
  }

  private splitter(selector: string, key: Size, axis: 'x' | 'y', way: 1 | -1) {
    const el = $(selector), target = $(`#${key}`);
    const put = (v: number) => this.set({ [key]: Math.round(clamp(v, ...LIMITS[key])) });
    const size = () => axis === 'x' ? target.offsetWidth : target.offsetHeight;
    el.onpointerdown = e => {
      e.preventDefault();
      const from = size(), at = axis === 'x' ? e.clientX : e.clientY;
      document.body.classList.add('resizing');
      trackPointer(ev => put(from + ((axis === 'x' ? ev.clientX : ev.clientY) - at) * way), () => document.body.classList.remove('resizing'));
    };
    el.ondblclick = () => put(DEFAULT[key]);
    el.onkeydown = e => {
      const step = { ArrowRight: STEP, ArrowDown: STEP, ArrowLeft: -STEP, ArrowUp: -STEP }[e.key];
      if (!step || (axis === 'x') !== /Left|Right/.test(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      put(size() + step * way);
    };
  }
}
