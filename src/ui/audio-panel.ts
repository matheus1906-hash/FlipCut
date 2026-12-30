import { speechClips } from '../core/agents/team';
import { duckClip } from '../core/mix';
import { LOUDNESS_TARGETS } from '../core/loudness';
import { activeSide, findClip, mediaOf, projectDuration } from '../core/project';
import { DEFAULT_SILENCE } from '../core/silence';
import { soundIssues, type Heard, type SoundIssue } from '../core/sound-check';
import type { Store } from '../core/store';
import type { Clip } from '../core/types';
import { VOICES, beatsIn, cutOnBeats, markBeats, musicClip, placeParts, silencesOf, sounds, treatVoice, type VoiceId } from '../core/voice';
import { makeAudioEffect } from '../core/catalog/audio-presets';
import * as edit from '../core/edit';
import type { Library } from '../engine/library';
import { levelSound } from '../engine/measure';
import type { Player } from '../engine/player';
import { LONGEST_SEPARATION, separateFile } from '../engine/separate';
import { formatNumber, tr } from '../i18n';
import { h, messageOf, toast } from './dom';

interface Hooks { selected(): string | null }
const TARGET = LOUDNESS_TARGETS.web;
const NONE = 'none';
const EVERY: [number, string][] = [[1, 'Toda batida'], [2, 'A cada 2 batidas'], [4, 'A cada 4 batidas']];

function issueText(i: SoundIssue): string {
  switch (i.kind) {
    case 'silent': return tr('O vídeo está sem som.');
    case 'clipped': return tr('O som estoura e estala em {n} momentos.', { n: i.n });
    case 'quiet': return tr('Muito baixo: {value} LUFS. As redes pedem perto de {target}.', { value: formatNumber(i.lufs, 1), target: TARGET });
    case 'loud': return tr('Alto demais: {value} LUFS. As redes vão abaixar.', { value: formatNumber(i.lufs, 1) });
    case 'oneSide': return tr(i.left ? 'O som sai quase só do lado esquerdo.' : 'O som sai quase só do lado direito.');
    case 'lateStart': return tr('O vídeo começa com {n} s de silêncio.', { n: formatNumber(i.seconds, 1) });
  }
}

/** Do som gravado ao som que se entende no alto-falante do celular. */
export class AudioPanel {
  readonly root = h('div', { className: 'shorts audio-panel' });
  private heard: Heard | null = null;
  private measured = '';
  private ctl: AbortController | null = null;
  private results = h('div', { className: 'issues', role: 'status' });
  private work = h('div', { className: 'working', hidden: true });
  private about = h('p', { className: 'hint' });
  private found = h('output', {});
  private voice = h('select', { 'data-voice': '' });
  private strength = this.range('Força do tratamento', 0, 1, 0.05, 0.5, v => `${Math.round(v * 100)}%`, () => {});
  private limit = this.range('Silêncio é abaixo de', -60, -20, 1, DEFAULT_SILENCE.threshold, v => `${v} dB`, () => this.count());
  private least = this.range('Duração mínima', 0.2, 2, 0.1, DEFAULT_SILENCE.minDuration, v => `${formatNumber(v, 1)} s`, () => this.count());
  private breath = this.range('Respiro mantido', 0, 0.4, 0.02, DEFAULT_SILENCE.padding, v => `${formatNumber(v, 2)} s`, () => this.count());
  private every = h('select', {});
  private study = h('video', { className: 'study', muted: true, playsInline: true, controls: true, hidden: true });
  private studying = '';

  constructor(private store: Store, private lib: Library, private player: Player, private hooks: Hooks) {}

  private range(label: string, min: number, max: number, step: number, value: number, show: (v: number) => string, changed: () => void) {
    const input = h('input', { type: 'range', min, max, step, value }), output = h('output', {}, show(value)), name = h('span', {});
    input.oninput = () => { output.textContent = show(+input.value); changed(); };
    return { input, row: () => { name.textContent = tr(label); output.textContent = show(+input.value); return h('label', { className: 'slide' }, name, output, input); } };
  }

