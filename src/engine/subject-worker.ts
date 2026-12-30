// Procura rostos, pessoas e animais numa imagem, dentro do computador.
import type { InferenceSession } from 'onnxruntime-web';
import { BODY_SIZE, FACE_SIZE, headInside, readBodies, readFaces, type Subject } from '../core/subjects';
import { readThings } from '../core/things';
import { openNet, tensorOf } from './ort';

export type ToSubjects = { models: string; threads: number } | { image: ImageBitmap; /** Só os nomes do que aparece, sem procurar rostos. */ things?: true };
export type FromSubjects = { kind: 'ready' } | { kind: 'found'; found: Subject[] } | { kind: 'things'; ids: number[] } | { kind: 'error'; message: string };

const send = (message: FromSubjects) => (self as unknown as { postMessage(m: FromSubjects): void }).postMessage(message);
let faces: InferenceSession | null = null, bodies: InferenceSession | null = null;

/** Encaixa a imagem no canto de cima e devolve os canais em azul, verde e vermelho, como as redes foram treinadas. */
function inputOf(image: ImageBitmap, size: number) {
  const canvas = new OffscreenCanvas(size, size), g = canvas.getContext('2d', { willReadFrequently: true })!;
  const k = size / Math.max(image.width, image.height), wide = Math.round(image.width * k), tall = Math.round(image.height * k), count = size * size;
  g.fillStyle = 'rgb(114,114,114)'; g.fillRect(0, 0, size, size);
  g.drawImage(image, 0, 0, wide, tall);
  const { data } = g.getImageData(0, 0, size, size), out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { out[i] = data[i * 4 + 2]; out[count + i] = data[i * 4 + 1]; out[count * 2 + i] = data[i * 4]; }
  return { tensor: tensorOf(out, [1, 3, size, size]), wide, tall, data };
}

async function name(image: ImageBitmap): Promise<number[]> {
  const { tensor } = inputOf(image, BODY_SIZE);
  image.close();
  return readThings((await bodies!.run({ [bodies!.inputNames[0]]: tensor }))[bodies!.outputNames[0]].data as Float32Array);
}

async function look(image: ImageBitmap): Promise<Subject[]> {
  const a = inputOf(image, FACE_SIZE), b = inputOf(image, BODY_SIZE);
  image.close();
  const seen = await faces!.run({ [faces!.inputNames[0]]: a.tensor }), whole = await bodies!.run({ [bodies!.inputNames[0]]: b.tensor });
  const found = readBodies(whole[bodies!.outputNames[0]].data as Float32Array, b.wide, b.tall);
  if (found.some(s => s.kind === 'animal')) {
    const gray = new Float32Array(b.wide * b.tall);
    for (let y = 0; y < b.tall; y++) for (let x = 0; x < b.wide; x++) { const i = (y * BODY_SIZE + x) * 4; gray[y * b.wide + x] = (b.data[i] + b.data[i + 1] * 2 + b.data[i + 2]) / 4; }
    for (const s of found) if (s.kind === 'animal') s.head = headInside(gray, b.wide, b.tall, s.box);
  }
  return [...readFaces(Object.fromEntries(Object.entries(seen).map(([name, t]) => [name, t.data as Float32Array])), a.wide, a.tall),
    ...found];
}

self.onmessage = async ({ data }: MessageEvent<ToSubjects>) => {
  try {
    if ('models' in data) {
      faces = await openNet(`${data.models}faces.onnx`, data.threads);
      bodies = await openNet(`${data.models}bodies.onnx`, data.threads);
      send({ kind: 'ready' });
    } else if (data.things) send({ kind: 'things', ids: await name(data.image) });
    else send({ kind: 'found', found: await look(data.image) });
  } catch (e) { send({ kind: 'error', message: e instanceof Error ? e.message : String(e) }); }
};
