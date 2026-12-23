import { keyAt, setValue, toggleKey, valueAt } from '../core/animate';
import * as edit from '../core/edit';
import { activeSide, clamp, findClip, isTimed, mediaOf, neutralColor } from '../core/project';
import type { Store } from '../core/store';
import type { AnimatedProp, Clip, Media, Side, Tone, Track, WheelName } from '../core/types';
import { $, h } from './dom';
import { icon } from './icons';
import type { Scopes } from './scopes';
import { colorWheel } from './wheel';

type Tab = 'image' | 'color' | 'sound';
const TABS: [Tab, string][] = [['image', 'Imagem'], ['color', 'Cor'], ['sound', 'Som']];
const TONE_LABELS: Record<Tone, string> = {
  exposure: 'Exposição', contrast: 'Contraste', shadows: 'Sombras', highlights: 'Realces',
  temperature: 'Temperatura', tint: 'Matiz', saturation: 'Saturação',
};
const WHEELS: [WheelName, string][] = [['lift', 'Sombras'], ['gamma', 'Médios'], ['gain', 'Luzes']];
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4];

const percent = (v: number) => `${Math.round(v * 100)}%`;
const signed = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}`;
const degrees = (v: number) => `${Math.round(v)}°`;
const seconds = (v: number) => `${v.toFixed(1).replace('.', ',')} s`;

interface Range { label: string; min: number; max: number; reset: number; show: (v: number) => string; step?: number }
interface Selection { clip: Clip; side: Side; track: Track; media: Media | null }

export class Inspector {
  private root = $('#inspector');
  private tab: Tab = 'image';
  /** Atualizam os controles animados quando o cursor anda. */
  private followers: (() => void)[] = [];

  constructor(private store: Store, private scopes: Scopes, private selected: () => string | null,
    private time: () => number, private flip: () => void) {}

  onFrame() { for (const f of this.followers) f(); }

  render() {
    this.followers = [];
    const found = findClip(this.store.project, this.selected());
    this.root.classList.toggle('side-b', found?.clip.active === 1);
    if (!found) {
      this.root.replaceChildren(h('div', { className: 'empty' }, h('p', {}, 'Selecione um clipe na linha do tempo para ajustar imagem, cor e som.')));
      return;
    }
    const side = activeSide(found.clip);
    const sel: Selection = { ...found, side, media: mediaOf(this.store.project, side) };
    const tabs = TABS.filter(([id]) => this.supports(id, sel));
    if (!tabs.some(([id]) => id === this.tab)) this.tab = tabs[0][0];
    const pages: Record<Tab, () => Node[]> = {
      image: () => this.imagePage(sel), color: () => this.colorPage(sel), sound: () => this.soundPage(sel),
    };
    const scroll = this.root.querySelector('.page')?.scrollTop ?? 0;
    const page = h('div', { className: 'page' }, ...pages[this.tab]());
    this.root.replaceChildren(this.sides(sel), h('div', { className: 'tabs', role: 'tablist' }, ...tabs.map(([id, label]) =>
      h('button', { role: 'tab', 'aria-selected': id === this.tab, onclick: () => { this.tab = id; this.render(); } }, label))), page);
    page.scrollTop = scroll;
    this.scopes.update(true);
  }

  private supports(tab: Tab, { track, media }: Selection) {
    if (tab === 'sound') return !!media?.hasAudio;
    return track.kind !== 'audio';
  }

  private sides({ clip }: Selection) {
    const button = (i: 0 | 1) => h('button', {
      className: i ? 'b' : 'a', 'aria-pressed': clip.active === i, onclick: () => { if (clip.active !== i) this.flip(); },
    }, i && !clip.sides[1] ? 'Criar lado B' : `Lado ${i ? 'B' : 'A'}`);
    return h('div', { className: 'sides' }, button(0), button(1));
  }

  private imagePage(sel: Selection): Node[] {
    const { clip, side, media } = sel;
    return [
      ...(media ? this.mediaFields(sel) : this.textFields(side)),
      h('h2', {}, 'Enquadramento'),
      this.animated('scale', { label: 'Tamanho', min: 0.1, max: 4, reset: 1, show: percent }),
      this.animated('x', { label: 'Horizontal', min: -1, max: 1, reset: 0, show: signed }),
      this.animated('y', { label: 'Vertical', min: -1, max: 1, reset: 0, show: signed }),
      this.animated('rotation', { label: 'Rotação', min: -180, max: 180, step: 1, reset: 0, show: degrees }),
      this.animated('opacity', { label: 'Opacidade', min: 0, max: 1, reset: 1, show: percent }),
      this.check('Espelhar', side.mirror, s => { s.mirror = !s.mirror; }),
      ...(media ? [this.check('Preencher o fundo com desfoque', side.fillBlur, s => { s.fillBlur = !s.fillBlur; })] : []),
      h('h2', {}, 'Composição'),
      this.choice('Mistura', side.blend, { normal: 'Normal', multiply: 'Multiplicar', screen: 'Clarear', add: 'Somar luz' }, (s, v) => { s.blend = v; }),
      this.slider({ label: 'Desfoque', min: 0, max: 1, reset: 0, show: percent }, side.blur, (s, v) => { s.blur = v; }),
      ...this.chromaFields(side),
      h('h2', {}, 'Entrada'),
      this.transitionFields(clip),
      ...this.linkField(sel),
    ];
  }

  private mediaFields({ clip, side, media, track }: Selection): Node[] {
    const p = this.store.project;
    const options = p.media.filter(m => m.kind !== 'lut' && (m.kind === 'audio') === (track.kind === 'audio'));
    const pick = h('select', { 'aria-label': 'Mídia deste lado' }, ...options.map(m => h('option', { value: m.id, selected: m.id === media!.id }, m.name)));
    pick.onchange = () => {
      const chosen = p.media.find(m => m.id === pick.value);
      if (chosen) this.store.update(q => edit.replaceMedia(q, clip.id, chosen));
    };
    const nodes: Node[] = [this.row('Mídia', pick), this.durationField(clip, side)];
    if (isTimed(media)) {
      const speed = h('select', {}, ...SPEEDS.map(v => h('option', { value: v, selected: v === side.speed }, `${String(v).replace('.', ',')}x`)));
      speed.onchange = () => this.store.update(q => edit.setSpeed(q, clip.id, +speed.value));
      nodes.push(this.row('Velocidade', speed));
    }
    return nodes;
  }

  private textFields(side: Side): Node[] {
    const area = h('textarea', { value: side.text, 'aria-label': 'Texto', rows: 3 });
    area.oninput = () => this.live(s => { s.text = area.value; });
    area.onchange = () => this.store.commit();
    const color = h('input', { type: 'color', value: side.textColor });
    color.oninput = () => this.live(s => { s.textColor = color.value; });
    color.onchange = () => this.store.commit();
    return [
      area,
      this.choice('Estilo', side.textStyle, { title: 'Título', box: 'Caixa', outline: 'Contorno', karaoke: 'Palavra a palavra' }, (s, v) => { s.textStyle = v; }),
      this.choice('Animação', side.textAnimation, { none: 'Nenhuma', pop: 'Surgir', type: 'Digitar' }, (s, v) => { s.textAnimation = v; }),
      this.row('Cor', color),
      this.durationField(findClip(this.store.project, this.selected())!.clip, side),
    ];
  }

  private durationField(clip: Clip, side: Side) {
    const input = h('input', { type: 'number', min: 0.1, step: 0.1, value: side.duration.toFixed(2) });
    input.onchange = () => this.store.update(p => edit.setDuration(p, clip.id, +input.value || side.duration));
    return this.row('Duração (s)', input);
  }

  private chromaFields({ chroma }: Side): Node[] {
    const nodes: Node[] = [this.check('Remover fundo colorido', chroma.on, s => { s.chroma.on = !s.chroma.on; })];
    if (!chroma.on) return nodes;
    const color = h('input', { type: 'color', value: chroma.color });
    color.oninput = () => this.live(s => { s.chroma.color = color.value; });
    color.onchange = () => this.store.commit();
    return [...nodes, this.row('Cor do fundo', color),
      this.slider({ label: 'Alcance', min: 0, max: 1, reset: 0.3, show: percent }, chroma.similarity, (s, v) => { s.chroma.similarity = v; }),
      this.slider({ label: 'Suavidade', min: 0, max: 1, reset: 0.15, show: percent }, chroma.softness, (s, v) => { s.chroma.softness = v; })];
  }

  private transitionFields(clip: Clip) {
    const labels = { none: 'Corte seco', dissolve: 'Fusão', wipe: 'Cortina', slide: 'Deslizar', zoom: 'Zoom' };
    type Choice = keyof typeof labels;
    const type = this.select<Choice>(clip.transition?.type ?? 'none', labels, v => this.store.update(p => {
      const c = findClip(p, clip.id)!.clip;
      c.transition = v === 'none' ? null : { type: v, duration: c.transition?.duration ?? 0.5 };
    }));
    const duration = h('input', { type: 'number', min: 0.1, max: 10, step: 0.1, value: clip.transition?.duration ?? 0.5,
      disabled: !clip.transition, 'aria-label': 'Duração da transição em segundos' });
    duration.onchange = () => this.store.update(p => {
      const c = findClip(p, clip.id)!.clip;
      if (c.transition) c.transition.duration = clamp(+duration.value || 0.5, 0.1, 10);
    });
    return this.row('Transição', h('span', { className: 'pair' }, type, duration));
  }

  private linkField({ clip, track }: Selection): Node[] {
    if (track.kind === 'main') return [];
    const input = h('input', { type: 'checkbox', checked: clip.linked });
    input.onchange = () => this.store.update(p => { findClip(p, clip.id)!.clip.linked = input.checked; });
    return [h('label', { className: 'check' }, input, 'Acompanhar a trilha principal')];
  }

  private colorPage({ side: { color } }: Selection): Node[] {
    const luts = this.store.project.media.filter(m => m.kind === 'lut');
    const lut = this.select(color.lutId ?? '', { '': 'Nenhum', ...Object.fromEntries(luts.map(m => [m.id, m.name])) },
      v => this.change(s => { s.color.lutId = v || null; }));
    const reset = h('button', { onclick: () => this.change(s => { s.color = neutralColor(); }) }, 'Zerar cor');
    return [
      this.scopes.canvas,
      h('div', { className: 'wheels' }, ...WHEELS.map(([name, label]) =>
        colorWheel(label, color[name], w => this.live(s => { s.color[name] = w; }), () => this.store.commit()))),
      ...Object.entries(TONE_LABELS).map(([tone, label]) => this.slider({ label, min: -1, max: 1, reset: 0, show: signed },
        color[tone as Tone], (s, v) => { s.color[tone as Tone] = v; })),
      this.slider({ label: 'Vinheta', min: 0, max: 1, reset: 0, show: percent }, color.vignette, (s, v) => { s.color.vignette = v; }),
      h('h2', {}, 'LUT'),
      this.row('Arquivo .cube', lut),
      ...(color.lutId ? [this.slider({ label: 'Intensidade', min: 0, max: 1, reset: 1, show: percent }, color.lutMix, (s, v) => { s.color.lutMix = v; })] : []),
      reset,
    ];
  }

  private soundPage(sel: Selection): Node[] {
    const { side, track } = sel;
    const limit = Math.max(0.5, Math.min(10, side.duration));
    return [
      ...(track.kind === 'audio' ? this.mediaFields(sel) : []),
      this.animated('volume', { label: 'Volume', min: 0, max: 2, reset: 1, show: percent }),
      this.slider({ label: 'Surgir', min: 0, max: limit, reset: 0, show: seconds }, side.fadeIn, (s, v) => { s.fadeIn = v; }),
      this.slider({ label: 'Sumir', min: 0, max: limit, reset: 0, show: seconds }, side.fadeOut, (s, v) => { s.fadeOut = v; }),
      this.check('Melhorar voz', side.voice, s => { s.voice = !s.voice; }),
      ...(track.kind === 'audio' ? [h('h2', {}, 'Entrada'), this.transitionFields(sel.clip), ...this.linkField(sel)] : []),
    ];
  }

  private live(fn: (s: Side) => void) {
    const id = this.selected();
    this.store.live(p => { const f = findClip(p, id); if (f) fn(activeSide(f.clip)); });
  }

  private change(fn: (s: Side) => void) { this.live(fn); this.store.commit(); }

  private row(label: string, control: Node) { return h('label', { className: 'row' }, h('span', {}, label), control); }

  private check(label: string, checked: boolean, toggle: (s: Side) => void) {
    return h('label', { className: 'check' }, h('input', { type: 'checkbox', checked, onchange: () => this.change(toggle) }), label);
  }

  private select<T extends string>(value: T, labels: Record<T, string>, onPick: (v: T) => void) {
    const el = h('select', {}, ...Object.entries<string>(labels).map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
    el.onchange = () => onPick(el.value as T);
    return el;
  }

  private choice<T extends string>(label: string, value: T, labels: Record<T, string>, set: (s: Side, v: T) => void) {
    return this.row(label, this.select(value, labels, v => this.change(s => set(s, v))));
  }

  private range(r: Range, value: number, apply: (v: number) => void) {
    const input = h('input', { type: 'range', min: r.min, max: r.max, step: r.step ?? 0.01, value, title: 'Clique duplo volta ao padrão', 'aria-label': r.label });
    const output = h('output', {}, r.show(value));
    const set = (v: number) => { output.textContent = r.show(v); apply(v); };
    input.oninput = () => set(+input.value);
    input.onchange = () => this.store.commit();
    input.ondblclick = () => { input.value = String(r.reset); set(r.reset); this.store.commit(); };
    return { input, output };
  }

  private slider(r: Range, value: number, set: (s: Side, v: number) => void) {
    const { input, output } = this.range(r, value, v => this.live(s => set(s, v)));
    return h('div', { className: 'field' }, h('span', {}, r.label), input, output);
  }

  /** Controle com botão de keyframe. */
  private animated(prop: AnimatedProp, r: Range) {
    const now = () => {
      const { clip } = findClip(this.store.project, this.selected())!;
      const side = activeSide(clip);
      return { side, local: clamp(this.time() - clip.start, 0, side.duration) };
    };
    const { input, output } = this.range(r, valueAt(now().side, prop, now().local), v => {
      const { local } = now();
      this.live(s => setValue(s, prop, local, v));
    });
    const key = h('button', { className: 'key', title: `Keyframe de ${r.label.toLowerCase()}`, 'aria-label': `Keyframe de ${r.label.toLowerCase()}`,
      onclick: () => { const { local } = now(); this.change(s => toggleKey(s, prop, local)); } }, icon('key'));
    const follow = () => {
      const { side, local } = now();
      key.classList.toggle('animated', !!side.keys[prop]);
      key.setAttribute('aria-pressed', String(!!keyAt(side, prop, local)));
      if (!side.keys[prop] || document.activeElement === input && input.matches(':active')) return;
      const v = valueAt(side, prop, local);
      input.value = String(v);
      output.textContent = r.show(v);
    };
    follow();
    this.followers.push(follow);
    return h('div', { className: 'field' }, h('span', {}, r.label), input, output, key);
  }
}
