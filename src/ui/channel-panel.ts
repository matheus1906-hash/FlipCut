import { MASTER, channelOf, duckerOf, removeBus, setSend, targetsOf, toggleAutomation } from '../core/desk';
import type { Store } from '../core/store';
import type { Automated, Channel, Duck, Project } from '../core/types';
import { tr } from '../i18n';
import { h } from './dom';
import { decibels, percent, seconds, type Fields } from './fields';
import { trackName } from './timeline';

const toDb = (v: number) => 20 * Math.log10(Math.max(1e-3, v));
const NEW_DUCK: Omit<Duck, 'by'> = { threshold: -36, depth: 10, attack: 0.03, release: 0.35 };
const MOVES: Record<Automated, string> = { volume: 'Gravar movimentos do volume', pan: 'Gravar movimentos da posição' };

/** Ligações de um canal: saída, envios, estéreo, abaixamento e movimentos gravados. */
export class ChannelPanel {
  constructor(private store: Store, private f: Fields, private now: () => number) {}

  render(id: string): Node[] {
    const p = this.store.project, c = channelOf(p, id)!, targets = targetsOf(p, id);
    return [...this.stereo(id, c), ...(id === MASTER ? [] : [...this.routes(id, c, targets), ...this.ducking(p, id, c)]), ...this.moves(id, c),
      ...(p.buses.some(b => b.id === id) ? [h('button', { className: 'wide', onclick: () => this.store.update(q => removeBus(q, id)) }, tr('Apagar este grupo'))] : []), this.f.title('Efeitos do canal')];
  }

  private live(id: string, fn: (c: Channel) => void) { this.store.live(p => { const c = channelOf(p, id); if (c) fn(c); }); }
  private change(id: string, fn: (c: Channel) => void) { this.live(id, fn); this.store.commit(); }

  private slide(label: string, min: number, max: number, reset: number, show: (v: number) => string, value: number, apply: (v: number) => void, step?: number) {
    const { input, output } = this.f.range({ label, min, max, reset, show, step }, value, apply);
    return h('div', { className: 'field' }, h('span', { title: tr(label) }, tr(label)), input, output);
  }
  private check(label: string, checked: boolean, onchange: () => void) { return h('label', { className: 'check' }, h('input', { type: 'checkbox', checked, onchange }), tr(label)); }

  private stereo(id: string, c: Channel): Node[] {
    return [this.slide('Abertura do estéreo', 0, 2, 1, percent, c.width, v => this.live(id, x => { x.width = v; })),
      this.check('Inverter a fase', c.flip, () => this.change(id, x => { x.flip = !x.flip; }))];
  }

  private routes(id: string, c: Channel, targets: Project['buses']): Node[] {
    if (!targets.length) return [h('p', { className: 'hint' }, tr('Crie um grupo na mesa para juntar canais ou dividir uma reverberação entre eles.'))];
    const name = Object.fromEntries(targets.map(b => [b.id, b.name]));
    return [this.f.title('Caminho do som'),
      this.f.row('Sai para', this.f.select(targets.some(b => b.id === c.out) ? c.out : '', { '': 'Geral', ...name }, v => this.change(id, x => { x.out = v; }))),
      ...targets.flatMap(b => {
        const send = c.sends.find(s => s.to === b.id);
        const on = h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: !!send, onchange: () => this.change(id, x => setSend(x, b.id, send ? null : 0.5)) }), tr('Enviar para {name}', { name: b.name }));
        return send ? [on, this.slide('Quanto enviar', -40, 12, 0, decibels, toDb(send.level), v => this.live(id, x => setSend(x, b.id, v <= -40 ? 0 : 10 ** (v / 20))), 0.5),
          this.check('Antes do volume do canal', send.pre, () => this.change(id, x => setSend(x, b.id, send.level, !send.pre)))] : [on];
      })];
  }

  private ducking(p: Project, id: string, c: Channel): Node[] {
    const others = p.tracks.filter(t => t.id !== id), duck = duckerOf(p, id, c);
    const slide = (key: Exclude<keyof Duck, 'by'>, label: string, min: number, max: number, show: (v: number) => string, step?: number) =>
      this.slide(label, min, max, NEW_DUCK[key], show, duck![key], v => this.live(id, x => { if (x.duck) x.duck[key] = v; }), step);
    return [this.f.title('Abaixar quando outro soar'),
      this.f.row('Quem manda', this.f.select(duck?.by ?? '', { '': 'Ninguém', ...Object.fromEntries(others.map(t => [t.id, trackName(t)])) },
        v => this.change(id, x => { x.duck = v ? { ...NEW_DUCK, ...x.duck, by: v } : null; }))),
      ...(duck ? [slide('threshold', 'A partir de', -60, 0, decibels, 0.5), slide('depth', 'Quanto abaixa', 0, 40, decibels, 0.5), slide('attack', 'Desce em', 0.001, 0.5, seconds, 0.001), slide('release', 'Volta em', 0.02, 3, seconds)] : [])];
  }

  private moves(id: string, c: Channel): Node[] {
    return [this.f.title('Movimentos'), ...(['volume', 'pan'] as const).map(prop => this.check(MOVES[prop], !!c.keys[prop], () => this.change(id, x => toggleAutomation(x, prop, this.now())))),
      ...(c.keys.volume || c.keys.pan ? [h('p', { className: 'hint' }, tr('Dê play e mexa no controle: cada movimento fica gravado naquele ponto do vídeo.'))] : [])];
  }
}
