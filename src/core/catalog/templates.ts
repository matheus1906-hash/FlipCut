// Projetos prontos: um roteiro que monta trilhas, textos, sons e movimentos em volta das mídias que receber.
import { activeSide, clipEnd, mainTrack, makeClip, makeSide, newProject } from '../project';
import type { Scene3D } from '../scene';
import type { Clip, Effect, Keyframe, Media, Project, Side, Track } from '../types';
import { AUDIO_PRESETS, effectsOfPreset } from './audio-presets';
import { defaultValues, effectById } from './effects';
import { LOOKS, nodeFromLook } from './looks';
import { fillScene, sceneById } from './scenes';
import { TITLES, sideOfTitle } from './titles';
import { addTrack } from '../edit';

export type TemplateCategory = 'Redes sociais' | 'Empresa e produto' | 'Momentos' | 'Cinema' | 'Aberturas' | '3D' | 'Aprendizado';
export interface Template {
  id: string; label: string; category: TemplateCategory; size: [number, number]; fps: number;
  /** Vídeos de exemplo usados quando a pessoa não traz os dela, e sons que acompanham sempre. */
  clips: string[]; sounds: string[];
  build(k: Kit): void;
}

const WIDE: [number, number] = [1920, 1080], TALL: [number, number] = [1080, 1920], SQUARE: [number, number] = [1080, 1080];
const key = (t: number, v: number, ease: Keyframe['ease'] = 'linear'): Keyframe => ({ t, v, ease });
const fx = (id: string, ...values: number[]): Effect => ({ type: id, on: true, values: defaultValues(effectById(id)!).map((v, i) => values[i] ?? v) });
const look = (id: string) => [nodeFromLook(LOOKS.find(l => l.id === id)!)];
/** Aproximação lenta: dá vida a um plano parado. */
const push = (duration: number, from = 1, to = 1.12) => ({ scale: [key(0, from), key(duration, to)] });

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
  /** Baixa o som original dos vídeos para a música aparecer. */
  quiet(volume = 0) { for (const c of mainTrack(this.p).clips) activeSide(c).volume = volume; }
  master(preset: string) { this.p.master.audio = effectsOfPreset(AUDIO_PRESETS.find(x => x.id === preset)!); }
}

const t = (category: TemplateCategory, id: string, label: string, size: [number, number], clips: string[], sounds: string[], build: Template['build'], fps = 30): Template =>
  ({ id, label, category, size, fps, clips, sounds, build });
const ALL = ['borboleta', 'coelho', 'floresta', 'deserto'];

