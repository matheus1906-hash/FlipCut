import { MARKS, PACE, addOpening, hasTwoOpenings, openingIssues, useOpening, withOpening, type OpeningIssue } from '../core/opening';
import type { Store } from '../core/store';
import type { SideIndex } from '../core/types';
import { materialOf } from '../engine/exporter';
import type { Library } from '../engine/library';
import { watchOpening, type Seen } from '../engine/opening';
import { formatNumber, tr } from '../i18n';
import { $, h, messageOf, toast } from './dom';

export function openingText(i: OpeningIssue): string {
  switch (i.kind) {
    case 'dark': return tr('O primeiro quadro está escuro.');
    case 'bright': return tr('O primeiro quadro está claro demais.');
    case 'blurry': return tr('O primeiro quadro tem pouco detalhe: pode estar borrado ou vazio.');
    case 'alone': return tr('Nenhum rosto, pessoa ou bicho foi achado no primeiro quadro.');
    case 'still': return tr('A imagem quase não muda nos primeiros {n} segundos.', { n: MARKS[1] });
    case 'silent': return tr('O primeiro segundo está sem som.');
    case 'wordy': return tr('Texto demais no primeiro quadro: {n} palavras.', { n: i.words });
    case 'fast': return tr('Um texto de {n} palavras fica só {seconds} s: difícil de ler a tempo.', { n: i.words, seconds: formatNumber(i.seconds, 1) });
  }
}

/** Vê as aberturas lado a lado, com medidas de cada uma. Quem escolhe é a pessoa. */
export function openOpeningDialog(store: Store, lib: Library, cores: number, exportBoth: () => void) {
  const ctl = new AbortController(), body = h('div', { className: 'openings' }), hint = h('p', { className: 'hint', role: 'status' }), buttons = h('div', { className: 'buttons' });
  const dialog = h('dialog', { id: 'openings', className: 'wide' }, h('h2', {}, tr('Abertura do vídeo')), body, hint, h('p', { className: 'hint' }, tr('São medidas da imagem e do som, não uma previsão de audiência.')), buttons);
  let seen: { seen: Seen; canvas: HTMLCanvasElement }[] = [], playing = 0, at = 0;

  const show = (t: number) => {
    at = t;
    for (const { seen: { frames }, canvas } of seen) canvas.getContext('2d')!.drawImage(frames[Math.min(frames.length - 1, Math.round(t * PACE))], 0, 0);
    dialog.querySelectorAll<HTMLElement>('[data-at]').forEach(b => { b.setAttribute('aria-pressed', String(!playing && Number(b.dataset.at) === t)); });
  };
  const stop = () => { clearInterval(playing); playing = 0; };
  const play = () => {
    if (playing) { stop(); show(at); return; }
    const last = Math.max(...seen.map(s => s.seen.frames.length)) - 1;
    playing = window.setInterval(() => show(Math.round(at * PACE) >= last ? 0 : at + 1 / PACE), 1000 / PACE);
  };
  const free = () => { stop(); for (const s of seen) for (const f of s.seen.frames) f.close(); seen = []; };

  const look = async () => {
    free();
    const p = structuredClone(store.project), two = hasTwoOpenings(p), versions = two ? [withOpening(p, 0), withOpening(p, 1)] : [p];
    body.replaceChildren(); buttons.replaceChildren(h('button', { onclick: () => dialog.close() }, tr('Fechar')));
    try {
      const done: typeof seen = [];
      for (const [i, version] of versions.entries()) {
        const found = await watchOpening(materialOf(version, lib), lib, cores, ctl.signal, r => { hint.textContent = tr('Olhando a abertura: {percent}%', { percent: Math.floor((i + r) / versions.length * 100) }); });
        const [{ width, height }] = found.frames, canvas = h('canvas', { width, height }), issues = openingIssues(version, found.facts), side = i as SideIndex;
        done.push({ seen: found, canvas }); seen = done;
        const facts = tr('Brilho {light}%, primeira mudança {time}', { light: Math.round(found.facts.look.light * 100), time: found.facts.change === null ? '—' : `${formatNumber(found.facts.change, 1)} s` });
        body.append(h('section', { 'data-opening': two ? 'AB'[i] : 'A' }, h('h3', {}, two ? tr(i ? 'Abertura B' : 'Abertura A') : tr('Abertura')), canvas, h('small', {}, facts),
          h('div', { className: 'issues' }, ...(issues.length ? issues.map(x => h('p', { className: 'issue', 'data-issue': x.kind }, `⚠ ${openingText(x)}`)) : [h('p', { className: 'fine' }, `✓ ${tr('Nada a corrigir.')}`)])),
          ...(two ? [h('button', { 'data-use': 'AB'[i], onclick: () => { store.update(q => useOpening(q, side)); toast(tr(i ? 'Abertura B em uso.' : 'Abertura A em uso.')); dialog.close(); } }, tr(i ? 'Usar a B' : 'Usar a A'))] : [])));
      }
      hint.textContent = '';
      buttons.replaceChildren(...[0, ...MARKS].filter(t => t * PACE <= Math.max(...seen.map(s => s.seen.frames.length))).map(t => h('button', { 'data-at': t, onclick: () => { stop(); show(t); } }, `${t} s`)), h('button', { 'data-play': '', onclick: play }, tr('Tocar')), h('span', { className: 'space' }),
        ...(two ? [h('button', { onclick: () => { dialog.close(); exportBoth(); } }, tr('Exportar as duas'))] : [h('button', { 'data-second': '', onclick: () => { store.update(addOpening); toast(tr('Abertura B criada, igual à A. Mude o clipe e o título e compare de novo.')); dialog.close(); } }, tr('Criar abertura B'))]),
        h('button', { className: 'primary', onclick: () => dialog.close() }, tr('Fechar')));
      show(0);
    } catch (e) { if (!ctl.signal.aborted) { console.error(e); hint.textContent = messageOf(e); } }
  };
  dialog.onclose = () => { ctl.abort(); free(); dialog.remove(); };
  $('body').append(dialog);
  dialog.showModal();
  void look();
}
