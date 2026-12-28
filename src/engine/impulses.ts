import type { Space } from '../core/catalog/audio';

const cache = new Map<string, AudioBuffer>();
const KEPT = 24;

/** Sorteio com semente fixa: a mesma sala soa igual na prévia, na exportação e em qualquer computador. */
function random(seed: number) {
  let s = seed;
  return () => { s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 * 2 - 1; };
}

const EARLY = [[.011, .7], [.019, .55], [.027, .5], [.036, .38], [.048, .3], [.061, .24]];

/** Como cada lugar soa. `early`: primeiras reflexões; `build`: segundos até encher; `modes`: notas que o lugar canta. */
interface Room { early?: number; build?: number; fall?: (k: number) => number; ripple?: (t: number) => number; modes?: number[]; bright?: number }
const steady = (k: number) => Math.exp(-6.9 * k);
const ROOMS: Record<Space, Room> = {
  room: { early: 0.7 }, hall: { early: 1.7, build: 0.05 }, plate: {},
  spring: { ripple: t => 0.45 + 0.55 * Math.sin(2 * Math.PI * (190 * t + 900 * t * t)) },
  gated: { fall: k => k < 0.85 ? 1 : (1 - k) / 0.15 },
  reverse: { fall: k => k ** 3 * (k > 0.97 ? (1 - k) / 0.03 : 1) },
  chamber: { early: 1, build: 0.012, bright: 1.1 }, cathedral: { early: 3.2, build: 0.22, bright: 0.8 },
  cave: { early: 2.6, build: 0.03, modes: [83, 131, 197], bright: 0.6, ripple: t => 0.75 + 0.25 * Math.sin(2 * Math.PI * 5.5 * t) },
  tunnel: { early: 1.3, modes: [112, 168, 224], ripple: t => 0.55 + 0.45 * Math.abs(Math.sin(2 * Math.PI * 13 * t)) },
  tank: { modes: [317, 521, 811, 1303], bright: 1.4 }, pipe: { modes: [146, 292, 438, 584], bright: 0.7 }, box: { early: 0.25, modes: [230, 410], bright: 0.7 },
  outdoor: { early: 4.5, fall: k => Math.exp(-11 * k), bright: 0.7 }, bloom: { fall: k => Math.sin(Math.PI * k ** 0.6) ** 1.5 },
  shatter: { ripple: t => Math.sin(2 * Math.PI * 37 * t * (1 + t)) > 0.55 ? 1 : 0.08, bright: 1.4 },
};

function make(space: Space, seconds: number, damp: number, rate: number) {
  const length = Math.max(64, Math.round(seconds * rate)), { early, build = 0, fall = steady, ripple, modes = [], bright = 1 } = ROOMS[space];
  const buffer = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: rate });
  for (const ch of [0, 1]) {
    const noise = random(ch ? 7919 : 104_729), out = buffer.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < length; i++) {
      const t = i / rate, k = i / length;
      // Os agudos somem antes dos graves, como em paredes de verdade.
      const cut = Math.min(1, ((0.9 - damp * 0.62) * (1 - k * damp * 0.8) + 0.03) * bright);
      low += (noise() - low) * cut;
      const sung = modes.reduce((sum, f, m) => sum + Math.sin(2 * Math.PI * f * (1 + ch * 0.004) * t + m), 0) * (modes.length ? 0.14 : 0);
      out[i] = (low + sung) * fall(k) * (build ? Math.min(1, t / build) : 1) * (ripple ? ripple(t) : 1);
    }
    if (early) for (const [time, gain] of EARLY) {
      const at = Math.round(time * early * (ch ? 1.09 : 1) * rate);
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
