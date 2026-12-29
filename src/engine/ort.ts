// O motor de redes neurais é o mesmo da transcrição: um arquivo só no instalador.
import * as ort from 'onnxruntime-web/webgpu';
import engineCode from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import engineBinary from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';

export async function openNet(url: string, threads: number) {
  ort.env.wasm.wasmPaths = { mjs: new URL(engineCode, self.location.href).href, wasm: new URL(engineBinary, self.location.href).href };
  // Vários núcleos exigem memória compartilhada, que só existe com a página isolada de outras origens.
  ort.env.wasm.numThreads = self.crossOriginIsolated ? threads : 1;
  const reply = await fetch(url);
  if (!reply.ok) throw new Error('o detector de rostos não veio com o programa');
  return ort.InferenceSession.create(new Uint8Array(await reply.arrayBuffer()), { executionProviders: ['wasm'] });
}
export const tensorOf = (data: Float32Array, dims: number[]) => new ort.Tensor('float32', data, dims);
