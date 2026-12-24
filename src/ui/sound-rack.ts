import { AUDIO_EFFECTS, audioById, type AudioType } from '../core/catalog/audio';
import { AUDIO_PRESETS, effectsOfPreset, makeAudioEffect } from '../core/catalog/audio-presets';
import type { Store } from '../core/store';
import type { Effect, Project } from '../core/types';
import { tr } from '../i18n';
import { h } from './dom';
import { effectCard } from './effects-page';
import { eqEditor, type EqEditor } from './eq-editor';
import type { Fields } from './fields';
import { openGallery } from './gallery';
import { icon } from './icons';

const PARAMETRIC = 'eq-parametric';

/** Fila de efeitos de som de um clipe, de uma trilha ou do som geral. */
export class SoundRack {
  /** Equalizadores abertos, para receberem o espectro enquanto o som toca. */
  private editors: EqEditor[] = [];

  constructor(private store: Store, private fields: Fields) {}

  spectrum(data: { bins: Float32Array; rate: number } | null) { for (const e of this.editors) if (e.root.isConnected) e.drawSpectrum(data); }

  render(effects: Effect[], listOf: (p: Project) => Effect[] | null): Node[] {
    this.editors = [];
    const live = (fn: (list: Effect[]) => void) => this.store.live(p => { const list = listOf(p); if (list) fn(list); });
    const change = (fn: (list: Effect[]) => void) => { live(fn); this.store.commit(); };
    const add = () => openGallery('Efeitos de som', AUDIO_EFFECTS, undefined, id => change(l => { l.push(makeAudioEffect(id)); }));
    const preset = () => openGallery('Predefinições de som', AUDIO_PRESETS, undefined, id => change(l => { l.splice(0, l.length, ...effectsOfPreset(AUDIO_PRESETS.find(x => x.id === id)!)); }));
    return [
      h('div', { className: 'node-tools' }, h('button', { onclick: preset }, tr('Predefinições')), h('button', { onclick: add }, icon('plus'), tr('Efeito de som'))),
      ...(effects.length ? effects.map((e, i) => this.card(e, i, effects.length, live, change)) : [h('p', { className: 'empty' }, tr('Escolha uma predefinição pronta ou monte a sua, efeito por efeito.'))]),
    ];
  }

  private card(e: Effect, i: number, count: number, live: (fn: (l: Effect[]) => void) => void, change: (fn: (l: Effect[]) => void) => void) {
    const type: AudioType | undefined = audioById(e.type);
    const extra: Node[] = [];
    if (e.type === PARAMETRIC) {
      const editor = eqEditor(e.values, v => live(l => { l[i].values = v; }), () => this.store.commit());
      this.editors.push(editor);
      extra.push(editor.root);
    }
    // No equalizador, os seis pontos já mostram frequência, ganho e largura; sobram os cortes.
    const from = e.type === PARAMETRIC ? 18 : 0;
    return effectCard(this.fields, { effect: e, index: i, count, label: type?.label ?? null, params: type?.params ?? [], from, extra, live, change });
  }
}
