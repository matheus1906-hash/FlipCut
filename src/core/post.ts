// Dados da publicação: o que muda de um vídeo para outro do mesmo canal, os textos que saem deles e o que ainda impede a entrega.
import { CAPTION_TRACK, captionClips, placeOf, restyleCaptions, type CaptionPlace, type CaptionStyle } from './captions';
import { addTrack } from './edit';
import type { CheckItem } from './opening';
import { MIN_DURATION, activeSide, mainTrack, makeClip, makeSide, mediaOf, projectDuration } from './project';
import { Sha256 } from './sha256';
import { END_TRACK, TITLE_TRACK, endOf, fitText, setEnd } from './shorts';
import type { Clip, Media, Project, Side } from './types';

/** Campos que a pessoa preenche. Nenhum tem valor inventado pelo programa: vazio continua vazio. */
export const FIELDS = {
  title: 'Título', number: 'Número do achado', product: 'Nome exato do produto', price: 'Preço conferido', link: 'Link do produto', coupon: 'Cupom, se houver',
  comment: 'Comentário a responder', optionA: 'Opção A', optionB: 'Opção B', endA: 'Tela final A', endB: 'Tela final B',
  description: 'Descrição', tags: 'Hashtags', pinned: 'Comentário para fixar', alt: 'Descrição da imagem, para quem não enxerga',
} as const;
export type Field = keyof typeof FIELDS;
export const FIELD_IDS = Object.keys(FIELDS) as Field[];
export const LONGEST_FIELD = 5000;
export type Values = Partial<Record<Field, string>>;
/** O que muda numa plataforma; o que não estiver aqui é igual ao geral. */
export const OWN_FIELDS = ['title', 'description', 'tags', 'pinned'] as const satisfies readonly Field[];
export type OwnField = (typeof OWN_FIELDS)[number];

const LOOK_KEYS = ['textFont', 'textStyle', 'textColor', 'textBack', 'textAnimation', 'scale', 'x', 'y'] as const;
export type TextLook = Pick<Side, (typeof LOOK_KEYS)[number]>;
export interface PostText {
  track: string;
  /** Texto com {campos}. Uma linha com campo vazio não aparece. */
  fill: string;
  from: number;
  /** Fim em segundos; zero ou menos conta a partir do fim do vídeo. */
  to: number;
  place: 'high' | 'middle' | 'free';
  /** Quanto descer, em fração da altura. */
  drop: number;
  look: TextLook;
}
export interface Post {
  kit: string; values: Values; texts: PostText[]; required: Field[];
  /** Preço e link foram conferidos por alguém. Mudar um deles desmarca. */
  verified: boolean;
  /** Há publicidade ou link de afiliado; o vídeo mostra o aviso. */
  ad: boolean;
  ai: boolean;
  own: Partial<Record<string, Partial<Record<OwnField, string>>>>;
}
export interface Kit {
  id: string; label: string; fields: Field[]; required: Field[]; texts: PostText[]; checks: string[]; ad: boolean; verify: boolean;
  width: number; height: number; style: CaptionStyle; place: CaptionPlace;
  /** Música da biblioteca da pessoa, e só se ela anotou a licença. */
  music: { asset: string; volume: number } | null;
}

export function fillIn(fill: string, values: Values): string {
  return fill.split('\n').flatMap(line => { let hole = false; const text = line.replace(/\{(\w+)\}/g, (_, k: Field) => { const v = values[k]?.trim() ?? ''; hole ||= !v; return v; }); return hole ? [] : [text]; }).join('\n');
}
const AD_TRACK = 'Aviso de publicidade', AI_TRACK = 'Aviso de IA', AD_ROOM = 0.055;
const look = (over: Partial<TextLook> = {}): TextLook => ({ textFont: 'impact', textStyle: 'tape', textColor: '#ffffff', textBack: '#000000', textAnimation: 'pop', scale: 1.5, x: 0, y: 0, ...over });
const words = (track: string, fill: string, from: number, to: number, place: PostText['place'], over: Partial<TextLook> = {}, drop = 0): PostText => ({ track, fill, from, to, place, drop, look: look(over) });
const BASIC: Field[] = ['endA', 'endB', 'description', 'tags', 'pinned', 'alt'];
const COMMON = ['Assisti até o fim, no celular e sem som', 'Título e legendas sem erro', 'Tenho direito de usar as músicas e as imagens', 'Selo de conteúdo feito com IA marcado, se for o caso', 'Capa salva'];
/** Quem aprova é uma pessoa: o programa só organiza a conferência. */
export const BELLA_CHECKS = ['Exatamente 4 patas em todas as cenas', 'Nenhuma mão humana aparece', 'A roupa está presente em todas as cenas', 'O rosto é de Pinscher', 'Cenário limpo, sem objetos estranhos', 'Continuidade entre as cenas', 'Texto na tela só em português do Brasil'];

