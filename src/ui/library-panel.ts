import { AUDIO_EFFECTS } from '../core/catalog/audio';
import { AUDIO_PRESETS } from '../core/catalog/audio-presets';
import { allEffects, defaultValues, effectById } from '../core/catalog/effects';
import { LOOKS, nodeFromLook } from '../core/catalog/looks';
import { SAMPLES } from '../core/catalog/samples';
import { SCENES } from '../core/catalog/scenes';
import { TEMPLATES } from '../core/catalog/templates';
import { TITLES, sideOfTitle } from '../core/catalog/titles';
import { allTransitions } from '../core/catalog/transitions';
import type { Media, Project } from '../core/types';
import type { Library } from '../engine/library';
import { tr } from '../i18n';
import { gallery, type GalleryItem } from './gallery';
import { $, h } from './dom';
import { icon, type IconName } from './icons';
import { mediaCards } from './media-panel';
import type { ItemKind } from './apply';

export type Shelf = 'media' | 'effects' | 'transitions' | 'titles' | 'scenes' | 'looks' | 'sound' | 'samples' | 'templates';
const SHELVES: [Shelf, IconName, string][] = [
  ['media', 'folder', 'Mídia'], ['effects', 'sparkle', 'Efeitos'], ['transitions', 'transition', 'Transições'], ['titles', 'text', 'Títulos'], ['scenes', 'cube', '3D'],
  ['looks', 'palette', 'Visuais'], ['sound', 'sound', 'Som'], ['samples', 'note', 'Banco'], ['templates', 'template', 'Modelos'],
];

interface Hooks {
  project(): Project;
  addMedia(m: Media): void;
  apply(kind: ItemKind, id: string): void;
  addSample(id: string): void;
  openTemplate(id: string): void;
  managePlugins(): void;
}

/** Painel da esquerda: uma prateleira para cada tipo de coisa, sempre à vista. */
export class LibraryPanel {
  private shelf: Shelf = 'media';
  private rail = $('#rail');
  private page = $('#shelf');
  private soundKind: 'preset' | 'effect' = 'preset';

  constructor(private lib: Library, private hooks: Hooks) {}

  open(shelf: Shelf) { this.shelf = shelf; this.render(); }

  render() {
    this.rail.replaceChildren(...SHELVES.map(([id, name, label]) => h('button', { 'aria-pressed': id === this.shelf, 'data-shelf': id, onclick: () => this.open(id) }, icon(name), h('span', {}, tr(label)))));
    this.page.replaceChildren(...this.shelves[this.shelf]());
    $('#library-tools').hidden = this.shelf !== 'media';
    if (this.shelf === 'media') this.renderMedia();
  }

  /** Só os cartões das mídias: chamado a cada edição, não pode refazer o catálogo inteiro. */
  renderMedia() {
    if (this.shelf === 'media') $('#media')?.replaceChildren(...mediaCards(this.hooks.project(), this.lib, m => this.hooks.addMedia(m)));
  }

  private shelves: Record<Shelf, () => Node[]> = {
    media: () => [h('div', { id: 'media' })],
    effects: () => [gallery(allEffects(), { drag: 'effect', onPick: id => this.hooks.apply('effect', id), tools: [this.pluginButton()],
      sample: id => ({ effects: [{ type: id, on: true, values: defaultValues(effectById(id)!) }] }) })],
    transitions: () => [gallery(allTransitions(), { drag: 'transition', onPick: id => this.hooks.apply('transition', id), tools: [this.pluginButton()], sample: id => ({ transition: id }) })],
    titles: () => [gallery(TITLES, { drag: 'title', onPick: id => this.hooks.apply('title', id), sample: id => { const t = TITLES.find(x => x.id === id)!; return sideOfTitle(t, tr(t.text)); } })],
    looks: () => [gallery(LOOKS, { drag: 'look', onPick: id => this.hooks.apply('look', id), sample: id => ({ nodes: [nodeFromLook(LOOKS.find(l => l.id === id)!)] }) })],
    scenes: () => [gallery(SCENES.map(s => ({ ...s, still: `stills/${s.id}.webp` })), { drag: 'scene', onPick: id => this.hooks.apply('scene', id) })],
    templates: () => [gallery(TEMPLATES.map(t => ({ ...t, still: `stills/${t.id}.webp` })), { onPick: id => this.hooks.openTemplate(id) })],
    samples: () => [gallery(SAMPLES.map(s => ({ ...s, ...(s.file.endsWith('.mp4') ? { still: `stills/${s.id}.webp` } : {}) })), { onPick: id => this.hooks.addSample(id), tools: [] })],
    sound: () => {
      const list: readonly GalleryItem[] = this.soundKind === 'preset' ? AUDIO_PRESETS : AUDIO_EFFECTS, kind = this.soundKind === 'preset' ? 'sound-preset' as const : 'sound' as const;
      return [h('div', { className: 'switch' }, ...(['preset', 'effect'] as const).map(k => h('button', { 'aria-pressed': k === this.soundKind, onclick: () => { this.soundKind = k; this.render(); } },
        tr(k === 'preset' ? 'Predefinições' : 'Efeitos de som')))), gallery(list, { drag: kind, onPick: id => this.hooks.apply(kind, id) })];
    },
  };

  private pluginButton() { return h('button', { className: 'icon', title: tr('Plugins'), 'aria-label': tr('Plugins'), onclick: () => this.hooks.managePlugins() }, icon('plug')); }
}