  open(): Node[] {
    const part = (name: string, ...rest: Node[]) => h('section', {}, h('h3', {}, tr(name)), ...rest), hint = (text: string) => h('p', { className: 'hint' }, tr(text));
    const kept = this.voice.value || 'host', every = this.every.value || '2';
    this.voice.setAttribute('aria-label', tr('Tratamento da voz'));
    this.voice.replaceChildren(...Object.entries(VOICES).map(([id, v]) => h('option', { value: id, selected: id === kept }, tr(v.label))), h('option', { value: NONE, selected: kept === NONE }, tr('Sem tratamento')));
    this.voice.onchange = () => this.describe();
    this.every.setAttribute('aria-label', tr('Intervalo das batidas'));
    this.every.replaceChildren(...EVERY.map(([n, label]) => h('option', { value: n, selected: String(n) === every }, tr(label))));
    this.study.setAttribute('aria-label', tr('Vídeo de referência'));
    const run = (id: string, label: string, act: () => unknown) => h('button', { [`data-${id}`]: '', onclick: () => void act() }, tr(label));
    const plain = h('button', { 'data-plain': '', 'aria-pressed': this.player.plain, onclick: () => { this.player.plain = !this.player.plain; plain.setAttribute('aria-pressed', String(this.player.plain)); plain.textContent = this.plainLabel; } }, this.plainLabel);
    this.root.replaceChildren(
      h('button', { className: 'primary', 'data-ready': '', onclick: () => void this.prepare() }, tr('Deixar pronto para celular')),
      hint('Trata a voz, abaixa a música durante a fala e acerta o volume para as redes. Tudo se desfaz de uma vez.'), this.work,
      part('Conferir o som', run('listen', 'Medir a mistura', () => this.check(false)), this.results),
      part('Voz', this.voice, this.about, this.strength.row(), h('div', { className: 'pair' }, run('treat', 'Tratar as falas', () => this.treat(false)), run('treat-one', 'Só o escolhido', () => this.treat(true))), plain,
        hint('A versão tratada costuma soar mais alta. Compare a clareza e o chiado, não o volume.')),
      part('Música sob a fala', run('duck-music', 'Abaixar a música durante a fala', () => this.duck())),
      part('Silêncios', this.limit.row(), this.least.row(), this.breath.row(), this.found, run('cut-silence', 'Cortar os silêncios do clipe', () => this.cutSilences())),
      part('Ritmo', this.every, h('div', { className: 'pair' }, run('beats', 'Marcar batidas', () => this.beats(false)), run('beat-cuts', 'Cortar nas batidas', () => this.beats(true))),
        h('div', { className: 'pair' }, run('mirror', 'Espelhar o clipe', () => this.mirror()), run('clear-marks', 'Tirar marcadores', () => this.store.update(p => { p.markers = []; }))),
        hint('A batida é estimada pelo volume da música. Em música calma ou sem percussão ela pode errar.')),
      part('Vídeo de referência', run('study', 'Abrir para comparar', () => this.openStudy()), this.study, hint('Só para estudar o movimento: não entra no projeto nem na exportação. Música com licença não é copiada.')),
      part('Separar voz e música', run('separate', 'Separar o clipe escolhido', () => this.separate()),
        hint('É uma estimativa: sobra um pouco de cada uma na outra. O som original fica guardado e mudo no clipe.')));
    this.describe();
    this.refresh();
    requestAnimationFrame(() => this.followStudy());
    return [this.root];
  }
  private get plainLabel() { return tr(this.player.plain ? 'Ouvindo: original' : 'Ouvindo: tratado'); }

  private describe() { const v = this.voice.value; this.about.textContent = v === NONE ? tr('Tira o tratamento e mantém os outros efeitos do clipe.') : tr(VOICES[v as VoiceId].hint); }

  refresh() { this.count(); this.showIssues(); }

  /** Aviso velho engana: quando o projeto muda, a medida é marcada como antiga. */
  private get state() { const { tracks, master, buses } = this.store.project; return JSON.stringify([tracks, master, buses]); }

  private showIssues() {
    const { heard } = this;
    if (!heard) { this.results.replaceChildren(); return; }
    const old = this.measured !== this.state, list = soundIssues(heard, TARGET);
    const fix = (i: SoundIssue) => i.kind === 'quiet' || i.kind === 'loud' ? h('button', { 'data-fix': i.kind, onclick: () => void this.check(true) }, tr('Acertar o volume'))
      : i.kind === 'oneSide' ? h('button', { 'data-fix': i.kind, onclick: () => void this.centre() }, tr('Pôr nos dois lados')) : i.kind === 'clipped' ? h('button', { 'data-fix': i.kind, onclick: () => void this.check(true) }, tr('Segurar os picos')) : null;
    this.results.replaceChildren(
      h('p', { className: 'measure' }, heard.lufs === null ? tr('Silêncio') : `${formatNumber(heard.lufs, 1)} LUFS · ${tr('pico')} ${formatNumber(20 * Math.log10(Math.max(heard.peak, 1e-6)), 1)} dB`),
      ...(old ? [h('p', { className: 'issue', 'data-old': '' }, tr('O projeto mudou depois da medida. Meça de novo.'))] : []),
      ...list.map(i => {
        const text = `⚠ ${issueText(i)}`, action = fix(i), t = i.kind === 'clipped' ? i.t : i.kind === 'lateStart' ? 0 : null;
        return h('div', { className: 'sound-issue', 'data-issue': i.kind }, t === null ? h('p', { className: 'issue' }, text) : h('button', { className: 'issue', onclick: () => { this.player.pause(); this.player.seek(t); } }, text), ...(action ? [action] : []));
      }), ...(list.length || old ? [] : [h('p', { className: 'fine' }, `✓ ${tr('Som pronto para as redes.')}`)]));
  }

