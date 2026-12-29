import { CAPTION_PLACES, CAPTION_STYLES, bestPlace, captionsOf, type CaptionPlace, type CaptionStyle, type SpeechSettings } from '../core/captions';
import { findFixes, fixWords, joinTerms } from '../core/dictionary';
import { isVertical } from '../core/platforms';
import { activeSide } from '../core/project';
import { clipsWithSound, groupWords, placeWords, type SpeechScope, type TimedCaption, type Word } from '../core/speech';
import type { Project } from '../core/types';
import type { Library } from '../engine/library';
import { SPEECH_MODELS, Transcriber, readSpeech, type SpeechModel } from '../engine/speech';
import { watchHeads } from '../engine/subjects';
import { locale, localeTag, tr } from '../i18n';
import { openDictionary, ownTerms } from './dictionary-dialog';
import { $, h, messageOf, toast } from './dom';
import { around, fixList } from './fix-list';

/** Idiomas em que o modelo acerta mais; ele entende outros, pela detecção automática. */
export const LANGUAGES = ['pt', 'en', 'es', 'fr', 'de', 'it', 'nl', 'pl', 'ro', 'cs', 'sv', 'da', 'no', 'fi', 'hu', 'el', 'tr', 'ru', 'uk', 'ar', 'he', 'fa', 'hi', 'id', 'ms', 'th', 'vi', 'ja', 'ko', 'zh', 'ca', 'gl'];

export const STYLE_LABELS = Object.fromEntries(Object.entries(CAPTION_STYLES).map(([id, s]) => [id, s.label])) as Record<CaptionStyle, string>;
const SCOPE_LABELS: Record<SpeechScope, string> = { clip: 'Clipe selecionado', videos: 'Todos os vídeos', all: 'Vídeos e trilhas de áudio' };

/** Com menos fala que isto, descobrir o idioma sozinho erra demais. */
const SHORT = 30;
/** Quadros olhados para achar rostos: o bastante para um vídeo inteiro sem demorar. */
const LOOKS = 24;

export interface CaptionResult { captions: TimedCaption[]; style: CaptionStyle; place: CaptionPlace; replace: boolean; speech: SpeechSettings }
/** Idioma, estilo e nomes deste projeto. Sem escolha anterior, a fala é no idioma da interface. */
export const speechOf = (p: Project): SpeechSettings => p.speech ?? { language: locale(), style: isVertical(p) ? 'shorts' : 'words', terms: [] };

