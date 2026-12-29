import { CAPTION_FILES, CAPTION_PLACES, captionBox, captionClips, placeOf, restyleCaptions, rewriteCaptions, type CaptionFile, type CaptionPlace, type CaptionStyle } from '../core/captions';
import { doubtsIn, fixText, fixesIn, joinTerms, replaceText } from '../core/dictionary';
import { PLATFORMS, coveredBy, isVertical, overlap } from '../core/platforms';
import { activeSide, clipEnd } from '../core/project';
import type { Store } from '../core/store';
import type { Clip } from '../core/types';
import { tr } from '../i18n';
import { STYLE_LABELS, speechOf } from './caption-dialog';
import { openDictionary, ownTerms } from './dictionary-dialog';
import { $, h, toast } from './dom';
import { around, fixList } from './fix-list';

interface Hooks { create(): void; seek(t: number): void; time(): number; select(id: string): void; save(kind: CaptionFile): void }
/** Linhas desenhadas de uma vez; o resto entra sob pedido, para um vídeo longo não pesar. */
const PAGE = 300;
const stamp = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}.${Math.floor(t * 10 % 10)}`;

/** Revisão das legendas ao lado do vídeo: ler, ouvir, corrigir e seguir. */
export class CaptionPanel {
  readonly root = h('div', { className: 'caption-review' });
  private list = h('div', { className: 'caption-list', role: 'list' });
  private rows = new Map<string, { row: HTMLElement; box: HTMLTextAreaElement; time: HTMLButtonElement; doubts: HTMLElement }>();
  private notes = h('p', { className: 'hint', role: 'status' });
  private find = h('input', { type: 'search' });
  private into = h('input', { type: 'text' });
  private whole = h('input', { type: 'checkbox', checked: true });
  private onlyDoubts = false;
  private limit = PAGE;
  private current = '';
  private order = '';
  /** O que cada texto tem para conferir; vale enquanto o dicionário for o mesmo. */
  private checked = new Map<string, { names: string[]; fixes: number }>();
  private checkedWith = '';

  constructor(private store: Store, private hooks: Hooks) {
    this.find.oninput = () => { this.limit = PAGE; this.refresh(true); };
    this.root.onkeydown = e => {
      if (!e.altKey || e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      this.step(e.key === 'ArrowDown' ? 1 : -1);
    };
  }

  private get terms() { return joinTerms(speechOf(this.store.project).terms, ownTerms()); }
  private get clips() { return captionClips(this.store.project); }

  /** Monta o painel inteiro: ao abrir a prateleira ou trocar o idioma. */
  open(): Node[] {
    const { hooks } = this, p = this.store.project, speech = speechOf(p);
    this.find.placeholder = tr('Procurar'); this.find.setAttribute('aria-label', tr('Procurar nas legendas'));
    this.into.placeholder = tr('Trocar por'); this.into.setAttribute('aria-label', tr('Trocar por'));
    const picker = <T extends string>(label: string, options: Record<T, string>, chosen: string) => h('select', { 'aria-label': tr(label) }, ...Object.entries<string>(options).map(([id, name]) => h('option', { value: id, selected: id === chosen }, tr(name))));
    const first = this.clips[0], style = picker<CaptionStyle>('Estilo', STYLE_LABELS, speech.style);
    const place = picker<CaptionPlace>('Lugar na tela', CAPTION_PLACES, first ? placeOf(this.store.project, speech.style, activeSide(first)) : 'low');
    const dress = h('button', { onclick: () => this.store.update(q => { restyleCaptions(q, style.value as CaptionStyle, place.value as CaptionPlace); q.speech = { ...speechOf(q), style: style.value as CaptionStyle }; }) }, tr('Usar em todas'));
    const file = h('select', { 'aria-label': tr('Exportar legendas') }, h('option', { value: '' }, tr('Exportar legendas')), ...Object.entries(CAPTION_FILES).map(([id, name]) => h('option', { value: id }, tr(name))));
    file.onchange = () => { if (file.value) hooks.save(file.value as CaptionFile); file.value = ''; };
    this.root.replaceChildren(
      h('div', { className: 'toolbar' }, h('button', { className: 'primary', onclick: () => hooks.create() }, tr('Criar legendas')), h('button', { onclick: () => this.openTerms() }, tr('Dicionário')), h('button', { 'data-fixes': '', onclick: () => this.review() }, tr('Corrigir nomes'))),
      h('div', { className: 'pair' }, style, place), h('div', { className: 'pair' }, dress, file),
      h('div', { className: 'pair' }, this.find, this.into),
      h('div', { className: 'node-tools' }, h('label', { className: 'check' }, this.whole, tr('Palavra inteira')), h('button', { 'data-replace': '', onclick: () => this.replaceAll() }, tr('Trocar em todas'))),
      this.notes, this.list);
    this.order = '';
    this.refresh(true);
    return [this.root];
  }

  /** Acompanha o projeto. Só refaz a lista quando entram ou saem legendas, para não tirar o cursor de quem digita. */
  refresh(force = false) {
    if (!this.root.isConnected && !force) return;
    const { terms, clips } = this, p = this.store.project, wanted = this.find.value.trim();
    const names = JSON.stringify(terms);
    if (names !== this.checkedWith) { this.checkedWith = names; this.checked.clear(); }
    const doubtsOf = (c: Clip) => {
      const { text } = activeSide(c);
      let found = this.checked.get(text);
      if (!found) { found = { names: doubtsIn(text, terms), fixes: fixesIn(text, terms).length }; this.checked.set(text, found); }
      return found;
    };
    const uneasy = (c: Clip) => { const d = doubtsOf(c); return d.names.length + d.fixes > 0; };
    const shown = clips.filter(c => (!this.onlyDoubts || uneasy(c)) && (!wanted || replaceText(activeSide(c).text, wanted, '\u0000', false) !== activeSide(c).text)), page = shown.slice(0, this.limit);
    const order = page.map(c => c.id).join();
    if (force || order !== this.order) {
      this.order = order;
      this.rows = new Map(page.map(c => [c.id, this.rows.get(c.id) ?? this.rowOf(c.id)]));
      this.list.replaceChildren(...page.map(c => this.rows.get(c.id)!.row), ...(shown.length > page.length ? [h('button', { onclick: () => { this.limit += PAGE; this.refresh(true); } }, tr('Mostrar mais'))] : []));
      if (!clips.length) this.list.replaceChildren(h('p', { className: 'empty' }, tr('Este projeto ainda não tem legendas. Crie pela fala ou importe um arquivo .srt ou .vtt.')));
    }
    for (const c of page) {
      const { box, time, doubts: slot } = this.rows.get(c.id)!, side = activeSide(c), { names } = doubtsOf(c);
      if (document.activeElement !== box) box.value = side.text;
      box.rows = Math.max(1, side.text.split('\n').length, Math.ceil(side.text.length / 34));
      time.textContent = stamp(c.start);
      slot.replaceChildren(...names.map(name => h('button', { className: 'doubt-name', title: tr('Conferir este nome'), onclick: () => this.askName(name) }, `? ${name}`)));
    }
    const uneasyCount = clips.filter(uneasy).length, covered = isVertical(p) ? PLATFORMS.map(x => ({ label: x.label, n: clips.filter(c => coveredBy(x).some(b => overlap(b, captionBox(p, activeSide(c))) > 0.0004)).length })).filter(x => x.n) : [];
    this.notes.replaceChildren(tr('Legendas: {n}', { n: clips.length }),
      ...(uneasyCount || this.onlyDoubts ? [' · ', h('button', { className: 'link', 'aria-pressed': this.onlyDoubts, onclick: () => { this.onlyDoubts = !this.onlyDoubts; this.refresh(true); } }, this.onlyDoubts ? tr('Mostrar todas') : tr('{n} com nomes para conferir', { n: uneasyCount }))] : []),
      ...covered.map(x => h('span', { className: 'warning' }, tr('{n} entram na área coberta pelo {app}.', { n: x.n, app: x.label }))));
    this.root.querySelectorAll<HTMLButtonElement>('[data-replace], [data-fixes]').forEach(b => { b.disabled = !clips.length; });
    this.follow();
  }

  /** Destaca a legenda que está na tela. */
  follow() {
    if (!this.root.isConnected) return;
    const t = this.hooks.time(), now = this.clips.find(c => t >= c.start - 1e-3 && t < clipEnd(c) - 1e-3)?.id ?? '';
    if (now === this.current && this.rows.get(now)?.row.classList.contains('now') !== false) return;
    this.rows.get(this.current)?.row.classList.remove('now');
    this.current = now;
    const row = this.rows.get(now)?.row;
    if (!row) return;
    row.classList.add('now');
    if (!this.list.contains(document.activeElement)) row.scrollIntoView({ block: 'nearest' });
  }

  private rowOf(id: string) {
    const box = h('textarea', { rows: 1, maxLength: 5000, 'aria-label': tr('Texto da legenda') }), doubts = h('div', { className: 'doubts' });
    const go = () => { const c = this.clips.find(x => x.id === id); if (c) { this.hooks.seek(c.start + 0.01); this.hooks.select(id); } };
    const time = h('button', { className: 'time', title: tr('Ir para esta legenda'), onclick: go });
    box.onfocus = () => { if (this.current !== id) go(); };
    box.onchange = () => this.store.update(p => rewriteCaptions(p, new Map([[id, box.value]])));
    // Enter confirma e passa para a próxima; Shift+Enter quebra a linha.
    box.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.step(1, id); } };
    return { row: h('div', { className: 'caption-row', role: 'listitem', 'data-caption': id }, time, box, doubts), box, time, doubts };
  }

  /** Vai para a legenda seguinte ou anterior, já pronta para escrever. */
  step(by: 1 | -1, from = [...this.rows].find(([, r]) => r.box === document.activeElement)?.[0]) {
    const ids = [...this.rows.keys()], { clips } = this, t = this.hooks.time();
    let at = from ? ids.indexOf(from) : -1;
    if (at < 0) { const near = by > 0 ? clips.find(c => c.start > t + 0.02) : clips.findLast(c => c.start < t - 0.1); at = near ? ids.indexOf(near.id) - by : -1; }
    const row = this.rows.get(ids[at + by]);
    if (row) { row.box.focus(); row.box.select(); row.row.scrollIntoView({ block: 'nearest' }); } else (document.activeElement as HTMLElement | null)?.blur();
  }

  private rewrite(change: (text: string) => string): number {
    const texts = new Map(this.clips.map(c => [c.id, change(activeSide(c).text)] as const).filter(([id, text]) => text !== activeSide(this.clips.find(c => c.id === id)!).text));
    return texts.size ? this.store.update(p => rewriteCaptions(p, texts)) : 0;
  }

  private replaceAll() {
    const find = this.find.value.trim();
    if (!find) { this.find.focus(); toast(tr('Escreva o que procurar.')); return; }
    const n = this.rewrite(text => replaceText(text, find, this.into.value, this.whole.checked));
    if (n) { this.find.value = ''; this.refresh(true); }
    toast(tr('Legendas mudadas: {n}.', { n }));
  }

  private openTerms() { openDictionary(speechOf(this.store.project).terms, terms => { this.store.update(p => { p.speech = { ...speechOf(p), terms }; }); this.refresh(true); }); }

  /** Um nome que o programa não conhece: corrigir em todas as legendas ou guardar como certo. */
  private askName(name: string) {
    const right = h('input', { type: 'text', value: name, 'aria-label': tr('Escrita certa') }), keep = h('input', { type: 'checkbox', checked: true });
    const count = this.clips.filter(c => replaceText(activeSide(c).text, name, '\u0000') !== activeSide(c).text).length;
    const dialog = h('dialog', { id: 'fix-name' }, h('h2', {}, tr('Conferir “{name}”', { name })), h('p', { className: 'hint' }, tr('Aparece em {n} legendas.', { n: count })), right,
      h('label', { className: 'check' }, keep, tr('Guardar no dicionário do projeto')),
      h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Cancelar')), h('button', { className: 'primary', onclick: () => {
        const text = right.value.trim();
        if (!text) return;
        const texts = new Map(this.clips.map(c => [c.id, replaceText(activeSide(c).text, name, text)]));
        this.store.update(p => { rewriteCaptions(p, texts); if (keep.checked) { const s = speechOf(p); p.speech = { ...s, terms: joinTerms(s.terms, [{ text, also: text === name ? [] : [name] }]) }; } });
        dialog.close();
      } }, tr('Corrigir em todas'))));
    dialog.onclose = () => { dialog.remove(); this.refresh(true); };
    $('body').append(dialog);
    dialog.showModal();
    right.select();
  }

  /** Lista "antes → depois" para as legendas que já existem. */
  private review() {
    const { terms } = this;
    if (!terms.length) { toast(tr('O dicionário está vazio. Escreva os nomes que a legenda deve respeitar.')); this.openTerms(); return; }
    const all = this.clips.flatMap(c => { const { text } = activeSide(c), words = text.split(/\s+/).filter(Boolean); return fixesIn(text, terms).map(fix => ({ id: c.id, fix, around: around(words, fix) })); });
    if (!all.length) { toast(tr('Os nomes do dicionário já estão certos nas legendas.')); return; }
    const list = fixList(all);
    const dialog = h('dialog', { id: 'fix-names', className: 'wide' }, h('h2', {}, tr('Corrigir nomes')), h('p', { className: 'hint' }, tr('Só muda o que estiver marcado.')), list.root,
      h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Cancelar')), h('button', { className: 'primary', onclick: () => {
        const chosen = [...list.chosen] as typeof all, texts = new Map(this.clips.filter(c => chosen.some(x => x.id === c.id)).map(c => [c.id, fixText(activeSide(c).text, chosen.filter(x => x.id === c.id).map(x => x.fix))]));
        if (texts.size) this.store.update(p => rewriteCaptions(p, texts));
        dialog.close();
        toast(tr('Legendas mudadas: {n}.', { n: texts.size }));
      } }, tr('Aplicar o que está marcado'))));
    dialog.onclose = () => dialog.remove();
    $('body').append(dialog);
    dialog.showModal();
  }
}
