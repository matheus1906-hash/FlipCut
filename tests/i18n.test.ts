import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../src/core/catalog/effects';
import { LOOKS } from '../src/core/catalog/looks';
import { TRANSITIONS } from '../src/core/catalog/transitions';
import { FORMATS } from '../src/engine/formats';
import { LOCALES, dictionaryOf, type Locale } from '../src/i18n';
import page from '../index.html?raw';

const sources = import.meta.glob<string>(['../src/ui/*.ts', '../src/main.ts', '../src/core/*.ts', '../src/engine/*.ts'], { query: '?raw', import: 'default', eager: true });

/** Nomes próprios, teclas e textos que só aparecem no registro técnico. */
const UNTRANSLATED = new Set(['Files', 'Mac', 'Ctrl', 'Shift', 'Del', 'Home', 'End', 'Enter', 'Proxy', 'Preferências não carregadas']);

/** Textos de interface escritos no código: começam com maiúscula, são mensagens de erro ou passam por `tr`. */
function textsInCode(): string[] {
  const found: string[] = [];
  for (const [path, code] of Object.entries(sources)) {
    for (const [, text] of code.matchAll(/(?:\btr|Error)\((?:[\w.?! ]+\? )?'((?:[^'\\\n]|\\.)+)'/g)) found.push(text);
    if (path.includes('/ui/')) for (const [, text] of code.matchAll(/'([A-ZÀ-Ý](?:[^'\\\n]|\\.)+)'/g)) {
      if (/[a-zà-ú]{2}/.test(text) && !/^[A-Z][a-z]+[A-Z]|^M\d/.test(text)) found.push(text);
    }
  }
  for (const [, label, text] of page.matchAll(/data-t-label aria-label="([^"]+)"|data-t>([^<]+)</g)) found.push(label ?? text);
  return found.filter(t => !UNTRANSLATED.has(t));
}

const catalog = [
  ...EFFECTS.flatMap(e => [e.label, e.category, ...e.params.map(p => p.label)]), ...TRANSITIONS.flatMap(t => [t.label, t.category]),
  ...LOOKS.map(l => l.label), ...FORMATS.map(f => f.hint),
].map(t => t.replace(/ [→←↓↑↘↗↙↖]$/, ''));

const slots = (t: string) => [...t.matchAll(/\{\w+\}/g)].map(m => m[0]).sort();

describe.each(Object.keys(LOCALES) as Locale[])('idioma %s', id => {
  const dictionary = dictionaryOf(id);
  it('traduz todos os textos da interface e do catálogo', () => {
    expect([...new Set([...textsInCode(), ...catalog])].filter(t => !dictionary[t]?.trim())).toEqual([]);
  });
  it('mantém os espaços para valores', () => {
    expect(Object.entries(dictionary).filter(([key, text]) => String(slots(key)) !== String(slots(text)))).toEqual([]);
  });
  it('não repete nomes dentro do catálogo', () => {
    for (const items of [EFFECTS, LOOKS]) expect(new Set(items.map(e => dictionary[e.label])).size).toBe(items.length);
  });
});

it.each(Object.keys(LOCALES) as Locale[])('lê %s com fim de linha do Windows', id => {
  const text = 'pt|en|es|fr|de|ja|zh\r\nCor|a|b|c|d|e|f\r\n';
  expect(dictionaryOf(id, text)).toEqual(dictionaryOf(id, text.replaceAll('\r', '')));
  expect(dictionaryOf(id, text).Cor).toBeTruthy();
});
