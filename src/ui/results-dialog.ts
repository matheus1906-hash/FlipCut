// Painel de resultados: a pessoa digita ou traz um CSV. Sem login, sem raspagem e sem previsão.
import { FEW_VIEWS, METRICS, MOST_RESULTS, VERSIONS, compareTests, exportResults, importResults, makeResult, readCount, readPercent, readResults, type Compared, type Result, type Verdict } from '../core/results';
import * as storage from '../engine/storage';
import { formatNumber, localeTag, tr } from '../i18n';
import { $, download, h, messageOf, toast } from './dom';
import { icon } from './icons';

const KEY = 'results', CSV_LIMIT = 5 * 1024 * 1024;
const SAYS: Record<Verdict, string> = { A: 'A foi melhor', B: 'B foi melhor', close: 'Diferença pequena: pode ser acaso', few: 'Poucos dados para comparar' };

export async function openResultsDialog() {
  let rows = readResults(await storage.get<unknown>('state', KEY).catch(() => []));
  let undo: Result[] | null = null, saving: Promise<unknown> = Promise.resolve();
  const save = () => { const now = structuredClone(rows); saving = saving.then(() => storage.put('state', KEY, now)).catch((e: unknown) => toast(messageOf(e))); };
  const table = h('div', { className: 'results' }), tests = h('div', { className: 'tests', role: 'status' });

  const box = (r: Result, key: keyof typeof HEADS, read: (s: string) => string | number | null) => {
    const el = h('input', { 'data-result': key, 'aria-label': tr(HEADS[key]), maxLength: 200, ...(key !== 'name' && key !== 'test' && { inputMode: key === 'retention' ? 'decimal' : 'numeric' }) });
    const show = () => { const v = r[key]; el.value = v === null ? '' : typeof v === 'number' ? String(v).replace('.', (1.5).toLocaleString(localeTag())[1]) : v; };
    show();
    el.onchange = () => {
      const v = read(el.value.trim());
      if (el.value.trim() && v === null || typeof v === 'number' && v < 0 && key !== 'subscribers') { toast(tr('Digite só números.')); show(); return; }
      Object.assign(r, { [key]: v ?? (key === 'views' ? 0 : null) }); show(); save(); compare();
    };
    return h('td', {}, el);
  };
  const line = (r: Result) => {
    const side = h('select', { 'data-result': 'version', 'aria-label': tr('Versão') }, ...VERSIONS.map(v => h('option', { value: v }, v || '–')));
    side.value = r.version; side.onchange = () => { r.version = VERSIONS.find(v => v === side.value)!; save(); compare(); };
    const gone = h('button', { className: 'icon', title: tr('Apagar'), 'aria-label': `${tr('Apagar')}: ${r.name}`, onclick: () => { undo = rows; rows = rows.filter(x => x !== r); draw(); save(); } }, icon('trash'));
    return h('tr', { 'data-row': '' }, box(r, 'name', s => s), box(r, 'test', s => s), h('td', {}, side), box(r, 'views', readCount), box(r, 'retention', readPercent), box(r, 'comments', readCount), box(r, 'subscribers', readCount), h('td', {}, gone));
  };
  const compare = () => {
    const found = compareTests(rows), value = (m: Compared, v: number) => m.metric === 'retention' ? `${formatNumber(v, 1)}%` : formatNumber(v, 2);
    tests.replaceChildren(...found.length ? found.map(t => h('article', { 'data-test': '' }, h('b', {}, t.name), h('table', {}, h('tr', {}, h('th', {}, tr('Visualizações')), h('td', {}, `A: ${formatNumber(t.a.views, 0)}`), h('td', {}, `B: ${formatNumber(t.b.views, 0)}`), h('td', {})),
      ...t.metrics.map(m => h('tr', { 'data-metric': m.metric, 'data-verdict': m.verdict }, h('th', {}, tr(METRICS[m.metric])), h('td', {}, `A: ${value(m, m.a)}`), h('td', {}, `B: ${value(m, m.b)}`), h('td', {}, h('b', { className: m.verdict === 'A' || m.verdict === 'B' ? 'lead' : '' }, tr(SAYS[m.verdict]))))))))
      : [h('p', { className: 'empty' }, tr('Para comparar, dê o mesmo nome de teste a dois vídeos e marque um como A e o outro como B.'))]);
  };
  const back = h('button', { 'data-undo-results': '', onclick: () => { if (undo) { rows = undo; undo = null; draw(); save(); } } }, tr('Desfazer'));
  const draw = () => {
    back.hidden = !undo;
    table.replaceChildren(...rows.length ? [h('table', {}, h('thead', {}, h('tr', {}, ...[HEADS.name, HEADS.test, 'Versão', HEADS.views, HEADS.retention, HEADS.comments, HEADS.subscribers].map(x => h('th', { scope: 'col' }, tr(x))), h('th', {}))), h('tbody', {}, ...rows.map(line)))] : [h('p', { className: 'empty' }, tr('Nenhum resultado ainda. Digite um vídeo ou traga o CSV do YouTube Studio.'))]);
    compare();
  };
  const input = h('input', { type: 'file', accept: '.csv,.tsv,.txt', hidden: true });
  input.onchange = async () => {
    const file = input.files?.[0]; input.value = '';
    if (!file) return;
    try {
      if (file.size > CSV_LIMIT) throw new Error('arquivo grande demais');
      const { rows: read, skipped } = importResults(await file.text()), key = (r: Result) => `${r.name} ${r.version}`, fresh = new Map(read.map(r => [key(r), r]));
      // O mesmo vídeo exportado de novo atualiza os números, sem perder o teste que a pessoa já tinha anotado.
      undo = rows;
      rows = rows.map(old => { const now = fresh.get(key(old)); if (!now) return old; fresh.delete(key(old)); return { ...old, views: now.views, retention: now.retention ?? old.retention, comments: now.comments ?? old.comments, subscribers: now.subscribers ?? old.subscribers }; }).concat([...fresh.values()]).slice(0, MOST_RESULTS);
      draw(); save();
      toast(tr('Vídeos lidos: {n}. Linhas puladas: {skipped}.', { n: read.length, skipped }));
    } catch (e) { toast(tr('Não foi possível abrir {name}: {reason}', { name: file.name, reason: messageOf(e) })); }
  };
  const dialog = h('dialog', { id: 'results', className: 'wide' }, h('h2', {}, tr('Resultados dos vídeos')), h('p', { className: 'hint' }, tr('Os números ficam só neste computador. No YouTube Studio: Estatísticas › Modo avançado › Exportar visualização atual › CSV.')),
    h('div', { className: 'buttons' }, back, h('button', { 'data-add-result': '', onclick: () => { rows = [...rows, makeResult()]; draw(); table.querySelector<HTMLInputElement>('tbody tr:last-child input')?.focus(); } }, tr('Digitar um vídeo')), h('button', { 'data-import-results': '', onclick: () => input.click() }, tr('Trazer CSV')),
      h('button', { 'data-export-results': '', onclick: () => download(new Blob([exportResults(rows, [HEADS.name, HEADS.test, 'Versão', HEADS.views, HEADS.retention, HEADS.comments, HEADS.subscribers].map(x => tr(x)))], { type: 'text/csv' }), 'resultados.csv') }, tr('Baixar planilha'))), input,
    table, h('h3', {}, tr('Comparar A e B')), tests, h('p', { className: 'hint' }, tr('Com menos de {n} visualizações de um lado, nenhum vencedor é apontado. Outras coisas, como dia e horário, também mudam o resultado. Isto mostra o passado, não prevê o próximo vídeo.', { n: FEW_VIEWS })),
    h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Fechar'))));
  dialog.onclose = () => dialog.remove();
  $('body').append(dialog);
  dialog.showModal();
  draw();
}
const HEADS = { name: 'Título', test: 'Teste', views: 'Visualizações', retention: 'Retenção (%)', comments: 'Comentários', subscribers: 'Inscritos' } as const;
