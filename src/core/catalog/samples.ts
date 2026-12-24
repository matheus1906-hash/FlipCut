// Vídeos, músicas e sons que vêm com o app, em public/samples. Créditos em docs/CREDITOS.md.
import SOUNDS from './sounds.json';
import { THEMES } from './themes';

export interface Sample { id: string; label: string; category: 'Vídeos de exemplo' | 'Fotos de exemplo' | 'Músicas' | 'Efeitos sonoros'; file: string; /** Divisão dentro da categoria. */ group?: string; seconds?: number }

const clip = (id: string, label: string): Sample => ({ id, label, category: 'Vídeos de exemplo', file: `${id}.mp4` });
const song = (id: string, label: string): Sample => ({ id, label, category: 'Músicas', file: `${id}.mp3` });
const sound = (id: string, label: string): Sample => ({ id, label, category: 'Efeitos sonoros', file: `${id}.mp3` });

export const SAMPLES: Sample[] = [
  clip('borboleta', 'Esquilo e borboleta'), clip('coelho', 'Coelho no campo'), clip('floresta', 'Coelho na floresta'), clip('deserto', 'Caminhada no deserto'),
  clip('narracao', 'Paisagem com narração'), clip('logo-fundo-verde', 'Logo em fundo verde'),
  song('musica-animada', 'Animada'), song('musica-calma', 'Calma'), song('musica-tensa', 'Tensa'), song('orquestra', 'Orquestra no campo'),
  sound('passagem', 'Passagem'), sound('passagem-rapida', 'Passagem rápida'), sound('impacto', 'Impacto'), sound('estouro', 'Estouro de bolha'), sound('clique', 'Clique'), sound('sino', 'Sino'),
  sound('acerto', 'Acerto'), sound('erro', 'Erro'), sound('suspense', 'Subida de suspense'), sound('descida', 'Descida'), sound('falha', 'Falha eletrônica'), sound('camera', 'Foto'),
  sound('tecla', 'Tecla'), sound('coracao', 'Batida do coração'), sound('brilho', 'Magia'), sound('chuva', 'Chuva'), sound('vento', 'Vento'),
  ...SOUNDS.map(([id, label, group, seconds]) => ({ ...sound(id as string, label as string), file: `sons/${id as string}.mp3`, group: group as string, seconds: seconds as number })),
  ...THEMES.flatMap(t => [1, 2, 3, 4].map((n): Sample => ({ id: `foto-${t.id}-${n}`, label: `${t.label} ${n}`, category: 'Fotos de exemplo', group: t.label, file: `fotos/${t.id}-${n}.webp` }))),
];
export const isPicture = (s: Sample) => s.category === 'Vídeos de exemplo' || s.category === 'Fotos de exemplo';
export const sampleById = (id: string) => SAMPLES.find(s => s.id === id)!;
export const sampleUrl = (s: Sample) => `samples/${s.file}`;
