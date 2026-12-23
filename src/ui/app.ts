import { addCaptions, captionsOf, parseCaptions, toSrt } from '../core/captions';
import * as edit from '../core/edit';
import { activeSide, clipAt, findClip, isTimed, mainTrack, makeClip, makeSide, mediaOf, newProject, projectDuration } from '../core/project';
import { findSilences } from '../core/silence';
import { Store } from '../core/store';
import type { Media, Project } from '../core/types';
import { parseProject, validateProject } from '../core/validate';
import { Library } from '../engine/library';
import { Player } from '../engine/player';
import { Renderer } from '../engine/renderer';
import * as storage from '../engine/storage';
import { Commands, openPalette, type Command } from './commands';
import { $, download, formatTime, messageOf, safeFileName, toast, trackPointer } from './dom';
import { openExportDialog } from './export-dialog';
import { icon } from './icons';
import { Inspector } from './inspector';
import { renderMediaPanel } from './media-panel';
import { Scopes } from './scopes';
import { Timeline } from './timeline';

const SAVE_DELAY = 400;
const PROJECT_LIMIT = 100 * 1024 * 1024;

class App {
  private store = new Store();
  private lib = new Library();
  private view = $<HTMLCanvasElement>('#view');
  private player = new Player(new Renderer(this.view, id => this.lib.luts.get(id) ?? null), this.lib, () => this.store.project);
  private scopes = new Scopes(this.view);
  private selected: string | null = null;
  private saving = 0;
  private timeline = new Timeline(this.store, this.lib, {
    time: () => this.player.time,
    seek: t => this.player.seek(Math.round(t * this.fps) / this.fps),
    select: id => this.select(id),
    selected: () => this.selected,
  });
  private inspector = new Inspector(this.store, this.scopes, () => this.selected, () => this.player.time, () => this.flip());
  private commands = new Commands(this.commandList());

  async start() {
    this.mountControls();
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
    renderMediaPanel(p, this.lib, m => this.addMedia(m));
    $<HTMLInputElement>('#name').value = p.name;
    $<HTMLSelectElement>('#format').value = `${p.width}x${p.height}`;
    $<HTMLSelectElement>('#fps').value = String(p.fps);
    this.player.seek(this.player.time);
    clearTimeout(this.saving);
    this.saving = window.setTimeout(() => this.autosave(), SAVE_DELAY);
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
      toast('Não foi possível salvar o projeto. Verifique o espaço em disco.');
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
      toast(`Não foi possível recuperar o último projeto: ${messageOf(e)}`);
    }
    this.store.replace(project);
  }

  private warnMissing(missing: Media[]) {
    if (missing.length) toast(`Mídias ausentes: ${missing.map(m => m.name).join(', ')}. Importe os arquivos para religar.`);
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
      if (!this.selected) { toast('Selecione um clipe para aplicar a LUT.'); return; }
      this.onSelected((p, id) => { activeSide(findClip(p, id)!.clip).color.lutId = m.id; });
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

  private addTitle() {
    const clip = makeClip(makeSide(null, { text: 'Seu título' }));
    this.editAndSelect(p => {
      const track = p.tracks.find(t => t.kind === 'video') ?? edit.addTrack(p, 'video');
      edit.insertClip(p, track.id, clip, this.player.time);
      return clip.id;
    });
  }

  private split() {
    const { time } = this.player;
    const p = this.store.project;
    const chosen = findClip(p, this.selected)?.clip;
    const tracks = [mainTrack(p), ...p.tracks];
    const target = (chosen && clipAt([chosen], time)) ?? tracks.map(t => clipAt(t.clips, time)).find(Boolean);
    if (!target || !this.editAndSelect(q => edit.splitClip(q, target.id, time))) toast('Coloque o cursor no meio de um clipe para cortar.');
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
    toast(removed ? `${removed} ${removed === 1 ? 'silêncio removido' : 'silêncios removidos'}.` : 'Nenhum silêncio longo neste clipe.');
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
        toast(`Não foi possível abrir ${file.name}: ${messageOf(e)}`);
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
    if (this.hasClips && !confirm(`Abrir "${project.name}"? O projeto atual será substituído. Salve-o antes se quiser guardá-lo.`)) return;
    this.player.pause();
    this.warnMissing(await this.lib.restore(project));
    this.store.replace(project);
  }

  private saveProjectFile() {
    const { project } = this.store;
    download(new Blob([JSON.stringify(project)], { type: 'application/json' }), `${safeFileName(project.name)}.flipcut`);
  }

  private exportCaptions() {
    const { project } = this.store;
    download(new Blob([toSrt(captionsOf(project))], { type: 'text/plain' }), `${safeFileName(project.name)}.srt`);
  }

  private async newProject() {
    if (!confirm('Começar um projeto novo? O atual e as cópias das mídias serão apagados do FlipCut. Seus arquivos originais não mudam.')) return;
    this.player.pause();
    this.store.replace(newProject());
    await this.lib.clear();
  }

  private export() {
    this.player.pause();
    this.store.commit();
    openExportDialog(structuredClone(this.store.project), this.lib);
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
      { id: 'title', label: 'Título', icon: 'text', keys: ['t'], run: () => this.addTitle() },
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
    commands.mount($('#files'), ['new', 'save']);
    commands.mount($('#library-tools'), ['import', 'title'], true);
    commands.mount($('#play-tools'), ['start', 'play', 'end']);
    commands.mount($('#edit-tools'), ['flip', 'split', 'duplicate', 'delete', 'detach', 'silence', 'marker']);
    commands.mount($('#track-tools'), ['video-track', 'audio-track'], true);
    $('#cmd-flip').append('Virar');
    $('#cmd-flip').className = 'flip';
    $('#search').onclick = () => commands.get('palette').run();
    $('#export').onclick = () => this.export();
    this.mountFields();
    this.mountFileDrop();
    this.mountResize();
  }

  private mountFields() {
    const onChange = (id: string, fn: (value: string) => void) => {
      const el = $<HTMLInputElement>(id);
      el.onchange = () => fn(el.value);
    };
    onChange('#name', v => this.store.update(p => { p.name = v.trim() || p.name; }));
    onChange('#format', v => this.store.update(p => { [p.width, p.height] = v.split('x').map(Number); }));
    onChange('#fps', v => this.store.update(p => { p.fps = Number(v); }));
    const quality = $<HTMLSelectElement>('#quality');
    quality.value = String(this.player.quality);
    onChange('#quality', v => { this.player.quality = Number(v); this.player.refresh(); });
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
