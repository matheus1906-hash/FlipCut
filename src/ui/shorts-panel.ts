import { activeSide, clipEnd, findClip, mainTrack, mediaOf, projectDuration } from '../core/project';
import { FOLLOWS, applyFraming, applyWhole, framing, type Follow, type Framing } from '../core/reframe';
import { markOpening } from '../core/opening';
import { SAMPLE_ENDS, SAMPLE_TITLE, endOf, makeLoop, setEnd, setTitle, shortsIssues, titleOf, type ShortsIssue } from '../core/shorts';
import { isVertical } from '../core/platforms';
import type { Store } from '../core/store';
import type { Clip, Project } from '../core/types';
import type { Library } from '../engine/library';
import { watchClip } from '../engine/reframe';
import { SubjectFinder } from '../engine/subjects';
import { tr } from '../i18n';
import { checklist } from './checklist';
import { openCoverDialog } from './cover-dialog';
import { openOpeningDialog } from './opening-dialog';
import { h, messageOf, toast } from './dom';

interface Hooks { cores(): number; time(): number; seek(t: number): void; selected(): string | null; captions(): void; guide(): void; repeat(on: boolean): void; repeating(): boolean; play(): void; exportBoth(): void }
const LOOPS: [number, string][] = [[0.3, 'Curta: 0,3 s'], [0.5, 'Média: 0,5 s'], [1, 'Longa: 1 s']];
const showTime = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function issueText(i: ShortsIssue): string {
  switch (i.kind) {
    case 'shape': return tr('O projeto não está em pé. Monte o Short para mudar para 9:16.');
    case 'empty': return tr('Coloque um vídeo na linha do tempo para começar.');
    case 'long': return tr('Passa do limite do {app}: {time}.', { app: i.app, time: showTime(i.most) });
    case 'bars': return tr('Clipes com faixas vazias: {n}. Enquadre ou use o fundo desfocado.', { n: i.n });
    case 'stretched': return tr('Clipes ampliados demais, com perda de nitidez: {n}.', { n: i.n });
    case 'covered': return tr('Textos na área coberta pelo {app}: {n}.', { n: i.n, app: i.app });
    case 'sampleTitle': return tr('O título ainda é o de exemplo. Escreva o seu.');
    case 'noTitle': return tr('Sem título nos primeiros segundos.');
    case 'noCaptions': return tr('Sem legendas. Muita gente assiste sem som.');
    case 'movedEnd': return tr('A tela final não está mais no fim. Aplique de novo.');
  }
}

/** Tudo o que um vídeo em pé precisa, na ordem em que se faz. */
export class ShortsPanel {
  readonly root = h('div', { className: 'shorts' });
  private follow = h('select', {});
  private title = h('input', { type: 'text', maxLength: 120, 'data-title': '' });
  private ends = [h('textarea', { rows: 2, maxLength: 160 }), h('textarea', { rows: 2, maxLength: 160 })] as const;
  private issues = h('div', { className: 'issues', role: 'status' });
  private work = h('div', { className: 'working', hidden: true });
  private checks = h('div', { className: 'check-area' });
  private drawn = '';
  private seam = h('button', {});
  private ctl: AbortController | null = null;

  constructor(private store: Store, private lib: Library, private hooks: Hooks) {}

