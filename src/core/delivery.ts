// Entregas prontas e contas da exportação: tamanho e tempo previstos, onde o tempo foi gasto e a conferência do arquivo.
export type Quality = 'low' | 'medium' | 'high' | 'max';
export interface Delivery {
  id: string; label: string; format: string;
  /** Menor lado da imagem. */
  size: number;
  /** Maior taxa de quadros aceita; abaixo dela vale a do projeto. */
  mostRate: number;
  quality: Quality;
  /** Bits por segundo a 30 quadros; sem ele, manda a qualidade e o tamanho depende da imagem. */
  bitrate?: number;
  /** Feita para vídeo em pé. */
  tall?: boolean;
}

/** O aplicativo comprime de novo: as taxas ficam acima do que o YouTube recomenda para o envio (8 Mbps em 1080p a 30 quadros). */
export const DELIVERIES: Delivery[] = [
  { id: 'shorts', label: 'YouTube Shorts', format: 'mp4-h264', size: 1080, mostRate: 60, quality: 'high', bitrate: 12e6, tall: true },
  { id: 'tiktok', label: 'TikTok', format: 'mp4-h264', size: 1080, mostRate: 60, quality: 'high', bitrate: 12e6, tall: true },
  { id: 'reels', label: 'Instagram Reels', format: 'mp4-h264', size: 1080, mostRate: 30, quality: 'high', bitrate: 12e6, tall: true },
  { id: 'youtube', label: 'YouTube 4K', format: 'mp4-h264', size: 2160, mostRate: 60, quality: 'high', bitrate: 45e6 },
  { id: 'preview', label: 'Prévia rápida', format: 'mp4-h264', size: 360, mostRate: 30, quality: 'low', bitrate: 9e5 },
  { id: 'message', label: 'WhatsApp e e-mail', format: 'mp4-h264', size: 480, mostRate: 30, quality: 'low', bitrate: 15e5 },
  { id: 'master', label: 'Arquivo mestre', format: 'mov-h264', size: 2160, mostRate: 240, quality: 'max' },
];
export const deliveryById = (id: string) => DELIVERIES.find(d => d.id === id) ?? null;
export const rateFor = (d: Delivery, fps: number) => Math.min(d.mostRate, fps);
/** Movimento mais fluido tem o dobro de quadros, mas eles se parecem mais entre si: metade a mais basta. */
export const bitrateFor = (d: Delivery, rate: number) => d.bitrate === undefined ? undefined : Math.round(d.bitrate * (rate > 30 ? 1.5 : 1));

export type Codec = 'avc' | 'hevc' | 'av1' | 'vp9' | 'vp8';
const CODEC_WEIGHT: Record<Codec, number> = { avc: 1, hevc: 0.6, vp9: 0.6, av1: 0.4, vp8: 1.2 }, LEVEL: Record<Quality, number> = { low: 0.25, medium: 0.5, high: 0.75, max: 1 };
/** Taxa típica de cada qualidade. É a mesma conta do gravador, mas cenas paradas saem menores e cenas agitadas, maiores. */
export const usualBitrate = (codec: Codec, width: number, height: number, quality: Quality) =>
  3e6 * (width * height / (1920 * 1080)) ** 0.95 * CODEC_WEIGHT[codec] * 0.3 * Math.exp(2.5538 * LEVEL[quality]);
export const bytesOf = (videoBitrate: number, audioBitrate: number, seconds: number) => (videoBitrate + audioBitrate) / 8 * seconds;

/** Limites de tamanho mais pedidos por aplicativos e formulários, em MB de 1.000.000 de bytes. */
export const SIZE_LIMITS = [16, 25, 50, 100, 287] as const;
/** Folga para o cabeçalho do arquivo e para as cenas agitadas, que passam da média. */
const SPARE = 0.92;
export type Loss = 'none' | 'small' | 'clear' | 'heavy';
/**
 * Taxa de vídeo que cabe no limite e a perda estimada, comparada com a qualidade alta do mesmo tamanho.
 * É estimativa: cena parada perde menos, cena agitada perde mais. `null` quando nem a menor taxa útil cabe.
 */
export function fitSize(megabytes: number, audioBitrate: number, seconds: number, usual: number, wanted: number): { bitrate: number; loss: Loss } | null {
  const room = megabytes * 8e6 * SPARE / Math.max(0.1, seconds) - audioBitrate;
  if (room < Math.min(1e5, usual)) return null;
  const bitrate = Math.round(Math.min(room, wanted)), share = bitrate / usual;
  return { bitrate, loss: share >= 0.95 ? 'none' : share >= 0.55 ? 'small' : share >= 0.25 ? 'clear' : 'heavy' };
}

