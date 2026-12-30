// Plugins que mexem na edição. O código do plugin recebe uma cópia reduzida do projeto e devolve outra;
// aqui se confere, campo por campo, se cada mudança cabe no que a pessoa permitiu. O que não estiver nas listas é recusado.
import { makeClip, makeSide } from './project';
import type { AnimatedProp, Clip, Project, Side } from './types';
import { validateProject } from './validate';

export const PERMISSIONS = {
  texts: 'Ler e mudar os textos e as legendas', timeline: 'Mover, aparar, dividir e apagar clipes', look: 'Mudar enquadramento, cor, efeitos e transições',
  sound: 'Mudar volume e efeitos de som dos clipes', markers: 'Pôr e tirar marcadores', names: 'Ler os nomes das mídias e das trilhas',
} as const;
export type Permission = keyof typeof PERMISSIONS;
export type Value = string | number | boolean;
export interface Option { key: string; label: string; type: 'number' | 'text' | 'check' | 'choice'; default: Value; min?: number; max?: number; choices?: string[] }
export interface Manifest { id: string; name: string; version: string; author: string; description: string; permissions: Permission[]; options: Option[] }
export interface Tool extends Manifest { code: string }

/** `reason` é traduzido na tela; `detail` aparece como veio. */
export class ToolError extends Error { override name = 'ToolError'; constructor(readonly reason: string, readonly detail = '') { super(detail ? `${reason}: ${detail}` : reason); } }
export const TOOL_FILE = /\.flipcutplugin$/i;
export const TOOL_LIMIT = 256 * 1024;

const line = (v: unknown, most: number, what: string, needed = true) => { if (typeof v !== 'string' || needed && !v.trim() || v.length > most) throw new ToolError('manifesto inválido', what); return v.replace(/\p{Cc}|\p{Bidi_Control}/gu, ' ').trim(); };

function readOption(v: unknown): Option {
  if (!v || typeof v !== 'object') throw new ToolError('manifesto inválido', 'options');
  const o = v as Record<string, unknown>, key = line(o.key, 40, 'options.key'), label = line(o.label, 80, 'options.label');
  if (!/^[a-z]\w*$/i.test(key)) throw new ToolError('manifesto inválido', 'options.key');
  if (o.type === 'number') {
    const [def, min, max] = [o.default, o.min, o.max].map(Number);
    if (![def, min, max].every(Number.isFinite) || min > max) throw new ToolError('manifesto inválido', key);
    return { key, label, type: 'number', default: Math.min(max, Math.max(min, def)), min, max };
  }
  if (o.type === 'check') return { key, label, type: 'check', default: o.default === true };
  if (o.type === 'text') return { key, label, type: 'text', default: line(o.default ?? '', 500, key, false) };
  if (o.type === 'choice' && Array.isArray(o.choices) && o.choices.length && o.choices.length <= 50) { const choices = o.choices.map(c => line(c, 80, key)); return { key, label, type: 'choice', choices, default: choices.find(c => c === o.default) ?? choices[0] }; }
  throw new ToolError('manifesto inválido', key);
}

/** O arquivo começa com o manifesto em JSON dentro de um comentário, e o resto é o código. */
export function parseTool(text: string): Tool {
  if (text.length > TOOL_LIMIT) throw new ToolError('plugin grande demais');
  const m = /^\uFEFF?\s*\/\*\s*(\{[\s\S]*?\})\s*\*\//.exec(text);
  if (!m) throw new ToolError('sem manifesto no começo do arquivo');
  let v: Record<string, unknown>;
  try { v = JSON.parse(m[1]); } catch { throw new ToolError('manifesto com JSON inválido'); }
  if (v.flipcut !== 1) throw new ToolError('feito para outra versão do FlipCut');
  const id = line(v.id, 60, 'id'), asked = v.permissions, options = v.options ?? [];
  if (!/^[a-z0-9][a-z0-9.-]*$/.test(id)) throw new ToolError('manifesto inválido', 'id');
  if (!Array.isArray(asked) || !Array.isArray(options) || options.length > 20) throw new ToolError('manifesto inválido', 'permissions');
  const unknown = asked.find(p => typeof p !== 'string' || !Object.hasOwn(PERMISSIONS, p));
  if (unknown !== undefined) throw new ToolError('permissão que não existe', String(unknown).slice(0, 40));
  const list = options.map(readOption);
  if (new Set(list.map(o => o.key)).size !== list.length) throw new ToolError('manifesto inválido', 'options');
  return { id, name: line(v.name, 60, 'name'), version: line(v.version, 20, 'version'), author: line(v.author ?? '', 60, 'author', false), description: line(v.description ?? '', 400, 'description', false),
    permissions: (Object.keys(PERMISSIONS) as Permission[]).filter(p => asked.includes(p)), options: list, code: text.slice(m[0].length) };
}

