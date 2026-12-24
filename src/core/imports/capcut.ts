// Projeto do CapCut para computador (arquivo draft_content.json ou draft_info.json). O formato não é documentado pela empresa;
// a leitura segue o que a comunidade já descobriu e aceita campos a mais, a menos ou fora do lugar.
import { defaultValues, effectById } from '../catalog/effects';
import { LOOKS } from '../catalog/looks';
import { clamp, makeClip, makeNode, makeSide, neutralCurves, neutralKey } from '../project';
import type { AnimatedProp, Clip, Effect, Keyframe, Side, TextFont, TextStyle } from '../types';
import { arr, assemble, baseName, numb, obj, str, wantedMedia, Report, type ImportedEdit, type Json, type Lane, type Wanted } from './edit';
import { matchBlend, matchEffect, matchLook, matchTextMove, matchTransition } from './names';

export const CAPCUT_FILES = /^(draft_content|draft_info)\.json$/i;
const US = 1e6;
/** Tamanho de letra do CapCut que equivale à escala 1 daqui. */
const TEXT_SIZE = 12;
const INTRO = 0.5;

export class ProtectedDraft extends Error { constructor() { super('esta versão do CapCut guarda o projeto cifrado, e nenhum outro programa consegue ler'); } }

export function readDraft(text: string): Json {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new ProtectedDraft(); }
  const draft = obj(data);
  if (!Array.isArray(draft.tracks) || !draft.materials) throw new Error('este arquivo não é um projeto do CapCut');
  return draft;
}

