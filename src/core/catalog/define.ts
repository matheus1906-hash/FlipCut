export type EffectCategory = 'Desfoque' | 'Luz' | 'Partículas' | 'Cor' | 'Estilo' | 'Retrô' | 'Distorção' | 'Movimento' | 'Detalhe' | 'Quadro' | 'Gráficos' | 'Plugins';
export type Unit = 'Hz' | 'dB' | 'ms' | 's' | '%' | ':1' | 'st' | '°' | '';
/** `unit` diz como mostrar o valor; `steps` lista opções quando o parâmetro não é contínuo. */
export interface EffectParam { label: string; min: number; max: number; initial: number; unit?: Unit; steps?: string[] }
export interface EffectType { id: string; label: string; category: EffectCategory; params: EffectParam[]; code: string;
  /** Funções usadas por `code`. */
  head?: string;
  /** Código completo de um plugin; nesse caso `code` é a mistura com a imagem original. */
  module?: string; credit?: string }

export const p = (label: string, initial: number, min = 0, max = 1): EffectParam => ({ label, initial, min, max });
export const u = (unit: Unit, label: string, initial: number, min: number, max: number): EffectParam => ({ label, initial, min, max, unit });
export const fx = (category: EffectCategory, id: string, label: string, params: EffectParam[], code: string): EffectType =>
  ({ id, label, category, params, code });

export type TransitionCategory = 'Fusão' | 'Cortina' | 'Movimento' | 'Forma' | 'Zoom' | 'Efeito' | 'Luz' | '3D' | 'Plugins';
export interface TransitionType { id: string; label: string; category: TransitionCategory; code: string; module?: string; credit?: string }

export const tr = (category: TransitionCategory, id: string, label: string, code: string): TransitionType => ({ id, label, category, code });

/** Revela B onde `field` (0 a 1) já foi alcançado, com borda macia. */
export const reveal = (field: string, soft = '.02') =>
  `float f = ${field}; c = mix(A(uv), B(uv), smoothstep(f - ${soft}, f + ${soft}, k * (1. + 2. * ${soft}) - ${soft}));`;

export const DIRECTIONS = [['', '→', '1, 0'], ['-left', '←', '-1, 0'], ['-down', '↓', '0, 1'], ['-up', '↑', '0, -1']] as const;
export const DIAGONALS = [['-se', '↘', '.7071, .7071'], ['-ne', '↗', '.7071, -.7071'], ['-sw', '↙', '-.7071, .7071'], ['-nw', '↖', '-.7071, -.7071']] as const;
/** Uma transição para cada direção; o rótulo ganha a seta correspondente. */
export const each = (dirs: readonly (readonly [string, string, string])[], category: TransitionCategory, id: string, label: string, code: (d: string) => string) =>
  dirs.map(([suffix, arrow, vector]) => tr(category, id + suffix, `${label} ${arrow}`, code(`vec2(${vector})`)));
