// Entende o pedido escrito. Modelo linear pequeno, treinado por scripts/train-assistant.mjs; roda aqui mesmo, sem internet.
import { featuresOf, normalize } from './features';
import model from './model.json';

export const INTENTS = ['silence', 'shorten', 'beat', 'scenes', 'badshots', 'colorfix', 'cinema', 'warm', 'cold', 'mono', 'vintage', 'voice', 'level', 'duck', 'captions', 'transitions', 'motion', 'title', 'vertical', 'review'] as const;
export type Intent = (typeof INTENTS)[number];
export interface Guess { intent: Intent | null; sure: number; text: string }
export interface Request { intents: Intent[]; /** Partes que o modelo não entendeu bem, com os palpites. */ unsure: { text: string; options: Intent[] }[]; seconds: number | null }
export const MODEL_ACCURACY = model.accuracy;

const SURE = 0.5;
const SPLIT = 0.7;
let weights: Int8Array | null = null;
const load = () => weights ??= Int8Array.from(atob(model.weights), c => c.charCodeAt(0));

export function rank(text: string): { intent: string; p: number }[] {
  const w = load(), n = model.intents.length, scores = [...model.bias];
  for (const [k, v] of featuresOf(text)) for (let c = 0; c < n; c++) scores[c] += w[k * n + c] * model.scale * v;
  const top = Math.max(...scores), e = scores.map(s => Math.exp(s - top)), sum = e.reduce((a, b) => a + b, 0);
  return e.map((v, i) => ({ intent: model.intents[i], p: v / sum })).sort((a, b) => b.p - a.p);
}

/** Vários pedidos numa frase só: "tira os silêncios, coloca legenda e deixa com cara de cinema". */
const MARKS = /[,;!?\n、。，；！？]+|\.(?!\d)|そして|それから|然后|并且/, JOINERS = /(\s(?:e|and|y|et|und|depois|then|luego|puis|dann)\s)/i;
const PAIRS = /(preto|black|blanco|noir|schwarz)\s(?:e|and|y|et|und)\s(branco|white|negro|blanc|weiß)/gi;
const tidy = (parts: string[]) => parts.map(s => s.trim()).filter(s => normalize(s).length > 1);
function clauses(text: string) {
  return tidy(text.split(MARKS)).flatMap(part => {
    // "Preto e branco" é uma coisa só, e o que não é um pedido claro sozinho fica junto do vizinho.
    const pieces = part.replace(PAIRS, '$1 $2').split(JOINERS), out: string[] = [];
    for (let i = 0; i < pieces.length; i += 2) {
      const last = out.length - 1, clear = rank(pieces[i])[0].p >= SPLIT;
      if (last >= 0 && (!clear || rank(out[last])[0].p < SPLIT)) out[last] += pieces[i - 1] + pieces[i]; else out.push(pieces[i]);
    }
    return tidy(out);
  });
}

const UNITS: [RegExp, number][] = [[/(\d+(?:[.,]\d+)?)\s*(?:min|分)/i, 60], [/(\d+(?:[.,]\d+)?)\s*(?:s\b|seg|sec|sek|秒)/i, 1]];
export function secondsIn(text: string): number | null {
  let total = 0;
  for (const [re, factor] of UNITS) { const found = re.exec(text.normalize('NFKC')); if (found) total += Number(found[1].replace(',', '.')) * factor; }
  return total > 0 ? total : /\b(um|one|un|une|einen?) minut/i.test(text) || /一分/.test(text) ? 60 : null;
}

export function understand(text: string): Request {
  const parts = clauses(text), whole = rank(text), found = new Set<Intent>(), unsure: Request['unsure'] = [];
  const known = (v: string): v is Intent => (INTENTS as readonly string[]).includes(v);
  // A frase inteira tem prioridade quando é clara e curta: dividir "clareia e corrige" só criaria dúvida.
  if (parts.length <= 1) parts.splice(0, parts.length, text);
  for (const part of parts) {
    const guesses = parts.length === 1 ? whole : rank(part), [best] = guesses;
    if (best.p >= SURE) { if (known(best.intent)) found.add(best.intent); continue; }
    const options = guesses.slice(0, 3).map(g => g.intent).filter(known);
    if (options.length && normalize(part).length > 2) unsure.push({ text: part, options });
  }
  return { intents: [...found], unsure, seconds: secondsIn(text) };
}
