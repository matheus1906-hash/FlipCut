import type { Media, Project } from '../core/types';
import type { Library } from '../engine/library';
import { $, h } from './dom';
import { MEDIA_DRAG } from './timeline';

const KINDS: Record<Media['kind'], string> = { video: 'Vídeo', image: 'Foto', audio: 'Áudio', lut: 'LUT' };
const showDuration = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function renderMediaPanel(p: Project, lib: Library, onPick: (m: Media) => void) {
  const card = (m: Media) => {
    const missing = !lib.files.has(m.id);
    const thumb = h('span', { className: 'thumb' }, m.thumb ? '' : KINDS[m.kind]);
    if (m.thumb) thumb.style.backgroundImage = `url(${m.thumb})`;
    if (m.duration) thumb.append(h('span', { className: 'time' }, showDuration(m.duration)));
    return h('button', {
      className: `card ${m.kind}${missing ? ' missing' : ''}`, draggable: m.kind !== 'lut' && !missing,
      title: missing ? `${m.name}: importe o arquivo de novo para religar` : m.name,
      onclick: () => onPick(m), ondragstart: (e: DragEvent) => e.dataTransfer?.setData(MEDIA_DRAG, m.id),
    }, thumb, h('span', { className: 'label' }, missing ? `Ausente: ${m.name}` : m.name));
  };
  $('#media').replaceChildren(...p.media.length ? p.media.map(card) : [h('div', { className: 'empty' },
    h('p', {}, 'Arraste vídeos, fotos e músicas para cá.'),
    h('p', {}, 'Também aceita legendas (.srt), LUTs (.cube) e projetos (.flipcut). Nada sai do seu computador.'))]);
}
