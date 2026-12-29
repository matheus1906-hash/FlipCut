import { audioById } from '../core/catalog/audio';
import { BAND_PLACES, BAND_SHAPES, FREE_BANDS, FREE_STRIDE, type Stage } from '../core/catalog/audio-define';
import { clamp } from '../core/project';
import { tr } from '../i18n';
import { h, svg, trackPointer } from './dom';

const [W, H] = [520, 170];
const [LOW, HIGH] = [20, 20_000];
const STEPS = 160;
const COLORS = ['#ff7d6b', '#ffb224', '#e6e05a', '#5fd38a', '#4fc9de', '#a58bff', '#ff8ad1', '#ff9d5c', '#b6e05a', '#5adbb5', '#6ea2ff', '#d08bff'];
const toX = (f: number) => Math.log(f / LOW) / Math.log(HIGH / LOW) * W;
const toF = (x: number) => LOW * (HIGH / LOW) ** clamp(x / W, 0, 1);
const FREQUENCIES = Float32Array.from({ length: STEPS }, (_, i) => toF(i / (STEPS - 1) * W));

/** Onde cada equalizador guarda a frequência, o ganho e a largura de suas faixas. */
interface Layout { bands: number; stride: number; f: number; g: number; q: number; range: number; widest: number }
const LAYOUTS: Record<string, Layout> = {
  'eq-parametric': { bands: 6, stride: 3, f: 0, g: 1, q: 2, range: 24, widest: 12 },
  'eq-free': { bands: FREE_BANDS, stride: FREE_STRIDE, f: 2, g: 3, q: 4, range: 30, widest: 30 },
};
export const hasEditor = (type: string) => Object.hasOwn(LAYOUTS, type);
/** Valores que o desenho já controla; os demais aparecem como controles comuns. */
export const drawnValues = (type: string) => hasEditor(type) ? LAYOUTS[type].bands * LAYOUTS[type].stride : 0;

let probe: OfflineAudioContext | null = null;
/** Curva real dos filtros: a mesma conta que o navegador usa para tocar. */
function response(stages: Stage[]) {
  probe ??= new OfflineAudioContext(1, 1, 48_000);
  const total = new Float32Array(STEPS), mag = new Float32Array(STEPS), phase = new Float32Array(STEPS);
  for (const s of stages) if (s.k === 'filter' || s.k === 'half') {
    new BiquadFilterNode(probe, { type: s.type, frequency: s.f, Q: s.q ?? 1, gain: s.g ?? 0 }).getFrequencyResponse(FREQUENCIES, mag, phase);
    for (let i = 0; i < STEPS; i++) total[i] += 20 * Math.log10(Math.max(1e-6, mag[i]));
  }
  return total;
}

export interface EqEditor { root: HTMLElement; drawSpectrum(data: { bins: Float32Array; rate: number } | null): void }

