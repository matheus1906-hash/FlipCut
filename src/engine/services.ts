// O que a página pede ao programa instalado: músicas do acervo, atualização e nuvens. No navegador, nada disso existe.
const ROOT = 'servicos/';
export interface UpdateStatus { state: 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error'; version?: string; notes?: string; done?: number; size?: number; error?: string; manual?: boolean }
export interface Cloud { id: string; name: string; ready: boolean }

/** Verdadeiro só dentro do programa instalado. */
export const isDesktop = () => location.protocol === 'app:';

async function ask(route: string, method: 'GET' | 'POST' = 'GET', signal?: AbortSignal): Promise<Response> {
  if (!isDesktop()) throw new Error('Isto funciona no programa instalado.');
  const response = await fetch(ROOT + route, { method, signal });
  if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error ?? 'o pedido falhou');
  return response;
}
const json = async <T>(route: string, method?: 'GET' | 'POST') => await (await ask(route, method)).json() as T;

export const updates = {
  status: () => json<UpdateStatus>('atualizacao'), check: () => json<UpdateStatus>('atualizacao/procurar', 'POST'),
  download: () => json<UpdateStatus>('atualizacao/baixar', 'POST'), install: () => json<UpdateStatus>('atualizacao/instalar', 'POST'),
};

export async function fetchSong(id: number, signal?: AbortSignal): Promise<Blob> {
  try { return new Blob([await (await ask(`musica/${id}`, 'GET', signal)).arrayBuffer()], { type: 'audio/mpeg' }); } catch (e) {
    if (e instanceof TypeError || (e instanceof Error && e.message === 'fetch failed')) throw new Error('Sem internet para buscar a música. Tente de novo mais tarde.', { cause: e });
    throw e;
  }
}

export const clouds = {
  list: () => json<Cloud[]>('nuvens'),
  visit: (id: string) => json<unknown>(`nuvens/${id}/abrir-site`, 'POST'),
  /** Abre a janela do sistema na pasta da nuvem e traz o que a pessoa escolher. */
  async pick(id: string, starting: (name: string) => void): Promise<File[]> {
    const files: File[] = [];
    for (const { token, name } of await json<{ token: string; name: string; size: number }[]>(`nuvens/${id}/escolher`, 'POST')) {
      starting(name);
      files.push(new File([await (await ask(`nuvens/arquivo/${token}`)).blob()], name));
    }
    return files;
  },
};

export interface BatchJob { items: { name: string; size: number; data: unknown; error: string | null }[]; kit: unknown; channels: string[]; language: string | null; model: string; framed: string; fps: number; limit: number; terms: string; check: boolean }
const send = (route: string, body: BodyInit) => fetch(ROOT + route, { method: 'POST', body }).then(async r => { if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'o pedido falhou'); return r.json() as Promise<unknown>; });
/** Lote pela linha de comando: os arquivos só são conhecidos por número. */
export const batchDesk = {
  job: () => json<BatchJob>('lote'),
  input: async (i: number, name: string) => new File([await (await ask(`lote/entrada/${i}`)).blob()], name),
  output: async (id: number) => (await ask(`lote/saida/${id}`)).blob(),
  say: (text: string) => send('lote/aviso', text),
  create: (name: string) => send('lote/criar', name) as Promise<{ id: number; name: string }>,
  write: (id: number, at: number, body: Blob) => send(`lote/saida/${id}/${at}`, body),
  close: (id: number) => send(`lote/saida/${id}/fechar`, ''), drop: (id: number) => send(`lote/saida/${id}/apagar`, ''),
  end: (report: unknown, code: number) => send('lote/fim', JSON.stringify({ report, code })),
};
