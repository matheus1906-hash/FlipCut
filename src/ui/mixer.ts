import { makeAudioEffect } from '../core/catalog/audio-presets';
import { LOUDNESS_TARGETS, type LoudnessTarget } from '../core/loudness';
import { clamp, projectDuration } from '../core/project';
import type { Store } from '../core/store';
import type { Channel, Project, Track } from '../core/types';
import type { Library } from '../engine/library';
import { measureLoudness } from '../engine/measure';
import type { Player } from '../engine/player';
import { formatNumber, tr } from '../i18n';
import { h, messageOf, toast } from './dom';
import { trackName } from './timeline';

export const MASTER = 'master';
const TARGETS: Record<LoudnessTarget, string> = { web: 'Internet', podcast: 'Podcast', tv: 'TV', cinema: 'Cinema' };
/** Teto de pico recomendado para a compressão das plataformas não distorcer. */
const CEILING = -1;
const FALL = 0.88;
const toDb = (v: number) => 20 * Math.log10(Math.max(1e-5, v));
const fromDb = (d: number) => 10 ** (d / 20);
/** O curso do controle segue os decibéis, com zero a três quartos, como numa mesa de verdade. */
const FADER = { to: (v: number) => v <= 0 ? 0 : clamp((toDb(v) + 60) / 72, 0, 1), from: (k: number) => k <= 0.001 ? 0 : fromDb(k * 72 - 60) };
const showDb = (v: number) => v <= 0 ? '−∞' : `${toDb(v) > 0.05 ? '+' : ''}${formatNumber(toDb(v), 1)}`;

export const channelOf = (p: Project, id: string): Channel | null => id === MASTER ? p.master : p.tracks.find(t => t.id === id) ?? null;

/** Mesa de som: um canal por trilha e o geral. */
export class Mixer {
  readonly root = h('div', { className: 'mixer' });
  private bars = new Map<string, { el: HTMLElement; peak: HTMLElement; level: number }>();
  private target: LoudnessTarget = 'web';
  private lufs = '';

  constructor(private store: Store, private lib: Library, private player: Player, private chosen: () => string | null, private choose: (id: string) => void) {}

  render() {
    this.bars.clear();
    const p = this.store.project;
    this.root.replaceChildren(...p.tracks.map(t => this.strip(t.id, trackName(t), t, t)), this.strip(MASTER, tr('Geral'), p.master, null), this.loudness());
  }

  /** Move os medidores. Sobem na hora e descem devagar, para dar tempo de ler. */
  onFrame() {
    if (!this.root.isConnected) return;
    for (const [id, bar] of this.bars) {
      const now = this.player.playing ? FADER.to(this.player.meter(id)) : 0;
      const level = Math.max(now, bar.level * FALL);
      if (Math.abs(level - bar.level) < 0.002 && level < 0.002) continue;
      bar.level = level;
      bar.el.style.transform = `scaleY(${1 - level})`;
      if (now > FADER.to(0.999)) bar.peak.classList.add('over');
    }
  }

