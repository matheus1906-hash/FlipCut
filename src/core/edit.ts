// Operações de edição. Alteram o projeto recebido; o histórico fica por conta do Store.
import { retimeKeys } from './animate';
import {
  EPS, MIN_DURATION, activeSide, canPlace, clamp, clipAt, clipEnd, findClip, isTimed, mainTrack, makeClip,
  makeTrack, maxDuration, mediaOf, sourceTime, trackById, uid,
} from './project';
import type { Clip, Media, Project, Side, Track } from './types';

/** Trilha principal é magnética (sem buracos); nas outras, quem colide é empurrado. */
export function settle(track: Track) {
  const magnetic = track.kind === 'main';
  if (!magnetic) track.clips.sort((a, b) => a.start - b.start);
  let end = 0;
  for (const c of track.clips) {
    c.start = magnetic ? end : Math.max(c.start, end);
    end = clipEnd(c);
  }
}

/** Executa a edição e leva junto os clipes conectados à trilha principal. */
function keepingLinks(p: Project, edit: () => void) {
  const main = mainTrack(p);
  const links = p.tracks.filter(t => t !== main).flatMap(track => track.clips.flatMap(clip => {
    const anchor = clip.linked && clipAt(main.clips, clip.start);
    return anchor ? [{ clip, anchor, start: clip.start, offset: clip.start - anchor.start,
      mediaId: activeSide(anchor).mediaId, source: sourceTime(anchor, clip.start) }] : [];
  }));
  edit();
  settle(main);
  for (const l of links) {
    const untouched = l.clip.start === l.start;
    if (!untouched || !mainTrack(p).clips.includes(l.anchor)) continue;
    const s = activeSide(l.anchor);
    // Mesma mídia: segue a imagem. Mídia trocada: mantém a distância do início.
    const offset = s.mediaId === l.mediaId ? (l.source - s.in) / s.speed : l.offset;
    l.clip.start = Math.max(0, l.anchor.start + offset);
  }
  p.tracks.forEach(settle);
}

const indexByMidpoint = (clips: Clip[], t: number) =>
  clips.filter(c => c.start + activeSide(c).duration / 2 < t).length;

export function insertClip(p: Project, trackId: string, clip: Clip, at: number) {
  const track = trackById(p, trackId);
  if (!track || !canPlace(p, activeSide(clip), track)) return;
  keepingLinks(p, () => {
    clip.start = Math.max(0, at);
    track.clips.splice(track.kind === 'main' ? indexByMidpoint(track.clips, at) : track.clips.length, 0, clip);
  });
}

export function removeClip(p: Project, id: string) {
  const f = findClip(p, id);
  if (!f) return;
  keepingLinks(p, () => { f.track.clips = f.track.clips.filter(c => c !== f.clip); });
}

/** Apaga vários clipes de uma vez. */
export function removeClips(p: Project, ids: ReadonlySet<string>) {
  keepingLinks(p, () => { for (const t of p.tracks) t.clips = t.clips.filter(c => !ids.has(c.id)); });
}

/** Leva vários clipes juntos. Na trilha principal, que não tem buracos, eles mudam de lugar em bloco. */
export function moveClips(p: Project, ids: ReadonlySet<string>, delta: number) {
  const main = mainTrack(p), chosen = main.clips.filter(c => ids.has(c.id));
  // Quem está preso a um clipe principal que também vai junto acompanha sozinho.
  const free = p.tracks.filter(t => t !== main).flatMap(t => t.clips).filter(c => {
    const anchor = c.linked && clipAt(main.clips, c.start);
    return ids.has(c.id) && !(anchor && chosen.includes(anchor));
  });
  const shift = Math.max(delta, -Math.min(...free.map(c => c.start), Infinity));
  keepingLinks(p, () => {
    if (chosen.length) {
      const edge = delta > 0 ? clipEnd(chosen[chosen.length - 1]) + delta : chosen[0].start + delta;
      main.clips = main.clips.filter(c => !chosen.includes(c));
      main.clips.splice(indexByMidpoint(main.clips, edge), 0, ...chosen);
    }
    for (const c of free) c.start += shift;
  });
}

/** Copia vários clipes para logo depois do último deles, com as mesmas distâncias. Devolve os ids das cópias. */
export function duplicateClips(p: Project, ids: ReadonlySet<string>): string[] {
  const all = p.tracks.flatMap(t => t.clips).filter(c => ids.has(c.id));
  if (!all.length) return [];
  const span = Math.max(...all.map(clipEnd)) - Math.min(...all.map(c => c.start)), made: string[] = [];
  keepingLinks(p, () => {
    for (const t of p.tracks) {
      const copies = t.clips.filter(c => ids.has(c.id)).map(c => ({ ...structuredClone(c), id: uid(), start: c.start + span }));
      if (!copies.length) continue;
      made.push(...copies.map(c => c.id));
      const last = t.clips.findLastIndex(c => ids.has(c.id));
      t.clips.splice(t.kind === 'main' ? last + 1 : t.clips.length, 0, ...copies);
    }
  });
  return made;
}

