import type { ChromaKey, Clip, Side } from '../core/types';
import type { Player } from '../engine/player';
import { tr } from '../i18n';
import { $, h, toast } from './dom';
import { percent, type Fields } from './fields';

type Preset = Partial<Omit<ChromaKey, 'on'>>;
export const PRESETS: Record<string, Preset> = {
  'Estúdio verde': { mode: 'color', color: '#00b140', similarity: 0.36, softness: 0.14, spill: 1, shrink: 0.05, smooth: 0.1 },
  'Estúdio azul': { mode: 'color', color: '#0047bb', similarity: 0.36, softness: 0.14, spill: 1, shrink: 0.05, smooth: 0.1 },
  'Fundo mal iluminado': { mode: 'color', similarity: 0.5, softness: 0.24, spill: 1, shrink: 0.2, smooth: 0.25 },
  'Cabelo e detalhes finos': { mode: 'color', similarity: 0.26, softness: 0.4, spill: 1, shrink: 0, smooth: 0 },
  'Borda dura': { mode: 'color', similarity: 0.44, softness: 0.04, spill: 0.8, shrink: 0.25, smooth: 0.15 },
  'Vidro e transparências': { mode: 'color', similarity: 0.18, softness: 0.65, spill: 1, shrink: 0, smooth: 0 },
  'Papel ou parede branca': { mode: 'light', similarity: 0.24, softness: 0.16, spill: 0, shrink: 0.15, smooth: 0.15 },
  'Fundo preto': { mode: 'dark', similarity: 0.14, softness: 0.2, spill: 0, shrink: 0, smooth: 0.05 },
  'Fogo, fumaça e luzes': { mode: 'dark', similarity: 0.02, softness: 1, spill: 0, shrink: 0, smooth: 0 },
};
const MODES: Record<ChromaKey['mode'], string> = { color: 'Uma cor', light: 'As partes claras', dark: 'As partes escuras' };
const [W, H] = [320, 180];

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

/** Cor que mais aparece na borda da imagem: quase sempre é o fundo. */
export function backdropOf(d: Uint8ClampedArray, w: number, h2: number): string | null {
  const cells = new Map<number, [number, number, number, number]>();
  for (let y = 0; y < h2; y++) for (let x = 0; x < w; x++) {
    if (x > w * 0.08 && x < w * 0.92 && y > h2 * 0.1) continue;
    const i = (y * w + x) * 4, key = (d[i] >> 5) << 6 | (d[i + 1] >> 5) << 3 | d[i + 2] >> 5, c = cells.get(key) ?? [0, 0, 0, 0];
    c[0] += d[i]; c[1] += d[i + 1]; c[2] += d[i + 2]; c[3]++;
    cells.set(key, c);
  }
  const best = [...cells.values()].sort((a, b) => b[3] - a[3])[0];
  return best ? hex(best[0] / best[3], best[1] / best[3], best[2] / best[3]) : null;
}

export function chromaFields(f: Fields, clip: Clip, { chroma }: Side, player: Player): Node[] {
  const nodes: Node[] = [f.check('Remover fundo', chroma.on, s => { s.chroma.on = !s.chroma.on; })];
  if (!chroma.on) return nodes;
  /** A imagem original do clipe, antes do recorte. */
  const source = () => {
    const canvas = h('canvas', { width: W, height: H }), g = canvas.getContext('2d', { willReadFrequently: true })!, frame = player.sourceOf(clip);
    if (!frame) { toast(tr('Coloque o cursor sobre o clipe selecionado.')); return null; }
    g.drawImage(frame, 0, 0, W, H);
    return { canvas, data: g.getImageData(0, 0, W, H).data };
  };
  const useColor = (color: string) => f.change(s => { s.chroma.color = color; s.chroma.mode = 'color'; });
  const detect = () => { const shot = source(), color = shot && backdropOf(shot.data, W, H); if (color) useColor(color); };
  const pick = () => {
    const shot = source();
    if (!shot) return;
    const dialog = h('dialog', { className: 'picker' }, h('h2', {}, tr('Clique na cor do fundo')), shot.canvas, h('div', { className: 'buttons' }, h('button', { onclick: () => dialog.close() }, tr('Cancelar'))));
    shot.canvas.onclick = e => {
      const box = shot.canvas.getBoundingClientRect(), x = Math.floor((e.clientX - box.left) / box.width * W), y = Math.floor((e.clientY - box.top) / box.height * H);
      let sum = [0, 0, 0], n = 0;
      // Média de um quadradinho: um pixel só pode ser ruído da câmera.
      for (let v = Math.max(0, y - 2); v <= Math.min(H - 1, y + 2); v++) for (let u = Math.max(0, x - 2); u <= Math.min(W - 1, x + 2); u++, n++) { const i = (v * W + u) * 4; sum = sum.map((q, k) => q + shot.data[i + k]); }
      dialog.close();
      useColor(hex(sum[0] / n, sum[1] / n, sum[2] / n));
    };
    dialog.onclose = () => dialog.remove();
    $('body').append(dialog);
    dialog.showModal();
  };
  const slide = (key: 'similarity' | 'softness' | 'spill' | 'shrink' | 'smooth', label: string, reset: number) =>
    f.slider({ label, min: 0, max: 1, reset, show: percent }, chroma[key], (s, v) => { s.chroma[key] = v; });
  return [...nodes,
    f.row('Predefinição', f.select('', { '': 'Escolher', ...Object.fromEntries(Object.keys(PRESETS).map(k => [k, k])) }, k => { if (k) f.change(s => { Object.assign(s.chroma, PRESETS[k]); }); })),
    f.choice('Tirar', chroma.mode, MODES, (s, v) => { s.chroma.mode = v; }),
    ...(chroma.mode === 'color' ? [f.color('Cor do fundo', chroma.color, (s, v) => { s.chroma.color = v; }), h('div', { className: 'node-tools' }, f.button('Achar a cor sozinho', detect), f.button('Escolher na imagem', pick))] : []),
    slide('similarity', 'Alcance', 0.3), slide('softness', 'Suavidade', 0.15), ...(chroma.mode === 'color' ? [slide('spill', 'Tirar reflexo', 1)] : []), slide('shrink', 'Encolher borda', 0), slide('smooth', 'Alisar borda', 0)];
}
