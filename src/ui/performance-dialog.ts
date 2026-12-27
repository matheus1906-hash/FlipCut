import { USAGES, budgetFor, frameCacheBytes, workersFor, type Usage } from '../core/resources';
import type { Project } from '../core/types';
import type { Library } from '../engine/library';
import type { Settings, Tuning } from '../engine/machine';
import { formatNumber, tr } from '../i18n';
import { $, h } from './dom';

const LABELS: Record<Usage, [string, string]> = {
  light: ['Leve', 'Para usar outros programas ao mesmo tempo ou poupar bateria.'],
  balanced: ['Equilibrado', 'Rápido, com folga para o resto do computador.'],
  max: ['Máximo', 'Usa quase tudo o que a máquina tem.'],
};
const PREVIEWS: [Settings['preview'], string][] = [['auto', 'Automática'], [1, 'Nítido'], [0.5, 'Equilibrado'], [0.25, 'Leve']];
const PROXY_SIZES: Settings['proxySize'][] = [360, 540, 720, 1080];

/** Quanto do computador usar, e como lidar com vídeos pesados. */
export function openPerformanceDialog(tuning: Tuning, lib: Library, project: Project) {
  const { machine } = tuning;
  const describe = (usage: Usage) => {
    const b = budgetFor(machine, usage);
    return tr('Livre para o sistema: {cores} de {total} núcleos e {memory} GB de memória. Exporta até {workers} trechos ao mesmo tempo em 1080p.', {
      cores: b.reservedCores, total: machine.cores, memory: formatNumber(machine.memoryGB - b.memoryGB, 1), workers: workersFor(b, 1920, 1080) });
  };
  const details = h('p', { className: 'hint' });
  const options = USAGES.map(usage => {
    const radio = h('input', { type: 'radio', name: 'uso', value: usage, checked: tuning.settings.usage === usage });
    radio.onchange = () => { void tuning.set({ usage }); details.textContent = describe(usage); };
    return h('label', { className: 'option' }, radio, h('span', {}, h('b', {}, tr(LABELS[usage][0])), tr(LABELS[usage][1])));
  });
  details.textContent = describe(tuning.settings.usage);

  const row = (label: string, control: Node) => h('label', { className: 'row' }, h('span', {}, tr(label)), control);
  const pick = <T extends string | number>(values: [T, string][], value: T, set: (v: T) => void) => {
    const el = h('select', {}, ...values.map(([v, label]) => h('option', { value: v, selected: v === value }, tr(label))));
    el.onchange = () => set(values[el.selectedIndex][0]);
    return el;
  };
  const toggle = (label: string, checked: boolean, set: (v: boolean) => void) => {
    const input = h('input', { type: 'checkbox', checked });
    input.onchange = () => set(input.checked);
    return h('label', { className: 'check' }, input, tr(label));
  };
  const videos = project.media.filter(m => m.kind === 'video' && lib.files.has(m.id));
  const createAll = () => { for (const m of videos) if (!lib.proxies.urls.has(m.id)) lib.proxies.create(m, lib.files.get(m.id)!, tuning.settings.proxySize); };
  const dialog = h('dialog', { className: 'performance' }, h('h2', {}, tr('Desempenho')),
    h('p', { className: 'hint' }, tr('Seu computador: {cores} núcleos, {memory} GB de memória', { cores: machine.cores, memory: machine.memoryGB }) + (machine.gpu ? `, ${machine.gpu}.` : '.')),
    h('div', { role: 'radiogroup', 'aria-label': tr('Uso do computador') }, ...options), details,
    row('Visualização', pick(PREVIEWS, tuning.settings.preview, preview => void tuning.set({ preview }))),
    toggle('Deixar os efeitos prontos na memória enquanto o cursor está parado', tuning.settings.cache, cache => void tuning.set({ cache })),
    h('p', { className: 'hint' }, tr('Até {memory} GB. A faixa verde na régua mostra o que já toca sem engasgos.', { memory: formatNumber(frameCacheBytes(tuning.budget) / 2 ** 30, 1) })),
    h('h3', {}, tr('Cópias leves (proxies)')),
    h('p', { className: 'hint' }, tr('Você edita com uma cópia menor e exporta com o original. Elas ocupam espaço em disco.')),
    toggle('Criar sozinho para vídeos maiores que 1080p', tuning.settings.proxies === 'auto', on => void tuning.set({ proxies: on ? 'auto' : 'manual' })),
    toggle('Editar com as cópias leves', tuning.settings.useProxies, useProxies => void tuning.set({ useProxies })),
    row('Tamanho', pick(PROXY_SIZES.map(s => [s, `${s}p`]), tuning.settings.proxySize, proxySize => void tuning.set({ proxySize }))),
    h('div', { className: 'buttons' },
      h('button', { disabled: !videos.length, onclick: createAll }, tr('Criar para todos')),
      h('button', { disabled: !lib.proxies.states.size, onclick: () => void lib.proxies.clear() }, tr('Apagar cópias')),
      h('button', { className: 'primary', onclick: () => dialog.close() }, tr('Pronto'))));
  dialog.onclose = () => dialog.remove();
  $('body').append(dialog);
  dialog.showModal();
}