export const TEMPLATES: Template[] = [
  t('Redes sociais', 'short-cuts', 'Cortes rápidos', TALL, ALL, ['musica-animada', 'passagem-rapida'], k => {
    ['zoom-blur', 'whip', 'zoom-spin', 'rgb', 'slide-blur', 'zoom-bounce', 'flash', 'whip'].forEach((x, i) => { k.main(i, 1, { ...(i % 2 ? { effects: [fx('zoom-beat')] } : {}), scale: 1 }, i ? [x, 0.3] : undefined); if (i) k.sound('passagem-rapida', i - 0.15, 0.5); });
    k.title('hook', 'ESPERA ATÉ O FIM', 0.2, 2.6); k.title('shake', 'SÉRIO?!', 4, 1.5); k.title('follow', 'Siga para mais', 6, 2);
    k.quiet(); k.music('musica-animada'); k.master('master-web');
  }),
  t('Redes sociais', 'short-top3', 'Lista dos três melhores', TALL, ['borboleta', 'coelho', 'floresta'], ['musica-animada', 'estouro', 'acerto'], k => {
    k.main(0, 1.6, { effects: [fx('blur-frame')] });
    [3, 2, 1].forEach((n, i) => { const at = k.end; k.main(i, 2.4, { keys: push(2.4) }, ['push', 0.4]); k.title('number', String(n), at + 0.2, 1, { y: -0.2 }); k.title('subtitle', 'Escreva aqui o motivo', at + 0.8, 1.6, { y: 0.3 }); k.sound(n === 1 ? 'acerto' : 'estouro', at + 0.2); });
    k.title('hook', 'OS 3 MELHORES', 0, 1.6, { y: 0 }); k.quiet(); k.music('musica-animada', 0.5); k.master('master-web');
  }),
  t('Redes sociais', 'short-beforeafter', 'Antes e depois', TALL, ['floresta'], ['musica-calma', 'passagem'], k => {
    k.main(0, 2.5, { nodes: look('faded') }); k.main(0, 2.5, { nodes: look('teal-orange') }, ['wipe-soft', 0.8]);
    k.title('subtitle', 'Antes', 0, 2.4, { y: 0.35 }); k.title('subtitle', 'Depois', 2.7, 2.3, { y: 0.35, textColor: '#ffd23f' }); k.sound('passagem', 2.3); k.quiet(); k.music('musica-calma');
  }),
  t('Redes sociais', 'short-split', 'Reação em tela dividida', TALL, ['coelho', 'borboleta'], ['musica-animada'], k => {
    k.main(0, 5, { fillBlur: false, scale: 1.78, y: -0.25, mask: { shape: 'rect', x: 0.5, y: 0.25, width: 1, height: 0.5, rotation: 0, feather: 0, invert: false } });
    k.over(1, 0, 5, { scale: 1.78, y: 0.25, volume: 0, mask: { shape: 'rect', x: 0.5, y: 0.75, width: 1, height: 0.5, rotation: 0, feather: 0, invert: false } });
    k.title('hook', 'MINHA REAÇÃO', 0.2, 3, { y: 0 }); k.quiet(0.5); k.music('musica-animada', 0.3);
  }),
  t('Redes sociais', 'square-quote', 'Frase com fundo em movimento', SQUARE, ['deserto'], ['musica-calma'], k => {
    k.main(0, 3.4, { nodes: look('golden'), blur: 0.08, effects: [fx('vignette-soft'), fx('dust')], keys: push(3.4) }); k.title('quote', '“O melhor corte\né o que ninguém vê.”', 0.3, 3); k.quiet(); k.music('musica-calma');
  }),
  t('Redes sociais', 'short-photo', 'Álbum de fotos animado', TALL, ALL, ['musica-calma', 'camera'], k => {
    for (let i = 0; i < 5; i++) { k.main(i, 1.8, { effects: [fx('polaroid')], keys: { scale: [key(0, 0.8, 'smooth'), key(0.4, 1)], rotation: [key(0, i % 2 ? 8 : -8, 'smooth'), key(0.5, i % 2 ? 2 : -2)] } }, i ? ['fall', 0.4] : undefined); k.sound('camera', i * 1.8, 0.4); }
    k.quiet(); k.music('musica-calma');
  }),

  t('Empresa e produto', 'product-launch', 'Lançamento de produto', WIDE, ['borboleta', 'deserto'], ['musica-animada', 'impacto', 'passagem'], k => {
    k.scene('product-podium', 3.5); k.scene('product-phone', 3.5, undefined, {}, ['zoom-in', 0.6]); k.main(1, 3, { nodes: look('blockbuster'), keys: push(3) }, ['dip-white', 0.5]); k.scene('title-chrome', 3, 'DISPONÍVEL HOJE', {}, ['zoom-blur', 0.6]);
    k.title('lower', 'Seu produto\nEscreva aqui o destaque', 0.8, 2.5); k.sound('impacto', 0, 0.7); k.sound('passagem', 3.2, 0.6); k.sound('impacto', 10, 0.8); k.quiet(); k.music('musica-animada', 0.5); k.master('master-web');
  }),
  t('Empresa e produto', 'app-demo', 'Apresentação de aplicativo', WIDE, ALL, ['musica-animada', 'clique'], k => {
    k.scene('product-phones', 4); k.scene('product-laptop', 4, undefined, {}, ['slide-blur', 0.6]); k.scene('media-screen', 4, undefined, {}, ['slide-blur', 0.6]);
    ['Tudo num só lugar', 'No computador', 'Do seu jeito'].forEach((x, i) => { k.title('subtitle', x, i * 4 + 0.6, 3); k.sound('clique', i * 4 + 0.6); }); k.music('musica-animada', 0.5);
  }),
  t('Empresa e produto', 'sale', 'Oferta relâmpago', SQUARE, ['coelho'], ['musica-animada', 'sino'], k => {
    k.scene('product-sale', 2.5); k.main(0, 2.5, { effects: [fx('zoom-beat')] }, ['burst', 0.5]); k.title('price', 'R$ 49', 2.8, 2.2); k.title('subtitle', 'Só hoje', 3.2, 1.8); k.sound('sino', 2.8, 0.6); k.quiet(); k.music('musica-animada');
  }),
  t('Empresa e produto', 'company', 'Vídeo institucional', WIDE, ALL, ['orquestra'], k => {
    ALL.forEach((_, i) => k.main(i, 3.2, { nodes: look('clean'), keys: push(3.2, 1, 1.08) }, i ? ['dissolve-film', 0.8] : undefined));
    k.title('chapter', 'Nossa história', 0.5, 2.4); k.title('lower', 'Ana Souza\nDiretora', 3.6, 2.6); k.title('lower-right', 'São Paulo\nDesde 2010', 6.8, 2.5); k.title('thanks', 'Sua marca', 10, 2.8); k.quiet(); k.music('orquestra'); k.master('master-web');
  }),
  t('Empresa e produto', 'realestate', 'Imóvel à venda', WIDE, ['deserto', 'coelho', 'floresta'], ['musica-calma'], k => {
    [0, 1, 2].forEach(i => k.main(i, 3.4, { nodes: look('golden'), keys: { x: [key(0, -0.04), key(3.4, 0.04)], scale: [key(0, 1.1), key(3.4, 1.1)] } }, i ? ['push', 0.7] : undefined));
    k.title('place', 'Rua das Flores, 120', 0.4, 2.8); k.title('lower', '3 quartos\n120 m²', 3.8, 2.6); k.title('price', 'R$ 650 mil', 7.2, 2.6, { scale: 1 }); k.quiet(); k.music('musica-calma');
  }),

  t('Momentos', 'travel', 'Diário de viagem', WIDE, ['deserto', 'floresta', 'coelho', 'borboleta'], ['musica-animada', 'passagem'], k => {
    ['', 'whip', 'zoom-in', 'light-leak'].forEach((x, i) => { k.main(i, 3, { nodes: look(i ? 'teal-orange' : 'desert'), keys: push(3) }, x ? [x, 0.5] : undefined); if (i) k.sound('passagem', i * 3 - 0.4, 0.4); });
    k.title('cinema', 'A VIAGEM', 0.3, 2.6); k.title('place', 'Dia 1', 3.4, 2.2); k.title('place', 'Dia 2', 6.4, 2.2); k.adjust(0, 11.8, { effects: [fx('letterbox')] }); k.quiet(0.15); k.music('musica-animada', 0.55); k.master('master-web');
  }),
  t('Momentos', 'wedding', 'Casamento', WIDE, ALL, ['orquestra', 'brilho'], k => {
    ALL.forEach((_, i) => k.main(i, 3.4, { nodes: look('rose'), speed: 0.8, effects: [fx('halation')], keys: push(3.4, 1.02, 1.1) }, i ? ['dissolve', 1] : ['dip-white', 0.8]));
    k.title('gold', 'Ana e João', 0.4, 2.8); k.title('chapter', 'Para sempre', 10, 3); k.sound('brilho', 0.4, 0.4); k.quiet(); k.music('orquestra');
  }),
  t('Momentos', 'birthday', 'Aniversário', WIDE, ['borboleta', 'coelho'], ['musica-animada', 'brilho'], k => {
    k.scene('title-toon', 3, 'PARABÉNS'); k.main(0, 3, { effects: [fx('confetti')] }, ['circle-open', 0.6]); k.main(1, 3, { effects: [fx('confetti')], keys: push(3) }, ['star', 0.6]); k.scene('media-carousel', 4, undefined, {}, ['swap-3d', 0.7]);
    k.sound('brilho', 0.2, 0.6); k.quiet(); k.music('musica-animada');
  }),
  t('Momentos', 'memories', 'Lembranças em filme antigo', WIDE, ALL, ['musica-calma'], k => {
    ALL.forEach((_, i) => k.main(i, 2.8, { nodes: look('sepia'), effects: [fx('old-film')] }, i ? ['film-roll', 0.5] : undefined)); k.title('quote', 'Um dia de verão', 0.4, 2.2); k.quiet(); k.music('musica-calma'); k.p.master.audio = effectsOfPreset(AUDIO_PRESETS.find(x => x.id === 'dev-vinyl')!);
  }),

  t('Cinema', 'trailer', 'Trailer', WIDE, ALL, ['musica-tensa', 'impacto', 'suspense'], k => {
    ALL.forEach((_, i) => { k.main(i, 2.4, { nodes: look('blockbuster'), keys: push(2.4, 1.02, 1.1) }, i ? ['dip-black', 0.6] : undefined); k.sound('impacto', i * 2.4, 0.7); });
    k.scene('title-gold', 3.5, 'EM BREVE', {}, ['flash', 0.5]); k.title('cinema', 'NESTE VERÃO', 1.2, 1.4, { scale: 0.7 }); k.title('cinema', 'UMA HISTÓRIA', 6, 1.4, { scale: 0.7 }); k.sound('suspense', 6.6, 0.7); k.sound('impacto', 9.6, 1);
    k.adjust(0, 9.6, { effects: [fx('letterbox')] }); k.quiet(); k.music('musica-tensa', 0.7); k.master('master-cinema');
  }, 24),
  t('Cinema', 'horror', 'Suspense', WIDE, ['floresta', 'coelho'], ['musica-tensa', 'coracao', 'suspense'], k => {
    k.main(0, 4, { nodes: look('horror'), effects: [fx('fog'), fx('grain')], keys: push(4, 1, 1.2) }); k.main(1, 3, { nodes: look('horror'), effects: [fx('grain'), fx('jitter')] }, ['static', 0.4]);
    [0.5, 1.6, 2.6, 3.4].forEach(at => k.sound('coracao', at, 0.8)); k.title('glitch', 'NÃO OLHE', 4.4, 2); k.sound('suspense', 1, 0.6); k.quiet(); k.music('musica-tensa');
  }, 24),
  t('Cinema', 'space-crawl', 'Texto subindo no espaço', WIDE, ['deserto'], ['orquestra'], k => {
    k.scene('back-stars', 8); k.title('crawl', 'Há muito tempo,\nnuma ilha distante,\numa aventura começou.', 0.5, 7.5, { keys: { y: [key(0, 0.75), key(7.5, -0.6)] } }); k.main(0, 3, { nodes: look('desert') }, ['dissolve', 1]); k.quiet(); k.music('orquestra');
  }, 24),
  t('Cinema', 'credits', 'Créditos finais', WIDE, ['coelho'], ['musica-calma'], k => {
    k.scene('back-dust', 9); k.title('credits', 'Direção\nAna Souza\n\nEdição\nVocê\n\nMúsica\nBanda', 0.3, 8.5); k.over(0, 0.5, 5, { scale: 0.35, x: -0.3, volume: 0, effects: [fx('rounded')] }); k.music('musica-calma');
  }, 24),

  t('Aberturas', 'intro-neon', 'Abertura neon', WIDE, ['borboleta'], ['falha', 'impacto', 'musica-animada'], k => { k.scene('title-neon', 4, 'SEU CANAL'); k.main(0, 2.5, { nodes: look('cyber'), effects: [fx('rgb-split')] }, ['glitch', 0.5]); k.sound('falha', 0.1, 0.5); k.sound('impacto', 0.8, 0.8); k.quiet(); k.music('musica-animada', 0.5); }),
  t('Aberturas', 'intro-gold', 'Abertura dourada', WIDE, ['deserto'], ['brilho', 'orquestra'], k => { k.scene('title-gold', 4.5, 'SEU NOME'); k.main(0, 2.5, { nodes: look('golden') }, ['dissolve-film', 1]); k.sound('brilho', 0.3, 0.6); k.quiet(); k.music('orquestra'); }),
  t('Aberturas', 'intro-retro', 'Abertura anos 80', WIDE, ['floresta'], ['musica-animada', 'falha'], k => { k.scene('place-synthwave', 4, undefined, { effects: [fx('scanlines')] }); k.title('neon', 'ANOS 80', 0.4, 3.4); k.main(0, 2.5, { nodes: look('eighties'), effects: [fx('vhs')] }, ['vhs', 0.6]); k.sound('falha', 0.3, 0.4); k.quiet(); k.music('musica-animada'); }),
  t('Aberturas', 'logo-reveal', 'Logo surgindo', WIDE, ['logo-fundo-verde'], ['suspense', 'impacto'], k => {
    k.scene('back-ribbons', 5); k.over(0, 0.6, 4.4, { chroma: { on: true, mode: 'color', color: '#00b140', similarity: 0.4, softness: 0.15, spill: 1, shrink: 0.1, smooth: 0 }, keys: { scale: [key(0, 0.2, 'smooth'), key(0.7, 1.1, 'smooth'), key(1, 1)], opacity: [key(0, 0), key(0.4, 1)] } }); k.sound('suspense', 0, 0.4); k.sound('impacto', 1, 0.8);
  }),

  t('3D', 'gallery-corridor', 'Galeria em 3D', WIDE, ALL, ['musica-calma'], k => { k.scene('media-corridor', 6); k.scene('media-helix', 5, undefined, {}, ['dissolve', 0.8]); k.scene('media-globe', 5, undefined, {}, ['dissolve', 0.8]); k.title('thanks', 'Nossas fotos', 11.2, 3.5); k.music('musica-calma'); }),
  t('3D', 'cube-show', 'Show de cubos', WIDE, ALL, ['musica-animada', 'passagem'], k => { k.scene('media-cube', 4); k.scene('media-wall', 4, undefined, {}, ['cube', 0.7]); k.scene('media-stage', 4, undefined, {}, ['zoom-in', 0.6]); [3.7, 7.7].forEach(x => k.sound('passagem', x, 0.5)); k.music('musica-animada'); }),
  t('3D', 'space-trip', 'Viagem espacial', WIDE, ['deserto'], ['musica-tensa', 'suspense'], k => { k.scene('back-stars', 3); k.scene('place-planet', 5, undefined, {}, ['dissolve', 1]); k.scene('title-space', 4, 'NOVO MUNDO', {}, ['zoom-in', 0.8]); k.main(0, 3, { nodes: look('desert') }, ['dip-white', 0.8]); k.sound('suspense', 5, 0.6); k.quiet(); k.music('musica-tensa'); }),
  t('3D', 'news', 'Telejornal', WIDE, ['coelho', 'deserto'], ['musica-tensa', 'impacto'], k => { k.scene('media-sphere', 3); k.scene('media-screen', 5, undefined, {}, ['swap-3d', 0.6]); k.main(1, 4, {}, ['push', 0.5]); k.title('lower', 'Ao vivo\nAs notícias do dia', 3.6, 4); k.title('lower-right', 'Ana Souza\nRepórter', 8.6, 3); k.sound('impacto', 0, 0.7); k.quiet(); k.music('musica-tensa', 0.45); }),

  t('Aprendizado', 'lesson', 'Aula com câmera no canto', WIDE, ['narracao', 'borboleta'], ['musica-calma'], k => {
    k.main(1, 6, { volume: 0 }); k.over(0, 0, 6, { scale: 0.28, x: 0.34, y: 0.32, effects: [fx('rounded')], audio: effectsOfPreset(AUDIO_PRESETS.find(x => x.id === 'voice-youtube')!) }); k.title('chapter', 'Aula 1', 0.3, 2.2); k.title('subtitle', 'Explique o assunto aqui', 2.8, 3); k.music('musica-calma', 0.15);
  }),
  t('Aprendizado', 'learn-chroma', 'Aprenda: trocar o fundo', WIDE, ['logo-fundo-verde', 'floresta'], [], k => {
    k.main(1, 6, { volume: 0.3 }); k.over(0, 0, 3, {}); k.over(0, 3, 3, { chroma: { on: true, mode: 'color', color: '#00b140', similarity: 0.4, softness: 0.15, spill: 1, shrink: 0.1, smooth: 0 } });
    k.title('subtitle', '1. O vídeo tem fundo verde', 0, 3); k.title('subtitle', '2. Imagem → Remover fundo', 3, 3);
  }),
  t('Aprendizado', 'learn-color', 'Aprenda: tratar a cor', WIDE, ['coelho'], [], k => {
    ['', 'teal-orange', 'golden', 'noir', 'cyber'].forEach((x, i) => { k.main(0, 1.8, { ...(x ? { nodes: look(x) } : {}), in: 0 }); k.title('subtitle', x ? LOOKS.find(l => l.id === x)!.label : 'Original', i * 1.8, 1.7); });
  }),
];
export const templateById = (id: string) => TEMPLATES.find(x => x.id === id)!;
export function buildTemplate(x: Template, pictures: Media[], sounds: Map<string, Media>, say: (text: string) => string = v => v): Project {
  const kit = new Kit(x, pictures, sounds, say);
  x.build(kit);
  kit.p.tracks = kit.p.tracks.filter(track => track.kind === 'main' || track.clips.length || track.name === 'Áudio 1');
  for (const track of kit.p.tracks) track.clips.sort((a, b) => a.start - b.start);
  return kit.p;
}
