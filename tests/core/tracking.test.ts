import { describe, expect, it } from 'vitest';
import { PointTracker, goodSpots, isTrackable, motionOf, sceneShift, shrink, steady, thin, type Gray } from '../../src/core/tracking';

const W = 320, H = 180;
/** Textura contínua que pode ser deslocada em frações de pixel. */
const picture = (dx: number, dy: number, light = 1): Gray => {
  const data = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = x - dx, v = y - dy; data[y * W + x] = light * (120 + 40 * Math.sin(u * 0.21 + Math.sin(v * 0.13) * 2) + 35 * Math.cos(v * 0.17 + u * 0.05) + 25 * Math.sin((u * u + v * v) * 0.0009)); }
  return { width: W, height: H, data };
};

describe('rastreio de ponto', () => {
  it('segue o movimento com precisão menor que um pixel, mesmo com a luz mudando', () => {
    const tracker = new PointTracker(picture(0, 0), 150, 90);
    let worst = 0;
    for (let i = 1; i <= 40; i++) { const dx = 30 * Math.sin(i / 9), dy = i * 0.9, at = tracker.next(picture(dx, dy, 1 - i * 0.008)); worst = Math.max(worst, Math.hypot(at.x - 150 - dx, at.y - 90 - dy)); }
    expect(worst).toBeLessThan(1);
  });
  it('tremor forte: a cena inteira mostra o caminho para o ponto', () => {
    const at = (i: number) => [24 * Math.sin(i * 0.9), 16 * Math.cos(i * 1.3)] as const, tracker = new PointTracker(picture(...at(0)), 150 + at(0)[0], 90 + at(0)[1]);
    let worst = 0;
    for (let i = 1; i <= 30; i++) { const now = picture(...at(i)), found = tracker.next(now, sceneShift(shrink(picture(...at(i - 1))), shrink(now))); worst = Math.max(worst, Math.hypot(found.x - 150 - at(i)[0], found.y - 90 - at(i)[1])); }
    expect(worst).toBeLessThan(1.5);
  });
  it('avisa quando perde o ponto e recusa área lisa', () => {
    const tracker = new PointTracker(picture(0, 0), 150, 90), noise: Gray = { width: W, height: H, data: Float32Array.from({ length: W * H }, (_, i) => (i * 7919 % 251)) };
    expect(tracker.next(noise).sure).toBeLessThan(0.5);
    expect(isTrackable({ width: W, height: H, data: new Float32Array(W * H).fill(80) }, 100, 90)).toBe(false);
    expect(isTrackable(picture(0, 0), 150, 90)).toBe(true);
  });
  it('dois pontos dão giro e tamanho, inclusive passando de meia-volta', () => {
    const path = Array.from({ length: 30 }, (_, i) => { const a = i * 0.2, r = 0.1 * (1 + i / 29); return { t: i / 30, points: [{ x: 0.5, y: 0.5 }, { x: 0.5 + Math.cos(a) * r / 2, y: 0.5 + Math.sin(a) * r }] }; });
    const last = motionOf(path, 2).at(-1)!;
    expect(last.rotation).toBeCloseTo(29 * 0.2 * 180 / Math.PI, 3);
    expect(last.scale).toBeCloseTo(2, 3);
  });
  it('estabiliza: travado anula tudo; suave mantém a panorâmica', () => {
    const motion = Array.from({ length: 90 }, (_, i) => ({ t: i / 30, x: i * 0.002 + (i % 2 ? 0.004 : -0.004), y: 0, scale: 1, rotation: 0 }));
    const locked = steady(motion, true, 15, 16 / 9), soft = steady(motion, false, 15, 16 / 9);
    const after = (r: typeof soft) => motion.map((m, i) => m.x + r.shift[i].x / r.zoom);
    expect(Math.max(...after(locked)) - Math.min(...after(locked))).toBeLessThan(1e-9);
    const path = after(soft), jumps = path.slice(1).map((v, i) => Math.abs(v - path[i] - 0.002));
    expect(Math.max(...jumps.slice(20, 60))).toBeLessThan(0.0008);
    expect(path[70] - path[20]).toBeCloseTo(0.1, 2);
  });
  it('um ponto que foge dos outros não atrapalha o conjunto', () => {
    const start = [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3], [0, 0]].map(([x, y]) => ({ x, y }));
    const path = Array.from({ length: 20 }, (_, i) => ({ t: i / 30, points: start.map((p, k) => ({ x: p.x + i * 0.001 + (k === 4 ? i * 0.02 : 0), y: p.y })) }));
    const last = motionOf(path, 1.5, { x: 0, y: 0 }).at(-1)!;
    expect(last.x).toBeCloseTo(0.019, 5);
    expect(last.rotation).toBeCloseTo(0, 5);
  });
  it('acha cantos sozinho', () => { expect(goodSpots(picture(0, 0)).length).toBeGreaterThan(8); expect(goodSpots({ width: W, height: H, data: new Float32Array(W * H) })).toHaveLength(0); });
  it('simplifica sem sair do caminho', () => {
    const line = Array.from({ length: 200 }, (_, i): [number, number] => [i / 30, i < 100 ? i : 200 - i]);
    expect(thin(line, 0.01)).toHaveLength(3);
  });
});
