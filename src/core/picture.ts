// Medidas simples de uma imagem, para achar bons quadros e avisar de problemas. Números, sem adivinhar gosto.
export interface PictureLook { /** Brilho médio, de 0 a 1. */ light: number; /** Diferença entre claros e escuros, de 0 a 1. */ contrast: number; /** Detalhe fino: perto de 0 num quadro borrado ou liso. */ detail: number }

const BIN = 256;
/** Lê pixels RGBA. Funciona melhor com cerca de 200 pixels de largura. */
export function lookOf(data: ArrayLike<number>, width: number, height: number): PictureLook {
  const gray = new Float32Array(width * height), counts = new Uint32Array(BIN);
  let sum = 0;
  for (let i = 0; i < gray.length; i++) {
    const v = 0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2];
    gray[i] = v; sum += v; counts[Math.min(255, Math.round(v))]++;
  }
  const at = (share: number) => { let n = 0; for (let v = 0; v < BIN; v++) if ((n += counts[v]) >= gray.length * share) return v; return 255; };
  // O detalhe é medido só onde há bordas: um céu liso não faz a foto parecer borrada.
  const edges: number[] = [];
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    edges.push(Math.abs(4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width]));
  }
  edges.sort((a, b) => b - a);
  const top = edges.slice(0, Math.max(1, Math.round(edges.length * 0.05))), contrast = (at(0.95) - at(0.05)) / 255;
  return { light: sum / gray.length / 255, contrast, detail: Math.min(1, top.reduce((a, b) => a + b, 0) / top.length / 255) };
}

/** Quanto duas imagens do mesmo tamanho diferem, de 0 a 1. */
export function differ(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) if (i % 4 !== 3) sum += Math.abs(a[i] - b[i]);
  return sum / (a.length * 0.75) / 255;
}

/** Nota para comparar quadros do mesmo vídeo: nítido, nem escuro nem estourado, com contraste e alguém em cena. */
export const coverScore = ({ light, contrast, detail }: PictureLook, faces: number) => detail * 1.5 + contrast * 0.6 - Math.abs(light - 0.5) * 0.8 + Math.min(1, faces) * 0.5;
