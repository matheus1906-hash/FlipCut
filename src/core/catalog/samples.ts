// Vídeos, músicas e sons que vêm com o app, em public/samples. Créditos em docs/CREDITOS.md.
export interface Sample { id: string; label: string; category: 'Vídeos de exemplo' | 'Músicas' | 'Efeitos sonoros'; file: string }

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
];
export const sampleById = (id: string) => SAMPLES.find(s => s.id === id)!;
export const sampleUrl = (s: Sample) => `samples/${s.file}`;
