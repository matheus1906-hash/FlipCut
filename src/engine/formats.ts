import {
  Mp3OutputFormat, Mp4OutputFormat, MkvOutputFormat, MovOutputFormat, WavOutputFormat, WebMOutputFormat,
  QUALITY_HIGH, QUALITY_LOW, QUALITY_MEDIUM, QUALITY_VERY_HIGH, Quality as Level, canEncodeAudio, canEncodeVideo,
  type AudioCodec, type OutputFormat, type VideoCodec,
} from 'mediabunny';
import type { Quality } from '../core/delivery';
import type { Project } from '../core/types';
import { SAMPLE_RATE } from './audio';

export interface Format {
  id: string; label: string; hint: string; extension: string; mime: string;
  /** null: só o som. */
  video: VideoCodec | null; audio: AudioCodec;
  create: () => OutputFormat;
}

const video = (id: string, label: string, hint: string, extension: string, mime: string,
  codecs: [VideoCodec, AudioCodec], create: () => OutputFormat): Format =>
  ({ id, label, hint, extension, mime, video: codecs[0], audio: codecs[1], create });
const sound = (id: string, label: string, hint: string, mime: string, codec: AudioCodec, create: () => OutputFormat): Format =>
  ({ id, label, hint, extension: id, mime, video: null, audio: codec, create });

/** Do mais compatível ao mais específico. */
export const FORMATS: Format[] = [
  video('mp4-h264', 'MP4 · H.264', 'Abre em praticamente qualquer aparelho, site e rede social.', 'mp4', 'video/mp4', ['avc', 'aac'], () => new Mp4OutputFormat()),
  video('mp4-hevc', 'MP4 · H.265', 'Arquivo menor. Para aparelhos mais novos.', 'mp4', 'video/mp4', ['hevc', 'aac'], () => new Mp4OutputFormat()),
  video('mp4-av1', 'MP4 · AV1', 'O menor arquivo. Demora mais e pede aparelhos recentes.', 'mp4', 'video/mp4', ['av1', 'aac'], () => new Mp4OutputFormat()),
  video('mov-h264', 'MOV · H.264', 'Para continuar a edição no Final Cut, Premiere ou DaVinci.', 'mov', 'video/quicktime', ['avc', 'aac'], () => new MovOutputFormat()),
  video('webm-vp9', 'WebM · VP9', 'Para sites e navegadores.', 'webm', 'video/webm', ['vp9', 'opus'], () => new WebMOutputFormat()),
  video('webm-vp8', 'WebM · VP8', 'Para navegadores e aparelhos antigos.', 'webm', 'video/webm', ['vp8', 'opus'], () => new WebMOutputFormat()),
  video('mkv-h264', 'MKV · H.264', 'Para players como o VLC e para arquivar.', 'mkv', 'video/x-matroska', ['avc', 'aac'], () => new MkvOutputFormat()),
  sound('mp3', 'MP3 · só o som', 'Toca em qualquer lugar.', 'audio/mpeg', 'mp3', () => new Mp3OutputFormat()),
  sound('m4a', 'M4A · só o som', 'Som melhor que o MP3 no mesmo tamanho.', 'audio/mp4', 'aac', () => new Mp4OutputFormat()),
  sound('wav', 'WAV · só o som', 'Sem perda, para estúdio. Arquivo grande.', 'audio/wav', 'pcm-s16', () => new WavOutputFormat()),
];

export const formatById = (id: string) => FORMATS.find(f => f.id === id)!;

export type { Quality };
const QUALITIES = { low: QUALITY_LOW, medium: QUALITY_MEDIUM, high: QUALITY_HIGH, max: QUALITY_VERY_HIGH };

/** Com taxa definida, o tamanho do arquivo é previsível; sem ela, a nitidez é que fica constante. */
export const levelOf = (quality: Quality, bitrate?: number) => bitrate ? new Level({ bitrate, bitrateMode: 'variable' }) : QUALITIES[quality];

/** Menor lado da imagem, que dá nome à resolução tanto na horizontal quanto na vertical. */
export const SIZES: [number, string][] = [
  [144, '144p'], [240, '240p'], [360, '360p'], [480, '480p'], [720, '720p HD'], [1080, '1080p Full HD'],
  [1440, '1440p 2K'], [2160, '2160p 4K'], [4320, '4320p 8K'],
];
/** Formatos fora do padrão, como o de cinema, ganham também o tamanho exato do projeto. */
export function sizesFor(p: Pick<Project, 'width' | 'height'>): [number, string][] {
  const own = Math.min(p.width, p.height);
  return SIZES.some(([size]) => size === own) ? SIZES : [[own, `${p.width} × ${p.height}`], ...SIZES];
}
export const FRAME_RATES = [24, 25, 30, 50, 60, 90, 120, 144, 240];

const even = (v: number) => Math.max(2, Math.round(v / 2) * 2);
export function outputSize(p: Pick<Project, 'width' | 'height'>, shortSide: number) {
  const k = shortSide / Math.min(p.width, p.height);
  return { width: even(p.width * k), height: even(p.height * k) };
}

/** A placa de vídeo comprime este formato neste tamanho? */
export const hasHardwareEncoder = (codec: VideoCodec, size: { width: number; height: number }, frameRate: number) =>
  canEncodeVideo(codec, { ...size, frameRate, quality: QUALITY_HIGH, hardwareAcceleration: 'prefer-hardware' }).catch(() => false);

/** Gravadores que a placa oferece em Full HD, do mais usado ao mais novo. */
export async function hardwareCodecs(): Promise<{ codec: 'avc' | 'hevc' | 'av1'; hardware: boolean }[]> {
  return Promise.all((['avc', 'hevc', 'av1'] as const).map(async codec => ({ codec, hardware: await hasHardwareEncoder(codec, { width: 1920, height: 1080 }, 30) })));
}

let encoders: Promise<void> | null = null;
/** Nem todo sistema grava AAC e MP3 (o Linux, por exemplo). Estes gravadores garantem os dois em qualquer lugar. */
export const loadEncoders = () => encoders ??= (async () => {
  const [aac, mp3] = await Promise.all([import('@mediabunny/aac-encoder'), import('@mediabunny/mp3-encoder')]);
  const settings = { numberOfChannels: 2, sampleRate: SAMPLE_RATE, quality: QUALITY_HIGH };
  if (!(await canEncodeAudio('aac', settings))) aac.registerAacEncoder();
  if (!(await canEncodeAudio('mp3', settings))) mp3.registerMp3Encoder();
})();

/** Formatos que este computador grava no tamanho e na taxa de quadros pedidos. */
export async function supportedFormats(size: { width: number; height: number }, frameRate: number): Promise<Set<string>> {
  await loadEncoders();
  const checks = await Promise.all(FORMATS.map(async f => {
    const audio = await canEncodeAudio(f.audio, { numberOfChannels: 2, sampleRate: SAMPLE_RATE, quality: QUALITY_HIGH });
    return audio && (!f.video || await canEncodeVideo(f.video, { ...size, frameRate, quality: QUALITY_HIGH }));
  }));
  return new Set(FORMATS.filter((_, i) => checks[i]).map(f => f.id));
}
