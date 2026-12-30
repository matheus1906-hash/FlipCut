import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CHECKS } from '../src/core/opening';
import { FIELDS, KITS } from '../src/core/post';
import { FOLLOWS } from '../src/core/reframe';
import { END_TRACK, SAMPLE_ENDS, SAMPLE_TITLE, SEAM_TRACK, TITLE_TRACK } from '../src/core/shorts';
import { EFFECTS } from '../src/core/catalog/effects';
import { LOOKS } from '../src/core/catalog/looks';
import { AUDIO_EFFECTS } from '../src/core/catalog/audio';
import { AUDIO_PRESETS } from '../src/core/catalog/audio-presets';
import { SAMPLES } from '../src/core/catalog/samples';
import { CREW } from '../src/core/catalog/crew';
import { SONG_STYLES } from '../src/core/catalog/songs';
import { THEMES } from '../src/core/catalog/themes';
import { GRAPHICS } from '../src/core/catalog/graphics';
import { SCENES } from '../src/core/catalog/scenes';
import { TEMPLATES, buildTemplate } from '../src/core/catalog/templates';
import { TITLES } from '../src/core/catalog/titles';
import { AGENTS } from '../src/core/agents/team';
import { TRANSITIONS } from '../src/core/catalog/transitions';
import { CAPTION_FILES, CAPTION_PLACES, CAPTION_STYLES } from '../src/core/captions';
import { MODIFIERS } from '../src/core/modifiers';
import { RULES } from '../src/core/rules';
import { BACKDROPS, BODIES, CAMERAS, FINISHES, LAMPS, LAYOUTS, LIGHTS, MOTIONS, PINS, SOLIDS, TEXTURES } from '../src/core/scene';
import { closedFormat } from '../src/engine/camera';
import { FORMATS } from '../src/engine/formats';
import { LOCALES, dictionaryOf, keyOf, type Locale } from '../src/i18n';
import page from '../index.html?raw';

const sources = import.meta.glob<string>(['../src/ui/**/*.ts', '../src/core/agents/*.ts', '../src/main.ts', '../src/core/*.ts', '../src/engine/*.ts'], { query: '?raw', import: 'default', eager: true });

/** Nomes próprios, teclas e textos que só aparecem no registro técnico. */
const UNTRANSLATED = new Set(['Files', 'Mac', 'Ctrl', 'Shift', 'Del', 'Home', 'End', 'Enter', 'Numpad', 'Proxy', 'Plugins não carregados', 'Preferências não carregadas', 'Rostos não verificados', 'Arquivo não conferido', 'Linux', 'Victor Krauss = Vítor Kraus\nMercado Livre']);

/** Textos de interface escritos no código: começam com maiúscula, são mensagens de erro ou passam por `tr`. */
function textsInCode(): string[] {
  const found: string[] = [];
  for (const [path, code] of Object.entries(sources)) {
    for (const [, text] of code.matchAll(/(?:\btr|Error)\((?:[\w.?! ]+\? )?'((?:[^'\\\n]|\\.)+)'/g)) found.push(text);
    if (path.includes('/ui/')) for (const [, text] of code.matchAll(/'([A-ZÀ-Ý](?:[^'\\\n]|\\.)+)'/g)) {
      if (/[a-zà-ú]{2}/.test(text) && !/^(H \/ |Ctrl|Shift|Alt|Num|Tab)\b/.test(text) && !/^[A-Z][a-z]+[A-Z]|^M\d/.test(text)) found.push(text);
    }
  }
  for (const [, label, text] of page.matchAll(/data-t-label aria-label="([^"]+)"|data-t>([^<]+)</g)) found.push(label ?? text);
  return found.map(t => t.replaceAll('\\n', '\n')).filter(t => !UNTRANSLATED.has(t));
}

