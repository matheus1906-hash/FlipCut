// Vários vídeos de uma vez: os dados que acompanham cada arquivo e o projeto que sai de cada um, já com o kit do canal.
import { addCaptions, removeCaptions, type Caption } from './captions';
import type { Term } from './dictionary';
import { PLATFORMS } from './platforms';
import { FIELD_IDS, LONGEST_FIELD, applyKit, setAiNote, type Field, type Kit, type Values } from './post';
import { MIN_DURATION, mainTrack, makeClip, makeSide, newProject } from './project';
import { applyFraming, applyWhole, type Follow, type Framing } from './reframe';
import type { Media, Project } from './types';

/** De onde o vídeo veio. Escolhe o kit sozinho e vira etiqueta na biblioteca. */
export const CUT_TAGS = { episode: { label: 'Episódio', kit: 'bella' }, find: { label: 'Achado', kit: 'find' }, trend: { label: 'Trend', kit: 'trend' }, live: { label: 'Live', kit: 'live' } } as const;
export type CutTag = keyof typeof CUT_TAGS;
export const isTag = (v: unknown): v is CutTag => typeof v === 'string' && Object.hasOwn(CUT_TAGS, v);
export const VIDEO_FILES = /\.(mp4|m4v|mov|webm|mkv|avi|mts|m2ts|mxf)$/i;
export const MOST_CUTS = 500;

/** O que se sabe de um vídeo antes de abrir: vem de um .json com o mesmo nome, ou da pessoa. */
export interface CutData { values: Values; /** Alguém conferiu preço e link. O programa nunca marca sozinho. */ verified: boolean; ad: boolean | null; ai: boolean; tag: CutTag | null; kit: string }
export const noData = (): CutData => ({ values: {}, verified: false, ad: null, ai: false, tag: null, kit: '' });

const NAMES: Record<string, Field> = { titulo: 'title', descricao: 'description', comentario_fixado: 'pinned', descricao_da_imagem: 'alt', comentario: 'comment', opcao_a: 'optionA', opcao_b: 'optionB' };
const FIND: Record<string, Field> = { numero: 'number', produto: 'product', preco: 'price', link: 'link', cupom: 'coupon' };
const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Lê os mesmos nomes do arquivo de dados que o FlipCut entrega. Tipo errado é ignorado e nada é inventado. */
export function readData(raw: unknown): CutData {
  const out = noData();
  if (!isMap(raw)) return out;
  const take = (from: unknown, names: Record<string, Field>) => { if (isMap(from)) for (const [k, field] of Object.entries(names)) { const v = from[k]; if (typeof v === 'string' || typeof v === 'number') out.values[field] = String(v).slice(0, LONGEST_FIELD); } };
  take(raw, NAMES);
  take(raw.achado, FIND);
  take(raw.comentarios_finais, { a: 'endA', b: 'endB' });
  if (Array.isArray(raw.hashtags)) out.values.tags = raw.hashtags.filter(t => typeof t === 'string').join(' ').slice(0, LONGEST_FIELD);
  out.verified = raw.conferido === true;
  out.ad = typeof raw.publicidade === 'boolean' ? raw.publicidade : null;
  out.ai = raw.feito_com_ia === true;
  out.kit = typeof raw.modelo === 'string' ? raw.modelo.slice(0, 80) : '';
  const tag = typeof raw.etiqueta === 'string' ? raw.etiqueta.toLowerCase() : '';
  out.tag = (Object.keys(CUT_TAGS) as CutTag[]).find(t => t === tag || CUT_TAGS[t].label.toLowerCase() === tag) ?? null;
  return out;
}

/** Título tirado do nome do arquivo, sem data nem código de câmera. Vazio quando o nome não diz nada. */
export function titleFrom(fileName: string): string {
  const words = fileName.replace(/\.\w{2,5}$/, '').replace(/[_\-.]+/g, ' ').replace(/\b(vid|img|mov|dsc|pxl|wa|gx|gh|video|vídeo|gravação|obs|screenrecording|replay)\b/giu, ' ').replace(/(?<!\p{L})\d{4,}(?!\p{L})/gu, ' ').replace(/\s+/g, ' ').trim();
  return /\p{L}{2}/u.test(words) && !/^[\d\s]*\d{1,2}(\s\d{1,2}){2,}/.test(words) ? words[0].toUpperCase() + words.slice(1, 100) : '';
}

export interface CutLook { from: number; to: number; fps: number; /** Enquadramento calculado, a imagem inteira sobre o fundo desfocado, ou nada. */ framing: Framing | 'whole' | null; captions: Caption[]; language: string; terms: Term[] }
/** Monta o projeto de um corte: vídeo em pé, legenda e textos do kit, com os dados que vieram. */
export function buildCut(name: string, media: Media, kit: Kit, data: CutData, look: CutLook, say: (text: string) => string = s => s): Project {
  const p = newProject(), side = makeSide(media, { in: look.from, duration: Math.max(MIN_DURATION, look.to - look.from) });
  Object.assign(p, { name, width: kit.width, height: kit.height, fps: look.fps, media: [structuredClone(media)] });
  if (look.framing === 'whole') applyWhole(side); else if (look.framing) applyFraming(side, look.framing);
  mainTrack(p).clips = [makeClip(side)];
  p.speech = { language: look.language, style: kit.style, terms: look.terms };
  removeCaptions(p);
  if (look.captions.length) addCaptions(p, look.captions, kit.style, kit.place);
  const values: Values = {};
  for (const f of FIELD_IDS) if (data.values[f]?.trim()) values[f] = data.values[f];
  p.post = { kit: '', values, texts: [], required: [], verified: false, ad: false, ai: data.ai, own: {} };
  applyKit(p, kit, say);
  p.post.verified = data.verified;
  if (data.ai) setAiNote(p, true, say);
  return p;
}

/** Canais em que cabe um vídeo desta duração. */
export const channelsFor = (ids: readonly string[], seconds: number) => PLATFORMS.filter(a => ids.includes(a.id) && seconds <= a.longest + 0.05);
export type Framed = Follow | 'whole';

// Arquivos de uma pasta

export interface Seen { name: string; size: number; modified: number }
export const seenKey = (f: Seen) => `${f.name}:${f.size}:${f.modified}`;
/** Só entram os que pararam de crescer: o celular ou o OBS ainda pode estar gravando os outros. */
export function settled(before: readonly Seen[], now: readonly Seen[], known: ReadonlySet<string>): Seen[] {
  const old = new Set(before.map(seenKey));
  return now.filter(f => f.size > 0 && old.has(seenKey(f)) && !known.has(seenKey(f)));
}
/** Dados que acompanham um vídeo: o mesmo nome, com .json. */
export const dataNames = (video: string) => [video.replace(/\.\w+$/, '.json'), `${video}.json`];
