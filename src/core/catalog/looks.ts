// Pontos de partida de cor. Cada visual vira um nó comum, que pode ser ajustado depois.
import { makeNode } from '../project';
import type { ColorNode, Point, Wheel } from '../types';

type Recipe = Partial<Omit<ColorNode, 'curves'>> & { curves?: Partial<ColorNode['curves']> };
export interface Look { id: string; label: string; recipe: Recipe }

const w = (x: number, y: number, level = 0): Wheel => ({ x, y, level });
const curve = (...ys: number[]): Point[] => ys.map((y, i) => ({ x: i / (ys.length - 1), y }));
const FADED = curve(.09, .28, .52, .77, .94);
const PUNCHY = curve(0, .2, .5, .81, 1);

export const LOOKS: Look[] = [
  { id: 'teal-orange', label: 'Azul e laranja', recipe: { lift: w(-.12, -.16), gain: w(.05, .12), contrast: .12, saturation: .1 } },
  { id: 'blockbuster', label: 'Superprodução', recipe: { lift: w(-.18, -.2, -.05), gamma: w(.02, .06), gain: w(.08, .16), curves: { luma: PUNCHY } } },
  { id: 'golden', label: 'Hora dourada', recipe: { temperature: .4, tint: .05, highlights: .2, shadows: .15, saturation: .12 } },
  { id: 'moonlight', label: 'Luar', recipe: { temperature: -.5, exposure: -.18, saturation: -.25, lift: w(-.08, -.1), contrast: .1 } },
  { id: 'day-night', label: 'Dia virando noite', recipe: { exposure: -.45, temperature: -.55, saturation: -.35, highlights: -.4, contrast: .15, vignette: .4 } },
  { id: 'noir', label: 'Noir', recipe: { saturation: -1, contrast: .4, vignette: .45, curves: { luma: PUNCHY } } },
  { id: 'silver', label: 'Prata', recipe: { saturation: -1, contrast: .05, curves: { luma: FADED } } },
  { id: 'sepia', label: 'Sépia', recipe: { saturation: -1, curves: { red: curve(.05, .34, .6, .82, 1), blue: curve(0, .16, .38, .62, .85) } } },
  { id: 'bleach', label: 'Sem banho de cor', recipe: { saturation: -.5, contrast: .35, highlights: .15 } },
  { id: 'faded', label: 'Filme desbotado', recipe: { saturation: -.2, curves: { luma: FADED } } },
  { id: 'portrait-film', label: 'Filme de retrato', recipe: { temperature: .1, saturation: -.05, shadows: .2, curves: { luma: curve(.03, .27, .54, .79, .97) } } },
  { id: 'slide-film', label: 'Filme de paisagem', recipe: { saturation: .35, contrast: .2, curves: { luma: PUNCHY } } },
  { id: 'cross', label: 'Processo cruzado', recipe: { curves: { red: curve(0, .15, .52, .86, 1), green: curve(.02, .22, .54, .8, .96), blue: curve(.16, .32, .5, .68, .84) } } },
  { id: 'seventies', label: 'Anos 70', recipe: { temperature: .3, tint: -.08, saturation: -.12, curves: { luma: FADED } } },
  { id: 'eighties', label: 'Anos 80', recipe: { tint: .3, temperature: -.08, saturation: .28, lift: w(.06, -.08) } },
  { id: 'cyber', label: 'Neon urbano', recipe: { lift: w(-.15, -.18), gain: w(-.08, .05), tint: .35, saturation: .35, contrast: .2 } },
  { id: 'matrix', label: 'Verde digital', recipe: { gamma: w(.18, -.12), saturation: -.3, contrast: .22 } },
  { id: 'desert', label: 'Deserto', recipe: { temperature: .5, saturation: -.18, contrast: .18, highlights: .1 } },
  { id: 'arctic', label: 'Ártico', recipe: { temperature: -.35, exposure: .1, saturation: -.3, highlights: .15 } },
  { id: 'forest', label: 'Floresta', recipe: { gamma: w(.05, -.06), saturation: .08, curves: { hueSat: [{ x: .33, y: .68 }, { x: .8, y: .42 }] } } },
  { id: 'ocean', label: 'Oceano', recipe: { gamma: w(-.1, -.06), curves: { hueSat: [{ x: .08, y: .5 }, { x: .55, y: .72 }] } } },
  { id: 'rose', label: 'Rosé', recipe: { tint: .15, temperature: .12, shadows: .12, saturation: -.08, curves: { luma: FADED } } },
  { id: 'clean', label: 'Limpo e claro', recipe: { exposure: .12, shadows: .25, highlights: -.1, saturation: .06 } },
  { id: 'drama', label: 'Drama', recipe: { contrast: .35, saturation: -.22, vignette: .35, shadows: -.2 } },
  { id: 'food', label: 'Comida', recipe: { temperature: .15, exposure: .06, saturation: .2, curves: { hueSat: [{ x: .05, y: .68 }, { x: .33, y: .6 }, { x: .65, y: .42 }] } } },
  { id: 'horror', label: 'Terror', recipe: { saturation: -.55, exposure: -.2, gamma: w(.06, -.08), contrast: .3, vignette: .6 } },
];

export function nodeFromLook(look: Look): ColorNode {
  const node = makeNode(look.label);
  const { curves, ...rest } = structuredClone(look.recipe);
  return { ...node, ...rest, curves: { ...node.curves, ...curves } };
}
