import { captionClips, captionFile, withoutCaptions } from '../core/captions';
import { DELIVERIES, SIZE_LIMITS, bitrateFor, bytesOf, deliveryById, fitSize, rateFor, speedKey, usualBitrate, type Codec, type Delivery } from '../core/delivery';
import { hasTwoOpenings, withOpening } from '../core/opening';
import { isVertical } from '../core/platforms';
import { activeSide, mediaOf, projectDuration } from '../core/project';
import type { Project } from '../core/types';
import type { Place, Ticket } from '../engine/export-queue';
import { materialOf, type ExportOptions, type Range } from '../engine/exporter';
import { FORMATS, FRAME_RATES, hardwareCodecs, hasHardwareEncoder, outputSize, sizesFor, supportedFormats, type Quality } from '../engine/formats';
import type { Library } from '../engine/library';
import { formatNumber, tr } from '../i18n';
import { blockers } from '../core/post';
import { blockerText } from './post-panel';
import { LOSS_TEXT } from './publish-dialog';
import { pendingChecks } from './checklist';
import { copyCredits, creditsOf } from './credits';
import { $, download, h, messageOf, safeFileName, toast } from './dom';
import { engineText, finishedText, isSlow, progressText, showBytes, showSpan, whySlow, type ExportPanel } from './export-panel';
import { canPickFolder, chooseFile, chooseFolder, placeAt, placeIn, wasCancelled, writeIn, type Folder } from './save-file';

const QUALITY_NAMES: [Quality, string][] = [['low', 'Leve, para enviar rápido'], ['medium', 'Boa'], ['high', 'Alta'], ['max', 'Máxima']];
const HEAVY = 3840 * 2160 * 60; // pixels por segundo a partir dos quais vale avisar da demora
const SAMPLE = 5; // segundos do teste
const SOUND_BITRATE: Record<string, number> = { aac: 192e3, opus: 128e3, mp3: 320e3, 'pcm-s16': 48000 * 32 };
const CODEC_NAMES = { avc: 'H.264', hevc: 'H.265', av1: 'AV1' };

function select(options: [string | number, string][], chosen: string | number) {
  return h('select', {}, ...options.map(([value, label]) => h('option', { value, selected: value === chosen }, tr(label))));
}
/** Um trecho que dá para exportar sozinho. */
export interface Excerpt extends Range { label: string }
const row = (label: string, control: Node) => h('label', { className: 'row' }, h('span', {}, tr(label)), control);

const showRate = (bits: number) => bits < 5e5 ? `${Math.round(bits / 1000)} kbps` : `${formatNumber(bits / 1e6, bits < 1e7 ? 1 : 0)} Mbps`;

/** Pasta da fila, escolhida uma vez por sessão. */
let folder: Folder | null = null;

class ExportDialog {
  private delivery: Delivery | null = null;
  private cards = new Map<string, HTMLButtonElement>();
  private format = select(FORMATS.map(f => [f.id, f.label]), FORMATS[0].id);
  private size: HTMLSelectElement;
  private part: HTMLSelectElement;
  private rate: HTMLSelectElement;
  private quality = select(QUALITY_NAMES, 'high');
  /** Maior arquivo aceito, em MB; 0 não limita. */
  private limit = h('select', { 'data-limit': '' }, h('option', { value: 0 }, tr('Sem limite')), ...SIZE_LIMITS.map(n => h('option', { value: n }, tr('Até {n} MB', { n }))));
  private encoder = select([['auto', 'Automática: placa de vídeo, se houver'], ['cpu', 'Processador: mais lenta, arquivo um pouco melhor']], 'auto');
  private captions = select([['burn', 'Gravada na imagem'], ['file', 'Fora da imagem, em arquivo .srt'], ['both', 'Na imagem e em arquivo .srt'], ['none', 'Sem legenda']], 'burn');
  private hash = h('input', { type: 'checkbox' });
  /** Uma saída para cada abertura. */
  private both = h('input', { type: 'checkbox' });
  private details = h('p', { className: 'hint', role: 'status' });
  private estimate = h('p', { className: 'hint estimate' });
  private engine = h('p', { className: 'hint engine' });
  private card = h('p', { className: 'hint' });
  private progress = h('progress', { max: 1, value: 0, hidden: true });
  private start = h('button', { className: 'primary', onclick: () => this.run() }, tr('Exportar'));
  private later = h('button', { onclick: () => this.enqueue() }, tr('Pôr na fila'));
  private trial = h('button', { onclick: () => this.measure() }, tr('Medir com 5 segundos'));
  private stop = h('button', { onclick: () => { if (this.ticket) this.panel.queue.cancel(this.ticket); else this.dialog.close(); } }, tr('Cancelar'));
  private buttons = h('div', { className: 'buttons' }, this.stop, this.trial, this.later, this.start);
  private dialog: HTMLDialogElement;
  private ctl = new AbortController();
  private check = 0;
  private ticket: Ticket | null = null;
  /** O que a medição mostrou, enquanto as opções forem as mesmas. */
  private measured: { key: string; bitrate: number; pace: number } | null = null;

