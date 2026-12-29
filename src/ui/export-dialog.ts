import { chooseFile, wasCancelled } from './save-file';
import { captionClips, captionFile, withoutCaptions } from '../core/captions';
import { activeSide, mediaOf } from '../core/project';
import type { Project } from '../core/types';
import { exportProject, type ExportOptions, type Range } from '../engine/exporter';
import { FORMATS, FRAME_RATES, outputSize, sizesFor, supportedFormats, type Quality } from '../engine/formats';
import type { Library } from '../engine/library';
import type { Budget } from '../core/resources';
import { formatNumber, tr } from '../i18n';
import { copyCredits, creditsOf } from './credits';
import { $, download, h, messageOf, safeFileName, toast } from './dom';

const QUALITIES: [Quality, string][] = [['low', 'Leve, para enviar rápido'], ['medium', 'Boa'], ['high', 'Alta'], ['max', 'Máxima']];
const HEAVY = 3840 * 2160 * 60; // pixels por segundo a partir dos quais vale avisar da demora

const showTime = (s: number) => s < 60 ? `${Math.ceil(s)} s` : `${Math.ceil(s / 60)} min`;

function select(options: [string | number, string][], chosen: string | number) {
  return h('select', {}, ...options.map(([value, label]) => h('option', { value, selected: value === chosen }, tr(label))));
}
/** Um trecho que dá para exportar sozinho. */
export interface Excerpt extends Range { label: string }

const row = (label: string, control: Node) => h('label', { className: 'row' }, h('span', {}, tr(label)), control);

/** Combinações prontas; o formato da imagem continua sendo o do projeto. */
const PRESETS: { label: string; format: string; size: number; rate: number | null; quality: Quality }[] = [
  { label: 'YouTube', format: 'mp4-h264', size: 2160, rate: null, quality: 'high' },
  { label: 'Instagram, TikTok e Shorts', format: 'mp4-h264', size: 1080, rate: 30, quality: 'high' },
  { label: 'WhatsApp e e-mail', format: 'mp4-h264', size: 480, rate: 30, quality: 'low' },
  { label: 'Arquivo mestre', format: 'mov-h264', size: 2160, rate: null, quality: 'max' },
];

class ExportDialog {
  private preset = select([['', 'Personalizado'], ...PRESETS.map((p, i): [number, string] => [i, p.label])], '');
  private format = select(FORMATS.map(f => [f.id, f.label]), FORMATS[0].id);
  private size: HTMLSelectElement;
  private part: HTMLSelectElement;
  private rate: HTMLSelectElement;
  private quality = select(QUALITIES, 'high');
  private encoder = select([['auto', 'Automática: placa de vídeo, se houver'], ['cpu', 'Processador: mais lenta, arquivo um pouco melhor']], 'auto');
  private captions = select([['burn', 'Gravada na imagem'], ['file', 'Fora da imagem, em arquivo .srt'], ['both', 'Na imagem e em arquivo .srt'], ['none', 'Sem legenda']], 'burn');
  private details = h('p', { className: 'hint' });
  private engine = h('p', { className: 'hint engine' });
  private progress = h('progress', { max: 1, value: 0, hidden: true });
  private start = h('button', { className: 'primary', onclick: () => this.run() }, tr('Exportar'));
  private dialog: HTMLDialogElement;
  private ctl = new AbortController();
  private check = 0;

  constructor(private p: Project, private lib: Library, private budget: Budget, private excerpts: Excerpt[]) {
    const sizes = sizesFor(p);
    this.size = select(sizes, sizes.length > sizesFor({ width: 1920, height: 1080 }).length ? sizes[0][0] : 1080);
    this.part = select([['', 'Projeto inteiro']], '');
    this.part.append(...excerpts.map((e, i) => h('option', { value: i }, `${tr(e.label)} · ${showTime(e.to - e.from)}`)));
    const rates = [...new Set([...FRAME_RATES, p.fps])].sort((a, b) => a - b);
    this.rate = select(rates.map(r => [r, `${r} fps`]), p.fps);
    this.dialog = h('dialog', { id: 'exporting' }, h('h2', {}, tr('Exportar')), row('Destino', this.preset), ...(excerpts.length ? [row('Trecho', this.part)] : []), row('Formato', this.format), row('Tamanho', this.size),
      row('Quadros', this.rate), row('Qualidade', this.quality), row('Gravação', this.encoder), ...(captionClips(p).length ? [row('Legenda', this.captions)] : []), this.details, this.engine, ...(creditsOf(p).length ? [h('p', { className: 'hint' }, tr('Este vídeo usa músicas que pedem crédito.') + ' ', h('button', { onclick: () => copyCredits(p) }, tr('Copiar créditos das músicas')))] : []), this.progress,
      h('div', { className: 'buttons' }, h('button', { onclick: () => this.dialog.close() }, tr('Cancelar')), this.start));
    this.dialog.onclose = () => { this.ctl.abort(); this.dialog.remove(); };
    for (const control of this.controls) control.onchange = () => { this.preset.value = ''; void this.refresh(); };
    this.preset.onchange = () => this.usePreset();
    $('body').append(this.dialog);
    this.dialog.showModal();
    void this.refresh();
  }

