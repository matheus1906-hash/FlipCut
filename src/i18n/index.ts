// Os textos do código, em português, são as chaves. As traduções ficam em strings.txt, uma linha por texto.
import table from './strings.txt?raw';

type Dictionary = Record<string, string>;

export const LOCALES = { pt: 'Português', en: 'English', es: 'Español', fr: 'Français', de: 'Deutsch', ja: '日本語', zh: '中文' } as const;
export type Locale = keyof typeof LOCALES;
const KEY = 'flipcut-idioma';
const TAGS: Record<Locale, string> = { pt: 'pt-BR', en: 'en', es: 'es', fr: 'fr', de: 'de', ja: 'ja', zh: 'zh-CN' };

/** Aceita os dois tipos de fim de linha: o Git do Windows pode trocar um pelo outro ao baixar o código. */
export function dictionaryOf(to: Locale, text = table): Dictionary {
  const [header, ...lines] = text.trim().split(/\r?\n/).filter(l => !l.startsWith('#')).map(l => l.replaceAll('\\n', '\n').split('|'));
  const column = header.indexOf(to);
  return Object.fromEntries(lines.map(cells => [cells[0], cells[column]]));
}

let current: Locale = 'pt';
let dictionary: Dictionary = {};
const isLocale = (v: string | null | undefined): v is Locale => !!v && Object.hasOwn(LOCALES, v);

export const locale = () => current;
export const localeTag = () => TAGS[current];

/** Setas e números finais são iguais em qualquer idioma: "Empurrar →" e "Ganho 2" usam "Empurrar" e "Ganho". */
export function keyOf(text: string): [base: string, ending: string] {
  const [, base, ending = ''] = /^(.*?)( (?:[→←↓↑↘↗↙↖]|\d+))?$/s.exec(text)!;
  return [base, ending];
}

/** Traduz um texto. `{nome}` é trocado pelo valor correspondente. */
export function tr(text: string, values: Record<string, string | number> = {}): string {
  const [base, ending] = Object.hasOwn(dictionary, text) ? [text, ''] : keyOf(text);
  const found = (Object.hasOwn(dictionary, base) ? dictionary[base] : base) + ending;
  return found.replace(/\{(\w+)\}/g, (all, name: string) => name in values ? String(values[name]) : all);
}

export const formatNumber = (v: number, digits = 0) =>
  v.toLocaleString(TAGS[current], { minimumFractionDigits: 0, maximumFractionDigits: digits });

/** Idioma escolhido antes ou, na primeira vez, o do computador. */
export function preferredLocale(): Locale {
  const saved = localStorage.getItem(KEY);
  if (isLocale(saved)) return saved;
  return navigator.languages.map(l => l.slice(0, 2).toLowerCase()).find(isLocale) ?? 'en';
}

export function setLocale(next: Locale) {
  dictionary = dictionaryOf(next);
  current = next;
  localStorage.setItem(KEY, next);
  document.documentElement.lang = TAGS[next];
  translatePage();
}

const originals = new WeakMap<Element, Map<string, string>>();

/** Textos fixos do index.html: conteúdo de `data-t` e atributos `aria-label`. */
function translatePage() {
  for (const el of document.querySelectorAll<HTMLElement>('[data-t], [data-t-label]')) {
    let texts = originals.get(el);
    if (!texts) {
      texts = new Map();
      if ('t' in el.dataset) texts.set('', el.textContent!.trim());
      if ('tLabel' in el.dataset) texts.set('aria-label', el.getAttribute('aria-label')!);
      originals.set(el, texts);
    }
    for (const [attribute, text] of texts) {
      if (attribute) el.setAttribute(attribute, tr(text)); else el.textContent = tr(text);
    }
  }
}
