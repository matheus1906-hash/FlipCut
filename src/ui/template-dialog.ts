import { stillOf, templateById, type Template } from '../core/catalog/templates';
import type { Project } from '../core/types';
import type { Library } from '../engine/library';
import { tr } from '../i18n';
import { $, formatTime, h, messageOf } from './dom';
import { icon } from './icons';
import { TemplatePreview, picturesOf } from './template-preview';

/** Mostra o modelo tocando, com os exemplos ou com as mídias da pessoa, antes de ele trocar o projeto. */
export function openTemplateDialog(id: string, project: Project, lib: Library, build: (t: Template, own: boolean) => Promise<void>) {
  const t = templateById(id), own = picturesOf(project, lib.files).map(media => ({ media, file: lib.files.get(media.id)! })), busy = project.tracks.some(x => x.clips.length);
  let mine = own.length > 0, preview: TemplatePreview | null = null, dragging = false, playing: boolean | null = null;
  const note = h('p', { className: 'hint' }, busy ? tr('O projeto atual será substituído. Desfazer traz ele de volta.') : '');
  const still = h('img', { src: stillOf(t), alt: '' }), screen = h('div', { className: 'screen' }, still), status = h('p', { className: 'status', role: 'status' }, tr('Preparando a prévia…'));
  const play = h('button', { className: 'icon', 'aria-label': tr('Tocar ou pausar'), disabled: true, onclick: () => preview?.toggle() }, icon('play'));
  const bar = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: 0, disabled: true, 'aria-label': tr('Posição da prévia') }), clock = h('output', {}, '0:00');
  const short = (v: number) => formatTime(v, 30).slice(3, 8);

  const onFrame = () => {
    if (!preview) return;
    if (playing !== preview.playing) { playing = preview.playing; play.replaceChildren(icon(playing ? 'pause' : 'play')); }
    if (!dragging) bar.value = String(preview.time);
    clock.textContent = `${short(preview.time)} / ${short(preview.duration)}`;
  };
  const failed = (e: unknown) => { console.error(e); status.textContent = tr('A prévia não abriu: {why}', { why: messageOf(e) }); };
  const show = async () => {
    status.textContent = tr('Preparando a prévia…');
    play.disabled = bar.disabled = true;
    try {
      if (!preview) { preview = new TemplatePreview(onFrame, failed); preview.canvas.onclick = () => preview?.toggle(); }
      if (!await preview.show(t, mine ? own : [])) return;
      still.replaceWith(preview.canvas);
      bar.max = String(preview.duration);
      play.disabled = bar.disabled = false;
      status.textContent = '';
    } catch (e) { if (dialog.isConnected) failed(e); }
  };
  bar.oninput = () => { dragging = true; preview?.seek(+bar.value); };
  bar.onchange = () => { dragging = false; };

  const start = async () => {
    for (const b of dialog.querySelectorAll('button')) b.disabled = true;
    preview?.close();
    preview = null;
    note.textContent = tr('Montando…');
    try { await build(t, mine); } finally { dialog.close(); }
  };
  const sources = ([[true, 'Minhas mídias'], [false, 'Vídeos de exemplo']] as const).map(([value, label]) => {
    const button = h('button', { 'aria-pressed': value === mine, onclick: () => {
      if (mine === value) return;
      mine = value;
      for (const b of sources) b.setAttribute('aria-pressed', String(b === button));
      void show();
    } }, tr(label));
    return button;
  });
  const dialog = h('dialog', { className: 'template' }, h('h2', {}, t.theme ? `${tr(t.label)} · ${tr(t.theme)}` : tr(t.label)),
    h('div', { className: 'viewer' }, screen, status), h('div', { className: 'player' }, play, bar, clock),
    ...(own.length ? [h('div', { className: 'switch', role: 'group', 'aria-label': tr('Prévia com') }, ...sources)] : []),
    h('p', {}, tr('Um projeto completo, com cortes, textos, transições e som. Tudo fica editável.')), note,
    h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Cancelar')), h('button', { className: 'primary', onclick: () => void start() }, tr('Usar este modelo'))));
  dialog.onclose = () => { preview?.close(); preview = null; dialog.remove(); };
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  $('body').append(dialog);
  dialog.showModal();
  void show();
}