/** Pergunta como transcrever, mostra o andamento e entrega as legendas prontas. */
export function openCaptionDialog(p: Project, lib: Library, selected: string | null, cores: number, onDone: (r: CaptionResult) => void, onTerms: (terms: SpeechSettings['terms']) => void) {
  const ctl = new AbortController(), speech = structuredClone(speechOf(p));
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
  const language = select([...languages, ['', tr('Descobrir sozinho')]], speech.language);
  if (language.value !== speech.language) { language.prepend(h('option', { value: speech.language }, names.of(speech.language) ?? speech.language)); language.value = speech.language; }
  const model = select(labels(SPEECH_MODELS), 'whisper-small');
  const style = select(labels(STYLE_LABELS), speech.style);
  const place = select<CaptionPlace | 'auto'>([['auto', tr('Automático: sem cobrir rostos')], ...labels(CAPTION_PLACES)], 'auto');
  const english = check('Traduzir para o inglês', false);
  const replace = check('Substituir as legendas atuais', true);
  const status = h('p', { className: 'hint', role: 'status' }, tr(scopes.length ? 'Feito no seu computador: nada é enviado. Revise o texto depois, porque nomes próprios podem sair errados.' : 'Nenhum clipe com som na linha do tempo.'));
  const warning = h('p', { className: 'hint warning', role: 'status', hidden: true });
  const progress = h('progress', { max: 1, value: 0, hidden: true });
  const terms = h('button', { onclick: () => openDictionary(speech.terms, found => { speech.terms = found; onTerms(found); showNames(); }) });
  const showNames = () => { terms.textContent = tr('Dicionário de nomes ({n})', { n: joinTerms(speech.terms, ownTerms()).length }); };
  showNames();
  const lengthOf = () => clipsIn(scope.value as SpeechScope).reduce((sum, c) => sum + activeSide(c).duration, 0);
  const warn = () => {
    warning.hidden = language.value !== '';
    warning.textContent = `${tr('Descobrir o idioma pode errar quando há música ou pouca fala. Se você sabe o idioma, escolha na lista.')}${lengthOf() < SHORT ? ` ${tr('Este trecho é curto: a chance de erro é maior.')}` : ''}`;
  };
  scope.onchange = language.onchange = warn;
  warn();
  const start = h('button', { className: 'primary', disabled: !scopes.length }, tr('Criar legendas'));

  const transcribe = async () => {
    const clips = clipsIn(scope.value as SpeechScope), words: Word[] = [];
    let spoken = language.value || null, found: string | null = null;
    const total = clips.reduce((sum, c) => sum + activeSide(c).duration * activeSide(c).speed, 0);
    status.textContent = tr('Preparando…');
    const transcriber = new Transcriber(model.value as SpeechModel, cores, ctl.signal);
    try {
      let done = 0;
      for (const clip of clips) {
        const side = activeSide(clip), length = side.duration * side.speed;
        const show = (ratio: number) => {
          progress.value = (done + length * ratio) / total;
          status.textContent = tr('Ouvindo a fala: {percent}%', { percent: Math.floor(progress.value * 100) });
        };
        const sound = await readSpeech(lib.files.get(side.mediaId!)!, side.in, side.in + length, ctl.signal);
        const heard = await transcriber.transcribe({ sound, language: spoken, toEnglish: english.input.checked }, show);
        // Um projeto costuma ter um idioma só; decidir uma vez evita que um trecho curto engane a detecção.
        if (!spoken && heard.language) found = heard.language;
        spoken = heard.language;
        words.push(...placeWords(clip, heard.words));
        done += length;
        show(0);
      }
    } finally { transcriber.close(); }
    return { words: words.sort((a, b) => a.start - b.start), found };
  };

  /** Mostra o idioma descoberto e as correções do dicionário antes de mexer no projeto. Devolve null para refazer em outro idioma. */
  const confirm = (words: Word[], found: string | null) => new Promise<Word[] | null>((ok, fail) => {
    const texts = words.map(w => w.text), fixes = findFixes(texts, joinTerms(speech.terms, ownTerms()));
    if (!fixes.length && found === null) { ok(words); return; }
    const list = fixList(fixes.map(fix => ({ fix, around: around(texts, fix) })));
    const spoken = select(languages.some(([id]) => id === found) || found === null ? languages : [[found, names.of(found) ?? found], ...languages], found ?? 'pt');
    const apply = h('button', { className: 'primary' }, tr('Criar legendas'));
    spoken.onchange = () => { apply.textContent = tr(spoken.value === found ? 'Criar legendas' : 'Refazer neste idioma'); };
    apply.onclick = () => {
      if (found !== null && spoken.value !== found) { language.value = spoken.value; dialog.replaceChildren(...form); ok(null); return; }
      if (found !== null) language.value = spoken.value;
      ok(fixWords(words, [...list.chosen].map(s => s.fix)));
    };
    ctl.signal.addEventListener('abort', () => fail(ctl.signal.reason), { once: true });
    dialog.replaceChildren(h('h2', {}, tr('Confira antes de criar')),
      ...(found === null ? [] : [row('Idioma detectado', spoken), h('p', { className: 'sample' }, texts.join('').trim().slice(0, 160))]),
      ...(fixes.length ? [h('p', { className: 'hint' }, tr('Nomes do dicionário encontrados na fala. Só muda o que estiver marcado.')), list.root] : []),
      h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Descartar')), apply));
    apply.focus();
  });

  /** Olha alguns quadros e escolhe a altura que não cobre quem aparece. */
  const choosePlace = async (captions: TimedCaption[], chosen: CaptionStyle): Promise<CaptionPlace> => {
    if (place.value !== 'auto') return place.value as CaptionPlace;
    const every = Math.max(1, captions.length / LOOKS), times = Array.from({ length: Math.min(LOOKS, captions.length) }, (_, i) => captions[Math.floor(i * every)]).map(c => (c.start + c.end) / 2);
    try {
      const seen = await watchHeads(p, lib, times, cores, ctl.signal, ratio => { progress.value = ratio; status.textContent = tr('Procurando rostos: {percent}%', { percent: Math.floor(ratio * 100) }); });
      return bestPlace(p, chosen, seen.flatMap(s => s.boxes.map(box => ({ box, weight: 1 }))));
    } catch (e) {
      if (ctl.signal.aborted) throw e;
      console.warn('Rostos não verificados', e);
      return 'low';
    }
  };

  start.onclick = async () => {
    const controls = [scope, language, model, style, place, terms, english.input, replace.input, start];
    for (const control of controls) control.disabled = true;
    progress.hidden = false;
    lib.proxies.pause();
    try {
      let words: Word[] | null = null;
      while (!words) { const heard = await transcribe(); words = heard.words.length ? await confirm(heard.words, heard.found) : []; }
      dialog.replaceChildren(...form);
      const chosen = style.value as CaptionStyle, captions = groupWords(words, CAPTION_STYLES[chosen]), where = captions.length ? await choosePlace(captions, chosen) : 'low';
      ctl.signal.throwIfAborted();
      if (captions.length) onDone({ captions, style: chosen, place: where, replace: replace.input.checked, speech: { ...speech, language: language.value, style: chosen } });
      toast(captions.length ? tr('Legendas criadas: {count}.', { count: captions.length }) : tr('Nenhuma fala encontrada.'));
    } catch (e) {
      if (!ctl.signal.aborted) { console.error(e); toast(tr('Não foi possível criar as legendas: {reason}', { reason: messageOf(e) })); }
    } finally { lib.proxies.resume(); dialog.close(); }
  };
  const form = [h('h2', {}, tr('Legendas automáticas')),
    row('Onde', scope), row('Idioma falado', language), warning, row('Transcrição', model), row('Estilo', style), row('Lugar na tela', place), terms,
    english.label, ...(captionsOf(p).length ? [replace.label] : []), status, progress,
    h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Cancelar')), start)];
  const dialog = h('dialog', { id: 'captioning' }, ...form);
  dialog.onclose = () => { ctl.abort(); dialog.remove(); };
  $('body').append(dialog);
  dialog.showModal();
}
