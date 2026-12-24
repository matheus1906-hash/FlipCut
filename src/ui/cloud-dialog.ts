import { clouds, isDesktop, type Cloud } from '../engine/services';
import { tr } from '../i18n';
import { $, h, messageOf } from './dom';

/** Trazer arquivos do Google Drive, MEGA e outras nuvens. A escolha acontece na janela do sistema; o FlipCut não pede senha. */
export async function openCloudDialog(receive: (files: File[]) => Promise<void>) {
  const list: Cloud[] = isDesktop() ? await clouds.list() : [];
  const note = h('p', { className: 'hint', role: 'status' });
  const say = (e: unknown) => { note.textContent = messageOf(e); };
  const bring = async (id: string) => {
    for (const b of dialog.querySelectorAll('button')) b.disabled = true;
    try {
      const files = await clouds.pick(id, name => { note.textContent = tr('Trazendo {name}…', { name }); });
      if (files.length) { dialog.close(); await receive(files); }
    } catch (e) { say(e); } finally { for (const b of dialog.querySelectorAll('button')) b.disabled = false; }
  };
  const card = (c: Cloud) => h('div', { className: `cloud${c.ready ? ' ready' : ''}` }, h('b', {}, c.name), h('small', {}, c.ready ? tr('Pasta encontrada neste computador') : tr('Baixe pelo site ou instale o programa deles')),
    c.ready ? h('button', { className: 'primary', onclick: () => void bring(c.id) }, tr('Escolher arquivos')) : h('button', { onclick: () => void clouds.visit(c.id).catch(say) }, tr('Abrir o site')));
  const local = () => { dialog.close(); $('#file').click(); };
  const dialog = h('dialog', { className: 'clouds' }, h('h2', {}, tr('Trazer da nuvem')),
    h('p', {}, tr('Escolha de onde vêm os arquivos. O FlipCut nunca vê sua senha: ele abre a pasta que o serviço já mantém no computador.')),
    h('div', { className: 'cloud-list' }, ...[...list].sort((a, b) => Number(b.ready) - Number(a.ready)).map(card)), ...(list.length ? [] : [h('p', {}, tr('No navegador, baixe o arquivo pelo site da nuvem e escolha aqui.'))]), note,
    h('div', { className: 'buttons' }, h('button', { onclick: local }, tr('Escolher neste computador')), h('button', { onclick: () => dialog.close() }, tr('Fechar'))));
  dialog.onclose = () => dialog.remove();
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  $('body').append(dialog);
  dialog.showModal();
}
