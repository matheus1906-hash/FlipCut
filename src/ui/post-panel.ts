import { FIELDS, KITS, applyKit, blockers, fieldsOf, hasAiNote, kitById, kitFrom, redress, setAd, setAiNote, setField, type Blocker, type Field, type Kit } from '../core/post';
import { activeSide, findClip, mediaOf, projectDuration, uid } from '../core/project';
import { titleOf } from '../core/shorts';
import type { Store } from '../core/store';
import type { Media } from '../core/types';
import { kitOrNull } from '../core/validate';
import { assets, dropAsset, editAsset, keepAsset, searchAssets, type Asset } from '../engine/assets';
import { tr } from '../i18n';
import { download, h, messageOf, safeFileName, toast } from './dom';

const KEY = 'flipcut.kits', MOST = 60, KIT_LIMIT = 1024 * 1024;
export function ownKits(): Kit[] {
  try { const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(saved) ? saved.map(kitOrNull).filter(k => k !== null) : []; } catch { return []; }
}
const saveKits = (kits: Kit[]) => localStorage.setItem(KEY, JSON.stringify(kits.slice(-MOST)));
export const findKit = (id: string) => kitById(id) ?? ownKits().find(k => k.id === id) ?? null;

export function blockerText(b: Blocker): string {
  if (b.kind === 'field') return tr('Falta preencher: {field}.', { field: tr(FIELDS[b.field]) });
  return tr(b.kind === 'verify' ? 'Confira preço e link e marque que conferiu.' : 'Achado com link precisa do aviso de publicidade.');
}
const LONG_FIELDS: Field[] = ['description', 'pinned', 'comment', 'endA', 'endB', 'alt', 'product'];
const HINTS: Partial<Record<Field, string>> = { price: 'O programa nunca preenche o preço.', link: 'Precisa começar com https://' };

interface Hooks { media(): Media | null; add(m: Media, place?: boolean): Promise<void>; sheet(): void; publish(): void; batch(): void; results(): void }

/** Kits do canal, campos do vídeo, personagens guardados e a preparação da publicação. */
export class PostPanel {
  readonly root = h('div', { className: 'shorts channel' });
  private kits = h('div', { className: 'kits', role: 'group' });
  private form = h('div', { className: 'post-form' });
  private stops = h('div', { className: 'issues', role: 'status' });
  private found = h('div', { className: 'assets' });
  private search = h('input', { type: 'search' });
  private tag = h('select', {});
  private boxes = new Map<Field, HTMLInputElement | HTMLTextAreaElement>();
  private drawn = '';
  private list: Asset[] = [];

  constructor(private store: Store, private hooks: Hooks) {}

  open(): Node[] {
    const part = (name: string, ...rest: Node[]) => h('section', {}, h('h3', {}, tr(name)), ...rest);
    this.kits.setAttribute('aria-label', tr('Kits do canal'));
    for (const [el, name] of [[this.search, 'Buscar por nome ou etiqueta'], [this.tag, 'Etiqueta']] as const) el.setAttribute('aria-label', tr(name));
    this.search.placeholder = tr('Buscar por nome ou etiqueta');
    this.search.oninput = this.tag.onchange = () => this.showAssets();
    const pick = h('input', { type: 'file', accept: '.json', hidden: true });
    pick.onchange = () => { const file = pick.files?.[0]; pick.value = ''; if (file) void this.bring(file); };
    const again = h('button', { 'data-redress': '', onclick: () => this.store.update(redress) }, tr('Ajustar textos ao novo tamanho do vídeo'));
    this.root.replaceChildren(part('Kits do canal', this.kits, h('div', { className: 'pair' }, h('button', { 'data-keep-kit': '', onclick: () => void this.keep() }, tr('Guardar como kit')), h('button', { onclick: () => pick.click() }, tr('Trazer um kit'))), pick, h('p', { className: 'hint' }, tr('Um kit põe formato, textos, legenda, tela final e a lista de conferência. Tudo se desfaz de uma vez.'))),
      part('Dados deste vídeo', this.form, again, this.stops),
      part('Personagens e arquivos guardados', this.search, this.tag, this.found, h('button', { 'data-keep-asset': '', onclick: () => void this.keepMedia() }, tr('Guardar a mídia do clipe selecionado')), h('p', { className: 'hint' }, tr('Fica só neste computador e aparece em todos os projetos.'))),
      part('Vários vídeos de uma vez', h('button', { 'data-batch': '', onclick: () => this.hooks.batch() }, tr('Entrada e lote'))),
      part('Depois de publicar', h('button', { 'data-results': '', onclick: () => this.hooks.results() }, tr('Resultados dos vídeos'))),
      part('Revisar e entregar', h('button', { 'data-sheet': '', onclick: () => this.needsVideo(this.hooks.sheet) }, tr('Folha de contato e conferência')), h('button', { 'data-publish': '', className: 'primary', onclick: () => this.needsVideo(this.hooks.publish) }, tr('Preparar publicação')), h('p', { className: 'hint' }, tr('Prepara os arquivos numa pasta do dia. O FlipCut nunca publica sozinho.'))));
    this.drawn = '';
    this.refresh();
    void this.loadAssets();
    return [this.root];
  }