  open(): Node[] {
    const { store, hooks } = this, p = store.project, end = endOf(p), length = h('select', { 'aria-label': tr('Duração da emenda') }, ...LOOPS.map(([s, label]) => h('option', { value: s, selected: s === 0.5 }, tr(label))));
    const kept = this.follow.value;
    this.follow.setAttribute('aria-label', tr('Quem seguir'));
    this.follow.replaceChildren(...Object.entries(FOLLOWS).map(([id, label]) => h('option', { value: id, selected: id === kept }, tr(label))));
    this.title.value = titleOf(p)?.text ?? ''; this.title.placeholder = tr(SAMPLE_TITLE); this.title.setAttribute('aria-label', tr('Título'));
    this.title.onchange = () => store.update(q => { setTitle(q, this.title.value); });
    this.ends.forEach((box, i) => { box.value = (end?.sides[i]?.text) ?? ''; box.placeholder = tr(SAMPLE_ENDS[i]); box.setAttribute('aria-label', tr(i ? 'Versão B' : 'Versão A')); box.onchange = () => store.update(q => { setEnd(q, [this.ends[0].value, this.ends[1].value]); }); });
    this.seam.onclick = () => { hooks.repeat(!hooks.repeating()); this.refresh(); if (hooks.repeating()) { hooks.seek(Math.max(0, projectDuration(store.project) - 2)); hooks.play(); } };
    const part = (name: string, ...rest: Node[]) => h('section', {}, h('h3', {}, tr(name)), ...rest);
    this.root.replaceChildren(
      h('button', { className: 'primary', 'data-build': '', onclick: () => void this.build() }, tr('Montar o Short')),
      h('p', { className: 'hint' }, tr('Muda para 9:16, enquadra os vídeos e põe título e tela final. Tudo se desfaz de uma vez.')),
      this.work,
      part('Conferir', this.issues),
      part('Enquadramento', this.follow, h('div', { className: 'pair' }, h('button', { 'data-frame': 'all', onclick: () => void this.reframe(false) }, tr('Enquadrar todos')), h('button', { 'data-frame': 'one', onclick: () => void this.reframe(true) }, tr('Só o selecionado'))),
        h('button', { 'data-frame': 'blur', onclick: () => this.whole() }, tr('Imagem inteira com fundo desfocado')), h('p', { className: 'hint' }, tr('Para acertar à mão, mexa em Horizontal e Vertical nos ajustes: cada posição vira um ponto no clipe.'))),
      part('Título', this.title),
      part('Abertura', h('button', { 'data-opening-look': '', onclick: () => { if (!projectDuration(store.project)) toast(tr('Coloque um vídeo na linha do tempo para começar.')); else openOpeningDialog(store, this.lib, hooks.cores(), hooks.exportBoth); } }, tr('Conferir e comparar aberturas')),
        h('button', { 'data-marks': '', onclick: () => store.update(markOpening) }, tr('Marcar 1, 3 e 5 segundos'))),
      part('Tela final', ...this.ends, h('button', { 'data-swap': '', onclick: () => store.update(q => { const c = endOf(q); if (c?.sides[1]) c.active = c.active ? 0 : 1; }) }, tr('Trocar entre A e B'))),
      part('Capa', h('button', { 'data-cover': '', onclick: () => { if (!projectDuration(store.project)) toast(tr('Coloque um vídeo na linha do tempo para começar.')); else openCoverDialog(structuredClone(store.project), this.lib, hooks.cores(), hooks.time()); } }, tr('Escolher a capa'))),
      part('Repetição sem corte', h('div', { className: 'pair' }, length, h('button', { 'data-loop': '', onclick: () => this.loop(+length.value) }, tr('Emendar fim e começo'))), this.seam),
      part('Antes de publicar', this.checks));
    this.drawn = '';
    this.refresh();
    return [this.root];
  }

  refresh() {
    const p = this.store.project, listed = JSON.stringify(p.checks ?? null);
    if (listed !== this.drawn) { this.drawn = listed; this.checks.replaceChildren(...checklist(this.store, () => this.refresh())); }
    if (document.activeElement !== this.title) this.title.value = titleOf(p)?.text ?? '';
    const end = endOf(p), found = shortsIssues(p, tr(SAMPLE_TITLE)), swap = this.root.querySelector<HTMLButtonElement>('[data-swap]');
    this.ends.forEach((box, i) => { if (document.activeElement !== box) box.value = end?.sides[i]?.text ?? ''; });
    if (swap) { swap.disabled = !end?.sides[1]; swap.textContent = end?.sides[1] ? `${tr('Trocar entre A e B')} · ${end.active ? 'B' : 'A'}` : tr('Trocar entre A e B'); }
    this.seam.textContent = tr(this.hooks.repeating() ? 'Parar de repetir' : 'Ver a emenda, repetindo');
    this.seam.setAttribute('aria-pressed', String(this.hooks.repeating()));
    this.issues.replaceChildren(...found.map(i => {
      const text = `⚠ ${issueText(i)}`, { t } = i as { t?: number };
      if (i.kind === 'noCaptions') return h('button', { className: 'issue', 'data-issue': i.kind, onclick: () => this.hooks.captions() }, text);
      return t === undefined ? h('p', { className: 'issue', 'data-issue': i.kind }, text) : h('button', { className: 'issue', 'data-issue': i.kind, onclick: () => this.hooks.seek(t + 0.01) }, text);
    }), ...(found.length ? [] : [h('p', { className: 'fine' }, `✓ ${tr('Nada a corrigir.')}`)]));
  }

