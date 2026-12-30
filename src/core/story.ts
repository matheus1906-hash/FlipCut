// História por cenas: o que cada uma busca, o que a pessoa ouve primeiro, o que muda. Vira planos do storyboard.
import { makeShot, type Shot } from './film';
import { uid } from './project';

export interface StoryScene { id: string; title: string; /** O que esta cena precisa conseguir. */ goal: string; /** O que prende nos primeiros segundos. */ hook: string; who: string; line: string; /** O que muda até o fim da cena. */ turn: string }
export const STORY_FIELDS = { goal: 'Objetivo', hook: 'Gancho', line: 'Fala', turn: 'Virada' } as const;
export const makeStoryScene = (over: Partial<StoryScene> = {}): StoryScene => ({ id: uid(), title: '', goal: '', hook: '', who: '', line: '', turn: '', ...over });

const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
const half = (n: number) => Math.round(n * 2) / 2;
const spoken = (t: string) => half(Math.min(30, Math.max(1.5, words(t) / 2.5 + 0.5)));
const shown = (t: string, least: number) => half(Math.min(8, Math.max(least, words(t) / 4 + 0.5)));
export const nameOf = (s: StoryScene, i: number) => `${i + 1}. ${s.title}`.trim();

/** Um plano para cada parte preenchida, na ordem em que o público vê: gancho, objetivo, fala, virada. O que já foi desenhado para o mesmo plano continua. */
export function shotsOfStory(scenes: readonly StoryScene[], old: readonly Shot[] = []): Shot[] {
  const kept = new Map(old.map(s => [`${s.scene}|${s.action}`, s]));
  return scenes.flatMap((s, i) => {
    const scene = nameOf(s, i).slice(0, 300), shot = (action: string, over: Partial<Shot>) => action.trim() ? [kept.get(`${scene}|${action.trim().slice(0, 1000)}`) ?? makeShot({ scene, action: action.trim().slice(0, 1000), ...over })] : [];
    return [...shot(s.hook, { size: 'close', move: 'push', seconds: shown(s.hook, 1.5) }), ...shot(s.goal, { size: 'wide', seconds: shown(s.goal, 2) }), ...shot(s.line && (s.who ? `${s.who}: ${s.line}` : s.line), { size: 'medium', seconds: spoken(s.line) }), ...shot(s.turn, { size: 'close', move: 'handheld', seconds: shown(s.turn, 2) })];
  });
}

export type Gap = 'noHook' | 'noTurn' | 'noGoal' | 'long' | 'talky';
export const GAPS: Record<Gap, string> = { noHook: 'A primeira cena não tem gancho: diga o que aparece antes de tudo.', noTurn: 'Nenhuma cena tem virada: nada muda do começo ao fim.', noGoal: 'Cenas sem objetivo: {names}.', long: 'A história passa de {limit} s: dura uns {seconds} s.', talky: 'Falas com mais de 12 s seguidos: {names}.' };
/** Conferências de fato, contadas no que foi escrito. Não é nota nem previsão. */
export function gapsIn(scenes: readonly StoryScene[], limit: number): { gap: Gap; names: string[]; seconds: number }[] {
  if (!scenes.length) return [];
  const seconds = shotsOfStory(scenes).reduce((n, s) => n + s.seconds, 0), names = (test: (s: StoryScene) => boolean) => scenes.flatMap((s, i) => test(s) ? [nameOf(s, i)] : []), out: { gap: Gap; names: string[]; seconds: number }[] = [], add = (gap: Gap, list: string[] = []) => out.push({ gap, names: list, seconds });
  if (!scenes[0].hook.trim()) add('noHook');
  if (scenes.every(s => !s.turn.trim())) add('noTurn');
  const aimless = names(s => !s.goal.trim()), talky = names(s => spoken(s.line) > 12);
  if (aimless.length) add('noGoal', aimless);
  if (talky.length) add('talky', talky);
  if (seconds > limit) add('long');
  return out;
}
