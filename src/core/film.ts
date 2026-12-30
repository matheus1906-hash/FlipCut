// Produção de um filme dentro do projeto: roteiro, planos, etapas de cada plano e equipe.
import { makeClip, makeSide, mediaById, projectDuration, uid } from './project';
import type { StoryScene } from './story';
import type { Clip, Keyframe, Project } from './types';

export const SHOT_SIZES = { wide: 'Plano geral', full: 'Plano inteiro', medium: 'Plano médio', close: 'Close', detail: 'Detalhe', over: 'Por cima do ombro', pov: 'Ponto de vista', aerial: 'Aérea' } as const;
export const CAMERA_MOVES = { still: 'Parada', pan: 'Panorâmica', tilt: 'Para cima ou para baixo', push: 'Aproxima', pull: 'Afasta', track: 'Acompanha', crane: 'Grua', orbit: 'Gira em volta', handheld: 'Na mão' } as const;
export type ShotSize = keyof typeof SHOT_SIZES;
export type CameraMove = keyof typeof CAMERA_MOVES;
/** Etapas por onde um plano passa, na ordem em que costumam acontecer. */
export const STAGES = { art: 'Arte', previs: 'Pré-visualização', shoot: 'Filmagem', track: 'Rastreio e recorte', model: 'Modelos 3D', anim: 'Animação', fx: 'Simulação', light: 'Luz e render', comp: 'Composição', sound: 'Som', color: 'Cor' } as const;
export type Stage = keyof typeof STAGES;
export const STATES = { none: 'Não precisa', todo: 'A fazer', doing: 'Fazendo', review: 'Em revisão', done: 'Pronto' } as const;
export type State = keyof typeof STATES;

export interface Shot {
  id: string; scene: string; action: string; size: ShotSize; move: CameraMove; seconds: number;
  /** Imagem do storyboard ou o vídeo já filmado. */
  picture: string | null;
  states: Record<Stage, State>;
}
export interface Film { script: string; shots: Shot[]; /** Quem responde por cada área. */ team: Record<string, string>; /** História por cenas, antes do roteiro. */ story?: StoryScene[] }
export const makeFilm = (): Film => ({ script: '', shots: [], team: {} });
export const makeStates = (): Record<Stage, State> => ({ art: 'none', previs: 'todo', shoot: 'todo', track: 'none', model: 'none', anim: 'none', fx: 'none', light: 'none', comp: 'none', sound: 'todo', color: 'todo' });
export const makeShot = (over: Partial<Shot> = {}): Shot => ({ id: uid(), scene: '', action: '', size: 'medium', move: 'still', seconds: 3, picture: null, states: makeStates(), ...over });

// Roteiro

