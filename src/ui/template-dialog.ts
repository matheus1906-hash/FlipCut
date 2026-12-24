import { stillOf, templateById, type Template } from '../core/catalog/templates';
import type { Project } from '../core/types';
import { tr } from '../i18n';
import { $, h } from './dom';

/** Antes de trocar o projeto: o que o modelo monta e com quais imagens. */
export function openTemplateDialog(id: string, project: Project, build: (t: Template, own: boolean) => Promise<void>) {
  const t = templateById(id), own = project.media.filter(m => m.kind === 'video' || m.kind === 'image').length, busy = project.tracks.some(x => x.clips.length);
  const note = h('p', { className: 'hint' }, busy ? tr('O projeto atual será substituído. Desfazer traz ele de volta.') : '');
  const start = async (mine: boolean) => {
    for (const b of dialog.querySelectorAll('button')) b.disabled = true;
    note.textContent = tr('Montando…');
    try { await build(t, mine); } finally { dialog.close(); }
  };
  const dialog = h('dialog', { className: 'template' }, h('img', { src: stillOf(t), alt: '', width: 384, height: 216 }), h('h2', {}, t.theme ? `${tr(t.label)} · ${tr(t.theme)}` : tr(t.label)),
    h('p', {}, tr('Um projeto completo, com cortes, textos, transições e som. Tudo fica editável.')), note,
    h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Cancelar')), h('button', { className: own ? '' : 'primary', onclick: () => start(false) }, tr('Usar vídeos de exemplo')),
      ...(own ? [h('button', { className: 'primary', onclick: () => start(true) }, tr('Usar as minhas mídias'))] : [])));
  dialog.onclose = () => dialog.remove();
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  $('body').append(dialog);
  dialog.showModal();
}
