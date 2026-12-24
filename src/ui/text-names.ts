import type { TextAnimation, TextFont, TextStyle } from '../core/types';

export const TEXT_STYLE_NAMES: Record<TextStyle, string> = { title: 'Título', plain: 'Sem sombra', box: 'Caixa', tape: 'Fita', outline: 'Contorno', hollow: 'Só a borda', solid: 'Com volume', neon: 'Neon', karaoke: 'Palavra a palavra' };
export const TEXT_FONT_NAMES: Record<TextFont, string> = { sans: 'Moderna', impact: 'Impacto', poster: 'Cartaz', narrow: 'Estreita', elegant: 'Elegante', script: 'Cursiva', hand: 'Escrita à mão', mono: 'Máquina', marker: 'Marcador', comic: 'Quadrinhos', pixel: 'Videogame', epic: 'Épica', retro: 'Letreiro' };
export const TEXT_ANIMATION_NAMES: Record<TextAnimation, string> = { none: 'Nenhuma', pop: 'Surgir', type: 'Digitar', words: 'Uma palavra por vez', fade: 'Aparecer aos poucos', rise: 'Subir', drop: 'Cair', slide: 'Entrar pelo lado', slam: 'Bater na tela', spring: 'Mola', turn: 'Girar como porta', flip: 'Tombar', spin: 'Rodar', shake: 'Tremer', flicker: 'Piscar' };