const TALL = { width: 1080, height: 1920, style: 'shorts', place: 'low', music: null } as const;
export const KITS: Kit[] = [
  { ...TALL, id: 'bella', label: 'Operação Bella', fields: ['title', 'number', ...BASIC], required: ['title'], ad: false, verify: false, checks: [...BELLA_CHECKS, ...COMMON], texts: [words('Vinheta', 'OPERAÇÃO BELLA', 0, 3, 'high', { textColor: '#111111', textBack: '#ffe600', textAnimation: 'slam', scale: 0.9 }), words(TITLE_TRACK, '{title}', 0, 3, 'high', {}, 0.075)] },
  { ...TALL, id: 'find', label: 'Achado de produto', fields: ['number', 'product', 'price', 'link', 'coupon', 'title', ...BASIC], required: ['number', 'product', 'price', 'link'], ad: true, verify: true, checks: ['Preço, link e cupom conferidos', 'O produto aparece sem nada na frente', ...COMMON], texts: [words(TITLE_TRACK, 'ACHADO Nº {number}\n{product}', 0, 3, 'high', {}, AD_ROOM), words('Preço', '{price}\nCUPOM {coupon}', 3, -2.5, 'high', { textColor: '#111111', textBack: '#ffe600', scale: 1.3 }, AD_ROOM)] },
  { ...TALL, id: 'theory', label: 'Teoria ou mistério', fields: ['title', ...BASIC], required: ['title'], ad: false, verify: false, checks: ['O que é teoria está dito como teoria', ...COMMON], texts: [words(TITLE_TRACK, '{title}', 0, 3, 'high', { textFont: 'epic', textStyle: 'outline', textAnimation: 'flicker' })] },
  { ...TALL, id: 'trend', label: 'Trend ou dança', fields: ['title', ...BASIC], required: ['title'], ad: false, verify: false, checks: ['A música pode ser usada nesta plataforma', ...COMMON], texts: [words(TITLE_TRACK, '{title}', 0, 2.5, 'high', { textFont: 'poster', textStyle: 'neon', textColor: '#ff5dc8', textAnimation: 'spring' })] },
  { ...TALL, id: 'reply', label: 'Resposta a comentário', fields: ['comment', 'title', ...BASIC], required: ['comment'], ad: false, verify: false, checks: ['O nome de quem comentou não aparece sem permissão', ...COMMON], texts: [words(TITLE_TRACK, '“{comment}”', 0, 4, 'high', { textFont: 'sans', textStyle: 'solid', textColor: '#111111', textBack: '#ffffff', scale: 1 })] },
  { ...TALL, id: 'live', label: 'Corte de live', fields: ['title', ...BASIC], required: ['title'], ad: false, verify: false, checks: ['O vídeo deixa claro que é um trecho gravado, e não uma live acontecendo agora', 'Quem aparece ou fala concorda com o corte', 'O corte não muda o sentido do que foi dito', ...COMMON], texts: [words(TITLE_TRACK, '{title}', 0, 3, 'high', {}, AD_ROOM), words('Aviso de gravação', 'GRAVADO', 0, 0, 'high', { textFont: 'sans', textStyle: 'solid', textBack: '#000000', textAnimation: 'none', scale: 0.45 })] },
  { ...TALL, id: 'poll', label: 'Enquete A ou B', fields: ['title', 'optionA', 'optionB', ...BASIC], required: ['title', 'optionA', 'optionB'], ad: false, verify: false, checks: [...COMMON], texts: [words(TITLE_TRACK, '{title}', 0, 3, 'high'), words('Opções', 'A: {optionA}\nB: {optionB}', 3, -2.5, 'high', { textStyle: 'box', scale: 1.2 })] },
];
export const MUSIC_TRACK = 'Música do kit';
export const kitById = (id: string) => KITS.find(k => k.id === id) ?? null;

