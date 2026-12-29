import { SCENES, fillScene } from '../../src/core/catalog/scenes';
import { makeClip, makeSide, newProject } from '../../src/core/project';
import { validateProject } from '../../src/core/validate';
import type { Media } from '../../src/core/types';
import { Renderer } from '../../src/engine/renderer';
import { Stage3D } from '../../src/engine/stage3d';

const [W, H] = [320, 180];
const photo = new OffscreenCanvas(W, H), g = photo.getContext('2d')!;
const light = g.createLinearGradient(0, 0, W, H);
light.addColorStop(0, '#1d3f8f'); light.addColorStop(1, '#e08a4a');
g.fillStyle = light; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.font = '700 60px sans-serif'; g.fillText('TOPO', 60, 70);
const media: Media = { id: 'foto', name: 'foto', kind: 'image', size: 1, duration: 0, width: W, height: H, hasAudio: false, thumb: '' };

const canvas = document.createElement('canvas');
const renderer = new Renderer(canvas, () => null);
const ready = Stage3D.create(SCENES.map(x => x.make()), () => null).then(s => { renderer.scenes = s; });

/** Desenha uma cena e devolve uma cópia, mostrada na página. */
function draw(id: string, t: number) {
  const scene = fillScene(SCENES.find(x => x.id === id)!.make(), ['foto'], id === 'title-gold' ? '日本 FlipCut' : undefined);
  const p = { ...newProject(), width: W, height: H, media: [media] };
  p.tracks.find(x => x.kind === 'main')!.clips = [makeClip(makeSide(null, { scene, duration: 5 }))];
  validateProject(structuredClone(p));
  renderer.render(p, t, () => ({ image: photo, width: W, height: H }));
  const copy = document.createElement('canvas');
  copy.width = W; copy.height = H;
  const c = copy.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(canvas, 0, 0);
  return { copy, data: c.getImageData(0, 0, W, H).data };
}

await ready;
Object.assign(window, { bench: {
  ids: () => SCENES.map(s => s.id),
  /** Cada cena precisa aparecer, ter mais que uma cor e sair idêntica quando redesenhada fora de ordem. */
  check(ids: string[]) {
    const problems: string[] = [];
    for (const id of ids) {
      try {
        const shadesOf = ({ data }: ReturnType<typeof draw>) => { const s = new Set<number>(); for (let i = 0; i < data.length; i += 4) s.add(data[i] >> 4 << 8 | data[i + 1] >> 4 << 4 | data[i + 2] >> 4); return s.size; };
        // Entre um raio e outro o céu fica escuro: vale o primeiro momento em que algo aparece.
        const at = [2.2, 1.9, 1.6, 1.3, 1, 0.7].find(t => shadesOf(draw(id, t)) >= 8) ?? 2.2;
        const first = draw(id, at), shades = shadesOf(first);
        draw(id, 0.3);
        const again = draw(id, at);
        const drift = first.data.reduce((m, v, i) => Math.max(m, Math.abs(v - again.data[i])), 0);
        if (shades < 8) problems.push(`${id}: quase vazia (${shades} cores)`);
        if (drift > 6) problems.push(`${id}: muda ao redesenhar (${drift})`);
        document.body.append(first.copy);
      } catch (e) { problems.push(`${id}: ${(e as Error).message}`); }
    }
    return problems;
  },
} });