  private strip(id: string, name: string, c: Channel, t: Track | null) {
    const edit = (fn: (x: Channel) => void, done = true) => { this.store.live(p => { const x = channelOf(p, id); if (x) fn(x); }); if (done) this.store.commit(); };
    const value = h('output', {}, showDb(c.volume));
    const fader = h('input', { type: 'range', min: 0, max: 1, step: 0.002, value: FADER.to(c.volume), className: 'fader', title: tr('Clique duplo volta ao padrão'), 'aria-label': `${tr('Volume')}: ${name}` });
    const set = (v: number, done: boolean) => { value.textContent = showDb(v); edit(x => { x.volume = v; }, done); };
    fader.oninput = () => set(FADER.from(+fader.value), false);
    fader.onchange = () => this.store.commit();
    fader.ondblclick = () => { fader.value = String(FADER.to(1)); set(1, true); };
    const pan = h('input', { type: 'range', min: -1, max: 1, step: 0.02, value: c.pan, className: 'pan', title: tr('Esquerda e direita'), 'aria-label': `${tr('Esquerda e direita')}: ${name}` });
    pan.oninput = () => edit(x => { x.pan = +pan.value; }, false);
    pan.onchange = () => this.store.commit();
    pan.ondblclick = () => { pan.value = '0'; edit(x => { x.pan = 0; }); };
    const cover = h('i'), over = h('b', { className: 'peak', title: tr('Som alto demais: clique para limpar'), onclick: () => over.classList.remove('over') });
    this.bars.set(id, { el: cover, peak: over, level: 0 });
    const flag = (key: 'muted' | 'solo', letter: string, label: string) => h('button', { className: `flag ${key}`, 'aria-pressed': t![key], title: tr(label), 'aria-label': `${tr(label)}: ${name}`,
      onclick: () => this.store.update(p => { const x = p.tracks.find(y => y.id === id); if (x) x[key] = !x[key]; }) }, letter);
    return h('section', { className: `strip${id === MASTER ? ' master' : ''}${this.chosen() === id ? ' chosen' : ''}` },
      h('button', { className: 'strip-name', title: tr('Efeitos do canal {name}', { name }), onclick: () => this.choose(id) }, name, ...(c.audio.length ? [h('small', {}, `fx ${c.audio.length}`)] : [])),
      pan, h('div', { className: 'throw' }, fader, h('div', { className: 'meter' }, over, h('span', {}, cover))), value,
      h('div', { className: 'flags' }, ...(t ? [flag('muted', 'M', 'Silenciar'), flag('solo', 'S', 'Ouvir só esta trilha')] : [])));
  }

  private loudness() {
    const result = h('output', { className: 'lufs' }, this.lufs || '–');
    const pick = h('select', { 'aria-label': tr('Destino do vídeo') }, ...Object.entries(TARGETS).map(([id, label]) =>
      h('option', { value: id, selected: id === this.target }, `${tr(label)} (${LOUDNESS_TARGETS[id as LoudnessTarget]} LUFS)`)));
    pick.onchange = () => { this.target = pick.value as LoudnessTarget; };
    const run = async (adjust: boolean) => {
      if (!projectDuration(this.store.project)) return;
      const buttons = section.querySelectorAll('button');
      for (const b of buttons) b.disabled = true;
      try {
        const measure = () => measureLoudness(this.store.project, this.lib, k => { result.textContent = `${Math.round(k * 100)}%`; });
        let now = await measure();
        // O limitador muda o volume percebido: a segunda passada corrige o que ele tirou.
        for (let turn = 0; adjust && turn < 2 && now.lufs !== null && Math.abs(LOUDNESS_TARGETS[this.target] - now.lufs) > 0.3; turn++) {
          this.normalize(LOUDNESS_TARGETS[this.target] - now.lufs, now.peak);
          now = await measure();
        }
        this.lufs = now.lufs === null ? tr('Silêncio') : `${formatNumber(now.lufs, 1)} LUFS · ${formatNumber(toDb(now.peak), 1)} dB`;
        if (adjust) toast(tr('Volume ajustado para {name}.', { name: tr(TARGETS[this.target]) }));
      } catch (e) { toast(messageOf(e)); }
      this.render();
    };
    const section = h('section', { className: 'loudness' }, h('strong', {}, tr('Volume percebido')), result, pick,
      h('button', { onclick: () => run(false) }, tr('Medir')), h('button', { onclick: () => run(true) }, tr('Ajustar ao destino')));
    return section;
  }

  private normalize(gain: number, peak: number) {
    this.store.update(({ master }) => {
      master.volume = clamp(master.volume * fromDb(gain), 0, 4);
      // O limitador entra antes do volume geral: o teto dele desconta esse volume.
      master.audio = master.audio.filter(e => e.type !== 'limiter');
      if (toDb(peak) + gain > CEILING) master.audio.push(makeAudioEffect('limiter', [clamp(CEILING - toDb(master.volume), -12, 0)]));
    });
  }
}
