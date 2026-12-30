import { AUDIO_EFFECTS } from '../core/catalog/audio';
import { PRESET_CHOICES } from '../core/catalog/audio-presets';
import { allEffects, defaultValues, effectById } from '../core/catalog/effects';
import { GRAPHICS } from '../core/catalog/graphics';
import { LOOKS, nodeFromLook } from '../core/catalog/looks';
import { SAMPLES, isPicture, sampleById, sampleUrl } from '../core/catalog/samples';
import { SCENES } from '../core/catalog/scenes';
import { TEMPLATES, stillOf } from '../core/catalog/templates';
import { TITLES, sideOfTitle } from '../core/catalog/titles';
import { allTransitions } from '../core/catalog/transitions';
import type { Media, Project } from '../core/types';
import type { Library } from '../engine/library';
import { tr } from '../i18n';
import { gallery, type GalleryItem } from './gallery';
import { $, h, messageOf } from './dom';
import { icon, type IconName } from './icons';
import { sampleOfGraphic } from './layer-dialog';
import { mediaCards } from './media-panel';
import type { ItemKind } from './apply';
import { SONG_STYLES, creditOf, isFree, type Song } from '../core/catalog/songs';
import { fetchSong, isDesktop } from '../engine/services';
import { soundList, stopPreview, type SoundItem } from './sound-list';

export type Shelf = 'media' | 'channel' | 'audio' | 'shorts' | 'captions' | 'effects' | 'transitions' | 'titles' | 'graphics' | 'scenes' | 'looks' | 'sound' | 'samples' | 'templates';
const SHELVES: [Shelf, IconName, string][] = [
  ['media', 'folder', 'Mídia'], ['shorts', 'phone', 'Shorts'], ['channel', 'stack', 'Canal'], ['audio', 'silence', 'Voz'], ['effects', 'sparkle', 'Efeitos'], ['transitions', 'transition', 'Transições'], ['titles', 'text', 'Títulos'], ['captions', 'captions', 'Legendas'], ['graphics', 'shapes', 'Gráficos'], ['scenes', 'cube', '3D e 4D'],
  ['looks', 'palette', 'Visuais'], ['sound', 'sound', 'Som'], ['samples', 'note', 'Banco'], ['templates', 'template', 'Modelos'],
];

type Bank = 'songs' | 'sounds' | 'pictures';
const BANKS: [Bank, string][] = [['songs', 'Músicas'], ['sounds', 'Efeitos sonoros'], ['pictures', 'Fotos e vídeos']];

interface Hooks {
  project(): Project;
  addMedia(m: Media): void;
  /** Procura mídias que mudaram de lugar, ou pede de novo o acesso a elas. */
  findLost(): void;
  apply(kind: ItemKind, id: string): void;
  addSample(id: string): void;
  addSong(song: Song, file: Blob): Promise<void>;
  openTemplate(id: string): void;
  managePlugins(): void;
  captions: { open(): Node[]; refresh(): void };
  shorts: { open(): Node[]; refresh(): void };
  channel: { open(): Node[]; refresh(): void };
  audio: { open(): Node[]; refresh(): void };
}

/** Painel da esquerda: uma prateleira para cada tipo de coisa, sempre à vista. */
export class LibraryPanel {
  private shelf: Shelf = 'media';
  private rail = $('#rail');
  private page = $('#shelf');
  private soundKind: 'preset' | 'effect' = 'preset';
  private bank: Bank = 'songs';
  private songs: Promise<Song[]> | null = null;

  constructor(private lib: Library, private hooks: Hooks) {}

  open(shelf: Shelf) { this.shelf = shelf; this.render(); }

  render() {
    stopPreview();
    this.rail.replaceChildren(...SHELVES.map(([id, name, label]) => h('button', { 'aria-pressed': id === this.shelf, 'data-shelf': id, onclick: () => this.open(id) }, icon(name), h('span', {}, tr(label)))));
    this.page.replaceChildren(...this.shelves[this.shelf]());
    $('#library-tools').hidden = this.shelf !== 'media';
    if (this.shelf === 'media') this.renderMedia();
  }

  /** Só os cartões das mídias: chamado a cada edição, não pode refazer o catálogo inteiro. */
  renderMedia() {
    if (this.shelf === 'captions') this.hooks.captions.refresh();
    if (this.shelf === 'shorts') this.hooks.shorts.refresh();
    if (this.shelf === 'channel') this.hooks.channel.refresh();
    if (this.shelf === 'audio') this.hooks.audio.refresh();
    if (this.shelf === 'media') $('#media')?.replaceChildren(...mediaCards(this.hooks.project(), this.lib, m => this.hooks.addMedia(m), () => this.hooks.findLost()));
  }