  /** Um trabalho longo de cada vez, com andamento e cancelar. */
  private async busy(text: string, work: (progress: (k: number) => void, signal: AbortSignal) => Promise<void>) {
    if (this.ctl) return;
    if (!projectDuration(this.store.project)) { toast(tr('Coloque um vídeo na linha do tempo para começar.')); return; }
    const ctl = this.ctl = new AbortController(), bar = h('progress', { max: 1, value: 0 });
    this.work.replaceChildren(h('p', { role: 'status' }, tr(text)), bar, h('button', { onclick: () => ctl.abort() }, tr('Cancelar')));
    this.work.hidden = false;
    try { await work(k => { bar.value = k; }, ctl.signal); }
    catch (e) { if (!ctl.signal.aborted) { console.error(e); toast(messageOf(e)); } }
    finally { this.ctl = null; this.work.hidden = true; }
  }

  private check(adjust: boolean) {
    return this.busy('Medindo o som…', async (progress, signal) => {
      const before = this.state, { heard, master } = await levelSound(this.store.project, this.lib, adjust ? TARGET : null, progress, signal);
      if (before !== this.state) { toast(tr('O projeto mudou depois da medida. Meça de novo.')); return; }
      if (adjust) this.store.update(p => { Object.assign(p.master, master); });
      this.keep(heard);
    });
  }
  private keep(heard: Heard) { this.heard = heard; this.measured = this.state; this.showIssues(); }

  private get levelsOf() { return (id: string) => this.lib.levels.get(id); }
  private get talking() { return speechClips(this.store.project, this.levelsOf); }
  private get chosen(): Clip | null { const c = findClip(this.store.project, this.hooks.selected())?.clip; return c && sounds(this.store.project, c) ? c : null; }
  private need(): Clip | null { const c = this.chosen; if (!c) toast(tr('Escolha na linha do tempo um clipe com som.')); return c; }
  private get chain(): VoiceId | null { const v = this.voice.value; return v === NONE ? null : v as VoiceId; }

  private treat(one: boolean) {
    const clips = one ? [this.need()].filter(c => c !== null) : this.talking;
    if (!clips.length) { if (!one) toast(tr('Não achei fala nos clipes. Escolha um e use "Só o escolhido".')); return; }
    const n = this.store.update(p => treatVoice(p, clips.map(c => c.id), this.chain, +this.strength.input.value));
    toast(tr('Clipes ajustados: {n}.', { n }));
  }

  private duck() {
    const music = musicClip(this.store.project, this.levelsOf);
    if (!music) { toast(tr('Coloque uma música em uma trilha de áudio primeiro.')); return; }
    const times = this.store.update(p => duckClip(p, music.id, this.levelsOf));
    toast(times ? tr('A música baixa {n} vezes durante a fala.', { n: times }) : tr('Não há fala por cima da música.'));
  }

  private prepare() {
    return this.busy('Preparando o som…', async (progress, signal) => {
      const before = this.state, draft = structuredClone(this.store.project), voices = speechClips(draft, this.levelsOf).map(c => c.id), music = musicClip(draft, this.levelsOf), chain = this.chain ?? 'host';
      treatVoice(draft, voices, chain, +this.strength.input.value);
      if (music && !voices.includes(music.id)) duckClip(draft, music.id, this.levelsOf);
      const { heard, master } = await levelSound(draft, this.lib, TARGET, progress, signal);
      if (before !== this.state) { toast(tr('O projeto mudou enquanto eu preparava o som. Nada foi alterado.')); return; }
      this.store.update(p => { p.tracks = draft.tracks; Object.assign(p.master, master); });
      this.keep(heard);
      toast(voices.length ? tr('Som pronto. Falas tratadas: {n}.', { n: voices.length }) : tr('Volume acertado. Não achei fala para tratar.'));
    });
  }

  private async centre() { this.store.update(p => { if (!p.master.audio.some(e => e.type === 'mono')) p.master.audio.unshift(makeAudioEffect('mono')); }); await this.check(true); }