  constructor(private p: Project, private lib: Library, private panel: ExportPanel, gpu: string, private excerpts: Excerpt[], both: boolean) {
    const sizes = sizesFor(p), rates = [...new Set([...FRAME_RATES, p.fps])].sort((a, b) => a - b), dressed = captionClips(p).length > 0;
    this.size = select(sizes, sizes.length > sizesFor({ width: 1920, height: 1080 }).length ? sizes[0][0] : 1080);
    this.part = select([['', 'Projeto inteiro']], '');
    this.part.append(...excerpts.map((e, i) => h('option', { value: i }, `${tr(e.label)} · ${showSpan(e.to - e.from)}`)));
    this.rate = select(rates.map(r => [r, `${r} fps`]), p.fps);
    const decks = h('div', { className: 'deliveries', role: 'group', 'aria-label': tr('Destino') }, ...DELIVERIES.map(d => {
      const card = h('button', { 'data-delivery': d.id, 'aria-pressed': 'false', onclick: () => this.use(d) }, h('b', {}, tr(d.label)), h('small', {}));
      this.cards.set(d.id, card);
      return card;
    }));
    this.dialog = h('dialog', { id: 'exporting', className: 'wide' }, h('h2', {}, tr('Exportar')), decks,
      h('div', { className: 'export-rows' }, ...(excerpts.length ? [row('Trecho', this.part)] : []), row('Formato', this.format), row('Tamanho', this.size), row('Quadros', this.rate), row('Qualidade', this.quality), row('Peso máximo', this.limit), row('Gravação', this.encoder), ...(dressed ? [row('Legenda', this.captions)] : [])),
      h('label', { className: 'check' }, this.hash, tr('Calcular o SHA-256 do arquivo, para conferir cópias')),
      ...(hasTwoOpenings(p) ? [h('label', { className: 'check' }, this.both, tr('Exportar as aberturas A e B em arquivos separados'))] : []),
      ...(pendingChecks(p) ? [h('p', { className: 'hint' }, `⚠ ${tr('Itens por conferir antes de publicar: {n}', { n: pendingChecks(p) })}`)] : []),
      this.details, this.estimate, this.engine, this.card,
      ...(creditsOf(p).length ? [h('p', { className: 'hint' }, `${tr('Este vídeo usa músicas que pedem crédito.')} `, h('button', { onclick: () => copyCredits(p) }, tr('Copiar créditos das músicas')))] : []),
      this.progress, this.buttons);
    // Fechar a janela com um vídeo saindo não o interrompe: ele continua na fila.
    this.dialog.onclose = () => { this.ctl.abort(); this.dialog.remove(); if (this.ticket && !this.ticket.over) this.panel.open(); };
    for (const control of [this.format, this.size, this.rate, this.quality]) control.onchange = () => { this.choose(null); void this.refresh(); };
    this.both.checked = both && hasTwoOpenings(p);
    for (const control of [this.encoder, this.part, this.both, this.limit]) control.onchange = () => void this.refresh();
    $('body').append(this.dialog);
    this.dialog.showModal();
    void this.refresh();
    void this.describeCard(gpu);
  }

  private get length() { const part = this.part.value ? this.excerpts[+this.part.value] : null; return part ? part.to - part.from : projectDuration(this.p); }
  private get options(): ExportOptions {
    const rate = +this.rate.value, d = this.delivery, fit = this.fitted;
    return { format: FORMATS.find(f => f.id === this.format.value)!, shortSide: +this.size.value, frameRate: rate, quality: this.quality.value as Quality, bitrate: fit ? fit.bitrate : d ? bitrateFor(d, rate) : undefined,
      encoder: this.encoder.value as ExportOptions['encoder'], range: this.part.value ? this.excerpts[+this.part.value] : null };
  }

