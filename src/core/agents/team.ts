// A equipe de agentes. Cada um olha o projeto e as medições e propõe mudanças; quem decide é a pessoa.
import * as edit from '../edit';
import { duckClip, levelClips, type LevelsOf } from '../mix';
import { balancedTones, matchNode, type Tones } from '../match';
import { activeSide, clipEnd, findClip, isPicture, mainTrack, makeClip, makeSide, mediaOf, projectDuration } from '../project';
import { LEVELS_PER_SECOND, findSilences } from '../silence';
import type { Clip, Project } from '../types';
import { AUDIO_PRESETS, effectsOfPreset, makeAudioEffect } from '../catalog/audio-presets';
import { defaultValues, effectById } from '../catalog/effects';
import { LOOKS, nodeFromLook } from '../catalog/looks';
import { TITLES, sideOfTitle } from '../catalog/titles';
import { transitionById } from '../catalog/transitions';
import { beatsOf, median, pictureClips, shotsOf, type FactsOf } from './facts';
import type { Intent } from './intent';

export const AGENTS = {
  editor: { name: 'Montador', does: 'Corta silêncios, falhas e cenas, e encaixa os cortes na música.' },
  motion: { name: 'Efeitos e movimento', does: 'Transições, zoom, títulos e movimento nas fotos.' },
  color: { name: 'Colorista', does: 'Corrige a luz e a cor e aplica o visual pedido.' },
  sound: { name: 'Engenheiro de som', does: 'Limpa a voz, nivela o volume e equilibra a música.' },
  words: { name: 'Legendas', does: 'Transforma a fala em legenda, no seu computador.' },
  review: { name: 'Revisor', does: 'Procura problemas antes de exportar.' },
} as const;
export type AgentId = keyof typeof AGENTS;

export interface Said { text: string; values: Record<string, string | number> }
export const say = (text: string, values: Said['values'] = {}): Said => ({ text, values });
export interface Proposal {
  agent: AgentId; intent: Intent; title: Said; why: Said;
  /** Muda o projeto. Sem isto, é só um aviso. */
  apply?: (p: Project) => void;
  /** Abre outra parte do app, como a janela de legendas. */
  open?: 'captions';
  /** Clipe para mostrar quando a pessoa clica no aviso. */
  clip?: string;
}
export interface Context { project: Project; factsOf: FactsOf; levelsOf: LevelsOf; /** Duração pedida, em segundos. */ seconds: number | null; title: string }

const SPEECH = 10 ** (-38 / 20);
const LONG_CLIP = 1.2;
const CRUMB = 0.4;
const TRANSITION = 0.6;

const soundOf = (c: Clip, levelsOf: LevelsOf) => {
  const s = activeSide(c), levels = s.mediaId ? levelsOf(s.mediaId) : undefined;
  return levels?.subarray(Math.floor(s.in * LEVELS_PER_SECOND), Math.ceil((s.in + s.duration * s.speed) * LEVELS_PER_SECOND));
};
/** Tem trechos com som e trechos calados; música quase não para. */
function hasPauses(c: Clip, levelsOf: LevelsOf) {
  const levels = soundOf(c, levelsOf);
  if (!levels || levels.length < LEVELS_PER_SECOND) return false;
  const loud = levels.reduce((n, v) => n + Number(v > SPEECH), 0) / levels.length, quiet = levels.reduce((n, v) => n + Number(v < SPEECH / 2), 0) / levels.length;
  return loud > 0.15 && quiet > 0.08;
}
/** Uma batida ou explosão também tem som e silêncio; fala tem várias subidas. */
function isSpeech(c: Clip, levelsOf: LevelsOf) {
  if (!hasPauses(c, levelsOf)) return false;
  let rises = 0, low = true;
  for (const v of soundOf(c, levelsOf)!) if (low && v > SPEECH) { rises++; low = false; } else if (v < SPEECH / 2) low = true;
  return rises >= 3;
}
/** Pausas da fala, sem deixar migalhas de som entre duas pausas. */
function pausesOf(levels: Float32Array) {
  const joined: [number, number][] = [];
  for (const [a, b] of findSilences(levels)) { const last = joined.at(-1); if (last ? a - last[1] < CRUMB : a < CRUMB) { if (last) last[1] = b; else joined.push([0, b]); } else joined.push([a, b]); }
  const end = levels.length / LEVELS_PER_SECOND, last = joined.at(-1);
  if (last && end - last[1] < CRUMB) last[1] = end;
  return joined;
}
/** Volume do ruído nas pausas, em decibéis. */
const noiseFloor = (c: Clip, levelsOf: LevelsOf) => { const l = soundOf(c, levelsOf); return l?.length ? 20 * Math.log10(Math.max(1e-5, [...l].sort((a, b) => a - b)[Math.floor(l.length * 0.08)])) : -100; };
const heard = (p: Project) => p.tracks.flatMap(t => t.clips).filter(c => mediaOf(p, activeSide(c))?.hasAudio && activeSide(c).volume > 0);
export const speechClips = (p: Project, levelsOf: LevelsOf) => heard(p).filter(c => isSpeech(c, levelsOf));
const pausing = (p: Project, levelsOf: LevelsOf) => heard(p).filter(c => findClip(p, c.id)!.track.kind === 'main' && hasPauses(c, levelsOf));
const musicClips = (p: Project, levelsOf: LevelsOf) => p.tracks.filter(t => t.kind === 'audio').flatMap(t => t.clips).filter(c => activeSide(c).duration > 3 && mediaOf(p, activeSide(c))?.hasAudio && !isSpeech(c, levelsOf));

