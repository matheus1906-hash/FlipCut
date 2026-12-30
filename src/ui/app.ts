import { addCaptions, captionFile, captionsOf, removeCaptions, parseCaptions, type CaptionFile } from '../core/captions';
import * as edit from '../core/edit';
import { clamp, activeSide, clipAt, clipEnd, findClip, isPicture, isTimed, mainTrack, makeClip, makeNode, makeSide, mediaOf, newProject, projectDuration, uid } from '../core/project';
import { balancedTones, matchNode, tonesOf, type Tones } from '../core/match';
import { duckClip, levelClips } from '../core/mix';
import { findSilences } from '../core/silence';
import { makeScene, makeSolid } from '../core/scene';
import { Store } from '../core/store';
import type { Clip, ColorNode, Media, Project, Side } from '../core/types';
import { fitMedia } from '../core/imports/edit';
import { parseProject, validateProject } from '../core/validate';
import { openImportDialog } from './import-dialog';
import { sampleById } from '../core/catalog/samples';
import { creditOf, isFree, type Song } from '../core/catalog/songs';
import { buildTemplate, type Template } from '../core/catalog/templates';
import { copyCredits, creditsOf } from './credits';
import { PACK_FILE, WrongPassword, asNew, isLocked, readPack, unlock } from '../core/pack';
import { Library } from '../engine/library';
import { loadPlugins } from '../engine/plugin-store';
import { Tuning } from '../engine/machine';
import { backgroundHands, frameCacheBytes } from '../core/resources';
import { Player } from '../engine/player';
import { isHeavy } from '../engine/proxies';
import { Renderer } from '../engine/renderer';
import { sameFile } from '../engine/assets';
import { canUseOriginals, fromHandle, locked, unlockFiles, usesOriginals } from '../engine/media-files';
import * as projects from '../engine/projects';
import { keepVersion, versionAt } from '../engine/versions';
import { LOCALES, locale, localeTag, preferredLocale, setLocale, tr, type Locale } from '../i18n';
import { MAC, Commands, openPalette, type Command } from './commands';
import { $, download, formatTime, h, messageOf, safeFileName, toast } from './dom';
import { redraw } from './redraw';
import { backdropOf } from './chroma';
import { openCutDialog } from './cut-dialog';
import { openLayerDialog } from './layer-dialog';
import { Workspace } from './layout';
import { openCaptionDialog, speechOf } from './caption-dialog';
import { CaptionPanel } from './caption-panel';
import { Guides } from './guides';
import { announce, openExportDialog, type Excerpt } from './export-dialog';
import { ExportPanel } from './export-panel';
import { Home, skipsHome } from './home';
import { icon } from './icons';
import { Inspector } from './inspector';
import { AgentsPanel } from './agents-panel';
import { Applier, isItemKind } from './apply';
import { LibraryPanel } from './library-panel';
import { Mixer } from './mixer';
import { PLUGIN_FILES, installFile, installToolFile, openPluginDialog } from './plugin-dialog';
import { openResultsDialog } from './results-dialog';
import { openToolDialog } from './tool-dialog';
import { TOOL_FILE } from '../core/tools';
import { loadTools } from '../engine/tools';
import { SPACES, renderSpaces, savedSpace, type Space } from './spaces';
import { openTrackDialog } from './track-dialog';
import { openTemplateDialog } from './template-dialog';
import { fetchSample, picturesOf } from './template-preview';
import { openCloudDialog } from './cloud-dialog';
import { UpdateBar } from './update-bar';
import { FilmPage } from './film-page';
import { openGallery } from './gallery';
import { animaticClips, makeFilm } from '../core/film';
import { toEdl } from '../core/edl';
import type { Shelf } from './library-panel';
import { askPassword, openShareDialog } from './share-dialog';
import { openPerformanceDialog } from './performance-dialog';
import { AudioPanel } from './audio-panel';
import { PostPanel, mediaOfClip } from './post-panel';
import { openContinuityDialog } from './continuity-dialog';
import { openSearchDialog } from './search-dialog';
import { openContactSheet } from './contact-sheet';
import { BatchDesk } from './batch-dialog';
import { findMedia } from './find-media';
import { canPickFolder, wasCancelled } from './save-file';
import { openSpaceDialog } from './space-dialog';
import { openVersionsDialog } from './versions-dialog';
import { openPublishDialog } from './publish-dialog';
import { ShortsPanel } from './shorts-panel';
import { Scopes } from './scopes';
import { Timeline } from './timeline';

const SAVE_DELAY = 400, OPEN_NOW = 'flipcut-aberto-agora';
/** Arquivos religados ao mesmo tempo. */
const RELINK_AT_ONCE = 6;
const PROJECT_LIMIT = 100 * 1024 * 1024;

