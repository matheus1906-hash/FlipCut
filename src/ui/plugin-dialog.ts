import { allEffects, defaultValues, effectById } from '../core/catalog/effects';
import { allTransitions } from '../core/catalog/transitions';
import { AUDIO_EFFECTS } from '../core/catalog/audio';
import { installPlugin, installedPlugins, uninstallPlugin } from '../engine/plugin-store';
import { tr } from '../i18n';
import { $, h, messageOf, toast } from './dom';
import { icon } from './icons';
import { Thumbs } from './thumbs';

const LIMIT = 512 * 1024;
export const PLUGIN_FILES = /\.(fs|isf|glsl)$/i;

/** Desenha o plugin uma vez antes de aceitar: se o código não funcionar aqui, a pessoa sabe na hora. */
export async function installFile(file: File) {
  if (file.size > LIMIT) throw new Error('plugin grande demais');
  const thumbs = new Thumbs();
  try {
    return await installPlugin(file.name, await file.text(), ({ kind, id }) => {
      const g = new OffscreenCanvas(32, 18).getContext('2d')!;
      thumbs.draw(g as unknown as CanvasRenderingContext2D, kind === 'effect' ? { effects: [{ type: id, on: true, values: defaultValues(effectById(id)!) }] } : { transition: id }, 0.5);
    });
  } finally { thumbs.dispose(); }
}

export function openPluginDialog(onChange: () => void) {
  const list = h('div', { className: 'plugins' });
  const input = h('input', { type: 'file', multiple: true, accept: '.fs,.isf,.glsl', hidden: true });
  const dialog = h('dialog', { className: 'performance' }, h('h2', {}, tr('Plugins')),
    h('p', { className: 'hint' }, tr('Já instalados: {effects} efeitos de imagem, {transitions} transições e {sounds} efeitos de som.', { effects: allEffects().length, transitions: allTransitions().length, sounds: AUDIO_EFFECTS.length })),
    h('p', {}, tr('Aceita dois formatos abertos, com milhares de opções grátis na internet: ISF (.fs), de isf.video, e transições de gl-transitions.com (.glsl).')),
    h('p', { className: 'hint' }, tr('Plugins VST e OFX são programas completos, com acesso a todo o computador. O FlipCut não os abre, para manter seus arquivos protegidos.')),
    list, input, h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Fechar')), h('button', { className: 'primary', onclick: () => input.click() }, tr('Instalar arquivos'))));
  const render = () => list.replaceChildren(...installedPlugins().map(x => h('div', { className: 'plugin' }, h('span', {}, x.name), h('small', {}, tr(x.kind === 'effect' ? 'Efeito' : 'Transição')),
    h('button', { className: 'icon', title: tr('Remover plugin'), 'aria-label': `${tr('Remover plugin')}: ${x.name}`, onclick: async () => { await uninstallPlugin(x.id); render(); onChange(); } }, icon('trash')))));
  input.onchange = async () => {
    for (const file of input.files!) try { const type = await installFile(file); toast(tr('Plugin instalado: {name}.', { name: type.label })); } catch (e) { toast(tr('Não foi possível abrir {name}: {reason}', { name: file.name, reason: messageOf(e) })); }
    input.value = '';
    render();
    onChange();
  };
  dialog.onclose = () => dialog.remove();
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  $('body').append(dialog);
  dialog.showModal();
  render();
}
