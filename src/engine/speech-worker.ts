// Transcreve fala com o Whisper, inteiro dentro do computador. O modelo e o motor vêm junto com o app.
import { Tensor, env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import engineCode from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import engineBinary from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import { SPEECH_RATE, levelSpeech, splitSpeech, type Word } from '../core/speech';

/** `models`: caminho da pasta, sem o servidor; a biblioteca só trata como local o que não tem endereço completo. */
export interface SpeechSetup { models: string; model: string; threads: number }
export interface SpeechTask { sound: Float32Array; language: string | null; toEnglish: boolean }
export type ToSpeech = { setup: SpeechSetup } | { task: SpeechTask };
export type FromSpeech =
  | { kind: 'ready' } | { kind: 'progress'; ratio: number }
  | { kind: 'words'; words: Word[]; language: string | null } | { kind: 'error'; message: string };

const send = (message: FromSpeech) => (self as unknown as { postMessage(m: FromSpeech): void }).postMessage(message);

async function load({ models, model, threads }: SpeechSetup) {
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = models;
  env.useBrowserCache = false;
  env.useWasmCache = false;
  const wasm = env.backends.onnx.wasm!;
  wasm.wasmPaths = { mjs: new URL(engineCode, self.location.href).href, wasm: new URL(engineBinary, self.location.href).href };
  // Vários núcleos exigem memória compartilhada, que só existe com a página isolada de outras origens.
  wasm.numThreads = self.crossOriginIsolated ? threads : 1;
  return pipeline('automatic-speech-recognition', model, { device: 'wasm', dtype: 'q8' });
}

const NO_SPEECH = '<|nocaptions|>';
/** Em testes, música e ruído passam de 0,8 e fala real fica abaixo de 0,1. */
const SILENT = 0.6;
/** Certeza necessária para usar o idioma também nos trechos seguintes. */
const SURE = 0.5;

/** Escuta um trecho antes de transcrever: há fala? Em que idioma? Sem isto, o modelo inventa frases sobre música. */
async function listen(speech: AutomaticSpeechRecognitionPipeline, sound: Float32Array) {
  const { model, processor, tokenizer } = speech as unknown as {
    model: { (inputs: object): Promise<{ logits: Tensor }>; generation_config: { decoder_start_token_id: number; lang_to_id: Record<string, number> } };
    processor: { feature_extractor: (sound: Float32Array) => Promise<{ input_features: Tensor }> };
    tokenizer: { convert_tokens_to_ids(tokens: string[]): number[] };
  };
  const { decoder_start_token_id: first, lang_to_id: languages } = model.generation_config;
  const { input_features } = await processor.feature_extractor(sound);
  const { logits } = await model({ input_features, decoder_input_ids: new Tensor('int64', BigInt64Array.from([BigInt(first)]), [1, 1]) });
  const scores = logits.data as Float32Array;
  const highest = scores.reduce((a, b) => Math.max(a, b));
  const total = scores.reduce((sum, v) => sum + Math.exp(v - highest), 0);
  const chance = (id: number) => Math.exp(scores[id] - highest) / total;
  const [token, id] = Object.entries(languages).reduce((best, now) => scores[now[1]] > scores[best[1]] ? now : best);
  const [silence] = tokenizer.convert_tokens_to_ids([NO_SPEECH]);
  return { language: token.slice(2, -2), sure: chance(id) > SURE, speaking: chance(silence) < SILENT }; // "<|pt|>"
}

async function transcribe(speech: AutomaticSpeechRecognitionPipeline, { sound, language, toEnglish }: SpeechTask) {
  const parts = splitSpeech(sound), words: Word[] = [];
  const total = parts.reduce((sum, [a, b]) => sum + b - a, 0);
  let done = 0, known = language;
  for (const [from, to] of parts) {
    const part = levelSpeech(sound.subarray(from, to));
    const heard = await listen(speech, part);
    if (heard.speaking) {
      if (heard.sure) known ??= heard.language;
      const { chunks } = await speech(part, { language: known ?? heard.language, task: toEnglish ? 'translate' : 'transcribe', return_timestamps: 'word' }) as
        { chunks?: { text: string; timestamp: [number, number | null] }[] };
      const offset = from / SPEECH_RATE, limit = to / SPEECH_RATE;
      for (const { text, timestamp: [start, end] } of chunks ?? []) {
        const at = Math.min(limit, offset + start);
        words.push({ text, start: at, end: Math.max(at, Math.min(limit, offset + (end ?? start + 0.3))) });
      }
    }
    done += to - from;
    send({ kind: 'progress', ratio: done / total });
  }
  send({ kind: 'words', words, language: known });
}

let speech: AutomaticSpeechRecognitionPipeline | null = null;
self.onmessage = async ({ data }: MessageEvent<ToSpeech>) => {
  try {
    if ('setup' in data) { speech = await load(data.setup); send({ kind: 'ready' }); } else await transcribe(speech!, data.task);
  } catch (e) { send({ kind: 'error', message: e instanceof Error ? e.message : String(e) }); }
};
