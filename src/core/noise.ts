// Ruído contínuo com semente fixa: a mesma cena sai igual em todos os quadros e computadores.
const spin = (n: number) => { n = Math.imul(n ^ n >>> 15, 0x2c1b3c6d); n = Math.imul(n ^ n >>> 12, 0x297a2d39); return (n ^ n >>> 15) >>> 0; };
export const dice = (x: number, y: number, z: number, seed = 0) => spin(Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x5f356495) ^ Math.imul(z, 0x6c8e9cf5) ^ Math.imul(seed + 1, 0x9e3779b1)) / 4294967296;
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** De −1 a 1. */
export function noise(x: number, y: number, z: number, seed = 0): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)], [u, v, w] = [fade(x - i), fade(y - j), fade(z - k)];
  const at = (a: number, b: number, c: number) => dice(i + a, j + b, k + c, seed);
  return lerp(lerp(lerp(at(0, 0, 0), at(1, 0, 0), u), lerp(at(0, 1, 0), at(1, 1, 0), u), v), lerp(lerp(at(0, 0, 1), at(1, 0, 1), u), lerp(at(0, 1, 1), at(1, 1, 1), u), v), w) * 2 - 1;
}
/** Camadas de ruído cada vez mais finas. */
export function clouds(x: number, y: number, z: number, layers: number, seed = 0): number {
  let sum = 0, power = 1, total = 0;
  for (let i = 0; i < layers; i++) { const f = 2 ** i; sum += noise(x * f, y * f, z * f, seed + i) * power; total += power; power /= 2; }
  return sum / total;
}