  private needsVideo(run: () => void) { if (projectDuration(this.store.project)) run(); else toast(tr('Coloque um vídeo na linha do tempo para começar.')); }

  refresh() {
    const { post } = this.store.project, kit = post ? findKit(post.kit) : null, shape = JSON.stringify([post?.kit, post?.required, post?.ad, kit?.fields, ownKits().map(k => [k.id, k.label])]);
    if (shape !== this.drawn) { this.drawn = shape; this.drawKits(post?.kit ?? ''); this.drawForm(kit); }
    for (const [field, box] of this.boxes) if (document.activeElement !== box) box.value = post?.values[field] ?? '';
    for (const [name, on] of [['verified', post?.verified], ['ad', post?.ad], ['ai', post?.ai], ['seal', hasAiNote(this.store.project)]] as const) { const box = this.form.querySelector<HTMLInputElement>(`[data-flag="${name}"]`); if (box) box.checked = !!on; }
    const stops = post ? blockers(this.store.project) : [];
    this.stops.replaceChildren(...stops.map(b => h('p', { className: 'issue', 'data-stop': b.kind === 'field' ? b.field : b.kind }, `⛔ ${blockerText(b)}`)), ...(post && !stops.length ? [h('p', { className: 'fine' }, `✓ ${tr('Dados completos.')}`)] : []));
    this.root.querySelector<HTMLButtonElement>('[data-redress]')!.hidden = !post;
  }

  private drawKits(current: string) {
    const card = (k: Kit, own: boolean) => {
      const use = h('button', { 'data-kit': k.id, 'aria-pressed': k.id === current, onclick: () => void this.use(k) }, own ? k.label : tr(k.label));
      if (!own) return use;
      return h('span', { className: 'own-kit' }, use, h('button', { className: 'tool', title: tr('Salvar kit em arquivo'), 'aria-label': `${tr('Salvar kit em arquivo')}: ${k.label}`, onclick: () => download(new Blob([JSON.stringify(k, null, 1)], { type: 'application/json' }), `${safeFileName(k.label)}.kit.json`) }, '↓'),
        h('button', { className: 'tool', title: tr('Apagar kit'), 'aria-label': `${tr('Apagar kit')}: ${k.label}`, onclick: () => { if (confirm(tr('Apagar o kit "{name}"?', { name: k.label }))) { saveKits(ownKits().filter(x => x.id !== k.id)); this.refresh(); } } }, '×'));
    };
    this.kits.replaceChildren(...KITS.map(k => card(k, false)), ...ownKits().map(k => card(k, true)));
  }

  private drawForm(kit: Kit | null) {
    const { post } = this.store.project;
    this.boxes.clear();
    if (!post) { this.form.replaceChildren(h('p', { className: 'hint' }, tr('Escolha um kit para preencher título, produto, preço e link.'))); return; }
    const rows = fieldsOf(post, kit).map(f => {
      const must = post.required.includes(f), label = `${tr(FIELDS[f])}${must ? ` (${tr('obrigatório')})` : ''}`, box = LONG_FIELDS.includes(f) ? h('textarea', { rows: 2, maxLength: 5000 }) : h('input', { type: 'text', maxLength: 300 });
      box.setAttribute('data-field', f); if (must) box.setAttribute('aria-required', 'true');
      box.onchange = () => this.store.update(p => setField(p, f, box.value));
      this.boxes.set(f, box);
      return h('label', { className: 'field-row' }, h('span', {}, label), box, ...(HINTS[f] ? [h('small', {}, tr(HINTS[f]))] : []));
    });
    const flag = (name: 'verified' | 'ad' | 'ai' | 'seal', label: string) => {
      const box = h('input', { type: 'checkbox', 'data-flag': name });
      box.onchange = () => this.store.update(p => { if (!p.post) return; if (name === 'ad') setAd(p, box.checked, tr); else if (name === 'seal') setAiNote(p, box.checked, tr); else p.post[name] = box.checked; });
      return h('label', { className: 'check' }, box, tr(label));
    };
    this.form.replaceChildren(...rows, ...(post.required.includes('price') ? [flag('verified', 'Conferi o preço e abri o link agora')] : []), flag('ad', 'Tem publicidade ou link de afiliado'), flag('ai', 'Feito com ajuda de IA'), flag('seal', 'Mostrar o aviso de IA na imagem'));
  }

