import { AudioMixer } from './audio';
import { LoudnessMeter } from '../core/loudness';
import { projectDuration } from '../core/project';
import type { Project } from '../core/types';
import type { Library } from './library';
import { openInput } from './input';

const BLOCK = 10;

/** Mistura o projeto inteiro, sem tocar, e mede o volume percebido e o pico. */
export async function measureLoudness(p: Project, lib: Library, onProgress: (ratio: number) => void): Promise<{ lufs: number | null; peak: number }> {
  const inputs = new Map<string, ReturnType<typeof openInput>>(), meter = new LoudnessMeter(), end = projectDuration(p);
  try {
    const mixer = new AudioMixer(p, async id => {
      const file = lib.files.get(id);
      if (!file) return null;
      if (!inputs.has(id)) inputs.set(id, openInput(file));
      return inputs.get(id)!.getPrimaryAudioTrack();
    });
    for (let t = 0; t < end; t += BLOCK) {
      const block = await mixer.render(t, Math.min(end, t + BLOCK));
      meter.add([block.getChannelData(0), block.getChannelData(1)]);
      onProgress(Math.min(1, (t + BLOCK) / end));
    }
    return { lufs: meter.lufs, peak: meter.peak };
  } finally { for (const i of inputs.values()) i.dispose(); }
}