const catalog = [
  ...EFFECTS.flatMap(e => [e.label, e.category, ...e.params.map(p => p.label)]), ...TRANSITIONS.flatMap(t => [t.label, t.category]),
  // O nome comercial de um filme fotográfico é o mesmo em qualquer idioma.
  ...LOOKS.flatMap(l => [...(l.id.startsWith('film-') && l.category !== 'Clima de cinema' ? [] : [l.label]), l.category]), ...AUDIO_EFFECTS.flatMap(e => [e.label, e.category, ...e.params.flatMap(p => [p.label, ...p.steps ?? []])]), ...AUDIO_PRESETS.flatMap(x => [x.label, x.category]),
  ...GRAPHICS.flatMap(x => [x.label, x.category, x.text]), ...SCENES.flatMap(s => [s.label, s.category, ...s.make().solids.map(x => x.name)]), ...TITLES.flatMap(t => [t.label, t.category, t.text]), ...SAMPLES.flatMap(s => [s.label, s.category, s.group ?? s.category]), ...THEMES.map(t => t.label), ...SONG_STYLES, ...CREW.flatMap(c => [c.phase, c.label, c.does, c.here]), ...Object.values(AGENTS).flatMap(a => [a.name, a.does]), ...templateTexts(),
  ...MODIFIERS.flatMap(m => [m.label, m.group, ...m.params.flatMap(p => [p.label, ...p.steps ?? []])]), ...RULES.flatMap(r => [r.label, ...r.params.flatMap(p => [p.label, ...p.steps ?? []])]),
  ...[BACKDROPS, BODIES, CAMERAS, FINISHES, LAMPS, LAYOUTS, LIGHTS, MOTIONS, PINS, SOLIDS, TEXTURES].flatMap(x => Object.values(x)),
  ...Object.values(CAPTION_STYLES).map(s => s.label), ...Object.values(CAPTION_PLACES), ...Object.values(CAPTION_FILES),
  ...DEFAULT_CHECKS, ...Object.values(FOLLOWS), END_TRACK, SAMPLE_TITLE, ...SAMPLE_ENDS, SEAM_TRACK, TITLE_TRACK,
  ...Object.values(FIELDS), ...KITS.flatMap(k => [k.label, ...k.checks, ...k.texts.flatMap(t => t.fill.replace(/\{\w+\}/g, '').trim().length > 4 ? [t.fill] : [])]), 'PUBLICIDADE', 'Achado', 'Avisos', 'Título', 'Transcrição', 'Contém publicidade ou link de afiliado', 'Marque o selo de conteúdo feito com IA',
  'sem perda visível esperada', 'perda pequena estimada', 'perda visível estimada em cenas agitadas', 'perda forte estimada; prefira um vídeo mais curto ou menor',
  'este vídeo já tem uma emenda', 'o vídeo é curto demais para emendar', 'o último corte é mais curto que a emenda; escolha uma emenda menor',
  'Prévia rápida', 'WhatsApp e e-mail', 'Arquivo mestre', ...FORMATS.map(f => f.hint), ...['r3d', 'braw', 'ari', 'crm', 'nev'].map(x => closedFormat(`a.${x}`)!),
// Números, símbolos e siglas são iguais em qualquer idioma.
].filter(t => !/^[\d.]+( k?Hz| XP)?$/.test(t) && /\p{L}/u.test(t) && !/^([IV]+|[XYZ]|POV:?|R\$|REC ●|CAM|POW!|ZAP!)$/.test(t));

/** Nome, categoria e tudo que o modelo escreve na tela. */
function templateTexts() {
  const media = { id: 'v', name: 'v', kind: 'video' as const, size: 1, duration: 12, width: 1280, height: 720, hasAudio: true, thumb: '' }, found: string[] = [];
  for (const t of TEMPLATES) { found.push(t.category); buildTemplate(t, [media], new Map(), text => { found.push(text); return text; }); }
  return found;
}

const known = (dictionary: Record<string, string>, t: string) => !!(dictionary[t] ?? dictionary[keyOf(t)[0]])?.trim();
const slots = (t: string) => [...t.matchAll(/\{\w+\}/g)].map(m => m[0]).sort();

describe.each(Object.keys(LOCALES) as Locale[])('idioma %s', id => {
  const dictionary = dictionaryOf(id);
  if (process.env.MISSING && id === 'en') writeFileSync(process.env.MISSING, [...new Set([...textsInCode(), ...catalog])].filter(t => !known(dictionary, t)).map(t => t.replaceAll('\n', '\\n')).join('\n'));
  it('traduz todos os textos da interface e do catálogo', () => {
    expect([...new Set([...textsInCode(), ...catalog])].filter(t => !known(dictionary, t))).toEqual([]);
  });
  it('mantém os espaços para valores', () => {
    expect(Object.entries(dictionary).filter(([key, text]) => String(slots(key)) !== String(slots(text)))).toEqual([]);
  });
  it('não repete nomes dentro do catálogo', () => {
    for (const items of [EFFECTS, LOOKS, AUDIO_EFFECTS, AUDIO_PRESETS, SCENES, TITLES, TEMPLATES, GRAPHICS]) expect(new Set(items.map(e => { const theme = 'theme' in e ? e.theme : ''; const [base, ending] = keyOf(e.label); return (dictionary[e.label] ?? (dictionary[base] ?? base) + ending) + theme; })).size).toBe(items.length);
  });
});

it.each(Object.keys(LOCALES) as Locale[])('lê %s com fim de linha do Windows', id => {
  const text = 'pt|en|es|fr|de|ja|zh\r\nCor|a|b|c|d|e|f\r\n';
  expect(dictionaryOf(id, text)).toEqual(dictionaryOf(id, text.replaceAll('\r', '')));
  expect(dictionaryOf(id, text).Cor).toBeTruthy();
});
