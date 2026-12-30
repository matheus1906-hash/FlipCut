import { captionClips, captionFile } from '../core/captions';
import { SIZE_LIMITS, bitrateFor, deliveryById, fitSize, rateFor, usualBitrate, type Codec, type Loss } from '../core/delivery';
import { PLATFORMS, isVertical, type Platform } from '../core/platforms';
import { FIELDS, OWN_FIELDS, TEXT_LIMITS, alreadyMade, blockers, cutPrint, fileBase, headline, packageOf, packageText, textProblems, type OwnField, type Package, type Prepared } from '../core/post';
import { projectDuration } from '../core/project';
import type { Store } from '../core/store';
import type { Project } from '../core/types';
import type { Outcome } from '../engine/export-queue';
import { materialOf } from '../engine/exporter';
import { FORMATS } from '../engine/formats';
import type { Library } from '../engine/library';
import { bestFrame, coverFile } from '../engine/stills';
import { formatNumber, tr } from '../i18n';
import { blockerText } from './post-panel';
import { pendingChecks } from './checklist';
import { $, download, h, messageOf, safeFileName, toast } from './dom';
import type { ExportPanel } from './export-panel';
import { canPickFolder, chooseFolder, placeAt, placeIn, wasCancelled, writeIn, type Folder } from './save-file';

const KEY = 'flipcut.preparados', MOST = 5000, SOUND = 192e3;
export function journal(): Prepared[] {
  try { const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(saved) ? saved.filter((x): x is Prepared => !!x && ['print', 'canal', 'titulo', 'arquivo', 'quando'].every(k => typeof (x as Record<string, unknown>)[k] === 'string')) : []; } catch { return []; }
}
const remember = (entry: Prepared) => { try { localStorage.setItem(KEY, JSON.stringify([...journal(), entry].slice(-MOST))); } catch { /* só perde o aviso de repetido */ } };
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const LOSS_TEXT: Record<Loss, string> = { none: 'sem perda visível esperada', small: 'perda pequena estimada', clear: 'perda visível estimada em cenas agitadas', heavy: 'perda forte estimada; prefira um vídeo mais curto ou menor' };
const PROBLEMS = { title: 'Título longo demais para este canal.', noTitle: 'Falta o título.', description: 'Descrição longa demais para este canal.', tags: 'Hashtags demais para este canal.' };

let folder: Folder | null = null;
const dayFolder = async (root: Folder, day: string) => await root.getDirectoryHandle(day, { create: true }) as Folder;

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

  const sizeOf = (a: Platform, p: Project) => {
    const d = deliveryById(a.id)!, k = Math.min(1, d.size / Math.min(p.width, p.height)), rate = rateFor(d, p.fps), wanted = bitrateFor(d, rate)!, usual = usualBitrate('avc' as Codec, p.width * k, p.height * k, 'high') * (rate > 30 ? 1.5 : 1);
    return { d, rate, wanted, fit: +limit.value ? fitSize(+limit.value, SOUND, length, Math.min(usual, wanted), wanted) : { bitrate: wanted, loss: 'none' as Loss } };
  };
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
    const p = structuredClone(store.project), material = materialOf(p, lib), chosen = PLATFORMS.filter(a => picked.has(a.id)), print = cutPrint(p), srt = captionClips(p).length ? captionFile(p, 'srt') : '', done: Package[] = [];
    go.disabled = true;
    try {
      if (!folder && canPickFolder()) folder = await chooseFolder();
      const where = folder ? await dayFolder(folder, day) : null, write = async (name: string, body: string | Blob) => { if (where) await writeIn(where, name, body); else download(body instanceof Blob ? body : new Blob([body], { type: 'text/plain' }), name); };
      note.textContent = tr('Fazendo a capa…');
      const cover = await coverFile(material, coverAt.value === 'here' ? Math.min(cursor, Math.max(0, length - 0.05)) : await bestFrame(material, ctl.signal), coverText.value, ctl.signal);
      for (const a of chosen) {
        const { d, rate, fit } = sizeOf(a, p), format = FORMATS.find(f => f.id === d.format)!, name = `${safeFileName(fileBase(p, a, day))}.${format.extension}`;
        const after = async (video: string, { report: { expected }, bytes, measured }: Outcome) => {
          const base = video.replace(/\.\w+$/, ''), files = { video, capa: `${base}.jpg`, legenda: srt ? `${base}.srt` : null };
          const pack = packageOf(p, a, { arquivos: files, duracao: expected.duration, largura: expected.width, altura: expected.height, bytes, sha256: measured?.sha256 ?? null, criado_em: new Date().toISOString() });
          await write(files.capa, cover);
          if (files.legenda) await write(files.legenda, srt);
          await write(`${base}.txt`, packageText(pack, tr));
          await write(`${base}.json`, JSON.stringify(pack, null, 2));
          remember({ print, canal: a.label, titulo: pack.titulo, arquivo: video, sha256: pack.sha256, quando: pack.criado_em });
          done.push(pack);
          if (done.length === chosen.length) await write(`${tr('Relatório de entrega')}.txt`, reportText(done));
        };
        panel.queue.add({ label: a.label, material, options: { format, shortSide: Math.min(d.size, Math.min(p.width, p.height)), frameRate: rate, quality: d.quality, bitrate: fit!.bitrate, encoder: 'auto', range: null }, place: where ? placeIn(where, name) : placeAt(null, name), duration: length, captions: captionClips(p).length > 0, hash: true, after });
      }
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

/** O que foi entregue, por canal, e o que ainda falta. */
export function reportText(list: readonly Package[]): string {
  const line = (name: string, value: string) => `  ${tr(name)}: ${value}`;
  return [tr('Relatório de entrega'), '', ...list.flatMap(k => [k.canal, line('Vídeo', k.arquivos.video), line('Título', k.titulo || '—'), line('Duração', `${formatNumber(k.duracao, 1)} s`), line('Tamanho', `${k.largura} × ${k.altura}, ${formatNumber(k.bytes / 1e6, 1)} MB`), line('Capa', k.arquivos.capa ?? '—'), line('Legenda', k.arquivos.legenda ?? '—'), `  SHA-256: ${k.sha256 ?? '—'}`, line('Ainda por conferir', k.pendencias.length ? k.pendencias.join('; ') : tr('nada')), '']), tr('Nada foi publicado. A aprovação é sua, fora do FlipCut.'), ''].join('\n');
}
