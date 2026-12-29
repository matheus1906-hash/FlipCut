// Efeitos de som. Cada um é uma receita: `stages` transforma os valores numa sequência de etapas simples,
// que o motor em engine/sound.ts monta do mesmo jeito na prévia e na exportação.
import { u, type EffectParam } from './define';

// Tipos e atalhos usados por todos os catálogos de som.

export type Stage =
  | { k: 'filter'; type: BiquadFilterType; f: number; q?: number; g?: number }
  /** Filtro que age só no centro (`mid`) ou só nas laterais (`side`) do estéreo. */
  | { k: 'half'; half: 'mid' | 'side'; type: BiquadFilterType; f: number; q?: number; g?: number }
  | { k: 'gain'; db: number }
  | { k: 'comp'; threshold: number; ratio: number; attack: number; release: number; knee?: number; makeup?: number }
  | { k: 'shape'; curve: Curve; drive: number; mix: number }
  | { k: 'delay'; time: number; feedback: number; tone: number; mix: number; cross?: boolean }
  | { k: 'reverb'; space: Space; seconds: number; damp: number; pre: number; mix: number }
  | { k: 'sweep'; base: number; depth: number; rate: number; feedback: number; mix: number; spread?: boolean }
  | { k: 'phaser'; rate: number; depth: number; feedback: number; mix: number }
  | { k: 'pulse'; rate: number; depth: number; wave: Wave; target: 'volume' | 'pan' }
  | { k: 'wah'; rate: number; low: number; high: number; q: number }
  | { k: 'ring'; f: number; mix: number }
  | { k: 'pitch'; semitones: number; mix: number; window?: number }
  | { k: 'stereo'; matrix: [number, number, number, number]; lateRight?: number }
  /** `tail`: por quanto tempo ainda soa sem entrada, em segundos. */
  | { k: 'live'; mode: LiveMode; values: number[]; tail?: number };

export type Curve = 'soft' | 'tube' | 'hard' | 'fold' | 'fuzz' | 'tape' | 'diode' | 'cross' | 'octave';
export type Space = 'room' | 'hall' | 'plate' | 'spring' | 'reverse' | 'gated' | 'chamber' | 'cathedral' | 'cave' | 'tunnel' | 'tank' | 'pipe' | 'box' | 'outdoor' | 'bloom' | 'shatter';
export type Wave = 'sine' | 'square' | 'saw' | 'triangle';
/** Etapas calculadas amostra a amostra, em engine/sound-worklet.ts e engine/sound-live.ts. */
export type LiveMode = StudioMode | 'gate' | 'denoise' | 'limit' | 'crush' | 'deess' | 'transient' | 'follow' | 'hum' | 'level' | 'slice';

export type StudioMode = 'tune' | 'vocode' | 'vowel' | 'shift' | 'repeat' | 'backward' | 'glitch' | 'noise' | 'wow' | 'brake' | 'pump' | 'pattern' | 'bands' | 'sub' | 'excite' | 'monobass'
  | 'dynamic' | 'expand' | 'upward' | 'grain' | 'chord' | 'taps' | 'duckecho' | 'dropout' | 'deverb' | 'declick' | 'widen' | 'orbit';

export type AudioCategory = 'Equalizador' | 'Dinâmica' | 'Limpeza' | 'Ambiente' | 'Eco' | 'Modulação' | 'Distorção' | 'Tom e voz' | 'Estéreo' | 'Ritmo' | 'Textura' | 'Criativo';
export interface AudioType { id: string; label: string; category: AudioCategory; params: EffectParam[]; stages: (v: number[]) => Stage[] }

/** Formatos de uma faixa do equalizador livre. */
export const BAND_SHAPES = ['Sino', 'Prateleira grave', 'Prateleira aguda', 'Corta-graves', 'Corta-graves forte', 'Corta-agudos', 'Corta-agudos forte', 'Entalhe', 'Só esta faixa'] as const;
export const BAND_PLACES = ['Estéreo', 'Centro', 'Laterais'] as const;
/** Valores de cada faixa: ligada, formato, frequência, ganho, largura, lugar. */
export const FREE_STRIDE = 6;
export const FREE_BANDS = 12;
type Filter = Extract<Stage, { k: 'filter' }>;
export function freeBand([on, shape, f, g, q, place]: number[]): Stage[] {
  if (on < 0.5) return [];
  const one = (type: BiquadFilterType, width = q): Filter => ({ k: 'filter', type, f, q: width, g });
  // Nos cortes, o navegador lê a largura em decibéis. Com 1, a curva fica reta até o corte.
  const cut = (type: BiquadFilterType, width: number) => one(type, 20 * Math.log10(width));
  // Cada filtro corta 12 dB por oitava; o forte junta quatro, com as larguras de um Butterworth.
  const deep = (type: BiquadFilterType) => [0.51, 0.601, 0.9, 2.563].map(w => cut(type, w));
  const filters: Filter[] = [[one('peaking')], [one('lowshelf')], [one('highshelf')], [cut('highpass', q * Math.SQRT1_2)], deep('highpass'), [cut('lowpass', q * Math.SQRT1_2)], deep('lowpass'), [one('notch')], [one('bandpass')]][Math.round(shape)];
  return place < 0.5 ? filters : filters.map(s => ({ ...s, k: 'half', half: place < 1.5 ? 'mid' : 'side' }));
}

export const pc = (label: string, initial: number, min = 0, max = 1) => u('%', label, initial, min, max);
export const hz = (label: string, initial: number, min: number, max: number) => u('Hz', label, initial, min, max);
export const db = (label: string, initial: number, min = -24, max = 24) => u('dB', label, initial, min, max);
export const ms = (label: string, initial: number, min: number, max: number) => u('ms', label, initial, min, max);
export const au = (category: AudioCategory, id: string, label: string, params: EffectParam[], stages: AudioType['stages']): AudioType =>
  ({ id, label, category, params, stages });
export const MIX = pc('Mistura', 0.35);

export const bell = (f: number, g: number, q = 1): Stage => ({ k: 'filter', type: 'peaking', f, g, q });
export const low = (f: number, g: number): Stage => ({ k: 'filter', type: 'lowshelf', f, g });
export const high = (f: number, g: number): Stage => ({ k: 'filter', type: 'highshelf', f, g });
export const pass = (type: 'highpass' | 'lowpass', f: number, q = 0.707): Stage => ({ k: 'filter', type, f, q });
export const steep = (type: 'highpass' | 'lowpass', f: number): Stage[] => [pass(type, f, 0.541), pass(type, f, 1.307)];
