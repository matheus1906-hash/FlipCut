// Títulos prontos: o mesmo clipe de texto de sempre, já com estilo, posição e movimento.
import { makeSide } from '../project';
import type { Keyframe, Side } from '../types';
import { EFFECTS, defaultValues } from './effects';

export interface TitlePreset { id: string; label: string; category: 'Abertura' | 'Legenda e nome' | 'Redes sociais' | 'Encerramento'; text: string; over: Partial<Side> }
const k = (t: number, v: number, ease: Keyframe['ease'] = 'smooth'): Keyframe => ({ t, v, ease });
const fx = (id: string, ...values: (number | undefined)[]) => { const e = EFFECTS.find(x => x.id === id); return e ? [{ type: id, on: true, values: defaultValues(e).map((v, i) => values[i] ?? v) }] : []; };
const t = (category: TitlePreset['category'], id: string, label: string, text: string, over: Partial<Side>): TitlePreset => ({ id: `title-${id}`, label, category, text, over });
const rise = (y: number) => ({ y: [k(0, y + 0.12), k(0.5, y)], opacity: [k(0, 0), k(0.4, 1)] });

export const TITLES: TitlePreset[] = [
  t('Abertura', 'cinema', 'Cinema', 'O INÍCIO', { textStyle: 'title', scale: 1, keys: { scale: [k(0, 0.92, 'linear'), k(4, 1.08)], opacity: [k(0, 0), k(1, 1), k(3.2, 1), k(4, 0)] } }),
  t('Abertura', 'gold', 'Dourado', 'Noite de gala', { textColor: '#ffd98a', keys: { opacity: [k(0, 0), k(0.8, 1)], scale: [k(0, 1.15), k(1.4, 1)] }, effects: fx('glow') }),
  t('Abertura', 'zoom', 'Chegada rápida', 'VAMOS!', { textStyle: 'outline', keys: { scale: [k(0, 5), k(0.25, 0.92), k(0.4, 1)], opacity: [k(0, 0), k(0.15, 1)] } }),
  t('Abertura', 'tilt', 'Virada em 3D', 'Novo dia', { keys: { tiltX: [k(0, -90), k(0.7, 8), k(0.95, 0)], opacity: [k(0, 0), k(0.3, 1)] } }),
  t('Abertura', 'door', 'Porta girando', 'Bem-vindo', { keys: { tiltY: [k(0, 90), k(0.8, 0)], opacity: [k(0, 0), k(0.25, 1)] } }),
  t('Abertura', 'crawl', 'Texto no espaço', 'Há muito tempo,\nnuma ilha distante,\numa aventura começou.', { textColor: '#ffd23f', tiltX: 55, scale: 1.2, keys: { y: [k(0, 0.7, 'linear'), k(4, -0.5)] } }),
  t('Abertura', 'neon', 'Neon', 'ABERTO', { textColor: '#ff5dc8', effects: fx('glow'), keys: { opacity: [k(0, 0, 'hold'), k(0.1, 1, 'hold'), k(0.18, 0.2, 'hold'), k(0.3, 1, 'hold'), k(0.38, 0.4, 'hold'), k(0.5, 1)] } }),
  t('Abertura', 'glitch', 'Falha digital', 'SISTEMA', { effects: fx('glitch') }),
  t('Abertura', 'typing', 'Máquina de escrever', 'Tudo começou aqui.', { textAnimation: 'type' }),
  t('Legenda e nome', 'lower', 'Nome embaixo', 'Ana Souza\nDiretora', { textStyle: 'box', scale: 0.55, x: -0.28, y: 0.34, keys: { x: [k(0, -0.9), k(0.5, -0.28)], opacity: [k(0, 0), k(0.3, 1)] } }),
  t('Legenda e nome', 'lower-right', 'Nome à direita', 'São Paulo\n18h30', { textStyle: 'box', scale: 0.5, x: 0.32, y: 0.34, keys: { x: [k(0, 0.9), k(0.5, 0.32)] } }),
  t('Legenda e nome', 'place', 'Lugar e data', 'Lisboa, 2026', { scale: 0.5, x: -0.3, y: -0.38, textAnimation: 'type' }),
  t('Legenda e nome', 'quote', 'Citação', '“O melhor corte\né o que ninguém vê.”', { scale: 0.7, textColor: '#f3efe6', keys: rise(0) }),
  t('Legenda e nome', 'subtitle', 'Legenda simples', 'Fala da pessoa', { textStyle: 'outline', scale: 0.6, y: 0.38 }),
  t('Legenda e nome', 'chapter', 'Capítulo', 'Parte 1', { scale: 0.8, keys: { opacity: [k(0, 0), k(0.5, 1)], x: [k(0, -0.06), k(2, 0)] } }),
  t('Redes sociais', 'hook', 'Chamada', 'ESPERA ATÉ O FIM', { textStyle: 'box', textColor: '#ffd23f', textAnimation: 'pop', y: -0.3, scale: 0.9 }),
  t('Redes sociais', 'karaoke', 'Palavra a palavra', 'cada palavra na hora certa', { textStyle: 'karaoke', y: 0.25, scale: 0.9 }),
  t('Redes sociais', 'number', 'Número grande', '1', { textStyle: 'outline', textColor: '#ffb224', scale: 2.4, textAnimation: 'pop' }),
  t('Redes sociais', 'follow', 'Siga o canal', 'Siga para mais', { textStyle: 'box', y: 0.34, scale: 0.7, keys: { scale: [k(0, 0), k(0.3, 0.8), k(0.45, 0.7), k(2, 0.76), k(2.2, 0.7)] } }),
  t('Redes sociais', 'shake', 'Tremida', 'SÉRIO?!', { textStyle: 'outline', scale: 1.4, keys: { rotation: [k(0, -6), k(0.08, 6), k(0.16, -5), k(0.24, 4), k(0.32, 0)], scale: [k(0, 2), k(0.2, 1.4)] } }),
  t('Redes sociais', 'price', 'Preço', 'R$ 49', { textStyle: 'box', textColor: '#5fd38a', scale: 1.4, textAnimation: 'pop', rotation: -5 }),
  t('Encerramento', 'credits', 'Créditos subindo', 'Direção\nAna Souza\n\nEdição\nVocê\n\nMúsica\nBanda', { scale: 0.7, duration: 8, keys: { y: [k(0, 1, 'linear'), k(8, -1)] } }),
  t('Encerramento', 'end', 'Fim', 'Fim', { keys: { opacity: [k(0, 0), k(1, 1), k(3, 1), k(4, 0)] } }),
  t('Encerramento', 'thanks', 'Obrigado', 'Obrigado por assistir', { scale: 0.8, keys: rise(0) }),
];
export const sideOfTitle = (x: TitlePreset, text = x.text): Side => makeSide(null, { ...structuredClone(x.over), text });