  private shelves: Record<Shelf, () => Node[]> = {
    media: () => [h('div', { id: 'media' })],
    captions: () => this.hooks.captions.open(),
    shorts: () => this.hooks.shorts.open(),
    channel: () => this.hooks.channel.open(),
    audio: () => this.hooks.audio.open(),
    effects: () => [gallery(allEffects(), { drag: 'effect', onPick: id => this.hooks.apply('effect', id), tools: [this.pluginButton()],
      sample: id => ({ effects: [{ type: id, on: true, values: defaultValues(effectById(id)!) }] }) })],
    transitions: () => [gallery(allTransitions(), { drag: 'transition', onPick: id => this.hooks.apply('transition', id), tools: [this.pluginButton()], sample: id => ({ transition: id }) })],
    titles: () => [gallery(TITLES, { drag: 'title', onPick: id => this.hooks.apply('title', id), sample: id => { const t = TITLES.find(x => x.id === id)!; return sideOfTitle(t, tr(t.text)); } })],
    graphics: () => [gallery(GRAPHICS, { drag: 'graphic', onPick: id => this.hooks.apply('graphic', id), sample: sampleOfGraphic })],
    looks: () => [gallery(LOOKS, { drag: 'look', onPick: id => this.hooks.apply('look', id), sample: id => ({ nodes: [nodeFromLook(LOOKS.find(l => l.id === id)!)] }) })],
    scenes: () => [gallery(SCENES.map(s => ({ ...s, still: `stills/${s.id}.webp` })), { drag: 'scene', onPick: id => this.hooks.apply('scene', id) })],
    templates: () => [gallery(TEMPLATES.map(t => ({ ...t, detail: t.theme, still: stillOf(t), motion: `stills/${t.preview ?? t.id}-a.webp` })), { details: 'Assunto', tall: true, onPick: id => this.hooks.openTemplate(id) })],
    samples: () => {
      const body = h('div', { className: 'catalog-body' });
      if (this.bank === 'songs') void this.songBank().then(x => body.replaceWith(x), (e: unknown) => body.replaceChildren(h('p', { className: 'hint' }, messageOf(e))));
      else body.replaceChildren(this.bank === 'sounds' ? this.soundBank() : gallery(SAMPLES.filter(isPicture).map(s => ({ ...s, category: s.group ?? s.category, still: s.file.endsWith('.mp4') ? `stills/${s.id}.webp` : sampleUrl(s) })), { onPick: id => this.hooks.addSample(id) }));
      return [h('div', { className: 'switch' }, ...BANKS.map(([id, label]) => h('button', { 'aria-pressed': id === this.bank, onclick: () => { this.bank = id; this.render(); } }, tr(label)))), body];
    },
    sound: () => {
      const list: readonly GalleryItem[] = this.soundKind === 'preset' ? PRESET_CHOICES : AUDIO_EFFECTS, kind = this.soundKind === 'preset' ? 'sound-preset' as const : 'sound' as const;
      return [h('div', { className: 'switch' }, ...(['preset', 'effect'] as const).map(k => h('button', { 'aria-pressed': k === this.soundKind, onclick: () => { this.soundKind = k; this.render(); } },
        tr(k === 'preset' ? 'Predefinições' : 'Efeitos de som')))), gallery(list, { drag: kind, onPick: id => this.hooks.apply(kind, id) })];
    },
  };

  /** Milhares de músicas livres. A lista já vem no programa; a música é buscada ao ouvir ou usar. */
  private async songBank() {
    const songs = await (this.songs ??= fetch('musicas.json').then(r => r.json() as Promise<Song[]>)), byId = new Map(songs.map(s => [String(s.id), s]));
    const items = songs.map((s): SoundItem => ({ id: String(s.id), label: s.t, detail: s.a, category: s.c, seconds: s.d, note: isFree(s) ? tr('sem crédito') : tr('pede crédito'), title: creditOf(s), tags: [...(isFree(s) ? ['free'] : []), ...(s.i ? ['instrumental'] : [])] }))
      .sort((a, b) => SONG_STYLES.indexOf(a.category) - SONG_STYLES.indexOf(b.category));
    return soundList(items, { load: (id, signal) => fetchSong(Number(id), signal), add: (id, blob) => this.hooks.addSong(byId.get(id)!, blob),
      filters: [{ tag: 'instrumental', label: 'Sem voz' }, { tag: 'free', label: 'Sem crédito' }],
      about: h('p', { className: 'hint' }, tr(isDesktop() ? 'Músicas livres do Free Music Archive e do Incompetech. Precisa de internet só para ouvir ou trazer; depois ela fica no projeto.' : 'As músicas do acervo funcionam no programa instalado.')) });
  }

  private soundBank() {
    const items = SAMPLES.filter(s => s.category === 'Efeitos sonoros').map((s): SoundItem => ({ id: s.id, label: s.label, category: s.group ?? 'Básicos', seconds: s.seconds ?? 1 }));
    return soundList(items, { load: async id => (await fetch(sampleUrl(sampleById(id)))).blob(), add: id => { this.hooks.addSample(id); return Promise.resolve(); } });
  }

  private pluginButton() { return h('button', { className: 'icon', title: tr('Plugins'), 'aria-label': tr('Plugins'), onclick: () => this.hooks.managePlugins() }, icon('plug')); }
}
