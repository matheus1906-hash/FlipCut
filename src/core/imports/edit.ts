// Base comum a todos os importadores: o que veio, o que ficou parecido e o que não tem como trazer.
import { STILL_DURATION, clipEnd, activeSide, makeChannel, makeClip, makeSide, makeTrack, newProject, uid } from '../project';
import type { Clip, Media, MediaKind, Project, Side, Track } from '../types';
import { validateProject } from '../validate';

/** `full`: igual ao original. `near`: trocado pelo mais parecido daqui. `lost`: precisa ser refeito. */
export type Fate = 'full' | 'near' | 'lost';
export interface Finding { what: string; fate: Fate; count: number; details: string[] }
const MOST_DETAILS = 40;

export class Report {
  private found = new Map<string, Finding>();
  add(what: string, fate: Fate, detail?: string) {
    const key = `${what}|${fate}`, f = this.found.get(key) ?? { what, fate, count: 0, details: [] };
    f.count++;
    if (detail && f.details.length < MOST_DETAILS && !f.details.includes(detail)) f.details.push(detail);
    this.found.set(key, f);
  }
  get list(): Finding[] { const order: Fate[] = ['full', 'near', 'lost']; return [...this.found.values()].sort((a, b) => order.indexOf(a.fate) - order.indexOf(b.fate)); }
}

/** Mídia citada na edição original. O arquivo é procurado depois, pelo nome. */
export interface Wanted { media: Media; fileName: string }
export interface ImportedEdit { project: Project; wanted: Wanted[]; report: Finding[] }

// Leitura defensiva: o arquivo vem de fora e pode ter qualquer coisa em qualquer lugar.
export type Json = Record<string, unknown>;
export const obj = (v: unknown): Json => typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Json : {};
export const arr = (v: unknown): Json[] => Array.isArray(v) ? v.map(obj) : [];
export const str = (v: unknown, max = 300) => typeof v === 'string' ? v.slice(0, max) : '';
export const numb = (v: unknown, fallback = 0) => { const n = typeof v === 'string' ? Number(v) : v; return typeof n === 'number' && Number.isFinite(n) ? n : fallback; };

const PHOTOS = /\.(jpe?g|png|webp|gif|bmp|avif|heic|tiff?)$/i, SOUNDS = /\.(mp3|wav|m4a|aac|ogg|opus|flac|wma)$/i;
export const kindOfFile = (name: string): MediaKind => PHOTOS.test(name) ? 'image' : SOUNDS.test(name) ? 'audio' : 'video';
/** Só o nome, venha o caminho do Windows, do Mac ou como endereço. */
export function baseName(path: string) {
  let name = path.replace(/^file:\/\/(localhost)?/, '');
  try { name = decodeURIComponent(name); } catch { /* o nome tinha um % solto */ }
  return name.split(/[\\/]/).pop()!.trim().slice(0, 300);
}
export const wantedMedia = (fileName: string, over: Partial<Media> = {}): Wanted => ({ fileName,
  media: { id: uid(), name: fileName || 'mídia', kind: kindOfFile(fileName), size: 0, duration: 0, width: 0, height: 0, hasAudio: false, thumb: '', ...over } });

const TOUCH = 0.002;
/** Onde um clipe invade o anterior, o anterior é que cede: é como os outros editores mostram. */
function trimOverlaps(clips: Clip[]) {
  clips.sort((a, b) => a.start - b.start);
  return clips.filter((c, i) => {
    const next = clips[i + 1], side = activeSide(c);
    if (next && clipEnd(c) > next.start - TOUCH) side.duration = next.start - c.start;
    return side.duration >= 0.05;
  }).map(c => { activeSide(c).duration = Math.max(0.1, activeSide(c).duration); return c; });
}
/** A trilha principal não tem buracos: cada vazio do original vira um clipe transparente do mesmo tamanho. */
function fillGaps(clips: Clip[]) {
  const out: Clip[] = [];
  let end = 0;
  for (const c of clips) {
    if (c.start - end > 0.05) out.push(makeClip(makeSide(null, { adjust: true, duration: c.start - end }), { start: end }));
    out.push(c);
    end = clipEnd(c);
  }
  return out;
}

export interface Lane { kind: 'video' | 'audio'; name: string; clips: Clip[]; muted?: boolean; hidden?: boolean; volume?: number }

/** Monta o projeto: `lanes` de baixo para cima, como na pilha de camadas; a primeira de vídeo é a principal. */
export function assemble(name: string, size: { width: number; height: number; fps: number }, lanes: Lane[], wanted: Wanted[], report: Report, markers: number[] = []): ImportedEdit {
  const used = lanes.filter(l => l.clips.length), video = used.filter(l => l.kind === 'video'), audio = used.filter(l => l.kind === 'audio');
  const track = (l: Lane | undefined, kind: Track['kind'], label: string): Track => {
    const clips = trimOverlaps(l?.clips ?? []);
    return { ...makeTrack(kind, (l?.name || label).slice(0, 100)), ...makeChannel(), muted: l?.muted ?? false, hidden: l?.hidden ?? false, volume: l?.volume ?? 1, clips: kind === 'main' ? fillGaps(clips) : clips };
  };
  const project = { ...newProject(), name: (name || 'Edição importada').slice(0, 200), ...size, markers, media: wanted.map(w => w.media),
    tracks: [...video.slice(1).map((l, i) => track(l, 'video', `Vídeo ${i + 2}`)).reverse(), track(video[0], 'main', 'Principal'), ...audio.map((l, i) => track(l, 'audio', `Áudio ${i + 1}`))] };
  return { project: validateProject(project), wanted, report: report.list };
}

/** Depois de achar o arquivo, confere o que o original não dizia: duração, tamanho e tipo de verdade. */
export function fitMedia(p: Project, id: string, real: Media) {
  const m = p.media.find(x => x.id === id);
  if (!m) return;
  Object.assign(m, real, { id });
  for (const t of p.tracks) for (const c of t.clips) for (const s of c.sides) if (s?.mediaId === id) fitSide(s, m);
}
function fitSide(s: Side, m: Media) {
  if (m.kind === 'image') { s.in = 0; s.speed = 1; return; }
  if (m.duration) { s.in = Math.min(s.in, Math.max(0, m.duration - 0.1)); s.duration = Math.max(0.1, Math.min(s.duration, (m.duration - s.in) / s.speed)); }
  if (!s.duration) s.duration = STILL_DURATION;
}
