import * as E from '../../src/core/edit';
import * as P from '../../src/core/project';
import type { Media, Project, TrackKind } from '../../src/core/types';

export const media = (id: string, duration: number, kind: Media['kind'] = 'video'): Media =>
  ({ id, name: `${id}.x`, kind, size: 1, duration, width: 100, height: 50, hasAudio: kind !== 'image', thumb: '' });

export function sample(): Project {
  const p = P.newProject();
  p.media.push(media('a', 10), media('b', 4), media('s', 20, 'audio'));
  return p;
}
export const track = (p: Project, kind: TrackKind) => p.tracks.find(t => t.kind === kind)!;
export function add(p: Project, kind: TrackKind, id: string, at = 1e6) {
  const clip = P.makeClip(P.makeSide(P.mediaById(p, id)));
  E.insertClip(p, track(p, kind).id, clip, at);
  return clip;
}
export const layout = (p: Project, kind: TrackKind) => track(p, kind).clips.map(c => [c.start, P.clipEnd(c)]);
