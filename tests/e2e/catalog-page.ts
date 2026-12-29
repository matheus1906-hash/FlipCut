import { FILMS } from '../../src/core/catalog/films';
import { filmLut, loadFilm } from '../../src/engine/films';
import { loadPlugins } from '../../src/engine/plugin-store';
import { addEffects, allEffects, defaultValues } from '../../src/core/catalog/effects';
import { parsePlugin } from '../../src/core/plugins';
import { LOOKS, nodeFromLook } from '../../src/core/catalog/looks';
import { addTransitions, allTransitions } from '../../src/core/catalog/transitions';
import { makeClip, makeNode, makeSide, newProject } from '../../src/core/project';
import { BLENDS, type Media, type Side } from '../../src/core/types';
import { Renderer } from '../../src/engine/renderer';

const [W, H] = [160, 90];
type Pixels = Uint8ClampedArray;
type Report = { total: number; problems: string[] };

function picture(paint: (g: OffscreenCanvasRenderingContext2D) => void) {
  const canvas = new OffscreenCanvas(W, H);
  paint(canvas.getContext('2d')!);
  return canvas;
}
const PHOTO = picture(g => {
  const sky = g.createLinearGradient(0, 0, W, H);
  sky.addColorStop(0, '#1d3f8f'); sky.addColorStop(0.5, '#e08a4a'); sky.addColorStop(1, '#2c6b3a');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff4d0'; g.beginPath(); g.arc(110, 30, 14, 0, 7); g.fill();
  g.fillStyle = '#b01030'; g.fillRect(20, 50, 34, 30);
  // Pele e granulado: alguns efeitos só agem sobre eles.
  g.fillStyle = '#d9a184'; g.fillRect(64, 50, 40, 30);
  for (let i = 0; i < 1500; i++) { g.fillStyle = i % 2 ? '#ffffff30' : '#00000030'; g.fillRect((i * 37) % W, (i * 53) % H, 1, 1); }
});
const OTHER = picture(g => { g.fillStyle = '#208040'; g.fillRect(0, 0, W, H); g.fillStyle = '#f0e020'; g.fillRect(50, 20, 60, 50); });

const canvas = document.createElement('canvas');
const renderer = new Renderer(canvas, () => null);
const read = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
read.canvas.width = W; read.canvas.height = H;
const media = (id: string): Media => ({ id, name: id, kind: 'image', size: 1, duration: 0, width: W, height: H, hasAudio: false, thumb: '' });

/** Desenha um projeto de até duas mídias e devolve os pixels. */
function draw(setup: (sides: Side[]) => void, t = 0.5, transition: string | null = null, stacked = false): Pixels {
  const p = { ...newProject(), width: W, height: H, media: [media('foto'), media('outra')] };
  const main = p.tracks.find(x => x.kind === 'main')!, above = p.tracks.find(x => x.kind === 'video')!;
  const clips = p.media.map(m => makeClip(makeSide(m, { duration: 2 })));
  setup(clips.map(c => c.sides[0]));
  if (stacked) { main.clips = [clips[0]]; above.clips = [clips[1]]; }
  else { clips[1].start = 2; main.clips = clips; if (transition) clips[1].transition = { type: transition, duration: 1 }; }
  renderer.render(p, t, l => ({ image: l.media!.id === 'foto' ? PHOTO : OTHER, width: W, height: H }));
  read.drawImage(canvas, 0, 0);
  return read.getImageData(0, 0, W, H).data;
}
const difference = (a: Pixels, b: Pixels) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;

function each<T>(items: readonly T[], name: (x: T) => string, test: (x: T) => string | null): Report {
  const problems: string[] = [];
  for (const x of items) {
    try { const problem = test(x); if (problem) problems.push(`${name(x)}: ${problem}`); } catch (e) { problems.push(`${name(x)}: ${(e as Error).message.slice(0, 220)}`); }
  }
  return { total: items.length, problems };
}