  private get silences() {
    const c = this.chosen, levels = c && this.lib.levels.get(activeSide(c).mediaId!);
    return c && levels ? { clip: c, ranges: silencesOf(c, levels, { threshold: +this.limit.input.value, minDuration: +this.least.input.value, padding: +this.breath.input.value }) } : null;
  }
  private count() {
    const s = this.silences;
    this.found.textContent = s ? tr('Silêncios no clipe: {n}. Soma: {seconds} s.', { n: s.ranges.length, seconds: formatNumber(s.ranges.reduce((sum, [a, b]) => sum + b - a, 0) / activeSide(s.clip).speed, 1) }) : tr('Escolha na linha do tempo um clipe com som.');
  }
  private cutSilences() {
    const s = this.silences;
    if (!s) { this.need(); return; }
    const n = s.ranges.length && this.store.update(p => edit.removeRanges(p, s.clip.id, s.ranges));
    toast(n ? tr('Silêncios removidos: {count}.', { count: n }) : tr('Nenhum silêncio longo neste clipe.'));
  }

  private beats(cut: boolean) {
    const p = this.store.project, music = musicClip(p, this.levelsOf), id = this.hooks.selected();
    if (!music) { toast(tr('Coloque uma música em uma trilha de áudio primeiro.')); return; }
    const beats = beatsIn(music, this.lib.levels.get(activeSide(music).mediaId!)!, +this.every.value);
    if (!beats.length) { toast(tr('Não achei uma batida constante nesta música.')); return; }
    if (!cut) { this.store.update(q => markBeats(q, beats)); toast(tr('Batidas marcadas: {n}.', { n: beats.length })); return; }
    if (!id || id === music.id || !findClip(p, id)) { toast(tr('Escolha o clipe de vídeo que será cortado.')); return; }
    const n = this.store.update(q => cutOnBeats(q, id, beats));
    toast(n ? tr('Cortes no ritmo: {n}.', { n }) : tr('Nenhuma batida cai em cima deste clipe.'));
  }
  private mirror() {
    const id = this.hooks.selected();
    if (!id) { toast(tr('Escolha um clipe na linha do tempo.')); return; }
    this.store.update(p => { const c = findClip(p, id)?.clip; if (c) { const s = activeSide(c); s.mirror = !s.mirror; } });
  }

  private openStudy() {
    const pick = h('input', { type: 'file', accept: 'video/*' });
    pick.onchange = () => { const file = pick.files?.[0]; if (file) this.showStudy(file); };
    pick.click();
  }
  /** Acompanha o cursor enquanto estiver na tela. */
  private showStudy(file: File) {
    const { study } = this;
    if (this.studying) URL.revokeObjectURL(this.studying);
    this.studying = URL.createObjectURL(file);
    study.src = this.studying; study.hidden = false;
    this.followStudy();
  }
  private following = false;
  private followStudy() {
    if (this.following || !this.studying) return;
    this.following = true;
    const { study, player } = this;
    let last = -1, led = false;
    const follow = () => {
      if (!study.isConnected) { this.following = false; return; }
      if (study.readyState > 0) {
        if (player.playing) { if (Math.abs(study.currentTime - player.time) > 0.15 && player.time < study.duration) study.currentTime = player.time; if (study.paused && player.time < study.duration) study.play().catch(() => {}); }
        else if (last !== player.time || !study.paused && led) { study.pause(); study.currentTime = Math.min(player.time, study.duration || 0); }
        led = player.playing; last = player.time;
      }
      requestAnimationFrame(follow);
    };
    follow();
  }

  private separate() {
    const clip = this.need();
    if (!clip) return;
    const s = activeSide(clip), media = mediaOf(this.store.project, s)!, file = this.lib.files.get(media.id), to = Math.min(media.duration, s.in + s.duration * s.speed);
    if (to - s.in > LONGEST_SEPARATION) { toast(tr('Escolha um trecho de até {n} minutos.', { n: LONGEST_SEPARATION / 60 })); return; }
    if (!file) return;
    return this.busy('Separando voz e música…', async (progress, signal) => {
      const made = await separateFile(file, media.name.replace(/\.[^.]+$/, ''), s.in, to, progress, signal), voice = await this.lib.import(made.voice), music = await this.lib.import(made.music);
      this.store.update(p => placeParts(p, clip.id, voice, music, [tr('Voz (estimada)'), tr('Música (estimada)')]));
      toast(tr('Voz e música em duas trilhas. O som original ficou mudo no clipe.'));
    });
  }
}
