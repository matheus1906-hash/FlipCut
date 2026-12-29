import { HYPER, type SolidKind } from '../../core/scene';

/** Menu Adicionar, por assunto. */
export const valueSets: [string, readonly SolidKind[]][] = [
  ['Formas', ['mesh', 'plane', 'box', 'round', 'sphere', 'cylinder', 'cone', 'torus', 'knot', 'gem', 'capsule', 'star', 'heart', 'arrow', 'coin', 'spring']],
  ['Texto, linhas e apoio', ['text', 'path', 'empty', 'lamp']],
  ['Fotos, vídeos e aparelhos', ['screen', 'card', 'phone', 'laptop', 'tv', 'frame', 'model']],
  ['Cenários', ['terrain', 'ocean', 'grid', 'tunnel', 'podium', 'building', 'ribbon']],
  ['Simulações', ['dust', 'fire', 'smoke', 'explosion', 'debris', 'rain', 'lightning', 'shield', 'portal', 'beam']],
  ['Quatro dimensões', HYPER],
];
