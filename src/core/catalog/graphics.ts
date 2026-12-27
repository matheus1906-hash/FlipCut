// Gráficos 2D prontos: uma camada sem imagem, desenhada na hora, com ou sem texto por cima.
import { makeSide } from '../project';
import type { Side } from '../types';
import { defaultValues, effectById } from './effects';

type Category = 'Fundos' | 'Nomes e legendas' | 'Formas e sinais' | 'Painéis e medidores' | 'Molduras' | 'Elementos';
export interface Graphic { id: string; label: string; category: Category; effect: string; text: string; over: Partial<Side>; paint: Partial<Record<string, number>> }

/** Tintas pelo nome: cor, saturação e claridade. */
const INK = { amber: [.12, .9, 1], red: [.99, .85, .92], blue: [.6, .85, 1], green: [.38, .8, .85], purple: [.76, .75, 1], pink: [.92, .75, 1], cyan: [.52, .8, 1], white: [0, 0, 1], black: [0, 0, .06], orange: [.06, .88, 1], sand: [.1, .35, .95] } as const;
const ink = (name: keyof typeof INK) => { const [hue, saturation, light] = INK[name]; return { Cor: hue, Saturação: saturation, Claridade: light }; };
type Options = { text?: string; paint?: Partial<Record<string, number>> } & Partial<Side>;
/** `paint` muda os controles do efeito pelo nome. Com texto, o gráfico fica atrás das letras. */
const g = (category: Category, id: string, label: string, effect: string, { text = '', paint = {}, ...over }: Options = {}): Graphic =>
  ({ id: `graphic-${id}`, label, category, effect: `g-${effect}`, text, over, paint: text ? { 'Na frente': 0, ...paint } : paint });
/** Embaixo, à esquerda: o lugar de sempre para nome e cargo. */
const LOWER = { scale: 0.56, x: -0.24, y: 0.32 }, DARK = { textColor: '#111318' };