  private async use(kit: Kit) {
    const { store } = this, music = kit.music ? (await assets()).find(a => a.media.id === kit.music!.asset && a.license)?.media ?? null : null;
    if (music) await this.hooks.add(music, false);
    const written = titleOf(store.project)?.text ?? '';
    store.update(p => { applyKit(p, kit, text => kitById(kit.id) ? tr(text) : text, music); if (written && !p.post!.values.title && kit.fields.includes('title')) setField(p, 'title', written); });
    toast(kit.music && !music ? tr('Kit aplicado, sem a música: ela não está mais guardada com licença anotada.') : tr('Kit aplicado. Preencha os dados deste vídeo.'));
  }

  private async keep() {
    const { project } = this.store, name = prompt(tr('Nome do kit'), project.name)?.trim().slice(0, 80);
    if (!name) return;
    const licensed = new Set((await assets()).filter(a => a.license).map(a => a.media.id)), kit = kitOrNull(kitFrom(project, `own-${uid()}`, name, id => licensed.has(id)));
    if (!kit) { toast(tr('Este projeto não pôde virar um kit.')); return; }
    saveKits([...ownKits(), kit]);
    this.refresh();
    toast(tr('Kit guardado.'));
  }
  private async bring(file: File) {
    let kit: Kit | null = null;
    try { if (file.size <= KIT_LIMIT) kit = kitOrNull(JSON.parse(await file.text())); } catch { /* cai no aviso */ }
    if (!kit) { toast(tr('Este arquivo não é um kit do FlipCut.')); return; }
    saveKits([...ownKits(), { ...kit, id: `own-${uid()}`, music: null }]);
    this.refresh();
    toast(tr('Kit guardado.'));
  }

  private async loadAssets() {
    this.list = await assets();
    const tags = [...new Set(this.list.flatMap(a => a.tags))].sort((a, b) => a.localeCompare(b)), kept = this.tag.value;
    this.tag.replaceChildren(h('option', { value: '' }, tr('Todas as etiquetas')), ...tags.map(t => h('option', { value: t, selected: t === kept }, t)));
    this.showAssets();
  }
  private showAssets() {
    const found = searchAssets(this.list, this.search.value, this.tag.value), again = () => void this.loadAssets(), fail = (e: unknown) => { console.error(e); toast(messageOf(e)); };
    this.search.hidden = this.tag.hidden = !this.list.length;
    this.found.replaceChildren(...found.slice(0, 100).map(a => {
      const thumb = h('button', { className: 'asset-use', title: tr('Pôr na linha do tempo'), onclick: () => void this.hooks.add(a.media).catch(fail) }, h('span', { className: 'thumb' }), h('b', {}, a.media.name));
      if (a.media.thumb) thumb.querySelector<HTMLElement>('.thumb')!.style.backgroundImage = `url(${a.media.thumb})`;
      const tags = h('input', { type: 'text', value: a.tags.join(', '), placeholder: tr('Etiquetas, separadas por vírgula'), 'aria-label': `${tr('Etiquetas')}: ${a.media.name}` }), license = h('input', { type: 'text', value: a.license, placeholder: tr('Licença ou origem'), 'aria-label': `${tr('Licença ou origem')}: ${a.media.name}` });
      tags.onchange = () => void editAsset(a.media.id, { tags: tags.value.split(',') }).then(again, fail);
      license.onchange = () => void editAsset(a.media.id, { license: license.value.trim() }).then(again, fail);
      return h('article', { className: 'asset' }, thumb, tags, license, h('button', { className: 'tool', title: tr('Tirar da biblioteca'), 'aria-label': `${tr('Tirar da biblioteca')}: ${a.media.name}`, onclick: () => void dropAsset(a.media.id).then(again, fail) }, '×'));
    }), ...(this.list.length ? found.length ? [] : [h('p', { className: 'hint' }, tr('Nada encontrado.'))] : [h('p', { className: 'hint' }, tr('Guarde aqui personagens, vinhetas, músicas e fundos que você usa sempre.'))]));
  }
  private async keepMedia() {
    const media = this.hooks.media();
    if (!media) { toast(tr('Selecione um clipe com mídia na linha do tempo primeiro.')); return; }
    if (this.list.some(a => a.media.id === media.id)) { toast(tr('Esta mídia já está guardada.')); return; }
    const kit = this.store.project.post?.kit, tags = kit ? [tr(findKit(kit)?.label ?? '')] : [];
    await keepAsset(media, tags);
    await this.loadAssets();
  }
}
/** Mídia do clipe escolhido na linha do tempo. */
export function mediaOfClip(store: Store, id: string | null): Media | null {
  const clip = id ? findClip(store.project, id)?.clip : null;
  return clip ? mediaOf(store.project, activeSide(clip)) ?? null : null;
}
