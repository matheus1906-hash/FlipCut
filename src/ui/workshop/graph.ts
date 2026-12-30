// Gráfico das animações 3D: valor na vertical, tempo na horizontal. Pontos andam para os lados e para cima; alças dão o ritmo.
import { SOFT_HANDLES, easeAt } from '../../core/animate';
import { bendKey, shiftKey } from '../../core/scene-edit';
import type { Ease, Handles, Keyframe } from '../../core/types';
import { tr } from '../../i18n';
import { h, svg, trackPointer } from '../dom';

export interface Channel { id: string; label: string; keys: Keyframe[] }
export interface GraphHooks {
  time: () => number; length: () => number; seek: (t: number, done: boolean) => void;
  /** Muda os pontos de uma linha; `done` fecha a ação num só Desfazer. */
  write: (id: string, keys: Keyframe[], done: boolean) => void;
}
const COLORS = ['#ff7b86', '#7fd88f', '#6fb1ff', '#ffc45c', '#c79bff', '#5fe0d6', '#ff9ed2', '#d6d96a'], STEPS = 40, PAD = 14;
export const EASE_NAMES: Record<Ease, string> = { linear: 'Constante', smooth: 'Suave', hold: 'Parado até o próximo', in: 'Começa devagar', out: 'Termina devagar', back: 'Passa e volta', bounce: 'Quica no fim', elastic: 'Elástico', curve: 'Curva à mão' };

export class Graph {
  readonly root = h('div', { className: 'graph' });
  private rows = h('div', { className: 'channels' });
  private plot = svg('svg', { class: 'plot', tabindex: 0, role: 'application', 'aria-label': tr('Gráfico de animação') });
  private head = svg('line', { class: 'head' });
  private hidden = new Set<string>();
  private chosen: { id: string; i: number } | null = null;
  private list: Channel[] = [];
  private span: [number, number] = [0, 1];
  private watcher = new ResizeObserver(() => this.draw());

  constructor(private hooks: GraphHooks) {
    this.root.append(this.rows, this.plot);
    this.plot.addEventListener('pointerdown', e => this.press(e as PointerEvent));
    this.watcher.observe(this.plot);
  }
  dispose() { this.watcher.disconnect(); }

  show(list: Channel[]) {
    this.list = list;
    if (this.chosen && !this.keysOf(this.chosen.id)[this.chosen.i]) this.chosen = null;
    this.rows.replaceChildren(...(list.length ? list.map((c, n) => h('button', { 'aria-pressed': !this.hidden.has(c.id), style: `--c:${COLORS[n % COLORS.length]}`, title: tr('Clique mostra só esta; Shift liga e desliga'), onclick: (e: MouseEvent) => { this.pick(c.id, e.shiftKey); } }, h('i', {}), c.label)) : [h('p', { className: 'hint' }, tr('Nada animado aqui. Grave um ponto, mude o tempo e grave outro.'))]));
    this.fit();
    this.draw();
  }
  /** Mostra só a linha clicada; de novo, todas. Com `add`, liga ou desliga só ela. */
  private pick(id: string, add: boolean) {
    const alone = this.visible.length === 1 && this.visible[0].id === id;
    if (add) { if (!this.hidden.delete(id)) this.hidden.add(id); } else this.hidden = new Set(alone ? [] : this.list.flatMap(c => c.id === id ? [] : [c.id]));
    this.show(this.list);
  }
  private keysOf(id: string) { return this.list.find(c => c.id === id)?.keys ?? []; }
  private get visible() { return this.list.filter(c => !this.hidden.has(c.id)); }
  /** Altura que mostra tudo, também o que passa do ponto nas alças. */
  private fit() {
    const all = this.visible.flatMap(c => [...c.keys.map(k => k.v), ...c.keys.slice(1).flatMap((b, i) => Array.from({ length: 12 }, (_, n) => this.mid(c.keys[i], b, n / 12)))]), low = Math.min(...all), high = Math.max(...all);
    this.span = !all.length ? [0, 1] : high - low < 1e-6 ? [low - 1, high + 1] : [low, high];
  }
  private mid(a: Keyframe, b: Keyframe, k: number) { return a.v + (b.v - a.v) * easeAt(a, k); }
  private get box() { const { clientWidth, clientHeight } = this.plot; return { w: Math.max(40, clientWidth), h: Math.max(40, clientHeight) }; }
  private x(t: number) { return PAD + t / this.hooks.length() * (this.box.w - PAD * 2); }
  private y(v: number) { const { h: tall } = this.box, [low, high] = this.span; return tall - PAD - (v - low) / (high - low) * (tall - PAD * 2); }
  private read(e: MouseEvent) {
    const r = this.plot.getBoundingClientRect(), { w, h: tall } = this.box, [low, high] = this.span;
    return { t: (e.clientX - r.left - PAD) / (w - PAD * 2) * this.hooks.length(), v: low + (tall - PAD - (e.clientY - r.top)) / (tall - PAD * 2) * (high - low) };
  }
  moveHead() { const x = this.x(this.hooks.time()); this.head.setAttribute('x1', `${x}`); this.head.setAttribute('x2', `${x}`); this.head.setAttribute('y2', `${this.box.h}`); }

