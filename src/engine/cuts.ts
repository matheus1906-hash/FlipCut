// Do arquivo ao projeto pronto para revisar: enquadra quem aparece, escreve a legenda e veste o kit. Tudo neste computador.
import { CAPTION_STYLES, type Caption } from '../core/captions';
import { buildCut, type CutData, type Framed } from '../core/batch';
import { findFixes, fixWords, type Term } from '../core/dictionary';
import type { Kit } from '../core/post';
import { makeSide } from '../core/project';
import { framing, type Framing } from '../core/reframe';
import { groupWords, type Word } from '../core/speech';
import type { Media, Project } from '../core/types';
import * as projects from './projects';
import { watchClip } from './reframe';
import { Transcriber, readSpeech, type SpeechModel } from './speech';
import * as storage from './storage';
import { SubjectFinder } from './subjects';

export interface Recipe { framed: Framed; /** Idioma da fala; null: sem legenda. */ language: string | null; model: SpeechModel; fps: number; terms: Term[] }
/** O que a pessoa precisa saber antes de aprovar. */
export type CutNote = { kind: 'nobody' } | { kind: 'silent' } | { kind: 'noSpeech' } | { kind: 'doubts'; n: number };
export interface MadeCut { project: Project; notes: CutNote[] }
export interface CutSource { media: Media; file: Blob; from: number; to: number }
export type CutStage = 'look' | 'listen';

/** Reaproveita as redes entre os vídeos: abrir cada uma custa mais do que usá-la. */
export class CutMaker {
  private finder: SubjectFinder | null = null;
  private transcriber: Transcriber | null = null;
  constructor(private recipe: Recipe, private cores: number, private signal: AbortSignal) {}

  async make(name: string, { media, file, from, to }: CutSource, kit: Kit, data: CutData, say: (text: string) => string, progress: (stage: CutStage, ratio: number) => void): Promise<MadeCut> {
    const { framed, fps, language, terms } = this.recipe, notes: CutNote[] = [];
    let frame: Framing | 'whole' | null = framed === 'whole' ? 'whole' : null, captions: Caption[] = [];
    if (framed !== 'whole' && media.width) {
      const side = makeSide(media, { in: from, duration: to - from }), size = { width: kit.width, height: kit.height };
      const sights = framed === 'center' ? [] : await watchClip({ media, file, side }, this.finder ??= new SubjectFinder(this.cores, this.signal), this.signal, r => progress('look', r));
      frame = framing(size, media, sights, framed);
      if (framed !== 'center' && !frame.seen) notes.push({ kind: 'nobody' });
    }
    if (language !== null) {
      if (!media.hasAudio) notes.push({ kind: 'silent' });
      else {
        const words = await this.hear(file, from, to, r => progress('listen', r)), fixes = findFixes(words.map(w => w.text), terms), doubts = fixes.filter(f => !f.sure).length;
        captions = groupWords(fixWords(words, fixes.filter(f => f.sure)), CAPTION_STYLES[kit.style]);
        if (!captions.length) notes.push({ kind: 'noSpeech' });
        if (doubts) notes.push({ kind: 'doubts', n: doubts });
      }
    }
    this.signal.throwIfAborted();
    return { project: buildCut(name, media, kit, data, { from, to, fps, framing: frame, captions, language: language ?? '', terms: [] }, say), notes };
  }

  /** Palavras ditas entre dois instantes, contadas a partir do primeiro. */
  async hear(file: Blob, from: number, to: number, progress: (ratio: number) => void): Promise<Word[]> {
    this.transcriber ??= new Transcriber(this.recipe.model, this.cores, this.signal);
    const sound = await readSpeech(file, from, to, this.signal);
    return (await this.transcriber.transcribe({ sound, language: this.recipe.language || null, toEnglish: false }, progress)).words;
  }

  close() { this.finder?.close(); this.transcriber?.close(); }
}

/** Guarda o projeto e a mídia no programa. Vários cortes da mesma gravação dividem um arquivo só. */
export async function keepCut(id: string, project: Project, file: Blob, thumb: string) {
  const [media] = project.media;
  if (!(await storage.keys('files')).includes(media.id)) await storage.put('files', media.id, file);
  await projects.save(id, project, thumb);
}
