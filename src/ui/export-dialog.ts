import { activeSide, mediaOf } from '../core/project';
import type { Project } from '../core/types';
import { exportProject, type ExportOptions } from '../engine/exporter';
import { FORMATS, FRAME_RATES, SIZES, outputSize, supportedFormats, type Quality } from '../engine/formats';
import type { Library } from '../engine/library';
import { $, download, h, messageOf, safeFileName, toast } from './dom';

const QUALITIES: [Quality, string][] = [['low', 'Leve, para enviar rápido'], ['medium', 'Boa'], ['high', 'Alta'], ['max', 'Máxima']];
const HEAVY = 3840 * 2160 * 60; // pixels por segundo a partir dos quais vale avisar da demora

type SavePicker = (o: { suggestedName: string }) => Promise<FileSystemFileHandle>;

/** Grava direto no disco quando possível: vídeos longos não precisam caber na memória. */
async function chooseFile(name: string): Promise<FileSystemFileHandle | null> {
  const pick = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  return pick ? pick.call(window, { suggestedName: name }) : null;
}

const wasCancelled = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

function select(options: [string | number, string][], chosen: string | number) {
  return h('select', {}, ...options.map(([value, label]) => h('option', { value, selected: value === chosen }, label)));
}
const row = (label: string, control: Node) => h('label', { className: 'row' }, h('span', {}, label), control);

class ExportDialog {
  private format = select(FORMATS.map(f => [f.id, f.label]), FORMATS[0].id);
  private size = select(SIZES, 1080);
  private rate: HTMLSelectElement;
  private quality = select(QUALITIES, 'high');
  private details = h('p', { className: 'hint' });
  private progress = h('progress', { max: 1, value: 0, hidden: true });
  private start = h('button', { className: 'primary', onclick: () => this.run() }, 'Exportar');
  private dialog: HTMLDialogElement;
  private ctl = new AbortController();
  private check = 0;

  constructor(private p: Project, private lib: Library) {
    const rates = [...new Set([...FRAME_RATES, p.fps])].sort((a, b) => a - b);
    this.rate = select(rates.map(r => [r, `${r} fps`]), p.fps);
    this.dialog = h('dialog', { id: 'exporting' }, h('h2', {}, 'Exportar'), row('Formato', this.format), row('Tamanho', this.size),
      row('Quadros', this.rate), row('Qualidade', this.quality), this.details, this.progress,
      h('div', { className: 'buttons' }, h('button', { onclick: () => this.dialog.close() }, 'Cancelar'), this.start));
    this.dialog.onclose = () => { this.ctl.abort(); this.dialog.remove(); };
    for (const control of this.controls) control.onchange = () => this.refresh();
    $('body').append(this.dialog);
    this.dialog.showModal();
    void this.refresh();
  }

  private get controls() { return [this.format, this.size, this.rate, this.quality]; }
  private get options(): ExportOptions {
    return { format: FORMATS.find(f => f.id === this.format.value)!, shortSide: +this.size.value, frameRate: +this.rate.value, quality: this.quality.value as Quality };
  }

  /** Confere o que este computador grava com as opções atuais. */
  private async refresh() {
    const turn = ++this.check;
    const size = outputSize(this.p, +this.size.value);
    this.start.disabled = true;
    let supported: Set<string>;
    try { supported = await supportedFormats(size, +this.rate.value); } catch (e) {
      console.error(e);
      this.details.textContent = 'Não foi possível verificar os formatos deste computador.';
      return;
    }
    if (turn !== this.check) return;
    for (const option of this.format.options) option.disabled = !supported.has(option.value);
    const { format, frameRate } = this.options;
    for (const control of [this.size, this.rate, this.quality]) control.disabled = !format.video;
    const available = supported.has(format.id);
    this.start.disabled = !available;
    if (available) this.details.textContent = format.video ? `${size.width} × ${size.height}. ${format.hint}${this.advice(size, frameRate)}` : format.hint;
    else if (supported.size) this.details.textContent = `Este computador não grava ${format.label} em ${size.width} × ${size.height} a ${frameRate} fps. Escolha outro formato, tamanho ou taxa de quadros.`;
    else this.details.textContent = 'Este computador não consegue gravar vídeo. Atualize o sistema ou use o Chrome ou o Edge.';
  }

  private advice({ width, height }: { width: number; height: number }, frameRate: number) {
    const sharpest = this.p.tracks.flatMap(t => t.clips).map(c => mediaOf(this.p, activeSide(c)))
      .reduce((max, m) => Math.max(max, m ? Math.min(m.width, m.height) : 0), 0);
    if (sharpest && Math.min(width, height) > sharpest) return ` Suas mídias vão até ${sharpest}p: acima disso o arquivo cresce sem ganhar detalhe.`;
    return width * height * frameRate > HEAVY ? ' Arquivo pesado: a exportação pode demorar.' : '';
  }

  private async run() {
    const { options } = this;
    for (const control of [...this.controls, this.start]) control.disabled = true;
    try {
      await this.save(options);
      toast(options.format.video ? 'Vídeo exportado.' : 'Áudio exportado.');
    } catch (e) {
      if (!this.ctl.signal.aborted && !wasCancelled(e)) { console.error(e); toast(`A exportação falhou: ${messageOf(e)}`); }
    } finally { this.dialog.close(); }
  }

  private async save(o: ExportOptions) {
    const name = `${safeFileName(this.p.name)}.${o.format.extension}`;
    const handle = await chooseFile(name);
    // Se falhar ou for cancelado, o gravador é descartado e o arquivo anterior fica intacto.
    const stream = handle ? await handle.createWritable() : null;
    const blob = await exportProject(this.p, this.lib, o, stream, r => {
      this.progress.hidden = false;
      this.progress.value = r;
      this.details.textContent = `${Math.floor(r * 100)}% pronto`;
    }, this.ctl.signal);
    if (blob) download(blob, name);
  }
}

export const openExportDialog = (p: Project, lib: Library) => { new ExportDialog(p, lib); };