  /** Taxa que cabe no limite escolhido; null quando não há limite ou quando não cabe. */
  private get fitted() {
    const format = FORMATS.find(f => f.id === this.format.value)!, rate = +this.rate.value;
    if (!+this.limit.value || !format.video) return null;
    const { width, height } = outputSize(this.p, +this.size.value), usual = usualBitrate(format.video as Codec, width, height, 'high'), wanted = this.delivery ? bitrateFor(this.delivery, rate) ?? usual : usualBitrate(format.video as Codec, width, height, this.quality.value as Quality);
    return fitSize(+this.limit.value, SOUND_BITRATE[format.audio] ?? 192e3, this.length, usual, wanted);
  }
  private get tooLong() { return +this.limit.value > 0 && !!FORMATS.find(f => f.id === this.format.value)!.video && !this.fitted; }

  private choose(d: Delivery | null) {
    this.delivery = d;
    for (const [id, card] of this.cards) card.setAttribute('aria-pressed', String(id === d?.id));
  }
  private use(d: Delivery) {
    this.choose(d);
    this.format.value = d.format;
    this.size.value = String(d.size);
    this.rate.value = String(rateFor(d, this.p.fps));
    this.quality.value = d.quality;
    void this.refresh();
  }

  /** Confere o que este computador grava com as opções atuais. */
  private async refresh() {
    const turn = ++this.check, { options } = this, { format, frameRate } = options, size = outputSize(this.p, options.shortSide);
    for (const b of [this.start, this.later, this.trial]) b.disabled = true;
    let supported: Set<string>, hardware = false;
    try {
      supported = await supportedFormats(size, frameRate);
      hardware = !!format.video && options.encoder === 'auto' && await hasHardwareEncoder(format.video, size, frameRate);
    } catch (e) {
      console.error(e);
      this.details.textContent = tr('Não foi possível verificar os formatos deste computador.');
      return;
    }
    if (turn !== this.check || this.ticket) return;
    for (const option of this.format.options) option.disabled = !supported.has(option.value);
    for (const control of [this.size, this.rate, this.quality, this.encoder]) control.disabled = !format.video;
    const stops = blockers(this.p), available = supported.has(format.id) && !stops.length && !this.tooLong;
    this.later.disabled = !available;
    this.start.disabled = !available || this.both.checked;
    this.trial.disabled = !available || !format.video || this.panel.queue.busy;
    if (stops.length) this.details.textContent = `⛔ ${stops.map(blockerText).join(' ')}`;
    else if (this.tooLong) this.details.textContent = tr('Não cabe neste limite: o vídeo é longo demais.');
    else if (available) this.details.textContent = format.video ? `${size.width} × ${size.height}. ${tr(format.hint)}${this.advice(size, frameRate)}` : tr(format.hint);
    else if (supported.size) this.details.textContent = tr('Este computador não grava {format} em {size} a {rate} fps. Escolha outro formato, tamanho ou taxa de quadros.',
      { format: format.label, size: `${size.width} × ${size.height}`, rate: frameRate });
    else this.details.textContent = tr('Este computador não consegue gravar vídeo. Atualize o sistema ou use o Chrome ou o Edge.');
    this.estimate.textContent = available ? this.forecast(options, size, hardware) : '';
    this.engine.textContent = !available || !format.video ? '' : tr(hardware ? 'Será gravado pela placa de vídeo.' : options.encoder === 'cpu' ? 'Será gravado pelo processador, como você escolheu.' : 'A placa de vídeo não grava este formato neste tamanho: o processador fará isso.');
    for (const [id, card] of this.cards) card.querySelector('small')!.textContent = this.spec(deliveryById(id)!);
  }

  private key(o: ExportOptions) { return [o.format.id, o.shortSide, o.frameRate, o.quality, o.bitrate, o.encoder].join(); }
  private bitrateOf(o: ExportOptions, { width, height }: { width: number; height: number }) {
    if (this.measured?.key === this.key(o)) return this.measured.bitrate;
    return o.bitrate ?? usualBitrate(o.format.video as Codec, width, height, o.quality);
  }

