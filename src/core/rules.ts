// Regras: ligam um objeto a outro. São aplicadas em ordem, sobre a posição que os keyframes deram.
import { p, u, type EffectParam } from './catalog/define';

export interface Rule { type: string; on: boolean; values: number[]; target: string }
export interface RuleType { id: string; label: string; params: EffectParam[]; needs?: 'any' | 'path' }

const n = (label: string, initial: number, min: number, max: number) => u('', label, initial, min, max);
const deg = (label: string, initial: number, min = -360, max = 360) => u('°', label, initial, min, max);
const yes = (label: string, initial: number): EffectParam => ({ label, initial, min: 0, max: 1, steps: ['Não', 'Sim'] });
const force = p('Força', 1);

export const RULES: RuleType[] = [
  { id: 'aim', label: 'Olhar para', needs: 'any', params: [force, yes('Só de lado', 0)] },
  { id: 'path', label: 'Seguir caminho', needs: 'path', params: [p('Começo', 0), n('Voltas por segundo', 0.2, -3, 3), yes('Virar com a curva', 1), yes('Repetir', 1)] },
  { id: 'copy-place', label: 'Copiar posição', needs: 'any', params: [force, n('Afastar X', 0, -10, 10), n('Afastar Y', 0, -10, 10), n('Afastar Z', 0, -10, 10)] },
  { id: 'copy-turn', label: 'Copiar giro', needs: 'any', params: [force] },
  { id: 'copy-size', label: 'Copiar tamanho', needs: 'any', params: [force] },
  { id: 'distance', label: 'Manter distância', needs: 'any', params: [n('Distância', 2, 0, 20), yes('Só não passar dela', 0)] },
  { id: 'lag', label: 'Seguir com atraso', needs: 'any', params: [u('s', 'Atraso', 0.3, 0, 5), n('Afastar X', 1, -10, 10), n('Afastar Y', 0, -10, 10), n('Afastar Z', 0, -10, 10)] },
  { id: 'limit', label: 'Limitar posição', params: [n('Menor X', -5, -20, 20), n('Maior X', 5, -20, 20), n('Menor Y', -1, -20, 20), n('Maior Y', 5, -20, 20), n('Menor Z', -5, -20, 20), n('Maior Z', 5, -20, 20)] },
  { id: 'spin', label: 'Girar sem parar', params: [deg('X por segundo', 0, -1440, 1440), deg('Y por segundo', 90, -1440, 1440), deg('Z por segundo', 0, -1440, 1440)] },
  { id: 'shake', label: 'Tremer', params: [n('Posição', 0.1, 0, 3), deg('Giro', 4, 0, 90), n('Rapidez', 2, 0.1, 20), n('Sorteio', 0, 0, 99)] },
  { id: 'steps', label: 'Quadro a quadro', params: [n('Quadros por segundo', 12, 1, 30)] },
];
const BY_ID = new Map(RULES.map(r => [r.id, r]));
export const ruleById = (id: string) => BY_ID.get(id);
export const makeRule = (id: string): Rule => ({ type: id, on: true, values: ruleById(id)!.params.map(x => x.initial), target: '' });
