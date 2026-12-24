// Transforma um desenho (texto de qualquer idioma, emoji, forma) em contornos, para ganhar volume em 3D.
type P = [number, number];

/** Contornos onde a opacidade passa da metade, com o cruzamento interpolado entre os pixels. */
export function trace(alpha: (x: number, y: number) => number, width: number, height: number): P[][] {
  const next = new Map<string, P>(), points = new Map<string, P>();
  const key = (p: P) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
  const link = (a: P, b: P) => { points.set(key(a), a); next.set(key(a), b); };
  for (let y = -1; y < height; y++) for (let x = -1; x < width; x++) {
    const at = (i: number, j: number) => i < 0 || j < 0 || i >= width || j >= height ? 0 : alpha(i, j);
    const [a, b, c, d] = [at(x, y), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)];
    const code = (a > .5 ? 8 : 0) | (b > .5 ? 4 : 0) | (c > .5 ? 2 : 0) | (d > .5 ? 1 : 0);
    if (code === 0 || code === 15) continue;
    const mid = (p: number, q: number) => (0.5 - p) / (q - p);
    const top = (): P => [x + mid(a, b), y], right = (): P => [x + 1, y + mid(b, c)], bottom = (): P => [x + mid(d, c), y + 1], left = (): P => [x, y + mid(a, d)];
    // A parte cheia fica sempre do mesmo lado: assim contorno e furo saem em sentidos opostos.
    switch (code) {
      case 1: link(bottom(), left()); break; case 2: link(right(), bottom()); break; case 3: link(right(), left()); break;
      case 4: link(top(), right()); break; case 5: link(top(), left()); link(bottom(), right()); break; case 6: link(top(), bottom()); break;
      case 7: link(top(), left()); break; case 8: link(left(), top()); break; case 9: link(bottom(), top()); break;
      case 10: link(left(), bottom()); link(right(), top()); break; case 11: link(right(), top()); break;
      case 12: link(left(), right()); break; case 13: link(bottom(), right()); break; case 14: link(left(), bottom()); break;
    }
  }
  const loops: P[][] = [];
  while (points.size) {
    const [start, first] = points.entries().next().value!;
    const loop: P[] = [];
    let at = start, p: P | undefined = first;
    while (p && points.has(at)) { loop.push(p); points.delete(at); p = next.get(at); at = p ? key(p) : ''; }
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

/** Tira os pontos que quase não mudam a linha (Douglas–Peucker em um laço fechado). */
export function simplify(loop: P[], tolerance: number): P[] {
  const keep = new Uint8Array(loop.length + 1), closed = [...loop, loop[0]];
  let far = 0;
  loop.forEach((p, i) => { if (Math.hypot(p[0] - loop[0][0], p[1] - loop[0][1]) > Math.hypot(loop[far][0] - loop[0][0], loop[far][1] - loop[0][1])) far = i; });
  keep[0] = keep[far] = keep[loop.length] = 1;
  const stack: [number, number][] = [[0, far], [far, loop.length]];
  while (stack.length) {
    const [i, j] = stack.pop()!, [a, b] = [closed[i], closed[j]], length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    let worst = 0, at = -1;
    for (let k = i + 1; k < j; k++) {
      const d = Math.abs((b[0] - a[0]) * (a[1] - closed[k][1]) - (a[0] - closed[k][0]) * (b[1] - a[1])) / length;
      if (d > worst) { worst = d; at = k; }
    }
    if (worst > tolerance) { keep[at] = 1; stack.push([i, at], [at, j]); }
  }
  return loop.filter((_, i) => keep[i]);
}

export const area = (loop: P[]) => loop.reduce((sum, [x, y], i) => { const [u, v] = loop[(i + 1) % loop.length]; return sum + x * v - u * y; }, 0) / 2;
const contains = (loop: P[], [x, y]: P) => loop.reduce((inside, [ax, ay], i) => {
  const [bx, by] = loop[(i + 1) % loop.length];
  return (ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !inside : inside;
}, false);

/** Junta cada contorno com os furos que ficam dentro dele. */
export function shapesOf(loops: P[][]): { outer: P[]; holes: P[][] }[] {
  const sorted = loops.map(loop => ({ loop, size: Math.abs(area(loop)) })).filter(x => x.size > 0.5).sort((a, b) => b.size - a.size);
  const shapes: { outer: P[]; holes: P[][] }[] = [];
  sorted.forEach(({ loop }, i) => {
    const around = sorted.slice(0, i).filter(o => contains(o.loop, loop[0]));
    if (around.length % 2 === 0) shapes.push({ outer: loop, holes: [] });
    else shapes.find(s => s.outer === around[around.length - 1].loop)?.holes.push(loop);
  });
  return shapes;
}
