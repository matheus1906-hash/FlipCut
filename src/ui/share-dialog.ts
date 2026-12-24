import { lock, makePack } from '../core/pack';
import type { Project } from '../core/types';
import { formatNumber, tr } from '../i18n';
import { $, h, messageOf, safeFileName, toast } from './dom';
import { chooseFile, wasCancelled, writeFile } from './save-file';

const SHORTEST = 8;
const showSize = (bytes: number) => bytes > 1e9 ? `${formatNumber(bytes / 1e9, 1)} GB` : `${formatNumber(Math.max(0.1, bytes / 1e6), 1)} MB`;

/** Gera um arquivo com o projeto e as mídias, aberto para todos ou fechado com senha. */
export function openShareDialog(p: Project, files: Map<string, Blob>) {
  let secret = false;
  const total = p.media.reduce((sum, m) => sum + (files.get(m.id)?.size ?? 0), 0);
  const option = (value: boolean, title: string, detail: string) => h('label', { className: 'option' },
    h('input', { type: 'radio', name: 'share', checked: value === secret, 'data-secret': value, onchange: () => { secret = value; fields.hidden = !secret; } }), h('span', {}, h('b', {}, tr(title)), tr(detail)));
  const [first, second] = [0, 1].map(() => h('input', { type: 'password', autocomplete: 'new-password', maxLength: 200 }));
  const fields = h('div', { hidden: true }, h('label', { className: 'row' }, h('span', {}, tr('Senha')), first), h('label', { className: 'row' }, h('span', {}, tr('Repita a senha')), second),
    h('p', { className: 'hint' }, tr('Ninguém consegue recuperar esta senha, nem o FlipCut. Mande-a por outro caminho, separada do arquivo.')));
  const media = h('input', { type: 'checkbox', checked: true }), go = h('button', { className: 'primary' }, tr('Criar arquivo'));
  go.onclick = async () => {
    if (secret && first.value.length < SHORTEST) { toast(tr('Use uma senha com pelo menos {count} letras ou números.', { count: SHORTEST })); return; }
    if (secret && first.value !== second.value) { toast(tr('As duas senhas estão diferentes.')); return; }
    const name = `${safeFileName(tr(p.name))}.flipcutpack`;
    try {
      const handle = await chooseFile(name);
      go.disabled = true; go.textContent = tr('Gravando…');
      const pack = makePack(p, media.checked ? files : new Map());
      await writeFile(handle, name, secret ? lock(pack, first.value) : pack.stream() as ReadableStream<Uint8Array<ArrayBuffer>>);
      toast(tr('Projeto pronto para enviar. Quem receber abre no FlipCut, em Abrir arquivo.'));
      dialog.close();
    } catch (e) {
      go.disabled = false; go.textContent = tr('Criar arquivo');
      if (!wasCancelled(e)) toast(messageOf(e));
    }
  };
  const dialog = h('dialog', { className: 'performance share' }, h('h2', {}, tr('Compartilhar projeto')),
    option(false, 'Público', 'Qualquer pessoa que receber o arquivo pode abrir e editar.'), option(true, 'Privado', 'Só abre com a senha que você escolher.'), fields,
    h('label', { className: 'check' }, media, tr('Levar os vídeos, fotos e sons junto ({size})', { size: showSize(total) })),
    h('p', { className: 'hint' }, tr('Você manda o arquivo por onde preferir: nuvem, mensagem ou pen drive. O FlipCut não envia nada para a internet.')),
    h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Cancelar')), go));
  dialog.onclose = () => dialog.remove();
  $('body').append(dialog);
  dialog.showModal();
}

/** Pede a senha de um projeto privado. Devolve null se a pessoa desistir. */
export const askPassword = (wrong: boolean) => new Promise<string | null>(done => {
  const input = h('input', { type: 'password', autocomplete: 'off', maxLength: 200, 'aria-label': tr('Senha') });
  const form = h('form', { method: 'dialog' }, h('h2', {}, tr('Projeto privado')), h('p', { className: 'hint' }, tr(wrong ? 'Senha errada ou arquivo alterado. Tente de novo.' : 'Digite a senha que veio com o arquivo.')), input,
    h('div', { className: 'buttons' }, h('button', { type: 'button', onclick: () => dialog.close() }, tr('Cancelar')), h('button', { className: 'primary' }, tr('Abrir'))));
  const dialog = h('dialog', { className: 'share' }, form);
  let answer: string | null = null;
  form.onsubmit = () => { answer = input.value; };
  dialog.onclose = () => { dialog.remove(); done(answer); };
  $('body').append(dialog);
  dialog.showModal();
});
