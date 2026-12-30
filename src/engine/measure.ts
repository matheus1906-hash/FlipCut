import { AudioMixer } from './audio';
import { projectDuration } from '../core/project';
import { SoundProbe, type Heard } from '../core/sound-check';
import { setGain } from '../core/voice';
import type { Channel, Project } from '../core/types';
import type { Library } from './library';
import { openInput } from './input';

const BLOCK = 10;
/** Diferença que ninguém escuta. */
const CLOSE = 0.3;

/** Mistura o projeto inteiro, sem tocar, e mede volume, picos, lados e silêncio. */
export async function measureSound(p: Project, lib: Pick<Library, 'files'>, onProgress: (ratio: number) => void, signal?: AbortSignal): Promise<Heard> {
  const inputs = new Map<string, ReturnType<typeof openInput>>(), probe = new SoundProbe(), end = projectDuration(p);
  try {
    const mixer = new AudioMixer(p, async id => {
      const file = lib.files.get(id);
      if (!file) return null;
      if (!inputs.has(id)) inputs.set(id, openInput(file));
      return inputs.get(id)!.getPrimaryAudioTrack();
    });
    for (let t = 0; t < end; t += BLOCK) {
      signal?.throwIfAborted();
      const block = await mixer.render(t, Math.min(end, t + BLOCK));
      probe.add([block.getChannelData(0), block.getChannelData(1)]);
      onProgress(Math.min(1, (t + BLOCK) / end));
    }
    return probe.result;
  } finally { for (const i of inputs.values()) i.dispose(); }
}

/** Mede e, com um alvo em LUFS, calcula o volume geral que chega nele. Não muda o projeto: devolve o canal geral pronto. */
export async function levelSound(project: Project, lib: Pick<Library, 'files'>, target: number | null, onProgress: (ratio: number) => void, signal?: AbortSignal): Promise<{ heard: Heard; master: Pick<Channel, 'volume' | 'audio'> }> {
  const p = structuredClone(project);
  let heard = await measureSound(p, lib, onProgress, signal);
  // O limitador muda o volume percebido: a segunda passada corrige o que ele tirou.
  for (let turn = 0; target !== null && turn < 2 && heard.lufs !== null && Math.abs(target - heard.lufs) > CLOSE; turn++) {
    setGain(p.master, target - heard.lufs, heard.peak);
    heard = await measureSound(p, lib, onProgress, signal);
  }
  return { heard, master: { volume: p.master.volume, audio: p.master.audio } };
}
