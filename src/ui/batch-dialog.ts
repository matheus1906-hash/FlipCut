// Entrada e lote: vídeos de uma pasta, do celular ou de uma gravação longa viram cortes prontos para revisar. Só o que a pessoa aprova é exportado.
import { CUT_TAGS, MOST_CUTS, channelsFor, noData, readData, titleFrom, type CutData, type CutTag, type Framed } from '../core/batch';
import { SIZE_LIMITS } from '../core/delivery';
import { findMoments, type Clue, type Moment } from '../core/highlights';
import { PLATFORMS } from '../core/platforms';
import { FIELDS, KITS, blockers, kitById, type Field, type Kit, type Package } from '../core/post';
import { projectDuration, uid } from '../core/project';
import { FOLLOWS } from '../core/reframe';
import type { Word } from '../core/speech';
import type { Media, Project } from '../core/types';
import { keepAsset } from '../engine/assets';
import { CutMaker, keepCut, type CutNote } from '../engine/cuts';
import type { Ticket } from '../engine/export-queue';
import { materialOf } from '../engine/exporter';
import { measureLevels, type Library } from '../engine/library';
import { load } from '../engine/projects';
import { SPEECH_MODELS, type SpeechModel } from '../engine/speech';
import * as storage from '../engine/storage';
import { Stills, bestFrame, coverFile } from '../engine/stills';
import { formatNumber, locale, localeTag, tr } from '../i18n';
import { LANGUAGES } from './caption-dialog';
import { dayFolder, noteText, ordersFor, reportText, today } from './deliver';
import { ownTerms } from './dictionary-dialog';
import { $, h, messageOf, toast } from './dom';
import type { ExportPanel } from './export-panel';
import { blockerText, findKit, ownKits } from './post-panel';
import { canPickFolder, wasCancelled } from './save-file';
import { FolderWatch, videosIn, type Arrived } from './watch-folder';

const LENGTHS = [15, 30, 45, 60, 90], MOST_MOMENTS = 12, SMALL = 216;
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
export function clueText(c: Clue): string {
  if (c.kind === 'mark') return tr('Você marcou aqui, em {time}', { time: clock(c.t) });
  if (c.kind === 'burst') return tr('O som sobe {n} dB em {time}: pode ser risada, susto ou comemoração', { n: c.db, time: clock(c.t) });
  if (c.kind === 'question') return tr('Tem pergunta em {time}: “{text}”', { time: clock(c.t), text: c.text });
  return tr('Fala quase sem pausa: {percent}% do trecho', { percent: Math.round(c.share * 100) });
}

type State = 'waiting' | 'working' | 'review' | 'queued' | 'done' | 'failed';
interface Row { id: string; name: string; media: Media; file: Blob; from: number; to: number; tag: CutTag | ''; kit: string; data: CutData; clues: Clue[]; on: boolean; state: State; step: string; error: string; project: string; notes: CutNote[]; picture: string; approved: boolean; tickets: Ticket[] }
const STATE_TEXT: Record<State, string> = { waiting: 'Esperando você', working: 'Montando…', review: 'Pronto para revisar', queued: 'Na fila de exportação', done: 'Exportado', failed: 'Falhou' };

interface Hooks { cores(): number; panel: ExportPanel; open(project: string): Promise<void>; /** Guarda o que está aberto na edição. */ save(): Promise<void>; changed(): void }

