import type { Media, Project } from '../core/types';
import { locked } from '../engine/media-files';
import type { Library } from '../engine/library';
import type { ProxyState } from '../engine/proxies';
import { tr } from '../i18n';
import { h } from './dom';
import { MEDIA_DRAG } from './timeline';

const KINDS: Record<Media['kind'], string> = { video: 'Vídeo', image: 'Foto', audio: 'Áudio', lut: 'LUT', model: 'Modelo 3D' };
const showDuration = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function proxyLabel(state: ProxyState | undefined) {
  if (!state || state.status === 'failed') return '';
  return state.status === 'working' ? `${Math.round(state.progress * 100)}%` : state.status === 'ready' ? 'Proxy' : '…';
}

export function mediaCards(p: Project, lib: Library, onPick: (m: Media) => void, findLost: () => void): Node[] {
  const card = (m: Media) => {
    const missing = !lib.files.has(m.id);
    const thumb = h('span', { className: 'thumb' }, m.thumb ? '' : tr(KINDS[m.kind]));
    if (m.thumb) thumb.style.backgroundImage = `url(${m.thumb})`;
    if (m.duration) thumb.append(h('span', { className: 'time' }, showDuration(m.duration)));
    const proxy = proxyLabel(lib.proxies.states.get(m.id));
    if (proxy) thumb.append(h('span', { className: 'proxy' }, proxy));
    return h('button', {
      className: `card ${m.kind}${missing ? ' missing' : ''}`, draggable: m.kind !== 'lut' && m.kind !== 'model' && !missing,
      title: missing ? tr('{name}: importe o arquivo de novo para religar', { name: m.name }) : m.name,
      onclick: () => onPick(m), ondragstart: (e: DragEvent) => e.dataTransfer?.setData(MEDIA_DRAG, m.id),
    }, thumb, h('span', { className: 'label' }, missing ? tr('Ausente: {name}', { name: m.name }) : m.name));
  };
  const busy = lib.converting && h('div', { className: 'converting' }, h('span', {}, tr('Preparando {name} para edição…', { name: lib.converting.name })), h('progress', { value: lib.converting.progress, max: 1 }));
  const gone = p.media.filter(m => !lib.files.has(m.id)), lost = gone.length, shut = gone.some(m => locked.has(m.id));
  const find = lost > 0 && h('div', { className: 'find-lost', role: 'status' }, h('span', {}, tr(shut ? 'O programa precisa da sua permissão para ler os arquivos onde eles estão.' : 'Mídias que mudaram de lugar: {n}.', { n: lost })), h('button', { 'data-find-lost': '', onclick: findLost }, tr(shut ? 'Liberar o acesso' : 'Procurar mídias numa pasta')));
  return [...(busy ? [busy] : []), ...(find ? [find] : []), ...p.media.length ? p.media.map(card) : [h('div', { className: 'empty' },
    h('p', {}, tr('Arraste vídeos, fotos e músicas para cá.')),
    h('p', {}, tr('Também aceita vídeo de câmera (.mxf, ProRes, DNx, CineForm), modelos 3D (.glb, .fbx, .obj, .stl, .ply, .bvh), legendas (.srt), LUTs (.cube), plugins (.fs, .glsl) e projetos (.flipcut). Nada sai do seu computador.')))]];
}
