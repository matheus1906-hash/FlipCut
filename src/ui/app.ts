import { addCaptions, captionsOf, removeCaptions, parseCaptions, toSrt } from '../core/captions';
import * as edit from '../core/edit';
import { activeSide, clipAt, findClip, isTimed, mainTrack, makeClip, makeNode, makeSide, mediaOf, newProject, projectDuration, uid } from '../core/project';
import { balancedTones, matchNode, tonesOf, type Tones } from '../core/match';
import { duckClip, levelClips } from '../core/mix';
import { findSilences } from '../core/silence';
import { Store } from '../core/store';
import type { ColorNode, Media, Project } from '../core/types';
import { parseProject, validateProject } from '../core/validate';
import { Library } from '../engine/library';
import { Tuning } from '../engine/machine';
import { Player } from '../engine/player';
import { isHeavy } from '../engine/proxies';
import { Renderer } from '../engine/renderer';
import * as storage from '../engine/storage';
import { LOCALES, locale, preferredLocale, setLocale, tr, type Locale } from '../i18n';
import { Commands, openPalette, type Command } from './commands';
import { $, download, formatTime, h, messageOf, safeFileName, toast, trackPointer } from './dom';
import { openCaptionDialog } from './caption-dialog';
import { openExportDialog } from './export-dialog';
import { icon } from './icons';
import { Inspector } from './inspector';
import { renderMediaPanel } from './media-panel';
import { openPerformanceDialog } from './performance-dialog';
import { Scopes } from './scopes';
import { Timeline } from './timeline';

