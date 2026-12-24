// Peças para montar projetos prontos em volta das mídias que receber.
import { addTrack } from '../edit';
import { activeSide, clipEnd, mainTrack, makeClip, makeSide, newProject } from '../project';
import type { Scene3D } from '../scene';
import type { Clip, ColorNode, Effect, Keyframe, Media, Project, Side, Track } from '../types';
import { AUDIO_PRESETS, effectsOfPreset } from './audio-presets';
import { defaultValues, effectById } from './effects';
import { LOOKS, nodeFromLook } from './looks';
import { fillScene, sceneById } from './scenes';
import { TITLES, sideOfTitle } from './titles';

export type TemplateCategory = 'Redes sociais' | 'Empresa e produto' | 'Momentos' | 'Cinema' | 'Aberturas' | '3D' | 'Aprendizado'
  | 'Em alta' | 'Fala e legenda' | 'Ensinar e comparar' | 'Vender' | 'História' | 'Fotos' | 'Retrô' | 'Música';
export interface Template {
  id: string; label: string; category: TemplateCategory; size: [number, number]; fps: number;
  /** Assunto, nos modelos que combinam uma técnica com um tema. */
  theme?: string;
  /** Prévia animada dividida entre os modelos da mesma técnica. */
  preview?: string;
  /** Vídeos de exemplo usados quando a pessoa não traz os dela, e sons que acompanham sempre. */
  clips: string[]; sounds: string[];
  build(k: Kit): void;
}

export const WIDE: [number, number] = [1920, 1080], TALL: [number, number] = [1080, 1920], SQUARE: [number, number] = [1080, 1080], FEED: [number, number] = [1080, 1350];
export const key = (t: number, v: number, ease: Keyframe['ease'] = 'linear'): Keyframe => ({ t, v, ease });
export const fx = (id: string, ...values: number[]): Effect => ({ type: id, on: true, values: defaultValues(effectById(id)!).map((v, i) => values[i] ?? v) });
export const look = (id: string): ColorNode[] => [nodeFromLook(LOOKS.find(l => l.id === id)!)];
/** Aproximação lenta: dá vida a um plano parado. */
export const push = (duration: number, from = 1, to = 1.12) => ({ scale: [key(0, from), key(duration, to)] });

/** Peças usadas pelos roteiros. */
export class Kit {
  readonly p: Project;
  constructor(t: Pick<Template, 'label' | 'size' | 'fps'>, private pictures: Media[], private sounds: Map<string, Media>, private say: (text: string) => string) {
    this.p = { ...newProject(), name: say(t.label), width: t.size[0], height: t.size[1], fps: t.fps };
    this.p.media = [...new Set([...pictures, ...sounds.values()])];
  }
  /** Mídia da vez; com poucas, elas se repetem. */
  picture(i: number): Media { return this.pictures[i % this.pictures.length]; }
  get end() { return mainTrack(this.p).clips.reduce((e, c) => Math.max(e, clipEnd(c)), 0); }

  private side(i: number, duration: number, over: Partial<Side>): Side {
    const media = this.picture(i);
    // Cada repetição usa outro trecho do mesmo vídeo.
    const turn = Math.floor(i / this.pictures.length), room = Math.max(0, media.duration - duration * (over.speed ?? 1));
    const start = media.kind === 'video' ? Math.min(room, room * ((turn * 0.37 + 0.1) % 1)) : 0;
    const longest = media.kind === 'video' ? (media.duration - start) / (over.speed ?? 1) : Infinity;
    return makeSide(media, { in: start, duration: Math.min(duration, longest), fillBlur: true, ...over });
  }
  private place(track: Track, side: Side, start: number, transition?: [string, number]): Clip {
    const clip = makeClip(side, { start, transition: transition ? { type: transition[0], duration: transition[1] } : null });
    track.clips.push(clip);
    return clip;
  }
  /** Trilha de vídeo livre naquele trecho. */
  private layer(start: number, duration: number) {
    return this.p.tracks.filter(t => t.kind === 'video').reverse().find(t => !t.clips.some(c => c.start < start + duration && clipEnd(c) > start)) ?? addTrack(this.p, 'video');
  }
  main(i: number, duration: number, over: Partial<Side> = {}, transition?: [string, number]) { return this.place(mainTrack(this.p), this.side(i, duration, over), this.end, transition); }
  scene(id: string, duration: number, text?: string, over: Partial<Side> = {}, transition?: [string, number]) {
    return this.place(mainTrack(this.p), makeSide(null, { scene: this.sceneOf(id, text), duration, ...over }), this.end, transition);
  }
  sceneOf(id: string, text?: string): Scene3D { return fillScene(sceneById(id)!.make(), [...new Set(this.pictures.map(m => m.id))].slice(0, 12), text && this.say(text)); }
  over(i: number, start: number, duration: number, over: Partial<Side> = {}) { return this.place(this.layer(start, duration), this.side(i, duration, { fillBlur: false, ...over }), start); }
  adjust(start: number, duration: number, over: Partial<Side>) { return this.place(this.layer(start, duration), makeSide(null, { adjust: true, duration, ...over }), start); }
  title(id: string, text: string, start: number, duration: number, over: Partial<Side> = {}) {
    const side = { ...sideOfTitle(TITLES.find(t => t.id === `title-${id}`)!, this.say(text)), duration, ...over };
    return this.place(this.layer(start, duration), side, start);
  }
  music(id: string, volume = 0.6) {
    const media = this.sounds.get(id);
    if (!media) return;
    const total = this.end, track = this.p.tracks.find(t => t.kind === 'audio')!;
    for (let start = 0; start < total - 0.05; start += media.duration) {
      const duration = Math.min(media.duration, total - start), last = start + duration >= total - 0.05;
      this.place(track, makeSide(media, { duration, volume, fadeIn: start ? 0 : 0.3, fadeOut: last ? Math.min(1.5, duration / 2) : 0 }), start);
    }
  }
  sound(id: string, start: number, volume = 0.8) {
    const media = this.sounds.get(id);
    if (!media) return;
    const free = this.p.tracks.filter(t => t.kind === 'audio').slice(1).find(t => !t.clips.some(c => c.start < start + media.duration && clipEnd(c) > start)) ?? addTrack(this.p, 'audio');
    this.place(free, makeSide(media, { volume }), Math.max(0, start));
  }
  /** Texto com aparência própria, sem depender dos títulos prontos. */
  text(text: string, start: number, duration: number, over: Partial<Side> = {}) { return this.place(this.layer(start, duration), makeSide(null, { text: this.say(text), duration, ...over }), start); }
  /** Imagem deitada em tela em pé cobre a tela toda, como nas redes sociais, em vez de ficar numa faixa. */
  fill() {
    const screen = this.p.width / this.p.height;
    for (const c of mainTrack(this.p).clips) {
      const s = activeSide(c), media = this.p.media.find(m => m.id === s.mediaId), sizes = [s.scale, ...s.keys.scale?.map(k => k.v) ?? []];
      if (!media?.height || !s.fillBlur || s.mask.shape !== 'none' || Math.min(...sizes) < 0.95) continue;
      const grow = Math.min(3.2, media.width / media.height / screen);
      if (grow <= 1.02) continue;
      s.scale *= grow;
      for (const k of s.keys.scale ?? []) k.v *= grow;
    }
  }
  /** Baixa o som original dos vídeos para a música aparecer. */
  quiet(volume = 0) { for (const c of mainTrack(this.p).clips) activeSide(c).volume = volume; }
  master(preset: string) { this.p.master.audio = effectsOfPreset(AUDIO_PRESETS.find(x => x.id === preset)!); }
}