class App {
  private store = new Store();
  private lib = new Library();
  private view = $<HTMLCanvasElement>('#view');
  private tuning = new Tuning();
  private renderer = new Renderer(this.view, id => this.lib.luts.get(id) ?? null);
  private player = new Player(this.renderer, this.lib, () => this.store.project);
  private scopes = new Scopes(this.view);
  private selected: string | null = null;
  /** Todos os selecionados na linha do tempo; o principal, `selected`, é o que aparece nos ajustes. */
  private group: ReadonlySet<string> = new Set();
  private saving = 0;
  /** Projeto aberto. Fica vazio na tela inicial. */
  private current: string | null = null;
  private grade: ColorNode[] | null = null;
  private reference: Tones | null = null;
  private space: Space = savedSpace();
  private applier = new Applier(this.store, { channel: () => this.space === 'sound' ? this.inspector.channel : null, selected: () => this.selected, group: () => this.group, select: id => this.select(id), time: () => this.player.time });
  private captions = new CaptionPanel(this.store, { create: () => this.commands.get('captions').run(), seek: t => { this.player.pause(); this.player.seek(t); }, time: () => this.player.time, select: id => this.select(id), save: kind => this.exportCaptions(kind) });
  private guides = new Guides(() => this.store.project);
  private shorts = new ShortsPanel(this.store, this.lib, {
    cores: () => this.tuning.budget.usableCores, time: () => this.player.time, seek: t => { this.player.pause(); this.player.seek(t); }, selected: () => this.selected, captions: () => this.autoCaptions(), guide: () => this.guides.suggest('shorts'),
    repeat: on => { this.player.repeat = on; }, repeating: () => this.player.repeat, play: () => this.player.play(), exportBoth: () => this.export(true),
  });
  private channel = new PostPanel(this.store, {
    media: () => mediaOfClip(this.store, this.selected), add: (m, place) => this.addAsset(m, place), results: () => void openResultsDialog(), sheet: () => { this.player.pause(); openContactSheet(this.store, this.lib, t => this.player.seek(t)); }, publish: () => { this.player.pause(); this.store.commit(); openPublishDialog(this.store, this.lib, this.exports, this.player.time); }, batch: () => this.batch.open(),
  });
  private sound = new AudioPanel(this.store, this.lib, this.player, { selected: () => this.selected });
  private library = new LibraryPanel(this.lib, {
    audio: this.sound,
    captions: this.captions, shorts: this.shorts, channel: this.channel,
    project: () => this.store.project, addMedia: m => this.addMedia(m), findLost: () => void this.searchFolder(), apply: (kind, id) => this.applier.apply(kind, id),
    addSample: id => void this.addSample(id).catch(e => toast(messageOf(e))), addSong: (song, file) => this.addSong(song, file), managePlugins: () => this.openPlugins(),
    openTemplate: id => this.offerTemplate(id),
  });
  private agents = new AgentsPanel(this.store, this.lib, { captions: () => this.autoCaptions(), show: id => { const c = findClip(this.store.project, id)?.clip; if (c) { this.select(id); this.player.seek(c.start + 0.01); } } });
  private mixer = new Mixer(this.store, this.lib, this.player, () => this.inspector.channel, id => { this.inspector.channel = this.inspector.channel === id ? null : id; this.inspector.render(); this.mixer.render(); });
  private exports = new ExportPanel(() => this.tuning.budget, on => { if (on) this.lib.proxies.pause(); else this.lib.proxies.resume(); });
  private batch = new BatchDesk(this.lib, { cores: () => this.tuning.budget.usableCores, panel: this.exports, open: id => this.openSaved(id).then(() => { this.enter('edit'); this.library.open('channel'); }), save: () => this.autosave(), changed: () => { if (this.home.visible) void this.home.render(); this.library.render(); } });
  private timeline = new Timeline(this.store, this.lib, {
    busy: () => this.player.playing || !!this.exports.queue.running,
    time: () => this.player.time,
    seek: t => this.player.seek(Math.round(t * this.fps) / this.fps),
    select: id => this.select(id),
    selected: () => this.selected, group: () => this.group, selectMany: ids => this.selectMany(ids),
    cut: (before, after) => this.editCut(before, after),
    drop: (item, target) => { const [kind, id] = item.split(':'); if (isItemKind(kind)) this.applier.apply(kind, id, target); },
  });
  private inspector = new Inspector(this.store, this.scopes, this.renderer, this.player, this.lib, () => this.selected, () => this.player.time, () => this.flip(), () => this.player.refresh());
  private home = new Home({
    create: (w, height) => void this.createProject(w, height),
    open: id => void this.openSaved(id).catch((e: unknown) => { console.error(e); toast(messageOf(e)); }),
    openFile: () => this.pickFiles(),
    importEdit: () => this.importEdit(),
    shorts: () => void this.createProject(1080, 1920).then(() => { this.guides.suggest('shorts'); this.enter('edit'); this.library.open('shorts'); }),
    batch: () => this.batch.open(),
    space: () => this.openSpace(), versions: (id, name) => openVersionsDialog(id, name, at => this.goBack(id, at)),
    templates: () => void this.createProject(1920, 1080).then(() => { this.enter('edit'); this.library.open('templates'); }),
    template: id => void this.createProject(1920, 1080).then(() => { this.enter('edit'); this.library.open('templates'); this.offerTemplate(id); }),
    machine: () => this.tuning.machine,
    share: id => this.share(id),
    language: l => this.changeLanguage(l),
    renamed: (id, name) => { if (this.current === id) this.store.update(p => { p.name = name; }); },
    removed: id => { if (this.current === id) { this.current = null; this.lib.close(); this.store.replace(newProject()); } },
  });
  private workspace = new Workspace(() => this.commands?.refresh());
  private film = new FilmPage(this.lib, {
    project: () => this.store.project, update: change => this.store.update(change),
    addPicture: async file => { const m = await this.lib.import(file); this.store.update(p => { p.media.push(m); }); return m; },
    chooseMedia: done => {
      const pictures = this.store.project.media.filter(m => m.kind === 'video' || m.kind === 'image');
      if (!pictures.length) { toast(tr('Importe um vídeo ou uma imagem primeiro.')); return; }
      openGallery('Usar mídia', pictures.map(m => ({ id: m.id, label: m.name, category: '', still: m.thumb || this.lib.urls.get(m.id) || '', motion: m.thumb || this.lib.urls.get(m.id) || '' })), undefined, id => done(pictures.find(m => m.id === id)!));
    },
    go: where => this.goTo(where), animatic: () => this.placeAnimatic(),
  });
  private updateBar = new UpdateBar(() => this.autosave(), () => this.exports.queue.busy || document.querySelector('#exporting') ? tr('Espere a exportação terminar para atualizar.') : null);
  private commands = new Commands(this.commandList());

  /** Um arquivo solto na janela enquanto o programa abre espera o projeto chegar, em vez de sumir com a troca. */
  private opened!: () => void;
  private ready = new Promise<void>(ok => { this.opened = ok; });

  async start() {
    setLocale(preferredLocale());
    this.mountControls();
    this.commands.refresh(); // enquanto o projeto não chega, nada fica disponível por engano
    this.mountLanguage();
    this.updateBar.start();
    addEventListener('flipcut-fechar', e => { const { detail } = e as CustomEvent<{ quitting: boolean; answer: boolean | Promise<boolean> }>; detail.answer = this.closing(detail.quitting); });
    this.tuning.onChange(() => this.applyTuning());
    this.lib.onVideo = (m, file) => {
      const { proxies, proxySize } = this.tuning.settings;
      if (proxies === 'auto' && this.tuning.budget.proxies && isHeavy(m)) this.lib.proxies.create(m, file, proxySize);
    };
    this.lib.proxies.onChange = () => { this.library.renderMedia(); this.player.refresh(); };
    this.lib.proxies.onHold = held => { if (held) this.player.ahead.pause(); else this.player.ahead.resume(); };
    this.player.ahead.onChange = () => this.timeline.showReady(this.player.ahead.ranges());
    this.lib.onConvert = () => this.library.renderMedia();
    this.player.onProblem = e => toast(messageOf(e));
    await this.tuning.load().catch(e => console.error('Preferências não carregadas', e));
    this.store.onChange(live => this.onChange(live));
    this.player.onFrame = () => this.onFrame();
    this.lib.onLevels = () => { this.timeline.render(); this.commands.refresh(); };
    await loadTools();
    await loadPlugins().catch(e => console.error('Plugins não carregados', e));
    this.enter(this.space);
    const crash = this.crashed();
    this.closeCleanly();
    addEventListener('pagehide', () => this.closeCleanly());
    if (crash) this.home.recovered = crash;
    if (skipsHome()) { await this.openLast(); if (crash) toast(tr('O FlipCut fechou sem avisar. Sua edição foi recuperada como estava em {time}.', { time: new Date(crash.at).toLocaleTimeString(localeTag(), { timeStyle: 'short' }) })); } else { this.store.replace(newProject()); await this.home.show(); }
    this.opened();
    void this.batch.watch.resume().catch(e => console.warn(e));
  }

  private get fps() { return this.store.project.fps; }
  private get hasClips() { return projectDuration(this.store.project) > 0; }

  // Estado e tela

  private onChange(live: boolean) {
    if (live) { this.player.changed(true); return; }
    const p = this.store.project;
    if (this.group.size && [...this.group].some(id => !findClip(p, id))) this.group = new Set([...this.group].filter(id => findClip(p, id)));
    if (!findClip(p, this.selected)) this.selected = [...this.group][0] ?? null;
    this.player.changed();
    redraw(() => { this.renderSelection(); this.agents.projectChanged(); this.film.render(); this.library.renderMedia(); });
    $<HTMLInputElement>('#name').value = tr(p.name);
    const format = $<HTMLSelectElement>('#format'), size = `${p.width}x${p.height}`;
    // Projetos trazidos de fora podem ter outro tamanho.
    format.querySelector('[data-own]')?.remove();
    if (![...format.options].some(o => o.value === size)) format.append(h('option', { value: size, 'data-own': '' }, `${p.width}×${p.height}`));
    format.value = size;
    $<HTMLSelectElement>('#fps').value = String(p.fps);
    this.guides.render();
    this.player.seek(this.player.time);
    clearTimeout(this.saving);
    $('#saved').textContent = this.current ? tr('Salvando…') : '';
    if (this.current) this.saving = window.setTimeout(() => void this.autosave(), SAVE_DELAY);
  }

  /** Troca de área: a mesma edição, com as ferramentas certas à mão. */
  private enter(space: Space) {
    this.space = space;
    const { shelf } = SPACES[space];
    renderSpaces(space, s => this.enter(s));
    if (shelf) this.library.open(shelf);
    $('#shelf-area').hidden = $('#rail').hidden = !shelf;
    this.agents.root.remove();
    if (space === 'agents') { $('#library').append(this.agents.root); this.agents.render(); }
    if (space === 'color' || space === 'sound' || space === 'scene') this.pickCurrent(space);
    this.inspector.setFocus(space === 'color' ? 'color' : space === 'sound' ? 'sound' : 'clip', space === 'scene' ? 'scene' : undefined);
    this.renderDesk();
    $('#film').hidden = space !== 'film';
    this.film.render();
    this.timeline.render();
    this.player.refresh();
  }