  /** Taxa, tamanho e tempo previstos. O tempo só aparece depois que esta máquina já gravou algo parecido. */
  private forecast(o: ExportOptions, size: { width: number; height: number }, hardware: boolean) {
    const { length } = this, sound = SOUND_BITRATE[o.format.audio] ?? 192e3;
    if (!o.format.video) return tr('Cerca de {size}', { size: showBytes(bytesOf(0, sound, length)) });
    const measured = this.measured?.key === this.key(o), video = this.bitrateOf(o, size), pace = this.panel.queue.speeds[speedKey(o.format.video, hardware)];
    const seconds = measured ? length * this.measured!.pace : pace ? size.width * size.height * o.frameRate * length / pace : null;
    return [
      showRate(video), tr('Cerca de {size}', { size: showBytes(bytesOf(video, sound, length)) }) + (o.bitrate || measured ? '' : ` ${tr('(varia com a imagem)')}`),
      ...(this.fitted ? [tr(LOSS_TEXT[this.fitted.loss])] : []),
      seconds === null ? tr('tempo ainda não medido neste computador') : tr('cerca de {time} para gravar', { time: showSpan(Math.max(1, seconds)) }),
    ].join(' · ');
  }
  private spec(d: Delivery) {
    const { width, height } = outputSize(this.p, d.size), rate = rateFor(d, this.p.fps), format = FORMATS.find(f => f.id === d.format)!, video = bitrateFor(d, rate) ?? usualBitrate(format.video as Codec, width, height, d.quality);
    return `${width} × ${height} · ${rate} fps · ${format.label.split(' · ')[1]} · ${showRate(video)} · ${showBytes(bytesOf(video, 192e3, this.length))}`;
  }

  private advice({ width, height }: { width: number; height: number }, frameRate: number) {
    const sharpest = this.p.tracks.flatMap(t => t.clips).map(c => mediaOf(this.p, activeSide(c))).reduce((max, m) => Math.max(max, m ? Math.min(m.width, m.height) : 0), 0);
    const shape = this.delivery?.tall && !isVertical(this.p) ? ` ${tr('Este destino é para vídeo em pé, e o projeto não é. Mude o formato para 9:16 antes.')}` : '';
    if (sharpest && Math.min(width, height) > sharpest) return `${shape} ${tr('Suas mídias vão até {size}p: acima disso o arquivo cresce sem ganhar detalhe.', { size: sharpest })}`;
    return shape + (width * height * frameRate > HEAVY ? ` ${tr('Arquivo pesado: a exportação pode demorar.')}` : '');
  }

  /** Diz o que a placa deste computador grava e, quando ela não grava, o porquê. */
  private async describeCard(gpu: string) {
    const found = (await hardwareCodecs()).filter(c => c.hardware).map(c => CODEC_NAMES[c.codec]), name = gpu || tr('Placa de vídeo');
    const linux = navigator.userAgent.includes('Linux') ? ` ${tr('No Linux, isso depende do VA-API; os controladores da NVIDIA não o oferecem para gravar.')}` : '';
    this.card.textContent = found.length ? tr('{gpu}: grava {codecs}.', { gpu: name, codecs: found.join(', ') }) : `${tr('{gpu}: não oferece gravação de vídeo ao programa. O processador faz tudo, mais devagar.', { gpu: name })}${linux}`;
  }

  /** Grava 5 segundos do meio, na memória, para prever tempo e tamanho com este projeto e esta máquina. */
  private async measure() {
    const { options, length } = this, from = options.range?.from ?? 0, span = Math.min(SAMPLE, length), at = from + (length - span) / 2;
    this.lock(true);
    this.progress.hidden = false;
    try {
      const report = await this.panel.queue.sample(materialOf(this.project, this.lib), options, { from: at, to: at + span }, this.ctl.signal, r => { this.progress.value = r; this.details.textContent = tr('Medindo com {seconds} segundos do seu vídeo…', { seconds: Math.round(span) }); });
      const { expected, seconds, spent } = report, sound = SOUND_BITRATE[options.format.audio] ?? 192e3;
      this.measured = { key: this.key(options), bitrate: Math.max(1e4, report.blob!.size * 8 / expected.duration - sound), pace: seconds / expected.duration };
      this.lock(false);
      await this.refresh();
      this.details.textContent = isSlow(seconds, expected.duration) ? whySlow(spent, seconds, expected.duration) : tr('Medido: {ratio} segundos de gravação para cada segundo de vídeo.', { ratio: formatNumber(seconds / expected.duration, 2) });
    } catch (e) {
      if (this.ctl.signal.aborted) return;
      console.error(e);
      this.lock(false);
      await this.refresh();
      this.details.textContent = tr('A exportação falhou: {reason}', { reason: messageOf(e) });
    } finally { this.progress.hidden = true; }
  }

