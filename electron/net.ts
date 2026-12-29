// A única saída do programa para a internet. A página nunca passa por aqui com um endereço: só com um pedido conhecido.
// Usa o fetch do Node; o do Chromium continua sem rede (ver main.ts).
import { createReadStream, createWriteStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { rm } from 'node:fs/promises';

const WAIT = 20_000, MAX_HOPS = 4;
export type Fetch = typeof fetch;

/** Só https, só nos servidores permitidos, inclusive depois de cada redirecionamento. */
export function isAllowedAddress(address: string, hosts: readonly string[]): boolean {
  try {
    const u = new URL(address);
    return u.protocol === 'https:' && hosts.includes(u.hostname) && !u.port && !u.username && !u.password;
  } catch { return false; }
}

export async function request(address: string, hosts: readonly string[], get: Fetch = fetch, signal?: AbortSignal): Promise<Response> {
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    if (!isAllowedAddress(address, hosts)) throw new Error('endereço não permitido');
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), WAIT);
    let response: Response;
    try {
      response = await get(address, { redirect: 'manual', credentials: 'omit', headers: { 'user-agent': 'FlipCut', accept: '*/*' }, signal: signal ? AbortSignal.any([stop.signal, signal]) : stop.signal });
    } finally { clearTimeout(timer); }
    if (response.status >= 300 && response.status < 400) { address = new URL(response.headers.get('location') ?? '', address).href; continue; }
    if (!response.ok || !response.body) throw new Error(`o servidor respondeu ${response.status}`);
    return response;
  }
  throw new Error('redirecionamentos demais');
}

/** Repassa o conteúdo, interrompendo se passar do tamanho combinado. */
export function limited(body: ReadableStream<Uint8Array>, max: number): ReadableStream<Uint8Array> {
  let total = 0;
  return body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, out) { if ((total += chunk.length) > max) out.error(new Error('arquivo maior que o esperado')); else out.enqueue(chunk); },
  }));
}

export async function readText(response: Response, max: number): Promise<string> { return new Response(limited(response.body!, max)).text(); }

/** Baixa para o disco e confere tamanho e SHA-256. Se algo não bater, o arquivo é apagado. */
export async function download(response: Response, file: string, size: number, sha256: string, progress: (done: number) => void) {
  const hash = createHash('sha256'), out = createWriteStream(file, { mode: 0o700 });
  let done = 0, failure: unknown = null;
  out.on('error', e => { failure ??= e; });
  try {
    for await (const chunk of limited(response.body!, size) as unknown as AsyncIterable<Uint8Array>) {
      if (failure) throw failure as Error;
      hash.update(chunk);
      done += chunk.length;
      progress(done);
      if (!out.write(chunk)) await new Promise<void>(next => { out.once('drain', next); out.once('error', () => next()); });
    }
    await new Promise<void>((ok, fail) => { out.end(() => ok()); out.once('error', fail); });
    if (failure) throw failure as Error;
    if (done !== size || hash.digest('hex') !== sha256) throw new Error('o arquivo baixado não confere com o oficial');
  } catch (e) { out.destroy(); await rm(file, { force: true }); throw e; }
}

/** O arquivo no disco ainda é o que foi conferido ao baixar? */
export async function matches(file: string, sha256: string): Promise<boolean> {
  const hash = createHash('sha256');
  try { for await (const chunk of createReadStream(file)) hash.update(chunk as Uint8Array); } catch { return false; }
  return hash.digest('hex') === sha256;
}
