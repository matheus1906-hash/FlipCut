// Pontos de partida de cor. Cada visual vira um nó comum, que pode ser ajustado depois.
import { makeNode } from '../project';
import { FILMS, type FilmCategory } from './films';
import type { ColorNode, Point, Wheel } from '../types';

type Recipe = Partial<Omit<ColorNode, 'curves'>> & { curves?: Partial<ColorNode['curves']> };
export type LookCategory = 'Cinema' | 'Película' | 'Pessoas' | 'Lugares' | 'Criativos' | FilmCategory;
export interface Look { id: string; label: string; category: LookCategory; recipe: Recipe }

const w = (x: number, y: number, level = 0): Wheel => ({ x, y, level });
const curve = (...ys: number[]): Point[] => ys.map((y, i) => ({ x: i / (ys.length - 1), y }));
const FADED = curve(.09, .28, .52, .77, .94);
const PUNCHY = curve(0, .2, .5, .81, 1);

export const LOOKS: Look[] = [
  { id: 'teal-orange', label: 'Azul e laranja', category: 'Cinema', recipe: { lift: w(-.12, -.16), gain: w(.05, .12), contrast: .12, saturation: .1 } },
  { id: 'blockbuster', label: 'Superprodução', category: 'Cinema', recipe: { lift: w(-.18, -.2, -.05), gamma: w(.02, .06), gain: w(.08, .16), curves: { luma: PUNCHY } } },
  { id: 'golden', label: 'Hora dourada', category: 'Lugares', recipe: { temperature: .4, tint: .05, highlights: .2, shadows: .15, saturation: .12 } },
  { id: 'moonlight', label: 'Luar', category: 'Cinema', recipe: { temperature: -.5, exposure: -.18, saturation: -.25, lift: w(-.08, -.1), contrast: .1 } },
  { id: 'day-night', label: 'Dia virando noite', category: 'Cinema', recipe: { exposure: -.45, temperature: -.55, saturation: -.35, highlights: -.4, contrast: .15, vignette: .4 } },
  { id: 'noir', label: 'Noir', category: 'Cinema', recipe: { saturation: -1, contrast: .4, vignette: .45, curves: { luma: PUNCHY } } },
  { id: 'silver', label: 'Prata', category: 'Película', recipe: { saturation: -1, contrast: .05, curves: { luma: FADED } } },
  { id: 'sepia', label: 'Sépia', category: 'Película', recipe: { saturation: -1, curves: { red: curve(.05, .34, .6, .82, 1), blue: curve(0, .16, .38, .62, .85) } } },
  { id: 'bleach', label: 'Sem banho de cor', category: 'Película', recipe: { saturation: -.5, contrast: .35, highlights: .15 } },
  { id: 'faded', label: 'Filme desbotado', category: 'Película', recipe: { saturation: -.2, curves: { luma: FADED } } },
  { id: 'portrait-film', label: 'Filme de retrato', category: 'Película', recipe: { temperature: .1, saturation: -.05, shadows: .2, curves: { luma: curve(.03, .27, .54, .79, .97) } } },
  { id: 'slide-film', label: 'Filme de paisagem', category: 'Película', recipe: { saturation: .35, contrast: .2, curves: { luma: PUNCHY } } },
  { id: 'cross', label: 'Processo cruzado', category: 'Película', recipe: { curves: { red: curve(0, .15, .52, .86, 1), green: curve(.02, .22, .54, .8, .96), blue: curve(.16, .32, .5, .68, .84) } } },
  { id: 'seventies', label: 'Anos 70', category: 'Película', recipe: { temperature: .3, tint: -.08, saturation: -.12, curves: { luma: FADED } } },
  { id: 'eighties', label: 'Anos 80', category: 'Criativos', recipe: { tint: .3, temperature: -.08, saturation: .28, lift: w(.06, -.08) } },
  { id: 'cyber', label: 'Neon urbano', category: 'Criativos', recipe: { lift: w(-.15, -.18), gain: w(-.08, .05), tint: .35, saturation: .35, contrast: .2 } },
  { id: 'matrix', label: 'Verde digital', category: 'Criativos', recipe: { gamma: w(.18, -.12), saturation: -.3, contrast: .22 } },
  { id: 'desert', label: 'Deserto', category: 'Lugares', recipe: { temperature: .5, saturation: -.18, contrast: .18, highlights: .1 } },
  { id: 'arctic', label: 'Ártico', category: 'Lugares', recipe: { temperature: -.35, exposure: .1, saturation: -.3, highlights: .15 } },
  { id: 'forest', label: 'Floresta', category: 'Lugares', recipe: { gamma: w(.05, -.06), saturation: .08, curves: { hueSat: [{ x: .33, y: .68 }, { x: .8, y: .42 }] } } },
  { id: 'ocean', label: 'Oceano', category: 'Lugares', recipe: { gamma: w(-.1, -.06), curves: { hueSat: [{ x: .08, y: .5 }, { x: .55, y: .72 }] } } },
  { id: 'rose', label: 'Rosé', category: 'Pessoas', recipe: { tint: .15, temperature: .12, shadows: .12, saturation: -.08, curves: { luma: FADED } } },
  { id: 'clean', label: 'Limpo e claro', category: 'Pessoas', recipe: { exposure: .12, shadows: .25, highlights: -.1, saturation: .06 } },
  { id: 'drama', label: 'Drama', category: 'Cinema', recipe: { contrast: .35, saturation: -.22, vignette: .35, shadows: -.2 } },
  { id: 'food', label: 'Comida', category: 'Pessoas', recipe: { temperature: .15, exposure: .06, saturation: .2, curves: { hueSat: [{ x: .05, y: .68 }, { x: .33, y: .6 }, { x: .65, y: .42 }] } } },
  { id: 'horror', label: 'Terror', category: 'Cinema', recipe: { saturation: -.55, exposure: -.2, gamma: w(.06, -.08), contrast: .3, vignette: .6 } },
  // Cinema
  { id: 'western', label: 'Faroeste', category: 'Cinema', recipe: { temperature: .42, tint: .06, saturation: -.1, contrast: .22, lift: w(.05, -.04), highlights: -.1 } },
  { id: 'spy', label: 'Espionagem', category: 'Cinema', recipe: { temperature: -.18, saturation: -.28, contrast: .26, lift: w(-.12, -.08), gain: w(.03, .05) } },
  { id: 'scifi', label: 'Ficção científica', category: 'Cinema', recipe: { temperature: -.25, tint: -.06, contrast: .24, gamma: w(-.12, -.04), gain: w(-.04, -.02) } },
  { id: 'romance', label: 'Romance', category: 'Cinema', recipe: { temperature: .2, tint: .1, shadows: .22, highlights: -.08, saturation: .04, gain: w(.05, .05) } },
  { id: 'war', label: 'Guerra', category: 'Cinema', recipe: { saturation: -.55, contrast: .32, temperature: .08, gamma: w(.03, .05), curves: { luma: PUNCHY } } },
  { id: 'fantasy', label: 'Fantasia', category: 'Cinema', recipe: { saturation: .24, shadows: .18, lift: w(-.05, -.14), gain: w(.08, .06), curves: { hueSat: [{ x: .33, y: .64 }, { x: .75, y: .66 }] } } },
  { id: 'neo-noir', label: 'Noir moderno', category: 'Cinema', recipe: { saturation: -.45, contrast: .38, lift: w(-.12, -.2), gain: w(.1, .12), vignette: .35 } },
  { id: 'documentary', label: 'Documentário', category: 'Cinema', recipe: { contrast: .1, saturation: -.12, temperature: .05, shadows: .1 } },
  { id: 'nordic', label: 'Nórdico', category: 'Cinema', recipe: { temperature: -.22, saturation: -.35, exposure: -.05, shadows: .12, curves: { luma: FADED } } },
  { id: 'chase', label: 'Perseguição', category: 'Cinema', recipe: { contrast: .3, temperature: .18, lift: w(-.14, -.12), saturation: .08, curves: { luma: PUNCHY } } },
  { id: 'dream-look', label: 'Sonho', category: 'Cinema', recipe: { shadows: .35, highlights: .15, contrast: -.18, tint: .12, saturation: -.05 } },
  // Película
  { id: 'film-warm', label: 'Película quente', category: 'Película', recipe: { temperature: .16, saturation: .06, curves: { luma: curve(.05, .24, .53, .8, .97), blue: curve(.05, .25, .48, .72, .92) } } },
  { id: 'film-cool', label: 'Película fria', category: 'Película', recipe: { temperature: -.12, saturation: -.04, curves: { luma: curve(.05, .25, .52, .79, .96), red: curve(.02, .23, .49, .76, .97) } } },
  { id: 'film-fast', label: 'Película sensível', category: 'Película', recipe: { contrast: .18, saturation: -.12, shadows: -.05, curves: { luma: curve(.06, .22, .51, .82, .96) } } },
  { id: 'instant', label: 'Foto instantânea', category: 'Película', recipe: { exposure: .06, saturation: -.1, curves: { luma: curve(.1, .32, .58, .8, .93), blue: curve(.16, .34, .54, .72, .86) } } },
  { id: 'expired', label: 'Filme vencido', category: 'Película', recipe: { tint: .18, saturation: -.2, curves: { luma: FADED, green: curve(.1, .28, .5, .74, .94) } } },
  { id: 'home-movie', label: 'Filme caseiro', category: 'Película', recipe: { temperature: .3, saturation: .1, contrast: .15, vignette: .3, curves: { luma: curve(.06, .28, .55, .8, .95) } } },
  { id: 'platinum', label: 'Platina', category: 'Película', recipe: { saturation: -1, shadows: .18, curves: { luma: curve(.06, .3, .56, .8, .95), red: curve(.02, .27, .52, .77, 1) } } },
  { id: 'infra', label: 'Preto e branco infravermelho', category: 'Película', recipe: { saturation: -1, contrast: .3, highlights: .25, curves: { hueLum: [{ x: .33, y: .8 }, { x: .62, y: .3 }] } } },
  { id: 'selenium', label: 'Selênio', category: 'Película', recipe: { saturation: -1, contrast: .15, curves: { blue: curve(.05, .28, .53, .77, 1), green: curve(0, .23, .48, .74, .98) } } },
  // Pessoas e lugares
  { id: 'skin-soft', label: 'Pele suave', category: 'Pessoas', recipe: { exposure: .05, shadows: .15, curves: { hueSat: [{ x: .06, y: .46 }], hueLum: [{ x: .06, y: .58 }] } } },
  { id: 'skin-tan', label: 'Pele dourada', category: 'Pessoas', recipe: { temperature: .15, curves: { hueSat: [{ x: .07, y: .62 }], hueLum: [{ x: .07, y: .47 }] } } },
  { id: 'vlog', label: 'Vlog', category: 'Pessoas', recipe: { exposure: .08, contrast: .08, saturation: .14, temperature: .06, shadows: .12 } },
  { id: 'interview', label: 'Entrevista', category: 'Pessoas', recipe: { contrast: .12, saturation: -.04, temperature: .06, vignette: .18, shadows: .06 } },
  { id: 'wedding-look', label: 'Casamento', category: 'Pessoas', recipe: { exposure: .1, highlights: -.15, shadows: .22, temperature: .1, saturation: -.1 } },
  { id: 'fashion', label: 'Moda', category: 'Pessoas', recipe: { contrast: .22, saturation: -.18, exposure: .06, curves: { hueSat: [{ x: 0, y: .66 }] } } },
  { id: 'gym', label: 'Academia', category: 'Pessoas', recipe: { contrast: .34, saturation: -.22, temperature: -.08, shadows: -.12, curves: { luma: PUNCHY } } },
  { id: 'tropical', label: 'Tropical', category: 'Lugares', recipe: { saturation: .24, exposure: .06, curves: { hueSat: [{ x: .33, y: .66 }, { x: .52, y: .74 }] } } },
  { id: 'autumn', label: 'Outono', category: 'Lugares', recipe: { temperature: .25, curves: { hueHue: [{ x: .25, y: .42 }], hueSat: [{ x: .09, y: .7 }] } } },
  { id: 'winter', label: 'Inverno', category: 'Lugares', recipe: { temperature: -.3, exposure: .08, saturation: -.22, highlights: .12 } },
  { id: 'spring', label: 'Primavera', category: 'Lugares', recipe: { exposure: .1, shadows: .2, tint: .08, saturation: .16 } },
  { id: 'sunset', label: 'Pôr do sol', category: 'Lugares', recipe: { temperature: .45, tint: .16, contrast: .1, lift: w(-.02, -.12), saturation: .18 } },
  { id: 'night-city', label: 'Cidade à noite', category: 'Lugares', recipe: { temperature: -.2, contrast: .24, lift: w(-.08, -.16), gain: w(.1, .08), saturation: .14 } },
  { id: 'storm', label: 'Tempestade', category: 'Lugares', recipe: { exposure: -.15, temperature: -.2, saturation: -.35, contrast: .28, highlights: -.2 } },
  { id: 'drone', label: 'Vista aérea', category: 'Lugares', recipe: { contrast: .2, saturation: .18, shadows: .08, highlights: -.18 } },
  { id: 'night-sky', label: 'Céu noturno', category: 'Lugares', recipe: { temperature: -.3, contrast: .3, shadows: .1, saturation: .1, lift: w(-.04, -.14) } },
  // Criativos
  { id: 'red-only', label: 'Só o vermelho', category: 'Criativos', recipe: { curves: { hueSat: [{ x: 0, y: .6 }, { x: .08, y: 0 }, { x: .5, y: 0 }, { x: .92, y: 0 }] } } },
  { id: 'blue-only', label: 'Só o azul', category: 'Criativos', recipe: { curves: { hueSat: [{ x: .1, y: 0 }, { x: .45, y: 0 }, { x: .6, y: .62 }, { x: .75, y: 0 }] } } },
  { id: 'candy', label: 'Doce', category: 'Criativos', recipe: { exposure: .12, saturation: .3, tint: .2, shadows: .25, contrast: -.08 } },
  { id: 'vapor', label: 'Vaporwave', category: 'Criativos', recipe: { tint: .4, temperature: -.2, saturation: .2, lift: w(.02, -.2), gain: w(.1, .02), curves: { luma: FADED } } },
  { id: 'toxic', label: 'Tóxico', category: 'Criativos', recipe: { tint: -.4, saturation: .15, contrast: .2, gamma: w(-.02, .1) } },
  { id: 'fire-look', label: 'Brasa', category: 'Criativos', recipe: { temperature: .6, tint: .12, contrast: .25, lift: w(.1, .06), exposure: -.05 } },
  { id: 'ice', label: 'Gelo', category: 'Criativos', recipe: { temperature: -.6, exposure: .1, contrast: .18, saturation: -.15 } },
  { id: 'gameshow', label: 'Programa de TV', category: 'Criativos', recipe: { saturation: .32, contrast: .22, exposure: .06 } },
  { id: 'hdr-look', label: 'Detalhe em tudo', category: 'Criativos', recipe: { shadows: .45, highlights: -.4, contrast: .15, saturation: .12 } },
];

LOOKS.push(...FILMS.map(f => ({ id: `film-${f.id}`, label: f.label, category: f.category, recipe: { film: f.id } })));

export function nodeFromLook(look: Look): ColorNode {
  const node = makeNode(look.label);
  const { curves, ...rest } = structuredClone(look.recipe);
  return { ...node, ...rest, curves: { ...node.curves, ...curves } };
}
