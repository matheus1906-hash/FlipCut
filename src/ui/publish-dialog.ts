import { captionClips } from '../core/captions';
import { SIZE_LIMITS, type Loss } from '../core/delivery';
import { PLATFORMS, isVertical, type Platform } from '../core/platforms';
import { FIELDS, OWN_FIELDS, TEXT_LIMITS, alreadyMade, blockers, cutPrint, headline, textProblems, type OwnField, type Package } from '../core/post';
import { projectDuration } from '../core/project';
import type { Store } from '../core/store';
import type { Project } from '../core/types';
import { materialOf } from '../engine/exporter';
import type { Library } from '../engine/library';
import { bestFrame, coverFile } from '../engine/stills';
import { formatNumber, tr } from '../i18n';
import { pendingChecks } from './checklist';
import { SOUND, dayFolder, fitFor, journal, ordersFor, reportText, today } from './deliver';
import { $, h, messageOf, toast } from './dom';
import type { ExportPanel } from './export-panel';
import { blockerText } from './post-panel';
import { wasCancelled } from './save-file';

export const LOSS_TEXT: Record<Loss, string> = { none: 'sem perda visível esperada', small: 'perda pequena estimada', clear: 'perda visível estimada em cenas agitadas', heavy: 'perda forte estimada; prefira um vídeo mais curto ou menor' };
const PROBLEMS = { title: 'Título longo demais para este canal.', noTitle: 'Falta o título.', description: 'Descrição longa demais para este canal.', tags: 'Hashtags demais para este canal.' };