  /** Endereços usados pela lista de equipe do filme. */
  private goTo(where: string) {
    const [kind, name] = where.split(':');
    if (kind === 'space') this.enter(name as Space);
    else if (kind === 'shelf') { this.enter('edit'); this.library.open(name as Shelf); }
    else if (kind === 'command') this.commands.get(name).run();
    else if (name === 'animatic') this.placeAnimatic();
    else this.film.open(name as 'script' | 'shots');
  }

  /** Monta o filme rascunho no fim da linha do tempo. */
  private placeAnimatic() {
    const { shots } = this.store.project.film ?? makeFilm();
    if (!shots.length) { toast(tr('Crie os planos primeiro.')); this.film.open('shots'); return; }
    const start = projectDuration(this.store.project);
    this.store.update(p => { mainTrack(p).clips.push(...animaticClips(p, shots, (s, n) => `${tr('Plano {n}', { n })}\n${s.action.slice(0, 160)}`)); });
    this.enter('edit');
    this.player.seek(start);
    this.timeline.fit();
    toast(tr('{n} planos na linha do tempo. Troque cada um pela filmagem quando ela chegar.', { n: shots.length }));
  }

  /** Sem nada escolhido, a área já abre tratando o clipe que está na tela. */
  private pickCurrent(space: 'color' | 'sound' | 'scene') {
    const p = this.store.project;
    const fits = (c: Clip | null | undefined) => {
      if (!c) return false;
      const side = activeSide(c), media = mediaOf(p, side);
      return space === 'sound' ? !!media?.hasAudio : space === 'scene' ? !!side.scene : isPicture(media) || !!side.scene;
    };
    if (fits(findClip(p, this.selected)?.clip)) return;
    const clip = [mainTrack(p), ...p.tracks].map(t => clipAt(t.clips, this.player.time)).find(fits);
    if (clip) this.select(clip.id);
  }

  /** Mesa larga embaixo da visualização: cor ou som. */
  private renderDesk() {
    const desk = $('#desk');
    desk.hidden = this.space !== 'color' && this.space !== 'sound';
    if (desk.hidden) { desk.replaceChildren(); return; }
    if (this.space === 'color') { desk.replaceChildren(...this.inspector.colorDesk()); return; }
    this.mixer.render();
    if (this.mixer.root.parentElement !== desk) desk.replaceChildren(this.mixer.root);
  }

  private applyTuning() {
    const { preview, useProxies } = this.tuning.settings;
    const { previewScale, deepColor } = this.tuning.budget;
    this.renderer.setDeep(deepColor);
    this.player.useProxies = useProxies;
    this.player.setQuality(preview === 'auto' ? null : preview, previewScale);
    this.player.ahead.configure(this.tuning.settings.cache ? frameCacheBytes(this.tuning.budget) : 0, backgroundHands(this.tuning.budget));
    this.lib.proxies.hands = backgroundHands(this.tuning.budget);
    $<HTMLSelectElement>('#quality').value = String(preview);
  }

  private renderSelection() {
    if (this.sound.root.isConnected) this.sound.refresh();
    this.timeline.render();
    this.inspector.render();
    this.renderDesk();
    this.commands.refresh();
    $<HTMLButtonElement>('#export').disabled = !this.hasClips;
  }

  private onFrame() {
    const { project } = this.store;
    $('#corner').textContent = formatTime(this.player.time, this.fps);
    this.showLevel();
    $('#clock').textContent = `${formatTime(this.player.time, this.fps)} / ${formatTime(projectDuration(project), this.fps)}`;
    if (this.shownPlaying !== this.player.playing) { this.shownPlaying = this.player.playing; $('#cmd-play').replaceChildren(icon(this.shownPlaying ? 'pause' : 'play')); }
    this.timeline.tick(this.player.playing);
    this.inspector.onFrame();
    this.scopes.update();
    this.captions.follow();
    if (this.space === 'sound') { this.mixer.onFrame(); this.inspector.rack.spectrum(this.player.playing ? this.player.spectrum() : null); }
  }
  private shownPlaying = false;

  /** Volume do som final ao lado da linha do tempo, de -60 a 0 dB. */
  private showLevel() {
    const peak = this.player.playing ? this.player.meter() : 0, level = clamp(1 + 20 * Math.log10(peak + 1e-9) / 60, 0, 1);
    this.level = Math.max(level, this.player.playing ? this.level - 0.03 : 0);
    $('#levels i').style.transform = `scaleY(${1 - this.level})`;
  }
  private level = 0;

  private select(id: string | null) {
    if (id === this.selected && this.group.size === (id ? 1 : 0)) return;
    this.store.commit();
    this.selected = id;
    this.group = new Set(id ? [id] : []);
    this.renderSelection();
  }

  private selectMany(ids: string[]) {
    this.store.commit();
    this.group = new Set(ids);
    // O principal continua o mesmo enquanto fizer parte do grupo: os ajustes não trocam a cada clipe tocado.
    if (!this.selected || !this.group.has(this.selected)) this.selected = ids[0] ?? null;
    this.renderSelection();
  }

  private async autosave() {
    const { current } = this;
    clearTimeout(this.saving);
    if (!current) return;
    try { await projects.save(current, this.store.project, this.snapshot()); $('#saved').textContent = tr('Salvo'); if (!this.home.visible) this.markOpen(); } catch (e) {
      $('#saved').textContent = tr('Não salvo');
      console.error(e);
      toast(tr('Não foi possível salvar o projeto. Verifique o espaço em disco.'));
    }
  }

  /** Miniatura do que está na tela, para a lista de projetos. */
  private snapshot() {
    if (!this.hasClips || !this.view.width) return '';
    const canvas = h('canvas', { width: Math.round(180 * this.view.width / this.view.height), height: 180 });
    canvas.getContext('2d')!.drawImage(this.view, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  }

  // Projetos guardados

  /** O X da janela: na edição, salva e volta para a tela inicial; nela, deixa o programa fechar. Verdadeiro mantém a janela aberta. */
  private async closing(quitting: boolean): Promise<boolean> {
    const leaves = quitting || this.home.visible;
    // Voltar à tela inicial não atrapalha a fila; fechar o programa, sim.
    if (leaves && this.exports.queue.busy) { this.exports.open(); toast(tr('A exportação ainda está gravando. Espere terminar ou cancele antes de fechar.')); return true; }
    if (quitting || this.home.visible) { this.store.commit(); await this.autosave(); this.closeCleanly(); return false; }
    for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) dialog.close();
    await this.goHome();
    return true;
  }

  private async goHome() {
    this.player.pause();
    this.store.commit();
    await this.autosave();
    this.closeCleanly();
    await this.home.show();
  }

  /** Guarda o que estava aberto e passa para outro projeto. */
  private async switchTo(id: string, project: Project, files?: Map<string, Blob>) {
    this.player.pause();
    this.store.commit();
    await this.autosave();
    this.current = null;
    this.select(null);
    this.lib.close();
    if (files) for (const m of project.media) { const file = files.get(m.id); if (file) await this.lib.adopt(m, file); }
    this.warnMissing(await this.lib.restore(project));
    this.current = id;
    this.store.replace(project);
    this.player.seek(0);
    this.home.hide();
    this.enter(this.space);
    if (this.hasClips) this.timeline.fit();
    this.markOpen();
  }

  /** Deixa anotado que há um projeto aberto. A nota sai ao fechar direito: se ficar, o programa parou no meio. */
  private markOpen() { const { current } = this; if (current) localStorage.setItem(OPEN_NOW, JSON.stringify({ id: current, name: this.store.project.name, at: Date.now() })); }
  private closeCleanly() { localStorage.removeItem(OPEN_NOW); }
  /** O projeto que estava aberto quando o programa parou. */
  private crashed(): { id: string; name: string; at: number } | null {
    try { const v = JSON.parse(localStorage.getItem(OPEN_NOW) ?? 'null') as { id: unknown; name: unknown; at: unknown } | null; return v && typeof v.id === 'string' && typeof v.name === 'string' && typeof v.at === 'number' ? v as { id: string; name: string; at: number } : null; } catch { return null; }
  }

