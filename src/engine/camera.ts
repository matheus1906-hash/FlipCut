import type { CameraReply } from './camera-worker';

/** Gravações que só o programa do fabricante abre. O FlipCut explica o caminho em vez de falhar sem motivo. */
const CLOSED: [RegExp, string][] = [
  [/\.r3d$/i, 'R3D é o RAW fechado da RED. No REDCINE-X PRO (gratuito), exporte em ProRes e importe aqui.'],
  [/\.braw$/i, 'BRAW é o RAW fechado da Blackmagic. No DaVinci Resolve (gratuito), exporte em ProRes ou DNxHR e importe aqui.'],
  [/\.(ari|arx)$/i, 'ARRIRAW é o RAW fechado da ARRI. No ARRI Reference Tool (gratuito), exporte em ProRes e importe aqui.'],
  [/\.(crm|rmf)$/i, 'Cinema RAW Light é o RAW fechado da Canon. No Cinema RAW Development (gratuito), exporte em ProRes e importe aqui.'],
  [/\.(nev|dng)$/i, 'Este RAW ainda não abre direto. Exporte em ProRes ou DNxHR no programa da câmera e importe aqui.'],
];
export const closedFormat = (name: string) => CLOSED.find(([re]) => re.test(name))?.[1] ?? null;

const MAX_SIDE = 4096; // o maior lado que os gravadores H.264 de quase toda placa aceitam

/** Converte um arquivo de câmera numa cópia de edição que toca em tempo real. */
export function convertCamera(file: Blob, threads: number, onProgress: (ratio: number) => void): Promise<{ file: Blob; info: string }> {
  const worker = new Worker(new URL('./camera-worker.ts', import.meta.url), { type: 'module' });
  return new Promise<{ file: Blob; info: string }>((ok, fail) => {
    worker.onerror = e => fail(new Error(e.message || 'formato não reconhecido ou arquivo danificado'));
    worker.onmessage = ({ data }: MessageEvent<CameraReply>) => {
      if ('progress' in data) onProgress(data.progress); else if ('file' in data) ok(data); else fail(new Error(data.error));
    };
    worker.postMessage({ file, threads, maxSide: MAX_SIDE });
  }).finally(() => worker.terminate());
}
