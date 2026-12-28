// Leva um item do catálogo para o projeto: por clique, no clipe escolhido, ou solto na linha do tempo.
import { effectsOfPreset, AUDIO_PRESETS, makeAudioEffect } from '../core/catalog/audio-presets';
import { defaultValues, effectById } from '../core/catalog/effects';
import { graphicById, sideOfGraphic } from '../core/catalog/graphics';
import { LOOKS, nodeFromLook } from '../core/catalog/looks';
import { SLOT, fillScene, sceneById } from '../core/catalog/scenes';
import { TITLES, sideOfTitle } from '../core/catalog/titles';
import * as edit from '../core/edit';
import { activeSide, clipAt, clipEnd, findClip, mainTrack, makeClip, makeSide, mediaOf } from '../core/project';
import { mediaOfScene } from '../core/scene';
import type { Store } from '../core/store';
import type { Clip, Project, Side } from '../core/types';
import { tr } from '../i18n';
import { toast } from './dom';
import { channelOf } from './mixer';

export type ItemKind = 'effect' | 'transition' | 'look' | 'title' | 'graphic' | 'scene' | 'sound' | 'sound-preset';
/** Onde o item foi solto. Sem isto, vale o clipe selecionado ou o que está no cursor. */
export interface Target { clip?: string | null; time?: number; track?: string }
interface Context { /** Canal da mesa em edição: recebe os efeitos de som no lugar do clipe. */ channel(): string | null; selected(): string | null; group(): ReadonlySet<string>; select(id: string | null): void; time(): number }

const TRANSITION = 0.7;
const SCENE_DURATION = 6;
const TITLE_DURATION = 4;

export class Applier {
  constructor(private store: Store, private ctx: Context) {}

  apply(kind: ItemKind, id: string, target: Target = {}) {
    if (kind === 'title') { this.addTitle(id, target); return; }
    if (kind === 'graphic') { this.addGraphic(id, target); return; }
    if (kind === 'scene') { this.addScene(id, target); return; }
    const channel = target.clip ? null : this.ctx.channel();
    if (channel && (kind === 'sound' || kind === 'sound-preset')) {
      this.store.update(p => { const c = channelOf(p, channel); if (c) c.audio = kind === 'sound' ? [...c.audio, makeAudioEffect(id)] : effectsOfPreset(AUDIO_PRESETS.find(x => x.id === id)!); });
      return;
    }
    const clip = this.clipFor(target, kind);
    if (!clip) { toast(tr('Selecione um clipe na linha do tempo primeiro.')); return; }
    const change = this.changes[kind](id);
    // Com vários selecionados, todos os que aceitam recebem.
    const group = this.ctx.group(), many = group.size > 1 && !target.clip && group.has(clip.id) ? [...group].filter(x => this.accepts(kind, x)) : [clip.id];
    this.store.update(p => { for (const x of many) { const found = findClip(p, x)!; change(activeSide(found.clip), found.clip, p); } });
    if (many.length < 2) this.ctx.select(clip.id);
  }

  private changes: Record<Exclude<ItemKind, 'title' | 'graphic' | 'scene'>, (id: string) => (s: Side, c: Clip, p: Project) => void> = {
    effect: id => s => { s.effects.push({ type: id, on: true, values: defaultValues(effectById(id)!) }); },
    look: id => s => { s.nodes.push(nodeFromLook(LOOKS.find(l => l.id === id)!)); },
    sound: id => s => { s.audio.push(makeAudioEffect(id)); },
    'sound-preset': id => s => { s.audio = effectsOfPreset(AUDIO_PRESETS.find(x => x.id === id)!); },
    transition: id => (_, c) => { c.transition = { type: id, duration: c.transition?.duration ?? TRANSITION }; },
  };

  private accepts(kind: ItemKind, id: string) {
    const p = this.store.project, { clip, track } = findClip(p, id)!;
    return kind.startsWith('sound') ? !!mediaOf(p, activeSide(clip))?.hasAudio : kind === 'transition' || track.kind !== 'audio';
  }