  private draw() {
    const { w } = this.box, [low, high] = this.span, parts: SVGElement[] = [];
    for (let i = 0; i <= 4; i++) { const v = low + (high - low) * i / 4, y = this.y(v), text = svg('text', { x: 4, y: y - 3 }); text.textContent = v.toFixed(high - low < 10 ? 2 : 0); parts.push(svg('line', { class: 'rule', x1: 0, x2: w, y1: y, y2: y }), text); }
    this.list.forEach((c, n) => {
      if (this.hidden.has(c.id) || !c.keys.length) return;
      const color = COLORS[n % COLORS.length], path = [`M0 ${this.y(c.keys[0].v)}L${this.x(c.keys[0].t)} ${this.y(c.keys[0].v)}`];
      c.keys.slice(1).forEach((b, i) => {
        const a = c.keys[i];
        if (a.ease === 'hold') path.push(`L${this.x(b.t)} ${this.y(a.v)}`);
        else for (let s = 1; s < STEPS; s++) path.push(`L${this.x(a.t + (b.t - a.t) * s / STEPS).toFixed(1)} ${this.y(this.mid(a, b, s / STEPS)).toFixed(1)}`);
        path.push(`L${this.x(b.t)} ${this.y(b.v)}`);
      });
      path.push(`L${w} ${this.y(c.keys.at(-1)!.v)}`);
      parts.push(svg('path', { d: path.join(''), stroke: color, fill: 'none', 'stroke-width': 2 }));
      c.keys.forEach((k, i) => { const on = this.chosen?.id === c.id && this.chosen.i === i; parts.push(svg('circle', { cx: this.x(k.t), cy: this.y(k.v), r: on ? 6.5 : 4.5, fill: on ? '#fff' : color, 'data-key': `${c.id}|${i}` })); });
    });
    const pair = this.pair();
    if (pair) {
      const [a, b] = pair, [x1, y1, x2, y2] = a.curve ?? SOFT_HANDLES, at = (x: number, y: number): [number, number] => [this.x(a.t + (b.t - a.t) * x), this.y(a.v + (b.v - a.v) * y)];
      for (const [end, k, i] of [[at(x1, y1), a, 0], [at(x2, y2), b, 1]] as const) parts.push(svg('line', { class: 'arm', x1: this.x(k.t), y1: this.y(k.v), x2: end[0], y2: end[1] }), svg('rect', { x: end[0] - 4.5, y: end[1] - 4.5, width: 9, height: 9, 'data-arm': i }));
    }
    this.plot.replaceChildren(...parts, this.head);
    this.moveHead();
  }
  /** O ponto escolhido e o seguinte, quando o trecho tem alças. */
  private pair(): [Keyframe, Keyframe] | null { const keys = this.chosen && !this.hidden.has(this.chosen.id) ? this.keysOf(this.chosen.id) : [], a = keys[this.chosen?.i ?? -1], b = keys[(this.chosen?.i ?? -1) + 1]; return a?.ease === 'curve' && b ? [a, b] : null; }
  /** Troca o ritmo só do trecho escolhido. Falso se não houver um. */
  ease(to: Ease): boolean {
    const { chosen } = this;
    if (!chosen) return false;
    this.hooks.write(chosen.id, this.keysOf(chosen.id).map((k, i) => i === chosen.i ? { ...k, ease: to } : k), true);
    return true;
  }

