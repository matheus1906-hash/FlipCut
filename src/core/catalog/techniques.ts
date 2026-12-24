// Técnicas de edição que as pessoas usam de verdade nas redes, no cinema e na TV, cada uma com o seu ritmo e a sua montagem.
// De onde veio cada uma: docs/PESQUISA.md. Uma técnica só aparece com os assuntos em que ela faz sentido.
import type { Side, TextAnimation, TextStyle, Window } from '../types';
import { FEED, SQUARE, TALL, WIDE, fx, key, look, push, type Kit, type Template, type TemplateCategory } from './kit';
import { THEMES, type Mood, type Theme } from './themes';

const [TITLE, HOOK, A, B, C, D, END] = [0, 1, 2, 3, 4, 5, 6];
const BEATS = [A, B, C, D];
const window_ = (shape: Window['shape'], x: number, y: number, width: number, height: number, over: Partial<Window> = {}): Partial<Side> => ({ mask: { shape, x, y, width, height, rotation: 0, feather: 0, invert: false, ...over } });

/** O roteiro de um modelo: a técnica escolhe o quê e quando; o tema dá letra, cor, visual, música e frases. */
class Script {
  constructor(readonly k: Kit, readonly t: Theme, /** Número do tema, para variar detalhes sem sorteio. */ readonly n: number) {}
  get end() { return this.k.end; }
  /** Um da lista, conforme o tema. */
  one<T>(...list: T[]): T { return list[this.n % list.length]; }
  get grade() { return look(this.t.looks[0]); }
  get grade2() { return look(this.t.looks[1]); }
  say(word: number | string, start: number, duration: number, scale = 1, y = 0, animation: TextAnimation = 'pop', over: Partial<Side> = {}) {
    const { t } = this;
    return this.k.text(typeof word === 'number' ? t.words[word] : word, start, duration, { textFont: t.font, textColor: t.color, textBack: t.back, textStyle: t.style, textAnimation: animation, scale, y, ...over });
  }
  /** Letra secundária do tema, para textos menores. */
  small(word: number | string, start: number, duration: number, scale = 0.5, y = 0.36, animation: TextAnimation = 'fade', style: TextStyle = 'plain', over: Partial<Side> = {}) {
    return this.say(word, start, duration, scale, y, animation, { textFont: this.t.second, textStyle: style, ...over });
  }
  finish(volume = 0.6, original = 0) { this.k.quiet(original); this.k.music(this.t.music, volume); this.k.master('master-web'); }
}
type S = Script;

interface Technique { id: string; label: string; category: TemplateCategory; size: [number, number]; moods: Mood[] | 'all'; photos: number; sounds: string[]; fps?: number; build(s: S): void }
const q = (category: TemplateCategory, id: string, label: string, size: [number, number], moods: Technique['moods'], photos: number, sounds: string, build: Technique['build'], fps?: number): Technique =>
  ({ id, label, category, size, moods, photos, sounds: sounds ? sounds.split(' ') : [], build, fps });