/** O que esta máquina já fez, em pixels gravados por segundo, para cada gravador. */
export type Speeds = Record<string, number>;
export const speedKey = (codec: string, hardware: boolean) => `${codec}:${hardware ? 'gpu' : 'cpu'}`;
/** A última medida pesa mais: o projeto de agora se parece com o de há pouco. */
export function learnSpeed(speeds: Speeds, key: string, pixelsPerSecond: number): Speeds {
  if (!(pixelsPerSecond > 0) || !Number.isFinite(pixelsPerSecond)) return speeds;
  return { ...speeds, [key]: speeds[key] ? speeds[key] * 0.35 + pixelsPerSecond * 0.65 : pixelsPerSecond };
}

export const STAGES = ['read', 'draw', 'write', 'sound'] as const;
export type Stage = (typeof STAGES)[number];
/** Segundos gastos em cada etapa, somando todos os trabalhos em paralelo. */
export type Spent = Record<Stage, number>;
export const noTime = (): Spent => ({ read: 0, draw: 0, write: 0, sound: 0 });
/** A etapa que mais segurou a exportação e quanto do tempo foi dela. */
export function bottleneck(spent: Spent): { stage: Stage; share: number } | null {
  const total = STAGES.reduce((sum, s) => sum + spent[s], 0);
  if (!(total > 0)) return null;
  const stage = STAGES.reduce((most, s) => spent[s] > spent[most] ? s : most);
  return { stage, share: spent[stage] / total };
}
/** A partir de quantas vezes a duração do vídeo vale explicar a demora. */
export const SLOW = 2;

export interface Expected { width: number; height: number; fps: number; duration: number; video: boolean; /** Volume da mistura, ou null se é silêncio. */ lufs: number | null }
export interface Measured { width: number; height: number; frames: number; duration: number; sound: boolean; lufs: number | null; peak: number; /** null: não havia legenda para conferir ou a diferença era pequena demais. */ captions: boolean | null; sha256: string | null }
export type CheckId = 'duration' | 'size' | 'rate' | 'sound' | 'loudness' | 'captions';
export interface Check { id: CheckId; ok: boolean; want: string; got: string }

const round = (v: number, digits: number) => String(Math.round(v * 10 ** digits) / 10 ** digits);
/** Compara o arquivo pronto com o que foi pedido. */
export function checksOf(want: Expected, got: Measured): Check[] {
  const list: Check[] = [], add = (id: CheckId, ok: boolean, a: string, b: string) => { list.push({ id, ok, want: a, got: b }); };
  // Formatos de som arredondam para blocos de até 0,1 s.
  add('duration', Math.abs(got.duration - want.duration) <= Math.max(0.12, 1.5 / want.fps), `${round(want.duration, 2)} s`, `${round(got.duration, 2)} s`);
  if (want.video) {
    add('size', got.width === want.width && got.height === want.height, `${want.width} × ${want.height}`, `${got.width} × ${got.height}`);
    const frames = Math.max(1, Math.round(want.duration * want.fps));
    add('rate', got.frames === frames, `${round(want.fps, 2)} fps, ${frames}`, `${round(got.frames / want.duration, 2)} fps, ${got.frames}`);
  }
  const loud = (v: number | null) => v === null ? '—' : `${round(v, 1)} LUFS`;
  add('sound', got.sound, '1', got.sound ? '1' : '0');
  if (got.sound && (want.lufs !== null || got.lufs !== null)) add('loudness', want.lufs !== null && got.lufs !== null && Math.abs(want.lufs - got.lufs) <= 1.5, loud(want.lufs), loud(got.lufs));
  if (got.captions !== null) add('captions', got.captions, '1', got.captions ? '1' : '0');
  return list;
}

/** Nome livre numa pasta: "Vídeo", "Vídeo (2)"… Nunca grava por cima do que já existe. */
export function freeName(name: string, taken: (name: string) => boolean): string {
  const dot = name.lastIndexOf('.'), base = dot > 0 ? name.slice(0, dot) : name, end = dot > 0 ? name.slice(dot) : '';
  let found = name;
  for (let n = 2; taken(found); n++) found = `${base} (${n})${end}`;
  return found;
}