/** Separa, para cada canal, vídeo, capa, legenda, textos e dados. Nada é enviado. */
export function openPublishDialog(store: Store, lib: Library, panel: ExportPanel, cursor: number) {
  const ctl = new AbortController(), length = projectDuration(store.project), day = today();
  const picked = new Set(PLATFORMS.filter(a => length <= a.longest + 0.05).map(a => a.id));
  const rows = h('div', { className: 'channels' }), stops = h('div', { className: 'issues', role: 'status' }), note = h('p', { className: 'hint', role: 'status' });
  const limit = h('select', { 'data-limit': '' }, h('option', { value: 0 }, tr('Sem limite')), ...SIZE_LIMITS.map(n => h('option', { value: n }, tr('Até {n} MB', { n }))));
  const coverAt = h('select', {}, h('option', { value: 'best' }, tr('Escolher o quadro mais nítido')), h('option', { value: 'here' }, tr('Usar o quadro do cursor'))), coverText = h('input', { type: 'text', maxLength: 120, placeholder: tr('Texto da capa (opcional)') });
  const twice = h('input', { type: 'checkbox', 'data-twice': '' }), twiceRow = h('label', { className: 'check', hidden: true }, twice, tr('Preparar mesmo assim'));
  const go = h('button', { className: 'primary', 'data-go': '' }, tr('Preparar arquivos'));
  const row = (label: string, control: Node) => h('label', { className: 'row' }, h('span', {}, tr(label)), control);
  const dialog = h('dialog', { id: 'publish', className: 'wide' }, h('h2', {}, tr('Preparar publicação')), rows, h('div', { className: 'export-rows' }, row('Peso máximo', limit), row('Capa', coverAt), row('Texto da capa', coverText)), stops, twiceRow, note,
    h('p', { className: 'hint' }, tr('Sai uma pasta com a data de hoje: vídeo, capa, legenda, textos e um arquivo de dados para cada canal. Publicar é sempre com você, fora do FlipCut.')), h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Fechar')), go));

  const sizeOf = (a: Platform, p: Project) => fitFor(a, p, length, +limit.value);
  const repeated = (p: Project) => { const print = cutPrint(p), known = journal(); return PLATFORMS.filter(a => picked.has(a.id)).flatMap(a => { const same = alreadyMade(known, print, a.label, headline(p, a.id)); return same ? [{ a, ...same }] : []; }); };

  const review = () => {
    const p = store.project, hard = blockers(p).map(blockerText), again = repeated(p), soft = [
      ...(isVertical(p) ? [] : [tr('O projeto não está em pé. Monte o Short para mudar para 9:16.')]), ...(pendingChecks(p) ? [tr('Itens por conferir antes de publicar: {n}', { n: pendingChecks(p) })] : []), ...(captionClips(p).length ? [] : [tr('Sem legendas. Muita gente assiste sem som.')]),
      ...again.map(x => tr(x.same === 'cut' ? '{app}: este mesmo corte já foi preparado em {date}, no arquivo {name}.' : '{app}: já existe um vídeo com este título, preparado em {date}: {name}.', { app: x.a.label, date: x.entry.quando.slice(0, 10), name: x.entry.arquivo }))];
    for (const a of PLATFORMS) {
      const box = rows.querySelector<HTMLElement>(`[data-channel="${a.id}"] small`)!, s = sizeOf(a, p), bad = textProblems(p, a.id).map(k => tr(PROBLEMS[k]));
      box.textContent = [length > a.longest + 0.05 ? tr('Passa do limite do {app}: {time}.', { app: a.label, time: `${Math.floor(a.longest / 60)}:${String(a.longest % 60).padStart(2, '0')}` }) : '', s.fit ? `${tr('Cerca de {size}', { size: `${formatNumber((s.fit.bitrate + SOUND) / 8e6 * length, 1)} MB` })}${+limit.value ? `, ${tr(LOSS_TEXT[s.fit.loss])}` : ''}` : tr('Não cabe neste limite: o vídeo é longo demais.'), ...bad].filter(Boolean).join(' · ');
    }
    const tight = PLATFORMS.some(a => picked.has(a.id) && !sizeOf(a, p).fit);
    stops.replaceChildren(...hard.map(t => h('p', { className: 'issue', 'data-hard': '' }, `⛔ ${t}`)), ...soft.map(t => h('p', { className: 'issue' }, `⚠ ${t}`)));
    twiceRow.hidden = !again.length;
    go.disabled = !!hard.length || !picked.size || tight || !!again.length && !twice.checked;
  };

  rows.replaceChildren(...PLATFORMS.map(a => {
    const on = h('input', { type: 'checkbox', checked: picked.has(a.id) });
    on.onchange = () => { if (on.checked) picked.add(a.id); else picked.delete(a.id); review(); };
    const own = (f: OwnField) => {
      const { post } = store.project, box = f === 'title' || f === 'tags' ? h('input', { type: 'text' }) : h('textarea', { rows: 2 });
      box.value = post?.own[a.id]?.[f] ?? ''; box.placeholder = post?.values[f] || (f === 'title' ? headline(store.project) : tr('Igual ao geral')); box.setAttribute('data-own', f); box.maxLength = f === 'title' ? TEXT_LIMITS[a.id].title : 5000;
      box.onchange = () => { store.update(p => { p.post ??= { kit: '', values: {}, texts: [], required: [], verified: false, ad: false, ai: false, own: {} }; const mine = { ...p.post.own[a.id] }; if (box.value.trim()) mine[f] = box.value; else delete mine[f]; p.post.own = { ...p.post.own, [a.id]: mine }; }); review(); };
      return h('label', { className: 'field-row' }, h('span', {}, tr(FIELDS[f])), box);
    };
    return h('article', { 'data-channel': a.id }, h('label', { className: 'check' }, on, h('b', {}, a.label)), h('small', {}), h('details', {}, h('summary', {}, tr('Textos só deste canal')), ...OWN_FIELDS.map(own)));
  }));
  limit.onchange = twice.onchange = review;

  go.onclick = async () => {
    const p = structuredClone(store.project), material = materialOf(p, lib), chosen = PLATFORMS.filter(a => picked.has(a.id)), done: Package[] = [];
    go.disabled = true;
    try {
      const where = await dayFolder(day);
      note.textContent = tr('Fazendo a capa…');
      const cover = await coverFile(material, coverAt.value === 'here' ? Math.min(cursor, Math.max(0, length - 0.05)) : await bestFrame(material, ctl.signal), coverText.value, ctl.signal);
      const finished = async (pack: Package) => { done.push(pack); if (done.length === chosen.length) await where.write(`${tr('Relatório de entrega')}.txt`, reportText(done)); };
      for (const order of ordersFor(material, chosen, { limit: +limit.value, day, cover, where, finished })) panel.queue.add(order);
      dialog.close();
      panel.open();
      toast(tr('Na fila. Cada canal ganha vídeo, capa, legenda, textos e dados.'));
    } catch (e) {
      if (!wasCancelled(e) && !ctl.signal.aborted) { console.error(e); toast(messageOf(e)); }
      note.textContent = '';
      review();
    }
  };
  dialog.onclose = () => { ctl.abort(); dialog.remove(); };
  $('body').append(dialog);
  review();
  dialog.showModal();
}
