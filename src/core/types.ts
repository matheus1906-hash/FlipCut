export type MediaKind = 'video' | 'image' | 'audio' | 'lut';
export type TrackKind = 'video' | 'main' | 'audio';
export type SideIndex = 0 | 1;

export interface Media {
  id: string; name: string; kind: MediaKind;
  /** Tamanho do arquivo em bytes; com o nome, serve para religar mídias ausentes. */
  size: number;
  /** Segundos; 0 para imagens e LUTs. */
  duration: number;
  width: number; height: number; hasAudio: boolean; thumb: string;
}

/** Posição na roda de cor (x, y entre -1 e 1) e nível geral. */
export interface Wheel { x: number; y: number; level: number }

export const TONES = ['exposure', 'contrast', 'shadows', 'highlights', 'temperature', 'tint', 'saturation'] as const;
export type Tone = (typeof TONES)[number];
export type WheelName = 'lift' | 'gamma' | 'gain';

export interface Color extends Record<Tone, number>, Record<WheelName, Wheel> {
  vignette: number; lutId: string | null; lutMix: number;
}

export interface ChromaKey { on: boolean; color: string; similarity: number; softness: number }

export const ANIMATED = ['scale', 'x', 'y', 'rotation', 'opacity', 'volume'] as const;
export type AnimatedProp = (typeof ANIMATED)[number];
export const EASES = ['linear', 'smooth', 'hold'] as const;
export type Ease = (typeof EASES)[number];
/** `t` em segundos a partir do início do clipe; pode ficar fora dele após um corte. */
export interface Keyframe { t: number; v: number; ease: Ease }

export const BLENDS = ['normal', 'multiply', 'screen', 'add'] as const;
export type Blend = (typeof BLENDS)[number];
export const TEXT_STYLES = ['title', 'box', 'outline', 'karaoke'] as const;
export type TextStyle = (typeof TEXT_STYLES)[number];
export const TEXT_ANIMATIONS = ['none', 'pop', 'type'] as const;
export type TextAnimation = (typeof TEXT_ANIMATIONS)[number];
export const TRANSITIONS = ['dissolve', 'wipe', 'slide', 'zoom'] as const;
export type TransitionType = (typeof TRANSITIONS)[number];
export interface Transition { type: TransitionType; duration: number }

/** Uma versão do clipe. Todo clipe tem o lado A e, opcionalmente, o lado B. */
export interface Side extends Record<AnimatedProp, number> {
  mediaId: string | null;
  text: string; textColor: string; textStyle: TextStyle; textAnimation: TextAnimation;
  /** Ponto de entrada na mídia original, em segundos. */
  in: number;
  duration: number; speed: number;
  fadeIn: number; fadeOut: number; voice: boolean;
  mirror: boolean; blend: Blend; blur: number; fillBlur: boolean;
  color: Color; chroma: ChromaKey;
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

export interface Track { id: string; kind: TrackKind; name: string; muted: boolean; hidden: boolean; clips: Clip[] }

export interface Project {
  name: string; width: number; height: number; fps: number;
  media: Media[]; markers: number[];
  /** Na ordem da tela: vídeo de cima para baixo, principal, áudio. */
  tracks: Track[];
}