const averageTones = (list: Tones[]): Tones => [0, 1, 2].map(ch => list[0][ch].map((_, i) => list.reduce((s, t) => s + t[ch][i], 0) / list.length)) as Tones;
const tonesOfClip = (c: Clip, factsOf: FactsOf) => { const t = shotsOf(c, factsOf).map(s => s.tones).filter(x => x !== null); return t.length ? averageTones(t) : null; };

type Maker = (c: Context) => Proposal[];
const look = (intent: Intent, id: string, title: string): Maker => ({ project }) => pictureClips(project).length ? [{
  agent: 'color', intent, title: say(title), why: say('O visual entra num nó separado: dá para mudar a força ou apagar depois.'),
  apply: p => { for (const c of pictureClips(p)) { const s = activeSide(c); if (!s.nodes.some(n => n.name === LOOKS.find(l => l.id === id)!.label)) s.nodes.push({ ...nodeFromLook(LOOKS.find(l => l.id === id)!), mix: 0.8 }); } },
}] : [];

const MAKERS: Record<Intent, Maker> = {
  silence: ({ project, levelsOf }) => {
    const ranges = pausing(project, levelsOf).map(c => {
      const s = activeSide(c), from = s.in, to = s.in + s.duration * s.speed;
      return pausesOf(levelsOf(s.mediaId!)!).map(([a, b]) => Math.min(b, to) - Math.max(a, from)).filter(d => d > 0.1);
    }).flat();
    if (!ranges.length) return [];
    return [{ agent: 'editor', intent: 'silence', title: say('Cortar as pausas da fala ({count})', { count: ranges.length }), why: say('O vídeo fica {seconds} s mais curto, com um respiro em cada corte.', { seconds: Math.round(ranges.reduce((a, b) => a + b, 0) * 10) / 10 }),
      apply: p => { for (const c of pausing(p, levelsOf)) edit.removeRanges(p, c.id, pausesOf(levelsOf(activeSide(c).mediaId!)!)); } }];
  },
  badshots: ({ project, factsOf }) => {
    const bad = (c: Clip): [number, number][] => {
      const media = activeSide(c).mediaId!, all = factsOf(media)?.shots ?? [];
      if (all.length < 6) return [];
      const sharp = median(all.map(s => s.sharp)), motion = median(all.map(s => s.motion)), step = all[1].t - all[0].t;
      const found: [number, number][] = [];
      for (const s of shotsOf(c, factsOf)) if (s.luma < 0.03 || s.sharp < sharp * 0.35 || s.sharp < sharp * 0.6 && s.motion > Math.max(0.12, motion * 4)) {
        const last = found[found.length - 1];
        if (last && s.t - last[1] <= step * 1.1) last[1] = s.t + step / 2; else found.push([Math.max(0, s.t - step / 2), s.t + step / 2]);
      }
      return found.filter(([a, b]) => b - a >= step * 0.9);
    };
    const clips = mainTrack(project).clips.filter(c => mediaOf(project, activeSide(c))?.kind === 'video'), count = clips.reduce((n, c) => n + bad(c).length, 0);
    return count ? [{ agent: 'editor', intent: 'badshots', title: say('Tirar trechos escuros, tremidos ou fora de foco ({count})', { count }), why: say('Comparei a nitidez e o movimento de cada quadro com o resto do mesmo vídeo.'),
      apply: p => { for (const c of mainTrack(p).clips.slice()) if (mediaOf(p, activeSide(c))?.kind === 'video') edit.removeRanges(p, c.id, bad(c)); } }] : [];
  },
  scenes: ({ project, factsOf }) => {
    const inside = (c: Clip) => { const s = activeSide(c); return (s.mediaId ? factsOf(s.mediaId)?.cuts ?? [] : []).map(t => c.start + (t - s.in) / s.speed).filter(t => t > c.start + 0.2 && t < clipEnd(c) - 0.2); };
    const count = mainTrack(project).clips.reduce((n, c) => n + inside(c).length, 0);
    return count ? [{ agent: 'editor', intent: 'scenes', title: say('Separar o vídeo nas mudanças de cena ({count})', { count }), why: say('Cada cena vira um clipe, pronto para cortar, trocar de ordem ou colorir.'),
      apply: p => { for (const c of mainTrack(p).clips.slice()) for (const t of inside(c).reverse()) edit.splitClip(p, c.id, t); } }] : [];
  },
  shorten: ({ project, factsOf, levelsOf, seconds }) => {
    const total = projectDuration(project), goal = seconds ?? Math.max(5, Math.min(60, Math.round(total * 0.6))), { clips } = mainTrack(project);
    if (total <= goal + 0.5 || !clips.length) return [];
    return [{ agent: 'editor', intent: 'shorten', title: say('Encurtar para {seconds} segundos', { seconds: goal }), why: say('Fico com os trechos mais nítidos, com mais ação ou fala, e mantenho a ordem.'),
      apply: p => {
        const now = mainTrack(p).clips, share = goal / now.reduce((s, c) => s + activeSide(c).duration, 0);
        const wanted = Math.max(1, Math.round(goal / LONG_CLIP)); // cada trecho dura pelo menos LONG_CLIP
        const scored = now.map(c => ({ c, score: scoreOf(c, factsOf, levelsOf) })).sort((a, b) => b.score - a.score).slice(0, wanted);
        const keep = new Set(scored.map(x => x.c.id)), room = goal / keep.size;
        // Clipes curtos sobram inteiros e o tempo que não usaram vai para os longos.
        let left = goal, parts = keep.size;
        const size = new Map([...scored].sort((a, b) => activeSide(a.c).duration - activeSide(b.c).duration).map(({ c }) => { const d = Math.min(activeSide(c).duration, Math.max(room * Math.min(1, share * 3), left / parts)); left -= d; parts--; return [c.id, d]; }));
        for (const c of now.slice()) {
          if (!keep.has(c.id)) { edit.removeClip(p, c.id); continue; }
          const s = activeSide(c), d = size.get(c.id)!, start = bestWindow(c, d, factsOf, levelsOf);
          if (start > 0.05) edit.trimClip(p, c.id, 'start', start);
          if (s.duration > d) edit.setDuration(p, c.id, d);
        }
        for (const t of p.tracks) if (t.kind !== 'main') for (const c of t.clips.slice()) { const end = clipEnd(mainTrack(p).clips.at(-1)!); if (c.start >= end) edit.removeClip(p, c.id); else if (clipEnd(c) > end) { edit.setDuration(p, c.id, end - c.start); if (t.kind === 'audio') activeSide(c).fadeOut = Math.min(1, activeSide(c).duration / 2); } }
      } }];
  },
  beat: ({ project, levelsOf }) => {
    const beats = (p: Project) => musicClips(p, levelsOf).flatMap(c => { const s = activeSide(c); return beatsOf(levelsOf(s.mediaId!)!).map(t => c.start + (t - s.in) / s.speed).filter(t => t >= c.start && t <= clipEnd(c)); }).sort((a, b) => a - b);
    const found = beats(project), { clips } = mainTrack(project);
    if (found.length < 4 || clips.length < 2) return [];
    return [{ agent: 'editor', intent: 'beat', title: say('Encaixar os cortes na batida ({count})', { count: clips.length - 1 }), why: say('A música marca {bpm} batidas por minuto.', { bpm: Math.round(60 / median(found.slice(1).map((t, i) => t - found[i]).filter(d => d > 0.2))) }),
      apply: p => {
        const times = beats(p), ids = mainTrack(p).clips.map(c => c.id);
        for (const id of ids.slice(0, -1)) {
          const c = findClip(p, id)!.clip, end = clipEnd(c), before = times.filter(t => t <= end + 0.02 && t > c.start + 0.3).at(-1);
          if (before && end - before > 0.01) edit.setDuration(p, id, before - c.start);
        }
      } }];
  },
  colorfix: ({ project, factsOf }) => {
    const clips = pictureClips(project).filter(c => !activeSide(c).nodes.some(n => n.name === FIXED) && !activeSide(c).profile && tonesOfClip(c, factsOf));
    if (!clips.length) return [];
    return [{ agent: 'color', intent: 'colorfix', title: say('Corrigir a luz e o branco dos clipes ({count})', { count: clips.length }), why: say('Aproximo a luz e o contraste entre as cenas e tiro só o excesso de cor.'),
      apply: p => {
        const measured = pictureClips(p).flatMap(c => { const tones = tonesOfClip(c, factsOf); return tones && !activeSide(c).profile ? [{ c, tones }] : []; });
        if (!measured.length) return;
        const levels = averageTones(measured.map(m => balancedTones(m.tones)));
        for (const { c, tones } of measured) {
          const s = activeSide(c);
          if (s.nodes.some(n => n.name === FIXED)) continue;
          // Correção total mataria o clima de um pôr do sol: 45% basta para tirar o defeito.
          const target = tones.map((channel, ch) => channel.map((v, i) => v * 0.55 + levels[ch][i] * 0.45)) as Tones;
          s.nodes.unshift(matchNode(tones, target, FIXED));
        }
      } }];
  },
  cinema: c => [...look('cinema', 'teal-orange', 'Visual de cinema em azul e laranja')(c), ...(pictureClips(c.project).length ? [{
    agent: 'color' as const, intent: 'cinema' as const, title: say('Barras de cinema e um leve grão'), why: say('Entram numa camada de ajuste por cima de tudo.'),
    apply: (p: Project) => {
      const duration = projectDuration(p), track = edit.addTrack(p, 'video');
      const fx = (id: string) => ({ type: id, on: true, values: defaultValues(effectById(id)!) });
      const side = makeSide(null, { adjust: true, duration, effects: [{ ...fx('grain'), values: fx('grain').values.map((v, i) => i ? v : v * 0.4) }, fx('letterbox')] });
      track.clips.push(makeClip(side, { linked: false }));
    } }] : [])],
  warm: look('warm', 'golden', 'Visual quente e dourado'), cold: look('cold', 'arctic', 'Visual frio e azulado'), mono: look('mono', 'silver', 'Preto e branco'),
  vintage: c => [...look('vintage', 'seventies', 'Cores dos anos 70')(c), ...(pictureClips(c.project).length ? [{
    agent: 'motion' as const, intent: 'vintage' as const, title: say('Imagem de fita antiga'), why: say('Linhas, ruído e cores escorridas, como numa gravação em VHS.'),
    apply: (p: Project) => { for (const clip of pictureClips(p)) if (!activeSide(clip).effects.some(e => e.type === 'vhs')) activeSide(clip).effects.push({ type: 'vhs', on: true, values: defaultValues(effectById('vhs')!) }); } }] : [])],
  voice: ({ project, levelsOf }) => {
    const clips = speechClips(project, levelsOf).filter(c => !activeSide(c).audio.length);
    if (!clips.length) return [];
    const noisy = clips.filter(c => noiseFloor(c, levelsOf) > -52);
    return [{ agent: 'sound', intent: 'voice', title: say('Tratar a voz dos clipes ({count})', { count: clips.length }),
      why: noisy.length ? say('Há ruído de fundo. Reduzo o ruído, corto os graves e nivelo a fala.') : say('A gravação está limpa: só corto os graves, dou clareza e nivelo a fala.'),
      apply: p => { for (const c of speechClips(p, levelsOf)) { const s = activeSide(c); if (!s.audio.length) s.audio = effectsOfPreset(AUDIO_PRESETS.find(x => x.id === (noiseFloor(c, levelsOf) > -52 ? 'clean-noise' : 'voice-youtube'))!); } } }];
  },
  level: ({ project, levelsOf }) => heard(project).length ? [{ agent: 'sound', intent: 'level', title: say('Nivelar o volume dos clipes e proteger contra estouros'), why: say('Todos ficam no mesmo volume percebido, com um limitador na saída geral.'),
    apply: p => { levelClips(p, levelsOf); if (!p.master.audio.some(e => e.type === 'limiter')) p.master.audio.push(makeAudioEffect('limiter')); } }] : [],
  duck: ({ project, levelsOf }) => {
    const music = musicClips(project, levelsOf), speech = speechClips(project, levelsOf);
    return music.length && speech.some(s => music.some(m => s.start < clipEnd(m) && clipEnd(s) > m.start)) ? [{ agent: 'sound', intent: 'duck', title: say('Baixar a música durante a fala'), why: say('A música desce quando alguém fala e volta nas pausas.'),
      apply: p => { for (const c of musicClips(p, levelsOf)) duckClip(p, c.id, levelsOf); } }] : [];
  },
  captions: ({ project }) => heard(project).length ? [{ agent: 'words', intent: 'captions', title: say('Criar legendas da fala'), why: say('Abre a janela de legendas depois de aplicar o resto, para os tempos saírem certos.'), open: 'captions' }] : [],
  transitions: ({ project }) => {
    const cuts = (p: Project) => mainTrack(p).clips.filter((c, i, all) => i > 0 && !c.transition && Math.min(activeSide(c).duration, activeSide(all[i - 1]).duration) > LONG_CLIP && !sameTake(all[i - 1], c)), count = cuts(project).length;
    return count ? [{ agent: 'motion', intent: 'transitions', title: say('Transições entre as cenas ({count})', { count }), why: say('Só entre cenas diferentes: num corte dentro da mesma fala, a transição atrapalha.'),
      apply: p => { cuts(p).forEach((c, i) => { c.transition = { type: transitionById(['dissolve-film', 'push', 'dissolve', 'zoom-blur'][i % 4])!.id, duration: Math.min(TRANSITION, activeSide(c).duration / 2) }; }); } }] : [];
  },
  motion: ({ project }) => {
    const still = (p: Project) => pictureClips(p).filter(c => { const s = activeSide(c); return !s.keys.scale && !s.keys.x && s.duration > 0.8; }), count = still(project).length;
    return count ? [{ agent: 'motion', intent: 'motion', title: say('Zoom lento nos clipes ({count})', { count }), why: say('Aproxima e afasta de forma alternada, sem passar de 12%.'),
      apply: p => still(p).forEach((c, i) => { const s = activeSide(c), a = s.scale * (i % 2 ? 1.12 : 1), b = s.scale * (i % 2 ? 1 : 1.12); s.keys.scale = [{ t: 0, v: a, ease: 'linear' }, { t: s.duration, v: b, ease: 'linear' }]; }) }] : [];
  },
  title: ({ project, title }) => projectDuration(project) ? [{ agent: 'motion', intent: 'title', title: say('Título de abertura'), why: say('Usa o nome do projeto; troque o texto quando quiser.'),
    apply: p => { const t = TITLES.find(x => x.id === 'title-cinema')!, track = p.tracks.find(x => x.kind === 'video' && !x.clips.some(c => c.start < 3)) ?? edit.addTrack(p, 'video'); track.clips.unshift(makeClip({ ...sideOfTitle(t, title), duration: Math.min(4, projectDuration(p)) }, { linked: false })); } }] : [],
  vertical: ({ project }) => project.height > project.width ? [] : [{ agent: 'motion', intent: 'vertical', title: say('Mudar para vertical, 9:16'), why: say('A imagem preenche a tela com um corte no centro; textos diminuem para caber.'),
    apply: p => {
      const before = p.width / p.height;
      p.width = 1080; p.height = 1920;
      for (const t of p.tracks) if (t.kind !== 'audio') for (const c of t.clips) for (const s of c.sides) if (s) {
        const m = mediaOf(p, s), grow = isPicture(m) ? Math.min(3.2, (m!.width / m!.height) / (9 / 16)) : s.text && !s.adjust ? Math.min(1, 1.4 / before) : 1;
        // Só o que ocupava a tela inteira cresce; imagens no canto continuam no canto.
        const factor = isPicture(m) && s.scale < 0.7 ? 1.4 : Math.max(isPicture(m) ? 1 : 0.4, grow);
        s.scale *= factor;
        for (const k of s.keys.scale ?? []) k.v *= factor;
      }
    } }],
  review: c => review(c),
};
const FIXED = 'Correção automática';
/** Dois pedaços seguidos da mesma gravação. */
const sameTake = (a: Clip, b: Clip) => { const [s, t] = [activeSide(a), activeSide(b)]; return !!s.mediaId && s.mediaId === t.mediaId && Math.abs(t.in - (s.in + s.duration * s.speed)) < 4; };

