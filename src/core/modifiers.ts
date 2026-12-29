// Pilha de modificadores: cada um recebe uma malha e devolve outra. A malha original nunca se perde, e tudo pode ser mudado depois.
import { keyedAt } from './animate';
import { p, u, type EffectParam } from './catalog/define';
import { add, areaNormal, bevel, bisect, clean, cross, edgesOf, ends, faceCenter, faceNormal, join, mirror, mix, move, mul, pointNormals, relax, size, solidify, sub, subdivide, triangulate, unit, weld, wireframe, type Mesh, type V3 } from './mesh';
import { clouds, dice } from './noise';
import type { Keyframe } from './types';

export interface Modifier { type: string; on: boolean; values: number[]; /** Objeto usado como ferramenta ou trilho. */ target: string;
  /** Animação de cada valor; lista vazia é valor fixo. */
  keys: Keyframe[][] }
export interface Context {
  t: number;
  /** Malha do objeto escolhido como alvo, já no espaço deste. */
  other: Mesh | null;
}
export type ModifierGroup = 'Gerar' | 'Deformar' | 'Espalhar';
export interface ModifierType {
  id: string; label: string; group: ModifierGroup; params: EffectParam[];
  /** Muda com o tempo: a malha é refeita a cada quadro. */
  moves?: (v: number[]) => boolean;
  /** Que tipo de alvo pede. */
  needs?: 'mesh' | 'path';
  apply: (m: Mesh, v: number[], c: Context) => Mesh;
}
/** Acima disto a pilha para de crescer, para um número alto demais não travar o computador. */
export const MAX_POINTS = 400_000;

const n = (label: string, initial: number, min: number, max: number) => u('', label, initial, min, max);
const deg = (label: string, initial: number, min = -360, max = 360) => u('°', label, initial, min, max);
const pick = (label: string, steps: string[], initial = 0): EffectParam => ({ label, initial, min: 0, max: steps.length - 1, steps });
const yes = (label: string, initial = 1) => pick(label, ['Não', 'Sim'], initial);
const axis = (initial = 1) => pick('Eixo', ['X', 'Y', 'Z'], initial);
const RAD = Math.PI / 180;

const span = (m: Mesh, a: number) => m.points.reduce(([low, high], q) => [Math.min(low, q[a]), Math.max(high, q[a])], [Infinity, -Infinity]);
/** Muda os pontos com os eixos trocados de lugar: `a` é o principal. */
const along = (m: Mesh, a: number, fn: (x: number, y: number, main: number) => [number, number, number]): Mesh => move(m, q => {
  const [b, c] = [(a + 1) % 3, (a + 2) % 3], [x, y, main] = fn(q[b], q[c], q[a]), out: V3 = [0, 0, 0];
  out[b] = x; out[c] = y; out[a] = main;
  return out;
});
const push = (m: Mesh, amount: (q: V3, i: number) => number): Mesh => { const normals = pointNormals(m); return move(m, (q, i) => add(q, mul(normals[i], amount(q, i)))); };
const turned = (q: V3, a: number, angle: number): V3 => { const [b, c] = [(a + 1) % 3, (a + 2) % 3], out = [...q] as V3, [s, k] = [Math.sin(angle), Math.cos(angle)]; out[b] = q[b] * k - q[c] * s; out[c] = q[b] * s + q[c] * k; return out; };
const repeat = (m: Mesh, count: number, place: (q: V3, i: number) => V3) => join(...Array.from({ length: Math.min(count, Math.ceil(MAX_POINTS / Math.max(1, m.points.length))) }, (_, i) => move(m, q => place(q, i))));