/** Em partes, para nenhuma chamada demorar demais. */
const PART = 60;
const part = <T>(items: T[], from: number) => items.slice(from, from + PART);
const plain = draw(() => {});
const second = draw(() => {}, 3.5);

if (location.search === '?packs') await loadPlugins();

Object.assign(window, { bench: {
  /** Lê plugins e devolve os tipos e os que foram recusados. */
  load: (files: { name: string; text: string }[]) => {
    const refused: string[] = [], effects = [], transitions = [];
    for (const { name, text } of files) {
      try { const x = parsePlugin(name, text); if (x.kind === 'effect') effects.push(x.type); else transitions.push(x.type); } catch (e) { refused.push(`${name}: ${(e as Error).message}`); }
    }
    addEffects(effects); addTransitions(transitions);
    return { effects, transitions, refused };
  },
  count: () => ({ effects: allEffects().length, transitions: allTransitions().length }),
  // Níveis e o recorte por matiz começam neutros de propósito: aqui recebem valores que agem.
  effects: (from = 0) => each(part(allEffects(), from), e => e.id, e => {
    // Plugins de ajuste nascem neutros: para eles vale também o efeito com os controles fora do centro.
    const tries = [e.id === 'levels' ? [0.2, 0.8, 1.4] : defaultValues(e), ...(e.module ? [0.7, 0.3].map(k => e.params.map(q => q.min + (q.max - q.min) * k)) : [])];
    // Alguns efeitos piscam: basta agir em algum dos instantes.
    const moves = (values: number[]) => [0.35, 0.62, 1.1, 1.7].some(t => difference(plain, draw(([s]) => { s.effects = [{ type: e.id, on: true, values }]; }, t)) >= 0.1);
    return tries.some(moves) ? null : 'não muda a imagem';
  }),
  transitions: (from = 0) => each(part(allTransitions(), from), x => x.id, x => {
    const start = difference(plain, draw(() => {}, 2, x.id)), end = difference(second, draw(() => {}, 2.9999, x.id));
    const middle = draw(() => {}, 2.5, x.id);
    if (start > 3) return `não começa no clipe que sai (${start.toFixed(1)})`;
    if (end > 3) return `não termina no clipe que entra (${end.toFixed(1)})`;
    return difference(middle, plain) < 1 && difference(middle, second) < 1 ? 'não faz nada no meio' : null;
  }),
  blends: () => each(BLENDS, b => b, b => {
    const got = draw(([, s]) => { s.blend = b; }, 0.5, null, true);
    if (b === 'normal') return difference(got, second) > 1 ? 'deveria cobrir o fundo' : null;
    if (b === 'dissolve') { // só difere do normal quando a camada é meio transparente
      const half = (blend: 'normal' | 'dissolve') => draw(([, s]) => { s.blend = blend; s.opacity = 0.5; }, 0.5, null, true);
      return difference(half('normal'), half('dissolve')) < 1 ? 'igual ao normal' : null;
    }
    return difference(got, second) < 1 ? 'igual ao normal' : null;
  }),
  grading: async () => {
    await Promise.all(FILMS.map(f => loadFilm(f.id)));
    const cases: [string, (s: Side) => void][] = [
      ...LOOKS.map(l => [l.id, (s: Side) => { s.nodes = [nodeFromLook(l)]; }] as [string, (s: Side) => void]),
      ['curva de tom', s => { s.nodes[0].curves.luma = [{ x: 0, y: 0.2 }, { x: 1, y: 0.7 }]; }],
      ['curva de matiz', s => { s.nodes[0].curves.hueHue = [{ x: 0, y: 0.9 }, { x: 0.5, y: 0.5 }]; }],
      ['saturação por saturação', s => { s.nodes[0].curves.satSat = [{ x: 0, y: 0.9 }, { x: 1, y: 0.1 }]; }],
      ['saturação por brilho', s => { s.nodes[0].curves.lumSat = [{ x: 0, y: 0 }, { x: 1, y: 0.9 }]; }],
      ['brilho por saturação', s => { s.nodes[0].curves.satLum = [{ x: 0, y: 0.5 }, { x: 1, y: 0 }]; }],
      ...(['vibrance', 'hueShift', 'detail'] as const).map(k => [k, (s: Side) => { s.nodes[0][k] = 0.8; }] as [string, (s: Side) => void]),
      ...(['offset', 'dark', 'middle', 'bright'] as const).map(k => [`roda ${k}`, (s: Side) => { s.nodes[0][k] = { x: 0.8, y: 0.3, level: 0 }; }] as [string, (s: Side) => void]),
      ['centro do contraste', s => { s.nodes[0].contrast = 0.5; s.nodes[0].pivot = 0.1; }],
      ['janela', s => { Object.assign(s.nodes[0], { exposure: -1 }); s.nodes[0].window.shape = 'ellipse'; }],
      ['qualificador', s => { s.nodes[0].saturation = -1; Object.assign(s.nodes[0].qualifier, { on: true, hue: 0.96 }); }],
      ['máscara do clipe', s => { s.mask.shape = 'rect'; }],
      ['nós em sequência', s => { s.nodes = [{ ...makeNode(), exposure: 0.5 }, { ...makeNode(), temperature: -0.6 }]; }],
    ];
    const report = each(cases, ([name]) => name, ([, change]) => difference(plain, draw(([s]) => change(s))) < 0.3 ? 'não muda a imagem' : null);
    const at = (px: Pixels, x: number, y: number) => Array.from(px.subarray((y * W + x) * 4, (y * W + x) * 4 + 3));
    const far = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    // O qualificador muda só a cor escolhida; a janela, só a área escolhida.
    const red = draw(([s]) => { s.nodes[0].saturation = -1; Object.assign(s.nodes[0].qualifier, { on: true, hue: 0.96 }); });
    if (far(at(red, 5, 5), at(plain, 5, 5)) > 3 || far(at(red, 36, 65), at(plain, 36, 65)) < 40) report.problems.push('qualificador: atingiu a área errada');
    const lit = draw(([s]) => { s.nodes[0].exposure = -1; Object.assign(s.nodes[0].window, { shape: 'ellipse', width: 0.4, height: 0.4 }); });
    if (far(at(lit, 3, 3), at(plain, 3, 3)) > 3 || far(at(lit, 80, 45), at(plain, 80, 45)) < 40) report.problems.push('janela: atingiu a área errada');
    // O perfil de filme precisa devolver exatamente a cor da tabela, com vermelho, verde e azul nos lugares certos.
    const film = 'kodak-kodachrome-25', shot = draw(([s]) => { s.nodes[0].film = film; }), { size, data } = filmLut(film)!;
    for (const [x, y] of [[5, 5], [36, 65], [80, 45], [120, 60]]) {
      const c = at(plain, x, y).map(v => v / 255 * (size - 1)), wanted = [0, 0, 0];
      for (let k = 0; k < 8; k++) {
        const corner = c.map((v, i) => Math.min(size - 1, Math.floor(v) + (k >> i & 1))), share = c.reduce((m, v, i) => m * (k >> i & 1 ? v - Math.floor(v) : 1 - v + Math.floor(v)), 1);
        for (let ch = 0; ch < 3; ch++) wanted[ch] += share * data[(corner[0] + corner[1] * size + corner[2] * size * size) * 3 + ch] * 255;
      }
      if (far(at(shot, x, y), wanted) > 3) report.problems.push(`filme: em ${x},${y} veio ${at(shot, x, y)}, esperado ${wanted.map(Math.round)}`);
    }
    // A camada de ajuste altera o que está embaixo.
    const adjusted = draw(([, s]) => { s.mediaId = null; s.adjust = true; s.nodes[0].saturation = -1; }, 0.5, null, true);
    const [r, g, b] = at(adjusted, 36, 65);
    if (Math.abs(r - g) > 3 || Math.abs(g - b) > 3) report.problems.push(`camada de ajuste: esperado cinza, veio ${[r, g, b]}`);
    report.total += 3;
    return report;
  },
} });
