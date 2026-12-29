// Regras de segurança do app, sem dependência do Electron para poderem ser testadas.
import { isAbsolute, join, relative, resolve } from 'node:path';

export const SCHEME = 'app';
export const HOST = 'flipcut';
export const START_URL = `${SCHEME}://${HOST}/index.html`;

/**
 * Só o código do próprio app roda, e a página não consegue falar com a rede.
 * 'wasm-unsafe-eval' libera apenas WebAssembly, usado pelos gravadores de AAC e MP3 e pela transcrição; o eval de JavaScript segue proibido.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self'", "font-src 'self'", "img-src 'self' blob: data:", 'media-src blob:',
  "connect-src 'self' blob:", "worker-src 'self' blob:", "base-uri 'none'", "form-action 'none'",
].join('; ');

/** Separa a página de qualquer outra origem. Só assim o Chromium libera a memória dividida entre núcleos que a transcrição usa. */
export const ISOLATION = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' };

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml',
  mjs: 'text/javascript; charset=utf-8', wasm: 'application/wasm', json: 'application/json; charset=utf-8', onnx: 'application/octet-stream',
  mp4: 'video/mp4', mp3: 'audio/mpeg', webp: 'image/webp', woff2: 'font/woff2', gz: 'application/octet-stream', bin: 'application/octet-stream',
};
export const contentType = (file: string) => TYPES[file.split('.').pop() ?? ''] ?? null;

/** Arquivo pedido pela página, ou null se o endereço sair da pasta do app. */
export function resolveAsset(root: string, url: string): string | null {
  let path: string;
  try {
    const u = new URL(url);
    if (u.protocol !== `${SCHEME}:` || u.host !== HOST) return null;
    path = decodeURIComponent(u.pathname);
  } catch { return null; }
  if (path.includes('\0') || path.includes('\\')) return null;
  const file = resolve(join(root, path));
  const inside = relative(root, file);
  return inside && !inside.startsWith('..') && !isAbsolute(inside) && contentType(file) ? file : null;
}

/** Endereços que não saem do computador. Todo o resto é bloqueado. */
export const isLocalRequest = (url: string) => url.startsWith(`${SCHEME}://${HOST}/`) || /^(blob|data|devtools):/.test(url);

/** Única permissão concedida: gravar no arquivo que a pessoa escolheu. */
export const isAllowedPermission = (permission: string) => permission === 'fileSystem';