  private get pictures() {
    const p = this.store.project;
    return mainTrack(p).clips.map(clip => ({ clip, media: mediaOf(p, activeSide(clip)) })).filter((x): x is { clip: Clip; media: NonNullable<typeof x.media> } => !!x.media && x.media.width > 0);
  }

  /** Procura quem aparece em cada clipe. Só devolve as contas: nada muda até o fim, e cancelar não deixa nada pela metade. */
  private async look(clips: typeof this.pictures, size: { width: number; height: number }): Promise<Map<string, Framing> | null> {
    if (this.ctl) return null;
    const ctl = this.ctl = new AbortController(), bar = h('progress', { max: 1, value: 0 }), follow = this.follow.value as Follow, found = new Map<string, Framing>();
    this.work.replaceChildren(h('p', { role: 'status' }, tr('Procurando rostos, pessoas e bichos no vídeo…')), bar, h('button', { onclick: () => ctl.abort() }, tr('Cancelar')));
    this.work.hidden = false;
    const finder = follow === 'center' ? null : new SubjectFinder(this.hooks.cores(), ctl.signal);
    try {
      for (const [i, { clip, media }] of clips.entries()) {
        const side = activeSide(clip), file = this.lib.files.get(media.id);
        const sights = finder && file ? await watchClip({ media, file, side }, finder, ctl.signal, r => { bar.value = (i + r) / clips.length; }) : [{ t: 0, found: [], cut: false }];
        found.set(clip.id, framing(size, media, sights, follow, side.mirror));
      }
      return found;
    } catch (e) {
      if (!ctl.signal.aborted) { console.error(e); toast(messageOf(e)); }
      return null;
    } finally { finder?.close(); this.ctl = null; this.work.hidden = true; }
  }

  private put(q: Project, found: Map<string, Framing>) { for (const [id, f] of found) { const c = findClip(q, id)?.clip; if (c) applyFraming(activeSide(c), f); } }

  private async build() {
    const { store } = this, size = isVertical(store.project) ? store.project : { width: 1080, height: 1920 };
    const { width, height } = size, found = await this.look(this.pictures.filter(x => !activeSide(x.clip).fillBlur || !isVertical(store.project)), { width, height });
    if (!found) return;
    const title = this.title.value.trim() || tr(SAMPLE_TITLE), ends: [string, string] = this.ends.some(b => b.value.trim()) ? [this.ends[0].value, this.ends[1].value] : [tr(SAMPLE_ENDS[0]), tr(SAMPLE_ENDS[1])];
    store.update(q => { Object.assign(q, { width, height }); this.put(q, found); if (projectDuration(q)) { setTitle(q, title); setEnd(q, ends); } });
    this.hooks.guide();
    toast(tr('Short montado. Confira os avisos e escreva o seu título.'));
  }

  private async reframe(one: boolean) {
    const p = this.store.project, chosen = one ? this.pictures.filter(x => x.clip.id === this.hooks.selected()) : this.pictures;
    if (!chosen.length) { toast(tr(one ? 'Selecione um clipe na linha do tempo primeiro.' : 'Coloque um vídeo na linha do tempo para começar.')); return; }
    const found = await this.look(chosen, { width: p.width, height: p.height });
    if (!found) return;
    this.store.update(q => this.put(q, found));
    const blind = [...found.values()].filter(f => !f.seen).length;
    toast(blind && this.follow.value !== 'center' ? tr('Enquadrado. Clipes em que ninguém foi achado ficaram no centro: {n}.', { n: blind }) : tr('Enquadrado.'));
  }

  private whole() {
    const ids = this.pictures.map(x => x.clip.id);
    this.store.update(q => { for (const id of ids) applyWhole(activeSide(findClip(q, id)!.clip)); });
  }

  private loop(seconds: number) {
    let why: string | null = null;
    const trial = structuredClone(this.store.project);
    why = makeLoop(trial, seconds);
    if (why) { toast(tr(why)); return; }
    this.store.update(q => {
      makeLoop(q, seconds);
      const main = mainTrack(q).clips, end = endOf(q), last = main[main.length - 1];
      if (end && last) end.start = Math.max(0, clipEnd(last) - activeSide(end).duration);
    });
    toast(tr('Emendado. Use "Ver a emenda" para conferir.'));
    this.refresh();
  }
}