export interface Scene { heading: string; place: string; inside: boolean; time: string; beats: { kind: 'action' | 'speech'; who?: string; text: string }[] }
const HEADING = /^\s*(?:\d+[.)]?\s+)?((?:INT|EXT|I\/E|INT\.?\s*\/\s*EXT|INTERIOR|EXTERIOR)[.\s-].*)$/i;
const NAME = /^[\p{Lu}\d][\p{Lu}\d .'’-]{1,38}(?:\s*\([^)]*\))?$/u;

/** Lê um roteiro escrito no formato de cinema: cabeçalho INT./EXT., ação em parágrafos e nome em maiúsculas antes da fala. */
export function readScript(script: string): Scene[] {
  const scenes: Scene[] = [];
  let scene: Scene | null = null;
  for (const block of script.replaceAll('\r', '').split(/\n(?=\s*(?:\d+[.)]?\s+)?(?:INT|EXT|I\/E)[./\s])|\n\s*\n/i)) {
    let lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    const heading = lines[0] && HEADING.exec(lines[0]);
    if (heading) {
      const text = heading[1].trim(), rest = text.replace(/^(?:INT\.?\s*\/\s*EXT|INTERIOR|EXTERIOR|INT|EXT|I\/E)[.\s-]*/i, ''), cut = rest.split(/\s+[-–—]\s+/);
      scene = { heading: text, inside: !/^EXT/i.test(text), time: cut.length > 1 ? cut.at(-1)! : '', place: cut.length > 1 ? cut.slice(0, -1).join(' - ') : rest, beats: [] };
      scenes.push(scene);
      lines = lines.slice(1);
    }
    if (!lines.length) continue;
    scene ??= (scenes.push({ heading: '', place: '', inside: true, time: '', beats: [] }), scenes[0]);
    if (lines.length > 1 && NAME.test(lines[0])) scene.beats.push({ kind: 'speech', who: lines[0].replace(/\s*\(.*$/, ''), text: lines.slice(1).filter(l => !/^\(.*\)$/.test(l)).join(' ') });
    else scene.beats.push({ kind: 'action', text: lines.join(' ') });
  }
  return scenes;
}

const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
/** Fala: umas 2,5 palavras por segundo. Ação: um pouco mais rápida de ver do que de ler. */
const secondsOf = (kind: 'action' | 'speech', text: string) => Math.round(Math.min(20, Math.max(1.5, words(text) / (kind === 'speech' ? 2.5 : 4) + 0.5)) * 2) / 2;
const EFFECTS: [Stage[], RegExp][] = [
  [['fx', 'comp'], /explo|fogo|chama|fuma|tempestade|raio|destr|desab|fire|explosion|smoke|storm|collaps/i], [['model', 'anim', 'light', 'comp'], /rob[ôo]|nave|criatura|monstro|drag[ãa]o|alien|portal|holograma|armadura|robot|spaceship|creature|monster|dragon/i],
  [['track', 'comp'], /voa|voando|flutua|salta|tela verde|teletransport|fl(y|ies)|float|green screen/i],
];

/** Um plano por ação ou fala: abre cada cena com plano geral e fecha nas falas. As etapas de efeito saem do que o texto conta. */
export function shotsFrom(scenes: Scene[]): Shot[] {
  return scenes.flatMap((s, n) => s.beats.map((b, i) => {
    const states = makeStates();
    for (const [stages, test] of EFFECTS) if (b.kind === 'action' && test.test(b.text)) for (const x of stages) states[x] = 'todo';
    return makeShot({ scene: `${n + 1}. ${s.heading || s.place}`.trim(), action: (b.who ? `${b.who}: ${b.text}` : b.text).slice(0, 1000), size: i === 0 ? 'wide' : b.kind === 'speech' ? 'close' : 'medium', seconds: secondsOf(b.kind, b.text), states });
  }));
}
/** Quem fala, e quantas vezes. */
export function castOf(scenes: Scene[]): [name: string, lines: number][] {
  const count = new Map<string, number>();
  for (const b of scenes.flatMap(s => s.beats)) if (b.who) count.set(b.who, (count.get(b.who) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]);
}

/** Parte pronta do filme, de 0 a 1: etapas que não se aplicam não contam. */
export function progressOf(shots: Shot[], stage?: Stage): number {
  const all = shots.flatMap(s => stage ? [s.states[stage]] : Object.values(s.states)).filter(x => x !== 'none');
  return all.length ? all.reduce((n, x) => n + ({ none: 0, todo: 0, doing: 0.4, review: 0.8, done: 1 })[x], 0) / all.length : 0;
}

/** Uma célula de planilha. O apóstrofo impede que um texto começado por = vire fórmula ao abrir. */
const cell = (v: string | number) => { const t = String(v), safe = /^[=+\-@\t]/.test(t) && typeof v === 'string' ? `'${t}` : t; return /[";\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe; };
/** Lista de planos para a equipe abrir em qualquer planilha. */
export function shotListCsv(shots: Shot[], say: (t: string) => string): string {
  const head = ['Plano', 'Cena', 'O que acontece', 'Enquadramento', 'Câmera', 'Segundos', ...Object.values(STAGES)].map(say);
  return `\uFEFF${[head, ...shots.map((s, i) => [i + 1, s.scene, s.action, say(SHOT_SIZES[s.size]), say(CAMERA_MOVES[s.move]), s.seconds, ...(Object.keys(STAGES) as Stage[]).map(x => say(STATES[s.states[x]]))])].map(r => r.map(cell).join(';')).join('\r\n')}\r\n`;
}

/** Movimento de câmera imitado sobre um desenho parado. */
function moveOf(move: CameraMove, d: number): Record<string, Keyframe[]> {
  const line = (a: number, b: number): Keyframe[] => [{ t: 0, v: a, ease: 'linear' }, { t: d, v: b, ease: 'linear' }], big = line(1.15, 1.15);
  return ({ still: {}, push: { scale: line(1, 1.2) }, pull: { scale: line(1.2, 1) }, pan: { x: line(0.06, -0.06), scale: big }, track: { x: line(-0.06, 0.06), scale: big }, tilt: { y: line(-0.06, 0.06), scale: big }, crane: { y: line(0.07, -0.07), scale: line(1.2, 1.14) },
    orbit: { tiltY: line(-10, 10), scale: big }, handheld: { rotation: line(-0.6, 0.6), scale: line(1.05, 1.08) } } as Record<CameraMove, Record<string, Keyframe[]>>)[move];
}
/** Os planos em ordem, no fim da linha do tempo: desenho ou vídeo quando há, cartela com o texto quando não há. */
export function animaticClips(p: Project, shots: Shot[], cardFor: (s: Shot, n: number) => string): Clip[] {
  let at = projectDuration(p);
  return shots.map((s, i) => {
    const media = s.picture ? mediaById(p, s.picture) : null, usable = media?.kind === 'video' || media?.kind === 'image' ? media : null;
    const duration = usable?.kind === 'video' ? Math.min(s.seconds, usable.duration) : s.seconds;
    const side = usable ? makeSide(usable, { duration, fillBlur: true, keys: usable.kind === 'image' ? moveOf(s.move, duration) : {} }) : makeSide(null, { text: cardFor(s, i + 1), duration, scale: 0.5, textStyle: 'box' });
    const clip = makeClip(side, { start: at });
    at += duration;
    return clip;
  });
}