export function moveClip(p: Project, id: string, trackId: string, start: number) {
  const f = findClip(p, id);
  const to = trackById(p, trackId);
  if (!f || !to || !f.clip.sides.every(s => !s || canPlace(p, s, to))) return;
  keepingLinks(p, () => {
    // Na trilha magnética, a borda que avança decide a nova ordem.
    const forward = f.track === to && start > f.clip.start;
    const edge = forward ? start + activeSide(f.clip).duration : start;
    f.track.clips = f.track.clips.filter(c => c !== f.clip);
    to.clips.splice(to.kind === 'main' ? indexByMidpoint(to.clips, edge) : to.clips.length, 0, f.clip);
    f.clip.start = Math.max(0, start);
  });
}

/** Quanto a borda inicial pode andar sem sair da mídia nem encostar no clipe anterior. */
function startTrimRange(p: Project, track: Track, clip: Clip): [number, number] {
  const s = activeSide(clip);
  let min = isTimed(mediaOf(p, s)) ? -s.in / s.speed : -Infinity;
  if (track.kind !== 'main') {
    const before = track.clips.filter(c => c.start < clip.start).map(clipEnd);
    min = Math.max(min, Math.max(0, ...before) - clip.start);
  }
  return [min, s.duration - MIN_DURATION];
}

function shiftStart(p: Project, s: Side, d: number) {
  if (isTimed(mediaOf(p, s))) s.in = Math.max(0, s.in + d * s.speed);
  s.duration -= d;
  retimeKeys(s, t => t - d);
}

/** Apara uma borda (ripple na trilha principal). */
export function trimClip(p: Project, id: string, edge: 'start' | 'end', delta: number) {
  const f = findClip(p, id);
  if (!f) return;
  const s = activeSide(f.clip);
  keepingLinks(p, () => {
    if (edge === 'end') {
      s.duration = clamp(s.duration + delta, MIN_DURATION, maxDuration(p, s));
      return;
    }
    const d = clamp(delta, ...startTrimRange(p, f.track, f.clip));
    shiftStart(p, s, d);
    f.clip.start += d;
  });
}

/** Roll: move o ponto de corte entre o clipe e o anterior, sem mudar a duração total. */
export function rollEdit(p: Project, id: string, delta: number) {
  const f = findClip(p, id);
  const prev = f && f.track.clips[f.track.clips.indexOf(f.clip) - 1];
  if (!f || !prev || Math.abs(clipEnd(prev) - f.clip.start) > EPS) return;
  const [left, right] = [activeSide(prev), activeSide(f.clip)];
  const min = Math.max(MIN_DURATION - left.duration, isTimed(mediaOf(p, right)) ? -right.in / right.speed : -Infinity);
  const max = Math.min(maxDuration(p, left) - left.duration, right.duration - MIN_DURATION);
  const d = clamp(delta, min, Math.max(min, max));
  left.duration += d;
  shiftStart(p, right, d);
  f.clip.start += d;
}

/** Slip: troca o trecho da mídia mostrado, sem mexer na posição nem na duração. */
export function slipClip(p: Project, id: string, delta: number) {
  const f = findClip(p, id);
  const s = f && activeSide(f.clip);
  const m = s && mediaOf(p, s);
  if (!s || !m || !isTimed(m)) return;
  s.in = clamp(s.in + delta * s.speed, 0, Math.max(0, m.duration - s.duration * s.speed));
}

/** Muda a velocidade mantendo o mesmo trecho da mídia. */
export function setSpeed(p: Project, id: string, speed: number) {
  const f = findClip(p, id);
  const s = f && activeSide(f.clip);
  if (!s || !isTimed(mediaOf(p, s))) return;
  keepingLinks(p, () => {
    const ratio = s.speed / speed;
    s.speed = speed;
    s.duration = clamp(s.duration * ratio, MIN_DURATION, maxDuration(p, s));
    retimeKeys(s, t => t * ratio);
  });
}

export function setDuration(p: Project, id: string, duration: number) {
  const f = findClip(p, id);
  if (f) trimClip(p, id, 'end', duration - activeSide(f.clip).duration);
}