type Area = Permission | 'never';
type SideKey = keyof Side;
/** De quem é cada campo de um lado do clipe. Um campo novo sem dono aqui não compila. */
const SIDE_AREAS: Record<Exclude<SideKey, 'keys'>, Area> = {
  mediaId: 'never', scene: 'never', fill: 'never', adjust: 'never', profile: 'look',
  text: 'texts', timing: 'texts', textColor: 'texts', textFont: 'texts', textStyle: 'texts', textBack: 'texts', textAnimation: 'texts',
  in: 'timeline', duration: 'timeline', speed: 'timeline',
  keepPitch: 'sound', fadeIn: 'sound', fadeOut: 'sound', voice: 'sound', pan: 'sound', eq: 'sound', audio: 'sound', volume: 'sound',
  showIn: 'look', showOut: 'look', curveIn: 'look', curveOut: 'look', mirror: 'look', blend: 'look', blur: 'look', fillBlur: 'look', nodes: 'look', effects: 'look', mask: 'look', chroma: 'look',
  scale: 'look', x: 'look', y: 'look', rotation: 'look', tiltX: 'look', tiltY: 'look', depth: 'look', opacity: 'look',
};
const CLIP_AREAS: Record<Exclude<keyof Clip, 'id' | 'sides'>, Area> = { start: 'timeline', active: 'timeline', linked: 'timeline', transition: 'look' };

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Comparação que não liga para a ordem dos campos nem para sobras de arredondamento. */
function same(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (isObject(a) && isObject(b)) return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => same(a[k], b[k]));
  return a === b;
}

/** O que o plugin vê. Sem imagem, sem som, sem caminhos de arquivo; textos e nomes só com permissão. */
export function viewFor(p: Project, granted: readonly Permission[]) {
  const can = (x: Permission) => granted.includes(x);
  const clip = (c: Clip) => { const out = structuredClone(c); for (const s of out.sides) if (s) { delete s.fill; if (s.scene) s.scene = null; if (!can('texts') && s.text) { s.text = ''; s.timing = []; } } return out; };
  return { width: p.width, height: p.height, fps: p.fps, markers: [...p.markers],
    media: p.media.map(m => ({ id: m.id, kind: m.kind, duration: m.duration, width: m.width, height: m.height, hasAudio: m.hasAudio, name: can('names') ? m.name : '' })),
    tracks: p.tracks.map(t => ({ id: t.id, kind: t.kind, name: can('names') ? t.name : '', clips: t.clips.map(clip) })) };
}
export type ProjectView = ReturnType<typeof viewFor>;

export const CHANGES = { removed: 'Clipes apagados', added: 'Clipes novos', moved: 'Clipes movidos ou aparados', texts: 'Textos mudados', look: 'Clipes com imagem mudada', sound: 'Clipes com som mudado', markers: 'Marcadores mudados' } as const;
export type Change = keyof typeof CHANGES;
export interface Outcome { project: Project; changes: { change: Change; count: number }[]; /** Antes e depois de cada texto. */ texts: { at: number; before: string; after: string }[] }

const MOST_CLIPS = 20_000;