const SAVE_DELAY = 400;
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
  private saving = 0;
  private grade: ColorNode[] | null = null;
  private reference: Tones | null = null;
  private timeline = new Timeline(this.store, this.lib, {
    time: () => this.player.time,
    seek: t => this.player.seek(Math.round(t * this.fps) / this.fps),
    select: id => this.select(id),
    selected: () => this.selected,
  });
  private inspector = new Inspector(this.store, this.scopes, this.renderer, () => this.selected, () => this.player.time, () => this.flip(), () => this.player.refresh());
  private commands = new Commands(this.commandList());

  async start() {
    setLocale(preferredLocale());
    this.mountControls();
    this.mountLanguage();
    this.tuning.onChange(() => this.applyTuning());
    this.lib.onVideo = (m, file) => {
      const { proxies, proxySize } = this.tuning.settings;
      if (proxies === 'auto' && this.tuning.budget.proxies && isHeavy(m)) this.lib.proxies.create(m, file, proxySize);
    };
    this.lib.proxies.onChange = () => { this.renderMedia(); this.player.refresh(); };
    await this.tuning.load().catch(e => console.error('Preferências não carregadas', e));
    this.store.onChange(live => this.onChange(live));
    this.player.onFrame = () => this.onFrame();
    this.lib.onLevels = () => { this.timeline.render(); this.commands.refresh(); };
    await this.restore();
  }

  private get fps() { return this.store.project.fps; }
  private get hasClips() { return projectDuration(this.store.project) > 0; }

  // Estado e tela

  private onChange(live: boolean) {
    if (live) { this.player.refresh(); return; }
    const p = this.store.project;
    if (!findClip(p, this.selected)) this.selected = null;
    this.renderSelection();
    this.renderMedia();
    $<HTMLInputElement>('#name').value = tr(p.name);
    $<HTMLSelectElement>('#format').value = `${p.width}x${p.height}`;
    $<HTMLSelectElement>('#fps').value = String(p.fps);
    this.player.seek(this.player.time);
    clearTimeout(this.saving);
    this.saving = window.setTimeout(() => this.autosave(), SAVE_DELAY);
  }

  private renderMedia() { renderMediaPanel(this.store.project, this.lib, m => this.addMedia(m)); }

  private applyTuning() {
    const { preview, useProxies } = this.tuning.settings;
    const { previewScale, deepColor } = this.tuning.budget;
    this.renderer.setDeep(deepColor);
    this.player.useProxies = useProxies;
    this.player.setQuality(preview === 'auto' ? null : preview, previewScale);
    $<HTMLSelectElement>('#quality').value = String(preview);
  }

  private renderSelection() {
    this.timeline.render();
    this.inspector.render();
    this.commands.refresh();
    $<HTMLButtonElement>('#export').disabled = !this.hasClips;
  }

  private onFrame() {
    const { project } = this.store;
    $('#clock').textContent = `${formatTime(this.player.time, this.fps)} / ${formatTime(projectDuration(project), this.fps)}`;
    $('#cmd-play').replaceChildren(icon(this.player.playing ? 'pause' : 'play'));
    this.timeline.tick(this.player.playing);
    this.inspector.onFrame();
    this.scopes.update();
  }

  private select(id: string | null) {
    if (id === this.selected) return;
    this.store.commit();
    this.selected = id;
    this.renderSelection();
  }

  private autosave() {
    storage.put('state', 'project', this.store.project).catch(e => {
      console.error(e);
      toast(tr('Não foi possível salvar o projeto. Verifique o espaço em disco.'));
    });
  }

  private async restore() {
    let project = newProject();
    try {
      const saved = await storage.get<unknown>('state', 'project');
      if (saved) project = validateProject(saved);
      this.warnMissing(await this.lib.restore(project));
    } catch (e) {
      console.error(e);
      toast(tr('Não foi possível recuperar o último projeto: {reason}', { reason: messageOf(e) }));
    }
    this.store.replace(project);
  }

  private warnMissing(missing: Media[]) {
    if (missing.length) toast(tr('Mídias ausentes: {names}. Importe os arquivos para religar.', { names: missing.map(m => m.name).join(', ') }));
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

  private addMedia(m: Media) {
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

  private autoCaptions() {
    this.player.pause();
    openCaptionDialog(this.store.project, this.lib, this.selected, this.tuning.budget.usableCores, ({ captions, style, replace }) =>
      this.store.update(p => {
        if (replace) removeCaptions(p);
        addCaptions(p, captions, style);
      }));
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
  private addAdjustment() {
    const clip = makeClip(makeSide(null, { adjust: true, duration: 5 }));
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

  private async importFiles(files: File[]) {
    for (const file of files) {
      try { await this.importFile(file); } catch (e) {
        console.error(e);
        toast(tr('Não foi possível abrir {name}: {reason}', { name: file.name, reason: messageOf(e) }));
      }
    }
  }

  private async importFile(file: File) {
    if (/\.flipcut$/i.test(file.name)) return this.openProject(file);
    if (/\.(srt|vtt)$/i.test(file.name)) {
      const captions = parseCaptions(await file.text());
      this.store.update(p => addCaptions(p, captions));
      return;
    }
    const lost = this.store.project.media.find(m => !this.lib.files.has(m.id) && m.name === file.name && m.size === file.size);
    if (lost) {
      await this.lib.adopt(lost, file);
      this.onChange(false);
      return;
    }
    const media = await this.lib.import(file);
    this.store.update(p => { p.media.push(media); });
  }

  private async openProject(file: File) {
    if (file.size > PROJECT_LIMIT) throw new Error('arquivo de projeto grande demais');
    const project = parseProject(await file.text());
    if (this.hasClips && !confirm(tr('Abrir "{name}"? O projeto atual será substituído. Salve-o antes se quiser guardá-lo.', { name: project.name }))) return;
    this.player.pause();
    this.warnMissing(await this.lib.restore(project));
    this.store.replace(project);
  }

  private saveProjectFile() {
    const { project } = this.store;
    download(new Blob([JSON.stringify(project)], { type: 'application/json' }), `${safeFileName(tr(project.name))}.flipcut`);
  }

  private exportCaptions() {
    const { project } = this.store;
    download(new Blob([toSrt(captionsOf(project))], { type: 'text/plain' }), `${safeFileName(tr(project.name))}.srt`);
  }

  private async newProject() {
    if (!confirm(tr('Começar um projeto novo? O atual e as cópias das mídias serão apagados do FlipCut. Seus arquivos originais não mudam.'))) return;
    this.player.pause();
    this.store.replace(newProject());
    await this.lib.clear();
  }

  private export() {
    this.player.pause();
    this.store.commit();
    openExportDialog(structuredClone(this.store.project), this.lib, this.tuning.budget);
  }

  // Comandos e controles

  private commandList(): Command[] {
    const selected = () => this.selected !== null;
    const hasClips = () => this.hasClips;
    return [
      { id: 'play', label: 'Reproduzir ou pausar', icon: 'play', keys: ['space'], enabled: hasClips, run: () => this.player.toggle() },
      { id: 'forward', label: 'Avançar (repita para acelerar)', keys: ['l'], enabled: hasClips, run: () => this.player.shuttle(1) },
      { id: 'back', label: 'Voltar (repita para acelerar)', keys: ['j'], enabled: hasClips, run: () => this.player.shuttle(-1) },
      { id: 'stop', label: 'Parar', keys: ['k'], run: () => this.player.pause() },
      { id: 'start', label: 'Ir para o início', icon: 'start', keys: ['home'], run: () => this.player.seek(0) },
      { id: 'end', label: 'Ir para o fim', icon: 'end', keys: ['end'], run: () => this.player.seek(Infinity) },
      { id: 'prev', label: 'Quadro anterior', keys: ['arrowleft'], run: () => this.step(-1) },
      { id: 'next', label: 'Próximo quadro', keys: ['arrowright'], run: () => this.step(1) },
      { id: 'prev10', label: 'Voltar 10 quadros', keys: ['shift+arrowleft'], run: () => this.step(-10) },
      { id: 'next10', label: 'Avançar 10 quadros', keys: ['shift+arrowright'], run: () => this.step(10) },
      { id: 'flip', label: 'Virar para o outro lado', icon: 'flip', keys: ['f'], enabled: selected, run: () => this.flip() },
      { id: 'split', label: 'Cortar no cursor', icon: 'split', keys: ['s'], enabled: hasClips, run: () => this.split() },
      { id: 'delete', label: 'Apagar clipe', icon: 'trash', keys: ['delete', 'backspace'], enabled: selected, run: () => this.onSelected(edit.removeClip) },
      { id: 'duplicate', label: 'Duplicar clipe', icon: 'copy', keys: ['mod+d'], enabled: selected,
        run: () => { const id = this.selected; if (id) this.editAndSelect(p => edit.duplicateClip(p, id)); } },
      { id: 'silence', label: 'Remover silêncios', icon: 'silence', enabled: () => !!this.selectedLevels(), run: () => this.removeSilence() },
      { id: 'detach', label: 'Separar o som do vídeo', icon: 'detach', enabled: () => !!this.selectedLevels(),
        run: () => this.onSelected(edit.detachAudio) },
      { id: 'marker', label: 'Pôr ou tirar marcador', icon: 'marker', keys: ['m'], enabled: hasClips, run: () => this.toggleMarker() },
      { id: 'captions', label: 'Legendas automáticas', icon: 'captions', enabled: () => this.hasClips, run: () => this.autoCaptions() },
      { id: 'title', label: 'Título', icon: 'text', keys: ['t'], run: () => this.addTitle() },
      { id: 'adjustment', label: 'Camada de ajuste', icon: 'layer', keys: ['shift+t'], run: () => this.addAdjustment() },
      { id: 'duck', label: 'Baixar o som durante a fala', enabled: () => !!this.selectedLevels(), run: () => this.duck() },
      { id: 'level', label: 'Nivelar o volume de todos os clipes', enabled: () => this.hasClips, run: () => this.levelAll() },
      { id: 'balance', label: 'Equilibrar a cor automaticamente', enabled: selected, run: () => this.correctColor('Equilíbrio automático', balancedTones) },
      { id: 'reference', label: 'Usar este quadro como referência de cor', enabled: () => this.hasClips, run: () => this.setReference() },
      { id: 'match', label: 'Igualar a cor à referência', enabled: () => selected() && !!this.reference, run: () => this.correctColor('Cor igualada', () => this.reference!) },
      { id: 'compare', label: 'Comparar com a imagem sem tratamento', icon: 'compare', keys: ['c'], enabled: () => this.hasClips, run: () => this.compare() },
      { id: 'copy-grade', label: 'Copiar a cor do clipe', keys: ['mod+shift+c'], enabled: selected, run: () => this.copyGrade() },
      { id: 'paste-grade', label: 'Colar a cor no clipe', keys: ['mod+shift+v'], enabled: () => selected() && !!this.grade, run: () => this.pasteGrade(false) },
      { id: 'paste-grade-all', label: 'Colar a cor em todos os clipes', enabled: () => !!this.grade, run: () => this.pasteGrade(true) },
      { id: 'performance', label: 'Desempenho', icon: 'speed', run: () => openPerformanceDialog(this.tuning, this.lib, this.store.project) },
      { id: 'proxy', label: 'Usar ou não as cópias leves', run: () => this.tuning.set({ useProxies: !this.tuning.settings.useProxies }) },
      { id: 'import', label: 'Importar', icon: 'folder', keys: ['mod+i'], run: () => $('#file').click() },
      { id: 'video-track', label: 'Nova trilha de vídeo', icon: 'plus', run: () => this.store.update(p => { edit.addTrack(p, 'video'); }) },
      { id: 'audio-track', label: 'Nova trilha de áudio', icon: 'plus', run: () => this.store.update(p => { edit.addTrack(p, 'audio'); }) },
      { id: 'undo', label: 'Desfazer', icon: 'undo', keys: ['mod+z'], enabled: () => this.store.canUndo, run: () => this.store.undo() },
      { id: 'redo', label: 'Refazer', icon: 'redo', keys: ['mod+shift+z', 'mod+y'], enabled: () => this.store.canRedo, run: () => this.store.redo() },
      { id: 'new', label: 'Projeto novo', icon: 'file', run: () => this.newProject() },
      { id: 'save', label: 'Salvar arquivo do projeto', icon: 'save', keys: ['mod+s'], run: () => this.saveProjectFile() },
      { id: 'srt', label: 'Exportar legendas (.srt)', enabled: () => captionsOf(this.store.project).length > 0, run: () => this.exportCaptions() },
      { id: 'export', label: 'Exportar vídeo', keys: ['mod+e'], enabled: hasClips, run: () => this.export() },
      { id: 'palette', label: 'Buscar comando', keys: ['mod+k'], run: () => openPalette(this.commands.all.filter(c => c.id !== 'palette')) },
    ];
  }

  private mountControls() {
    const { commands } = this;
    commands.mount($('#history'), ['undo', 'redo']);
    commands.mount($('#files'), ['new', 'save', 'performance']);
    commands.mount($('#library-tools'), ['import', 'title', 'captions', 'adjustment'], true);
    commands.mount($('#play-tools'), ['start', 'play', 'end', 'compare']);
    commands.mount($('#edit-tools'), ['flip', 'split', 'duplicate', 'delete', 'detach', 'silence', 'marker']);
    commands.mount($('#track-tools'), ['video-track', 'audio-track'], true);
    $('#cmd-flip').append(h('b', { 'data-t': '' }, 'Virar'));
    $('#cmd-flip').className = 'flip';
    $('#search').onclick = () => commands.get('palette').run();
    $('#export').onclick = () => this.export();
    this.mountFields();
    this.mountFileDrop();
    this.mountResize();
  }

  /** Troca o idioma na hora, sem recarregar nem perder o que está aberto. */
  private mountLanguage() {
    const select = $<HTMLSelectElement>('#language');
    select.replaceChildren(...Object.entries(LOCALES).map(([id, name]) => h('option', { value: id, selected: id === locale() }, name)));
    select.onchange = () => {
      setLocale(select.value as Locale);
      this.commands.translate();
      this.onChange(false);
    };
    this.commands.translate();
    setLocale(locale()); // inclui os botões que acabaram de ser criados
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

  private mountFileDrop() {
    const input = $<HTMLInputElement>('#file');
    input.onchange = () => { void this.importFiles([...input.files!]); input.value = ''; };
    addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
    addEventListener('drop', e => {
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault();
      void this.importFiles([...e.dataTransfer.files]);
    });
  }

  private mountResize() {
    const panel = $('#timeline');
    $('#resize').onpointerdown = e => {
      const height = panel.offsetHeight;
      trackPointer(ev => panel.style.setProperty('height', `${Math.min(innerHeight * 0.6, Math.max(170, height + e.clientY - ev.clientY))}px`));
    };
  }
}

/** Assíncrona para que falhas ao montar o app também cheguem a quem chamou. */
export const startApp = async () => new App().start();