/** Pontos espalhados pela superfície, mais onde a face é maior. */
function scatter(m: Mesh, count: number, seed: number) {
  const areas = m.faces.map(f => size(areaNormal(m, f)) / 2), total = areas.reduce((a, b) => a + b, 0), out: { at: V3; normal: V3 }[] = [];
  let f = 0, passed = areas[0] ?? 0;
  for (let i = 0; i < count && total; i++) {
    const want = (i + dice(i, 1, 0, seed)) / count * total;
    while (passed < want && f < areas.length - 1) passed += areas[++f];
    const tris = triangulate(m, m.faces[f]), [a, b, c] = tris[Math.floor(dice(i, 2, 0, seed) * tris.length)].map(k => m.points[k]);
    let [x, y] = [dice(i, 3, 0, seed), dice(i, 4, 0, seed)];
    if (x + y > 1) [x, y] = [1 - x, 1 - y];
    out.push({ at: add(a, add(mul(sub(b, a), x), mul(sub(c, a), y))), normal: faceNormal(m, m.faces[f]) });
  }
  return out;
}
/** Ponto, direção e lado de um caminho, medidos pela distância percorrida. */
export function along3(path: V3[], k: number): { at: V3; forward: V3 } {
  if (path.length < 2) return { at: path[0] ?? [0, 0, 0], forward: [1, 0, 0] };
  const lengths = path.slice(1).map((q, i) => size(sub(q, path[i]))), total = lengths.reduce((a, b) => a + b, 0);
  let left = k * total, i = 0;
  while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++];
  const forward = unit(sub(path[i + 1], path[i]));
  return { at: add(path[i], mul(forward, left)), forward };
}

