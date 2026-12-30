import { versionsOf, type Version } from '../engine/versions';
import type { Reason } from '../core/versions';
import { formatNumber, localeTag, tr } from '../i18n';
import { $, h, messageOf, toast } from './dom';

const WHY: Record<Reason, string> = { time: 'Guardada sozinha', restore: 'Antes de voltar no tempo', update: 'Antes de atualizar para esta versão do programa' };

/** Estados anteriores de um projeto. Voltar a um deles guarda antes o de agora. */
export async function openVersionsDialog(id: string, name: string, restore: (at: number) => Promise<void>) {
  const list = await versionsOf(id);
  const row = (v: Version) => {
    const picture = h('span', { className: 'picture' }); if (v.thumb) picture.style.backgroundImage = `url(${v.thumb})`;
    const back = h('button', { 'data-restore': v.at }, tr('Voltar para esta'));
    back.onclick = () => { back.disabled = true; void restore(v.at).then(() => dialog.close(), (e: unknown) => { back.disabled = false; console.error(e); toast(messageOf(e)); }); };
    return h('article', { 'data-version': v.reason }, picture, h('div', {}, h('b', {}, new Date(v.at).toLocaleString(localeTag(), { dateStyle: 'medium', timeStyle: 'short' })), h('small', {}, `${tr(WHY[v.reason])} · ${tr('Clipes: {n}', { n: v.clips })} · ${formatNumber(v.duration, 1)} s`)), back);
  };
  const dialog = h('dialog', { id: 'versions', className: 'wide' }, h('h2', {}, `${tr('Versões anteriores')}: ${name}`), h('p', { className: 'hint' }, tr('Uma cópia da edição é guardada a cada 10 minutos de trabalho. Ficam as da última hora, uma por hora do último dia e uma por dia do último mês.')),
    h('div', { className: 'versions' }, ...list.length ? list.map(row) : [h('p', { className: 'empty' }, tr('Ainda não há versões anteriores deste projeto.'))]), h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Fechar'))));
  dialog.onclose = () => dialog.remove();
  $('body').append(dialog);
  dialog.showModal();
}
