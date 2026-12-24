// Lê os quadros do clipe e segue os pontos escolhidos.
import { CanvasSink } from 'mediabunny';
import { valueAt } from '../core/animate';
import { agree, goodSpots, isTrackable, PointTracker, sceneShift, shrink, toGray, type Gray, type Path } from '../core/tracking';
import type { Media, Side } from '../core/types';
import { openInput } from './input';

const LONG_SIDE = 640, MOST = 7200, STRAY = 3;
export interface Point { x: number; y: number }
export interface TrackJob { media: Media; file: Blob; side: Side; /** Trecho, em segundos a partir do início do clipe. */ from: number; to: number; fps: number; /** Pontos em frações da imagem; vazio escolhe sozinho. */ points: Point[]; /** Proporção da tela. */ aspect: number }
export interface Tracked { path: Path[]; /** Até onde deu para seguir. */ until: number; complete: boolean }

/** Onde um ponto da imagem aparece na tela, em frações a partir do centro. */
export function onScreen(p: Point, media: Media, side: Side, t: number, aspect: number): Point {
  const own = media.width / media.height, width = own > aspect ? 1 : own / aspect, height = own > aspect ? aspect / own : 1, scale = valueAt(side, 'scale', t);
  const x = (p.x - 0.5) * width * scale * (side.mirror ? -1 : 1) * aspect, y = (p.y - 0.5) * height * scale, a = valueAt(side, 'rotation', t) * Math.PI / 180;
  return { x: (x * Math.cos(a) - y * Math.sin(a)) / aspect + valueAt(side, 'x', t), y: x * Math.sin(a) + y * Math.cos(a) + valueAt(side, 'y', t) };
}

export async function follow(job: TrackJob, onFrame: (image: CanvasImageSource, points: Point[], ratio: number) => void, signal: AbortSignal): Promise<Tracked> {
  const { media, side, from, to, aspect } = job, k = LONG_SIDE / Math.max(media.width, media.height, LONG_SIDE), w = Math.round(media.width * k), h = Math.round(media.height * k);
  const input = openInput(job.file);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('este arquivo não tem imagem para analisar');
    const canvas = new OffscreenCanvas(w, h), g = canvas.getContext('2d', { willReadFrequently: true })!, first = await track.getFirstTimestamp();
    const count = Math.max(2, Math.min(MOST, Math.floor((to - from) * Math.min(60, job.fps)))), step = (to - from) / count;
    const sink = new CanvasSink(track, { width: w, height: h, fit: 'fill', poolSize: 2 }), times = Array.from({ length: count }, (_, i) => first + side.in + (from + i * step) * side.speed);
    let trackers: PointTracker[] = [], start: Point[] = [], small: Gray | null = null, lost = 0, i = -1;
    const path: Path[] = [];
    for await (const shot of sink.canvasesAtTimestamps(times)) {
      signal.throwIfAborted();
      i++;
      if (!shot) continue;
      g.drawImage(shot.canvas, 0, 0);
      const gray: Gray = toGray(g.getImageData(0, 0, w, h).data, w, h), tiny = shrink(gray);
      if (!trackers.length) {
        const chosen = job.points.length ? job.points.map(p => ({ x: p.x * w, y: p.y * h })) : goodSpots(gray);
        if (!chosen.length || chosen.some(p => !isTrackable(gray, p.x, p.y))) throw new Error('este lugar é liso demais para seguir; escolha um canto ou uma marca com contraste');
        start = chosen;
        trackers = chosen.map(p => new PointTracker(gray, p.x, p.y));
      } else {
        const hint = sceneShift(small!, tiny);
        for (const x of trackers) x.next(gray, hint);
        if (!job.points.length && trackers.length > 3) {
          // Estabilizando, todos os pontos são da mesma cena: quem se perdeu volta para o lugar.
          const together = agree(start, trackers.map(x => x.at));
          for (const [n, x] of trackers.entries()) { const want = together.apply(start[n]); if (Math.hypot(want.x - x.at.x, want.y - x.at.y) > STRAY) x.moveTo(want.x, want.y); }
        }
      }
      small = tiny;
      const points = trackers.map(({ at }) => ({ x: at.x / w, y: at.y / h })), t = from + i * step;
      // Com poucos pontos, perder um já estraga o caminho; com muitos, os que sobram bastam.
      const sure = trackers.filter(x => x.at.sure > 0.5).length;
      lost = sure >= (trackers.length > 3 ? 3 : trackers.length) ? 0 : lost + step;
      if (lost > 0.4) { const until = t - lost; return { path: path.filter(p => p.t <= until), until, complete: false }; }
      path.push({ t, points: points.map(p => onScreen(p, media, side, t, aspect)) });
      if (i % 3 === 0) { onFrame(canvas, points, i / count); await new Promise(done => setTimeout(done)); }
    }
    return { path, until: to, complete: true };
  } finally { input.dispose(); }
}