const hexOf = (v: unknown, fallback: string) => {
  if (Array.isArray(v) && v.length >= 3) return `#${v.slice(0, 3).map(x => Math.round(clamp(numb(x), 0, 1) * 255).toString(16).padStart(2, '0')).join('')}`;
  const s = str(v).replace(/^#(?:[0-9a-f]{2})?([0-9a-f]{6})$/i, '#$1').toLowerCase();
  return /^#[0-9a-f]{6}$/.test(s) ? s : fallback;
};
export const effectNamed = (id: string, strength?: number): Effect => {
  const type = effectById(id)!, values = defaultValues(type);
  if (strength !== undefined && type.params[0]) values[0] = type.params[0].min + (type.params[0].max - type.params[0].min) * clamp(strength, 0, 1);
  return { type: id, on: true, values };
};
const lookNode = (id: string, mix: number) => {
  const look = LOOKS.find(l => l.id === id)!;
  return { ...makeNode(look.label), ...look.recipe, curves: { ...neutralCurves(), ...look.recipe.curves }, mix: clamp(mix, 0, 1) };
};
const fontOf = (path: string): TextFont => {
  const rows: [RegExp, TextFont][] = [[/impact|anton|heavy|black/i, 'impact'], [/bebas|poster|condensed/i, 'poster'], [/oswald|narrow/i, 'narrow'], [/playfair|serif|times|georgia|didot|bodoni/i, 'elegant'], [/pacifico|script|lobster|cursive/i, 'script'], [/caveat|hand|write|brush/i, 'hand'], [/mono|courier|type/i, 'mono'], [/marker/i, 'marker'], [/comic|bangers|cartoon/i, 'comic'], [/pixel|8bit|press/i, 'pixel'], [/cinzel|trajan|roman/i, 'epic']];
  return rows.find(([r]) => r.test(path))?.[1] ?? 'sans';
};

const KEYS: Record<string, [AnimatedProp, (v: number) => number]> = {
  KFTypeScaleX: ['scale', v => v], KFTypeUniformScale: ['scale', v => v], KFTypePositionX: ['x', v => v / 2], KFTypePositionY: ['y', v => -v / 2],
  KFTypeRotation: ['rotation', v => v], KFTypeAlpha: ['opacity', v => clamp(v, 0, 1)], KFTypeVolume: ['volume', v => clamp(v, 0, 4)],
};

class Draft {
  readonly report = new Report();
  readonly wanted: Wanted[] = [];
  private byId = new Map<string, { slot: string; item: Json }>();
  private media = new Map<string, Wanted>();
  readonly width: number; readonly height: number; readonly fps: number;

  constructor(private draft: Json) {
    for (const [slot, items] of Object.entries(obj(draft.materials))) for (const item of arr(items)) this.byId.set(str(item.id), { slot, item });
    const canvas = obj(draft.canvas_config);
    this.width = Math.round(clamp(numb(canvas.width, 1920) || 1920, 16, 8192)); this.height = Math.round(clamp(numb(canvas.height, 1080) || 1080, 16, 8192));
    this.fps = clamp(numb(draft.fps, 30) || 30, 1, 240);
  }

  read(name: string): ImportedEdit {
    const lanes: Lane[] = [], tracks = arr(this.draft.tracks);
    // A trilha principal vem primeiro; as outras sobem na ordem em que são desenhadas.
    const base = tracks.findIndex(t => t.type === 'video' && !numb(t.flag)), first = base < 0 ? tracks.findIndex(t => t.type === 'video') : base;
    const order = tracks.map((track, i) => ({ track, i, z: Math.max(0, ...arr(track.segments).map(s => numb(s.track_render_index) * 1e5 + numb(s.render_index))) })).sort((a, b) => Number(b.i === first) - Number(a.i === first) || a.z - b.z || a.i - b.i);
    for (const { track } of order) {
      const audio = track.type === 'audio', muted = (numb(track.attribute) & 1) === 1;
      const clips = arr(track.segments).flatMap(s => { const c = this.clip(str(track.type), s); return c ? [c] : []; }).sort((a, b) => a.start - b.start);
      this.shiftTransitions(clips);
      lanes.push({ kind: audio ? 'audio' : 'video', name: str(track.name), clips, muted });
    }
    if (!lanes.some(l => l.clips.length)) throw new Error('este projeto do CapCut está vazio');
    // Sem trilha de vídeo, o texto ou o efeito não pode ocupar a principal, que não aceita buracos no meio.
    if (first < 0) lanes.unshift({ kind: 'video', name: '', clips: [makeClip(makeSide(null, { adjust: true, duration: 0.1 }))] });
    return assemble(name || str(this.draft.name), { width: this.width, height: this.height, fps: this.fps }, lanes, this.wanted, this.report, []);
  }

  /** No CapCut a transição pertence ao clipe que sai; aqui, ao que entra. */
  private leaving = new Map<Clip, Clip['transition']>();
  private shiftTransitions(clips: Clip[]) { clips.forEach((c, i) => { const t = this.leaving.get(c), next = clips[i + 1]; if (t && next) next.transition = t; }); }

  private refs(segment: Json) { return Array.isArray(segment.extra_material_refs) ? segment.extra_material_refs.flatMap(id => { const m = this.byId.get(str(id)); return m ? [m] : []; }) : []; }

  private clip(type: string, segment: Json): Clip | null {
    const range = obj(segment.target_timerange), start = Math.max(0, numb(range.start) / US), duration = numb(range.duration) / US;
    if (duration < 0.03) return null;
    const material = this.byId.get(str(segment.material_id)), side = makeSide(null, { duration: Math.max(0.1, duration) });
    const refs = this.refs(segment);
    let ok = true;
    if (type === 'effect' || type === 'filter') ok = this.adjustment(side, material?.item ?? {}, type);
    else if (type === 'text') ok = this.text(side, material, refs);
    else if (type === 'sticker') this.sticker(side, material?.item ?? {});
    else if (type === 'audio' || type === 'video') ok = this.footage(side, material?.item ?? {}, segment, type);
    else { this.report.add('Outros elementos', 'lost', type); ok = false; }
    if (!ok) return null;
    if (type !== 'effect' && type !== 'filter') this.place(side, segment, type === 'text' || type === 'sticker');
    const clip = makeClip(side, { start });
    for (const ref of refs) this.extra(clip, side, ref, segment);
    if (segment.visible === false) side.opacity = 0;
    return clip;
  }

  private footage(side: Side, item: Json, segment: Json, type: string) {
    const path = str(item.path, 2000) || str(item.media_path, 2000), file = baseName(path) || str(item.material_name) || str(item.name), key = path || str(item.id);
    if (!file) { this.report.add('Clipes sem arquivo', 'lost'); return false; }
    let found = this.media.get(key);
    if (!found) {
      const photo = item.type === 'photo';
      found = wantedMedia(file, { duration: photo ? 0 : clamp(numb(item.duration) / US, 0, 86_400), width: clamp(numb(item.width), 0, 32_768), height: clamp(numb(item.height), 0, 32_768), hasAudio: type === 'audio' || item.has_audio === true,
        ...type === 'audio' ? { kind: 'audio' as const } : photo ? { kind: 'image' as const } : { kind: 'video' as const } });
      this.media.set(key, found); this.wanted.push(found);
    }
    const source = obj(segment.source_timerange), still = found.media.kind === 'image';
    side.mediaId = found.media.id;
    side.speed = still ? 1 : clamp(numb(segment.speed, 1) || 1, 0.1, 10);
    side.in = still ? 0 : Math.max(0, numb(source.start) / US);
    side.volume = clamp(numb(segment.volume, 1), 0, 4);
    if (segment.reverse === true) this.report.add('Vídeo de trás para frente', 'lost', file);
    this.crop(side, obj(item.crop), found);
    if (numb(obj(item.matting).flag) > 0) this.report.add('Fundo removido por IA', 'lost', file);
    this.report.add(type === 'audio' ? 'Sons e músicas' : still ? 'Fotos' : 'Vídeos cortados', 'full');
    return true;
  }

  /** O corte da imagem vira um recorte, com o tamanho e o lugar compensados. */
  private crop(side: Side, c: Json, { media: { width, height } }: Wanted) {
    const [x0, y0, x1, y1] = [numb(c.upper_left_x), numb(c.upper_left_y), numb(c.lower_right_x, 1), numb(c.lower_right_y, 1)], w = x1 - x0, h = y1 - y0;
    if (w <= 0.01 || h <= 0.01 || w > 0.999 && h > 0.999) return;
    side.mask = { shape: 'rect', x: (x0 + x1) / 2, y: (y0 + y1) / 2, width: w, height: h, rotation: 0, feather: 0, invert: false };
    if (width && height) {
      const all = Math.min(this.width / width, this.height / height), part = Math.min(this.width / (width * w), this.height / (height * h));
      side.scale = part / all;
      side.x = (0.5 - side.mask.x) * width * part / this.width; side.y = (0.5 - side.mask.y) * height * part / this.height;
    }
    this.report.add('Imagens recortadas', 'full');
  }

  private place(side: Side, segment: Json, text: boolean) {
    const clip = obj(segment.clip), scale = obj(clip.scale), move = obj(clip.transform), flip = obj(clip.flip), base = side.scale, [bx, by] = [side.x, side.y];
    if (segment.clip) {
      const size = numb(scale.x, 1);
      side.scale = clamp(base * size, 0, 20);
      side.x = clamp(bx * size + numb(move.x) / 2, -10, 10); side.y = clamp(by * size - numb(move.y) / 2, -10, 10);
      side.rotation = clamp(numb(clip.rotation), -3600, 3600); side.opacity = clamp(numb(clip.alpha, 1), 0, 1);
      side.mirror = flip.horizontal === true;
      if (flip.vertical === true) { if (!side.mirror) side.mirror = true; else side.mirror = false; side.rotation += 180; }
    }
    for (const group of arr(segment.common_keyframes)) {
      const known = KEYS[str(group.property_type)], list = arr(group.keyframe_list);
      if (!list.length) continue;
      if (!known) { if (group.property_type !== 'KFTypeScaleY') this.report.add('Animações por quadro-chave', 'lost', str(group.property_type)); continue; }
      const [prop, convert] = known, offset = prop === 'x' ? bx : prop === 'y' ? by : 0, factor = prop === 'scale' ? base : 1;
      const keys = new Map(list.slice(0, 2000).map((k): [number, Keyframe] => { const t = numb(k.time_offset) / US; return [t, { t, v: convert(numb(Array.isArray(k.values) ? k.values[0] : 0)) * factor + offset, ease: str(k.curveType) === 'Line' || !k.curveType ? 'linear' : 'smooth' }]; }));
      side.keys[prop] = [...keys.values()].sort((a, b) => a.t - b.t);
      this.report.add('Animações por quadro-chave', 'full');
    }
    if (text) return;
  }

  private text(side: Side, found: { slot: string; item: Json } | undefined, refs: { slot: string; item: Json }[]) {
    let item = found?.item ?? {};
    if (found?.slot === 'text_templates') {
      this.report.add('Modelos de texto', 'near', str(item.name));
      const inner = arr(item.text_info_resources).map(r => this.byId.get(str(r.text_material_id))?.item).filter(x => !!x);
      const joined = inner.map(x => wordsOf(x!).text).filter(Boolean).join('\n');
      item = { ...inner[0], content: JSON.stringify({ ...wordsOf(inner[0] ?? {}).raw, text: joined }) };
    }
    const { text, style } = wordsOf(item);
    if (!text.trim()) return false;
    const stroke = arr(style.strokes)[0], fill = obj(obj(style.fill).content), solid = obj(fill.solid), boxed = !!str(item.background_color) && numb(item.background_alpha, 1) > 0 && numb(item.background_style) > 0;
    const strokeColor = stroke ? obj(obj(obj(stroke).content).solid).color : item.border_color;
    const looks: TextStyle = boxed ? 'box' : stroke || numb(item.border_width) > 0 ? 'outline' : item.has_shadow === false ? 'plain' : 'title';
    Object.assign(side, { text: text.slice(0, 5000), textStyle: looks, textColor: hexOf(solid.color ?? item.text_color, '#ffffff'), textBack: hexOf(boxed ? item.background_color : strokeColor, '#0c0d10'),
      textFont: fontOf(baseName(str(obj(style.font).path, 2000) || str(item.font_path, 2000)) + str(item.font_title)), scale: clamp((numb(style.size) || numb(item.font_size) || TEXT_SIZE) / TEXT_SIZE, 0.05, 20) } satisfies Partial<Side>);
    if (refs.some(r => r.item.type === 'text_effect' || r.item.type === 'text_shape')) this.report.add('Letras com efeito pronto', 'near', text.slice(0, 60));
    this.report.add(item.type === 'subtitle' ? 'Legendas' : 'Textos', 'full');
    return true;
  }

  /** O desenho do adesivo pertence ao CapCut e não vem no projeto. Fica marcado no lugar certo, invisível, para ser trocado. */
  private sticker(side: Side, item: Json) {
    const name = str(item.name) || 'Adesivo';
    Object.assign(side, { text: name, textStyle: 'box', scale: 0.4 } satisfies Partial<Side>);
    side.effects = [];
    this.report.add('Adesivos', 'lost', name);
  }

  private adjustment(side: Side, item: Json, type: string) {
    side.adjust = true;
    if (type === 'filter') this.filter(side, item); else this.effect(side, item);
    return side.effects.length > 0 || side.nodes.length > 1;
  }
  private filter(side: Side, item: Json) {
    const name = str(item.name) || 'Filtro', look = matchLook(name)!;
    side.nodes = [...side.nodes, lookNode(look.id, numb(item.value, 1))];
    this.report.add('Filtros de cor', 'near', `${name} → ${LOOKS.find(l => l.id === look.id)!.label}`);
  }
  private effect(side: Side, item: Json) {
    const name = str(item.name) || 'Efeito', found = matchEffect(name);
    if (!found) { this.report.add('Efeitos', 'lost', name); return; }
    side.effects.push(effectNamed(found.id));
    this.report.add('Efeitos', found.exact ? 'full' : 'near', `${name} → ${effectById(found.id)!.label}`);
  }

  private extra(clip: Clip, side: Side, { slot, item }: { slot: string; item: Json }, segment: Json) {
    const type = str(item.type), name = str(item.name), value = numb(item.value);
    if (slot === 'transitions') {
      const found = matchTransition(name)!;
      this.leaving.set(clip, { type: found.id, duration: clamp(numb(item.duration) / US || 0.5, 0.05, 10) });
      this.report.add('Transições', found.exact ? 'full' : 'near', `${name} → ${found.id}`);
    } else if (slot === 'speeds' && obj(item.curve_speed).speed_points) this.report.add('Velocidade em curva', 'near', 'usei a velocidade média');
    else if (slot === 'audio_fades') { side.fadeIn = clamp(numb(item.fade_in_duration) / US, 0, side.duration); side.fadeOut = clamp(numb(item.fade_out_duration) / US, 0, side.duration); }
    else if (slot === 'canvases' && type === 'canvas_blur') side.fillBlur = true;
    else if (slot === 'chromas') { side.chroma = { ...neutralKey(), on: true, color: hexOf(item.color, '#00b140'), similarity: clamp(numb(item.intensity_value, 0.3), 0.02, 1), softness: clamp(numb(item.shadow_value, 0.15), 0, 1) }; this.report.add('Chroma key', 'full'); }
    else if (slot === 'common_mask' || slot === 'masks') this.mask(side, item);
    else if (slot === 'material_animations') this.animations(side, item, segment);
    else if (slot === 'video_effects' || type === 'video_effect') this.effect(side, item);
    else if (slot === 'effects' && type === 'mix_mode') { const blend = matchBlend(name); if (blend) { side.blend = blend; this.report.add('Modos de mistura', 'full'); } else this.report.add('Modos de mistura', 'lost', name); }
    else if (slot === 'effects' && type === 'filter') this.filter(side, item);
    else if (slot === 'effects') this.tone(side, type, value);
    else if (slot === 'audio_effects') this.report.add('Efeitos de voz', 'lost', name);
  }

  private tone(side: Side, type: string, value: number) {
    const v = clamp(value, -1, 1), node = side.nodes[0];
    if (type === 'brightness' || type === 'light_sensation' || type === 'exposure') node.exposure += v * 0.5; else if (type === 'contrast') node.contrast = v * 0.6; else if (type === 'saturation') node.saturation = v; else if (type === 'temperature') node.temperature = v; else if (type === 'tone') node.tint = v;
    else if (type === 'highlight') node.highlights = v; else if (type === 'shadow') node.shadows = v; else if (type === 'vignetting') node.vignette = Math.max(0, v); else if (type === 'fade') { side.effects.push(effectNamed('fade-film', v)); } else if (type === 'sharpen') side.effects.push(effectNamed('sharpen', v)); else if (type === 'particle') side.effects.push(effectNamed('grain', v)); else return;
    this.report.add('Ajustes de cor', 'full');
  }

  private mask(side: Side, item: Json) {
    const c = obj(item.config), kind = str(item.resource_type) || str(item.name).toLowerCase(), shape = /circle|circ/.test(kind) ? 'ellipse' : /rect|ret/.test(kind) ? 'rect' : /line|split/.test(kind) ? 'linear' : null;
    if (!shape) { this.report.add('Máscaras', 'lost', str(item.name)); return; }
    side.mask = { shape, x: clamp(0.5 + numb(c.centerX) / 2, -1, 2), y: clamp(0.5 - numb(c.centerY) / 2, -1, 2), width: clamp(numb(c.width, 0.5), 0.01, 3), height: clamp(numb(c.height, 0.5), 0.01, 3), rotation: clamp(numb(c.rotation), -360, 360), feather: clamp(numb(c.feather), 0, 1), invert: c.invert === true };
    this.report.add('Máscaras', 'full');
  }

  private animations(side: Side, item: Json, segment: Json) {
    for (const a of arr(item.animations)) {
      const name = str(a.name) || 'Animação', time = clamp(numb(a.duration) / US || INTRO, 0.05, side.duration / 2), type = str(a.type);
      if (side.text) { if (type === 'in' || type === 'loop' || type === 'group') { side.textAnimation = matchTextMove(name).id; this.report.add('Animações de texto', 'near', name); continue; } }
      if (type === 'loop' || arr(segment.common_keyframes).length || side.keys.opacity) { this.report.add('Animações de clipe', 'lost', name); continue; }
      // Entrada e saída viram quadros-chave, que podem ser mexidos um a um.
      const out = type === 'out', from = out ? side.duration - time : 0, key = (away: number, home: number): Keyframe[] => out ? [{ t: from, v: home, ease: 'smooth' }, { t: side.duration, v: away, ease: 'smooth' }] : [{ t: 0, v: away, ease: 'smooth' }, { t: time, v: home, ease: 'smooth' }];
      const put = (prop: AnimatedProp, away: number) => { side.keys[prop] = [...side.keys[prop] ?? [], ...key(away, side[prop])].sort((x, y) => x.t - y.t); };
      if (/zoom ?out|缩小/i.test(name)) put('scale', side.scale * 1.6); else if (/zoom|pop|放大/i.test(name)) put('scale', side.scale * 0.4);
      if (/left|esquerda|左/i.test(name)) put('x', side.x - 1); else if (/right|direita|slide|右/i.test(name)) put('x', side.x + 1); else if (/up|cima|上/i.test(name)) put('y', side.y + 1); else if (/down|baixo|下/i.test(name)) put('y', side.y - 1);
      if (/rot|spin|gir|旋/i.test(name)) put('rotation', side.rotation - 120);
      put('opacity', 0);
      this.report.add('Animações de clipe', 'near', name);
    }
  }
}

/** O texto fica dentro de outro JSON, com o estilo de cada pedaço. Vale o estilo do primeiro. */
function wordsOf(item: Json): { text: string; style: Json; raw: Json } {
  const content = str(item.content, 200_000);
  try { const raw = obj(JSON.parse(content)); return { raw, text: str(raw.text, 5000), style: arr(raw.styles)[0] ?? {} }; } catch { return { raw: {}, text: content.replace(/<[^<>]*>/g, '').replace(/^\[|\]$/g, '').slice(0, 5000), style: {} }; }
}

export const importCapcut = (text: string, name = ''): ImportedEdit => new Draft(readDraft(text)).read(name);
