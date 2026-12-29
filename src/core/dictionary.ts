// Dicionário de nomes que a legenda precisa respeitar. Nada é trocado sozinho: daqui saem só sugestões, e a pessoa aprova.
import type { Word } from './speech';

/** `also`: jeitos errados conhecidos de escrever o mesmo nome. */
export interface Term { text: string; also: string[] }
/** Troca sugerida de `count` palavras a partir de `at`. `sure`: dá para deixar marcada; as outras podem ser palavra comum. */
export interface Fix { at: number; count: number; from: string; to: string; sure: boolean }

export const MOST_TERMS = 1000, LONGEST_TERM = 80, MOST_SPELLINGS = 20;
const LETTERS = /[\p{L}\p{N}]/u;
const tidy = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, LONGEST_TERM).trim();

/** Uma linha por nome; depois de "=", os erros conhecidos: `Victor Krauss = Vítor Kraus, Victor Craus`. */
export function parseTerms(text: string): Term[] {
  const terms = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => !l.trim().startsWith('#')).flatMap((line): Term[] => {
    const [name, ...rest] = line.split('='), clean = tidy(name);
    if (!LETTERS.test(clean)) return [];
    return [{ text: clean, also: [...new Set(rest.join('=').split(/[,;]/).map(tidy).filter(s => LETTERS.test(s) && s !== clean))].slice(0, MOST_SPELLINGS) }];
  });
  return joinTerms(terms, []);
}
export const showTerms = (terms: Term[]) => terms.map(t => t.also.length ? `${t.text} = ${t.also.join(', ')}` : t.text).join('\n');

/** Junta duas listas. O mesmo nome vale uma vez só, como está escrito na primeira. */
export function joinTerms(first: Term[], second: Term[]): Term[] {
  const found = new Map<string, Term>();
  for (const t of [...first, ...second]) {
    const key = letters(t.text), known = found.get(key);
    if (known) known.also = [...new Set([...known.also, ...t.also])].slice(0, MOST_SPELLINGS); else found.set(key, { text: t.text, also: [...t.also] });
  }
  return [...found.values()].slice(0, MOST_TERMS);
}

/** Só letras e números, sem acento nem maiúscula. */
const letters = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** Escrita aproximada do som em português: nomes com K, W, Y e letras dobradas ficam iguais ao jeito que se fala. */
const soundOf = (s: string) => s.normalize('NFC').toLowerCase().replace(/ç/g, 's').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]/gu, '')
  .replace(/ph/g, 'f').replace(/sch|ch|sh/g, 'x').replace(/th/g, 't').replace(/qu(?=[ei])|ck/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/[cq]/g, 'k')
  .replace(/w/g, 'v').replace(/y/g, 'i').replace(/z/g, 's').replace(/h/g, '').replace(/(.)\1+/g, '$1');

/** Palavras do dia a dia que também são nomes. Sozinhas, elas nunca vêm marcadas. */
const COMMON = new Set(('bela belo ponte live livre mercado galaxia galaxias vitoria rosa clara lua sol luz mel flor vera linda lindo bia dina gata gato boa bom nova novo casa loja marca canal video operacao missao achado achados achadinho achadinhos '
  + 'oferta amazona amazonas rio natal maria pedro pedra leite leao lobo coelho pinto barros ramos campos serra silva costa machado pires neves dias mata moto xis magalu americano americanas submarino shopping apple windows nuvem '
  + 'the and love life home star blue red black white gold real point free sky').split(' '));

/** Quais letras a palavra tem, um bit para cada. Comparar isto descarta quase tudo antes da conta cara. */
const lettersIn = (s: string) => { let bits = 0; for (let i = 0; i < s.length; i++) bits |= 1 << s.charCodeAt(i) % 31; return bits; };
const bitsOn = (n: number) => { let count = 0; for (let rest = n; rest; rest &= rest - 1) count++; return count; };