function scoreOf(c: Clip, factsOf: FactsOf, levelsOf: LevelsOf) { return worth(c, 0, activeSide(c).duration, factsOf, levelsOf); }
/** Nota de um trecho: nitidez e movimento, luz utilizável, e fala. */
function worth(c: Clip, from: number, to: number, factsOf: FactsOf, levelsOf: LevelsOf) {
  const s = activeSide(c), a = s.in + from * s.speed, b = s.in + to * s.speed, all = s.mediaId ? factsOf(s.mediaId)?.shots ?? [] : [], shots = all.filter(x => x.t >= a && x.t <= b);
  const sharp = median(all.map(x => x.sharp)) || 1;
  const picture = shots.length ? shots.reduce((n, x) => n + Math.min(1.5, x.sharp / sharp) * 0.5 + Math.min(1, x.motion * 6) * 0.5 + (x.luma > 0.08 && x.luma < 0.92 ? 0.3 : -0.5), 0) / shots.length : 0.4;
  const levels = s.mediaId ? levelsOf(s.mediaId)?.subarray(Math.floor(a * LEVELS_PER_SECOND), Math.ceil(b * LEVELS_PER_SECOND)) : undefined;
  return picture + (levels?.length ? levels.reduce((n, v) => n + Number(v > SPEECH), 0) / levels.length * 0.6 : 0);
}
function bestWindow(c: Clip, d: number, factsOf: FactsOf, levelsOf: LevelsOf) {
  const { duration } = activeSide(c);
  let best = 0, top = -Infinity;
  for (let t = 0; t <= duration - d + 1e-6; t += Math.max(0.25, duration / 60)) { const v = worth(c, t, t + d, factsOf, levelsOf); if (v > top + 0.02) { top = v; best = t; } }
  return best;
}

