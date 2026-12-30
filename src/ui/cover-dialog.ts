import { coverScore, lookOf } from '../core/picture';
import { projectDuration } from '../core/project';
import { withCover } from '../core/shorts';
import type { Project } from '../core/types';
import { materialOf } from '../engine/exporter';
import type { Library } from '../engine/library';
import { Stills } from '../engine/stills';
import { SubjectFinder } from '../engine/subjects';
import { tr } from '../i18n';
import { $, h, messageOf, safeFileName, toast } from './dom';
import { chooseFile, wasCancelled, writeFile } from './save-file';

const CHOICES = 12, SMALL = 240;
const showTime = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

/** Sugere quadros nítidos e com gente, deixa pôr um texto e salva a imagem no tamanho do vídeo. */
export function openCoverDialog(p: Project, lib: Library, cores: number, cursor: number) {
  const ctl = new AbortController(), end = projectDuration(p), k = SMALL / Math.min(p.width, p.height), width = Math.round(p.width * k), height = Math.round(p.height * k), material = materialOf(p, lib);
  const grid = h('div', { className: 'cover-grid', role: 'group', 'aria-label': tr('Quadros sugeridos') }), big = h('canvas', { width, height, 'aria-label': tr('Capa') }), hint = h('p', { className: 'hint', role: 'status' }, tr('Procurando os melhores quadros…'));
  const text = h('textarea', { rows: 2, maxLength: 120, placeholder: tr('Texto da capa (opcional)'), 'aria-label': tr('Texto da capa (opcional)') });
  const save = h('button', { className: 'primary', disabled: true }, tr('Salvar imagem')), here = h('button', {}, tr('Usar o quadro do cursor'));
  const dialog = h('dialog', { id: 'cover', className: 'wide' }, h('h2', {}, tr('Capa')), h('div', { className: 'cover-body' }, big, h('div', {}, grid, text, hint)),
    h('p', { className: 'hint' }, tr('Alguns aplicativos só aceitam como capa um quadro do próprio vídeo. Nesse caso, procure lá o mesmo instante.')),
    h('div', { className: 'buttons' }, here, h('button', { onclick: () => dialog.close() }, tr('Fechar')), save));
  let chosen = -1, turn = 0, drawing: Stills | null = null;
  const cards = new Map<number, HTMLButtonElement>();

  const show = async () => {
    if (chosen < 0) return;
    const mine = ++turn, at = chosen;
    save.disabled = false;
    drawing?.close();
    const stills = drawing = new Stills({ ...material, project: withCover(p, at, text.value) }, width, height, ctl.signal);
    try { const image = await stills.at(at); if (mine === turn) big.getContext('2d')!.drawImage(image, 0, 0); image.close(); } catch (e) { if (mine === turn && !ctl.signal.aborted) hint.textContent = messageOf(e); } finally { stills.close(); }
  };
  const choose = (t: number) => {
    chosen = t;
    for (const [at, card] of cards) card.setAttribute('aria-pressed', String(at === t));
    hint.textContent = tr('Quadro escolhido: {time}', { time: showTime(t) });
    void show();
  };
  let typing = 0;
  text.oninput = () => { clearTimeout(typing); typing = window.setTimeout(() => void show(), 350); };
  here.onclick = () => choose(Math.min(cursor, Math.max(0, end - 0.05)));
  save.onclick = async () => {
    const name = safeFileName(`${tr(p.name)} - ${tr('Capa')}.jpg`);
    save.disabled = true;
    const stills = new Stills({ ...material, project: withCover(p, chosen, text.value) }, p.width, p.height, ctl.signal);
    try {
      const handle = await chooseFile(name), image = await stills.at(chosen), canvas = new OffscreenCanvas(p.width, p.height);
      canvas.getContext('2d')!.drawImage(image, 0, 0);
      await writeFile(handle, name, (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.94 })).stream());
      toast(tr('Capa salva.'));
    } catch (e) { if (!wasCancelled(e) && !ctl.signal.aborted) { console.error(e); toast(messageOf(e)); } } finally { stills.close(); save.disabled = false; }
  };

  const search = async () => {
    const stills = new Stills(material, width, height, ctl.signal), finder = new SubjectFinder(cores, ctl.signal), found: { t: number; score: number; card: HTMLButtonElement }[] = [];
    try {
      for (let i = 0; i < CHOICES; i++) {
        const t = end * (i + 0.5) / CHOICES, image = await stills.at(t), canvas = h('canvas', { width, height }), g = canvas.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(image, 0, 0);
        const look = lookOf(g.getImageData(0, 0, width, height).data, width, height), people = await finder.look(image);
        const card = h('button', { 'aria-pressed': 'false', 'aria-label': showTime(t), onclick: () => choose(t) }, canvas, h('small', {}, showTime(t)));
        cards.set(t, card);
        found.push({ t, score: coverScore(look, people.length), card });
        // Os melhores primeiro, mas sem trocar de lugar enquanto a pessoa escolhe.
        grid.append(card);
      }
      found.sort((a, b) => b.score - a.score);
      if (chosen < 0) { grid.replaceChildren(...found.map(f => f.card)); choose(found[0].t); }
    } catch (e) { if (!ctl.signal.aborted) { console.error(e); hint.textContent = messageOf(e); } } finally { stills.close(); finder.close(); }
  };
  dialog.onclose = () => { ctl.abort(); clearTimeout(typing); dialog.remove(); };
  $('body').append(dialog);
  dialog.showModal();
  void search();
}
