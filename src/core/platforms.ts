// Áreas cobertas por botões e textos dos aplicativos de vídeo vertical, em pixels de um quadro de 1080 × 1920.
import type { Project } from './types';

export interface Zone { top: number; bottom: number; left: number; right: number; /** Coluna de botões: largura e onde começa. */ rail?: { width: number; from: number } }
export interface Platform { id: string; label: string; zone: Zone; /** Maior duração aceita, em segundos. */ longest: number; /** De onde vêm as medidas. */ source: string; official: boolean }

const W = 1080, H = 1920;
/** Medidas publicadas para anúncios, que são as mais cautelosas. Cada celular pode mostrar um pouco diferente. As durações são as que valem para qualquer conta. */
export const PLATFORMS: Platform[] = [
  { id: 'shorts', label: 'YouTube Shorts', zone: { top: 288, bottom: 672, left: 48, right: 192 }, longest: 180, source: 'https://services.google.com/fh/files/misc/universalsafezones-youtube.pdf', official: true },
  { id: 'tiktok', label: 'TikTok', zone: { top: 240, bottom: 660, left: 120, right: 120, rail: { width: 180, from: 840 } }, longest: 600, source: 'https://www.socialync.io/tools/safe-zones', official: false },
  { id: 'reels', label: 'Instagram Reels', zone: { top: 269, bottom: 672, left: 65, right: 65 }, longest: 180, source: 'https://www.socialync.io/tools/safe-zones', official: false },
];
export const platformById = (id: string) => PLATFORMS.find(p => p.id === id) ?? null;

export const isVertical = (p: Pick<Project, 'width' | 'height'>) => p.height > p.width * 1.4;

/** Retângulo em frações do quadro, com a origem no canto de cima à esquerda. */
export interface Box { x: number; y: number; width: number; height: number }
export const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** Tudo o que a plataforma cobre, em frações do quadro. */
export function coveredBy({ zone: z }: Platform): Box[] {
  const boxes = [{ x: 0, y: 0, width: 1, height: z.top / H }, { x: 0, y: 1 - z.bottom / H, width: 1, height: z.bottom / H }, { x: 0, y: 0, width: z.left / W, height: 1 }, { x: 1 - z.right / W, y: 0, width: z.right / W, height: 1 }];
  return z.rail ? [...boxes, { x: 1 - z.rail.width / W, y: z.rail.from / H, width: z.rail.width / W, height: 1 - z.rail.from / H }] : boxes;
}

/** Área livre em todas as plataformas ao mesmo tempo. */
export const COMMON_ZONE = { top: Math.max(...PLATFORMS.map(p => p.zone.top)) / H, bottom: Math.max(...PLATFORMS.map(p => p.zone.bottom)) / H, side: Math.max(...PLATFORMS.map(p => Math.max(p.zone.left, p.zone.right, p.zone.rail?.width ?? 0))) / W };