function review({ project: p, factsOf, levelsOf }: Context): Proposal[] {
  const found: Proposal[] = [], main = mainTrack(p).clips, end = projectDuration(p);
  const add = (title: Said, why: Said, over: Partial<Proposal> = {}) => found.push({ agent: 'review', intent: 'review', title, why, ...over });
  const short = main.filter(c => activeSide(c).duration < 5 / p.fps);
  if (short.length) add(say('Clipes com menos de 5 quadros: {count}', { count: short.length }), say('Viram um piscar na tela. Costumam sobrar de um corte.'), { clip: short[0].id, apply: q => { for (const c of short) edit.removeClip(q, c.id); } });
  const soundEnd = Math.max(0, ...p.tracks.filter(t => t.kind === 'audio').flatMap(t => t.clips).map(clipEnd)), pictureEnd = Math.max(0, ...p.tracks.filter(t => t.kind !== 'audio').flatMap(t => t.clips).map(clipEnd));
  if (pictureEnd && soundEnd > pictureEnd + 0.2) add(say('O som continua {seconds} s depois da imagem', { seconds: Math.round((soundEnd - pictureEnd) * 10) / 10 }), say('O vídeo terminaria com a tela preta.'), {
    apply: q => { for (const t of q.tracks) if (t.kind === 'audio') for (const c of t.clips.slice()) if (c.start >= pictureEnd) edit.removeClip(q, c.id); else if (clipEnd(c) > pictureEnd) { edit.setDuration(q, c.id, pictureEnd - c.start); activeSide(c).fadeOut = Math.min(1.5, activeSide(c).duration / 2); } } });
  const dark = pictureClips(p).filter(c => { const l = shotsOf(c, factsOf); return l.length && median(l.map(s => s.luma)) < 0.12 && !activeSide(c).nodes.some(n => n.exposure > 0 || n.name === FIXED); });
  if (dark.length) add(say('Clipes muito escuros: {count}', { count: dark.length }), say('Em celular ou com sol na tela, quase nada vai aparecer.'), { clip: dark[0].id, apply: q => { for (const c of dark) { const f = findClip(q, c.id); if (f && activeSide(f.clip).nodes[0]) { activeSide(f.clip).nodes[0].exposure = 0.25; activeSide(f.clip).nodes[0].shadows = 0.25; } } } });
  const enlarged = pictureClips(p).filter(c => { const s = activeSide(c), m = mediaOf(p, s)!; return m.width && Math.min(p.width / m.width, p.height / m.height) * s.scale > 1.6; });
  if (enlarged.length) add(say('Clipes com menos resolução que o projeto: {count}', { count: enlarged.length }), say('Vão parecer borrados na tela cheia.'), { clip: enlarged[0].id });
  const texts = p.tracks.flatMap(t => t.clips).filter(c => activeSide(c).text), fast = texts.filter(c => activeSide(c).text.length / activeSide(c).duration > 25);
  if (fast.length) add(say('Textos rápidos demais para ler: {count}', { count: fast.length }), say('Até 20 letras por segundo é confortável.'), { clip: fast[0].id });
  const outside = texts.filter(c => { const s = activeSide(c); return !s.keys.x && !s.keys.y && (Math.abs(s.x) > 0.46 || Math.abs(s.y) > 0.46); });
  if (outside.length) add(say('Textos perto demais da borda: {count}', { count: outside.length }), say('Aplicativos cobrem essa área com botões e legendas.'), { clip: outside[0].id, apply: q => { for (const c of outside) { const f = findClip(q, c.id); if (f) { const s = activeSide(f.clip); s.x = Math.max(-0.4, Math.min(0.4, s.x)); s.y = Math.max(-0.4, Math.min(0.4, s.y)); } } } });
  const loud = heard(p).filter(c => { const l = soundOf(c, levelsOf); return !!l?.length && l.reduce((m, v) => Math.max(m, v), 0) * activeSide(c).volume > 0.75; });
  if (loud.length && !p.master.audio.some(e => e.type === 'limiter')) add(say('Clipes que podem estourar o som: {count}', { count: loud.length }), say('Um limitador na saída geral resolve.'), { clip: loud[0].id, apply: q => { q.master.audio.push(makeAudioEffect('limiter')); } });
  if (end && !heard(p).length) add(say('O projeto não tem som'), say('Se for de propósito, ignore. Há músicas prontas em Banco.'));
  const flat = pictureClips(p).filter(c => { const l = shotsOf(c, factsOf); return l.length > 1 && !activeSide(c).profile && median(l.map(s => s.saturation)) < 0.14 && l.every(s => s.tones && Math.min(...s.tones.map(t => t[0])) > 0.11 && Math.max(...s.tones.map(t => t[6])) < 0.8); });
  if (flat.length) add(say('Clipes que parecem gravados em log: {count}', { count: flat.length }), say('Escolha a câmera em Cor para a imagem ganhar contraste e cor de verdade.'), { clip: flat[0].id });
  return found;
}

/** Ordem em que as mudanças entram: primeiro os cortes, depois o que depende deles. */
export const ORDER: Intent[] = ['badshots', 'silence', 'scenes', 'shorten', 'beat', 'vertical', 'colorfix', 'cinema', 'warm', 'cold', 'mono', 'vintage', 'motion', 'transitions', 'title', 'voice', 'level', 'duck', 'review', 'captions'];
/** O que o Diretor faz quando a pessoa só diz "edita para mim". */
export const FULL_EDIT: Intent[] = ['badshots', 'silence', 'scenes', 'colorfix', 'motion', 'transitions', 'voice', 'level', 'duck', 'review'];
export const BY_AGENT: Record<AgentId, Intent[]> = { editor: ['badshots', 'silence', 'scenes', 'beat', 'shorten'], motion: ['transitions', 'motion', 'title'], color: ['colorfix', 'cinema'], sound: ['voice', 'level', 'duck'], words: ['captions'], review: ['review'] };

export const propose = (intents: readonly Intent[], c: Context): Proposal[] => ORDER.filter(i => intents.includes(i)).flatMap(i => MAKERS[i](c));
export function carryOut(p: Project, plan: Proposal[]) { for (const x of plan) x.apply?.(p); }
