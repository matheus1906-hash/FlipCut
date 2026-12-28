// Forma das predefinições de som, comum aos catálogos.
export type AudioPresetCategory = 'Voz' | 'Limpeza' | 'Personagens' | 'Aparelhos' | 'Lugares' | 'Música' | 'Instrumentos' | 'Cinema' | 'Final'
  | 'Voz cantada' | 'Jogos' | 'Ritmo' | 'Espaço 3D' | 'Textura' | 'Criativo' | 'Redes sociais';
/** Cada etapa: id do efeito e, na ordem dos parâmetros, os valores que mudam (`null` mantém o padrão). */
type Step = [string, ...(number | null)[]];
export interface AudioPreset { id: string; label: string; category: AudioPresetCategory; steps: Step[] }

export const group = (category: AudioPresetCategory, rows: [string, string, ...Step[]][]): AudioPreset[] =>
  rows.map(([id, label, ...steps]) => ({ id, label, category, steps }));
