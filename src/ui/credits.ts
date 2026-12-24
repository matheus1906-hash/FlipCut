import type { Project } from '../core/types';
import { tr } from '../i18n';
import { messageOf, toast } from './dom';

/** Créditos das músicas que estão na linha do tempo. As que só ficaram na biblioteca não entram. */
export function creditsOf(p: Project): string[] {
  const used = new Set(p.tracks.flatMap(t => t.clips.flatMap(c => c.sides.map(s => s?.mediaId))));
  return [...new Set(p.media.filter(m => m.credit && used.has(m.id)).map(m => m.credit!))];
}
export function copyCredits(p: Project) {
  navigator.clipboard.writeText([tr('Músicas:'), ...creditsOf(p)].join('\n')).then(() => toast(tr('Créditos copiados. Cole na descrição do vídeo.')), (e: unknown) => toast(messageOf(e)));
}