/** Abaixo desta duração não cabem título, meio e tela final inteiros: cada um encolhe na mesma proporção. */
const ROOMY = 7;
const lengthOf = (p: Project) => projectDuration({ ...p, tracks: [mainTrack(p)] }) || projectDuration(p) || 3;
const range = (p: Project, t: PostText) => {
  const end = lengthOf(p), k = Math.min(1, end / ROOMY), to = Math.min(end, t.to > 0 ? t.to * k : end + t.to * k), from = Math.min(t.from * k, Math.max(0, to - MIN_DURATION));
  return { from, duration: Math.max(MIN_DURATION, to - from) };
};
function finish(p: Project, values: Values) {
  setEnd(p, [values.endA ?? '', values.endB ?? '']);
  const clip = endOf(p), end = lengthOf(p), k = Math.min(1, end / ROOMY);
  if (!clip || k === 1) return;
  for (const s of clip.sides) if (s) s.duration = Math.max(MIN_DURATION, 2.5 * k);
  clip.start = Math.max(0, end - activeSide(clip).duration);
}
/** Tamanho e altura do texto, para caber na área livre. */
function seat(p: Project, s: Side, t: PostText) {
  Object.assign(s, t.look);
  if (t.place === 'free') return;
  fitText(p, s, t.place);
  s.y = Math.round((s.y + t.drop) * 1000) / 1000;
}
const madeBy = (p: Project, t: PostText) => p.tracks.find(x => x.name === t.track)?.clips.find(c => activeSide(c).fill === t.fill);
const drop = (p: Project, name: string, clip: Clip) => { const track = p.tracks.find(x => x.name === name)!; track.clips = track.clips.filter(c => c !== clip); if (!track.clips.length) p.tracks = p.tracks.filter(x => x !== track); };

function put(p: Project, t: PostText, values: Values) {
  const text = fillIn(t.fill, values);
  if (!text.trim()) return;
  const { from, duration } = range(p, t), side = makeSide(null, { text, fill: t.fill, duration });
  seat(p, side, t);
  const track = p.tracks.find(x => x.name === t.track) ?? addTrack(p, 'video', t.track);
  track.clips = [...track.clips, makeClip(side, { start: from })].sort((a, b) => a.start - b.start);
}
const adText = (say: (s: string) => string): PostText => words(AD_TRACK, say('PUBLICIDADE'), 0, 0, 'high', { textFont: 'sans', textStyle: 'solid', textBack: '#000000', textAnimation: 'none', scale: 0.45 });

/** Veste o projeto com um kit. O que já foi preenchido continua; os textos de um kit anterior saem. */
export function applyKit(p: Project, kit: Kit, say: (text: string) => string = s => s, music: Media | null = null) {
  const sealed = hasAiNote(p);
  p.width = kit.width; p.height = kit.height;
  p.speech = { language: '', terms: [], ...p.speech, style: kit.style };
  restyleCaptions(p, kit.style, kit.place);
  if (p.post) for (const t of p.post.texts) { const c = madeBy(p, t); if (c) drop(p, t.track, c); }
  const title = p.tracks.find(t => t.name === TITLE_TRACK);
  if (title && kit.texts.some(t => t.track === TITLE_TRACK)) p.tracks = p.tracks.filter(t => t !== title);
  const texts = kit.texts.map(t => ({ ...structuredClone(t), fill: say(t.fill) }));
  if (kit.ad) texts.unshift(adText(say));
  p.post = { kit: kit.id, values: { ...p.post?.values }, texts, required: [...kit.required], verified: false, ad: kit.ad, ai: p.post?.ai ?? false, own: { ...p.post?.own } };
  const { values } = p.post, before = new Map((p.checks ?? []).map((c): [string, CheckItem] => [c.text, c]));
  p.checks = kit.checks.map(c => before.get(say(c)) ?? { text: say(c), done: false });
  for (const t of [...texts].reverse()) put(p, t, values);
  if (sealed) setAiNote(p, true, say);
  if (values.endA?.trim() || values.endB?.trim()) finish(p, values);
  p.tracks = p.tracks.filter(t => t.name !== MUSIC_TRACK);
  if (kit.music && music) {
    if (!p.media.some(m => m.id === music.id)) p.media.push(music);
    const track = addTrack(p, 'audio', MUSIC_TRACK), duration = Math.min(music.duration, range(p, { ...words('', '', 0, 0, 'free') }).duration);
    track.volume = kit.music.volume;
    track.clips = [makeClip(makeSide(music, { duration, fadeOut: Math.min(1, duration / 2) }), { linked: false })];
  }
}

