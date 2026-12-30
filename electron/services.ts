// Pedidos que a página pode fazer ao programa. Cada um é fixo e aceita só um número ou um nome de uma lista: nunca um endereço nem um caminho.
import type { Batch } from './batch';
import type { Clouds } from './clouds';
import { limited, request, type Fetch } from './net';
import { HOST, SCHEME } from './policy';
import type { Updater } from './update';

const PREFIX = `${SCHEME}://${HOST}/servicos/`;
const MAX_SONG = 60 * 1024 * 1024;
/** De onde vêm as músicas. Na lista, o caminho da segunda fonte começa com o nome dela. */
const ARCHIVE = { base: 'https://files.freemusicarchive.org/storage-freemusicarchive-org/', host: 'files.freemusicarchive.org', kind: /^audio\// };
const INCOMPETECH = { mark: 'incompetech:', base: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/', host: 'incompetech.com', kind: /^(audio\/|application\/octet-stream)/ };
const songSource = (path: string) => path.startsWith(INCOMPETECH.mark) ? { ...INCOMPETECH, path: path.slice(INCOMPETECH.mark.length) } : { ...ARCHIVE, path };

export interface Services {
  updater: Pick<Updater, 'status' | 'check' | 'download' | 'install'>;
  clouds: Pick<Clouds, 'list' | 'pick' | 'open' | 'visit'>;
  /** Caminho da música no acervo, tirado da lista que vem com o programa. */
  songPath(id: number): Promise<string | null>;
  /** Só existe quando o programa foi aberto pela linha de comando para um lote. */
  batch?: Pick<Batch, 'serve'>;
  get?: Fetch;
}
const HEADERS = { 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'cross-origin-resource-policy': 'same-origin' };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { ...HEADERS, 'content-type': 'application/json; charset=utf-8' } });

/** Resposta de um serviço, ou null se o endereço não for de serviço. */
export async function serve(req: Request, s: Services): Promise<Response | null> {
  if (!req.url.startsWith(PREFIX)) return null;
  const route = `${req.method} ${req.url.slice(PREFIX.length)}`;
  try {
    if (/^\w+ lote(\/|$)/.test(route)) return await s.batch?.serve(route, req) ?? json({ error: 'pedido desconhecido' }, 404);
    switch (route) {
      case 'GET atualizacao': return json(s.updater.status);
      case 'POST atualizacao/procurar': await s.updater.check(); return json(s.updater.status);
      case 'POST atualizacao/baixar': void s.updater.download(); return json(s.updater.status);
      case 'POST atualizacao/instalar': await s.updater.install(); return json(s.updater.status);
      case 'GET nuvens': return json(await s.clouds.list());
    }
    const song = /^GET musica\/(\d{1,9})$/.exec(route);
    if (song) {
      const path = await s.songPath(Number(song[1]));
      if (!path) return json({ error: 'música desconhecida' }, 404);
      const from = songSource(path), response = await request(from.base + from.path.split('/').map(encodeURIComponent).join('/'), [from.host], s.get), size = response.headers.get('content-length');
      if (!from.kind.test(response.headers.get('content-type') ?? '')) throw new Error('o acervo não enviou uma música');
      return new Response(limited(response.body!, MAX_SONG), { headers: { ...HEADERS, 'content-type': 'audio/mpeg', ...(size && /^\d+$/.test(size) ? { 'content-length': size } : {}) } });
    }
    const cloud = /^POST nuvens\/([a-z]{2,12})\/(escolher|abrir-site)$/.exec(route);
    if (cloud) return json(cloud[2] === 'escolher' ? await s.clouds.pick(cloud[1]) : s.clouds.visit(cloud[1]));
    const file = /^GET nuvens\/arquivo\/([0-9a-f-]{36})$/.exec(route);
    if (file) return await s.clouds.open(file[1]) ?? json({ error: 'arquivo não escolhido' }, 404);
    return json({ error: 'pedido desconhecido' }, 404);
  } catch (e) { return json({ error: e instanceof Error ? e.message : String(e) }, 502); }
}
