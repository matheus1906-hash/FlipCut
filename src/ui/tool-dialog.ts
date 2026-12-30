// Instalar e usar um plugin de edição: as permissões aparecem antes de instalar, e o plano aparece antes de aplicar.
import { CHANGES, PERMISSIONS, ToolError, parseTool, type Option, type Tool, type Value } from '../core/tools';
import type { Store } from '../core/store';
import { installTool, installedTools, planWith, type Plan } from '../engine/tools';
import { formatNumber, tr } from '../i18n';
import { $, h, messageOf, toast } from './dom';

const files: Record<string, string> = import.meta.glob('../tools/*.flipcutplugin', { query: '?raw', import: 'default', eager: true });
export const EXAMPLES = Object.values(files).map(text => ({ text, tool: parseTool(text) }));

export const toolError = (e: unknown) => e instanceof ToolError ? `${tr('O plugin foi recusado')}: ${tr(e.reason)}${e.detail ? ` (${e.detail})` : ''}` : messageOf(e);
const permissionList = (t: Tool) => t.permissions.length ? h('ul', { 'data-permissions': '' }, ...t.permissions.map(p => h('li', {}, tr(PERMISSIONS[p])))) : h('p', {}, tr('Nenhuma mudança.'));

/** Mostra quem fez, o que o plugin poderá fazer e o que nunca poderá. Instala só com um clique da pessoa. */
export function askInstall(text: string): Promise<boolean> {
  const tool = parseTool(text), old = installedTools().find(t => t.id === tool.id), more = old ? tool.permissions.filter(p => !old.permissions.includes(p)) : [];
  return new Promise(resolve => {
    let done = false;
    const accept = h('button', { className: 'primary', 'data-accept-tool': '' }, tr('Permitir e instalar'));
    accept.onclick = () => { accept.disabled = true; void installTool(text).then(t => { done = true; toast(tr('Plugin instalado: {name}.', { name: tr(t.name) })); dialog.close(); }, (e: unknown) => { accept.disabled = false; toast(toolError(e)); }); };
    const dialog = h('dialog', { id: 'tool', className: 'wide' }, h('h2', {}, tr(tool.name)), h('p', { className: 'hint' }, [tool.version, tool.author].filter(Boolean).join(' · ')), h('p', {}, tr(tool.description)),
      ...old ? [h('p', {}, tr('Troca a versão {old} pela {new}.', { old: old.version, new: tool.version }))] : [], ...more.length ? [h('p', { role: 'alert' }, `⚠ ${tr('Pede permissões que a versão instalada não tinha.')}`)] : [],
      h('h3', {}, tr('Este plugin poderá')), permissionList(tool), h('h3', {}, tr('Nunca poderá')), h('p', { className: 'hint' }, tr('Usar a internet, abrir arquivos, ver as imagens ou ouvir o som, nem mudar algo sem você aprovar o plano. O nome do autor não é verificado.')),
      h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Cancelar')), accept));
    dialog.onclose = () => { dialog.remove(); resolve(done); };
    $('body').append(dialog);
    dialog.showModal();
  });
}

function field(o: Option, values: Record<string, Value>): HTMLElement {
  const label = (box: HTMLElement) => h('label', { className: 'option' }, h('span', {}, tr(o.label)), box);
  if (o.type === 'choice') { const box = h('select', { 'data-option': o.key }, ...o.choices!.map(c => h('option', { value: c }, c))); box.value = String(o.default); box.onchange = () => { values[o.key] = box.value; }; return label(box); }
  const box = h('input', { 'data-option': o.key, type: o.type === 'check' ? 'checkbox' : o.type, ...(o.type === 'number' && { min: String(o.min), max: String(o.max), step: 'any' }), ...(o.type === 'text' && { maxLength: 500 }) });
  if (o.type === 'check') box.checked = o.default === true; else box.value = String(o.default);
  box.oninput = () => { values[o.key] = o.type === 'check' ? box.checked : o.type === 'text' ? box.value : Math.min(o.max!, Math.max(o.min!, Number.isFinite(box.valueAsNumber) ? box.valueAsNumber : Number(o.default))); };
  return label(box);
}

const MOST_TEXTS = 100;
function drawPlan(plan: Plan): Node[] {
  const { changes, texts, notes } = plan;
  return [h('h3', {}, tr('Plano')), changes.length ? h('ul', { 'data-plan': '' }, ...changes.map(c => h('li', { 'data-change': c.change }, `${tr(CHANGES[c.change])}: ${formatNumber(c.count, 0)}`))) : h('p', { 'data-plan': '' }, tr('O plugin não mudou nada.')),
    ...texts.length ? [h('div', { className: 'texts' }, ...texts.slice(0, MOST_TEXTS).map(t => h('p', {}, h('small', {}, `${formatNumber(t.at, 1)} s · `), ...(t.before ? [h('del', {}, t.before), ' → '] : []), h('ins', {}, t.after))), ...(texts.length > MOST_TEXTS ? [h('p', { className: 'hint' }, tr('E mais {n}.', { n: texts.length - MOST_TEXTS }))] : []))] : [],
    ...notes.length ? [h('p', { className: 'hint' }, tr('Recado do plugin:')), ...notes.map(n => h('p', {}, n))] : []];
}

export function openToolDialog(tool: Tool, store: Store) {
  const values: Record<string, Value> = Object.fromEntries(tool.options.map(o => [o.key, o.default])), stop = new AbortController(), result = h('div', { role: 'status', 'aria-live': 'polite' });
  let plan: Plan | null = null, made = '';
  const see = h('button', { className: 'primary', 'data-see-plan': '' }, tr('Ver o plano')), apply = h('button', { className: 'primary', 'data-apply-plan': '', hidden: true }, tr('Aplicar'));
  const forget = () => { plan = null; apply.hidden = true; see.hidden = false; result.replaceChildren(); };
  see.onclick = async () => {
    see.disabled = true; result.textContent = tr('Rodando o plugin…');
    const before = JSON.stringify(store.project);
    try { plan = await planWith(tool, store.project, { ...values }, stop.signal); made = before; result.replaceChildren(...drawPlan(plan)); if (plan.changes.length) { apply.hidden = false; see.hidden = true; apply.focus(); } }
    catch (e) { if (!stop.signal.aborted) { console.warn('Plugin', e); result.replaceChildren(h('p', { role: 'alert', 'data-tool-error': '' }, `⚠ ${toolError(e)}`)); } }
    see.disabled = false;
  };
  apply.onclick = () => {
    if (!plan) return;
    if (JSON.stringify(store.project) !== made) { forget(); toast(tr('O projeto mudou. Veja o plano de novo.')); return; }
    const { project } = plan;
    store.update(p => Object.assign(p, { markers: project.markers, tracks: project.tracks }));
    toast(tr('Plano aplicado. Desfazer volta tudo de uma vez.'));
    dialog.close();
  };
  const form = h('div', {}, ...tool.options.map(o => field(o, values)));
  form.addEventListener('input', forget);
  const dialog = h('dialog', { id: 'tool', className: 'wide' }, h('h2', {}, tr(tool.name)), h('p', {}, tr(tool.description)), form, result, h('details', {}, h('summary', {}, tr('Este plugin poderá')), permissionList(tool)), h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Fechar')), see, apply));
  dialog.onclose = () => { stop.abort(); dialog.remove(); };
  $('body').append(dialog);
  dialog.showModal();
}