/** Muda um campo e refaz os textos que saem dele. Texto que a pessoa mudou à mão fica como está. */
export function setField(p: Project, field: Field, value: string) {
  const { post } = p;
  if (!post) return;
  const before = post.values, now: Values = { ...before, [field]: value };
  post.values = now;
  if (field === 'price' || field === 'link' || field === 'coupon') post.verified = false;
  for (const t of post.texts) {
    if (!t.fill.includes(`{${field}}`)) continue;
    const old = fillIn(t.fill, before), text = fillIn(t.fill, now), clip = madeBy(p, t);
    if (!clip) { if (!old.trim()) put(p, t, now); continue; }
    const s = activeSide(clip);
    if (s.text !== old) continue;
    if (!text.trim()) { drop(p, t.track, clip); continue; }
    s.text = text;
    seat(p, s, t);
  }
  if (field === 'endA' || field === 'endB') finish(p, now);
}
/** Liga ou tira o aviso de publicidade, na lista e na imagem. */
export function setAd(p: Project, on: boolean, say: (text: string) => string = s => s) {
  const { post } = p;
  if (!post) return;
  post.ad = on;
  for (const t of post.texts.filter(x => x.track === AD_TRACK)) { const c = madeBy(p, t); if (c) drop(p, t.track, c); }
  post.texts = post.texts.filter(t => t.track !== AD_TRACK);
  if (on) { const t = adText(say); post.texts.unshift(t); put(p, t, post.values); }
}
/** Selo na própria imagem, para quem assiste saber que há IA. */
export const hasAiNote = (p: Project) => !!p.post?.texts.some(t => t.track === AI_TRACK);
export function setAiNote(p: Project, on: boolean, say: (text: string) => string = s => s) {
  const { post } = p;
  if (!post) return;
  for (const t of post.texts.filter(x => x.track === AI_TRACK)) { const c = madeBy(p, t); if (c) drop(p, t.track, c); }
  post.texts = post.texts.filter(t => t.track !== AI_TRACK);
  if (!on) return;
  post.ai = true;
  const t: PostText = { ...adText(say), track: AI_TRACK, fill: say('FEITO COM IA'), place: 'high', drop: 0.17 };
  post.texts.push(t);
  put(p, t, post.values);
}
/** Refaz a posição e a duração de todos os textos do kit, depois de cortar ou alongar o vídeo. */
export function redress(p: Project) {
  if (!p.post) return;
  for (const t of p.post.texts) {
    const clip = madeBy(p, t);
    if (!clip) continue;
    const { from, duration } = range(p, t);
    clip.start = from;
    for (const s of clip.sides) if (s) s.duration = duration;
    seat(p, activeSide(clip), t);
  }
  if (p.tracks.some(t => t.name === END_TRACK)) finish(p, p.post.values);
}

/** Guarda o jeito deste projeto como um kit novo: textos, lugares, cores e lista de conferência. Os valores não vão junto. */
export function kitFrom(p: Project, id: string, label: string, licensed: (mediaId: string) => boolean = () => false): Kit {
  const sound = p.tracks.find(t => t.kind === 'audio' && t.clips.some(c => licensed(mediaOf(p, activeSide(c))?.id ?? ''))), song = sound?.clips.map(c => activeSide(c).mediaId).find(m => m && licensed(m));
  const dressed = captionClips(p)[0], style = p.speech?.style ?? kitById(p.post?.kit ?? '')?.style ?? 'shorts';
  const end = projectDuration(p), base = p.post, known = kitById(base?.kit ?? '');
  const texts = p.tracks.filter(t => t.kind === 'video' && t.name !== END_TRACK && t.name !== AD_TRACK && t.name !== CAPTION_TRACK).flatMap(t => t.clips.flatMap((c): PostText[] => {
    const s = activeSide(c), stop = c.start + s.duration;
    return s.text.trim() && !s.mediaId ? [{ track: t.name.slice(0, 60), fill: (s.fill && fillIn(s.fill, base?.values ?? {}) === s.text ? s.fill : s.text).slice(0, 500), from: c.start, to: stop > end - 4 ? Math.min(0, stop - end) : stop, place: 'free', drop: 0, look: Object.fromEntries(LOOK_KEYS.map(k => [k, s[k]])) as TextLook }] : [];
  })).slice(0, 40);
  const used = FIELD_IDS.filter(f => texts.some(t => t.fill.includes(`{${f}}`)));
  return { id, label, texts, fields: [...new Set([...known?.fields ?? ['title', ...BASIC] as Field[], ...used])], required: [...base?.required ?? []], checks: (p.checks ?? []).map(c => c.text), ad: base?.ad ?? false, verify: known?.verify ?? base?.required.includes('price') ?? false,
    width: p.width, height: p.height, style, place: dressed ? placeOf(p, style, activeSide(dressed)) : known?.place ?? 'low', music: song ? { asset: song, volume: sound!.volume } : null };
}