/** Aplica no projeto de verdade só o que foi permitido. Uma mudança fora da permissão recusa tudo. */
export function applyResult(p: Project, granted: readonly Permission[], returned: unknown): Outcome {
  const seen = viewFor(p, granted), counts = new Map<Change, number>(), texts: Outcome['texts'] = [], count = (c: Change, n = 1) => counts.set(c, (counts.get(c) ?? 0) + n);
  const need = (area: Area, what: string) => { if (area === 'never' || !granted.includes(area)) throw new ToolError('tentou mudar sem permissão', what); };
  if (!isObject(returned)) throw new ToolError('não devolveu o projeto');
  const { markers, tracks, ...rest } = returned, { markers: oldMarkers, tracks: oldTracks, ...oldRest } = seen;
  for (const key of new Set([...Object.keys(rest), ...Object.keys(oldRest)])) if (!same(rest[key], (oldRest as Json)[key])) throw new ToolError('tentou mudar sem permissão', key.slice(0, 40));
  const out = structuredClone(p);
  if (!same(markers, oldMarkers)) {
    need('markers', 'markers');
    if (!Array.isArray(markers) || markers.length > 5000 || !markers.every(m => typeof m === 'number' && Number.isFinite(m) && m >= 0)) throw new ToolError('devolveu marcadores inválidos');
    out.markers = [...new Set(markers as number[])].sort((a, b) => a - b);
    const before = new Set(p.markers), after = new Set(out.markers);
    count('markers', [...before].filter(m => !after.has(m)).length + [...after].filter(m => !before.has(m)).length);
  }
  if (!Array.isArray(tracks) || tracks.length !== oldTracks.length) throw new ToolError('tentou mudar sem permissão', 'tracks');

  const views = new Map(oldTracks.flatMap(t => t.clips.map(c => [c.id, c] as const))), originals = new Map(p.tracks.flatMap(t => t.clips.map(c => [c.id, { clip: c, kind: t.kind, track: t.id }] as const))), used = new Set<string>();
  const side = (now: unknown, view: Side, real: Side): { side: Side; areas: Set<Permission> } => {
    if (!isObject(now)) throw new ToolError('devolveu um clipe inválido');
    const fresh = structuredClone(real) as Side, areas = new Set<Permission>();
    const put = (area: Area, what: string, set: () => void) => { need(area, what); areas.add(area as Permission); set(); };
    for (const key of new Set([...Object.keys(now), ...Object.keys(view)])) {
      if (key === 'keys') continue;
      if (!same(now[key], view[key as SideKey])) put(Object.hasOwn(SIDE_AREAS, key) ? SIDE_AREAS[key as keyof typeof SIDE_AREAS] : 'never', key.slice(0, 40), () => { (fresh as unknown as Json)[key] = now[key]; });
    }
    const keys = isObject(now.keys) ? now.keys : {};
    for (const prop of new Set([...Object.keys(keys), ...Object.keys(view.keys)])) if (!same(keys[prop], view.keys[prop as AnimatedProp])) put(!Object.hasOwn(SIDE_AREAS, prop) ? 'never' : prop === 'volume' ? 'sound' : 'look', `keys.${prop.slice(0, 40)}`, () => { (fresh.keys as Json)[prop] = keys[prop]; });
    if (areas.has('texts')) delete fresh.fill; // o texto deixou de vir do modelo
    return { side: fresh, areas };
  };
  let total = 0;
  tracks.forEach((t: unknown, n) => {
    const old = oldTracks[n];
    if (!isObject(t) || t.id !== old.id || t.kind !== old.kind || t.name !== old.name || !Array.isArray(t.clips) || Object.keys(t).some(k => !Object.hasOwn(old, k))) throw new ToolError('tentou mudar sem permissão', 'tracks');
    if ((total += t.clips.length) > MOST_CLIPS) throw new ToolError('devolveu clipes demais');
    out.tracks[n].clips = t.clips.map((c: unknown): Clip => {
      if (!isObject(c) || typeof c.id !== 'string') throw new ToolError('devolveu um clipe inválido');
      if (used.has(c.id)) throw new ToolError('devolveu clipes com o mesmo id');
      used.add(c.id);
      const isOld = originals.has(c.id), from = isOld ? c.id : c.copyOf, source = typeof from === 'string' ? originals.get(from) : undefined;
      if (!isOld) need('timeline', 'clipe novo');
      if (!source && from !== undefined) throw new ToolError('copiou um clipe que não existe');
      if (source ? (source.kind === 'audio') !== (old.kind === 'audio') : old.kind !== 'video') throw new ToolError('pôs um clipe na trilha errada');
      if (!source) need('texts', 'texto novo');
      const blank = source ? null : makeClip(makeSide(null, { text: ' ', duration: 3 })), real = source?.clip ?? blank!, view = source ? views.get(from as string)! : blank!;
      const sides = Array.isArray(c.sides) ? c.sides : [], areas = new Set<Permission>(), next = structuredClone(real);
      next.id = isOld ? c.id : crypto.randomUUID();
      if (sides.length !== 2 || (sides[1] === null) !== (view.sides[1] === null)) throw new ToolError('tentou mudar sem permissão', 'sides');
      real.sides.forEach((s, i) => { if (!s) return; const got = side(source ? sides[i] : { ...view.sides[i], ...sides[i] as object }, view.sides[i]!, s); next.sides[i] = got.side; got.areas.forEach(a => areas.add(a)); if (source && got.side.text !== s.text) texts.push({ at: next.start, before: s.text, after: String(got.side.text) }); });
      for (const key of Object.keys(c)) {
        if (key === 'id' || key === 'sides' || key === 'copyOf' && !isOld) continue;
        if (same(c[key], view[key as keyof Clip])) continue;
        const area = Object.hasOwn(CLIP_AREAS, key) ? CLIP_AREAS[key as keyof typeof CLIP_AREAS] : 'never';
        need(area, key.slice(0, 40)); areas.add(area as Permission); (next as unknown as Json)[key] = c[key];
      }
      if (isOld && source!.track !== old.id) { need('timeline', 'trilha'); areas.add('timeline'); }
      if (!isOld) { count('added'); if (!source) texts.push({ at: next.start, before: '', after: next.sides[0].text }); }
      else { if (areas.has('timeline')) count('moved'); if (areas.has('texts')) count('texts'); if (areas.has('look')) count('look'); if (areas.has('sound')) count('sound'); }
      return next;
    }).sort((a, b) => a.start - b.start);
  });
  const gone = [...originals.keys()].filter(id => !used.has(id)).length;
  if (gone) { need('timeline', 'apagar clipe'); count('removed', gone); }
  let project: Project;
  try { project = validateProject(out); } catch (e) { throw new ToolError('devolveu um projeto inválido', e instanceof Error ? e.message : ''); }
  return { project, texts, changes: (Object.keys(CHANGES) as Change[]).flatMap(change => counts.get(change) ? [{ change, count: counts.get(change)! }] : []) };
}