/** Equalizador que se arrasta: cada ponto é uma faixa; a roda do mouse abre ou fecha a largura. */
export function eqEditor(type: string, values: number[], onInput: (v: number[]) => void, onCommit: () => void): EqEditor {
  const { bands, stride, f: F, g: G, q: Q, range, widest } = LAYOUTS[type], free = type === 'eq-free', v = [...values];
  const toY = (g: number) => H / 2 - g / range * (H / 2), isOn = (i: number) => !free || v[i * stride] > 0.5;
  const live = h('canvas', { width: W, height: H, className: 'eq-live' });
  const line = svg('path', { fill: 'none', stroke: '#eef0f3', 'stroke-width': 2 }), sides = svg('path', { fill: 'none', stroke: '#a58bff', 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }), fill = svg('path', { fill: '#4fc9de22' });
  const grid = [100, 1000, 10_000].flatMap(f => { const text = svg('text', { x: toX(f) + 3, y: H - 4, fill: '#a0a7b3', 'font-size': 10 }); text.textContent = f < 1000 ? '100 Hz' : `${f / 1000} kHz`; return [svg('path', { d: `M${toX(f)} 0V${H}`, stroke: '#ffffff14' }), text]; });
  const levels = [-12, 0, 12].map(g => svg('path', { d: `M0 ${toY(g)}H${W}`, stroke: g ? '#ffffff10' : '#ffffff30' }));
  let chosen = 0, settle: ReturnType<typeof setTimeout> | undefined;
  const at = (e: { clientX: number; clientY: number }) => {
    const box = board.getBoundingClientRect();
    return [toF((e.clientX - box.left) / box.width * W), clamp((0.5 - (e.clientY - box.top) / box.height) * 2 * range, -range, range)];
  };
  const dots = Array.from({ length: bands }, (_, i) => {
    const dot = svg('circle', { r: 8, fill: COLORS[i], tabindex: 0, role: 'slider', 'aria-label': tr('Faixa {n}', { n: i + 1 }), class: 'eq-dot' }), b = i * stride;
    dot.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      pick(i);
      trackPointer(ev => { [v[b + F], v[b + G]] = at(ev); change(); }, onCommit);
    });
    dot.addEventListener('focus', () => pick(i));
    dot.addEventListener('dblclick', e => { e.stopPropagation(); if (free) v[b] = 0; else v[b + G] = 0; change(); onCommit(); });
    dot.addEventListener('wheel', e => { e.preventDefault(); v[b + Q] = clamp(v[b + Q] * Math.exp((e as WheelEvent).deltaY / 400), 0.1, widest); change(); clearTimeout(settle); settle = setTimeout(onCommit, 300); }, { passive: false });
    dot.addEventListener('keydown', e => {
      const step = { ArrowUp: [1, 1], ArrowDown: [1, -1], ArrowRight: [0, 1.06], ArrowLeft: [0, 1 / 1.06] }[(e as KeyboardEvent).key];
      if (!step) return;
      e.preventDefault(); e.stopPropagation();
      if (step[0]) v[b + G] = clamp(v[b + G] + step[1], -range, range); else v[b + F] = clamp(v[b + F] * step[1], LOW, HIGH);
      change(); onCommit();
    });
    return dot;
  });
  const pathOf = (ys: Float32Array) => [...ys].map((g, i) => `${i ? 'L' : 'M'}${(i / (STEPS - 1) * W).toFixed(1)} ${toY(clamp(g, -range, range)).toFixed(1)}`).join('');
  const draw = () => {
    const stages = audioById(type)!.stages(v), halves = stages.some(s => s.k === 'half');
    const path = pathOf(response(stages.filter(s => s.k !== 'half' || s.half === 'mid')));
    line.setAttribute('d', path);
    fill.setAttribute('d', `${path}L${W} ${H / 2}L0 ${H / 2}Z`);
    // Com faixas só no centro ou só nas laterais, as duas curvas aparecem: cheia para o centro, tracejada para as laterais.
    sides.setAttribute('d', halves ? pathOf(response(stages.filter(s => s.k !== 'half' || s.half === 'side'))) : '');
    dots.forEach((dot, i) => {
      dot.setAttribute('cx', String(toX(v[i * stride + F]))); dot.setAttribute('cy', String(toY(v[i * stride + G])));
      dot.setAttribute('display', isOn(i) ? '' : 'none'); dot.classList.toggle('chosen', free && i === chosen);
    });
  };
  const change = () => { draw(); onInput([...v]); };
  const set = (k: number, value: number) => { v[chosen * stride + k] = value; change(); onCommit(); band(); };
  const options = (label: string, names: readonly string[], k: number) => {
    const el = h('select', { 'aria-label': tr(label) }, ...names.map((n, i) => h('option', { value: String(i), selected: Math.round(v[chosen * stride + k]) === i }, tr(n))));
    el.onchange = () => set(k, +el.value);
    return el;
  };
  const tools = h('div', { className: 'eq-band' });
  const band = () => {
    if (!free) return;
    const empty = Array.from({ length: bands }, (_, i) => i).find(i => !isOn(i));
    tools.replaceChildren(...isOn(chosen) ? [h('b', { style: `color:${COLORS[chosen]}` }, tr('Faixa {n}', { n: chosen + 1 })), options('Formato', BAND_SHAPES, 1), options('Lugar', BAND_PLACES, 5), h('button', { onclick: () => set(0, 0) }, tr('Tirar'))] : [],
      h('button', { disabled: empty === undefined, onclick: () => { chosen = empty!; set(0, 1); } }, tr('Nova faixa')));
  };
  const pick = (i: number) => { if (i === chosen) return; chosen = i; band(); draw(); };
  const board = h('div', { className: 'eq', title: tr(free ? 'Clique duplo no vazio cria uma faixa; no ponto, tira. A roda do mouse muda a largura.' : 'Arraste os pontos. A roda do mouse muda a largura; clique duplo zera.') },
    live, svg('svg', { viewBox: `0 0 ${W} ${H}` }, ...levels, ...grid, fill, line, sides, ...dots) as unknown as HTMLElement);
  if (free) board.ondblclick = e => {
    const empty = Array.from({ length: bands }, (_, i) => i).find(i => !isOn(i));
    if (empty === undefined) return;
    const [f, g] = at(e);
    chosen = empty;
    v.splice(empty * stride, stride, 1, 0, f, g, 1, 0);
    change(); onCommit(); band();
  };
  const root = free ? h('div', {}, board, tools) : board;
  if (!isOn(chosen)) chosen = Math.max(0, dots.findIndex((_, i) => isOn(i)));
  band();
  draw();
  return {
    root,
    drawSpectrum(data) {
      const g = live.getContext('2d')!;
      g.clearRect(0, 0, W, H);
      if (!data) return;
      g.fillStyle = '#4fc9de44';
      const { bins, rate } = data, size = rate / 2 / bins.length;
      for (let x = 0; x < W; x += 3) {
        let top = -Infinity;
        for (let i = Math.floor(toF(x) / size); i <= Math.min(bins.length - 1, toF(x + 3) / size); i++) top = Math.max(top, bins[i]);
        const y = clamp((top + 95) / 75, 0, 1) * H;
        g.fillRect(x, H - y, 2, y);
      }
    },
  };
}