// O que falta e o que impede

export const fieldsOf = (post: Post, kit: Kit | null): Field[] => kit?.fields ?? FIELD_IDS.filter(f => f in post.values || post.required.includes(f));
export type Blocker = { kind: 'field'; field: Field } | { kind: 'verify' } | { kind: 'ad' };
const LINK = /^https?:\/\/[^\s/]+\.[^\s]+$/i;
/** Só o achado de produto pode ter impedimentos: preço ou link vazio, ou que ninguém conferiu. */
export function blockers(p: Project): Blocker[] {
  const { post } = p;
  if (!post) return [];
  const list: Blocker[] = post.required.filter(f => !post.values[f]?.trim() || f === 'link' && !LINK.test(post.values.link!.trim())).map(field => ({ kind: 'field', field }));
  if (post.required.includes('price') || post.required.includes('link')) { if (!list.length && !post.verified) list.push({ kind: 'verify' }); if (!post.ad) list.push({ kind: 'ad' }); }
  return list;
}

// Pacote de cada plataforma

/** Limites de texto de cada aplicativo. */
export const TEXT_LIMITS: Record<string, { title: number; description: number; tags: number }> = { shorts: { title: 100, description: 5000, tags: 60 }, tiktok: { title: 100, description: 2200, tags: 30 }, reels: { title: 100, description: 2200, tags: 30 } };
export const ownValue = (p: Project, platform: string, f: OwnField) => p.post?.own[platform]?.[f] ?? p.post?.values[f] ?? '';
/** Hashtags limpas: sem repetir, sem espaço e com uma cerquilha. */
export const tagsOf = (text: string): string[] => [...new Map(text.split(/[\s,;#]+/).map(t => t.replace(/[^\p{L}\p{N}_]/gu, '')).filter(Boolean).map((t): [string, string] => [t.toLowerCase(), `#${t}`])).values()];
/** Título de verdade: o escrito, ou o que o kit mostra na tela. */
export function headline(p: Project, platform = ''): string {
  const v = p.post?.values ?? {};
  return ownValue(p, platform, 'title').trim() || (v.product ? [v.number && `Nº ${v.number}`, v.product].filter(Boolean).join(': ') : v.comment?.trim() ?? '');
}
export interface Package {
  formato: 'flipcut-publicacao'; versao: 1; canal: string; titulo: string; descricao: string; hashtags: string[]; comentario_fixado: string; descricao_da_imagem: string; comentarios_finais: { a: string; b: string };
  achado: { numero: string; produto: string; preco: string; link: string; cupom: string } | null; publicidade: boolean; feito_com_ia: boolean;
  arquivos: { video: string; capa: string | null; legenda: string | null }; duracao: number; largura: number; altura: number; bytes: number; sha256: string | null; transcricao: string;
  pendencias: string[]; /** Sempre falso: quem aprova é uma pessoa, fora do FlipCut. */ aprovado: false; criado_em: string;
}
export type Delivered = Pick<Package, 'arquivos' | 'duracao' | 'largura' | 'altura' | 'bytes' | 'sha256' | 'criado_em'>;
export function packageOf(p: Project, platform: { id: string; label: string }, done: Delivered): Package {
  const v = p.post?.values ?? {}, at = (f: Field) => v[f]?.trim() ?? '';
  return {
    formato: 'flipcut-publicacao', versao: 1, canal: platform.label, titulo: headline(p, platform.id), descricao: ownValue(p, platform.id, 'description').trim(), hashtags: tagsOf(ownValue(p, platform.id, 'tags')), comentario_fixado: ownValue(p, platform.id, 'pinned').trim(), descricao_da_imagem: at('alt'), comentarios_finais: { a: at('endA'), b: at('endB') },
    achado: at('product') ? { numero: at('number'), produto: at('product'), preco: at('price'), link: at('link'), cupom: at('coupon') } : null, publicidade: p.post?.ad ?? false, feito_com_ia: p.post?.ai ?? false,
    ...done, transcricao: captionClips(p).map(c => activeSide(c).text.replace(/\s+/g, ' ').trim()).join(' '), pendencias: (p.checks ?? []).filter(c => !c.done).map(c => c.text), aprovado: false,
  };
}
export function textProblems(p: Project, platform: string): ('title' | 'noTitle' | 'description' | 'tags')[] {
  const most = TEXT_LIMITS[platform] ?? TEXT_LIMITS.shorts, title = headline(p, platform);
  return [...(title ? title.length > most.title ? ['title' as const] : [] : ['noTitle' as const]), ...(ownValue(p, platform, 'description').length > most.description ? ['description' as const] : []), ...(tagsOf(ownValue(p, platform, 'tags')).length > most.tags ? ['tags' as const] : [])];
}

/** Impressão digital do corte: igual para dois projetos com as mesmas mídias, cortes e textos, mesmo que sejam cópias. */
export function cutPrint(p: Project): string {
  const names = new Map(p.media.map(m => [m.id, `${m.name}:${m.size}`])), skip = new Set(['id', 'thumb', 'name', 'checks', 'post', 'film', 'markers', 'speech']);
  const flat = JSON.stringify([p.width, p.height, p.fps, p.tracks], (k, v: unknown) => skip.has(k) ? undefined : typeof v === 'string' ? names.get(v) ?? v : typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);
  return new Sha256().add(new TextEncoder().encode(flat)).hex();
}
export interface Prepared { print: string; canal: string; titulo: string; arquivo: string; sha256: string | null; quando: string }
/** O mesmo corte ou o mesmo título já preparado para este canal. */
export function alreadyMade(list: readonly Prepared[], print: string, canal: string, titulo: string): { same: 'cut' | 'title'; entry: Prepared } | null {
  const mine = list.filter(x => x.canal === canal), cut = mine.findLast(x => x.print === print), named = titulo.trim() ? mine.findLast(x => x.titulo.trim().toLowerCase() === titulo.trim().toLowerCase()) : undefined;
  return cut ? { same: 'cut', entry: cut } : named ? { same: 'title', entry: named } : null;
}

/** Nome padronizado: dia, título e canal, sem nada que um sistema recuse. */
export const fileBase = (p: Project, platform: { id: string; label: string }, day: string) => `${day} - ${headline(p, platform.id).slice(0, 80).trim() || p.name} - ${platform.label}`;
/** O mesmo pacote em texto corrido, para copiar e colar. */
export function packageText(k: Package, say: (text: string) => string = s => s): string {
  const part = (name: string, text: string) => text ? [`${say(name)}:\n${text}`] : [];
  return [`${k.canal}`, ...part('Título', k.titulo), ...part('Descrição', k.descricao), ...part('Hashtags', k.hashtags.join(' ')), ...part('Comentário para fixar', k.comentario_fixado), ...part('Tela final', [k.comentarios_finais.a && `A: ${k.comentarios_finais.a}`, k.comentarios_finais.b && `B: ${k.comentarios_finais.b}`].filter(Boolean).join('\n')),
    ...(k.achado ? part('Achado', [k.achado.numero && `${say('Número do achado')}: ${k.achado.numero}`, k.achado.produto, k.achado.preco, k.achado.link, k.achado.cupom && `${say('Cupom, se houver')}: ${k.achado.cupom}`].filter(Boolean).join('\n')) : []),
    ...part('Avisos', [k.publicidade && say('Contém publicidade ou link de afiliado'), k.feito_com_ia && say('Marque o selo de conteúdo feito com IA')].filter(Boolean).join('\n')),
    ...part('Descrição da imagem, para quem não enxerga', k.descricao_da_imagem), ...part('Ainda por conferir', k.pendencias.map(c => `- ${c}`).join('\n')), ...part('Transcrição', k.transcricao)].join('\n\n') + '\n';
}