export class BatchDesk {
  private rows: Row[] = [];
  private dialog: HTMLDialogElement | null = null;
  private list = h('div', { className: 'batch-list' });
  private status = h('p', { className: 'hint', role: 'status' });
  private bar = h('progress', { max: 1, value: 0, hidden: true });
  private ctl: AbortController | null = null;
  private long: { media: Media; file: Blob; levels: Float32Array; words: Word[]; marks: number[] } | null = null;
  private live = h('section', { className: 'batch-live', hidden: true });
  private watchRow = h('div', { className: 'batch-watch' });
  readonly watch = new FolderWatch(list => void this.arrive(list), () => this.showWatch());
  private framed = h('select', { 'data-batch-frame': '' }); private language = h('select', { 'data-batch-language': '' }); private model = h('select', { 'data-batch-model': '' }); private fps = h('select', {}); private limit = h('select', {});
  private channels = new Set(PLATFORMS.map(a => a.id));
  private make = h('button', { className: 'primary', 'data-batch-make': '', onclick: () => void this.build() });
  private send = h('button', { 'data-batch-send': '', onclick: () => void this.export() });
  private stop = h('button', { hidden: true, onclick: () => this.ctl?.abort() });

  constructor(private lib: Library, private hooks: Hooks) {
    const fill = (el: HTMLSelectElement, list: [string, string][], value: string) => { el.replaceChildren(...list.map(([id, label]) => h('option', { value: id, selected: id === value }, label))); };
    this.fillSettings = () => {
      const names = new Intl.DisplayNames([localeTag()], { type: 'language' }), kept = [this.framed.value || 'auto', this.language.value || locale(), this.model.value || 'whisper-small', this.fps.value || '30', this.limit.value || '0'];
      fill(this.framed, [...Object.entries(FOLLOWS).map(([id, l]): [string, string] => [id, tr(l)]), ['whole', tr('Imagem inteira com fundo desfocado')]], kept[0]);
      fill(this.language, [['none', tr('Sem legenda')], ...LANGUAGES.map((id): [string, string] => [id, names.of(id) ?? id])], kept[1]);
      fill(this.model, Object.entries(SPEECH_MODELS).map(([id, l]): [string, string] => [id, tr(l)]), kept[2]);
      fill(this.fps, [['30', '30'], ['60', '60']], kept[3]);
      fill(this.limit, [['0', tr('Sem limite')], ...SIZE_LIMITS.map((n): [string, string] => [String(n), tr('Até {n} MB', { n })])], kept[4]);
    };
  }
  private fillSettings: () => void;

