// Continuidade: compara a imagem dos dois lados de cada corte. Aponta diferenças; se é erro ou escolha, só a pessoa sabe.
import type { Box } from './platforms';
import type { Subject } from './subjects';

const TURNS = 12, LIGHTS = 4, BINS = TURNS * LIGHTS + LIGHTS;
/** As cores como estão, e como seriam com a mesma luz. */
type Colors = readonly [raw: Float64Array, evened: Float64Array];
export interface Sight { /** Cores do cenário, sem as pessoas. */ place: Colors; light: number; /** De frio (negativo) a quente. */ warm: number; /** Cores da roupa ou do pelo de quem mais aparece. */ look: Colors | null; who: 'person' | 'animal' | null; people: number }
export type Break = 'place' | 'light' | 'warm' | 'clothes' | 'fur' | 'who' | 'count';
export const BREAKS: Record<Break, string> = { place: 'O cenário muda', light: 'A luz muda de claro para escuro, ou o contrário', warm: 'A cor da luz muda de fria para quente, ou o contrário', clothes: 'A roupa muda de cor', fur: 'O bicho muda de cor', who: 'Troca quem aparece', count: 'Muda o número de pessoas' };

/** Quanto as cores combinam, de 0 a 1. */
const alike = (a: Colors, b: Colors) => Math.max(...a.map((x, k) => x.reduce((n, v, i) => n + Math.min(v, b[k][i]), 0)));
const bump = (h: Float64Array, r: number, g: number, b: number) => {
  const max = Math.min(255, Math.max(r, g, b)), d = Math.max(r, g, b) - Math.min(r, g, b), level = max / 256 * LIGHTS - 0.5, low = Math.max(0, Math.floor(level)), high = Math.min(LIGHTS - 1, low + 1), up = Math.min(1, Math.max(0, level - low));
  // Divide entre vizinhos: um tom na divisa não pode parecer outro por um triz.
  if (d < 24 || d < Math.max(r, g, b) * 0.15) { h[TURNS * LIGHTS + low] += 1 - up; h[TURNS * LIGHTS + high] += up; return; }
  const top = Math.max(r, g, b), turn = (top === r ? (g - b) / d + 6 : top === g ? (b - r) / d + 2 : (r - g) / d + 4) % 6 * TURNS / 6, near = Math.floor(turn), part = turn - near;
  for (const [hue, share] of [[near % TURNS, 1 - part], [(near + 1) % TURNS, part]]) { h[hue * LIGHTS + low] += share * (1 - up); h[hue * LIGHTS + high] += share * up; }
};
const even = (h: Float64Array) => { const sum = h.reduce((n, v) => n + v, 0); return sum > 0 ? h.map(v => v / sum) : h; };
const evenBoth = ([a, b]: Colors): Colors => [even(a), even(b)];
const within = (b: Box, x: number, y: number) => x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height;

export function sightOf(pixels: Uint8ClampedArray, width: number, height: number, subjects: readonly Subject[]): Sight {
  const bodies = subjects.filter(s => s.kind !== 'face'), main = [...bodies].sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height)[0], empty = () => [new Float64Array(BINS), new Float64Array(BINS)] as const, place = empty(), look = empty();
  // A roupa fica no meio do corpo: nem cabeça, nem braços abertos, nem o fundo em volta.
  const torso = main && (main.kind === 'person' ? { x: main.box.x + main.box.width * 0.28, y: main.box.y + main.box.height * 0.24, width: main.box.width * 0.44, height: main.box.height * 0.3 } : { x: main.box.x + main.box.width * 0.2, y: main.box.y + main.box.height * 0.25, width: main.box.width * 0.6, height: main.box.height * 0.5 });
  const each = (see: (r: number, g: number, b: number, back: boolean, cloth: boolean) => void) => { for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const i = (y * width + x) * 4, fx = (x + 0.5) / width, fy = (y + 0.5) / height; see(pixels[i], pixels[i + 1], pixels[i + 2], !bodies.some(s => within(s.box, fx, fy)), !!torso && within(torso, fx, fy)); } };
  let light = 0, red = 0, blue = 0, all = 0, inTorso = 0;
  each((r, g, b, back) => { if (back) { light += (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255; red += r; blue += b; all++; } });
  // As cores também são comparadas como se a luz fosse a mesma: apagar a lâmpada não troca a parede nem a camisa.
  const gain = Math.min(4, 0.45 / Math.max(0.02, all ? light / all : 0.45));
  each((r, g, b, back, cloth) => { const add = (c: Colors) => { bump(c[0], r, g, b); bump(c[1], r * gain, g * gain, b * gain); }; if (cloth) { add(look); inTorso++; } if (back) add(place); });
  return { place: evenBoth(place), light: all ? light / all : 0, warm: red + blue > 0 ? (red - blue) / (red + blue) : 0, look: inTorso > 30 ? evenBoth(look) : null, who: main ? main.kind === 'animal' ? 'animal' : 'person' : null, people: bodies.filter(s => s.kind === 'person').length };
}

const SAME_PLACE = 0.45, SAME_LOOK = 0.35, LIGHT = 0.16, WARM = 0.14;
/** O que muda de um lado para o outro. Numa troca de cenário, luz e pessoas diferentes são esperadas; a roupa de quem continua, não. */
export function breaksBetween(a: Sight, b: Sight): Break[] {
  const out: Break[] = [], moved = alike(a.place, b.place) < SAME_PLACE, light = Math.abs(a.light - b.light) > LIGHT, warm = Math.abs(a.warm - b.warm) > WARM;
  if (light && !moved) out.push('light');
  if (warm && !moved) out.push('warm');
  if (moved) out.push('place');
  if (a.who && b.who && a.who !== b.who) out.push('who');
  else if (a.who && a.look && b.look && alike(a.look, b.look) < SAME_LOOK) out.push(a.who === 'animal' ? 'fur' : 'clothes');
  if (!moved && a.people !== b.people && a.who === b.who) out.push('count');
  return out;
}
/** Só troca de cenário é o normal de um corte. */
export const isPlainMove = (list: readonly Break[]) => list.every(b => b === 'place');
export const cutKey = (before: string, after: string) => `${before}>${after}`;
