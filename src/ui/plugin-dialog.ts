import { allEffects, defaultValues, effectById } from '../core/catalog/effects';
import { allTransitions } from '../core/catalog/transitions';
import { AUDIO_EFFECTS } from '../core/catalog/audio';
import { installPlugin, installedPlugins, uninstallPlugin } from '../engine/plugin-store';
import { installedTools, removeTool } from '../engine/tools';
import { tr } from '../i18n';
import { $, h, messageOf, toast } from './dom';
import { icon } from './icons';
import { Thumbs } from './thumbs';
import { EXAMPLES, askInstall, toolError } from './tool-dialog';
import { TOOL_FILE, TOOL_LIMIT, ToolError, type Tool } from '../core/tools';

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

export async function installToolFile(file: File) { if (file.size > TOOL_LIMIT) throw new ToolError('plugin grande demais'); await askInstall(await file.text()); }

export function openPluginDialog(onChange: () => void, use: (tool: Tool) => void) {
  const edits = h('div', { className: 'plugins' }), examples = h('div', { className: 'plugins' });
  const list = h('div', { className: 'plugins' });
  const input = h('input', { type: 'file', multiple: true, accept: '.fs,.isf,.glsl,.flipcutplugin', hidden: true });
  const dialog = h('dialog', { className: 'performance' }, h('h2', {}, tr('Plugins')),
    h('p', { className: 'hint' }, tr('Já instalados: {effects} efeitos de imagem, {transitions} transições e {sounds} efeitos de som.', { effects: allEffects().length, transitions: allTransitions().length, sounds: AUDIO_EFFECTS.length })),
    h('p', {}, tr('Aceita dois formatos abertos, com milhares de opções grátis na internet: ISF (.fs), de isf.video, e transições de gl-transitions.com (.glsl).')),
    h('p', { className: 'hint' }, tr('Plugins VST e OFX são programas completos, com acesso a todo o computador. O FlipCut não os abre, para manter seus arquivos protegidos.')),
    list, h('h3', {}, tr('Plugins de edição')), h('p', { className: 'hint' }, tr('Mudam a linha do tempo numa caixa de areia: sem internet, sem arquivos e só com as permissões que você aceitar. Nada muda antes de você aprovar o plano.')), edits, examples, input, h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Fechar')), h('button', { className: 'primary', onclick: () => input.click() }, tr('Instalar arquivos'))));
  const drawTools = () => {
    const mine = installedTools(), left = EXAMPLES.filter(e => !mine.some(t => t.id === e.tool.id));
    edits.replaceChildren(...mine.map(t => h('div', { className: 'plugin', 'data-tool': t.id }, h('span', {}, tr(t.name)), h('small', { className: 'why' }, tr(t.description)),
      h('button', { 'data-use-tool': '', onclick: () => { dialog.close(); use(t); } }, tr('Usar')),
      h('button', { className: 'icon', title: tr('Remover plugin'), 'aria-label': `${tr('Remover plugin')}: ${tr(t.name)}`, onclick: () => void removeTool(t.id).then(drawTools) }, icon('trash')))));
    examples.replaceChildren(...left.map(({ tool, text }) => h('div', { className: 'plugin', 'data-example': tool.id }, h('span', {}, tr(tool.name)), h('small', { className: 'why' }, tr(tool.description)), h('button', { onclick: () => void askInstall(text).then(drawTools) }, tr('Instalar')))));
  };
  const render = () => list.replaceChildren(...installedPlugins().map(x => h('div', { className: 'plugin' }, h('span', {}, x.name), h('small', {}, tr(x.kind === 'effect' ? 'Efeito' : 'Transição')),
    h('button', { className: 'icon', title: tr('Remover plugin'), 'aria-label': `${tr('Remover plugin')}: ${x.name}`, onclick: async () => { await uninstallPlugin(x.id); render(); onChange(); } }, icon('trash')))));
  input.onchange = async () => {
    for (const file of input.files!) try { if (TOOL_FILE.test(file.name)) { await installToolFile(file); continue; } const type = await installFile(file); toast(tr('Plugin instalado: {name}.', { name: type.label })); } catch (e) { toast(tr('Não foi possível abrir {name}: {reason}', { name: file.name, reason: e instanceof ToolError ? toolError(e) : messageOf(e) })); }
    input.value = '';
    render(); drawTools();
    onChange();
  };
  dialog.onclose = () => dialog.remove();
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  $('body').append(dialog);
  dialog.showModal();
  render(); drawTools();
}
