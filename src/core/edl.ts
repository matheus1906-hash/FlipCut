// Lista de cortes CMX 3600, lida por todo programa de cor e montagem de cinema.
import { activeSide, clipEnd, mainTrack, mediaById } from './project';
import type { Project } from './types';

const code = (t: number, fps: number) => { const n = Math.round(t * fps), p = (v: number) => String(Math.floor(v)).padStart(2, '0'); return `${p(n / fps / 3600)}:${p(n / fps / 60 % 60)}:${p(n / fps % 60)}:${p(n % fps)}`; };
export function toEdl(p: Project): string {
  const fps = Math.round(p.fps), lines = [`TITLE: ${p.name.replace(/[^\x20-\x7e]/g, '_').slice(0, 70)}`, 'FCM: NON-DROP FRAME', ''];
  mainTrack(p).clips.forEach((c, i) => {
    const s = activeSide(c), m = s.mediaId ? mediaById(p, s.mediaId) : null, n = String(i + 1).padStart(3, '0'), length = clipEnd(c) - c.start;
    const mix = c.transition ? `D    ${String(Math.round(c.transition.duration * fps)).padStart(3, '0')}` : 'C       ';
    lines.push(`${n}  ${(m ? `A${String(i + 1).padStart(7, '0')}` : 'BL').padEnd(8)} V     ${mix} ${code(s.in, fps)} ${code(s.in + length * s.speed, fps)} ${code(3600 + c.start, fps)} ${code(3600 + clipEnd(c), fps)}`);
    if (m) lines.push(`* FROM CLIP NAME: ${m.name.replaceAll('\n', ' ')}`);
    if (s.speed !== 1) lines.push(`M2   A${String(i + 1).padStart(7, '0')}       ${(s.speed * fps).toFixed(1).padStart(5, '0')}                ${code(s.in, fps)}`);
  });
  return `${lines.join('\r\n')}\r\n`;
}
