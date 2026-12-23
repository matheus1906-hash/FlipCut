export interface Lut { size: number; data: Float32Array }

const MAX_SIZE = 65;

/** Lê uma LUT 3D no formato .cube. */
export function parseCube(text: string): Lut {
  let size = 0;
  const values: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const words = line.split(/\s+/);
    if (words[0] === 'LUT_1D_SIZE') throw new Error('só LUTs 3D são aceitas');
    if (words[0] === 'LUT_3D_SIZE') {
      size = Number(words[1]);
      if (!Number.isInteger(size) || size < 2 || size > MAX_SIZE) throw new Error(`tamanho de LUT inválido (use de 2 a ${MAX_SIZE})`);
    } else if (/^[-+.\d]/.test(line)) {
      const rgb = words.map(Number);
      if (rgb.length !== 3 || !rgb.every(Number.isFinite)) throw new Error('linha de cor inválida na LUT');
      values.push(...rgb);
      if (size && values.length > size ** 3 * 3) throw new Error('a LUT tem cores demais');
    }
  }
  if (!size || values.length !== size ** 3 * 3) throw new Error('LUT incompleta');
  return { size, data: new Float32Array(values) };
}
