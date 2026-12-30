import type { SpeechSettings } from './captions';
import type { Film } from './film';
import type { CheckItem } from './opening';
import type { Post } from './post';
import type { Scene3D } from './scene';

export type MediaKind = 'video' | 'image' | 'audio' | 'lut' | 'model';
export type TrackKind = 'video' | 'main' | 'audio';
export type SideIndex = 0 | 1;

export interface Media {
  id: string; name: string; kind: MediaKind;
  /** Tamanho do arquivo em bytes; com o nome, serve para religar mídias ausentes. */
  size: number;
  /** Segundos; 0 para imagens e LUTs. */
  duration: number;
  width: number; height: number; hasAudio: boolean; thumb: string;
  /** Crédito que a licença pede, em músicas do acervo. */
  credit?: string;
}

/** Posição na roda de cor (x, y entre -1 e 1) e nível geral. */
export interface Wheel { x: number; y: number; level: number }

export const TONES = ['exposure', 'contrast', 'shadows', 'highlights', 'temperature', 'tint', 'saturation', 'vibrance', 'hueShift', 'detail'] as const;
export type Tone = (typeof TONES)[number];
/** Sombras, médios, luzes e tudo junto; as três últimas agem só na sua faixa de brilho. */
export const WHEEL_NAMES = ['lift', 'gamma', 'gain', 'offset', 'dark', 'middle', 'bright'] as const;
export type WheelName = (typeof WHEEL_NAMES)[number];

export interface Point { x: number; y: number }
/** Curvas de tom: sem pontos, a curva é neutra. */
export const TONE_CURVES = ['luma', 'red', 'green', 'blue'] as const;
/** Curvas por matiz: o eixo x é a cor original; y = 0,5 não altera. */
export const HUE_CURVES = ['hueHue', 'hueSat', 'hueLum'] as const;
/** Curvas por saturação ou brilho: o eixo x é o valor original; y = 0,5 não altera. */
export const LEVEL_CURVES = ['satSat', 'lumSat', 'satLum'] as const;
export const ALL_CURVES = [...TONE_CURVES, ...HUE_CURVES, ...LEVEL_CURVES] as const;
export type CurveName = (typeof ALL_CURVES)[number];
export type Curves = Record<CurveName, Point[]>;

export const WINDOW_SHAPES = ['none', 'ellipse', 'rect', 'linear'] as const;
/** Área da imagem, em coordenadas de 0 a 1. Limita um nó de cor ou recorta um clipe. */
export interface Window {
  shape: (typeof WINDOW_SHAPES)[number];
  x: number; y: number; width: number; height: number;
  rotation: number; feather: number; invert: boolean;
}

/** Seleciona pela cor: matiz, saturação e brilho. */
export interface Qualifier {
  on: boolean; hue: number; hueWidth: number;
  satMin: number; satMax: number; lumMin: number; lumMax: number; softness: number;
}

/** Um passo da correção de cor. Os nós de um clipe são aplicados em sequência. */
export interface ColorNode extends Record<Tone, number>, Record<WheelName, Wheel> {
  id: string; name: string; on: boolean; mix: number;
  /** Brilho que o contraste não move. */
  pivot: number;
  vignette: number; lutId: string | null; lutMix: number;
  /** Perfil de filme do catálogo; ocupa o lugar da LUT. */
  film: string;
  curves: Curves; window: Window; qualifier: Qualifier;
}

/** Equalizador de três faixas, em decibéis. */
export interface Equalizer { low: number; mid: number; high: number }

/** Um efeito aplicado; `values` segue a ordem dos parâmetros no catálogo. */
export interface Effect { type: string; on: boolean; values: number[] }

export const KEY_MODES = ['color', 'light', 'dark'] as const;
/** `mode`: recorta por cor, pelas partes claras ou pelas escuras. */
export interface ChromaKey { on: boolean; mode: (typeof KEY_MODES)[number]; color: string; similarity: number; softness: number; spill: number; shrink: number; smooth: number }

export const ANIMATED = ['scale', 'x', 'y', 'rotation', 'tiltX', 'tiltY', 'depth', 'opacity', 'volume'] as const;
export type AnimatedProp = (typeof ANIMATED)[number];
export const EASES = ['linear', 'smooth', 'hold', 'in', 'out', 'back', 'bounce', 'elastic', 'curve'] as const;
export type Ease = (typeof EASES)[number];
/** `t` em segundos a partir do início do clipe; pode ficar fora dele após um corte. */
/** Alças entre um ponto e o seguinte, em fração do trecho: x1, y1, x2, y2. O y pode passar de 0 a 1. */
export type Handles = [number, number, number, number];
export interface Keyframe { t: number; v: number; ease: Ease; /** Só para o ritmo `curve`. */ curve?: Handles }

export const BLENDS = ['normal', 'multiply', 'screen', 'add', 'overlay', 'softlight', 'hardlight', 'darken', 'lighten', 'dodge', 'burn',
  'linearburn', 'vividlight', 'difference', 'exclusion', 'subtract', 'divide', 'hue', 'saturation', 'color', 'luminosity', 'linearlight', 'pinlight', 'hardmix', 'darkercolor', 'lightercolor', 'dissolve'] as const;