  open() {
    if (this.dialog) return;
    this.fillSettings();
    const row = (label: string, control: Node) => h('label', { className: 'row' }, h('span', {}, tr(label)), control);
    const pick = (many: boolean, then: (files: File[]) => void) => { const input = h('input', { type: 'file', accept: 'video/*,.mkv,.mts,.m2ts,.mxf,.json', multiple: many, hidden: true }); input.onchange = () => { then([...input.files ?? []]); input.remove(); }; this.dialog!.append(input); return input; };
    const apps = PLATFORMS.map(a => { const on = h('input', { type: 'checkbox', checked: this.channels.has(a.id) }); on.onchange = () => { if (on.checked) this.channels.add(a.id); else this.channels.delete(a.id); this.refresh(); }; return h('label', { className: 'check' }, on, a.label); });
    this.stop.textContent = tr('Parar');
    const dialog = this.dialog = h('dialog', { id: 'batch', className: 'wide' }, h('h2', {}, tr('Entrada e lote')),
      h('div', { className: 'buttons start' }, ...canPickFolder() ? [h('button', { 'data-batch-folder': '', onclick: () => void this.fromFolder() }, tr('Escolher uma pasta'))] : [], h('button', { 'data-batch-files': '', onclick: () => pick(true, files => void this.fromFiles(files)).click() }, tr('Escolher vídeos')),
        h('button', { 'data-batch-long': '', onclick: () => pick(false, files => { if (files[0]) void this.fromLong(files[0]); }).click() }, tr('Achar momentos numa gravação longa'))),
      this.watchRow, this.live,
      h('details', { open: !this.rows.length }, h('summary', {}, tr('Como montar')), h('div', { className: 'export-rows' }, row('Enquadrar', this.framed), row('Legenda', this.language), row('Transcrição', this.model), row('Quadros por segundo', this.fps), row('Peso máximo', this.limit)), h('div', { className: 'pair wrap', role: 'group', 'aria-label': tr('Canais') }, ...apps)),
      this.list, this.bar, this.status,
      h('p', { className: 'hint' }, tr('Primeiro o programa monta e mostra. Depois você abre, corrige e aprova. Publicar é sempre com você, fora do FlipCut.')),
      h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Fechar')), this.stop, this.make, this.send));
    dialog.onclose = () => { dialog.remove(); this.dialog = null; };
    $('body').append(dialog);
    this.showWatch();
    this.refresh();
    dialog.showModal();
  }

  // De onde vêm os vídeos

  private fail(e: unknown) { if (wasCancelled(e)) return; console.error(e); toast(messageOf(e)); }
  private pickFolder() { return (window as unknown as { showDirectoryPicker(o: object): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({ id: 'entrada', mode: 'read' }); }
  private async fromFolder() { try { const list = await videosIn(await this.pickFolder()); if (!list.length) toast(tr('Nenhum vídeo nesta pasta.')); await this.take(list); } catch (e) { this.fail(e); } }
  private async fromFiles(files: File[]) {
    const notes = new Map(files.filter(f => /\.json$/i.test(f.name) && f.size < 1e6).map((f): [string, File] => [f.name.replace(/\.json$/i, '').replace(/\.\w+$/, '').toLowerCase(), f])), list: Arrived[] = [];
    for (const file of files) if (!/\.json$/i.test(file.name)) { let data: unknown = null; try { const note = notes.get(file.name.replace(/\.\w+$/, '').toLowerCase()); if (note) data = JSON.parse(await note.text()); } catch { /* sem dados: a pessoa preenche */ } list.push({ file, data }); }
    await this.take(list);
  }
  private async arrive(list: Arrived[]) { await this.take(list); toast(tr('Vídeos novos na pasta vigiada: {n}. Eles esperam você em Entrada e lote.', { n: list.length })); }

  private async take(list: Arrived[]) {
    for (const { file, data: raw } of list) {
      if (this.rows.length >= MOST_CUTS) { toast(tr('A lista está cheia. Tire alguns vídeos antes.')); break; }
      if (this.rows.some(r => r.name === file.name && r.media.size === file.size && !r.clues.length)) continue;
      this.status.textContent = tr('Abrindo {name}…', { name: file.name });
      try {
        const { media, playable } = await this.lib.prepare(file);
        if (media.kind !== 'video') throw new Error('o arquivo não tem vídeo nem áudio');
        const data = readData(raw), tag = data.tag ?? '';
        data.values.title ??= titleFrom(file.name);
        this.add({ name: file.name, media, file: playable, from: 0, to: media.duration, tag, kit: findKit(data.kit)?.id ?? (tag ? CUT_TAGS[tag].kit : 'bella'), data });
      } catch (e) { toast(`${file.name}: ${messageOf(e)}`); }
    }
    this.status.textContent = '';
    this.refresh();
  }
  private add(r: Pick<Row, 'name' | 'media' | 'file' | 'from' | 'to' | 'tag' | 'kit' | 'data'> & Partial<Row>) { this.rows.push({ id: uid(), clues: [], on: true, state: 'waiting', step: '', error: '', project: '', notes: [], picture: r.media.thumb, approved: false, tickets: [], ...r }); }

  private showWatch() {
    if (!this.dialog) return;
    const { watch } = this;
    if (!canPickFolder()) { this.watchRow.replaceChildren(); return; }
    if (!watch.folder) { this.watchRow.replaceChildren(h('button', { 'data-batch-watch': '', onclick: () => void this.pickFolder().then(f => watch.start(f)).catch(e => this.fail(e)) }, tr('Vigiar uma pasta')), h('small', {}, tr('Boa para a pasta do celular, da Ponte ou do OBS. Vídeo novo entra na lista e espera você.'))); return; }
    this.watchRow.replaceChildren(h('b', { 'data-watching': '' }, tr(watch.asleep ? 'Pasta vigiada parada: {name}' : 'Vigiando a pasta: {name}', { name: watch.folder.name })), ...watch.asleep ? [h('button', { onclick: () => void watch.resume(true) }, tr('Voltar a vigiar'))] : [], h('button', { onclick: () => watch.stop() }, tr('Parar de vigiar')), h('small', {}, tr('Só enquanto o FlipCut estiver aberto.')));
  }

  // Gravação longa

  private async fromLong(file: File) {
    if (this.ctl) return;
    try {
      this.status.textContent = tr('Abrindo {name}…', { name: file.name });
      const { media, playable } = await this.lib.prepare(file);
      if (media.kind !== 'video') throw new Error('o arquivo não tem vídeo nem áudio');
      this.status.textContent = tr('Medindo o som da gravação…');
      this.long = { media, file: playable, levels: media.hasAudio ? await measureLevels(playable, media.duration) : new Float32Array(), words: [], marks: [] };
      this.showLong(null);
    } catch (e) { this.fail(e); } finally { this.status.textContent = ''; }
  }
  private showLong(found: Moment[] | null) {
    const { long, live } = this;
    live.hidden = !long;
    if (!long) { live.replaceChildren(); return; }
    const url = URL.createObjectURL(long.file), video = h('video', { controls: true, src: url, className: 'preview' }), length = h('select', { 'aria-label': tr('Duração de cada corte'), 'data-long-length': '' }, ...LENGTHS.map(n => h('option', { value: n, selected: n === 30 }, tr('{n} segundos', { n }))));
    const marks = h('p', { className: 'hint', 'data-marks-list': '' }), showMarks = () => { marks.textContent = long.marks.length ? tr('Marcados: {list}', { list: long.marks.map(clock).join(', ') }) : tr('Assista e marque os melhores momentos, ou deixe o programa procurar pistas no som.'); };
    const marked = new Set(found ?? []);
    const find = () => { const list = findMoments(long.levels, long.media.duration, { length: +length.value, most: MOST_MOMENTS, marks: long.marks, words: long.words }); URL.revokeObjectURL(url); this.showLong(list); this.live.querySelector<HTMLSelectElement>('[data-long-length]')!.value = length.value; };
    const listen = h('button', { 'data-long-listen': '', disabled: !long.media.hasAudio || long.words.length > 0 || this.language.value === 'none', onclick: () => void this.listenLong().then(find) }, tr(long.words.length ? 'Fala já lida' : 'Ler a fala também (demora mais)'));
    const items = (found ?? []).map(m => {
      const on = h('input', { type: 'checkbox', checked: true }); on.onchange = () => { if (on.checked) marked.add(m); else marked.delete(m); };
      const end = (key: 'from' | 'to') => { const box = h('input', { type: 'number', step: 0.1, min: 0, max: long.media.duration, value: m[key].toFixed(1), 'aria-label': tr(key === 'from' ? 'Início, em segundos' : 'Fim, em segundos') }); box.onchange = () => { const v = Math.max(0, Math.min(long.media.duration, +box.value || 0)); if (key === 'from' ? v < m.to - 0.5 : v > m.from + 0.5) m[key] = v; box.value = m[key].toFixed(1); }; return box; };
      return h('article', { 'data-moment': '' }, h('label', { className: 'check' }, on, h('b', {}, `${clock(m.from)} – ${clock(m.to)}`)), h('div', { className: 'pair' }, end('from'), end('to'), h('button', { onclick: () => { video.currentTime = m.from; void video.play(); video.ontimeupdate = () => { if (video.currentTime >= m.to) { video.pause(); video.ontimeupdate = null; } }; } }, tr('Assistir'))), ...m.clues.map(c => h('small', {}, `• ${clueText(c)}`)));
    });
    const use = () => {
      const base = titleFrom(long.media.name) || tr('Corte');
      for (const [i, m] of (found ?? []).filter(x => marked.has(x)).entries()) this.add({ name: `${base} ${i + 1} (${clock(m.from)})`, media: long.media, file: long.file, from: m.from, to: m.to, tag: 'live', kit: 'live', clues: m.clues, data: noData() });
      URL.revokeObjectURL(url); this.long = null; this.showLong(null); this.refresh();
    };
    live.replaceChildren(h('h3', {}, `${tr('Gravação longa')}: ${long.media.name} (${clock(long.media.duration)})`), h('div', { className: 'live-body' }, video, h('div', {}, marks,
      h('button', { 'data-long-mark': '', onclick: () => { long.marks = [...long.marks, video.currentTime].sort((a, b) => a - b); showMarks(); } }, tr('Marcar este momento')), length, listen, h('button', { className: 'primary', 'data-long-find': '', onclick: find }, tr('Procurar momentos')),
      h('p', { className: 'hint' }, tr('São pistas medidas no som e na fala. O programa não prevê audiência: escolha você.')))),
      ...found ? [found.length ? h('div', { className: 'moments' }, ...items) : h('p', { className: 'hint' }, tr('Nenhuma pista clara. Marque os momentos você mesmo.')), ...found.length ? [h('button', { 'data-long-use': '', onclick: use }, tr('Pôr os marcados na lista'))] : []] : [],
      h('button', { onclick: () => { URL.revokeObjectURL(url); this.long = null; this.showLong(null); } }, tr('Descartar esta gravação')));
    showMarks();
  }
  private async listenLong() {
    const { long } = this;
    if (!long || this.ctl) return;
    await this.busy(async signal => {
      const maker = new CutMaker(this.recipe, this.hooks.cores(), signal), BLOCK = 300, end = long.media.duration;
      try {
        for (let from = 0; from < end; from += BLOCK) {
          const to = Math.min(end, from + BLOCK), words = await maker.hear(long.file, from, to, r => { this.bar.value = (from + (to - from) * r) / end; this.status.textContent = tr('Ouvindo a fala: {percent}%', { percent: Math.floor(this.bar.value * 100) }); });
          long.words.push(...words.map(w => ({ ...w, start: w.start + from, end: w.end + from })));
        }
      } finally { maker.close(); }
    });
  }

  // A lista

  private kits(): Kit[] { return [...KITS, ...ownKits()]; }
  private refresh() {
    if (!this.dialog) return;
    this.list.replaceChildren(...this.rows.length ? this.rows.map(r => this.draw(r)) : [h('p', { className: 'empty' }, tr('Escolha uma pasta ou alguns vídeos para começar.'))]);
    this.buttons();
  }
  private buttons() {
    const ready = this.rows.filter(r => r.on && (r.state === 'waiting' || r.state === 'failed')).length, yes = this.rows.filter(r => r.approved && r.state === 'review').length;
    this.make.textContent = tr('Montar os escolhidos ({n})', { n: ready }); this.make.disabled = !!this.ctl || !ready;
    this.send.textContent = tr('Exportar os aprovados ({n})', { n: yes }); this.send.disabled = !!this.ctl || !yes || !this.channels.size;
    this.stop.hidden = !this.ctl;
  }
  private missing(r: Row): string[] {
    const kit = findKit(r.kit), v = r.data.values;
    return kit ? [...kit.required.filter(f => !v[f]?.trim()).map(f => blockerText({ kind: 'field', field: f })), ...(kit.verify && !r.data.verified ? [blockerText({ kind: 'verify' })] : [])] : [];
  }

  private draw(r: Row): HTMLElement {
    const kit = findKit(r.kit), free = r.state === 'waiting' || r.state === 'failed', length = r.to - r.from, fits = channelsFor([...this.channels], length);
    const on = h('input', { type: 'checkbox', checked: r.on, disabled: !free, 'aria-label': `${tr('Montar')}: ${r.name}` }); on.onchange = () => { r.on = on.checked; this.buttons(); };
    const picture = h('button', { className: 'batch-picture', title: tr('Assistir'), 'aria-label': `${tr('Assistir')}: ${r.name}`, onclick: () => this.play(r, picture) }); picture.style.backgroundImage = r.picture ? `url(${r.picture})` : '';
    const tag = h('select', { 'aria-label': tr('Etiqueta'), 'data-row-tag': '', disabled: !free }, h('option', { value: '' }, tr('Sem etiqueta')), ...Object.entries(CUT_TAGS).map(([id, t]) => h('option', { value: id, selected: id === r.tag }, tr(t.label))));
    tag.onchange = () => { r.tag = tag.value as CutTag | ''; if (r.tag) r.kit = CUT_TAGS[r.tag].kit; this.refresh(); };
    const look = h('select', { 'aria-label': tr('Kit'), 'data-row-kit': '', disabled: !free }, ...this.kits().map(k => h('option', { value: k.id, selected: k.id === r.kit }, kitById(k.id) ? tr(k.label) : k.label)));
    look.onchange = () => { r.kit = look.value; this.refresh(); };
    const stops = h('div', { className: 'row-stops' }), showStops = () => { const list = free ? this.missing(r) : []; stops.replaceChildren(...list.map(t => h('small', { className: 'issue' }, `⛔ ${t}`))); };
    const wanted: Field[] = [...new Set<Field>(['title', ...kit?.required ?? []])].filter(f => kit?.fields.includes(f));
    const boxes = free ? wanted.map(f => { const box = h('input', { type: 'text', value: r.data.values[f] ?? '', placeholder: tr(FIELDS[f]), 'aria-label': `${tr(FIELDS[f])}: ${r.name}`, 'data-row-field': f, maxLength: 300 }); box.oninput = () => { r.data.values[f] = box.value; if (f === 'price' || f === 'link') { r.data.verified = false; const c = card.querySelector<HTMLInputElement>('[data-row-verified]'); if (c) c.checked = false; } showStops(); }; return box; }) : [];
    const flag = (name: 'verified' | 'ai', label: string) => { const box = h('input', { type: 'checkbox', checked: r.data[name], [`data-row-${name}`]: '' }); box.onchange = () => { r.data[name] = box.checked; showStops(); }; return h('label', { className: 'check' }, box, tr(label)); };
    const ok = h('input', { type: 'checkbox', checked: r.approved, 'data-approve': '' }); ok.onchange = () => { void this.approve(r, ok); };
    const card = h('article', { className: 'batch-row', 'data-row': r.state }, on, picture, h('div', { className: 'batch-info' }, h('b', {}, r.name), h('small', {}, `${formatNumber(length, 1)} s · ${tr(STATE_TEXT[r.state])}${r.step ? ` · ${r.step}` : ''}`),
      ...free ? [h('div', { className: 'pair' }, tag, look), h('div', { className: 'batch-fields' }, ...boxes), h('div', { className: 'pair wrap' }, ...kit?.verify ? [flag('verified', 'Conferi o preço e abri o link agora')] : [], flag('ai', 'Feito com ajuda de IA'))] : [],
      ...r.clues.map(c => h('small', {}, `• ${clueText(c)}`)), ...r.notes.map(n => h('small', { className: 'issue' }, `⚠ ${noteText(n)}`)), ...fits.length < this.channels.size ? [h('small', { className: 'issue' }, `⚠ ${tr('Longo demais para: {apps}.', { apps: PLATFORMS.filter(a => this.channels.has(a.id) && !fits.includes(a)).map(a => a.label).join(', ') })}`)] : [], ...r.error ? [h('small', { className: 'issue' }, `⛔ ${r.error}`)] : [], stops),
      h('div', { className: 'batch-acts' }, ...r.state === 'review' ? [h('label', { className: 'check' }, ok, h('b', {}, tr('Aprovado')))] : [], ...r.project ? [h('button', { 'data-row-open': '', onclick: () => { this.dialog?.close(); void this.hooks.open(r.project).catch(e => this.fail(e)); } }, tr('Abrir e corrigir'))] : [],
        ...free ? [h('button', { 'data-row-keep': '', onclick: () => void this.keep(r) }, tr('Guardar na biblioteca'))] : [], ...r.state === 'working' || r.state === 'queued' ? [] : [h('button', { className: 'tool', title: tr('Tirar da lista'), 'aria-label': `${tr('Tirar da lista')}: ${r.name}`, onclick: () => { this.rows = this.rows.filter(x => x !== r); this.refresh(); } }, '✕')]));
    showStops();
    return card;
  }

  private play(r: Row, at: HTMLElement) {
    const url = URL.createObjectURL(r.file), video = h('video', { src: url, controls: true, className: 'batch-picture' }), done = () => { video.pause(); URL.revokeObjectURL(url); video.replaceWith(at); at.focus(); };
    video.onloadedmetadata = () => { video.currentTime = r.from; void video.play().catch(() => {}); };
    video.ontimeupdate = () => { if (video.currentTime >= r.to) video.pause(); };
    video.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } };
    video.onblur = done;
    at.replaceWith(video);
    video.focus();
  }

  private async keep(r: Row) {
    try {
      if (!(await storage.keys('files')).includes(r.media.id)) await storage.put('files', r.media.id, r.file);
      await keepAsset(r.media, r.tag ? [tr(CUT_TAGS[r.tag].label)] : []);
      this.hooks.changed();
      toast(tr('Guardado na biblioteca, só neste computador.'));
    } catch (e) { this.fail(e); }
  }

  // Montar, aprovar e exportar

  private get recipe() { return { framed: this.framed.value as Framed, language: this.language.value === 'none' ? null : this.language.value, model: this.model.value as SpeechModel, fps: +this.fps.value, terms: ownTerms() }; }
  private async busy(work: (signal: AbortSignal) => Promise<void>) {
    const ctl = this.ctl = new AbortController();
    this.bar.hidden = false; this.bar.value = 0; this.lib.proxies.pause();
    this.buttons();
    try { await work(ctl.signal); } catch (e) { if (!ctl.signal.aborted) this.fail(e); } finally { this.ctl = null; this.bar.hidden = true; this.status.textContent = ''; this.lib.proxies.resume(); this.refresh(); }
  }

  private async build() {
    const chosen = this.rows.filter(r => r.on && (r.state === 'waiting' || r.state === 'failed'));
    if (this.ctl || !chosen.length) return;
    await this.busy(async signal => {
      const maker = new CutMaker(this.recipe, this.hooks.cores(), signal);
      try {
        for (const [i, r] of chosen.entries()) {
          signal.throwIfAborted();
          const kit = findKit(r.kit) ?? KITS[0], own = !kitById(kit.id);
          Object.assign(r, { state: 'working', error: '', notes: [] }); this.refresh();
          try {
            const name = r.data.values.title?.trim() || r.name.replace(/\.\w+$/, ''), show = (stage: 'look' | 'listen', ratio: number) => { this.bar.value = (i + (stage === 'look' ? ratio * 0.4 : 0.4 + ratio * 0.5)) / chosen.length; this.status.textContent = `${i + 1}/${chosen.length} · ${tr(stage === 'look' ? 'Procurando rostos, pessoas e bichos no vídeo…' : 'Ouvindo a fala: {percent}%', { percent: Math.floor(ratio * 100) })}`; };
            const { project, notes } = await maker.make(name.slice(0, 200), r, kit, r.data, own ? s => s : tr, show);
            r.picture = await this.photo(project, r.file, signal) || r.picture;
            r.project ||= uid();
            await keepCut(r.project, project, r.file, r.picture);
            Object.assign(r, { state: 'review', notes, approved: false });
          } catch (e) { r.state = signal.aborted ? 'waiting' : 'failed'; if (signal.aborted) throw e; console.error(e); r.error = messageOf(e); }
          this.refresh();
        }
      } finally { maker.close(); this.hooks.changed(); }
    });
    const n = chosen.filter(r => r.state === 'review').length;
    if (n) toast(tr('Montados: {n}. Confira cada um antes de aprovar.', { n }));
  }
  /** Um quadro do resultado, já com o texto do começo. */
  private async photo(project: Project, file: Blob, signal: AbortSignal) {
    const k = SMALL / project.width, width = Math.round(project.width * k), height = Math.round(project.height * k), stills = new Stills(materialOf(project, { files: new Map([[project.media[0].id, file]]) }), width, height, signal);
    try { const image = await stills.at(Math.min(1, projectDuration(project) / 2)), canvas = h('canvas', { width, height }); canvas.getContext('2d')!.drawImage(image, 0, 0); image.close(); return canvas.toDataURL('image/jpeg', 0.8); } finally { stills.close(); }
  }

  /** O projeto como está agora: a pessoa pode ter aberto e mudado. */
  private async approve(r: Row, box: HTMLInputElement) {
    try {
      await this.hooks.save();
      const stops = box.checked ? blockers(await load(r.project)).map(blockerText) : [];
      r.error = stops.join(' ');
      r.approved = box.checked && !stops.length;
      if (stops.length) toast(stops[0]);
    } catch (e) { r.approved = false; this.fail(e); }
    this.refresh();
  }

  private async export() {
    const chosen = this.rows.filter(r => r.approved && r.state === 'review'), day = today(), packs: Package[] = [];
    if (this.ctl || !chosen.length) return;
    let where: Awaited<ReturnType<typeof dayFolder>>;
    try { where = await dayFolder(day); } catch (e) { this.fail(e); return; }
    await this.hooks.save();
    await this.busy(async signal => {
      for (const [i, r] of chosen.entries()) {
        this.bar.value = i / chosen.length; this.status.textContent = `${i + 1}/${chosen.length} · ${tr('Fazendo a capa…')}`;
        try {
          const project = await load(r.project), stops = blockers(project).map(blockerText);
          if (stops.length) throw new Error(stops.join(' '));
          const files = new Map(this.lib.files);
          for (const m of project.media) if (!files.has(m.id)) { const file = m.id === r.media.id ? r.file : await this.lib.stored(m.id); if (file) files.set(m.id, file); }
          const material = materialOf(project, { files }), channels = channelsFor([...this.channels], projectDuration(project)), cover = await coverFile(material, await bestFrame(material, signal), '', signal);
          if (!channels.length) throw new Error('Nenhum canal escolhido aceita esta duração.');
          r.tickets = ordersFor(material, channels, { limit: +this.limit.value, day, cover, where, finished: pack => { packs.push(pack); } }).map(o => this.hooks.panel.queue.add({ ...o, label: `${o.label} · ${project.name}` }));
          r.state = 'queued';
        } catch (e) { if (signal.aborted) throw e; r.error = messageOf(e); r.approved = false; }
      }
    });
    const sent = chosen.filter(r => r.state === 'queued');
    if (!sent.length) return;
    this.dialog?.close(); this.hooks.panel.open(); toast(tr('Na fila. Cada canal ganha vídeo, capa, legenda, textos e dados.'));
    // Um canal que falhou ou foi cancelado não esconde o que os outros entregaram.
    const timer = setInterval(() => {
      for (const r of sent) if (r.state === 'queued' && r.tickets.every(t => t.over)) { const bad = r.tickets.find(t => t.state !== 'done'); r.state = bad ? 'review' : 'done'; r.approved = false; if (bad) r.error = bad.error ? tr('A exportação falhou: {reason}', { reason: tr(bad.error) }) : tr('Cancelado'); this.refresh(); }
      if (sent.some(r => r.state === 'queued')) return;
      clearInterval(timer);
      if (packs.length) void where.write(`${tr('Relatório de entrega')}.txt`, reportText(packs)).catch(e => this.fail(e));
    }, 700);
  }
}