/** De 0 a 1; abaixo de `need` devolve 0 sem terminar a conta. */
const similarity = (a: string, b: string, need: number, inA = lettersIn(a), inB = lettersIn(b)) => {
  if (a === b) return 1;
  const most = Math.max(a.length, b.length), allowed = most * (1 - need) + 1e-9;
  // Cada letra que só um dos lados tem custa pelo menos uma troca.
  if (Math.abs(a.length - b.length) > allowed || bitsOn(inA & ~inB) > allowed || bitsOn(inB & ~inA) > allowed) return 0;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return 1 - row[b.length] / most;
};

/** Pontuação em volta da palavra fica onde está. */
const partsOf = (s: string) => { const [, before, core, after] = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su.exec(s)!; return { before, core, after }; };
const SENTENCE_END = /[.!?…]["'”’»)]*$/;
/** Quanto o som precisa parecer: com menos que isto, a troca atrapalha mais do que ajuda. */
const ALIKE = 0.8, ALIKE_LONG = 0.86, EACH = 0.75, SHORT_SOUND = 4;

const prepare = (terms: Term[]) => terms.map(t => {
  const sound = soundOf(t.text), parts = t.text.split(' ');
  return { text: t.text, parts, sound, inSound: lettersIn(sound), sounds: parts.map(soundOf), words: parts.map(letters), plain: letters(t.text), spellings: new Set(t.also.map(letters)) };
});
/** A mesma lista serve para milhares de legendas; preparar uma vez basta. As listas nunca são mudadas no lugar. */
const prepared = new WeakMap<Term[], ReturnType<typeof prepare>>();
const preparedOf = (terms: Term[]) => {
  let ready = prepared.get(terms);
  if (!ready) { ready = prepare(terms); prepared.set(terms, ready); }
  return ready;
};

/** Procura no texto, palavra a palavra, o que parece um nome do dicionário escrito de outro jeito. */
export function findFixes(words: string[], terms: Term[]): Fix[] {
  const tokens = words.map(w => partsOf(w.trim())), found: (Fix & { score: number; size: number })[] = [];
  const known = preparedOf(terms);
  const longest = Math.max(0, ...known.map(t => t.parts.length)) + 1;
  for (let at = 0; at < tokens.length; at++) {
    // Cada trecho é preparado uma vez só e comparado com a lista inteira.
    const runs = Array.from({ length: Math.min(longest, tokens.length - at) }, (_, i) => {
      const run = tokens.slice(at, at + i + 1);
      // Vírgula ou ponto no meio separa coisas diferentes.
      if (run.some((x, k) => !x.core || k < i && /[.,;:!?…]/.test(x.after))) return null;
      const from = run.map(x => x.core).join(' '), sound = soundOf(from);
      return { from, plain: letters(from), sound, inSound: lettersIn(sound), sounds: run.map(x => soundOf(x.core)) };
    });
    for (const t of known) for (let n = t.parts.length, count = Math.max(1, n - 1); count <= n + 1; count++) {
      const run = runs[count - 1];
      if (!run) continue;
      const { from, plain, sound } = run;
      if (from === t.text) { found.push({ at, count, from, to: t.text, sure: true, score: 3, size: t.sound.length }); continue; }
      const same = plain === t.plain, spelled = t.spellings.has(plain);
      const score = same || spelled ? 2 : sound === t.sound ? 1 : similarity(sound, t.sound, count === n ? ALIKE : ALIKE_LONG, run.inSound, t.inSound);
      if (score < 2 && (t.sound.length < SHORT_SOUND || score < (count === n ? ALIKE : ALIKE_LONG))) continue;
      const common = count === 1 && COMMON.has(plain), named = count === 1 && /^\p{Lu}/u.test(from) && at > 0 && !SENTENCE_END.test(words[at - 1].trim());
      const alike = n > 1 && (score >= ALIKE_LONG || count === n && run.sounds.every((s, i) => similarity(s, t.sounds[i], EACH) >= EACH));
      found.push({ at, count, from, to: t.text, sure: spelled || named || alike || same && !common, score, size: t.sound.length });
    }
  }
  const taken = new Set<number>(), chosen: Fix[] = [];
  for (const { at, count, from, to, sure } of found.sort((a, b) => b.score - a.score || b.size - a.size || a.count - b.count)) {
    const spots = Array.from({ length: count }, (_, i) => at + i);
    if (spots.some(i => taken.has(i))) continue;
    for (const i of spots) taken.add(i);
    // O que já está certo reserva o lugar, para não ser "corrigido" por outro nome.
    if (from !== to) chosen.push({ at, count, from, to, sure });
  }
  return chosen.sort((a, b) => a.at - b.at);
}

/** Aplica trocas numa fala medida. O tempo das palavras novas é dividido dentro do tempo das antigas. */
export function fixWords(words: Word[], fixes: Fix[]): Word[] {
  const out: Word[] = [];
  let at = 0;
  for (const f of [...fixes].sort((a, b) => a.at - b.at)) {
    if (f.at < at) continue;
    out.push(...words.slice(at, f.at));
    const old = words.slice(f.at, f.at + f.count), parts = f.to.split(' '), first = old[0], last = old[old.length - 1];
    const [lead] = /^\s*/.exec(first.text)!, { before } = partsOf(first.text.trim()), { after } = partsOf(last.text.trim());
    const edge = (i: number) => old.length === parts.length ? old[i]?.start ?? last.end : first.start + (last.end - first.start) * i / parts.length;
    parts.forEach((text, i) => out.push({ text: `${i ? ' ' : lead + before}${text}${i === parts.length - 1 ? after : ''}`, start: edge(i), end: old.length === parts.length ? old[i].end : edge(i + 1) }));
    at = f.at + f.count;
  }
  return [...out, ...words.slice(at)];
}

const wordsIn = (s: string) => s.split(/\s+/).filter(Boolean);
/** O mesmo com um texto pronto; espaços e quebras de linha fora da troca ficam como estão. */
export function fixText(text: string, fixes: Fix[]): string {
  const pieces = text.split(/(\s+)/), spots = pieces.flatMap((s, i) => i % 2 === 0 && s ? [i] : []);
  for (const f of [...fixes].sort((a, b) => b.at - a.at)) {
    const first = spots[f.at], last = spots[f.at + f.count - 1];
    if (first === undefined || last === undefined) continue;
    pieces.splice(first, last - first + 1, partsOf(pieces[first]).before + f.to + partsOf(pieces[last]).after);
  }
  return pieces.join('');
}
export const fixesIn = (text: string, terms: Term[]) => findFixes(wordsIn(text), terms);

/** Tempos das palavras depois de reescrever a legenda: o que não mudou continua onde estava. */
export function retime(before: string, after: string, timing: number[]): number[] {
  const a = wordsIn(before), b = wordsIn(after);
  if (timing.length !== a.length || !b.length) return [];
  let head = 0, tail = 0;
  while (head < Math.min(a.length, b.length) && a[head] === b[head]) head++;
  while (tail < Math.min(a.length, b.length) - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const from = timing[head] ?? 1, to = timing[a.length - tail] ?? 1, fresh = b.length - head - tail, old = timing.slice(head, a.length - tail);
  const middle = old.length === fresh ? old : Array.from({ length: fresh }, (_, i) => Math.round((from + (to - from) * i / fresh) * 1000) / 1000);
  return [...timing.slice(0, head), ...middle, ...timing.slice(a.length - tail)];
}

/** Nomes que convém conferir: maiúscula no meio da frase e fora do dicionário. */
export function doubtsIn(text: string, terms: Term[]): string[] {
  const known = new Set(preparedOf(terms).flatMap(t => t.words)), words = wordsIn(text);
  const loud = text === text.toUpperCase();
  return loud ? [] : [...new Set(words.flatMap((w, i) => {
    const { core } = partsOf(w);
    return i && core.length > 2 && /^\p{Lu}/u.test(core) && !SENTENCE_END.test(words[i - 1]) && !known.has(letters(core)) ? [core] : [];
  }))];
}

/** Troca um texto por outro. `whole`: só a palavra inteira, para "bela" não mexer em "belamente". */
export function replaceText(text: string, find: string, to: string, whole = true): string {
  if (!find.trim()) return text;
  const safe = find.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return text.replace(new RegExp(whole ? `(?<![\\p{L}\\p{N}])${safe}(?![\\p{L}\\p{N}])` : safe, 'giu'), () => to.trim());
}
