// Muda a velocidade do som sem mudar o tom (WSOLA): pequenos grãos somados, cada um deslocado para casar com o anterior.
const GRAIN = 0.06, SEARCH = 0.012;
/** De quantos em quantos grãos a busca recomeça do zero: qualquer bloco da exportação chega às mesmas amostras. */
const RESTART = 200;

export interface Piece { /** Amostras da mídia, um vetor por canal, a partir de `start` segundos. */ channels: readonly Float32Array[]; start: number; rate: number }

/** Quanto da mídia é preciso ter em volta de um trecho para esticá-lo, em segundos da mídia. */
export function reachOf(speed: number, from: number, to: number): [number, number] {
  const hop = GRAIN / 2, first = Math.floor(Math.max(0, from / hop - 1) / RESTART) * RESTART * hop;
  return [first * speed - GRAIN, to * speed + GRAIN * 2 + SEARCH * 2];
}

/** O som de `from` a `to` segundos do clipe, já na velocidade pedida. `piece.start` conta a partir do início do clipe na mídia. */
export function stretch(piece: Piece, speed: number, from: number, to: number): Float32Array[] {
  const { channels, rate } = piece, half = Math.round(GRAIN * rate / 2), size = half * 2, search = Math.round(SEARCH * rate), offset = Math.round(piece.start * rate), total = channels[0].length;
  const begin = Math.round(from * rate), length = Math.max(0, Math.round(to * rate) - begin), out = channels.map(() => new Float32Array(length));
  const mono = channels.length > 1 ? channels[0].map((v, i) => v + channels[1][i]) : channels[0], at = (i: number) => mono[i] ?? 0;
  const window = Float32Array.from({ length: size }, (_, i) => Math.sin(Math.PI * (i + 0.5) / size) ** 2);
  const last = Math.ceil((begin + length) / half);
  let before = NaN;
  for (let k = Math.floor(Math.max(0, Math.floor(begin / half) - 1) / RESTART) * RESTART; k <= last; k++) {
    const ideal = Math.round(k * half * speed) - offset;
    let source = ideal;
    if (k % RESTART && !Number.isNaN(before)) {
      // O grão que melhor continua o anterior, perto de onde deveria estar.
      const next = before + half, score = (o: number, step: number) => { let s = 0, e = 1e-9; for (let i = 0; i < half; i += step) { const v = at(ideal + o + i); s += v * at(next + i); e += v * v; } return s / Math.sqrt(e); };
      let best = 0, top = -Infinity;
      for (let o = -search; o <= search; o += 4) { const v = score(o, 8); if (v > top) { top = v; best = o; } }
      top = -Infinity;
      for (let o = best - 3, end = best + 3, middle = best; o <= end; o++) { const v = score(o, 2); if (v > top) { top = v; middle = o; } if (o === end) best = middle; }
      source = ideal + best;
    }
    before = source;
    const place = k * half - begin;
    if (place + size <= 0 || place >= length) continue;
    channels.forEach((data, ch) => {
      const target = out[ch];
      for (let i = Math.max(0, -place), end = Math.min(size, length - place); i < end; i++) { const s = source + i; if (s >= 0 && s < total) target[place + i] += data[s] * window[i]; }
    });
  }
  // O primeiro meio grão não tem com quem somar.
  for (const data of out) for (let i = 0; i < Math.min(length, half - begin); i++) data[i] /= Math.max(0.05, window[begin + i]);
  return out;
}