  /** Clipe que recebe o item: o solto embaixo do mouse, o selecionado, ou o que está no cursor. */
  private clipFor({ clip }: Target, kind: ItemKind): Clip | null {
    const p = this.store.project;
    const fits = (c: Clip | null | undefined) => c && this.accepts(kind, c.id) ? c : null;
    if (clip) return fits(findClip(p, clip)?.clip);
    const tracks = [mainTrack(p), ...p.tracks];
    const here = fits(findClip(p, this.ctx.selected())?.clip) ?? tracks.map(t => fits(clipAt(t.clips, this.ctx.time()))).find(Boolean) ?? null;
    if (kind !== 'transition' || !here) return here;
    // Uma transição é a entrada de um clipe. Com o primeiro selecionado, a pessoa quer a passagem para o próximo.
    const { clips } = findClip(p, here.id)!.track, next = clips[clips.indexOf(here) + 1];
    const nearEnd = this.ctx.selected() === here.id ? here.start === 0 : this.ctx.time() - here.start > (clipEnd(here) - here.start) / 2;
    return nearEnd && next && Math.abs(next.start - clipEnd(here)) < 0.05 ? next : here;
  }

  private put(clip: Clip, { time, track }: Target) {
    this.store.update(p => {
      const wanted = p.tracks.find(t => t.id === track && t.kind !== 'audio');
      const at = time ?? this.ctx.time();
      const free = p.tracks.find(t => t.kind === 'video' && !t.clips.some(c => c.start < at + activeSide(clip).duration && clipEnd(c) > at));
      edit.insertClip(p, (wanted ?? free ?? edit.addTrack(p, 'video')).id, clip, at);
    });
    this.ctx.select(clip.id);
  }

  /** Efeito que vale só em volta de um corte, numa camada de ajuste curta. */
  addFlash(id: string, time: number, duration: number) {
    const side = makeSide(null, { adjust: true, duration, effects: [{ type: id, on: true, values: defaultValues(effectById(id)!) }] });
    this.put(makeClip(side), { time: Math.max(0, time - duration / 2) });
  }

  /** Camada por cima da edição, a partir do cursor. */
  addLayer(side: Side) { this.put(makeClip(side), {}); }

  addTitle(id: string, target: Target = {}, text?: string) {
    const title = TITLES.find(t => t.id === id)!;
    const side = sideOfTitle(title, text ?? tr(title.text));
    this.put(makeClip({ ...side, duration: title.over.duration ?? TITLE_DURATION }), target);
  }

  addGraphic(id: string, target: Target = {}) {
    const graphic = graphicById(id)!, side = sideOfGraphic(graphic, tr(graphic.text));
    this.put(makeClip({ ...side, duration: graphic.over.duration ?? SCENE_DURATION }), target);
  }

  /** Cenas com telas recebem as fotos e os vídeos do projeto; sem nenhum, a tela fica lisa até a pessoa escolher. */
  addScene(id: string, target: Target = {}) {
    const p = this.store.project, base = sceneById(id)!.make();
    const pictures = p.media.filter(m => m.kind === 'image' || m.kind === 'video').map(m => m.id);
    const chosen = mediaOf(p, activeSide(findClip(p, this.ctx.selected())?.clip ?? makeClip(makeSide(null))));
    const first = chosen && pictures.includes(chosen.id) ? [chosen.id] : [];
    const scene = fillScene(base, [...new Set([...first, ...pictures])].slice(0, 12));
    const empty = mediaOfScene(base).includes(SLOT) && !pictures.length;
    this.put(makeClip(makeSide(null, { scene, duration: SCENE_DURATION })), target);
    if (empty) toast(tr('Importe fotos ou vídeos e escolha-os no painel da cena.'));
  }
}
export const isItemKind = (v: string): v is ItemKind => ['effect', 'transition', 'look', 'title', 'graphic', 'scene', 'sound', 'sound-preset'].includes(v);