export const GRAPHICS: Graphic[] = [
  g('Fundos', 'mesh', 'Degradê vivo', 'mesh'), g('Fundos', 'mesh-warm', 'Degradê de fim de tarde', 'mesh', { paint: { ...ink('orange'), Cor: .02, Variedade: .3 } }), g('Fundos', 'mesh-sea', 'Degradê do mar', 'mesh', { paint: { ...ink('cyan'), Variedade: .25 } }),
  g('Fundos', 'lava', 'Luminária de lava', 'lava'), g('Fundos', 'lava-green', 'Lava verde', 'lava', { paint: ink('green') }),
  g('Fundos', 'waves', 'Ondas em camadas', 'waves'), g('Fundos', 'waves-pink', 'Ondas cor-de-rosa', 'waves', { paint: ink('pink') }), g('Fundos', 'dunes', 'Dunas', 'waves', { paint: { ...ink('orange'), Cor: .02, Saturação: .6, Velocidade: .15 } }),
  g('Fundos', 'synth', 'Horizonte retrô', 'synth'), g('Fundos', 'synth-blue', 'Horizonte azul', 'synth', { paint: ink('cyan') }),
  g('Fundos', 'burst', 'Raios do sol', 'burst'), g('Fundos', 'burst-red', 'Raios vermelhos', 'burst', { paint: ink('red') }), g('Fundos', 'halftone', 'Pontos de gibi', 'halftone'), g('Fundos', 'stripes', 'Listras correndo', 'stripes'),
  g('Fundos', 'caution', 'Faixa de aviso', 'stripes', { paint: ink('amber') }), g('Fundos', 'dots-wave', 'Mar de pontos', 'dots-wave'), g('Fundos', 'network', 'Rede de pontos', 'network'), g('Fundos', 'topo', 'Mapa de relevo', 'topo'),
  g('Fundos', 'polygons', 'Facetas', 'polygons'), g('Fundos', 'rings-bg', 'Anéis hipnóticos', 'rings-bg'), g('Fundos', 'hexes', 'Colmeia pulsando', 'hexes'), g('Fundos', 'hexes-blue', 'Colmeia azul', 'hexes', { paint: ink('blue') }),
  g('Fundos', 'circuit', 'Placa de circuito', 'circuit'), g('Fundos', 'shards-bg', 'Planos cortados', 'shards-bg'), g('Fundos', 'paper', 'Papel', 'paper'), g('Fundos', 'black', 'Preto liso', 'wide-bars', { paint: { Altura: 1, Entrada: .1 } }),

  g('Nomes e legendas', 'bar', 'Nome em faixa', 'bar', { text: 'Ana Souza', ...LOWER }), g('Nomes e legendas', 'bar-red', 'Nome em faixa vermelha', 'bar', { text: 'Ao vivo', ...LOWER, paint: ink('red') }),
  g('Nomes e legendas', 'underline', 'Nome com linha', 'underline', { text: 'Ana Souza', ...LOWER }), g('Nomes e legendas', 'brackets', 'Título entre colchetes', 'brackets', { text: 'Capítulo 1' }),
  g('Nomes e legendas', 'pill', 'Nome em cápsula', 'pill', { text: '@seucanal', ...LOWER }), g('Nomes e legendas', 'pill-pink', 'Cápsula cor-de-rosa', 'pill', { text: 'Novidade', ...LOWER, paint: ink('pink') }),
  g('Nomes e legendas', 'pill-line', 'Cápsula vazada', 'pill', { text: 'Saiba mais', scale: .7, y: .3, paint: { ...ink('white'), Contorno: 1 } }), g('Nomes e legendas', 'slant', 'Faixa esportiva', 'slant', { text: 'FINAL', ...LOWER }),
  g('Nomes e legendas', 'slant-blue', 'Faixa de equipe', 'slant', { text: 'VISITANTE', ...LOWER, x: .24, paint: ink('blue') }), g('Nomes e legendas', 'news', 'Tarja de jornal', 'news', { text: 'Acompanhe ao vivo', ...DARK, y: .3, textFont: 'sans', paint: { Posição: 0 } }),
  g('Nomes e legendas', 'outline-box', 'Título em caixa', 'outline-box', { text: 'O CAMINHO' }), g('Nomes e legendas', 'ribbon-tag', 'Título em fita', 'ribbon-tag', { text: 'Parabéns!', scale: .9 }),
  g('Nomes e legendas', 'bubble', 'Balão de fala', 'bubble', { text: 'Oi, tudo bem?', ...DARK, scale: .6, y: -.2 }), g('Nomes e legendas', 'marker', 'Texto com marca-texto', 'marker', { text: 'muito importante', ...DARK }),
  g('Nomes e legendas', 'emblem', 'Emblema com número', 'emblem', { text: '10' }), g('Nomes e legendas', 'seal', 'Selo com texto', 'star-spin', { text: 'NOVO', ...DARK, scale: .7 }), g('Nomes e legendas', 'boom', 'Explosão com texto', 'impact', { text: 'BOOM!', textColor: '#c8102e', paint: { Tamanho: .75 } }),

  g('Formas e sinais', 'circle-pop', 'Círculo saltando', 'circle-pop'), g('Formas e sinais', 'ripple-ring', 'Ondas de sinal', 'ripple-ring'), g('Formas e sinais', 'star-spin', 'Selo estrelado', 'star-spin'), g('Formas e sinais', 'arrow-draw', 'Seta desenhada', 'arrow-draw'),
  g('Formas e sinais', 'arrow-white', 'Seta branca', 'arrow-draw', { paint: ink('white') }), g('Formas e sinais', 'arrows-run', 'Setas em sequência', 'arrows-run'), g('Formas e sinais', 'arrows-up', 'Arraste para cima', 'arrows-run', { paint: { Ângulo: -90, Quantidade: 3, ...ink('white') }, y: .3 }),
  g('Formas e sinais', 'scribble-circle', 'Círculo à mão', 'scribble-circle'), g('Formas e sinais', 'scribble-line', 'Sublinhado à mão', 'scribble-line'), g('Formas e sinais', 'check', 'Certo', 'check'), g('Formas e sinais', 'cross-mark', 'Errado', 'cross-mark'),
  g('Formas e sinais', 'heart-beat', 'Coração batendo', 'heart-beat'), g('Formas e sinais', 'pin', 'Marcador de lugar', 'pin'), g('Formas e sinais', 'impact', 'Explosão de gibi', 'impact'), g('Formas e sinais', 'click', 'Clique do mouse', 'click'),
  g('Formas e sinais', 'blob', 'Mancha viva', 'blob'), g('Formas e sinais', 'orbit-dots', 'Pontos em órbita', 'orbit-dots'),

  g('Painéis e medidores', 'radar', 'Radar', 'radar'), g('Painéis e medidores', 'hud', 'Painel futurista', 'hud'), g('Painéis e medidores', 'hud-amber', 'Painel âmbar', 'hud', { paint: ink('amber') }), g('Painéis e medidores', 'target', 'Mira de alvo', 'target'),
  g('Painéis e medidores', 'progress', 'Barra de progresso', 'progress', { y: .36 }), g('Painéis e medidores', 'loader', 'Anel de progresso', 'loader'), g('Painéis e medidores', 'spectrum', 'Barras de som', 'spectrum'), g('Painéis e medidores', 'spectrum-ring', 'Som em círculo', 'spectrum-ring'),
  g('Painéis e medidores', 'wave-line', 'Onda sonora', 'wave-line'), g('Painéis e medidores', 'cardio', 'Batimento no monitor', 'cardio'), g('Painéis e medidores', 'countdown', 'Contagem de cinema', 'countdown', { text: '3', textColor: '#1a1814', duration: 1 }),
  g('Painéis e medidores', 'chart', 'Gráfico de barras', 'chart'), g('Painéis e medidores', 'pie', 'Gráfico de pizza', 'pie'), g('Painéis e medidores', 'scan-grid', 'Varredura', 'scan-grid'),

  g('Molduras', 'corner-frame', 'Cantos animados', 'corner-frame'), g('Molduras', 'neon-line', 'Neon correndo na borda', 'neon-line'), g('Molduras', 'rec-overlay', 'Câmera gravando', 'rec-overlay'), g('Molduras', 'wide-bars', 'Faixas entrando', 'wide-bars'), g('Molduras', 'speed-radial', 'Linhas de ação', 'speed-radial'),

  g('Elementos', 'confetti-pop', 'Estouro de confete', 'confetti-pop'), g('Elementos', 'shapes-fly', 'Formas soltas', 'shapes-fly'), g('Elementos', 'spark-burst', 'Estalo', 'spark-burst'), g('Elementos', 'smoke-ring', 'Fumaça em anel', 'smoke-ring'),
  g('Elementos', 'splash', 'Respingo líquido', 'splash'), g('Elementos', 'ink-reveal', 'Mancha de tinta', 'ink-reveal'), g('Elementos', 'sparkle-few', 'Brilhos soltos', 'sparkle-few'),
];

export const graphicById = (id: string) => GRAPHICS.find(x => x.id === id);
export function sideOfGraphic(x: Graphic, text = x.text): Side {
  const type = effectById(x.effect)!;
  const values = defaultValues(type).map((v, i) => x.paint[type.params[i].label] ?? v);
  return makeSide(null, { ...structuredClone(x.over), text, effects: [{ type: type.id, on: true, values }] });
}
