// Texto → números para o classificador de pedidos. O treino (scripts/train-assistant.mjs) usa este mesmo arquivo.
export const BUCKETS = 4096;

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) % BUCKETS; };
export const normalize = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Pedaços de palavras de 2 a 5 letras, e as palavras inteiras: funciona também em japonês e chinês, que não usam espaços. */
export function featuresOf(text: string): Map<number, number> {
  const found = new Map<number, number>();
  const add = (s: string, weight: number) => { const k = hash(s); found.set(k, (found.get(k) ?? 0) + weight); };
  for (const word of normalize(text).split(' ')) {
    if (!word) continue;
    add(`=${word}`, 1.4);
    const letters = [...`<${word}>`];
    for (let n = 2; n <= 5; n++) for (let i = 0; i + n <= letters.length; i++) add(letters.slice(i, i + n).join(''), 1);
  }
  const size = Math.sqrt([...found.values()].reduce((s, v) => s + v * v, 0)) || 1;
  for (const [k, v] of found) found.set(k, v / size);
  return found;
}
