// Versões anteriores de um projeto: quais ficam guardadas. Muitas de agora há pouco, poucas de dias atrás.
export const EVERY = 10 * 60_000, MOST = 40;
const HOUR = 3_600_000, DAY = 24 * HOUR;
export type Reason = 'time' | 'restore' | 'update';
export interface VersionMark { at: number; reason: Reason }

/** Instantes que podem sair: até um dia, uma por hora; depois, uma por dia, por 30 dias. As feitas antes de uma troca duram o mesmo que as outras. */
export function expired(list: readonly VersionMark[], now: number): number[] {
  const kept = new Set<string>(), out: number[] = [], sorted = [...list].sort((a, b) => b.at - a.at);
  for (const { at, reason } of sorted) {
    const age = now - at, slot = age < HOUR ? `m${at}` : age < DAY ? `h${Math.floor(at / HOUR)}` : `d${Math.floor(at / DAY)}`;
    // Uma cópia feita antes de restaurar ou de atualizar não perde o lugar para uma de rotina.
    const key = reason === 'time' ? slot : `${reason}${slot}`;
    if (age > 30 * DAY || kept.has(key) || kept.size >= MOST) out.push(at); else kept.add(key);
  }
  return out;
}

/** Texto igual para o mesmo conteúdo, qualquer que seja a ordem dos campos. */
export const printOf = (value: unknown) => JSON.stringify(value, (_, v: unknown) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);