  private usePreset() {
    const preset = PRESETS[+this.preset.value];
    if (this.preset.value === '') return;
    this.format.value = preset.format;
    this.size.value = String(preset.size);
    this.rate.value = String(preset.rate ?? this.p.fps);
    this.quality.value = preset.quality;
    void this.refresh();
  }

  private get controls() { return [this.format, this.size, this.rate, this.quality, this.encoder]; }
  private get options(): ExportOptions {
    return { format: FORMATS.find(f => f.id === this.format.value)!, shortSide: +this.size.value, frameRate: +this.rate.value, quality: this.quality.value as Quality, encoder: this.encoder.value as ExportOptions['encoder'], range: this.part.value ? this.excerpts[+this.part.value] : null };
  }

  /** Confere o que este computador grava com as opções atuais. */
  private async refresh() {
    const turn = ++this.check;
    const size = outputSize(this.p, +this.size.value);
    this.start.disabled = true;
    let supported: Set<string>;
    try { supported = await supportedFormats(size, +this.rate.value); } catch (e) {
      console.error(e);
      this.details.textContent = tr('Não foi possível verificar os formatos deste computador.');
      return;
    }
    if (turn !== this.check) return;
    for (const option of this.format.options) option.disabled = !supported.has(option.value);
    const { format, frameRate } = this.options;
    for (const control of [this.size, this.rate, this.quality, this.encoder]) control.disabled = !format.video;
    const available = supported.has(format.id);
    this.start.disabled = !available;
    if (available) this.details.textContent = format.video ? `${size.width} × ${size.height}. ${tr(format.hint)}${this.advice(size, frameRate)}` : tr(format.hint);
    else if (supported.size) this.details.textContent = tr('Este computador não grava {format} em {size} a {rate} fps. Escolha outro formato, tamanho ou taxa de quadros.',
      { format: format.label, size: `${size.width} × ${size.height}`, rate: frameRate });
    else this.details.textContent = tr('Este computador não consegue gravar vídeo. Atualize o sistema ou use o Chrome ou o Edge.');
  }

  private advice({ width, height }: { width: number; height: number }, frameRate: number) {
    const sharpest = this.p.tracks.flatMap(t => t.clips).map(c => mediaOf(this.p, activeSide(c)))
      .reduce((max, m) => Math.max(max, m ? Math.min(m.width, m.height) : 0), 0);
    if (sharpest && Math.min(width, height) > sharpest) return ` ${tr('Suas mídias vão até {size}p: acima disso o arquivo cresce sem ganhar detalhe.', { size: sharpest })}`;
    return width * height * frameRate > HEAVY ? ` ${tr('Arquivo pesado: a exportação pode demorar.')}` : '';
  }

  private async run() {
    const { options } = this;
    for (const control of [this.preset, this.part, this.captions, ...this.controls, this.start]) control.disabled = true;
    this.lib.proxies.pause();
    this.dialog.classList.add('busy');
    try {
      await this.save(options);
      toast(tr(options.format.video ? 'Vídeo exportado.' : 'Áudio exportado.'));
    } catch (e) {
      if (!this.ctl.signal.aborted && !wasCancelled(e)) { console.error(e); toast(tr('A exportação falhou: {reason}', { reason: messageOf(e) })); }
    } finally { this.lib.proxies.resume(); this.dialog.close(); }
  }

  private async save(o: ExportOptions) {
    const name = `${safeFileName(tr(this.p.name))}.${o.format.extension}`;
    const handle = await chooseFile(name);
    // Se falhar ou for cancelado, o gravador é descartado e o arquivo anterior fica intacto.
    const open = async () => handle ? handle.createWritable() : null;
    const started = performance.now();
    const choice = this.captions.value, burned = choice === 'burn' || choice === 'both', apart = captionClips(this.p).length > 0 && (choice === 'file' || choice === 'both');
    const blob = await exportProject(burned ? this.p : withoutCaptions(this.p), this.lib, o, this.budget, open, ({ ratio: r, workers, speed, hardware }) => {
      this.progress.hidden = false;
      this.progress.value = r;
      const left = (performance.now() - started) / 1000 * (1 - r) / r;
      this.details.textContent = tr('{percent}% pronto', { percent: Math.floor(r * 100) }) + (r > 0.03 && left > 5 ? ` · ${tr('faltam cerca de {time}', { time: showTime(left) })}` : '');
      if (o.format.video && speed) this.engine.textContent = tr('{speed} quadros por segundo · {workers} trechos ao mesmo tempo · gravação pela {engine}', { speed: formatNumber(speed, speed < 10 ? 1 : 0), workers, engine: tr(hardware ? 'placa de vídeo' : 'CPU') });
    }, this.ctl.signal);
    if (blob) download(blob, name);
    if (apart) download(new Blob([captionFile(this.p, 'srt', o.range ?? undefined)], { type: 'text/plain' }), name.replace(/\.\w+$/, '.srt'));
  }
}

export const openExportDialog = (p: Project, lib: Library, budget: Budget, excerpts: Excerpt[] = []) => { new ExportDialog(p, lib, budget, excerpts); };