export const TECHNIQUES: Technique[] = [
  // ---------- Em alta
  q('Em alta', 'velocity', 'Velocity na batida', TALL, ['energia', 'festa'], 4, 'impacto passagem-rapida', s => {
    const { k } = s;
    for (let i = 0; i < 4; i++) {
      const at = k.end;
      k.main(i, 0.9, { nodes: s.grade, speed: 0.5, effects: [fx('drift')] }, i ? ['flash', 0.15] : undefined);
      k.main(i, 0.35, { nodes: s.grade, speed: 3, effects: [fx('blur-zoom')] }); k.main(i, 0.6, { nodes: s.grade2, speed: 0.4, effects: [fx('impact')], keys: { scale: [key(0, 1.35, 'smooth'), key(0.6, 1.05)] } });
      if (i) k.sound('passagem-rapida', at - 0.1, 0.4); k.sound('impacto', at + 1.25, 0.6);
    }
    s.say(TITLE, 1.25, 1.2, 1.5, 0, 'slam'); s.say(D, 5, 1.6, 1.2, 0, 'slam'); s.finish(0.75);
  }),
  q('Em alta', 'beat-cuts', 'Cortes em cada batida', TALL, ['energia', 'festa', 'pessoas'], 6, 'passagem-rapida', s => {
    const { k } = s, cuts = s.one(['zoom-pop', 'rgb', 'whip'], ['zoom-blur', 'flash', 'spin'], ['slide-blur', 'glitch', 'zoom-bounce']);
    for (let i = 0; i < 14; i++) k.main(i, i % 7 === 6 ? 1 : 0.5, { nodes: i % 2 ? s.grade : s.grade2, effects: i % 4 === 3 ? [fx('zoom-beat')] : [], scale: 1 + (i % 3) * 0.08 }, i && i % 2 === 0 ? [cuts[i / 2 % 3], 0.18] : undefined);
    BEATS.forEach((w, i) => s.say(w, i * 2, 0.95, 1.1, s.one(-0.28, 0, 0.28), 'pop')); s.finish(0.8);
  }),
  q('Em alta', 'impact-slow', 'Impacto em câmera lenta', TALL, ['energia', 'historia'], 3, 'suspense impacto coracao', s => {
    const { k } = s;
    k.main(0, 1.6, { nodes: s.grade, keys: push(1.6, 1, 1.25) }); k.main(1, 0.4, { nodes: s.grade, speed: 2.5 });
    const hit = k.end; k.main(1, 2.8, { nodes: s.grade2, speed: 0.3, effects: [fx('impact'), fx('aberration')], keys: { scale: [key(0, 1.5, 'smooth'), key(0.5, 1.12), key(2.8, 1.2)] } }, ['dip-white', 0.12]);
    k.main(2, 2.2, { nodes: s.grade, effects: [fx(s.t.effect)] }, ['flash', 0.2]);
    s.small(HOOK, 0.1, 1.4, 0.6, 0.3, 'words', 'outline'); s.say(D, hit, 2.2, 1.6, 0, 'slam'); s.say(END, hit + 2.9, 1.9, 0.7, 0.3, 'rise'); k.sound('suspense', 0, 0.5); k.sound('impacto', hit, 0.9); k.sound('coracao', hit + 0.4, 0.5); s.finish(0.4);
  }),
  q('Em alta', 'glow-up', 'Transformação com virada', TALL, ['pessoas', 'produto', 'lugar'], 2, 'descida impacto brilho', s => {
    const { k } = s;
    k.main(0, 2.4, { nodes: look('faded'), effects: [fx('grain')], keys: push(2.4, 1.1, 1) }); const turn = k.end;
    k.main(1, 1.4, { nodes: s.grade, effects: [fx('glow')], keys: { scale: [key(0, 1.6, 'smooth'), key(0.35, 1)] } }, [s.one('flash', 'zoom-rgb', 'glass-break'), 0.35]); k.main(1, 2.6, { nodes: s.grade, effects: [fx(s.t.effect)], scale: 1.3, keys: { y: [key(0, 0.12), key(2.6, -0.12)] } }, ['zoom-pop', 0.25]);
    s.small('Antes', 0.2, 1.9, 0.6, -0.34, 'fade', 'box'); s.small('Depois', turn + 0.2, 2.5, 0.6, -0.34, 'spring', 'box'); s.say(TITLE, turn + 1.5, 2.3, 1, 0.3, 'spring'); k.sound('descida', turn - 0.9, 0.5); k.sound('impacto', turn, 0.8); k.sound('brilho', turn + 0.1, 0.5); s.finish(0.55);
  }),
  q('Em alta', 'snap-change', 'Troca no estalo', TALL, ['pessoas', 'produto'], 4, 'estouro', s => {
    const { k } = s;
    BEATS.forEach((w, i) => { const at = k.end; k.main(i, 1.5, { nodes: s.grade, keys: { scale: [key(0, 1.18, 'smooth'), key(0.2, 1), key(1.5, 1.05)] } }, i ? [s.one('flash', 'whip-up', 'spin'), 0.15] : undefined); s.say(w, at + 0.1, 1.3, 0.75, 0.32, 'spring', { textStyle: 'tape', textFont: s.t.second }); if (i) k.sound('estouro', at - 0.04, 0.8); });
    s.say(END, k.end - 1.2, 1.2, 0.7, -0.3, 'pop'); s.finish();
  }),
  q('Em alta', 'pov', 'POV', TALL, ['pessoas', 'lugar', 'noite', 'historia'], 2, 'vento', s => {
    const { k } = s;
    k.main(0, 3.4, { nodes: s.grade, effects: [fx('shake', 0.25)], scale: 1.12 }); k.main(1, 3.2, { nodes: s.grade, effects: [fx('shake', 0.25)], scale: 1.12 }, ['eye', 0.5]);
    s.small('POV:', 0, 6.4, 0.55, -0.34, 'none', 'box', { x: 0 }); s.small(HOOK, 0.2, 3, 0.6, -0.26, 'type', 'box'); s.small(C, 3.7, 2.7, 0.6, -0.26, 'type', 'box'); k.sound('vento', 0, 0.3); k.quiet(0.6); k.music(s.t.music, 0.35);
  }),
  q('Em alta', 'loading', 'Carregando', TALL, ['pessoas', 'produto', 'informa', 'festa'], 4, 'tecla acerto', s => {
    const { k } = s;
    ['25%', '50%', '75%', '100%'].forEach((x, i) => {
      const at = k.end; k.main(i, 1.5, { nodes: s.grade, effects: i < 3 ? [fx('pixelate', 0.35 - i * 0.12)] : [fx('glow')] }, i ? ['pixels', 0.25] : undefined); s.small(x, at, 1.45, 0.9, 0.2, 'none', 'outline', { textFont: 'mono' }); s.small('█'.repeat((i + 1) * 3) + '░'.repeat((3 - i) * 3), at, 1.45, 0.42, 0.28, 'none', 'plain', { textFont: 'mono' });
      s.small(BEATS[i], at + 0.1, 1.3, 0.6, -0.32, 'fade', 'box'); k.sound(i < 3 ? 'tecla' : 'acerto', at, 0.6);
    });
    k.main(0, 2, { nodes: s.grade, effects: [fx(s.t.effect)] }, ['flash', 0.3]); s.say(TITLE, 6.1, 1.8, 1.2, 0, 'slam'); s.finish(0.5);
  }),
  q('Em alta', 'countdown', 'Contagem regressiva', TALL, ['energia', 'festa', 'produto', 'noite'], 5, 'tecla impacto suspense', s => {
    const { k } = s;
    ['5', '4', '3', '2', '1'].forEach((x, i) => { const at = k.end; k.main(i, 0.9, { nodes: i % 2 ? s.grade : s.grade2, effects: [fx('blur-spin', 0.1)] }, i ? ['clock', 0.3] : undefined); s.say(x, at, 0.88, 3, 0, 'slam', { textStyle: 'outline' }); k.sound('tecla', at, 0.7); });
    const at = k.end; k.main(0, 3, { nodes: s.grade, effects: [fx(s.t.effect), fx('glow')], keys: push(3) }, ['burst', 0.4]); s.say(TITLE, at + 0.1, 2.7, 1.5, -0.05, 'spring'); s.small(END, at + 0.7, 2.1, 0.55, 0.2); k.sound('suspense', 0, 0.4); k.sound('impacto', at, 0.9); s.finish(0.5);
  }),
  q('Em alta', 'endless-zoom', 'Zoom que atravessa tudo', TALL, ['lugar', 'energia', 'noite'], 5, 'passagem', s => {
    const { k } = s;
    for (let i = 0; i < 6; i++) { k.main(i, 1.25, { nodes: s.grade, keys: { scale: [key(0, 1, 'smooth'), key(1.25, 2.6)] } }, i ? ['zoom-in', 0.45] : undefined); if (i) k.sound('passagem', i * 1.25 - 0.35, 0.35); }
    s.small(HOOK, 0.1, 1.9, 0.62, 0, 'words', 'outline'); s.say(TITLE, 5.1, 2.3, 1.3, 0, 'slam'); s.finish();
  }),
  q('Em alta', 'swipe', 'Deslize o dedo', TALL, ['pessoas', 'produto', 'lugar', 'calma'], 5, 'passagem', s => {
    const { k } = s;
    for (let i = 0; i < 5; i++) { const at = k.end; k.main(i, 1.7, { nodes: s.grade, scale: 0.86, effects: [fx('rounded')] }, i ? ['push-left', 0.35] : undefined); s.small(`${i + 1}/5`, at + 0.1, 1.5, 0.36, -0.42, 'none', 'box'); if (i) k.sound('passagem', at - 0.1, 0.35); }
    s.small('Deslize →', 0.3, 1.5, 0.55, 0.38, 'slide', 'tape'); [A, B, C, D].forEach((w, i) => s.small(w, 1.9 + i * 1.7, 1.4, 0.55, 0.38, 'rise', 'tape')); s.finish(0.5);
  }),
  q('Em alta', 'phonk', 'Edit sombrio com grave', TALL, ['energia', 'noite'], 5, 'impacto falha', s => {
    const { k } = s;
    k.main(0, 1.8, { nodes: look('noir'), keys: push(1.8, 1.3, 1) }); s.say(TITLE, 0.3, 1.4, 1, 0, 'flicker', { textStyle: 'plain', textFont: 'epic', textColor: '#ffffff' });
    for (let i = 0; i < 12; i++) { const at = k.end; k.main(i, i % 4 === 3 ? 0.7 : 0.35, { nodes: i % 3 ? look('drama') : look('noir'), effects: [fx('impact'), ...(i % 2 ? [fx('rgb-split')] : [])], scale: i % 2 ? 1.35 : 1.05 }, i === 0 ? ['flash', 0.12] : undefined); if (i % 4 === 0) k.sound('impacto', at, 0.8); }
    s.say(D, k.end - 1.1, 1, 1.7, 0, 'shake', { textStyle: 'hollow', textColor: '#ffffff' }); k.sound('falha', 1.6, 0.4); k.quiet(); k.music('musica-tensa', 0.8); k.master('master-web');
  }),
  q('Em alta', 'two-screens', 'Duas telas empilhadas', TALL, ['informa', 'energia', 'pessoas'], 2, 'estouro', s => {
    const { k } = s, half = (y: number): Partial<Side> => ({ fillBlur: false, scale: 1.78, y: y - 0.5, ...window_('rect', 0.5, 0.5, 1, 1) });
    k.main(0, 8, { ...half(0.25), nodes: s.grade }); k.over(1, 0, 8, { ...half(0.75), speed: 1.2, volume: 0 }); s.say(HOOK, 0, 2, 0.75, 0, 'spring', { textStyle: 'tape' });
    BEATS.forEach((w, i) => { s.say(w, 2 + i * 1.5, 1.45, 0.8, 0, 'pop', { textStyle: 'karaoke', textFont: 'impact' }); k.sound('estouro', 2 + i * 1.5, 0.35); }); k.quiet(0.8); k.music(s.t.music, 0.25);
  }),
  q('Em alta', 'in-front', 'Comentando na frente da imagem', TALL, ['informa', 'historia', 'pessoas'], 3, 'clique', s => {
    const { k } = s;
    [0, 1, 0].forEach((x, i) => k.main(x, 2.6, { nodes: s.grade, keys: push(2.6, 1.02, 1.14) }, i ? ['push-up', 0.3] : undefined)); k.over(2, 0, 7.8, { scale: 0.62, y: 0.3, x: -0.12, chroma: { on: true, mode: 'color', color: '#00b140', similarity: 0.35, softness: 0.15, spill: 1, shrink: 0.05, smooth: 0 }, effects: [fx('circle-crop')] });
    s.say(HOOK, 0.1, 2.4, 0.7, -0.34, 'spring', { textStyle: 'box' }); [B, C].forEach((w, i) => { s.say(w, 2.7 + i * 2.6, 2.4, 0.7, -0.34, 'pop', { textStyle: 'box' }); k.sound('clique', 2.7 + i * 2.6, 0.6); }); k.quiet(0.2); k.music(s.t.music, 0.25);
  }),
  q('Em alta', 'freeze-name', 'Congela e apresenta', WIDE, ['pessoas', 'energia', 'festa'], 4, 'camera passagem-rapida', s => {
    const { k } = s;
    BEATS.forEach((w, i) => { k.main(i, 1.1, { nodes: s.grade }, i ? ['whip', 0.25] : undefined); const at = k.end; k.main(i, 1.7, { nodes: s.one(look('noir'), look('sepia'), s.grade2), speed: 0.1, effects: [fx('halftone', 0.3)], keys: { scale: [key(0, 1, 'smooth'), key(0.2, 1.22), key(1.7, 1.28)], rotation: [key(0, 0, 'smooth'), key(0.2, i % 2 ? 3 : -3)] } }); s.say(w, at + 0.08, 1.55, 1.05, 0.28, 'slam', { x: i % 2 ? 0.16 : -0.16, rotation: i % 2 ? 4 : -4 }); k.sound('camera', at, 0.8); if (i) k.sound('passagem-rapida', at - 1.3, 0.4); }); s.finish();
  }),
  q('Em alta', 'mirror-world', 'Mundo espelhado', TALL, ['lugar', 'noite', 'festa'], 3, 'passagem', s => {
    const { k } = s;
    ['mirror', 'kaleidoscope', 'corner-mirror', 'reflection'].forEach((x, i) => k.main(i, 1.9, { nodes: s.grade, effects: [fx(x)], keys: { rotation: [key(0, i % 2 ? 6 : -6), key(1.9, 0)], scale: [key(0, 1.2), key(1.9, 1.05)] } }, i ? ['swirl', 0.5] : undefined)); s.say(TITLE, 0.4, 2.8, 1.1, 0, 'turn'); s.small(END, 5.4, 2, 0.6, 0.3); k.sound('passagem', 1.6, 0.4); s.finish();
  }),
  q('Em alta', 'question', 'Isto ou aquilo', TALL, ['pessoas', 'produto', 'festa', 'informa'], 4, 'clique acerto', s => {
    const { k } = s, top = { fillBlur: false, scale: 1.78, y: -0.25, ...window_('rect', 0.5, 0.5, 1, 1) };
    [0, 2].forEach((x, i) => { const at = k.end; k.main(x, 3.2, { ...top, nodes: s.grade }, i ? ['split-h', 0.35] : undefined); k.over(x + 1, at, 3.2, { ...top, y: 0.25, nodes: s.grade2 }); s.say(BEATS[i * 2], at + 0.2, 2.8, 0.7, -0.38, 'drop', { textStyle: 'box' }); s.say(BEATS[i * 2 + 1], at + 0.5, 2.5, 0.7, 0.38, 'rise', { textStyle: 'box' }); s.say('OU', at + 0.3, 2.7, 0.9, 0, 'spring', { textStyle: 'solid', textFont: 'impact' }); k.sound('clique', at + 0.2, 0.6); k.sound('clique', at + 0.5, 0.6); });
    k.sound('acerto', 5.4, 0.5); s.finish(0.5);
  }),

  // ---------- Fala e legenda
  q('Fala e legenda', 'bold-words', 'Palavras gigantes que seguram a atenção', TALL, ['informa', 'energia', 'produto'], 3, 'estouro passagem-rapida', s => {
    const { k } = s;
    for (let i = 0; i < 6; i++) k.main(i % 3, 1.4, { nodes: s.grade, scale: i % 2 ? 1.28 : 1.02 }); // aproxima no corte: a pausa some
    s.say(HOOK, 0, 1.4, 1, 0.16, 'words', { textStyle: 'karaoke', textFont: 'impact', textColor: '#ffffff', textBack: '#000000' });
    BEATS.forEach((w, i) => { s.say(w, 1.4 + i * 1.4, 1.35, 1.15, 0.16, 'pop', { textStyle: 'karaoke', textFont: 'impact', textColor: i % 2 ? '#ffe600' : '#ffffff', textBack: '#000000' }); k.sound(i % 2 ? 'estouro' : 'passagem-rapida', 1.4 + i * 1.4, 0.3); }); s.say(END, 7, 1.4, 0.9, 0.16, 'pop', { textFont: 'impact', textStyle: 'outline' }); k.quiet(1); k.music(s.t.music, 0.18); k.master('master-web');
  }),
  q('Fala e legenda', 'calm-caption', 'Conversa calma com legenda limpa', TALL, ['calma', 'informa', 'pessoas'], 2, '', s => {
    const { k } = s;
    k.main(0, 4, { nodes: look('clean'), keys: push(4, 1, 1.06) }); k.main(1, 4, { nodes: look('clean'), keys: push(4, 1.06, 1) }, ['dissolve', 0.5]); [HOOK, A, B, C].forEach((w, i) => s.say(w, i * 2, 1.95, 0.52, 0.3, 'fade', { textStyle: 'box', textFont: 'sans', textColor: '#16181d', textBack: '#ffffff' })); k.quiet(1); k.music('musica-calma', 0.2); k.master('master-web');
  }),
  q('Fala e legenda', 'deep-caption', 'Legenda com volume', TALL, ['pessoas', 'festa', 'energia', 'produto'], 3, 'estouro', s => {
    const { k } = s;
    [0, 1, 2].forEach(i => k.main(i, 2.4, { nodes: s.grade, keys: push(2.4) }, i ? ['zoom-bounce', 0.4] : undefined)); [HOOK, ...BEATS].forEach((w, i) => { s.say(w, i * 1.44, 1.4, 0.95, 0.12, 'spring', { textStyle: 'solid', rotation: i % 2 ? 2 : -2 }); k.sound('estouro', i * 1.44, 0.25); }); k.quiet(0.8); k.music(s.t.music, 0.3);
  }),
  q('Fala e legenda', 'podcast', 'Corte de podcast', TALL, ['informa', 'historia', 'pessoas'], 2, '', s => {
    const { k } = s, half = { fillBlur: false, scale: 1.78, nodes: look('portrait-film'), ...window_('rect', 0.5, 0.5, 1, 1) };
    k.main(0, 7, { ...half, y: -0.25 }); k.over(1, 0, 7, { ...half, y: 0.25 }); s.small(TITLE, 0, 7, 0.4, -0.45, 'none', 'box'); [HOOK, A, C].forEach((w, i) => s.say(w, i * 2.33, 2.3, 0.7, 0, 'words', { textStyle: 'karaoke', textBack: '#000000', textColor: '#ffffff', textFont: 'sans' })); k.quiet(1); k.music('musica-calma', 0.1); k.master('master-web');
  }),
  q('Fala e legenda', 'interview', 'Entrevista com nome na tela', WIDE, ['informa', 'historia', 'pessoas'], 3, '', s => {
    const { k } = s;
    k.main(0, 3.6, { nodes: look('documentary'), keys: push(3.6, 1, 1.05) }); k.main(1, 2.4, { nodes: look('documentary') }, ['dissolve', 0.4]); k.main(2, 3.4, { nodes: look('documentary'), keys: push(3.4, 1.05, 1) }, ['dissolve', 0.4]);
    k.title('lower', 'Ana Souza\nDiretora', 0.8, 2.6); s.small(HOOK, 3.7, 2.2, 0.5, 0.38, 'fade', 'outline'); s.small(A, 6.2, 3, 0.5, 0.38, 'fade', 'outline'); k.quiet(1); k.music(s.t.music, 0.15); k.master('master-web');
  }),
  q('Fala e legenda', 'chat', 'Conversa no celular', TALL, ['pessoas', 'festa', 'noite', 'historia'], 1, 'estouro tecla', s => {
    const { k } = s; k.main(0, 8.4, { nodes: s.grade2, blur: 0.35, keys: push(8.4) }); s.small('Hoje', 0, 8.4, 0.3, -0.42, 'none', 'plain');
    [HOOK, A, B, C, D, END].forEach((w, i) => { const mine = i % 2; s.say(w, 0.4 + i * 1.25, 8 - i * 1.25, 0.46, -0.3 + i * 0.115, 'spring', { x: mine ? 0.12 : -0.12, textStyle: 'box', textFont: 'sans', textColor: mine ? '#ffffff' : '#15171c', textBack: mine ? '#2b7fff' : '#e9eaee' }); k.sound(mine ? 'tecla' : 'estouro', 0.4 + i * 1.25, 0.5); }); k.quiet(); k.music('musica-calma', 0.25);
  }),
  q('Fala e legenda', 'typed-story', 'História digitada', TALL, ['historia', 'calma', 'noite'], 2, 'tecla', s => {
    const { k } = s;
    k.main(0, 4.5, { nodes: s.grade2, effects: [fx('vignette-soft'), fx('grain')], keys: push(4.5) }); k.main(1, 4.5, { nodes: s.grade2, effects: [fx('vignette-soft'), fx('grain')], keys: push(4.5, 1.12, 1) }, ['dip-black', 0.8]);
    [HOOK, A, B, C].forEach((w, i) => { s.small(w, i * 2.2 + 0.2, 2, 0.62, 0, 'type', 'plain', { textFont: 'mono' }); for (let j = 0; j < 5; j++) k.sound('tecla', i * 2.2 + 0.2 + j * 0.22, 0.2); }); s.finish(0.35);
  }),
  q('Fala e legenda', 'quote-card', 'Frase para guardar', FEED, ['calma', 'historia', 'informa', 'pessoas'], 1, 'brilho', s => {
    const { k } = s; k.main(0, 5.5, { nodes: s.grade, blur: 0.12, effects: [fx(s.t.effect), fx('vignette-soft')], keys: push(5.5) }); s.say('“', 0.2, 5.2, 2.6, -0.24, 'fade', { textFont: 'elegant', textStyle: 'plain' }); s.say(HOOK, 0.5, 4.9, 0.85, 0, 'words', { textFont: 'elegant', textStyle: 'title' }); s.small(END, 2.8, 2.6, 0.38, 0.3); k.sound('brilho', 0.4, 0.3); s.finish(0.5);
  }),

  // ---------- Ensinar e comparar
  q('Ensinar e comparar', 'steps', 'Passo a passo numerado', TALL, ['informa', 'produto', 'calma'], 4, 'clique acerto', s => {
    const { k } = s;
    k.main(0, 1.6, { nodes: s.grade, blur: 0.2 }); s.say(TITLE, 0.1, 1.45, 1, 0, 'spring');
    BEATS.forEach((w, i) => { const at = k.end; k.main(i, 2.1, { nodes: s.grade, keys: push(2.1) }, [s.one('push', 'cover', 'slide'), 0.35]); s.say(String(i + 1), at + 0.15, 1.9, 1.5, -0.32, 'spring', { x: -0.34, textFont: 'impact' }); s.say(w, at + 0.3, 1.75, 0.62, 0.34, 'rise', { textStyle: 'box', textFont: s.t.second }); k.sound('clique', at + 0.15, 0.6); }); k.sound('acerto', k.end - 1.8, 0.5); s.finish(0.45);
  }),
  q('Ensinar e comparar', 'top-five', 'Os cinco melhores', TALL, ['informa', 'lugar', 'energia', 'festa', 'produto'], 5, 'impacto acerto passagem', s => {
    const { k } = s;
    [5, 4, 3, 2, 1].forEach((x, i) => { const at = k.end; k.main(i, x === 1 ? 2.6 : 1.7, { nodes: s.grade, effects: x === 1 ? [fx('glow'), fx('confetti')] : [], keys: push(2.6) }, i ? ['cube', 0.4] : undefined); s.say(`#${x}`, at, x === 1 ? 2.5 : 1.6, 1.7, -0.28, 'slam', { textFont: 'poster' }); s.small([A, B, C, D, TITLE][i], at + 0.3, 1.35, 0.6, 0.34, 'slide', 'tape'); k.sound(x === 1 ? 'acerto' : 'passagem', at, 0.6); }); s.finish(0.55);
  }),
  q('Ensinar e comparar', 'myth', 'Mito ou verdade', TALL, ['informa', 'calma', 'historia'], 3, 'erro acerto suspense', s => {
    const { k } = s;
    [A, B, C].forEach((w, i) => { const at = k.end, truth = (i + s.n) % 2 === 0; k.main(i, 3, { nodes: s.grade, keys: push(3) }, i ? ['flip-h', 0.45] : undefined); s.say(w, at + 0.2, 2.7, 0.75, -0.26, 'pop', { textStyle: 'box' }); s.say(truth ? 'VERDADE' : 'MITO', at + 1.5, 1.4, 1.3, 0.16, 'slam', { textStyle: 'solid', textFont: 'impact', textColor: '#ffffff', textBack: truth ? '#1f8f4e' : '#c62828', rotation: truth ? -5 : 5 }); k.sound(truth ? 'acerto' : 'erro', at + 1.5, 0.7); }); k.sound('suspense', 0, 0.25); s.finish(0.35);
  }),
  q('Ensinar e comparar', 'mistakes', 'Três erros comuns', TALL, ['informa', 'produto', 'pessoas'], 4, 'erro acerto', s => {
    const { k } = s;
    [A, B, C].forEach((w, i) => { const at = k.end; k.main(i, 2.2, { nodes: s.grade, keys: push(2.2) }, i ? ['glitch', 0.3] : undefined); s.say('✕', at + 0.2, 1.9, 2.2, -0.12, 'slam', { textColor: '#ff3b30', textStyle: 'outline', textFont: 'sans' }); s.small(w, at + 0.3, 1.8, 0.65, 0.3, 'shake', 'box'); k.sound('erro', at + 0.2, 0.6); }); const at = k.end;
    k.main(3, 2.6, { nodes: s.grade, effects: [fx('glow')] }, ['circle-open', 0.5]); s.say('✓', at + 0.3, 2.2, 2.4, -0.12, 'spring', { textColor: '#34c759', textStyle: 'outline', textFont: 'sans' }); s.small(D, at + 0.5, 2, 0.65, 0.3, 'rise', 'box'); k.sound('acerto', at + 0.3, 0.7); s.finish(0.4);
  }),
  q('Ensinar e comparar', 'side-by-side', 'Lado a lado', WIDE, ['produto', 'informa', 'lugar'], 2, 'clique', s => {
    const { k } = s, half = { fillBlur: false, scale: 1, ...window_('rect', 0.5, 0.5, 0.5, 1) };
    k.main(0, 6.5, { ...half, x: -0.25, nodes: s.grade }); k.over(1, 0, 6.5, { ...half, x: 0.25, nodes: s.grade2, keys: { x: [key(0, 0.8, 'smooth'), key(0.6, 0.25)] } }); s.say('Opção A', 0.4, 6, 0.6, -0.38, 'drop', { x: -0.25, textStyle: 'box' }); s.say('Opção B', 0.7, 5.7, 0.6, -0.38, 'drop', { x: 0.25, textStyle: 'box' });
    [A, B, C, D].forEach((w, i) => { s.small(w, 1.3 + i * 1.2, 5.1 - i * 1.2, 0.42, 0.08 + (i >> 1) * 0.14, 'rise', 'box', { x: i % 2 ? 0.25 : -0.25 }); k.sound('clique', 1.3 + i * 1.2, 0.5); }); s.finish(0.4);
  }),
  q('Ensinar e comparar', 'essay', 'Vídeo-ensaio com destaque', WIDE, ['informa', 'historia', 'lugar'], 3, 'passagem clique', s => {
    const { k } = s;
    k.main(0, 3, { nodes: look('faded'), scale: 0.72, effects: [fx('torn-paper')], keys: { rotation: [key(0, -3), key(3, -1)] } }); s.say(TITLE, 0.4, 2.5, 0.9, 0, 'slide', { textStyle: 'tape', textColor: '#141414', textBack: '#ffe14d', textFont: 'elegant' });
    k.main(1, 3.2, { nodes: s.grade, keys: { scale: [key(0, 1, 'smooth'), key(1.2, 1), key(1.9, 2)], x: [key(0, 0, 'smooth'), key(1.2, 0), key(1.9, -0.25)] } }, ['wipe-torn', 0.5]); s.small(A, 4.6, 1.5, 0.6, 0.34, 'slide', 'tape', { textColor: '#141414', textBack: '#ffe14d' }); k.main(2, 3.2, { nodes: s.grade2, effects: [fx('halftone', 0.2)], keys: push(3.2) }, ['page-turn', 0.6]); s.small(B, 6.9, 2.3, 0.6, 0.34, 'slide', 'tape', { textColor: '#141414', textBack: '#ffe14d' });
    k.sound('passagem', 2.8, 0.5); k.sound('clique', 4.6, 0.5); s.finish(0.4, 0.3);
  }, 24),
  q('Ensinar e comparar', 'flashcards', 'Cartões de revisão', SQUARE, ['informa', 'calma'], 4, 'passagem acerto', s => {
    const { k } = s;
    BEATS.forEach((w, i) => { const at = k.end; k.main(i, 2.2, { nodes: s.grade, scale: 0.78, blur: 0.25, effects: [fx('rounded')] }, i ? [s.one('flip-h', 'cards', 'flip-v'), 0.5] : undefined); s.small(`${i + 1} / 4`, at, 2.15, 0.36, -0.4, 'none', 'plain'); s.say(w, at + 0.35, 1.75, 0.9, 0, 'flip', { textStyle: 'box' }); k.sound('passagem', at, 0.3); }); k.sound('acerto', k.end - 0.8, 0.5); s.finish(0.4);
  }),
  q('Ensinar e comparar', 'zoom-detail', 'Lupa no detalhe', WIDE, ['produto', 'informa', 'calma'], 2, 'clique', s => {
    const { k } = s; k.main(0, 6.6, { nodes: s.grade, keys: push(6.6, 1, 1.04) });
    [[-0.2, -0.08], [0.2, 0.08]].forEach(([x, y], i) => { const at = 0.8 + i * 2.8; k.over(0, at, 2.6, { nodes: s.grade, scale: 1.9, in: 0, x: -x * 0.9, y: -y * 0.9, effects: [], ...window_('ellipse', 0.5 + x * 0.47, 0.5 + y * 0.47, 0.14, 0.25) }); s.small(BEATS[i], at + 0.2, 2.3, 0.55, 0.34, 'rise', 'box'); k.sound('clique', at, 0.6); }); s.say(TITLE, 0, 0.8, 0.7, -0.36, 'fade'); s.finish(0.4);
  }),

  // ---------- Vender
  q('Vender', 'honest-review', 'Avaliação sincera', TALL, ['produto', 'informa', 'lugar'], 3, 'estouro acerto', s => {
    const { k } = s;
    [0, 1, 2].forEach(i => k.main(i, 2.4, { effects: [fx('shake', 0.12)], keys: push(2.4) })); s.say(HOOK, 0.1, 2.2, 0.7, -0.3, 'pop', { textStyle: 'box' }); ['★', '★★', '★★★', '★★★★', '★★★★★'].forEach((x, i) => { s.say(x, 2.5 + i * 0.35, i === 4 ? 2.6 : 0.36, 0.95, 0.2, i === 4 ? 'spring' : 'none', { textColor: '#ffc400', textStyle: 'outline', textFont: 'sans' }); k.sound('estouro', 2.5 + i * 0.35, 0.4); }); s.small(A, 4.6, 1.2, 0.55, 0.32, 'rise', 'box'); s.small(B, 5.9, 1.2, 0.55, 0.32, 'rise', 'box'); k.sound('acerto', 4, 0.5); k.quiet(0.9); k.music(s.t.music, 0.25);
  }),
  q('Vender', 'price-drop', 'Preço caindo', TALL, ['produto', 'festa', 'lugar'], 2, 'descida sino tecla', s => {
    const { k } = s;
    k.main(0, 2.2, { nodes: s.grade, keys: push(2.2) }); k.main(1, 4.2, { nodes: s.grade, effects: [fx('zoom-beat', 0.2)] }, [s.one('burst', 'star', 'shake'), 0.4]); s.say(TITLE, 0.1, 2, 1.1, -0.28, 'slam');
    [['R$ 199', 2.3], ['R$ 149', 2.8], ['R$ 99', 3.3]].forEach(([x, at], i) => { s.say(x as string, at as number, i === 2 ? 3 : 0.5, i === 2 ? 1.8 : 1.3, 0, i === 2 ? 'slam' : 'drop', { textFont: 'impact', textStyle: 'solid' }); k.sound(i === 2 ? 'sino' : 'tecla', at as number, 0.7); }); s.small(END, 4.2, 2, 0.6, 0.3, 'spring', 'box'); k.sound('descida', 1.7, 0.4); s.finish(0.5);
  }),
  q('Vender', 'three-reasons', 'Três motivos para levar', TALL, ['produto', 'lugar', 'informa', 'calma'], 4, 'clique', s => {
    const { k } = s;
    k.main(0, 2, { nodes: s.grade, effects: [fx('light-sweep')], keys: push(2) }); s.say(HOOK, 0.1, 1.8, 0.8, 0, 'words'); [A, B, C].forEach((w, i) => { const at = k.end; k.main(i + 1, 1.9, { nodes: s.grade, keys: { x: [key(0, i % 2 ? 0.05 : -0.05), key(1.9, 0)], scale: [key(0, 1.12), key(1.9, 1.12)] } }, [i % 2 ? 'slide-blur-left' : 'slide-blur', 0.35]); s.say(w, at + 0.2, 1.6, 1, 0.24, 'slide', { textStyle: 'box' }); k.sound('clique', at + 0.2, 0.5); }); const at = k.end; k.main(0, 2, { nodes: s.grade, blur: 0.2 }, ['dissolve', 0.4]); s.say(END, at + 0.2, 1.7, 1, 0, 'spring'); s.finish(0.5);
  }),
  q('Vender', 'menu', 'Cardápio em movimento', FEED, ['produto', 'calma', 'festa'], 4, 'clique', s => {
    const { k } = s;
    BEATS.forEach((w, i) => { const at = k.end; k.main(i, 2, { nodes: s.grade, keys: push(2, 1.12, 1) }, i ? ['cover-up', 0.4] : undefined); s.say(w, at + 0.2, 1.7, 0.75, 0.24, 'rise'); s.small(['R$ 12', 'R$ 18', 'R$ 25', 'R$ 32'][i], at + 0.4, 1.5, 0.6, 0.36, 'pop', 'box'); }); s.small(TITLE, 0, k.end, 0.42, -0.42, 'none', 'box'); k.sound('clique', 0.2, 0.5); s.finish(0.5);
  }),
  q('Vender', 'house-tour', 'Passeio com aceleração', TALL, ['lugar', 'produto'], 4, 'passagem', s => {
    const { k } = s;
    BEATS.forEach((w, i) => { k.main(i, 0.45, { nodes: s.grade, speed: 3, effects: [fx('blur-directional', 0.3)] }, i ? ['zoom-in', 0.25] : undefined); const at = k.end; k.main(i, 1.9, { nodes: s.grade, speed: 0.8, keys: push(1.9, 1.04, 1.1) }); s.small(w, at + 0.1, 1.7, 0.6, 0.34, 'slide', 'box'); k.sound('passagem', at - 0.5, 0.35); }); s.say(TITLE, 0.2, 1.8, 0.8, -0.34, 'fade'); s.small(END, k.end - 1.8, 1.7, 0.5, -0.34, 'fade', 'box'); s.finish(0.5);
  }),
  q('Vender', 'product-turn', 'Produto girando em 3D', SQUARE, ['produto', 'informa', 'festa'], 2, 'brilho impacto', s => {
    const { k } = s; k.scene(s.one('product-podium', 'product-box', 'product-coin'), 3); k.scene(s.one('product-phone', 'product-laptop', 'product-tv'), 3, undefined, {}, [s.one('swap-3d', 'cylinder', 'cube'), 0.6]); k.main(0, 2.4, { nodes: s.grade, effects: [fx('light-sweep')] }, ['dip-white', 0.4]); s.say(TITLE, 0.3, 2.4, 0.9, -0.34, 'drop'); s.small(A, 3.4, 2.3, 0.6, 0.36, 'rise', 'box'); s.say(END, 6.2, 2, 0.8, 0.3, 'spring'); k.sound('brilho', 0.2, 0.5); k.sound('impacto', 5.8, 0.5); s.finish(0.5);
  }),
  q('Vender', 'invite', 'Convite animado', FEED, ['festa', 'pessoas', 'lugar'], 1, 'brilho sino', s => {
    const { k } = s; k.main(0, 7, { nodes: s.grade, blur: 0.18, effects: [fx(s.t.effect), fx('border')], keys: push(7) }); s.small('Você está convidado', 0.4, 6.4, 0.5, -0.32, 'fade'); s.say(TITLE, 0.9, 5.9, 1.25, -0.1, s.one('spring', 'turn', 'words')); s.small('Sábado, 20h', 2, 4.8, 0.65, 0.12, 'rise', 'box'); s.small('Rua das Flores, 120', 2.6, 4.2, 0.45, 0.24, 'rise'); s.small('Confirme sua presença', 3.4, 3.4, 0.45, 0.38, 'fade', 'tape'); k.sound('brilho', 0.9, 0.5); k.sound('sino', 2, 0.4); s.finish(0.6);
  }),

  // ---------- História
  q('História', 'documentary', 'Documentário sóbrio', WIDE, ['historia', 'lugar', 'informa', 'calma'], 4, '', s => {
    const { k } = s;
    [0, 1, 2, 3].forEach(i => k.main(i, 3.2, { nodes: s.grade2, keys: i % 2 ? push(3.2, 1.1, 1) : push(3.2) }, i ? ['dissolve-film', 0.9] : ['dip-black', 1])); k.adjust(0, k.end, { effects: [fx('letterbox'), fx('grain', 0.2)] }); s.small(TITLE, 0.8, 2.3, 0.9, 0, 'fade', 'title', { textFont: 'elegant' }); [A, B, C].forEach((w, i) => s.small(w, 3.6 + i * 3.2, 2.4, 0.42, 0.32, 'fade', 'plain', { textFont: 'elegant' })); s.finish(0.55, 0.3);
  }, 24),
  q('História', 'archive', 'Imagens de arquivo', WIDE, ['historia', 'pessoas', 'lugar'], 4, 'camera tecla', s => {
    const { k } = s;
    [0, 1, 2, 3].forEach(i => { k.main(i, 2.6, { nodes: look(s.one('sepia', 'silver', 'expired')), effects: [fx('old-film')], scale: 0.9, keys: { rotation: [key(0, i % 2 ? 1.5 : -1.5), key(2.6, 0)] } }, i ? ['film-roll', 0.5] : undefined); k.sound('camera', i * 2.6, 0.4); }); ['1974', '1989', '2003', '2026'].forEach((y, i) => s.small(y, 0.2 + i * 2.6, 2, 0.6, -0.36, 'type', 'plain', { x: -0.34, textFont: 'mono' })); BEATS.forEach((w, i) => s.small(w, 0.7 + i * 2.6, 1.7, 0.42, 0.38, 'fade', 'plain', { textFont: 'elegant' })); s.finish(0.5);
  }, 24),
  q('História', 'trailer', 'Trailer de cinema', WIDE, ['historia', 'energia', 'noite', 'lugar'], 5, 'impacto suspense coracao', s => {
    const { k } = s, card = (word: number, at: number) => { k.scene('back-dust', 1.4, undefined, {}, ['dip-black', 0.3]); s.say(word, at + 0.15, 1.2, 0.9, 0, 'fade', { textFont: 'epic', textStyle: 'title', textColor: '#ffffff' }); k.sound('impacto', at, 0.8); };
    k.main(0, 2, { nodes: s.grade, keys: push(2) }, ['dip-black', 0.8]); card(HOOK, k.end); k.main(1, 1.6, { nodes: s.grade, keys: push(1.6) }, ['dip-black', 0.4]); card(A, k.end); for (let i = 0; i < 6; i++) k.main(i + 1, 0.4, { nodes: s.grade2, scale: 1.1 + (i % 2) * 0.15 }, i ? undefined : ['flash', 0.15]); const at = k.end;
    k.scene(s.one('title-gold', 'title-chrome', 'title-glass'), 3, s.t.words[TITLE], {}, ['dip-black', 0.6]); s.small('EM BREVE', at + 1.4, 1.5, 0.4, 0.34, 'fade', 'plain', { textFont: 'epic' }); k.adjust(0, k.end, { effects: [fx('letterbox')] }); k.sound('suspense', at - 2.2, 0.6); k.sound('impacto', at + 0.3, 1); k.sound('coracao', 2, 0.5); s.finish(0.6);
  }, 24),
  q('História', 'mystery', 'Prévia misteriosa', TALL, ['noite', 'historia'], 3, 'vento coracao falha', s => {
    const { k } = s;
    [0, 1, 2].forEach(i => { k.main(i, 2.1, { nodes: look('neo-noir'), effects: [fx('spotlight'), fx('fog', 0.3)], keys: { opacity: [key(0, 0, 'smooth'), key(0.8, 1), key(1.7, 1), key(2.1, 0)], scale: [key(0, 1.1), key(2.1, 1.25)] } }); s.small([HOOK, B, C][i], i * 2.1 + 0.6, 1.3, 0.55, 0.3, 'flicker', 'plain'); k.sound('coracao', i * 2.1 + 0.3, 0.6); }); const at = k.end; k.main(0, 1.8, { nodes: look('neo-noir'), effects: [fx('glitch')] }, ['static', 0.3]); s.say(TITLE, at + 0.2, 1.5, 1.2, 0, 'flicker', { textFont: 'epic' }); k.sound('falha', at, 0.7); k.sound('vento', 0, 0.4); k.quiet(); k.music('musica-tensa', 0.45);
  }),
  q('História', 'noir', 'Noir com persiana', WIDE, ['noite', 'historia', 'pessoas'], 3, 'chuva', s => {
    const { k } = s; [0, 1, 2].forEach(i => k.main(i, 3, { nodes: look('noir'), effects: [fx('shutter'), fx('grain', 0.3)], keys: push(3, 1.05, 1.15) }, i ? ['luma-dark', 0.9] : undefined)); s.small(HOOK, 0.4, 2.4, 0.55, 0.34, 'type', 'plain', { textFont: 'mono' }); s.small(C, 3.4, 2.4, 0.55, 0.34, 'type', 'plain', { textFont: 'mono' }); s.say(TITLE, 6.4, 2.4, 1, 0, 'fade', { textFont: 'elegant', textStyle: 'title' }); k.sound('chuva', 0, 0.5); k.quiet(); k.music('musica-calma', 0.45);
  }, 24),
  q('História', 'double-exposure', 'Abertura com dupla exposição', WIDE, ['historia', 'lugar', 'noite', 'calma'], 4, '', s => {
    const { k } = s; [0, 1, 2].forEach(i => { const at = k.end; k.main(i, 3, { nodes: look('silver'), keys: push(3) }, i ? ['dissolve-ink', 1] : undefined); k.over(i + 1, at, 2.9, { blend: 'screen', nodes: s.grade, opacity: 0.75, keys: { x: [key(0, i % 2 ? 0.08 : -0.08), key(2.9, 0)], scale: [key(0, 1.3), key(2.9, 1.15)] } }); }); [A, B].forEach((w, i) => s.small(w, 0.6 + i * 3, 2, 0.4, 0.2, 'fade', 'plain', { x: i ? 0.25 : -0.25 })); s.say(TITLE, 6.4, 2.4, 1.15, 0, 'fade', { textFont: 'epic', textStyle: 'title' }); s.finish(0.6);
  }, 24),
  q('História', 'chapters', 'Dividido em capítulos', WIDE, ['historia', 'pessoas', 'lugar', 'informa'], 4, 'passagem', s => {
    const { k } = s; ['I', 'II', 'III', 'IV'].forEach((x, i) => { const at = k.end; k.main(i, 1.3, { nodes: s.grade2, blur: 0.3 }, i ? ['curtain-close', 0.5] : undefined); s.say(x, at + 0.1, 1.15, 1.3, -0.08, 'fade', { textFont: 'epic', textStyle: 'plain' }); s.small(BEATS[i], at + 0.25, 1, 0.5, 0.12); k.main(i, 2.1, { nodes: s.grade, keys: push(2.1) }, ['blur', 0.4]); k.sound('passagem', at, 0.25); }); s.finish(0.55, 0.2);
  }, 24),
  q('História', 'where-when', 'Lugar e hora na tela', WIDE, ['lugar', 'historia', 'noite'], 4, 'tecla', s => {
    const { k } = s; BEATS.forEach((w, i) => { const at = k.end; k.main(i, 2.6, { nodes: s.grade, keys: { x: [key(0, i % 2 ? 0.04 : -0.04), key(2.6, 0)], scale: [key(0, 1.12), key(2.6, 1.12)] } }, i ? [s.one('dip-black', 'light-leak', 'dissolve'), 0.6] : undefined); s.small(w, at + 0.3, 2.1, 0.55, 0.28, 'type', 'plain', { x: -0.26, textFont: 'mono' }); s.small(['06:10', '11:45', '17:30', '23:59'][i], at + 0.6, 1.8, 0.38, 0.36, 'type', 'plain', { x: -0.36, textFont: 'mono' }); for (let j = 0; j < 4; j++) k.sound('tecla', at + 0.3 + j * 0.15, 0.2); }); s.finish(0.5, 0.2);
  }, 24),
  q('História', 'day-with-me', 'Um dia comigo', TALL, ['pessoas', 'calma', 'lugar'], 5, 'clique', s => {
    const { k } = s; ['07:00', '09:30', '13:00', '18:20', '22:45'].forEach((x, i) => { const at = k.end; k.main(i, 1.8, { nodes: s.grade, keys: push(1.8, 1, 1.06) }, i ? ['wipe-soft', 0.4] : undefined); s.say(x, at + 0.1, 1.6, 0.8, -0.36, 'pop', { textFont: 'mono', textStyle: 'box' }); s.small([HOOK, A, B, C, D][i], at + 0.25, 1.45, 0.55, 0.34, 'fade', 'outline'); k.sound('clique', at + 0.1, 0.4); }); s.finish(0.45, 0.3);
  }),
  q('História', 'recap', 'Retrospectiva mês a mês', TALL, ['historia', 'festa', 'pessoas'], 6, 'camera brilho', s => {
    const { k } = s; ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'].forEach((m, i) => { const at = k.end; k.main(i, 0.7, { nodes: i % 2 ? s.grade : s.grade2, scale: 1.05 }, i % 3 === 2 ? ['flash', 0.15] : undefined); s.say(m, at, 0.68, 1.2, 0.32, 'pop', { textFont: 'poster' }); if (i % 2 === 0) k.sound('camera', at, 0.35); }); const at = k.end; k.main(0, 2.6, { nodes: s.grade, effects: [fx(s.t.effect), fx('glow')], keys: push(2.6) }, ['light-leak', 0.5]); s.say(TITLE, at + 0.2, 2.2, 1.2, 0, 'spring'); k.sound('brilho', at, 0.6); s.finish(0.65);
  }),
  q('História', 'hands-only', 'Só as mãos, só o som', TALL, ['calma', 'produto'], 4, 'clique', s => {
    const { k } = s; [0, 1, 2, 3].forEach(i => k.main(i, 2.2, { nodes: look('clean'), effects: [fx('tilt-shift')], scale: 1.4, speed: 0.8, volume: 1.4 }, i ? ['dissolve', 0.3] : undefined)); BEATS.forEach((w, i) => s.small(w, i * 2.2 + 0.4, 1.5, 0.4, 0.4, 'fade', 'plain')); s.say(TITLE, 0.1, 1.6, 0.7, -0.36, 'fade'); k.sound('clique', 0.1, 0.4); k.master('master-web');
  }),

  // ---------- Fotos
  q('Fotos', 'photo-dump', 'Despejo de fotos', TALL, ['pessoas', 'lugar', 'festa', 'calma'], 7, 'camera', s => {
    const { k } = s; k.main(0, 7.2, { nodes: s.grade2, blur: 0.4, keys: push(7.2) }); for (let i = 0; i < 8; i++) { const at = 0.3 + i * 0.62, turn = [-9, 7, -4, 11, -12, 5, -7, 3][(i + s.n) % 8]; k.over(i, at, 7.1 - at, { nodes: s.grade, effects: [fx('polaroid')], x: [-0.14, 0.16, 0.02, -0.18, 0.18, -0.06, 0.1, 0][i], y: [-0.26, -0.18, 0.04, 0.14, 0.24, 0.3, -0.04, 0][i], keys: { scale: [key(0, 1.1, 'smooth'), key(0.18, i === 7 ? 0.72 : 0.5)], rotation: [key(0, turn * 2.2, 'smooth'), key(0.2, turn)], opacity: [key(0, 0), key(0.08, 1)] } }); k.sound('camera', at, 0.45); } s.say(TITLE, 5.4, 1.7, 0.95, 0.38, 'spring'); s.finish(0.55);
  }),
  q('Fotos', 'paper-collage', 'Colagem de papel quadro a quadro', FEED, ['calma', 'produto', 'pessoas', 'informa'], 4, 'passagem tecla', s => {
    const { k } = s, hop = (a: number, b: number) => ({ rotation: Array.from({ length: 14 }, (_, i) => key(i * 0.17, i % 2 ? a : b, 'hold')) });
    [0, 1, 2, 3].forEach(i => { const at = k.end; k.main(i, 2.3, { nodes: s.grade, scale: 0.8, effects: [fx('torn-paper'), fx('jitter')], keys: hop(i % 2 ? 2 : -2, i % 2 ? 0.6 : -0.8) }, i ? ['wipe-torn', 0.4] : undefined); s.small(BEATS[i], at + 0.2, 1.9, 0.75, i % 2 ? -0.34 : 0.34, 'pop', 'tape', { textFont: 'marker', keys: hop(-3, -1.5) }); k.sound('passagem', at, 0.35); }); s.finish(0.5);
  }, 24),
  q('Fotos', 'scrapbook', 'Caderno de lembranças', SQUARE, ['pessoas', 'historia', 'calma', 'lugar'], 5, 'passagem camera', s => {
    const { k } = s; [0, 2].forEach((x, n) => { const at = k.end; k.main(x + 1, 3.6, { nodes: look('faded'), blur: 0.5, scale: 1.2 }, n ? ['page-turn', 0.7] : undefined); [[-0.22, -0.16, -6], [0.22, 0.12, 5]].forEach(([px, py, r], i) => { k.over(x + i, at + 0.3 + i * 0.5, 3.2 - i * 0.5, { nodes: s.grade, scale: 0.5, x: px, y: py, rotation: r, effects: [fx('polaroid')], keys: { opacity: [key(0, 0), key(0.25, 1)] } }); k.sound('camera', at + 0.3 + i * 0.5, 0.4); }); s.small(BEATS[n * 2], at + 0.8, 2.6, 0.55, 0.4, 'type', 'plain', { textFont: 'hand' }); s.small(BEATS[n * 2 + 1], at + 1.2, 2.2, 0.55, -0.42, 'type', 'plain', { textFont: 'hand' }); }); k.sound('passagem', 3.2, 0.5); s.finish(0.5);
  }),
  q('Fotos', 'depth-frames', 'Fotos com profundidade', WIDE, ['pessoas', 'historia', 'lugar', 'calma'], 5, '', s => {
    const { k } = s; for (let i = 0; i < 5; i++) { const at = k.end; k.main(i, 2.4, { nodes: s.grade2, blur: 0.35, keys: push(2.4, 1.3, 1.15) }, i ? ['parallax', 0.8] : undefined); k.over(i, at, 2.4, { nodes: s.grade, scale: 0.68, effects: [fx('border')], keys: { tiltY: [key(0, i % 2 ? 16 : -16), key(2.4, i % 2 ? -4 : 4)], depth: [key(0, -0.2), key(2.4, 0.05)] } }); } s.say(TITLE, 0.4, 2, 0.9, 0.36, 'fade'); s.small(END, 9.9, 1.9, 0.55, 0.38); s.finish(0.6);
  }),
  q('Fotos', 'four-windows', 'Quatro janelas', TALL, ['pessoas', 'energia', 'produto', 'festa'], 4, 'estouro', s => {
    const { k } = s, cell = (i: number): Partial<Side> => ({ fillBlur: false, scale: 1.78, x: i % 2 ? 0.25 : -0.25, y: i > 1 ? 0.25 : -0.25, ...window_('rect', 0.5, 0.5, 0.28, 0.98) }); k.main(0, 7, { ...cell(0), nodes: s.grade }); [1, 2, 3].forEach(i => { k.over(i, i * 0.6, 7 - i * 0.6, { ...cell(i), nodes: i % 2 ? s.grade2 : s.grade, keys: { opacity: [key(0, 0), key(0.2, 1)] } }); k.sound('estouro', i * 0.6, 0.6); }); s.say(TITLE, 2.6, 2.2, 1.1, 0, 'spring', { textStyle: 'box' }); s.say(END, 4.9, 2.1, 0.75, 0, 'pop', { textStyle: 'box' }); s.finish(0.6);
  }),
  q('Fotos', 'three-strips', 'Três faixas que chegam', TALL, ['energia', 'lugar', 'pessoas'], 6, 'passagem-rapida', s => {
    const { k } = s; [0, 3].forEach((base, n) => { const at = k.end; [0, 1, 2].forEach(i => { const side: Partial<Side> = { fillBlur: false, scale: 1.3, nodes: i % 2 ? s.grade2 : s.grade, ...window_('rect', 0.5, 0.5, 0.98, 0.72), y: (i - 1) * 0.333, keys: { x: [key(0, i % 2 ? 1.1 : -1.1, 'smooth'), key(0.35 + i * 0.12, 0)] } }; if (i) k.over(base + i, at, 3.3, side); else k.main(base, 3.3, side, n ? ['strips', 0.4] : undefined); }); k.sound('passagem-rapida', at, 0.6); s.say(n ? D : TITLE, at + 0.8, 2.3, 1.05, 0, 'slam'); }); s.finish(0.65);
  }),
  q('Fotos', 'circle-reveal', 'Revelação em círculo', SQUARE, ['pessoas', 'calma', 'produto', 'festa'], 4, 'brilho', s => {
    const { k } = s; [0, 1, 2, 3].forEach(i => k.main(i, 2, { nodes: s.grade, keys: push(2) }, i ? [s.one('circle-open', 'flower', 'heart', 'star'), 0.9] : undefined)); s.say(TITLE, 0.2, 1.8, 0.95, 0, 'spring'); [B, C, END].forEach((w, i) => s.small(w, 2.3 + i * 2, 1.5, 0.6, 0.36, 'rise', 'box')); k.sound('brilho', 1.8, 0.5); s.finish();
  }),
  q('Fotos', 'one-color', 'Uma cor só', WIDE, ['lugar', 'produto', 'noite', 'calma'], 3, 'coracao', s => {
    const { k } = s; [0, 1, 2].forEach(i => { k.main(i, 1.6, { nodes: look('silver'), keys: push(1.6) }, i ? ['dissolve', 0.5] : undefined); k.main(i, 1.6, { nodes: s.grade, effects: [fx('isolate')], keys: push(1.6, 1.12, 1.2) }, ['dissolve-paint', 0.8]); k.sound('coracao', i * 3.2 + 1.5, 0.5); }); s.say(HOOK, 0.3, 2.6, 0.7, 0.32, 'fade', { textFont: 'elegant' }); s.say(TITLE, 6.8, 2.5, 1, 0, 'fade'); s.finish(0.5);
  }, 24),
  q('Fotos', 'magazine', 'Capa de revista', FEED, ['pessoas', 'produto', 'lugar'], 3, 'camera', s => {
    const { k } = s; [0, 1, 2].forEach(i => { const at = k.end; k.main(i, 2.5, { nodes: s.one(s.grade, s.grade2), keys: push(2.5) }, i ? ['flash', 0.2] : undefined); k.sound('camera', at, 0.7); }); s.say(TITLE, 0, 7.5, 1.25, -0.36, 'none', { textFont: 'elegant', textStyle: 'plain' }); s.small('Edição especial', 0.3, 7.2, 0.3, -0.45, 'fade'); BEATS.forEach((w, i) => s.small(w, 0.5 + i * 0.35, 7 - i * 0.35, 0.4, 0.14 + i * 0.075, 'slide', i % 2 ? 'plain' : 'tape', { x: i % 2 ? 0.2 : -0.2 })); s.finish(0.55);
  }),
  q('Fotos', 'headline', 'Manchete de jornal', WIDE, ['informa', 'historia', 'energia'], 2, 'passagem impacto', s => {
    const { k } = s; k.main(0, 3.4, { nodes: look('silver'), effects: [fx('newspaper')], keys: { rotation: [key(0, 700, 'smooth'), key(0.9, -3)], scale: [key(0, 0.05, 'smooth'), key(0.9, 0.86)] } }); s.say(TITLE, 1, 2.3, 1.1, -0.3, 'slam', { textFont: 'elegant', textStyle: 'tape', textColor: '#111111', textBack: '#f2ead8' }); k.main(1, 3.2, { nodes: s.grade, keys: push(3.2) }, ['fold', 0.6]); s.small(HOOK, 1.5, 1.8, 0.5, 0.34, 'fade', 'tape', { textColor: '#111111', textBack: '#f2ead8' }); s.small(A, 3.9, 2.4, 0.6, 0.34, 'slide', 'box'); k.sound('passagem', 0, 0.6); k.sound('impacto', 0.9, 0.7); s.finish(0.5);
  }),

  // ---------- Retrô
  q('Retrô', 'camcorder', 'Filmadora de família', WIDE, ['pessoas', 'historia', 'festa', 'lugar'], 4, 'camera falha', s => {
    const { k } = s; [0, 1, 2, 3].forEach(i => k.main(i, 2.4, { nodes: look('home-movie'), effects: [fx('vhs'), fx('shake', 0.2)] }, i ? [i % 2 ? 'vhs' : 'static', 0.35] : undefined)); s.small('REC ●', 0, 9.6, 0.36, -0.4, 'none', 'plain', { x: -0.36, textFont: 'mono', textColor: '#ff4b4b' }); s.small('24 DEZ 1998', 0, 9.6, 0.4, 0.38, 'none', 'plain', { x: 0.28, textFont: 'mono', textColor: '#ffffff' }); s.say(TITLE, 0.6, 2.2, 0.8, 0, 'flicker', { textFont: 'mono', textStyle: 'plain' }); k.sound('falha', 2.3, 0.4); k.quiet(0.5); k.music(s.t.music, 0.4);
  }),
  q('Retrô', 'film-roll', 'Rolo de filme queimando', TALL, ['pessoas', 'lugar', 'historia', 'calma'], 5, 'camera', s => {
    const { k } = s; for (let i = 0; i < 5; i++) k.main(i, 1.7, { nodes: look(s.one('portrait-film', 'film-warm', 'instant')), effects: [fx('film-strip'), fx('leak', 0.4)], keys: push(1.7, 1, 1.05) }, i ? [i % 2 ? 'film-burn' : 'film-roll', 0.5] : undefined); s.say(TITLE, 0.3, 2.4, 0.9, 0, 'fade', { textFont: 'hand', textStyle: 'plain' }); s.small(END, 6.4, 1.9, 0.6, 0.3, 'type', 'plain', { textFont: 'hand' }); k.sound('camera', 0, 0.4); s.finish();
  }, 24),
  q('Retrô', 'arcade', 'Fase de videogame', WIDE, ['energia', 'festa', 'informa'], 4, 'acerto erro estouro', s => {
    const { k } = s; k.main(0, 1.8, { effects: [fx('gameboy'), fx('scanlines')] }); s.say('APERTE START', 0.2, 1.5, 0.8, 0, 'flicker', { textFont: 'pixel', textStyle: 'solid' }); BEATS.forEach((w, i) => { const at = k.end; k.main(i, 1.7, { nodes: s.grade, effects: [fx('pixelate', 0.12), fx('scanlines', 0.3)] }, ['pixels', 0.3]); s.small(w, at + 0.1, 1.5, 0.6, 0.34, 'pop', 'solid', { textFont: 'pixel' }); s.small(`${(i + 1) * 100} XP`, at, 1.65, 0.45, -0.4, 'none', 'plain', { textFont: 'pixel', x: 0.32 }); k.sound(['estouro', 'estouro', 'erro', 'acerto'][i], at + 0.1, 0.5); }); s.finish(0.5);
  }),
  q('Retrô', 'synthwave', 'Estrada dos anos 80', WIDE, ['noite', 'energia', 'festa'], 3, 'passagem', s => {
    const { k } = s; k.scene('place-synthwave', 3.2); [0, 1, 2].forEach(i => k.main(i, 1.9, { nodes: look('eighties'), effects: [fx('scanlines', 0.3), fx('glow')], keys: push(1.9) }, [['laser', 'zoom-rgb', 'crt-switch'][i], 0.4])); s.say(TITLE, 0.4, 2.6, 1.3, -0.12, 'turn', { textFont: 'retro', textStyle: 'neon', textColor: '#ffffff', textBack: '#ff2d95' }); [A, B, C].forEach((w, i) => s.small(w, 3.5 + i * 1.9, 1.4, 0.6, 0.32, 'slide', 'neon', { textBack: '#00e5ff' })); k.sound('passagem', 2.8, 0.5); s.finish(0.65);
  }),
  q('Retrô', 'security-cam', 'Flagrado pela câmera', WIDE, ['noite', 'pessoas', 'energia'], 3, 'falha suspense', s => {
    const { k } = s; ['CAM 01', 'CAM 02', 'CAM 03'].forEach((x, i) => { const at = k.end; k.main(i, 2.5, { effects: [fx('security-cam'), fx('interlace', 0.3)], scale: 1.1 }, i ? ['static', 0.3] : undefined); s.small(x, at, 2.45, 0.38, -0.4, 'none', 'plain', { x: -0.36, textFont: 'mono' }); s.small([HOOK, B, C][i], at + 0.6, 1.7, 0.5, 0.36, 'type', 'box', { textFont: 'mono' }); k.sound('falha', at, 0.35); }); k.over(2, 5.6, 1.8, { scale: 1.6, effects: [fx('security-cam')], ...window_('rect', 0.5, 0.5, 0.35, 0.35) }); k.sound('suspense', 4.4, 0.4); k.quiet(0.3); k.music('musica-tensa', 0.35);
  }),
  q('Retrô', 'comic', 'Página de quadrinhos', WIDE, ['energia', 'pessoas', 'festa'], 4, 'impacto estouro', s => {
    const { k } = s; [0, 1, 2, 3].forEach(i => { const at = k.end; k.main(i, 1.9, { effects: [fx('comic'), ...(i % 2 ? [fx('speed-lines')] : [])], keys: { scale: [key(0, 1.4, 'smooth'), key(0.2, 1.05), key(1.9, 1.1)] } }, i ? ['burst', 0.35] : undefined); s.say(['POW!', 'ZAP!', 'BUM!', 'UAU!'][i], at + 0.15, 1, 1.4, -0.18, 'slam', { textFont: 'comic', textStyle: 'solid', textColor: '#ffe600', textBack: '#d00000', rotation: i % 2 ? 9 : -9, x: i % 2 ? 0.22 : -0.22 }); s.small(BEATS[i], at + 0.5, 1.3, 0.55, 0.36, 'pop', 'tape', { textFont: 'comic', textColor: '#111111', textBack: '#fff3b0' }); k.sound(i % 2 ? 'estouro' : 'impacto', at + 0.15, 0.7); }); s.finish(0.55);
  }),

  // ---------- Música
  q('Música', 'lyrics', 'Letra da música', TALL, ['festa', 'noite', 'historia', 'calma'], 3, '', s => {
    const { k } = s; [0, 1, 2].forEach(i => k.main(i, 3, { nodes: s.grade2, blur: 0.15, effects: [fx(s.t.effect)], keys: push(3) }, i ? ['dissolve', 0.8] : undefined)); [HOOK, A, B, C, D, END].forEach((w, i) => s.say(w, i * 1.5, 1.45, 1, i % 2 ? 0.06 : -0.06, 'words', { textStyle: 'karaoke' })); s.finish(0.9);
  }),
  q('Música', 'neon-sign', 'Letreiro que acende', WIDE, ['noite', 'festa', 'lugar'], 2, 'falha passagem', s => {
    const { k } = s; k.main(0, 3.6, { nodes: look('neo-noir'), blur: 0.15, keys: push(3.6) }); s.say(TITLE, 0.4, 3, 1.4, 0, 'flicker', { textStyle: 'neon', textFont: s.one('script', 'retro', 'narrow') }); k.main(1, 3.4, { nodes: s.grade, effects: [fx('neon-frame')], keys: push(3.4) }, ['strobe', 0.4]); s.small(A, 4, 1.4, 0.65, 0.34, 'flicker', 'neon'); s.small(END, 5.5, 1.4, 0.65, 0.34, 'flicker', 'neon'); k.sound('falha', 0.4, 0.4); k.sound('passagem', 3.3, 0.4); s.finish(0.6);
  }),
  q('Música', 'anime-hit', 'Golpe de desenho japonês', WIDE, ['energia', 'noite'], 4, 'suspense impacto passagem-rapida', s => {
    const { k } = s; k.main(0, 1.6, { nodes: s.grade, effects: [fx('toon'), fx('speed-lines')], keys: push(1.6, 1, 1.4) }); ['invert', 'threshold', 'invert'].forEach((x, i) => k.main(1, 0.12, { effects: [fx(x)], scale: 1.4 + i * 0.1 })); const at = k.end; k.main(1, 2, { nodes: s.grade2, effects: [fx('shockwave'), fx('impact')], keys: { scale: [key(0, 1.6, 'smooth'), key(0.4, 1.1)] } }); for (let i = 0; i < 5; i++) k.main(i + 2, 0.4, { nodes: s.grade, effects: [fx('toon'), fx('speed-lines')], scale: 1.2 }, i ? ['whip', 0.15] : ['flash', 0.15]); k.main(0, 1.8, { nodes: s.grade, effects: [fx('embers')] }, ['burn', 0.4]); s.say(D, at + 0.1, 1.6, 1.5, 0, 'slam'); s.say(TITLE, k.end - 1.6, 1.5, 1, 0.3, 'shake'); k.sound('suspense', 0, 0.5); k.sound('impacto', at, 1); k.sound('passagem-rapida', at + 2, 0.5); k.quiet(); k.music('musica-tensa', 0.7);
  }, 24),
  q('Música', 'hologram', 'Interface do futuro', WIDE, ['informa', 'noite', 'produto'], 3, 'tecla falha brilho', s => {
    const { k } = s; [0, 1, 2].forEach(i => { const at = k.end; k.main(i, 2.7, { nodes: look('scifi'), effects: [fx('hologram', 0.4), fx('viewfinder')], keys: push(2.7) }, i ? ['hologram', 0.5] : undefined); s.small([A, B, C][i], at + 0.4, 2, 0.5, 0.3, 'type', 'plain', { x: 0.24, textFont: 'mono', textColor: '#7df9ff' }); s.small('▸ ANÁLISE 98%', at + 0.2, 2.2, 0.32, -0.36, 'flicker', 'plain', { x: -0.32, textFont: 'mono', textColor: '#7df9ff' }); k.sound('tecla', at + 0.4, 0.5); }); s.say(TITLE, 5.9, 2.1, 1.2, 0, 'flicker', { textStyle: 'hollow' }); k.sound('falha', 2.6, 0.3); k.sound('brilho', 5.9, 0.5); k.quiet(); k.music('musica-tensa', 0.5);
  }),
  q('Música', 'stage-screens', 'Telão de show em 3D', WIDE, ['festa', 'noite', 'energia'], 4, 'passagem impacto', s => {
    const { k } = s; k.scene('media-stage', 3.2); k.main(0, 1.4, { nodes: s.grade, effects: [fx('lasers')] }, ['strobe', 0.3]); k.scene('media-wall', 3.2, undefined, {}, ['zoom-out', 0.5]); k.main(1, 1.8, { nodes: s.grade, effects: [fx('disco')] }, ['laser', 0.4]); s.say(TITLE, 0.4, 2.6, 1.2, 0.3, 'spring', { textStyle: 'neon' }); s.say(END, 7.9, 1.6, 0.8, 0.3, 'pop'); k.sound('impacto', 0, 0.6); k.sound('passagem', 4.3, 0.4); s.finish(0.75);
  }),

  // ---------- 3D
  q('3D', 'photo-globe', 'Globo e espiral de fotos', WIDE, ['pessoas', 'lugar', 'historia'], 6, 'brilho', s => {
    const { k } = s; k.scene('media-globe', 4); k.scene('media-helix', 4, undefined, {}, ['dissolve', 0.8]); k.main(0, 2.4, { nodes: s.grade, keys: push(2.4) }, ['zoom-in', 0.6]); s.say(TITLE, 0.5, 3, 1, 0.34, 'rise'); s.say(END, 8.3, 2, 0.8, 0, 'fade'); k.sound('brilho', 0.4, 0.4); s.finish(0.6);
  }),
  q('3D', 'gallery-walk', 'Passeio pela galeria', WIDE, ['calma', 'historia', 'produto', 'lugar'], 6, 'passagem', s => {
    const { k } = s; k.scene('media-corridor', 5); BEATS.slice(0, 2).forEach((w, i) => { const at = k.end; k.main(i, 2.2, { nodes: s.grade, scale: 0.82, effects: [fx('border')], keys: { tiltY: [key(0, i ? -14 : 14), key(2.2, 0)] } }, ['zoom-in', 0.6]); s.small(w, at + 0.4, 1.6, 0.5, 0.42); }); s.say(TITLE, 0.6, 2.8, 1, 0, 'fade'); k.sound('passagem', 4.6, 0.4); s.finish(0.6);
  }),
  q('3D', 'title-3d', 'Título 3D e cortes', WIDE, 'all', 3, 'impacto', s => {
    const { k } = s; k.scene(s.one('title-gold', 'title-chrome', 'title-neon', 'title-letters', 'title-wave', 'title-toon', 'title-space', 'title-glass', 'title-flip'), 3.4, s.t.words[TITLE]); [0, 1, 2].forEach(i => { const at = k.end; k.main(i, 2, { nodes: s.grade, keys: push(2) }, [s.one('zoom-blur', 'dip-white', 'cylinder', 'fall'), 0.5]); s.small([A, B, END][i], at + 0.4, 1.5, 0.6, 0.34, 'rise', 'box'); }); k.sound('impacto', 0.2, 0.6); s.finish();
  }),
];

const PHOTOS_OF = (theme: string, count: number) => Array.from({ length: Math.min(4, count) }, (_, i) => `foto-${theme}-${i + 1}`);
/** Uma técnica encontra um tema quando os dois pedem o mesmo clima. */
export const THEMED: readonly Template[] = TECHNIQUES.flatMap(x => THEMES.flatMap((theme, n): Template[] => x.moods !== 'all' && !theme.moods.some(m => x.moods.includes(m)) ? [] : [{
  id: `${x.id}--${theme.id}`, label: x.label, theme: theme.label, preview: `modelos/${x.id}`, category: x.category, size: x.size, fps: x.fps ?? 30,
  clips: PHOTOS_OF(theme.id, x.photos), sounds: [...new Set([theme.music, 'musica-tensa', 'musica-calma', ...x.sounds])], build: k => x.build(new Script(k, theme, n)),
}]));