  private lock(on: boolean) {
    for (const control of [this.part, this.captions, this.limit, this.hash, this.both, this.format, this.size, this.rate, this.quality, this.encoder, this.start, this.later, this.trial, ...this.cards.values()]) control.disabled = on;
  }

  private get burned() { return this.captions.value === 'burn' || this.captions.value === 'both'; }
  private get project() { return this.burned ? this.p : withoutCaptions(this.p); }

  private order(options: ExportOptions, place: Place, where: Folder | null = null, project = this.p) {
    const dressed = captionClips(project).length > 0, apart = dressed && (this.captions.value === 'file' || this.captions.value === 'both'), text = apart ? captionFile(project, 'srt', options.range ?? undefined) : '';
    const beside = apart ? async (video: string) => {
      const name = video.replace(/\.\w+$/, '.srt');
      if (where) await writeIn(where, name, text); else download(new Blob([text], { type: 'text/plain' }), name);
    } : undefined;
    return { label: this.delivery?.label ?? options.format.label, material: materialOf(this.burned ? project : withoutCaptions(project), this.lib), options, place, duration: this.length, captions: dressed && this.burned && !!options.format.video, hash: this.hash.checked, beside };
  }
  private fileName({ format }: ExportOptions, d: Delivery | null, version = '') { return `${safeFileName(`${tr(this.p.name)}${d ? ` - ${tr(d.label)}` : ''}${version && ` - ${version}`}`)}.${format.extension}`; }

  /** Deixa o vídeo na fila e a janela aberta, para juntar outras versões. */
  private async enqueue() {
    const { options } = this;
    try {
      if (!folder && canPickFolder()) folder = await chooseFolder();
      const versions = this.both.checked ? [{ project: withOpening(this.p, 0), label: tr('Abertura A') }, { project: withOpening(this.p, 1), label: tr('Abertura B') }] : [{ project: this.p, label: '' }];
      const names = versions.map(({ project, label }) => {
        const name = this.fileName(options, this.delivery, label), place = folder ? placeIn(folder, name) : placeAt(null, name);
        this.panel.queue.add(this.order(options, place, folder, project));
        return name;
      });
      toast(tr('Na fila: {name}. Escolha outro destino ou feche esta janela.', { name: names.join(', ') }));
      this.trial.disabled = true;
    } catch (e) { if (!wasCancelled(e)) { console.error(e); toast(messageOf(e)); } }
  }

  private async run() {
    const { options } = this, name = this.fileName(options, null);
    this.lock(true);
    let ticket: Ticket;
    try { ticket = this.panel.queue.add(this.order(options, placeAt(await chooseFile(name), name)), true); } catch (e) {
      if (!wasCancelled(e)) { console.error(e); toast(messageOf(e)); }
      this.lock(false);
      void this.refresh();
      return;
    }
    this.ticket = ticket;
    this.dialog.classList.add('busy');
    this.estimate.textContent = this.card.textContent = this.engine.textContent = '';
    this.progress.hidden = false;
    const pause = h('button', { onclick: () => this.panel.queue.pause(ticket, !ticket.paused) }, tr('Pausar'));
    this.buttons.replaceChildren(this.stop, pause, h('button', { className: 'primary', onclick: () => this.dialog.close() }, tr('Continuar editando')));
    const show = () => {
      this.progress.value = ticket.progress.ratio;
      this.details.textContent = progressText(ticket);
      this.engine.textContent = engineText(ticket) || this.engine.textContent;
      pause.textContent = tr(ticket.paused ? 'Continuar' : 'Pausar');
      pause.disabled = ticket.state === 'checking';
    };
    const unwatch = this.panel.watch(t => {
      if (t !== ticket) return;
      show();
      if (!ticket.over) return;
      unwatch();
      this.dialog.close();
    });
    show();
  }
}

export const openExportDialog = (p: Project, lib: Library, panel: ExportPanel, gpu: string, excerpts: Excerpt[] = [], both = false) => { new ExportDialog(p, lib, panel, gpu, excerpts, both); };
/** Avisa quando cada vídeo termina, com a janela aberta ou não. */
export const announce = (panel: ExportPanel) => panel.watch(t => { if (t.over) { const text = finishedText(t); if (text) toast(text); } });