  private press(e: PointerEvent) {
    if (e.button !== 0) return;
    this.plot.focus();
    const target = e.target as SVGElement, arm = target.dataset.arm, name = target.dataset.key;
    if (arm !== undefined) { this.dragArm(Number(arm)); return; }
    if (name === undefined) { this.chosen = null; this.draw(); const go = (ev: MouseEvent, done: boolean) => this.hooks.seek(Math.round(Math.min(this.hooks.length(), Math.max(0, this.read(ev).t)) * 60) / 60, done); go(e, false); let last: MouseEvent = e; trackPointer(ev => { last = ev; go(ev, false); }, () => go(last, true)); return; }
    const cut = name.lastIndexOf('|'), id = name.slice(0, cut), i = Number(name.slice(cut + 1)), from = this.keysOf(id), start = this.read(e), key = from[i];
    this.chosen = { id, i }; this.draw();
    let moved = false;
    trackPointer(ev => {
      const now = this.read(ev), only = ev.shiftKey ? (Math.abs(now.t - start.t) / this.hooks.length() > Math.abs(now.v - start.v) / (this.span[1] - this.span[0]) ? 't' : 'v') : '';
      moved = true;
      this.put(id, shiftKey(from, i, only === 'v' ? key.t : Math.round((key.t + now.t - start.t) * 60) / 60, only === 't' ? key.v : key.v + now.v - start.v, this.hooks.length()), false);
    }, () => { if (moved) this.hooks.write(id, this.keysOf(id), true); });
  }
  private dragArm(which: number) {
    const { id, i } = this.chosen!, from = this.keysOf(id), [a, b] = [from[i], from[i + 1]], tall = b.v - a.v;
    trackPointer(ev => {
      const now = this.read(ev), curve = [...from[i].curve ?? SOFT_HANDLES] as Handles;
      curve[which * 2] = Math.min(1, Math.max(0, (now.t - a.t) / (b.t - a.t)));
      // Entre dois valores iguais não há altura para a alça mudar.
      if (Math.abs(tall) > 1e-6) curve[which * 2 + 1] = Math.min(4, Math.max(-3, (now.v - a.v) / tall));
      this.put(id, bendKey(from, i, curve), false);
    }, () => this.hooks.write(id, this.keysOf(id), true));
  }
  private put(id: string, keys: Keyframe[], done: boolean) { this.list = this.list.map(c => c.id === id ? { ...c, keys } : c); this.draw(); this.hooks.write(id, keys, done); }

  /** A bancada segura todas as teclas e repassa as do gráfico. */
  key(e: KeyboardEvent) {
    const { chosen } = this, all = this.visible.flatMap(c => c.keys.map((_, i) => ({ id: c.id, i })));
    if (e.key === 'n' || e.key === 'p') { if (!all.length) return; const at = all.findIndex(x => x.id === chosen?.id && x.i === chosen.i); this.chosen = all[(at + (e.key === 'n' ? 1 : -1) + all.length) % all.length]; this.draw(); }
    else if (!chosen) return;
    else {
      const keys = this.keysOf(chosen.id), k = keys[chosen.i], step = (this.span[1] - this.span[0]) / 50, by = ({ ArrowLeft: [-1 / 60, 0], ArrowRight: [1 / 60, 0], ArrowUp: [0, step], ArrowDown: [0, -step] } as Record<string, [number, number]>)[e.key];
      if (by) this.hooks.write(chosen.id, shiftKey(keys, chosen.i, k.t + by[0], k.v + by[1], this.hooks.length()), true);
      else if (/^(delete|x)$/i.test(e.key) && keys.length > 1) { this.chosen = null; this.hooks.write(chosen.id, keys.filter(x => x !== k), true); } else return;
    }
    e.preventDefault();
  }
}