export type Blend = (typeof BLENDS)[number];
export const TEXT_STYLES = ['title', 'box', 'outline', 'karaoke', 'plain', 'tape', 'neon', 'hollow', 'solid'] as const;
export type TextStyle = (typeof TEXT_STYLES)[number];
export const TEXT_FONTS = ['sans', 'impact', 'poster', 'narrow', 'elegant', 'script', 'hand', 'mono', 'marker', 'comic', 'pixel', 'epic', 'retro'] as const;
export type TextFont = (typeof TEXT_FONTS)[number];
export const TEXT_ANIMATIONS = ['none', 'pop', 'type', 'words', 'fade', 'rise', 'drop', 'slide', 'slam', 'spring', 'turn', 'flip', 'spin', 'shake', 'flicker'] as const;
export type TextAnimation = (typeof TEXT_ANIMATIONS)[number];
/** Ritmo de uma entrada, saída ou transição: igual, suave, rápido no começo, devagar no começo, ou rápido nas pontas. */
export const FADE_CURVES = ['linear', 'smooth', 'fast', 'slow', 'sharp'] as const;
export type FadeCurve = (typeof FADE_CURVES)[number];
/** `type` é o id de uma transição do catálogo; sem `curve`, o ritmo é o suave. */
export interface Transition { type: string; duration: number; curve?: FadeCurve }

/** Uma versão do clipe. Todo clipe tem o lado A e, opcionalmente, o lado B. */
export interface Side extends Record<AnimatedProp, number> {
  mediaId: string | null;
  /** `timing`: momento de cada palavra, de 0 a 1 da duração; vazio quando não foi medido. */
  text: string; timing: number[]; /** Modelo com {campos} de onde o texto saiu. */ fill?: string; textColor: string; textFont: TextFont; textStyle: TextStyle;
  /** Cor da caixa, do contorno, do brilho ou do volume, conforme o estilo. */
  textBack: string; textAnimation: TextAnimation;
  /** Ponto de entrada na mídia original, em segundos. */
  in: number;
  duration: number; speed: number; /** Muda a velocidade sem deixar a voz fina ou grossa. */ keepPitch?: boolean;
  /** Entrada e saída do som, em segundos. */
  fadeIn: number; fadeOut: number;
  /** Entrada e saída da imagem, em segundos. */
  showIn: number; showOut: number; curveIn: FadeCurve; curveOut: FadeCurve;
  voice: boolean; pan: number; eq: Equalizer;
  /** Efeitos de som, na ordem em que são aplicados. */
  audio: Effect[];
  mirror: boolean; blend: Blend; blur: number; fillBlur: boolean;
  nodes: ColorNode[]; effects: Effect[]; mask: Window; chroma: ChromaKey;
  /** Camada de ajuste: não tem imagem própria, só altera o que está embaixo. */
  adjust: boolean;
  /** Perfil de cor da câmera, convertido antes de qualquer ajuste; vazio quando o vídeo já vem pronto para a tela. */
  profile: string;
  /** Cena 3D: a imagem do clipe é desenhada a partir dela. */
  scene: Scene3D | null;
  keys: Partial<Record<AnimatedProp, Keyframe[]>>;
}

export interface Clip {
  id: string; start: number;
  sides: [Side, Side | null]; active: SideIndex;
  /** Entrada a partir do clipe anterior da mesma trilha. */
  transition: Transition | null;
  /** Acompanha o clipe da trilha principal que está embaixo dele. */
  linked: boolean;
}

/** Cópia do som de um canal para um grupo. `pre`: antes do volume do canal, então não muda com ele. */
export interface Send { to: string; level: number; pre: boolean }
/** Abaixa este canal enquanto a trilha `by` soa. Limiar e redução em decibéis, tempos em segundos. */
export interface Duck { by: string; threshold: number; depth: number; attack: number; release: number }
export const AUTOMATED = ['volume', 'pan'] as const;
export type Automated = (typeof AUTOMATED)[number];
/** Canal da mesa de som: o de uma trilha, de um grupo ou o geral. */
export interface Channel {
  volume: number; pan: number; audio: Effect[];
  /** Abertura do estéreo: 0 deixa mono, 1 não muda, 2 abre ao máximo. */
  width: number;
  /** Inverte a onda, para casar microfones que se cancelam. */
  flip: boolean;
  /** Grupo que recebe este som; vazio vai direto para o geral. */
  out: string; sends: Send[]; duck: Duck | null;
  /** Movimentos gravados, no tempo do projeto. */
  keys: Partial<Record<Automated, Keyframe[]>>;
}
/** Grupo da mesa: junta canais ou recebe envios, como o retorno de uma reverberação. */
export interface Bus extends Channel { id: string; name: string; muted: boolean }
/** `solo`: enquanto alguma trilha estiver em solo, só as marcadas são ouvidas. */
export interface Track extends Channel { id: string; kind: TrackKind; name: string; muted: boolean; hidden: boolean; solo: boolean; clips: Clip[] }

export interface Project {
  name: string; width: number; height: number; fps: number;
  media: Media[]; markers: number[]; master: Channel; buses: Bus[];
  /** Na ordem da tela: vídeo de cima para baixo, principal, áudio. */
  tracks: Track[];
  /** Roteiro, planos e equipe, quando o projeto é um filme. */
  film?: Film;
  /** Idioma falado, estilo de legenda e nomes próprios deste projeto. */
  speech?: SpeechSettings;
  /** O que conferir antes de publicar. */
  checks?: CheckItem[];
  /** Kit do canal, campos preenchidos e textos da publicação. */
  post?: Post;
  /** Cortes que a pessoa disse que mudam de propósito: `clipe antes>clipe depois`. */
  onPurpose?: string[];
}