/** Corta o clipe em `t`. Devolve o id da parte da direita, ou null se não houver o que cortar. */
export function splitClip(p: Project, id: string, t: number): string | null {
  const f = findClip(p, id);
  if (!f) return null;
  const { clip, track } = f;
  const offset = t - clip.start;
  const tooShort = (d: number) => d < MIN_DURATION - EPS;
  if (tooShort(offset) || tooShort(activeSide(clip).duration - offset)) return null;

  const rightOf = (s: Side | null): Side | null => {
    if (!s || tooShort(s.duration - offset)) return null;
    const right = structuredClone(s);
    shiftStart(p, right, offset);
    right.fadeIn = right.showIn = 0;
    right.timing = [];
    return right;
  };
  const [a, b] = [rightOf(clip.sides[0]), rightOf(clip.sides[1])];
  // O lado oculto pode ser curto demais para existir na parte da direita.
  const right: Clip = { ...clip, id: uid(), start: t, transition: null,
    sides: a ? [a, b] : [b!, null], active: a ? clip.active : 0 };
  for (const s of clip.sides) if (s && s.duration > offset) { s.duration = offset; s.fadeOut = s.showOut = 0; s.timing = []; }
  track.clips.splice(track.clips.indexOf(clip) + 1, 0, right);
  return right.id;
}

/** Vira o clipe para o outro lado. Na primeira vez, o lado B nasce como cópia do A. */
export function flipClip(p: Project, id: string) {
  const f = findClip(p, id);
  if (!f) return;
  keepingLinks(p, () => {
    f.clip.sides[1] ??= structuredClone(f.clip.sides[0]);
    f.clip.active = f.clip.active === 0 ? 1 : 0;
  });
}

/** Troca a mídia só do lado ativo: é assim que se comparam dois takes no mesmo lugar. */
export function replaceMedia(p: Project, id: string, media: Media) {
  const f = findClip(p, id);
  if (!f || !canPlace(p, { ...activeSide(f.clip), mediaId: media.id }, f.track)) return;
  const s = activeSide(f.clip);
  keepingLinks(p, () => {
    s.mediaId = media.id;
    s.text = '';
    s.in = 0;
    if (!isTimed(media)) s.speed = 1;
    s.duration = Math.min(s.duration, maxDuration(p, s));
  });
}

export function duplicateClip(p: Project, id: string): string | null {
  const f = findClip(p, id);
  if (!f) return null;
  const copy = { ...structuredClone(f.clip), id: uid() };
  keepingLinks(p, () => {
    copy.start = clipEnd(f.clip);
    f.track.clips.splice(f.track.clips.indexOf(f.clip) + 1, 0, copy);
  });
  return copy.id;
}

/** Separa o som num clipe próprio e conectado, para cortes em J e L. */
export function detachAudio(p: Project, id: string): string | null {
  const f = findClip(p, id);
  const s = f && activeSide(f.clip);
  if (!f || !s || f.track.kind === 'audio' || !mediaOf(p, s)?.hasAudio) return null;
  const end = clipEnd(f.clip);
  const isFree = (t: Track) => t.kind === 'audio' && t.clips.every(c => clipEnd(c) <= f.clip.start + EPS || c.start >= end - EPS);
  const track = p.tracks.find(isFree) ?? addTrack(p, 'audio');
  const sound = makeClip(structuredClone(s), { start: f.clip.start });
  track.clips.push(sound);
  settle(track);
  s.volume = 0;
  delete s.keys.volume;
  return sound.id;
}

export function addTrack(p: Project, kind: 'video' | 'audio', name?: string): Track {
  const count = p.tracks.filter(t => t.kind === kind).length;
  const track = makeTrack(kind, name ?? (kind === 'video' ? `Vídeo ${count + 2}` : `Áudio ${count + 1}`));
  if (kind === 'video') p.tracks.unshift(track); else p.tracks.push(track);
  return track;
}

export function removeTrack(p: Project, id: string) {
  p.tracks = p.tracks.filter(t => t.id !== id || t.kind === 'main');
}

/** Retira do clipe os trechos da mídia dados em `ranges` (segundos da mídia) e junta o resto. */
export function removeRanges(p: Project, id: string, ranges: [number, number][]): number {
  const f = findClip(p, id);
  if (!f) return 0;
  const s = activeSide(f.clip);
  const toTimeline = (source: number) => f.clip.start + (source - s.in) / s.speed;
  const pieces = new Set([f.clip.id]);
  const dropped: string[] = [];
  // De trás para frente, para os tempos anteriores continuarem valendo.
  for (const [from, to] of [...ranges].sort((x, y) => y[0] - x[0])) {
    const start = Math.max(f.clip.start, toTimeline(from));
    const end = Math.min(clipEnd(f.clip), toTimeline(to));
    if (end - start < MIN_DURATION) continue;
    const after = splitClip(p, id, end);
    if (after) pieces.add(after);
    const silent = splitClip(p, id, start);
    if (silent) dropped.push(silent);
    else if (start - f.clip.start < MIN_DURATION && after) { dropped.push(id); break; }
  }
  keepingLinks(p, () => {
    f.track.clips = f.track.clips.filter(c => !dropped.includes(c.id));
    if (f.track.kind === 'main') return;
    let end: number | null = null;
    for (const c of f.track.clips.filter(x => pieces.has(x.id))) {
      c.start = end ?? f.clip.start;
      end = clipEnd(c);
    }
  });
  return dropped.length;
}
