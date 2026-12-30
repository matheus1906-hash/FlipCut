import { isDesktop, updates, type UpdateStatus } from '../engine/services';
import { formatNumber, tr } from '../i18n';
import { $, h, messageOf, toast } from './dom';

const FIRST_LOOK = 4000, AGAIN = 6 * 3600_000, KEY = 'flipcut-sem-atualizacoes';
export const looksForUpdates = () => localStorage.getItem(KEY) !== '1';
export function setLooksForUpdates(on: boolean) { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, '1'); }

/** Aviso discreto de versão nova. Baixa por trás, e só reinicia quando a pessoa manda. */
export class UpdateBar {
  private bar = h('aside', { id: 'update', role: 'status', hidden: true });
  private later = '';

  /** `save` guarda o projeto aberto; `busy` diz por que não dá para reiniciar agora. */
  constructor(private save: () => Promise<void>, private busy: () => string | null) {}

  start() {
    $('body').append(this.bar);
    if (!isDesktop()) return;
    setTimeout(() => void this.look(), FIRST_LOOK);
    setInterval(() => void this.look(), AGAIN);
  }

  private async look() {
    if (!looksForUpdates()) return;
    // Sem internet não é problema da pessoa: a próxima tentativa resolve.
    try { this.show(await updates.check()); } catch (e) { console.info(messageOf(e)); }
  }

  /** Procura a pedido da pessoa: aí sim responde sempre. */
  async lookNow() {
    toast(tr('Procurando atualizações…'));
    try {
      const status = await updates.check();
      this.later = '';
      this.show(status);
      if (status.state === 'none') toast(tr('Você já tem a versão mais recente.'));
      else if (status.state === 'error') toast(tr('Não foi possível procurar atualizações. Verifique a internet.'));
    } catch (e) { toast(messageOf(e)); }
  }

  private show(s: UpdateStatus) {
    const version = s.version ?? '';
    this.bar.hidden = !['available', 'downloading', 'ready'].includes(s.state) && !(s.state === 'error' && version) || this.later === version;
    if (this.bar.hidden) return;
    const later = h('button', { onclick: () => { this.later = version; this.bar.hidden = true; } }, tr('Depois'));
    const megabytes = (n = 0) => formatNumber(n / 2 ** 20);
    const text = (title: string, detail: string) => h('div', {}, h('b', {}, title), h('p', {}, detail));
    if (s.state === 'available') this.bar.replaceChildren(text(tr('FlipCut {version} chegou', { version }), tr('Baixe sem parar de editar ({size} MB).', { size: megabytes(s.size) })), ...this.news(s.notes), later, h('button', { className: 'primary', onclick: () => void this.download() }, tr('Baixar')));
    else if (s.state === 'downloading') {
      const meter = h('progress', { max: s.size ?? 1, value: s.done ?? 0, 'aria-label': tr('Baixando a atualização') });
      this.bar.replaceChildren(text(tr('Baixando a atualização'), tr('{done} de {size} MB', { done: megabytes(s.done), size: megabytes(s.size) })), meter);
    } else if (s.state === 'ready') this.bar.replaceChildren(text(tr('FlipCut {version} está pronto', { version }), tr('O projeto é salvo antes, e o programa abre de novo na versão nova.')), later, h('button', { className: 'primary', onclick: () => void this.install(!!s.manual) }, tr('Reiniciar e atualizar')));
    else this.bar.replaceChildren(text(tr('A atualização não baixou'), tr(s.error ?? '')), later, h('button', { className: 'primary', onclick: () => void this.download() }, tr('Tentar de novo')));
  }

  /** O que mudou, como texto puro: nada do que veio da internet vira página. */
  private news(notes = '') {
    const plain = notes.replaceAll(/\[([^\]]*)\]\([^)]*\)/g, '$1').replaceAll(/^#+ |\*\*/gm, '').trim();
    return plain ? [h('details', {}, h('summary', {}, tr('O que mudou')), h('pre', {}, plain))] : [];
  }

  private async download() {
    try {
      let status = await updates.download();
      while (status.state === 'downloading') {
        this.show(status);
        await new Promise(next => { setTimeout(next, 400); });
        status = await updates.status();
      }
      this.show(status);
    } catch (e) { toast(messageOf(e)); }
  }

  private async install(manual: boolean) {
    const reason = this.busy();
    if (reason) { toast(reason); return; }
    for (const b of this.bar.querySelectorAll('button')) b.disabled = true;
    try {
      await this.save();
      await updates.install();
      if (manual) toast(tr('O instalador do sistema foi aberto. Conclua por lá e abra o FlipCut de novo.'));
    } catch (e) { toast(messageOf(e)); for (const b of this.bar.querySelectorAll('button')) b.disabled = false; }
  }
}
