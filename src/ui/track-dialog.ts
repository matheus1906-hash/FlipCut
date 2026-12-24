import { valueAt } from '../core/animate';
import { addTrack } from '../core/edit';
import { activeSide, clipEnd, findClip, makeClip, makeSide, mediaOf } from '../core/project';
import type { Store } from '../core/store';
import { motionOf, steady, thin, type Motion } from '../core/tracking';
import type { Side } from '../core/types';
import type { Library } from '../engine/library';
import { follow, type Point } from '../engine/track';
import { tr } from '../i18n';
import { $, h, messageOf, toast } from './dom';

type Mode = 'follow' | 'smooth' | 'lock';
const MODES: Record<Mode, [string, string]> = {
  follow: ['Prender algo a um ponto', 'O texto ou a camada acompanha o que você marcar no vídeo.'],
  smooth: ['Tirar o tremor', 'O movimento da câmera fica; só o balanço da mão some.'],
  lock: ['Travar a câmera', 'A imagem fica parada, como num tripé.'],
};
const STEADY_REACH = 0.6;

/** Grava o caminho nos controles animados, só com os quadros-chave necessários. */
function writeKeys(side: Side, motion: Motion[], shift: number, props: Partial<Record<'x' | 'y' | 'rotation' | 'scale', (m: Motion) => number>>) {
  for (const [prop, value] of Object.entries(props) as ['x' | 'y' | 'rotation' | 'scale', (m: Motion) => number][])
    side.keys[prop] = thin(motion.map(m => [m.t + shift, value(m)]), prop === 'rotation' ? 0.05 : 0.0006);
}

