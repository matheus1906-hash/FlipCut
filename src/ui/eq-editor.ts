import { audioById } from '../core/catalog/audio';
import { clamp } from '../core/project';
import { tr } from '../i18n';
import { h, svg, trackPointer } from './dom';

const [W, H] = [520, 170];
const [LOW, HIGH] = [20, 20_000];
const RANGE = 24, STEPS = 160, BANDS = 6;
const COLORS = ['#ff7d6b', '#ffb224', '#e6e05a', '#5fd38a', '#4fc9de', '#a58bff'];
const toX = (f: number) => Math.log(f / LOW) / Math.log(HIGH / LOW) * W;
const toF = (x: number) => LOW * (HIGH / LOW) ** clamp(x / W, 0, 1);
const toY = (g: number) => H / 2 - g / RANGE * (H / 2);
const FREQUENCIES = Float32Array.from({ length: STEPS }, (_, i) => toF(i / (STEPS - 1) * W));

let probe: OfflineAudioContext | null = null;
/** Curva real dos filtros: a mesma conta que o navegador usa para tocar. */
function response(values: number[]) {
  probe ??= new OfflineAudioContext(1, 1, 48_000);
  const total = new Float32Array(STEPS), mag = new Float32Array(STEPS), phase = new Float32Array(STEPS);
  for (const s of audioById('eq-parametric')!.stages(values)) if (s.k === 'filter') {
    new BiquadFilterNode(probe, { type: s.type, frequency: s.f, Q: s.q ?? 1, gain: s.g ?? 0 }).getFrequencyResponse(FREQUENCIES, mag, phase);
    for (let i = 0; i < STEPS; i++) total[i] += 20 * Math.log10(Math.max(1e-6, mag[i]));
  }
  return total;
}

export interface EqEditor { root: HTMLElement; drawSpectrum(data: { bins: Float32Array; rate: number } | null): void }

/** Equalizador que se arrasta: cada ponto é uma faixa; a roda do mouse abre ou fecha a largura. */
export function eqEditor(values: number[], onInput: (v: number[]) => void, onCommit: () => void): EqEditor {
  const v = [...values];
  const live = h('canvas', { width: W, height: H, className: 'eq-live' });
  const line = svg('path', { fill: 'none', stroke: '#eef0f3', 'stroke-width': 2 }), fill = svg('path', { fill: '#4fc9de22' });
  const grid = [100, 1000, 10_000].flatMap(f => { const text = svg('text', { x: toX(f) + 3, y: H - 4, fill: '#a0a7b3', 'font-size': 10 }); text.textContent = f < 1000 ? '100 Hz' : `${f / 1000} kHz`; return [svg('path', { d: `M${toX(f)} 0V${H}`, stroke: '#ffffff18' }), text]; });
  const levels = [-12, 0, 12].map(g => svg('path', { d: `M0 ${toY(g)}H${W}`, stroke: g ? '#ffffff10' : '#ffffff30' }));
  const dots = COLORS.map((color, i) => {
    const dot = svg('circle', { r: 8, fill: color, tabindex: 0, role: 'slider', 'aria-label': tr('Faixa {n}', { n: i + 1 }), class: 'eq-dot' });
    dot.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      const box = root.getBoundingClientRect();
      trackPointer(ev => { v[i * 3] = toF((ev.clientX - box.left) / box.width * W); v[i * 3 + 1] = clamp((0.5 - (ev.clientY - box.top) / box.height) * 2 * RANGE, -RANGE, RANGE); change(); }, onCommit);
    });
    dot.addEventListener('dblclick', () => { v[i * 3 + 1] = 0; change(); onCommit(); });
    dot.addEventListener('wheel', e => { e.preventDefault(); v[i * 3 + 2] = clamp(v[i * 3 + 2] * Math.exp((e as WheelEvent).deltaY / 400), 0.1, 12); change(); clearTimeout(settle); settle = setTimeout(onCommit, 300); }, { passive: false });
    dot.addEventListener('keydown', e => {
      const step = { ArrowUp: [1, 1], ArrowDown: [1, -1], ArrowRight: [0, 1.06], ArrowLeft: [0, 1 / 1.06] }[(e as KeyboardEvent).key];
      if (!step) return;
      e.preventDefault(); e.stopPropagation();
      if (step[0]) v[i * 3 + 1] = clamp(v[i * 3 + 1] + step[1], -RANGE, RANGE); else v[i * 3] = clamp(v[i * 3] * step[1], LOW, HIGH);
      change(); onCommit();
    });
    return dot;
  });
  let settle: ReturnType<typeof setTimeout> | undefined;
  const draw = () => {
    const ys = response(v), path = [...ys].map((g, i) => `${i ? 'L' : 'M'}${(i / (STEPS - 1) * W).toFixed(1)} ${toY(clamp(g, -RANGE, RANGE)).toFixed(1)}`).join('');
    line.setAttribute('d', path);
    fill.setAttribute('d', `${path}L${W} ${H / 2}L0 ${H / 2}Z`);
    for (let i = 0; i < BANDS; i++) { dots[i].setAttribute('cx', String(toX(v[i * 3]))); dots[i].setAttribute('cy', String(toY(v[i * 3 + 1]))); }
  };
  const change = () => { draw(); onInput([...v]); };
  const root = h('div', { className: 'eq', title: tr('Arraste os pontos. A roda do mouse muda a largura; clique duplo zera.') }, live, svg('svg', { viewBox: `0 0 ${W} ${H}` }, ...levels, ...grid, fill, line, ...dots) as unknown as HTMLElement);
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
