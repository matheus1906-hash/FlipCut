// Lê plugins de formatos abertos: efeitos ISF (.fs) e transições gl-transitions (.glsl).
// Um plugin é só código de placa de vídeo: não tem como ler arquivos, acessar a rede nem mexer no programa.
import type { EffectParam, EffectType, TransitionType } from './catalog/define';

export const PLUGIN_LIMIT = 200_000;
const MAX_PARAMS = 24;
export type Plugin = { kind: 'effect'; type: EffectType } | { kind: 'transition'; type: TransitionType };

const slug = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'plugin';
const spaced = (name: string) => name.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/_+/g, ' ').trim().slice(0, 60);
const title = (text: string) => { const s = spaced(text); return s.charAt(0).toUpperCase() + s.slice(1); };
const withoutComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, '').replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n').trim();
const word = /^[A-Za-z_]\w{0,63}$/;

export function parsePlugin(fileName: string, text: string): Plugin {
  if (text.length > PLUGIN_LIMIT) throw new Error('plugin grande demais');
  const name = fileName.replace(/^.*[\\/]/, '').replace(/\.\w+$/, '');
  return /vec4\s+transition\s*\(/.test(text) && !/^\s*\/\*\s*\{/.test(text)
    ? { kind: 'transition', type: readTransition(name, text) } : { kind: 'effect', type: readIsf(name, text) };
}

// Transições: https://gl-transitions.com

const NUMBER = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?';
const CONSTANT = new RegExp(`^(?:true|false|${NUMBER}|(?:i?vec[234])\\s*\\(\\s*${NUMBER}(?:\\s*,\\s*${NUMBER})*\\s*\\))$`, 'i');

function readTransition(name: string, text: string): TransitionType {
  const module = withoutComments(text.replace(/uniform\s+(\w+)\s+(\w+)\s*(?:=\s*([^;]+))?;[ \t]*(?:\/\/([^\n]*)|\/\*([\s\S]*?)\*\/)?/g, (_, type: string, id: string, inline?: string, line?: string, block?: string) => {
    if (type === 'sampler2D') throw new Error('este plugin usa imagens externas');
    const value = (inline ?? /=\s*([^;]+)/.exec(line ?? block ?? '')?.[1] ?? '').trim();
    const start = CONSTANT.test(value) ? value : (/^(?:true|false|i?vec[234]\s*\([^()]*\)|[-+.\d]+)/.exec(value)?.[0] ?? '');
    if (!CONSTANT.test(start)) throw new Error('plugin com valor inicial desconhecido');
    const safe = /^\w*vec/.test(start) || type === 'bool' ? start : `${type}(${start})`;
    return `const ${type} ${id} = ${safe};`;
  }));
  return { id: `glt-${slug(name)}`, label: title(name), category: 'Plugins', module, code: '', credit: /Author:\s*([^\n]+)/i.exec(text)?.[1].trim().slice(0, 100) };
}

// Efeitos: https://isf.video

interface IsfInput { NAME?: unknown; TYPE?: unknown; LABEL?: unknown; DEFAULT?: unknown; MIN?: unknown; MAX?: unknown; LABELS?: unknown; VALUES?: unknown }
const numbers = (v: unknown, count: number, fallback: number) =>
  Array.from({ length: count }, (_, i) => Array.isArray(v) && Number.isFinite(v[i]) ? Number(v[i]) : typeof v === 'number' ? v : fallback);

function readIsf(name: string, text: string): EffectType {
  const header = /^\s*\/\*([\s\S]*?)\*\//.exec(text);
  let info: { INPUTS?: IsfInput[]; PASSES?: { TARGET?: string; PERSISTENT?: boolean }[]; IMPORTED?: object; CREDIT?: unknown };
  try { info = JSON.parse(header![1]) as typeof info; } catch { throw new Error('não é um plugin ISF nem gl-transitions'); }
  if (info.PASSES?.some(x => x.TARGET) || Object.keys(info.IMPORTED ?? {}).length) throw new Error('este plugin usa várias passagens, que o FlipCut ainda não aceita');
  const params: EffectParam[] = [], names: string[] = [];
  let images = 0;
  const add = (q: EffectParam) => { params.push(q); return `flipP${params.length - 1}`; };
  for (const input of info.INPUTS ?? []) {
    const id = String(input.NAME), label = title(typeof input.LABEL === 'string' ? input.LABEL : id);
    if (!word.test(id)) throw new Error('plugin com nome de controle inválido');
    const [min, max, start] = [input.MIN, input.MAX, input.DEFAULT];
    switch (input.TYPE) {
      case 'image': if (id !== 'inputImage' || images++) throw new Error('este plugin usa imagens externas'); break;
      case 'float': {
        const from = numbers(min, 1, 0)[0], to = Math.max(from + 1e-3, numbers(max, 1, 1)[0]);
        names.push(`#define ${id} ${add({ label, min: from, max: to, initial: Math.min(to, Math.max(from, numbers(start, 1, from)[0])) })}`);
        break;
      }
      case 'bool': case 'event': names.push(`#define ${id} (${add({ label, min: 0, max: 1, initial: start ? 1 : 0, steps: ['Não', 'Sim'] })} > .5)`); break;
      case 'long': {
        const values = Array.isArray(input.VALUES) ? input.VALUES.map(Number).slice(0, 64) : [], steps = Array.isArray(input.LABELS) ? input.LABELS.map(String) : values.map(String);
        if (!values.length || values.some(v => !Number.isInteger(v))) throw new Error('plugin com lista de opções inválida');
        const p = add({ label, min: 0, max: values.length - 1 || 1, initial: Math.max(0, values.indexOf(Number(start))), steps: values.map((v, i) => steps[i] ?? String(v)) });
        names.push(`#define ${id} (${values.slice(0, -1).map((v, i) => `${p} < ${i}.5 ? ${v} : `).join('')}${values[values.length - 1]})`);
        break;
      }
      case 'color': {
        const rgba = numbers(start, 4, 1);
        names.push(`#define ${id} vec4(${['R', 'G', 'B', 'A'].map((c, i) => add({ label: `${label} ${c}`, min: 0, max: 1, initial: Math.min(1, Math.max(0, rgba[i])) })).join(', ')})`);
        break;
      }
      case 'point2D': {
        const [a, b, c] = [numbers(min, 2, 0), numbers(max, 2, 1), numbers(start, 2, 0.5)];
        // Sem limites declarados, o ponto vem em pixels: o controle vai de 0 a 1 e o código recebe a conversão.
        const inPixels = !Array.isArray(max) && c.some(v => v > 1);
        const parts = ['X', 'Y'].map((axis, i) => add({ label: `${label} ${axis}`, min: a[i], max: Math.max(a[i] + 1e-3, b[i]), initial: inPixels ? 0.5 : Math.min(b[i], Math.max(a[i], c[i])) }));
        names.push(`#define ${id} (vec2(${parts.join(', ')})${inPixels || !Array.isArray(max) && !info.INPUTS?.length ? ' * RENDERSIZE' : ''})`);
        break;
      }
      default: throw new Error('este plugin usa um tipo de controle não aceito');
    }
    if (params.length > MAX_PARAMS) throw new Error('plugin com controles demais');
  }
  // Geradores cobrem a imagem: o controle permite misturar com o clipe.
  const blend = images ? '1.' : add({ label: 'Mistura', min: 0, max: 1, initial: 1 });
  const body = withoutComments(text.slice(header![0].length)).replace(/^\s*(?:varying|uniform|precision|#version|#extension)\b[^\n]*$/gm, '')
    .replace(/\bvoid\s+main\s*\(\s*(?:void)?\s*\)/, 'void isfMain()').replace(/\btexture2D(?:Rect)?\s*\(\s*inputImage\s*,/g, 'isfAt(');
  if (!body.includes('isfMain')) throw new Error('não é um plugin ISF nem gl-transitions');
  return { id: `isf-${slug(name)}`, label: title(name), category: 'Plugins', params, module: `${names.join('\n')}\n${body}`,
    code: blend, credit: typeof info.CREDIT === 'string' ? info.CREDIT.slice(0, 100) : undefined };
}

/** Só o que o projeto usa vai para os processos de exportação. */
export interface PluginSet { effects: EffectType[]; transitions: TransitionType[] }
