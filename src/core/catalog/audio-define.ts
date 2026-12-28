// Efeitos de som. Cada um é uma receita: `stages` transforma os valores numa sequência de etapas simples,
// que o motor em engine/sound.ts monta do mesmo jeito na prévia e na exportação.
import { u, type EffectParam } from './define';

// Tipos e atalhos usados por todos os catálogos de som.

export type Stage =
  | { k: 'filter'; type: BiquadFilterType; f: number; q?: number; g?: number }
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
