// Regras da mesa de som: quem pode mandar som para quem, e os movimentos gravados.
import { keyedAt } from './animate';
import { makeBus } from './project';
import type { Automated, Bus, Channel, Project, Send } from './types';

export const MASTER = 'master';
/** Distância mínima entre dois pontos gravados: um arraste não pode virar milhares deles. */
const STEP = 0.05;
export const MAX_BUSES = 32;

export const channelOf = (p: Project, id: string): Channel | null =>
  id === MASTER ? p.master : p.tracks.find(t => t.id === id) ?? p.buses.find(b => b.id === id) ?? null;

/** Grupos que podem receber som deste canal. Um grupo só manda para os que vêm depois dele: assim nunca se forma um laço. */
export function targetsOf(p: Project, id: string): Bus[] {
  if (id === MASTER) return [];
  return p.buses.slice(p.buses.findIndex(b => b.id === id) + 1);
}
/** Saída de verdade: um grupo apagado ou proibido devolve o som ao geral. */
export const outOf = (p: Project, id: string, c: Channel): string => targetsOf(p, id).some(b => b.id === c.out) ? c.out : MASTER;
export const sendsOf = (p: Project, id: string, c: Channel): Send[] => {
  const allowed = new Set(targetsOf(p, id).map(b => b.id));
  return c.sends.filter(s => allowed.has(s.to));
};
/** Trilha que abaixa este canal, se ela ainda existir. */
export const duckerOf = (p: Project, id: string, c: Channel) => c.duck && c.duck.by !== id && p.tracks.some(t => t.id === c.duck!.by) ? c.duck : null;

export function addBus(p: Project, name: string): Bus | null {
  if (p.buses.length >= MAX_BUSES) return null;
  const bus = makeBus(name);
  p.buses.push(bus);
  return bus;
}
export function removeBus(p: Project, id: string) {
  p.buses = p.buses.filter(b => b.id !== id);
  for (const c of [...p.tracks, ...p.buses]) {
    if (c.out === id) c.out = '';
    c.sends = c.sends.filter(s => s.to !== id);
  }
}
/** Cria, regula ou retira (com `level` nulo) o envio de um canal para um grupo. */
export function setSend(c: Channel, to: string, level: number | null, pre?: boolean) {
  const send = c.sends.find(s => s.to === to);
  if (level === null) c.sends = c.sends.filter(s => s !== send);
  else if (send) { send.level = level; if (pre !== undefined) send.pre = pre; } else c.sends.push({ to, level, pre: pre ?? false });
}

export const levelAt = (c: Channel, prop: Automated, t: number) => keyedAt(c.keys[prop], c[prop], t);
/** Num canal com movimentos gravados, mexer grava mais um ponto; nos outros, só muda o valor. */
export function setLevel(c: Channel, prop: Automated, t: number, v: number) {
  const keys = c.keys[prop];
  if (!keys?.length) { c[prop] = v; return; }
  const kept = keys.filter(k => Math.abs(k.t - t) >= STEP);
  kept.push({ t, v, ease: 'linear' });
  c.keys[prop] = kept.sort((a, b) => a.t - b.t);
}
/** Liga a gravação de movimentos, começando do valor atual, ou a apaga. */
export function toggleAutomation(c: Channel, prop: Automated, t: number) {
  if (c.keys[prop]) { c[prop] = levelAt(c, prop, t); delete c.keys[prop]; } else c.keys[prop] = [{ t, v: c[prop], ease: 'linear' }];
}
