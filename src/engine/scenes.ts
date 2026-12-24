import { activeSide } from '../core/project';
import type { Scene3D } from '../core/scene';
import type { Project } from '../core/types';
import type { Renderer } from './renderer';
import type { Stage3D } from './stage3d';

export const scenesOf = (p: Project): Scene3D[] => p.tracks.flatMap(t => t.clips).flatMap(c => activeSide(c).scene ?? []);

/** Prepara o desenho 3D só quando o projeto usa alguma cena: o motor é pesado e quase todo projeto vive sem ele. */
export async function attachScenes(renderer: Renderer, p: Project, modelOf: (id: string) => Blob | null) {
  const scenes = scenesOf(p);
  if (!scenes.length) return;
  if (renderer.scenes) return (renderer.scenes as Stage3D).prepare(scenes, modelOf);
  const { Stage3D: Stage } = await import('./stage3d');
  const stage = await Stage.create(scenes, modelOf);
  // Outra chamada pode ter terminado antes.
  if (renderer.scenes) stage.dispose(); else renderer.scenes = stage;
}
