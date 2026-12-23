import { CAPTION_STYLES, captionsOf, type CaptionStyle } from '../core/captions';
import { activeSide } from '../core/project';
import { clipsWithSound, groupWords, placeWords, type SpeechScope, type TimedCaption, type Word } from '../core/speech';
import type { Project } from '../core/types';
import type { Library } from '../engine/library';
import { SPEECH_MODELS, Transcriber, readSpeech, type SpeechModel } from '../engine/speech';
import { localeTag, tr } from '../i18n';
import { $, h, messageOf, toast } from './dom';

/** Idiomas em que o modelo acerta mais; ele entende outros, pela detecção automática. */
const LANGUAGES = ['pt', 'en', 'es', 'fr', 'de', 'it', 'nl', 'pl', 'ro', 'cs', 'sv', 'da', 'no', 'fi', 'hu', 'el', 'tr', 'ru', 'uk', 'ar', 'he', 'fa', 'hi', 'id', 'ms', 'th', 'vi', 'ja', 'ko', 'zh', 'ca', 'gl'];

const STYLE_LABELS: Record<CaptionStyle, string> = { words: 'Curtas, palavra a palavra', phrases: 'Frases inteiras' };
const SCOPE_LABELS: Record<SpeechScope, string> = { clip: 'Clipe selecionado', videos: 'Todos os vídeos', all: 'Vídeos e trilhas de áudio' };

export interface CaptionResult { captions: TimedCaption[]; style: CaptionStyle; replace: boolean }

/** Pergunta como transcrever, mostra o andamento e entrega as legendas prontas. */
export function openCaptionDialog(p: Project, lib: Library, selected: string | null, cores: number, onDone: (r: CaptionResult) => void) {
  const ctl = new AbortController();
  const select = <T extends string>(options: [T, string][], chosen: T) =>
    h('select', {}, ...options.map(([value, label]) => h('option', { value, selected: value === chosen }, label)));
  const labels = <T extends string>(o: Record<T, string>) => Object.entries<string>(o).map(([k, v]): [T, string] => [k as T, tr(v)]);
  const row = (label: string, control: Node) => h('label', { className: 'row' }, h('span', {}, tr(label)), control);
  const check = (label: string, checked: boolean) => {
    const input = h('input', { type: 'checkbox', checked });
    return { input, label: h('label', { className: 'check' }, input, tr(label)) };
  };

  const names = new Intl.DisplayNames([localeTag()], { type: 'language' });
  const languages = LANGUAGES.map((id): [string, string] => [id, names.of(id) ?? id]).sort((a, b) => a[1].localeCompare(b[1], localeTag()));
  const clipsIn = (scope: SpeechScope) => clipsWithSound(p, scope, selected).filter(c => lib.files.has(activeSide(c).mediaId!));
  const scopes = labels(SCOPE_LABELS).filter(([scope]) => clipsIn(scope).length);

  const scope = select(scopes, scopes.some(([s]) => s === 'videos') ? 'videos' : scopes[0]?.[0] ?? 'videos');
  const language = select([['', tr('Descobrir sozinho')], ...languages], '');
  const model = select(labels(SPEECH_MODELS), 'whisper-small');
  const style = select(labels(STYLE_LABELS), 'words');
  const english = check('Traduzir para o inglês', false);
  const replace = check('Substituir as legendas atuais', true);
  const status = h('p', { className: 'hint', role: 'status' }, tr(scopes.length ? 'Feito no seu computador: nada é enviado. Revise o texto depois, porque nomes próprios podem sair errados.' : 'Nenhum clipe com som na linha do tempo.'));
  const progress = h('progress', { max: 1, value: 0, hidden: true });
  const start = h('button', { className: 'primary', disabled: !scopes.length }, tr('Criar legendas'));

  const transcribe = async () => {
    const clips = clipsIn(scope.value as SpeechScope), words: Word[] = [];
    const total = clips.reduce((sum, c) => sum + activeSide(c).duration * activeSide(c).speed, 0);
    status.textContent = tr('Preparando…');
    const transcriber = new Transcriber(model.value as SpeechModel, cores, ctl.signal);
    try {
      let done = 0, spoken = language.value || null;
      for (const clip of clips) {
        const side = activeSide(clip), length = side.duration * side.speed;
        const show = (ratio: number) => {
          progress.value = (done + length * ratio) / total;
          status.textContent = tr('Ouvindo a fala: {percent}%', { percent: Math.floor(progress.value * 100) });
        };
        const sound = await readSpeech(lib.files.get(side.mediaId!)!, side.in, side.in + length, ctl.signal);
        const found = await transcriber.transcribe({ sound, language: spoken, toEnglish: english.input.checked }, show);
        // Um projeto costuma ter um idioma só; decidir uma vez evita que um trecho curto engane a detecção.
        spoken = found.language;
        words.push(...placeWords(clip, found.words));
        done += length;
        show(0);
      }
    } finally { transcriber.close(); }
    words.sort((a, b) => a.start - b.start);
    return groupWords(words, CAPTION_STYLES[style.value as CaptionStyle]);
  };

  start.onclick = async () => {
    for (const control of [scope, language, model, style, english.input, replace.input, start]) control.disabled = true;
    progress.hidden = false;
    lib.proxies.pause();
    try {
      const captions = await transcribe();
      ctl.signal.throwIfAborted();
      if (captions.length) onDone({ captions, style: style.value as CaptionStyle, replace: replace.input.checked });
      toast(captions.length ? tr('Legendas criadas: {count}.', { count: captions.length }) : tr('Nenhuma fala encontrada.'));
    } catch (e) {
      if (!ctl.signal.aborted) { console.error(e); toast(tr('Não foi possível criar as legendas: {reason}', { reason: messageOf(e) })); }
    } finally { lib.proxies.resume(); dialog.close(); }
  };
  const dialog = h('dialog', { id: 'captioning' }, h('h2', {}, tr('Legendas automáticas')),
    row('Onde', scope), row('Idioma falado', language), row('Transcrição', model), row('Estilo', style),
    english.label, ...(captionsOf(p).length ? [replace.label] : []), status, progress,
    h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Cancelar')), start));
  dialog.onclose = () => { ctl.abort(); dialog.remove(); };
  $('body').append(dialog);
  dialog.showModal();
}
