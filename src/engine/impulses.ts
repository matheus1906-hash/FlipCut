import type { Space } from '../core/catalog/audio';

const cache = new Map<string, AudioBuffer>();
const KEPT = 24;

/** Sorteio com semente fixa: a mesma sala soa igual na prévia, na exportação e em qualquer computador. */
function random(seed: number) {
  let s = seed;
  return () => { s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 * 2 - 1; };
}

const EARLY = [[.011, .7], [.019, .55], [.027, .5], [.036, .38], [.048, .3], [.061, .24]];

function make(space: Space, seconds: number, damp: number, rate: number) {
  const length = Math.max(64, Math.round(seconds * rate));
  const buffer = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: rate });
  for (const ch of [0, 1]) {
    const noise = random(ch ? 7919 : 104_729), out = buffer.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < length; i++) {
      const t = i / rate, k = i / length;
      const fall = space === 'gated' ? (k < 0.85 ? 1 : (1 - k) / 0.15) : space === 'reverse' ? k ** 3 * (k > 0.97 ? (1 - k) / 0.03 : 1) : Math.exp(-6.9 * k);
      // Os agudos somem antes dos graves, como em paredes de verdade.
      const cut = Math.min(1, 0.9 - damp * 0.62) * (1 - k * damp * 0.8) + 0.03;
      low += (noise() - low) * cut;
      const build = space === 'hall' ? Math.min(1, t / 0.05) : 1;
      out[i] = low * fall * build * (space === 'spring' ? 0.45 + 0.55 * Math.sin(2 * Math.PI * (190 * t + 900 * t * t)) : 1);
    }
    if (space === 'room' || space === 'hall') for (const [time, gain] of EARLY) {
      const at = Math.round(time * (space === 'hall' ? 1.7 : 0.7) * (ch ? 1.09 : 1) * rate);
      if (at < length) out[at] += gain * 0.9;
    }
  }
  return buffer;
}

export function impulseOf(space: Space, seconds: number, damp: number, rate: number) {
  const key = `${space}:${seconds.toFixed(2)}:${damp.toFixed(2)}:${rate}`;
  let buffer = cache.get(key);
  if (!buffer) {
    buffer = make(space, seconds, damp, rate);
    if (cache.size >= KEPT) cache.delete(cache.keys().next().value!);
    cache.set(key, buffer);
  }
  return buffer;
}
