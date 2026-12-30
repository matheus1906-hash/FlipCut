import { projectDuration } from '../core/project';
import type { Store } from '../core/store';
import { materialOf } from '../engine/exporter';
import type { Library } from '../engine/library';
import { Stills } from '../engine/stills';
import { tr } from '../i18n';
import { checklist } from './checklist';
import { $, h, messageOf, safeFileName, toast } from './dom';
import { chooseFile, wasCancelled, writeFile } from './save-file';

const MOST = 60, SMALL = 220, GAP = 8, FOOT = 22;
const showTime = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
/** Um quadro por segundo; em vídeo longo, sessenta espalhados por igual. */
export const sheetTimes = (seconds: number) => { const n = Math.max(1, Math.min(MOST, Math.ceil(seconds))); return Array.from({ length: n }, (_, i) => seconds * (i + 0.5) / n); };

/** O vídeo inteiro de uma vez, ao lado da lista de conferência. Quem aprova é a pessoa. */
export function openContactSheet(store: Store, lib: Library, seek: (t: number) => void) {
  const p = structuredClone(store.project), ctl = new AbortController(), k = SMALL / Math.min(p.width, p.height), width = Math.round(p.width * k), height = Math.round(p.height * k), times = sheetTimes(projectDuration(p));
  const grid = h('div', { className: 'sheet', role: 'group', 'aria-label': tr('Quadros do vídeo') }), list = h('div', { className: 'check-area' }), note = h('p', { className: 'hint', role: 'status' });
  const save = h('button', { disabled: true }, tr('Salvar folha'));
  const dialog = h('dialog', { id: 'sheet', className: 'wide' }, h('h2', {}, tr('Folha de contato')), h('div', { className: 'sheet-body' }, grid, h('div', { className: 'shorts' }, h('h3', {}, tr('Conferir olhando os quadros')), list, note)),
    h('p', { className: 'hint' }, tr('O programa não julga as imagens: quem aprova é você. Um quadro por segundo pode deixar passar um defeito rápido; assista também ao vídeo.')), h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Fechar')), save));
  const drawList = () => { list.replaceChildren(...checklist(store, drawList)); };
  const cells: HTMLCanvasElement[] = [];
  save.onclick = async () => {
    const cols = Math.min(10, Math.ceil(Math.sqrt(cells.length * height / width))), rows = Math.ceil(cells.length / cols), all = new OffscreenCanvas(cols * (width + GAP) + GAP, rows * (height + FOOT + GAP) + GAP), g = all.getContext('2d')!;
    g.fillStyle = '#111'; g.fillRect(0, 0, all.width, all.height); g.font = '14px sans-serif'; g.fillStyle = '#fff';
    cells.forEach((c, i) => { const x = GAP + i % cols * (width + GAP), y = GAP + Math.floor(i / cols) * (height + FOOT + GAP); g.drawImage(c, x, y); g.fillText(showTime(times[i]), x, y + height + 16); });
    const name = safeFileName(`${tr(p.name)} - ${tr('Folha de contato')}.jpg`);
    try { await writeFile(await chooseFile(name), name, (await all.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).stream()); } catch (e) { if (!wasCancelled(e)) { console.error(e); toast(messageOf(e)); } }
  };
  const draw = async () => {
    const stills = new Stills(materialOf(p, lib), width, height, ctl.signal);
    try {
      for (const [i, t] of times.entries()) {
        const image = await stills.at(t), canvas = h('canvas', { width, height });
        canvas.getContext('2d')!.drawImage(image, 0, 0); image.close();
        cells.push(canvas);
        grid.append(h('button', { 'data-frame-at': t, 'aria-label': tr('Ir para {time}', { time: showTime(t) }), onclick: () => { seek(t); dialog.close(); } }, canvas, h('small', {}, showTime(t))));
        note.textContent = `${i + 1} / ${times.length}`;
      }
      note.textContent = tr('Clique num quadro para ir até ele.');
      save.disabled = false;
    } catch (e) { if (!ctl.signal.aborted) { console.error(e); note.textContent = messageOf(e); } } finally { stills.close(); }
  };
  dialog.onclose = () => { ctl.abort(); dialog.remove(); };
  drawList();
  $('body').append(dialog);
  dialog.showModal();
  void draw();
}