  private openSpace() { this.player.pause(); openSpaceDialog({ save: () => this.autosave(), current: () => this.current, changed: () => { if (this.home.visible) void this.home.render(); } }); }

  /** Volta o projeto a um estado anterior, guardando antes o de agora. */
  private async goBack(id: string, at: number) {
    const old = await versionAt(id, at);
    this.player.pause(); this.store.commit();
    await this.autosave();
    await keepVersion(id, id === this.current ? this.store.project : await projects.load(id), id === this.current ? this.snapshot() : '', 'restore');
    this.current = null;
    await projects.save(id, old, '');
    await this.openSaved(id);
    toast(tr('Projeto de volta àquele momento. O estado de antes ficou nas versões.'));
  }

  private createProject(width: number, height: number) { return this.switchTo(uid(), { ...newProject(), width, height }); }
  private async openSaved(id: string) { if (id === this.current) { this.home.hide(); return; } await this.switchTo(id, await projects.load(id)); }

  private async openLast() {
    try {
      const [last] = await projects.list();
      if (last) { await this.openSaved(last.id); return; }
    } catch (e) {
      console.error(e);
      toast(tr('Não foi possível recuperar o último projeto: {reason}', { reason: messageOf(e) }));
    }
    await this.createProject(1920, 1080);
  }

  private async share(id: string | null) {
    await this.autosave();
    if (!id) return;
    const project = id === this.current ? this.store.project : await projects.load(id);
    const files = new Map<string, Blob>();
    for (const m of project.media) { const file = this.lib.files.get(m.id) ?? await this.lib.stored(m.id); if (file) files.set(m.id, file); }
    openShareDialog(structuredClone(project), files);
  }

  /** Traz uma edição feita em outro programa. Os arquivos achados entram no lugar dos que ela cita. */
  private importEdit() {
    openImportDialog(this.tuning.budget.usableCores, async ({ project, wanted }, files) => {
      const ready = new Map<string, Blob>();
      for (const { media } of wanted) {
        const file = files.get(media.id);
        if (!file) continue;
        try { const { media: real, playable } = await this.lib.prepare(file); fitMedia(project, media.id, real); ready.set(media.id, playable); } catch (e) { console.error(e); toast(`${file.name}: ${messageOf(e)}`); }
      }
      await this.switchTo(uid(), validateProject(project), ready);
    });
  }

  private async openPack(file: File) {
    let pack: Blob | null = file;
    for (let wrong = false; pack === file && await isLocked(file);) {
      const password = await askPassword(wrong);
      if (password === null) return;
      try { pack = await unlock(file, password); } catch (e) { if (!(e instanceof WrongPassword)) throw e; wrong = true; }
    }
    const { project, files } = await readPack(pack);
    await this.switchTo(uid(), project, files);
  }