export const MODIFIERS: ModifierType[] = [
  { id: 'array', label: 'Repetir em linha', group: 'Gerar', params: [n('Quantas', 3, 1, 60), n('Passo em X', 1.1, -5, 5), n('Passo em Y', 0, -5, 5), n('Passo em Z', 0, -5, 5), deg('Giro por cópia', 0), p('Tamanho por cópia', 1, 0.5, 1.5)],
    apply: (m, [count, x, y, z, turn, grow]) => { const [w, h, d] = [0, 1, 2].map(a => { const [low, high] = span(m, a); return high - low; }); return repeat(m, Math.round(count), (q, i) => add(mul(turned(q, 1, turn * RAD * i), grow ** i), [x * w * i, y * (h || 1) * i, z * (d || 1) * i])); } },
  { id: 'radial', label: 'Repetir em roda', group: 'Gerar', params: [n('Quantas', 6, 2, 90), n('Raio', 1, 0, 10), axis(), deg('Arco', 360, 10, 360), n('Subida por volta', 0, -10, 10)],
    apply: (m, [count, r, a, arc, climb]) => { const k = Math.round(count), b = (Math.round(a) + 1) % 3; return repeat(m, k, (q, i) => { const s = [...q] as V3; s[b] += r; const out = turned(s, Math.round(a), i / (arc >= 360 ? k : k - 1) * arc * RAD); out[Math.round(a)] += climb * i / k; return out; }); } },
  { id: 'mirror', label: 'Espelhar', group: 'Gerar', params: [yes('Em X'), yes('Em Y', 0), yes('Em Z', 0), yes('Cortar o que passa do espelho')],
    apply: (m, [x, y, z, cut]) => [x, y, z].reduce((out, on, a) => { if (on < 0.5) return out; const normal: V3 = [0, 0, 0]; normal[a] = 1; return mirror(cut > 0.5 ? bisect(out, [0, 0, 0], normal) : out, a as 0 | 1 | 2); }, m) },
  { id: 'subdivide', label: 'Subdividir', group: 'Gerar', params: [n('Vezes', 2, 1, 5), yes('Arredondar')],
    apply: (m, [times, smooth]) => { let out = m; for (let i = 0; i < Math.round(times) && out.points.length * 4 < MAX_POINTS; i++) out = subdivide(out, smooth > 0.5); return out; } },
  { id: 'bevel', label: 'Chanfrar arestas', group: 'Gerar', params: [n('Largura', 0.08, 0, 1), n('Camadas', 1, 1, 3)], apply: (m, [w, times]) => { let out = m; for (let i = 0; i < Math.round(times) && w > 1e-4; i++) out = bevel(out, i ? w / 3 ** i : w); return out; } },
  { id: 'solidify', label: 'Dar espessura', group: 'Gerar', params: [n('Espessura', 0.1, 0, 2), n('Lado', -1, -1, 1)], apply: (m, [w, side]) => w > 1e-5 ? solidify(m, w, side) : m },
  { id: 'wireframe', label: 'Só as arestas', group: 'Gerar', params: [n('Espessura', 0.06, 0.005, 0.5)], apply: (m, [w]) => wireframe(m, w) },
  { id: 'bisect', label: 'Cortar com plano', group: 'Gerar', params: [axis(), n('Altura do corte', 0, -5, 5), yes('Guardar o outro lado', 0), yes('Tampar')],
    apply: (m, [a, at, other, fill]) => { const normal: V3 = [0, 0, 0], place: V3 = [0, 0, 0]; normal[Math.round(a)] = other > 0.5 ? -1 : 1; place[Math.round(a)] = at; return bisect(m, place, normal, fill > 0.5); } },
  { id: 'weld', label: 'Soldar pontos', group: 'Gerar', params: [n('Distância', 0.01, 0.0001, 0.5)], apply: (m, [reach]) => weld(m, reach) },
  { id: 'reduce', label: 'Reduzir detalhes', group: 'Gerar', params: [n('Tamanho dos blocos', 0.12, 0.01, 1)],
    apply: (m, [cell]) => { const groups = new Map<string, V3[]>(), key = (q: V3) => q.map(v => Math.round(v / cell)).join(); for (const q of m.points) { const k = key(q), g = groups.get(k); if (g) g.push(q); else groups.set(k, [q]); }
      const centers = new Map([...groups].map(([k, list]) => [k, mul(list.reduce(add, [0, 0, 0] as V3), 1 / list.length)])); return weld(move({ points: m.points, faces: m.faces.flatMap(f => triangulate(m, f)) }, q => centers.get(key(q))!), 1e-7); } },
  { id: 'triangulate', label: 'Triangular', group: 'Gerar', params: [], apply: m => ({ points: m.points, faces: m.faces.flatMap(f => triangulate(m, f)) }) },
  { id: 'build', label: 'Construir aos poucos', group: 'Gerar', params: [u('s', 'Duração', 2, 0.1, 30), u('s', 'Começo', 0, 0, 30), yes('Fora de ordem', 0), yes('Desmontar', 0)], moves: () => true,
    apply: (m, [seconds, start, mixed, away], { t }) => { const k = Math.max(0, Math.min(1, (t - start) / seconds)), shown = Math.round((away > 0.5 ? 1 - k : k) * m.faces.length), order = m.faces.map((_, i) => i); if (mixed > 0.5) order.sort((a, b) => dice(a, 0, 0) - dice(b, 0, 0)); const keep = new Set(order.slice(0, shown)); return clean({ points: m.points, faces: m.faces.filter((_, i) => keep.has(i)) }); } },
  { id: 'boolean', label: 'Combinar com outro objeto', group: 'Gerar', needs: 'mesh', params: [pick('Operação', ['Subtrair', 'Unir', 'Interseção'])], apply: m => m }, // feito em engine/geometry.ts
  { id: 'twist', label: 'Torcer', group: 'Deformar', params: [deg('Giro', 90, -1440, 1440), axis()], apply: (m, [angle, a]) => { const [low, high] = span(m, Math.round(a)), k = angle * RAD / Math.max(1e-6, high - low); return move(m, q => turned(q, Math.round(a), q[Math.round(a)] * k)); } },
  { id: 'bend', label: 'Dobrar', group: 'Deformar', params: [deg('Curva', 90), axis(0)],
    apply: (m, [angle, a]) => { const [low, high] = span(m, Math.round(a)), k = angle * RAD / Math.max(1e-6, high - low); return Math.abs(k) < 1e-6 ? m : along(m, Math.round(a), (x, y, main) => [-(1 / k - x) * Math.cos(main * k) + 1 / k, y, (1 / k - x) * Math.sin(main * k)]); } },
  { id: 'taper', label: 'Afinar', group: 'Deformar', params: [n('Força', 0.6, -2, 2), axis()], apply: (m, [f, a]) => { const [low, high] = span(m, Math.round(a)), k = f / Math.max(1e-6, high - low); return along(m, Math.round(a), (x, y, main) => [x * (1 + main * k), y * (1 + main * k), main]); } },
  { id: 'stretch', label: 'Esticar', group: 'Deformar', params: [n('Força', 0.5, -0.9, 3), axis()], apply: (m, [f, a]) => { const [low, high] = span(m, Math.round(a)), half = Math.max(1e-6, (high - low) / 2), middle = (high + low) / 2; return along(m, Math.round(a), (x, y, main) => { const h = (main - middle) / half, thin = 1 / Math.sqrt(1 + f * (1 - h * h)); return [x * thin, y * thin, middle + (main - middle) * (1 + f)]; }); } },
  { id: 'shear', label: 'Inclinar', group: 'Deformar', params: [n('Força', 0.4, -3, 3), axis()], apply: (m, [f, a]) => along(m, Math.round(a), (x, y, main) => [x + main * f, y, main]) },
  { id: 'cast', label: 'Arredondar para esfera', group: 'Deformar', params: [p('Quanto', 0.5, -1, 2), n('Raio (0 = médio)', 0, 0, 5)],
    apply: (m, [k, r]) => { const radius = r || m.points.reduce((s, q) => s + size(q), 0) / Math.max(1, m.points.length); return move(m, q => mix(q, mul(unit(q), radius), k)); } },
  { id: 'smooth', label: 'Alisar', group: 'Deformar', params: [p('Força', 0.5), n('Vezes', 5, 1, 60)], apply: (m, [k, times]) => relax(m, k, Math.round(times)) },
  { id: 'inflate', label: 'Inflar', group: 'Deformar', params: [n('Quanto', 0.1, -1, 1)], apply: (m, [k]) => push(m, () => k) },
  { id: 'noise', label: 'Relevo de ruído', group: 'Deformar', params: [n('Altura', 0.15, -2, 2), n('Detalhe', 2, 0.1, 20), n('Camadas', 3, 1, 6), n('Velocidade', 0, -5, 5), n('Sorteio', 0, 0, 99)], moves: v => v[3] !== 0,
    apply: (m, [k, f, layers, speed, seed], { t }) => push(m, q => k * clouds(q[0] * f, q[1] * f, q[2] * f + t * speed, Math.round(layers), Math.round(seed))) },
  { id: 'cells', label: 'Relevo de células', group: 'Deformar', params: [n('Altura', 0.12, -2, 2), n('Detalhe', 3, 0.2, 20)], apply: (m, [k, f]) => push(m, q => {
    const s = mul(q, f), c = s.map(Math.floor); let best = 9;
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) { const [i, j, l] = [c[0] + x, c[1] + y, c[2] + z]; best = Math.min(best, size(sub([i + dice(i, j, l, 1), j + dice(i, j, l, 2), l + dice(i, j, l, 3)], s))); }
    return k * (1 - Math.min(1, best));
  }) },
  { id: 'wave', label: 'Onda', group: 'Deformar', params: [n('Altura', 0.15, -2, 2), n('Comprimento', 1, 0.1, 10), n('Velocidade', 1, -10, 10), axis(0), yes('Em círculos', 0)], moves: v => v[2] !== 0,
    apply: (m, [k, length, speed, a, round], { t }) => { const main = Math.round(a), up = main === 1 ? 2 : 1; return move(m, q => { const d = round > 0.5 ? Math.hypot(q[main], q[3 - main - up]) : q[main], out = [...q] as V3; out[up] += k * Math.sin((d / length - t * speed) * 2 * Math.PI); return out; }); } },
  { id: 'steps', label: 'Degraus', group: 'Deformar', params: [n('Tamanho', 0.15, 0.01, 1)], apply: (m, [cell]) => move(m, q => q.map(v => Math.round(v / cell) * cell) as V3) },
  { id: 'melt', label: 'Derreter', group: 'Deformar', params: [p('Quanto', 0.5), u('s', 'Duração (0 = parado)', 0, 0, 30)], moves: v => v[1] > 0,
    apply: (m, [k, seconds], { t }) => { const now = k * (seconds ? Math.min(1, t / seconds) : 1), [low, high] = span(m, 1); return along(m, 1, (x, y, main) => { const h = (main - low) / Math.max(1e-6, high - low), wide = 1 + now * now * 1.6 * (1 - h) ** 1.5; return [x * wide, y * wide, low + (main - low) * (1 - now * 0.92 * (0.55 + 0.45 * h))]; }); } },
  { id: 'explode', label: 'Explodir', group: 'Deformar', params: [n('Força', 2, 0, 20), u('s', 'Começo', 0.5, 0, 30), n('Gravidade', 3, 0, 20), n('Giro', 3, 0, 20)], moves: () => true,
    apply: (m, [force, start, gravity, spin], { t }) => {
      const s = Math.max(0, t - start);
      if (!s) return m;
      const out: Mesh = { points: [], faces: [] };
      m.faces.forEach((f, i) => {
        const c = faceCenter(m, f), way = add(mul(unit(c), 0.6 + dice(i, 1, 0)), [dice(i, 2, 0) - 0.5, dice(i, 3, 0) - 0.2, dice(i, 4, 0) - 0.5]), at = add(add(c, mul(way, force * s)), [0, -gravity * s * s / 2, 0]), base = out.points.length;
        for (const k of f) out.points.push(add(at, turned(turned(sub(m.points[k], c), 0, s * spin * (dice(i, 5, 0) - 0.5)), 1, s * spin * (dice(i, 6, 0) - 0.5))));
        out.faces.push(f.map((_, k) => base + k));
      });
      return out;
    } },
  { id: 'follow', label: 'Acompanhar caminho', group: 'Deformar', needs: 'path', params: [p('Posição', 0), n('Velocidade', 0, -2, 2), p('Esticar até o fim', 1)], moves: v => v[1] !== 0,
    apply: (m, [from, speed, fit], { t, other }) => {
      if (!other || other.points.length < 2) return m;
      const [low, high] = span(m, 0), path = other.points, total = path.slice(1).reduce((s, q, i) => s + size(sub(q, path[i])), 0), wide = Math.max(1e-6, high - low);
      return move(m, q => {
        const k = from + speed * t + (q[0] - low) / (fit > 0.5 ? wide : Math.max(1e-6, total)), { at, forward } = along3(path, ((k % 1) + (k < 0 ? 1 : 0)) || (k >= 1 ? 1 : 0));
        const right = unit(cross(forward, Math.abs(forward[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0])), up = cross(right, forward);
        return add(at, add(mul(up, q[1]), mul(right, q[2])));
      });
    } },
  { id: 'wrap', label: 'Colar em outro objeto', group: 'Deformar', needs: 'mesh', params: [n('Distância', 0.02, -1, 1)],
    apply: (m, [gap], { other }) => { if (!other?.points.length) return m; const normals = pointNormals(other); return move(m, q => { let best = 0, near = Infinity; other.points.forEach((o, i) => { const d = size(sub(o, q)); if (d < near) { near = d; best = i; } }); return add(other.points[best], mul(normals[best], gap)); }); } },
  { id: 'hair', label: 'Pelos e grama', group: 'Espalhar', params: [n('Quantidade', 800, 10, 8000), n('Comprimento', 0.25, 0.01, 2), n('Grossura', 0.012, 0.002, 0.1), p('Desalinho', 0.35), p('Queda', 0.25), n('Vento', 0, 0, 5)], moves: v => v[5] > 0,
    apply: (m, [count, length, thick, messy, droop, wind], { t }) => {
      const out: Mesh = { points: [...m.points], faces: [...m.faces] };
      scatter(m, Math.round(count), 5).forEach(({ at, normal }, i) => {
        const away: V3 = [dice(i, 6, 0) - 0.5, dice(i, 7, 0) - 0.5, dice(i, 8, 0) - 0.5], blow: V3 = [wind * 0.12 * (1 + Math.sin(t * 3 + at[0] * 2 + at[2])), 0, 0], way = unit(add(add(normal, mul(away, messy * 2)), blow)), l = length * (0.6 + 0.4 * dice(i, 9, 0));
        const side = mul(unit(cross(way, Math.abs(way[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), thick), across = mul(unit(cross(way, side)), thick), base = out.points.length, mid = add(at, mul(way, l * 0.55)), tip = add(add(at, mul(way, l)), [0, -l * droop, 0]);
        for (const [c, k] of [[at, 1], [mid, 0.7]] as [V3, number][]) for (const s of [0, 1, 2]) { const a = s * 2.0944; out.points.push(add(c, add(mul(side, Math.cos(a) * k), mul(across, Math.sin(a) * k)))); }
        out.points.push(tip);
        for (const s of [0, 1, 2]) { const e = (s + 1) % 3; out.faces.push([base + s, base + e, base + 3 + e, base + 3 + s], [base + 3 + s, base + 3 + e, base + 6]); }
      });
      return out;
    } },
  { id: 'scatter', label: 'Espalhar cópias', group: 'Espalhar', needs: 'mesh', params: [n('Quantidade', 60, 1, 1500), n('Tamanho', 0.15, 0.01, 2), p('Variação', 0.5), n('Sorteio', 0, 0, 99), yes('Mostrar a base')],
    apply: (m, [count, scale, vary, seed, base], { other }) => {
      if (!other?.points.length) return m;
      const parts = scatter(m, Math.min(Math.round(count), Math.floor(MAX_POINTS / other.points.length)), Math.round(seed)).map(({ at, normal }, i) => {
        const right = unit(cross(normal, Math.abs(normal[1]) > 0.98 ? [1, 0, 0] : [0, 1, 0])), front = cross(right, normal), k = scale * (1 - vary * dice(i, 11, 0, seed)), a = dice(i, 12, 0, seed) * 6.283;
        return move(other, q => { const [x, y, z] = turned(q, 1, a); return add(at, mul(add(add(mul(right, x), mul(normal, y)), mul(front, z)), k)); });
      });
      return join(...(base > 0.5 ? [m] : []), ...parts);
    } },
  { id: 'dots', label: 'Bolinhas nos pontos', group: 'Espalhar', params: [n('Tamanho', 0.04, 0.005, 0.5), yes('Varetas nas arestas')],
    apply: (m, [r, rods]) => {
      const ball: Mesh = { points: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], faces: [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]] }, soft = move(subdivide(ball, true), q => mul(unit(q), r));
      const few = m.points.length * soft.points.length > MAX_POINTS ? ball : soft, parts = m.points.map(q => move(few, s => add(few === soft ? s : mul(s, r), q)));
      if (rods > 0.5) for (const key of edgesOf(m).keys()) {
        const [a, b] = ends(key).map(i => m.points[i]), way = unit(sub(b, a)), side = unit(cross(way, Math.abs(way[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), up = cross(way, side), ring = (c: V3) => [0, 1, 2, 3].map(i => add(c, add(mul(side, Math.cos(i * Math.PI / 2) * r * 0.4), mul(up, Math.sin(i * Math.PI / 2) * r * 0.4))));
        parts.push({ points: [...ring(a), ...ring(b)], faces: [0, 1, 2, 3].map(i => [i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i]) });
      }
      return join(...parts);
    } },
];
const BY_ID = new Map(MODIFIERS.map(x => [x.id, x]));
export const modifierById = (id: string) => BY_ID.get(id);
export const makeModifier = (id: string): Modifier => ({ type: id, on: true, values: modifierById(id)!.params.map(q => q.initial), target: '', keys: [] });
export const modifierValues = (x: Modifier, t: number) => x.values.map((v, i) => keyedAt(x.keys[i], v, t));
export const isMoving = (list: Modifier[]) => list.some(x => x.on && (x.keys.some(k => k.length) || modifierById(x.type)?.moves?.(x.values)));
