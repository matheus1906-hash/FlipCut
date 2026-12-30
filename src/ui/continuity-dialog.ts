// Mostra os cortes em que algo muda de um lado para o outro, com os dois quadros lado a lado.
import { BREAKS } from '../core/continuity';
import type { Project } from '../core/types';
import { checkContinuity, type CutCheck } from '../engine/continuity';
import { materialOf } from '../engine/exporter';
import type { Library } from '../engine/library';
import { tr } from '../i18n';
import { $, h, messageOf, toast } from './dom';
import { wasCancelled } from './save-file';

const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const picture = (image: ImageBitmap, label: string) => { const c = h('canvas', { width: image.width, height: image.height, role: 'img', 'aria-label': label }); c.getContext('2d')!.drawImage(image, 0, 0); return c; };

export function openContinuityDialog(lib: Library, hooks: { project(): Project; cores(): number; go(t: number): void; /** Marca ou desmarca um corte como escolha da pessoa. */ allow(key: string, on: boolean): void }) {
  const ctl = new AbortController(), status = h('p', { className: 'hint', role: 'status' }, tr('Olhando os cortes…')), body = h('div', { className: 'breaks' });
  let found: CutCheck[] = [];
  const row = (c: CutCheck, fine: boolean) => {
    const on = h('input', { type: 'checkbox', checked: fine }); on.onchange = () => { hooks.allow(c.key, on.checked); draw(); };
    return h('article', { 'data-break': c.breaks.join(' ') }, picture(c.before, tr('Antes do corte')), picture(c.after, tr('Depois do corte')), h('div', {}, h('b', {}, tr('Corte em {time}', { time: clock(c.at) })), h('ul', {}, ...c.breaks.map(b => h('li', {}, tr(BREAKS[b])))),
      h('div', { className: 'pair' }, h('button', { onclick: () => { hooks.go(c.at); dialog.close(); } }, tr('Ir para o corte')), h('label', { className: 'check' }, on, tr('É de propósito')))));
  };
  const draw = () => {
    const fine = new Set(hooks.project().onPurpose ?? []), sharp = found.filter(c => !c.plain && !fine.has(c.key)), moves = found.filter(c => c.plain && !fine.has(c.key)), done = found.filter(c => fine.has(c.key));
    const group = (id: string, title: string, list: CutCheck[], ok: boolean) => list.length ? [h('details', { 'data-breaks': id }, h('summary', {}, `${tr(title)}: ${list.length}`), ...list.map(c => row(c, ok)))] : [];
    status.textContent = sharp.length ? tr('Cortes para olhar: {n}', { n: sharp.length }) : tr('Nenhum corte com mudança brusca de luz, roupa ou personagem.');
    body.replaceChildren(...sharp.map(c => row(c, false)), ...group('moves', 'Só trocam de cenário', moves, false), ...group('fine', 'Marcados como de propósito', done, true));
  };
  const dialog = h('dialog', { id: 'continuity', className: 'wide' }, h('h2', {}, tr('Continuidade')), status, body, h('p', { className: 'hint' }, tr('Compara as cores e quem aparece nos dois lados de cada corte da trilha principal. Não sabe se a mudança é erro ou escolha, e pode errar com pessoas de costas ou muito perto.')), h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Fechar'))));
  dialog.onclose = () => { ctl.abort(); for (const c of found) { c.before.close(); c.after.close(); } dialog.remove(); };
  $('body').append(dialog); dialog.showModal();
  checkContinuity(materialOf(hooks.project(), lib), hooks.cores(), r => { status.textContent = tr('Olhando os cortes: {percent}%', { percent: Math.floor(r * 100) }); }, ctl.signal).then(list => { found = list; draw(); }, (e: unknown) => { if (wasCancelled(e) || ctl.signal.aborted) return; console.error(e); status.textContent = ''; toast(messageOf(e)); });
}
