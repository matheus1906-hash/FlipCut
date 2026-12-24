// Abre arquivos de câmera que o navegador não lê (MXF, DNxHR, CineForm, ProRes, HEVC sem apoio da placa…)
// e grava uma cópia de edição, em H.264 quando a máquina permite. A leitura é do FFmpeg, isolado em WebAssembly.
import { AudioSample, AudioSampleSource, Mp4OutputFormat, Output, QUALITY_HIGH, StreamTarget, VideoSample, VideoSampleSource, canEncodeAudio, getFirstEncodableVideoCodec, type StreamTargetChunk } from 'mediabunny';
import { registerAacEncoder } from '@mediabunny/aac-encoder';

export type CameraReply = { progress: number } | { file: Blob; info: string } | { error: string };
interface Decoder {
  HEAPU8: Uint8Array; HEAPF32: Float32Array; UTF8ToString(at: number): string;
  _fc_open(size: number, maxSide: number, threads: number): number; _fc_next(): number; _fc_picture(): number; _fc_sound(): number; _fc_sound_size(): number; _fc_time(): number;
  _fc_width(): number; _fc_height(): number; _fc_source_width(): number; _fc_source_height(): number; _fc_has_audio(): number; _fc_rotation(): number; _fc_rate(): number; _fc_duration(): number; _fc_codec(): number; _fc_bits(): number;
}

/** Leitura imediata, que só existe dentro de processos em segundo plano. */
declare const FileReaderSync: new () => { readAsArrayBuffer(b: Blob): ArrayBuffer };

const RATE = 48_000;
const KEYFRAME_SECONDS = 0.5;
const PIECE = 8 * 1024 * 1024;

/** Lê o arquivo em pedaços: um original de dezenas de gigabytes não cabe na memória. */
function reader(file: Blob) {
  const sync = new FileReaderSync();
  let start = -1, piece = new Uint8Array();
  return (size: number, at: number) => {
    if (start < 0 || at < start || at + size > start + piece.length) { start = at; piece = new Uint8Array(sync.readAsArrayBuffer(file.slice(at, at + Math.max(size, PIECE)))); }
    return piece.subarray(at - start, at - start + size);
  };
}

/** Junta a saída em pedaços que o navegador pode guardar em disco. */
class Collector {
  private file = new Blob();
  private waiting: BlobPart[] = [];
  private size = 0;
  readonly stream = new WritableStream<StreamTargetChunk>({ write: ({ data, position }) => {
    const copy = data.slice();
    if (position === this.size) { this.waiting.push(copy); this.size += copy.length; if (this.waiting.length > 64) this.gather(); return; }
    this.gather(); // o cabeçalho é corrigido no fim
    this.file = new Blob([this.file.slice(0, position), copy, this.file.slice(position + copy.length)]);
    this.size = this.file.size;
  } });
  private gather() { this.file = new Blob([this.file, ...this.waiting]); this.waiting = []; }
  result() { this.gather(); return new Blob([this.file], { type: 'video/mp4' }); }
}

async function convert(file: Blob, threads: number, maxSide: number, onProgress: (p: number) => void) {
  const read = reader(file);
  const path = new URL(`${import.meta.env.BASE_URL}decoder/decoder.mjs`, location.origin).href.replace(/\/\.\//, '/');
  const { default: create } = await import(/* @vite-ignore */ path) as { default: (o: object) => Promise<Decoder> };
  const d: Decoder = await create({ readAt: (to: number, size: number, at: number) => { const bytes = read(size, at); d.HEAPU8.set(bytes, to); return bytes.length; }, print: () => {}, printErr: () => {} });
  const state = d._fc_open(file.size, maxSide, threads);
  if (state === -4) throw new Error('o vídeo está num formato RAW fechado pelo fabricante; converta para ProRes ou DNxHR no programa da câmera');
  if (state) throw new Error('formato não reconhecido ou arquivo danificado');
  const [width, height, duration] = [d._fc_width(), d._fc_height(), d._fc_duration()], fps = Math.min(240, Math.max(1, d._fc_rate() || 25));
  const quality = Math.min(160e6, Math.max(12e6, width * height * fps * 0.35));
  const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width, height, bitrate: quality });
  if (!codec) throw new Error('este computador não grava vídeo neste tamanho');
  if (!(await canEncodeAudio('aac'))) registerAacEncoder();

  const out = new Collector(), output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: new StreamTarget(out.stream) });
  const video = new VideoSampleSource({ codec, bitrate: quality, keyFrameInterval: KEYFRAME_SECONDS });
  output.addVideoTrack(video, { rotation: (Math.round(d._fc_rotation() / 90) * 90 % 360) as 0 | 90 | 180 | 270 });
  const audio = d._fc_has_audio() ? new AudioSampleSource({ codec: 'aac', quality: QUALITY_HIGH }) : null;
  if (audio) output.addAudioTrack(audio);
  await output.start();
  let last = -1, heard = 0, frames = 0;
  for (let kind = d._fc_next(); kind; kind = d._fc_next()) {
    if (kind === 1) {
      let time = d._fc_time();
      if (time < 0 || time <= last) time = last + 1 / fps; // arquivos sem marcação de tempo seguem o ritmo da câmera
      if (!frames && time < 1 / fps) time = 0;
      const at = d._fc_picture(), sample = new VideoSample(d.HEAPU8.slice(at, at + width * height * 1.5), {
        format: 'I420', codedWidth: width, codedHeight: height, timestamp: time, duration: 1 / fps, colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } });
      await video.add(sample);
      sample.close();
      last = time;
      if (++frames % 5 === 0 && duration) onProgress(Math.min(0.99, time / duration));
    } else if (audio) {
      const count = d._fc_sound_size(), at = d._fc_sound() / 4;
      const time = d._fc_time();
      if (time > heard + 0.1) heard = time; // buraco no som do original
      const sample = new AudioSample({ data: d.HEAPF32.slice(at, at + count * 2), format: 'f32', numberOfChannels: 2, sampleRate: RATE, timestamp: heard });
      await audio.add(sample);
      sample.close();
      heard += count / RATE;
    }
  }
  if (!frames) throw new Error('nenhum quadro pôde ser lido');
  await output.finalize();
  return { file: out.result(), info: `${d.UTF8ToString(d._fc_codec())} ${d._fc_source_width()}x${d._fc_source_height()} ${d._fc_bits()} bits` };
}

self.onmessage = async ({ data }: MessageEvent<{ file: Blob; threads: number; maxSide: number }>) => {
  const reply = (r: CameraReply) => (self as unknown as { postMessage(m: CameraReply): void }).postMessage(r);
  try { reply(await convert(data.file, data.threads, data.maxSide, progress => reply({ progress }))); } catch (e) { reply({ error: e instanceof Error ? e.message : String(e) }); }
};