/** Segue um ponto do vídeo ou estabiliza a imagem. */
export function openTrackDialog(store: Store, lib: Library, clipId: string, time: number) {
  const found = findClip(store.project, clipId), side = found && activeSide(found.clip), media = side && mediaOf(store.project, side), file = media && lib.files.get(media.id);
  if (!found || !side || media?.kind !== 'video' || !file) { toast(tr('Selecione um clipe de vídeo.')); return; }
  const { clip } = found, { width, height, fps } = store.project, aspect = width / height, ctl = new AbortController();
  const begin = time > clip.start && time < clipEnd(clip) - 0.2 ? time - clip.start : 0;
  let mode: Mode = 'follow', points: Point[] = [], still: HTMLVideoElement | null = null, busy = false;
  const k = Math.min(1, 860 / media.width, 440 / media.height), canvas = h('canvas', { width: Math.round(media.width * k), height: Math.round(media.height * k), className: 'marks' }), g = canvas.getContext('2d')!;
  const draw = (image: CanvasImageSource | null, marks: Point[]) => {
    if (image) g.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const [i, p] of marks.entries()) {
      const [x, y] = [p.x * canvas.width, p.y * canvas.height];
      g.lineWidth = 4; g.strokeStyle = '#000a'; g.beginPath(); g.arc(x, y, 11, 0, 7); g.stroke();
      g.lineWidth = 2; g.strokeStyle = i % 2 ? '#4fc9de' : '#ffb224'; g.beginPath(); g.arc(x, y, 11, 0, 7); g.moveTo(x - 17, y); g.lineTo(x + 17, y); g.moveTo(x, y - 17); g.lineTo(x, y + 17); g.stroke();
    }
  };
  const others = store.project.tracks.filter(t => t.kind !== 'audio').flatMap(t => t.clips).filter(c => c.id !== clip.id && c.start < clipEnd(clip) && clipEnd(c) > clip.start + begin);
  const nameOf = (c: typeof clip) => { const s = activeSide(c); return s.text.slice(0, 40) || mediaOf(store.project, s)?.name || tr(s.scene ? 'Cena 3D' : s.adjust ? 'Camada de ajuste' : 'Clipe'); };
  const target = h('select', {}, h('option', { value: '' }, tr('Texto novo')), ...others.map(c => h('option', { value: c.id }, nameOf(c))));
  const two = h('input', { type: 'checkbox' }), progress = h('progress', { max: 1, value: 0, hidden: true }), status = h('p', { className: 'hint', role: 'status' });
  const go = h('button', { className: 'primary', 'data-go': '' }, tr('Começar')), list = h('div', { className: 'switch' }), about = h('p', { className: 'hint' }), options = h('div', { className: 'options' }, h('label', { className: 'row' }, h('span', {}, tr('O que vai acompanhar')), target), h('label', { className: 'check' }, two, tr('Marcar dois pontos, para também girar e mudar de tamanho')));
  const refresh = () => {
    list.replaceChildren(...(Object.keys(MODES) as Mode[]).map(id => h('button', { 'aria-pressed': id === mode, disabled: busy, onclick: () => { mode = id; points = []; refresh(); } }, tr(MODES[id][0]))));
    about.textContent = tr(MODES[mode][1]);
    options.hidden = mode !== 'follow';
    const need = mode === 'follow' ? two.checked ? 2 : 1 : 0;
    go.disabled = busy || points.length < need;
    if (!busy) status.textContent = points.length < need ? tr(points.length ? 'Agora clique no segundo ponto, longe do primeiro.' : 'Clique num canto ou numa marca com contraste.') : '';
    draw(still, points);
  };
  two.onchange = () => { points = points.slice(0, two.checked ? 2 : 1); refresh(); };
  canvas.onclick = e => {
    if (busy || mode !== 'follow') return;
    const box = canvas.getBoundingClientRect(), p = { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height };
    points = two.checked && points.length === 1 ? [points[0], p] : [p];
    refresh();
  };
  go.onclick = async () => {
    busy = true; progress.hidden = false; refresh();
    try {
      const from = mode === 'follow' ? begin : 0;
      // Para estabilizar mede-se a imagem como ela é, sem o enquadramento que já existia.
      const measured = mode === 'follow' ? side : { ...side, scale: 1, x: 0, y: 0, rotation: 0, keys: {} };
      const result = await follow({ media, file, side: measured, from, to: side.duration, fps, points, aspect }, (image, marks, ratio) => { progress.value = ratio; status.textContent = tr('Seguindo a imagem: {percent}%', { percent: Math.floor(ratio * 100) }); draw(image, marks); }, ctl.signal);
      if (result.path.length < 2) throw new Error('não consegui seguir a imagem; tente outro ponto');
      if (mode === 'follow') { attach(motionOf(result.path, aspect), result.path[0].points); } else {
        const { shift, zoom } = steady(motionOf(result.path, aspect, { x: 0, y: 0 }), mode === 'lock', Math.round(STEADY_REACH * Math.min(60, fps)), aspect);
        store.update(p => {
          const s = activeSide(findClip(p, clip.id)!.clip), base = valueAt(s, 'scale', 0);
          delete s.keys.scale; s.scale = Math.min(4, base * zoom);
          writeKeys(s, shift, 0, { x: m => m.x * base, y: m => m.y * base, rotation: m => m.rotation });
        });
      }
      dialog.close();
      toast(result.complete ? tr('Pronto. O caminho virou quadros-chave que você pode ajustar.') : tr('Segui até {time} s; dali em diante o ponto sumiu. Coloque o cursor lá e continue com outro ponto.', { time: result.until.toFixed(1) }));
    } catch (e) { if (!ctl.signal.aborted) toast(messageOf(e)); busy = false; progress.hidden = true; refresh(); }
  };
  const attach = (motion: Motion[], start: Point[]) => {
    const centre = { x: start.reduce((s, p) => s + p.x, 0) / start.length, y: start.reduce((s, p) => s + p.y, 0) / start.length };
    store.update(p => {
      const chosen = findClip(p, target.value || null)?.clip, fresh = !chosen;
      const other = chosen ?? makeClip(makeSide(null, { text: tr('Seu texto'), textStyle: 'box', scale: 0.6, duration: Math.max(0.5, motion.at(-1)!.t - begin) }), { start: clip.start + begin });
      if (fresh) {
        const free = p.tracks.find(t => t.kind === 'video' && t.clips.every(c => c.start >= clipEnd(other) || clipEnd(c) <= other.start)) ?? addTrack(p, 'video');
        free.clips.push(other); free.clips.sort((x, y) => x.start - y.start);
      }
      const s = activeSide(other), shift = clip.start - other.start, at = Math.max(0, motion[0].t + shift), base = { x: valueAt(s, 'x', at), y: valueAt(s, 'y', at), scale: valueAt(s, 'scale', at), rotation: valueAt(s, 'rotation', at) };
      const from = fresh ? { x: centre.x, y: centre.y - 0.08 } : base;
      writeKeys(s, motion, shift, { x: m => from.x + m.x, y: m => from.y + m.y, ...(points.length > 1 ? { rotation: (m: Motion) => base.rotation + m.rotation, scale: (m: Motion) => Math.min(10, base.scale * m.scale) } : {}) });
    });
  };
  const dialog = h('dialog', { className: 'track' }, h('header', {}, h('h2', {}, tr('Seguir e estabilizar'))), list, about, canvas, options, status, progress, h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Cancelar')), go));
  const url = URL.createObjectURL(file), video = h('video', { src: url, muted: true });
  video.onloadeddata = () => { video.currentTime = side.in + begin * side.speed; };
  video.onseeked = () => { still = video; if (!busy) refresh(); };
  dialog.onclose = () => { ctl.abort(); URL.revokeObjectURL(url); dialog.remove(); };
  refresh();
  $('body').append(dialog);
  dialog.showModal();
}