  private get missing() { return this.store.project.media.filter(m => !this.lib.files.has(m.id)); }
  /** Procura todas as mídias perdidas de uma vez, inclusive em subpastas. */
  private async searchFolder() {
    const shut = this.missing.filter(m => locked.has(m.id));
    if (shut.length) {
      try { await unlockFiles(shut.map(m => m.id)); this.warnMissing(await this.lib.restore(this.store.project)); } catch (e) { console.error(e); toast(messageOf(e)); }
      this.onChange(false);
      return;
    }
    if (!canPickFolder()) { toast(tr('Este navegador não abre pastas. Importe os arquivos para religar.')); return; }
    try {
      const folder = await (window as unknown as { showDirectoryPicker(o: object): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({ id: 'midias', mode: 'read' }), lost = this.missing;
      toast(tr('Procurando {n} mídias…', { n: lost.length }));
      const found = await findMedia(folder, lost, n => toast(tr('Arquivos olhados: {n}', { n })), new AbortController().signal);
      for (const m of lost) { const file = found.get(m.id); if (file) await this.lib.relink(m, file); }
      this.onChange(false);
      const left = this.missing;
      if (left.length) toast(tr('Achadas: {n}. Ainda faltam: {names}.', { n: found.size, names: left.slice(0, 5).map(m => m.name).join(', ') })); else toast(tr('Todas as mídias foram religadas.'));
    } catch (e) { if (!wasCancelled(e)) { console.error(e); toast(messageOf(e)); } }
  }

  private warnMissing(missing: Media[]) {
    if (!missing.length) return;
    const names = missing.slice(0, 3).map(m => m.name).join(', '), more = missing.length - 3;
    toast(more > 0 ? tr('Mídias ausentes: {names} e mais {count}. Importe os arquivos, todos de uma vez, para religar.', { names, count: more }) : tr('Mídias ausentes: {names}. Importe os arquivos para religar.', { names }));
  }

  // Edição

  /** Executa a edição e seleciona o clipe que ela devolver. */
  private editAndSelect(fn: (p: Project) => string | null) {
    const id = this.store.update(fn);
    if (id) this.select(id);
    return id;
  }

  private onSelected(fn: (p: Project, id: string) => unknown) {
    const id = this.selected;
    if (id) this.store.update(p => fn(p, id));
  }

  /** Vídeo, música ou som do banco: entra no projeto como qualquer arquivo da pessoa. */
  private async importSample(id: string): Promise<Media> {
    const file = await fetchSample(id);
    const known = this.store.project.media.find(m => m.name === file.name && m.size === file.size && this.lib.files.has(m.id));
    return known ?? this.lib.import(file);
  }

  private async addSample(id: string) {
    const media = await this.importSample(id);
    if (!this.store.project.media.some(m => m.id === media.id)) this.store.update(p => { p.media.push(media); });
    this.addMedia(media);
  }

  /** Põe a música embaixo de tudo, a partir do cursor, com o crédito que a licença pede guardado nela. */
  private async addSong(song: Song, file: Blob) {
    const name = `${song.a} - ${song.t}`.replace(/[\\/:*?"<>|]/g, '').slice(0, 150), known = this.store.project.media.find(m => m.name === `${name}.mp3` && this.lib.files.has(m.id));
    const media = known ?? { ...await this.lib.import(new File([file], `${name}.mp3`, { type: 'audio/mpeg' })), ...(isFree(song) ? {} : { credit: creditOf(song) }) };
    if (!known) this.store.update(p => { p.media.push(media); });
    this.addMedia(media);
    if (media.credit) toast(tr('Esta música pede crédito. Ao exportar, copie os créditos e cole na descrição do vídeo.'));
  }

  /** Traz um arquivo da biblioteca da pessoa. O arquivo é o mesmo, sem outra cópia no disco. */
  private async addAsset(m: Media, place = true) {
    const known = this.store.project.media.find(x => x.id === m.id && this.lib.files.has(x.id));
    if (!known) {
      const file = await this.lib.stored(m.id);
      if (!file) throw new Error('o arquivo não está mais guardado');
      const media = structuredClone(m);
      await this.lib.adopt(media, file);
      if (!this.store.project.media.some(x => x.id === m.id)) this.store.update(p => { p.media.push(media); });
    }
    if (place) this.addMedia(known ?? m);
  }

  private offerTemplate(id: string) {
    this.player.pause();
    openTemplateDialog(id, this.store.project, this.lib, (t, own) => this.useTemplate(t, own).catch((e: unknown) => { console.error(e); toast(messageOf(e)); }));
  }

  private async useTemplate(t: Template, own: boolean) {
    this.player.pause();
    const pictures = own ? picturesOf(this.store.project, this.lib.files) : [];
    if (!pictures.length) for (const id of t.clips) pictures.push(await this.importSample(id));
    const sounds = new Map<string, Media>();
    for (const id of t.sounds) sounds.set(id, await this.importSample(id));
    const made = buildTemplate(t, pictures, sounds, text => tr(text));
    // As mídias que já estavam no projeto continuam na biblioteca.
    this.store.update(p => { const rest = p.media.filter(m => !made.media.some(x => x.id === m.id)); Object.assign(p, made, { media: [...made.media, ...rest] }); });
    this.select(null);
    this.player.seek(0);
    this.timeline.fit();
  }

  private openSearch() {
    this.player.pause();
    openSearchDialog(this.lib, { project: () => this.store.project, cores: () => this.tuning.budget.usableCores, go: t => this.player.seek(t), place: (m, from, to) => this.placeSpan(m, from, to) });
  }

  /** Um trecho achado na busca entra no fim da trilha que lhe cabe. */
  private placeSpan(m: Media, from: number, to: number) {
    const clip = makeClip(makeSide(m, m.kind === 'image' ? {} : { in: from, duration: Math.max(0.5, Math.min(m.duration, to) - from) }));
    this.editAndSelect(p => {
      const track = m.kind === 'audio' ? p.tracks.find(t => t.kind === 'audio') ?? edit.addTrack(p, 'audio') : mainTrack(p);
      edit.insertClip(p, track.id, clip, m.kind === 'audio' ? this.player.time : Number.MAX_SAFE_INTEGER);
      return clip.id;
    });
  }

  private addMedia(m: Media) {
    if (m.kind === 'model') { this.addModel(m); return; }
    if (m.kind === 'lut') {
      if (!this.selected) { toast(tr('Selecione um clipe para aplicar a LUT.')); return; }
      this.onSelected((p, id) => { 
        const side = activeSide(findClip(p, id)!.clip);
        if (!side.nodes.length) side.nodes.push(makeNode());
        side.nodes[side.nodes.length - 1].lutId = m.id;
      });
      return;
    }
    const isAudio = m.kind === 'audio';
    const clip = makeClip(makeSide(m), { linked: !isAudio });
    this.editAndSelect(p => {
      const track = isAudio ? p.tracks.find(t => t.kind === 'audio') ?? edit.addTrack(p, 'audio') : mainTrack(p);
      edit.insertClip(p, track.id, clip, isAudio ? this.player.time : Number.MAX_SAFE_INTEGER);
      return clip.id;
    });
  }

  private editCut(before: string, after: string) {
    this.player.pause();
    openCutDialog(this.store, before, after, {
      effect: (id, place, cut) => { if (place === 'cut') this.applier.addFlash(id, cut.time, cut.duration); else this.applier.apply('effect', id, { clip: cut[place] }); },
      sound: (id, time) => this.addSound(id, time).catch((e: unknown) => toast(messageOf(e))),
      watch: time => { this.player.seek(Math.max(0, time - 1)); this.player.toggle(); },
    });
  }

  /** Som do banco com o meio dele em `time`, numa trilha de áudio livre naquele trecho. */
  private async addSound(id: string, time: number) {
    const media = await this.importSample(id), start = Math.max(0, time - media.duration / 2);
    this.store.update(p => {
      if (!p.media.some(m => m.id === media.id)) p.media.push(media);
      const free = p.tracks.find(t => t.kind === 'audio' && !t.clips.some(c => c.start < start + media.duration && clipEnd(c) > start));
      edit.insertClip(p, (free ?? edit.addTrack(p, 'audio')).id, makeClip(makeSide(media), { linked: false }), start);
    });
    toast(tr('Som adicionado: {name}.', { name: tr(sampleById(id).label) }));
  }

  private addLayer() {
    this.player.pause();
    openLayerDialog({
      media: this.store.project.media.filter(m => this.lib.files.has(m.id)),
      backdrop: async m => {
        const image = new Image(), canvas = h('canvas', { width: 160, height: 90 }), g = canvas.getContext('2d')!;
        image.src = m.thumb;
        await image.decode();
        g.drawImage(image, 0, 0, 160, 90);
        return backdropOf(g.getImageData(0, 0, 160, 90).data, 160, 90);
      },
      add: (m, over) => this.applier.addLayer(makeSide(m, over)),
      item: (kind, id) => this.applier.apply(kind, id),
      adjust: over => this.addAdjustment(over),
      importFiles: () => this.pickFiles(),
    });
  }

  private addModel(m: Media) {
    const scene = makeScene([makeSolid('model', { media: [m.id], size: 2, motion: 'spin', speed: 0.4 })], { floor: true, light: 'studio' });
    const clip = makeClip(makeSide(null, { scene, duration: 6 }));
    this.editAndSelect(p => {
      const track = p.tracks.find(t => t.kind === 'video') ?? edit.addTrack(p, 'video');
      edit.insertClip(p, track.id, clip, this.player.time);
      return clip.id;
    });
  }

  private autoCaptions() {
    this.player.pause();
    openCaptionDialog(this.store.project, this.lib, this.selected, this.tuning.budget.usableCores, ({ captions, style, place, replace, speech }) => {
      this.store.update(p => {
        if (replace) removeCaptions(p);
        addCaptions(p, captions, style, place);
        p.speech = speech;
      });
      // Quem acabou de criar precisa revisar: a lista abre ao lado do vídeo.
      if (this.space === 'edit') this.library.open('captions');
    }, terms => this.store.update(p => { p.speech = { ...speechOf(p), terms }; }));
  }

  private addTitle() {
    const clip = makeClip(makeSide(null, { text: tr('Seu título') }));
    this.editAndSelect(p => {
      const track = p.tracks.find(t => t.kind === 'video') ?? edit.addTrack(p, 'video');
      edit.insertClip(p, track.id, clip, this.player.time);
      return clip.id;
    });
  }

  /** Camada sem imagem: cor e efeitos dela valem para tudo o que está embaixo. */
  private addAdjustment(over: Partial<Side> = {}) {
    const clip = makeClip(makeSide(null, { adjust: true, duration: 5, ...over }));
    this.editAndSelect(p => {
      const track = p.tracks.find(t => t.kind === 'video') ?? edit.addTrack(p, 'video');
      edit.insertClip(p, track.id, clip, this.player.time);
      return clip.id;
    });
  }

  private copyGrade() {
    const clip = findClip(this.store.project, this.selected)?.clip;
    if (!clip) return;
    this.grade = structuredClone(activeSide(clip).nodes);
    this.commands.refresh();
    toast(tr('Cor copiada.'));
  }

  private pasteGrade(everywhere: boolean) {
    const { grade } = this;
    if (!grade) return;
    this.store.update(p => {
      for (const t of p.tracks) for (const c of t.clips) {
        const side = activeSide(c);
        if (everywhere ? t.kind !== 'audio' && side.mediaId : c.id === this.selected) side.nodes = structuredClone(grade).map(n => ({ ...n, id: uid() }));
      }
    });
  }

  /** Mede as cores que estão na tela agora. */
  private measureColor(): Tones | null {
    const small = new OffscreenCanvas(160, 90), g = small.getContext('2d', { willReadFrequently: true })!;
    if (this.view.width) g.drawImage(this.view, 0, 0, small.width, small.height);
    const tones = tonesOf(g.getImageData(0, 0, small.width, small.height).data);
    if (!tones) toast(tr('Não há imagem no cursor.'));
    return tones;
  }

  private setReference() {
    this.reference = this.measureColor();
    this.commands.refresh();
    if (this.reference) toast(tr('Este quadro agora é a referência de cor.'));
  }

  /** Cria um nó que leva a cor atual até `target`; continua ajustável como qualquer outro. */
  private correctColor(name: string, target: (now: Tones) => Tones) {
    const clip = findClip(this.store.project, this.selected)?.clip;
    if (!clip || !clipAt([clip], this.player.time)) { toast(tr('Coloque o cursor sobre o clipe selecionado.')); return; }
    const now = this.measureColor();
    if (now) this.onSelected((p, id) => { activeSide(findClip(p, id)!.clip).nodes.push(matchNode(now, target(now), tr(name))); });
  }

  private compare() {
    this.renderer.comparing = !this.renderer.comparing;
    $('#stage').classList.toggle('comparing', this.renderer.comparing);
    this.player.refresh();
  }

  private readonly levelsOf = (mediaId: string) => this.lib.levels.get(mediaId);

  private duck() {
    const id = this.selected;
    const times = id && this.store.update(p => duckClip(p, id, this.levelsOf));
    toast(times ? tr('O som baixa {count} vezes. Ajuste pelos keyframes de volume.', { count: times }) : tr('Nenhum outro som toca junto com este clipe.'));
  }

  private levelAll() { toast(tr('Clipes nivelados: {count}.', { count: this.store.update(p => levelClips(p, this.levelsOf)) })); }

  private split() {
    const { time } = this.player;
    const p = this.store.project;
    const chosen = findClip(p, this.selected)?.clip;
    const tracks = [mainTrack(p), ...p.tracks];
    const target = (chosen && clipAt([chosen], time)) ?? tracks.map(t => clipAt(t.clips, time)).find(Boolean);
    if (!target || !this.editAndSelect(q => edit.splitClip(q, target.id, time))) toast(tr('Coloque o cursor no meio de um clipe para cortar.'));
  }

  private flip() {
    this.onSelected(edit.flipClip);
    if (this.selected) this.timeline.animateFlip(this.selected);
  }

  private selectedLevels() {
    const clip = findClip(this.store.project, this.selected)?.clip;
    const media = clip && mediaOf(this.store.project, activeSide(clip));
    return media && isTimed(media) ? this.lib.levels.get(media.id) : undefined;
  }

  private removeSilence() {
    const levels = this.selectedLevels();
    const id = this.selected;
    if (!levels || !id) return;
    const removed = this.store.update(p => edit.removeRanges(p, id, findSilences(levels)));
    toast(removed ? tr('Silêncios removidos: {count}.', { count: removed }) : tr('Nenhum silêncio longo neste clipe.'));
  }

  private toggleMarker() {
    const t = this.player.time;
    this.store.update(p => {
      const kept = p.markers.filter(m => Math.abs(m - t) > 0.5 / p.fps);
      p.markers = kept.length < p.markers.length ? kept : [...kept, t].sort((a, b) => a - b);
    });
  }

  private step(frames: number) { this.player.pause(); this.player.seek(this.player.time + frames / this.fps); }

  // Arquivos

  /** Escolhe arquivos. Para usar os originais sem copiar, é preciso guardar de onde cada um veio. */
  private pickFiles() {
    if (!usesOriginals() || !canUseOriginals()) { $('#file').click(); return; }
    const pick = (window as unknown as { showOpenFilePicker(o: object): Promise<FileSystemFileHandle[]> }).showOpenFilePicker({ multiple: true, id: 'importar' });
    void pick.then(async list => this.importFiles(await Promise.all(list.map(fromHandle)))).catch((e: unknown) => { if (!wasCancelled(e)) { console.error(e); toast(messageOf(e)); } });
  }

  private async importFiles(files: File[]) {
    await this.ready;
    const attempt = async (file: File, bring: (f: File) => Promise<void>) => {
      try { await bring(file); } catch (e) {
        console.error(e);
        toast(tr('Não foi possível abrir {name}: {reason}', { name: file.name, reason: messageOf(e) }));
      }
    };
    const lost = files.filter(f => this.lostOf(f)?.size);
    if (lost.length) {
      // Religar um filme inteiro: várias de uma vez, com a tela atualizada só no fim.
      const queue = [...lost];
      await Promise.all(Array.from({ length: RELINK_AT_ONCE }, async () => {
        for (let file = queue.shift(); file; file = queue.shift()) await attempt(file, async f => { const media = this.lostOf(f); if (media) await this.lib.relink(media, f); });
      }));
      this.onChange(false);
      const left = this.store.project.media.filter(m => !this.lib.files.has(m.id));
      if (left.length) this.warnMissing(left); else toast(tr('Todas as mídias foram religadas.'));
    }
    for (const file of files) if (!lost.includes(file)) await attempt(file, f => this.importFile(f));
  }

  /** Mídia do projeto que está sem arquivo e corresponde a este. */
  private lostOf(file: File) { return this.store.project.media.find(m => !this.lib.files.has(m.id) && m.name === file.name && (m.size === file.size || !m.size)); }

  private openPlugins() { openPluginDialog(() => { this.library.render(); this.player.refresh(); }, tool => { this.player.pause(); openToolDialog(tool, this.store); }); }

  private async importFile(file: File) {
    if (/\.flipcut$/i.test(file.name)) return this.openProject(file);
    if (PACK_FILE.test(file.name)) return this.openPack(file);
    if (!this.current) await this.createProject(1920, 1080);
    if (/\.(srt|vtt)$/i.test(file.name)) {
      const captions = parseCaptions(await file.text());
      this.store.update(p => addCaptions(p, captions));
      return;
    }
    if (TOOL_FILE.test(file.name)) return installToolFile(file);
    if (PLUGIN_FILES.test(file.name)) { const type = await installFile(file); this.library.render(); toast(tr('Plugin instalado: {name}.', { name: type.label })); return; }
    const lost = this.lostOf(file);
    if (lost) {
      // Veio de outro editor, que não dizia o tamanho: agora dá para completar.
      const { media: real, playable } = await this.lib.prepare(file);
      this.store.update(p => fitMedia(p, lost.id, real));
      await this.lib.adopt(this.store.project.media.find(m => m.id === lost.id)!, playable);
      this.onChange(false);
      return;
    }
    for (const m of this.store.project.media) {
      const same = m.size === file.size ? this.lib.files.get(m.id) : undefined;
      if (same && await sameFile(same, file)) { toast(tr('{name} já está no projeto, como {other}.', { name: file.name, other: m.name })); return; }
    }
    const media = await this.lib.import(file);
    this.store.update(p => { p.media.push(media); });
  }

  private async openProject(file: File) {
    if (file.size > PROJECT_LIMIT) throw new Error('arquivo de projeto grande demais');
    const project = parseProject(await file.text());
    await this.switchTo(uid(), asNew(project));
  }

  private saveProjectFile() {
    const { project } = this.store;
    download(new Blob([JSON.stringify(project)], { type: 'application/json' }), `${safeFileName(tr(project.name))}.flipcut`);
  }

  private exportCaptions(kind: CaptionFile) {
    const { project } = this.store;
    download(new Blob([captionFile(project, kind)], { type: 'text/plain' }), `${safeFileName(tr(project.name))}.${kind}`);
  }

  private export(both = false) {
    this.player.pause();
    this.store.commit();
    openExportDialog(structuredClone(this.store.project), this.lib, this.exports, this.tuning.machine.gpu, this.excerpts(), both);
  }

  /** Trechos que fazem sentido exportar sozinhos: o que está selecionado, entre marcadores e do cursor em diante. */
  private excerpts(): Excerpt[] {
    const { project } = this.store, end = projectDuration(project), { time } = this.player, found: Excerpt[] = [];
    const clips = project.tracks.flatMap(t => t.clips).filter(c => this.group.has(c.id));
    if (clips.length) found.push({ label: 'Clipes selecionados', from: Math.min(...clips.map(c => c.start)), to: Math.max(...clips.map(clipEnd)) });
    if (project.markers.length) {
      const stops = [0, ...project.markers, end].sort((a, b) => a - b), next = stops.findIndex(s => s > time + 1e-3);
      if (next > 0) found.push({ label: 'Entre os marcadores em volta do cursor', from: stops[next - 1], to: stops[next] });
    }
    if (time > 0) found.push({ label: 'Do cursor até o fim', from: time, to: end });
    return found.filter(e => e.to - e.from > 0.05 && e.to - e.from < end - 0.01);
  }

  // Comandos e controles

  private commandList(): Command[] {
    const selected = () => this.selected !== null;
    const hasClips = () => this.hasClips;
    return [
      { id: 'play', label: 'Reproduzir ou pausar', icon: 'play', keys: ['space'], enabled: hasClips, run: () => this.player.toggle() },
      { id: 'workshop', label: 'Abrir a bancada 3D', icon: 'cube', enabled: () => { const f = findClip(this.store.project, this.selected); return !!f && !!activeSide(f.clip).scene; }, run: () => void this.inspector.openWorkshop() },
      { id: 'forward', label: 'Avançar (repita para acelerar)', keys: ['l'], enabled: hasClips, run: () => this.player.shuttle(1) },
      { id: 'back', label: 'Voltar (repita para acelerar)', keys: ['j'], enabled: hasClips, run: () => this.player.shuttle(-1) },
      { id: 'stop', label: 'Parar', keys: ['k'], run: () => this.player.pause() },
      { id: 'start', label: 'Ir para o início', icon: 'start', keys: MAC ? ['mod+arrowleft', 'home'] : ['home'], run: () => this.player.seek(0) },
      { id: 'end', label: 'Ir para o fim', icon: 'end', keys: MAC ? ['mod+arrowright', 'end'] : ['end'], run: () => this.player.seek(Infinity) },
      { id: 'prev', label: 'Quadro anterior', keys: ['arrowleft'], run: () => this.step(-1) },
      { id: 'next', label: 'Próximo quadro', keys: ['arrowright'], run: () => this.step(1) },
      { id: 'prev10', label: 'Voltar 10 quadros', keys: ['shift+arrowleft'], run: () => this.step(-10) },
      { id: 'next10', label: 'Avançar 10 quadros', keys: ['shift+arrowright'], run: () => this.step(10) },
      { id: 'flip', label: 'Virar para o outro lado', icon: 'flip', keys: ['f'], enabled: selected, run: () => this.flip() },
      { id: 'split', label: 'Cortar no cursor', icon: 'split', keys: ['s'], enabled: hasClips, run: () => this.split() },
      { id: 'delete', label: 'Apagar clipe', icon: 'trash', keys: MAC ? ['backspace', 'delete'] : ['delete', 'backspace'], enabled: selected, run: () => { const { group } = this; if (group.size) this.store.update(p => edit.removeClips(p, group)); } },
      { id: 'duplicate', label: 'Duplicar clipe', icon: 'copy', keys: ['mod+d'], enabled: selected,
        run: () => { const { group } = this; if (group.size) this.selectMany(this.store.update(p => edit.duplicateClips(p, group))); } },
      { id: 'select-all', label: 'Selecionar tudo', keys: ['mod+a'], run: () => this.selectMany(this.store.project.tracks.flatMap(t => t.clips.map(c => c.id))) },
      { id: 'silence', label: 'Remover silêncios', icon: 'silence', enabled: () => !!this.selectedLevels(), run: () => this.removeSilence() },
      { id: 'detach', label: 'Separar o som do vídeo', icon: 'detach', enabled: () => !!this.selectedLevels(),
        run: () => this.onSelected(edit.detachAudio) },
      { id: 'marker', label: 'Pôr ou tirar marcador', icon: 'marker', keys: ['m'], enabled: hasClips, run: () => this.toggleMarker() },
      { id: 'captions', label: 'Legendas automáticas', icon: 'captions', enabled: () => this.hasClips, run: () => this.autoCaptions() },
      { id: 'title', label: 'Título', icon: 'text', keys: ['t'], run: () => this.addTitle() },
      { id: 'adjustment', label: 'Camada de ajuste', icon: 'layer', keys: ['shift+t'], run: () => this.addAdjustment() },
      { id: 'track', label: 'Seguir e estabilizar', icon: 'aim', run: () => this.selected ? openTrackDialog(this.store, this.lib, this.selected, this.player.time) : toast(tr('Selecione um clipe de vídeo.')) },
      { id: 'layer', label: 'Camada por cima', icon: 'stack', keys: ['shift+l'], run: () => this.addLayer() },
      { id: 'layout', label: 'Arrumar a tela', icon: 'layout', run: () => this.workspace.openMenu($('#cmd-layout')) },
      { id: 'fullscreen', label: 'Visualização em tela cheia', icon: 'full', keys: ['shift+f'], run: () => void this.workspace.fullscreen() },
      { id: 'hide-library', label: 'Mostrar ou esconder a biblioteca', run: () => this.workspace.toggle('library') },
      { id: 'hide-inspector', label: 'Mostrar ou esconder os ajustes', run: () => this.workspace.toggle('inspector') },
      { id: 'hide-timeline', label: 'Mostrar ou esconder a linha do tempo', run: () => this.workspace.toggle('timeline') },
      { id: 'duck', label: 'Baixar o som durante a fala', enabled: () => !!this.selectedLevels(), run: () => this.duck() },
      { id: 'level', label: 'Nivelar o volume de todos os clipes', enabled: () => this.hasClips, run: () => this.levelAll() },
      { id: 'balance', label: 'Equilibrar a cor automaticamente', enabled: selected, run: () => this.correctColor('Equilíbrio automático', balancedTones) },
      { id: 'reference', label: 'Usar este quadro como referência de cor', enabled: () => this.hasClips, run: () => this.setReference() },
      { id: 'match', label: 'Igualar a cor à referência', enabled: () => selected() && !!this.reference, run: () => this.correctColor('Cor igualada', () => this.reference!) },
      { id: 'compare', label: 'Comparar com a imagem sem tratamento', icon: 'compare', keys: ['c'], enabled: () => this.hasClips, run: () => this.compare() },
      { id: 'copy-grade', label: 'Copiar a cor do clipe', keys: ['mod+shift+c'], enabled: selected, run: () => this.copyGrade() },
      { id: 'paste-grade', label: 'Colar a cor no clipe', keys: ['mod+shift+v'], enabled: () => selected() && !!this.grade, run: () => this.pasteGrade(false) },
      { id: 'paste-grade-all', label: 'Colar a cor em todos os clipes', enabled: () => !!this.grade, run: () => this.pasteGrade(true) },
      ...(Object.keys(SPACES) as Space[]).map(id => ({ id: `space-${id}`, label: SPACES[id].label, icon: SPACES[id].icon, keys: [SPACES[id].key], run: () => this.enter(id) })),
      { id: 'plugins', label: 'Plugins', icon: 'plug', run: () => this.openPlugins() },
      { id: 'results', label: 'Resultados dos vídeos', icon: 'points', run: () => void openResultsDialog() },
      { id: 'fit', label: 'Ver o projeto inteiro', keys: ['shift+z'], enabled: hasClips, run: () => this.timeline.fit() },
      { id: 'performance', label: 'Desempenho', icon: 'speed', run: () => openPerformanceDialog(this.tuning, this.lib, this.store.project) },
      { id: 'proxy', label: 'Usar ou não as cópias leves', run: () => this.tuning.set({ useProxies: !this.tuning.settings.useProxies }) },
      { id: 'import', label: 'Importar', icon: 'folder', keys: ['mod+i'], run: () => this.pickFiles() },
      { id: 'search', label: 'Buscar no projeto', icon: 'search', keys: ['mod+f'], enabled: () => this.store.project.media.length > 0, run: () => this.openSearch() },
      { id: 'continuity', label: 'Conferir continuidade', icon: 'compare', enabled: () => mainTrack(this.store.project).clips.length > 1, run: () => { this.player.pause(); openContinuityDialog(this.lib, { project: () => this.store.project, cores: () => this.tuning.budget.usableCores, go: t => this.player.seek(t), allow: (key, on) => this.store.update(p => { p.onPurpose = [...(p.onPurpose ?? []).filter(k => k !== key), ...on ? [key] : []]; }) }); } },
      { id: 'space', label: 'Espaço e segurança', icon: 'disk', run: () => this.openSpace() },
      { id: 'versions', label: 'Versões anteriores', icon: 'undo', enabled: () => !!this.current, run: () => { const { current } = this; if (current) void this.autosave().then(() => openVersionsDialog(current, tr(this.store.project.name), at => this.goBack(current, at))); } },
      { id: 'find-media', label: 'Procurar mídias numa pasta', icon: 'folder', enabled: () => this.missing.length > 0, run: () => void this.searchFolder() },
      { id: 'cloud', label: 'Trazer da nuvem', icon: 'cloud', run: () => openCloudDialog(files => this.importFiles(files)).catch((e: unknown) => toast(messageOf(e))) },
      { id: 'credits', label: 'Copiar créditos das músicas', enabled: () => creditsOf(this.store.project).length > 0, run: () => copyCredits(this.store.project) },
      { id: 'update', label: 'Procurar atualizações', run: () => this.updateBar.lookNow() },
      { id: 'video-track', label: 'Nova trilha de vídeo', icon: 'plus', run: () => this.store.update(p => { edit.addTrack(p, 'video'); }) },
      { id: 'audio-track', label: 'Nova trilha de áudio', icon: 'plus', run: () => this.store.update(p => { edit.addTrack(p, 'audio'); }) },
      { id: 'undo', label: 'Desfazer', icon: 'undo', keys: ['mod+z'], enabled: () => this.store.canUndo, run: () => this.store.undo() },
      { id: 'redo', label: 'Refazer', icon: 'redo', keys: ['mod+shift+z', 'mod+y'], enabled: () => this.store.canRedo, run: () => this.store.redo() },
      { id: 'home', label: 'Meus projetos', icon: 'home', run: () => this.goHome() },
      { id: 'new', label: 'Projeto novo', icon: 'file', run: () => this.createProject(this.store.project.width, this.store.project.height) },
      { id: 'import-edit', label: 'Trazer uma edição pronta', icon: 'film', run: () => this.importEdit() },
      { id: 'share', label: 'Compartilhar projeto', icon: 'share', run: () => this.share(this.current).catch((e: unknown) => toast(messageOf(e))) },
      { id: 'save', label: 'Salvar arquivo do projeto', icon: 'save', keys: ['mod+s'], run: () => this.saveProjectFile() },
      ...([['srt', 'Exportar legendas (.srt)'], ['vtt', 'Exportar legendas (.vtt)'], ['ass', 'Exportar legendas (.ass)']] as const).map(([kind, label]) => ({ id: kind, label, enabled: () => captionsOf(this.store.project).length > 0, run: () => this.exportCaptions(kind) })),
      { id: 'shorts', label: 'Montar um Short', icon: 'phone', run: () => { this.enter('edit'); this.library.open('shorts'); } },
      { id: 'batch', label: 'Entrada e lote', icon: 'folder', run: () => { this.player.pause(); this.batch.open(); } },
      { id: 'phone-sound', label: 'Som pronto para celular', icon: 'silence', run: () => { this.enter('edit'); this.library.open('audio'); } },
      { id: 'repeat', label: 'Repetir ao chegar no fim', run: () => { this.player.repeat = !this.player.repeat; this.shorts.refresh(); toast(tr(this.player.repeat ? 'Repetição ligada.' : 'Repetição desligada.')); } },
      { id: 'review-captions', label: 'Revisar legendas', icon: 'captions', run: () => { this.enter('edit'); this.library.open('captions'); } },
      { id: 'edl', label: 'Exportar lista de cortes (.edl)', enabled: hasClips, run: () => download(new Blob([toEdl(this.store.project)], { type: 'text/plain' }), `${safeFileName(tr(this.store.project.name))}.edl`) },
      { id: 'export', label: 'Exportar vídeo', keys: ['mod+e'], enabled: hasClips, run: () => this.export() },
      { id: 'palette', label: 'Buscar comando', keys: ['mod+k'], run: () => openPalette(this.commands.all.filter(c => c.id !== 'palette')) },
    ];
  }

  private mountControls() {
    const { commands } = this;
    this.exports.mount();
    announce(this.exports);
    commands.mount($('#history'), ['undo', 'redo']);
    commands.mount($('#files'), ['share', 'save', 'performance', 'layout']);
    commands.mount($('#library-tools'), ['import', 'cloud', 'layer', 'title', 'captions'], true);
    commands.mount($('#play-tools'), ['start', 'play', 'end', 'compare']);
    commands.mount($('#edit-tools'), ['flip', 'split', 'duplicate', 'delete', 'detach', 'silence', 'marker']);
    commands.mount($('#view-tools'), ['fullscreen']);
    commands.mount($('#track-tools'), ['layer', 'video-track', 'audio-track'], true);
    $('#cmd-flip').append(h('b', { 'data-t': '' }, 'Virar'));
    $('#cmd-flip').className = 'flip';
    $('#go-home').onclick = () => void this.goHome();
    $('#search').onclick = () => commands.get('palette').run();
    $('#export').onclick = () => this.export();
    $('#stage .strip-head .group').append(this.guides.select);
    this.mountFields();
    this.mountFileDrop();
    this.freeKeyboard();
  }

  /** Troca o idioma na hora, sem recarregar nem perder o que está aberto. */
  private mountLanguage() {
    const select = $<HTMLSelectElement>('#language');
    select.replaceChildren(...Object.entries(LOCALES).map(([id, name]) => h('option', { value: id, selected: id === locale() }, name)));
    select.onchange = () => this.changeLanguage(select.value as Locale);
    this.commands.translate();
    setLocale(locale()); // inclui os botões que acabaram de ser criados
  }

  private changeLanguage(to: Locale) {
    setLocale(to);
    $<HTMLSelectElement>('#language').value = to;
    this.commands.translate();
    this.timeline.forget();
    this.enter(this.space);
    this.onChange(false);
  }

  private mountFields() {
    const onChange = (id: string, fn: (value: string) => void) => {
      const el = $<HTMLInputElement>(id);
      el.onchange = () => fn(el.value);
    };
    onChange('#name', v => this.store.update(p => { p.name = v.trim() || p.name; }));
    onChange('#format', v => this.store.update(p => { [p.width, p.height] = v.split('x').map(Number); }));
    onChange('#fps', v => this.store.update(p => { p.fps = Number(v); }));
    onChange('#quality', v => void this.tuning.set({ preview: v === 'auto' ? 'auto' : Number(v) }));
    const zoom = $<HTMLInputElement>('#zoom');
    zoom.oninput = () => this.timeline.setZoom(4 * 150 ** (+zoom.value / 100));
  }

  /** Clicar na linha do tempo ou no vídeo solta o campo de texto: senão Delete e os atalhos cairiam nele. */
  private freeKeyboard() {
    addEventListener('pointerdown', e => {
      const { activeElement: field } = document, target = e.target as Element;
      if ((field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && target.closest('#timeline, #view') && !target.closest('input, textarea, select')) field.blur();
    }, true);
    $('#name').addEventListener('keydown', e => { if (e.key === 'Enter') (e.target as HTMLElement).blur(); });
  }

  private mountFileDrop() {
    const input = $<HTMLInputElement>('#file');
    input.onchange = () => { void this.importFiles([...input.files!]); input.value = ''; };
    addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
    addEventListener('drop', e => {
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault();
      const files = [...e.dataTransfer.files], items = usesOriginals() ? [...e.dataTransfer.items].filter(i => i.kind === 'file') : [];
      // Precisa ser pedido agora: depois deste evento o navegador esquece de onde veio.
      const handles = items.map(i => (i as unknown as { getAsFileSystemHandle?(): Promise<FileSystemHandle | null> }).getAsFileSystemHandle?.() ?? null);
      void Promise.all(handles.map(async (x, i) => { const handle = await x?.catch?.(() => null); return handle?.kind === 'file' ? fromHandle(handle as FileSystemFileHandle) : files[i]; })).then(from => this.importFiles(from.length === files.length ? from : files));
    });
  }
}

/** Assíncrona para que falhas ao montar o app também cheguem a quem chamou. */
export const startApp = async () => new App().start();
