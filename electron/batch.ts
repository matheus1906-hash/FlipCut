// Lote pela linha de comando: lê os pedidos, entrega os arquivos de entrada à página e grava o que ela devolve, só dentro da pasta de saída.
// Sem rede e sem publicar: o que sai é uma pasta para uma pessoa conferir.
import { createReadStream } from 'node:fs';
import { mkdir, open, readFile, readdir, rename, rm, stat, writeFile, type FileHandle } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';

const VIDEO = /\.(mp4|m4v|mov|webm|mkv|avi|mts|m2ts|mxf)$/i, CHANNELS = ['shorts', 'tiktok', 'reels'], FRAMES = ['auto', 'face', 'person', 'animal', 'center', 'whole'];
const JSON_LIMIT = 1024 * 1024, MOST_FILES = 500, PIECE = 16 * 1024 * 1024;
/** Códigos de saída. Quem chama decide o que fazer com cada um. */
export const EXIT = { ok: 0, failed: 1, usage: 2, pending: 3 } as const;

export const HELP = `FlipCut: preparar vídeos em lote, sem abrir a janela.

  flipcut --lote=ENTRADA --modelo=MODELO --saida=PASTA [opções]

  --lote=ENTRADA       vídeo ou pasta com vídeos
  --modelo=MODELO      bella, find, theory, trend, reply, live, poll ou um kit salvo em arquivo .json
  --saida=PASTA        os arquivos vão para PASTA/AAAA-MM-DD
  --canais=LISTA       shorts,tiktok,reels (padrão: os três)
  --legenda=IDIOMA     pt, en, es... ou nao (padrão: pt)
  --precisao=MODO      precisa ou rapida (padrão: precisa)
  --enquadrar=QUEM     auto, face, person, animal, center ou whole (padrão: auto)
  --quadros=N          30 ou 60 (padrão: 30)
  --peso=MB            peso máximo de cada vídeo
  --nomes=ARQUIVO      dicionário de nomes, um por linha
  --relatorio=ARQUIVO  relatório em JSON (padrão: PASTA/relatorio.json)
  --conferir           só confere os dados, sem gravar vídeo
  --ajuda              mostra este texto

Dados de cada vídeo: um .json com o mesmo nome do vídeo (veja LINHA-DE-COMANDO.md na página do projeto).
Códigos de saída: 0 tudo pronto; 1 falha; 2 pedido errado; 3 há vídeos esperando dados ou conferência.
Nada é publicado e nada usa a internet.`;

export interface BatchArgs { input: string; kit: string; out: string; channels: string[]; language: string | null; model: 'whisper-small' | 'whisper-base'; framed: string; fps: number; limit: number; names: string; report: string; check: boolean }
export type Asked = { kind: 'none' } | { kind: 'help' } | { kind: 'error'; message: string } | { kind: 'run'; args: BatchArgs };

const OPTIONS = ['lote', 'modelo', 'saida', 'canais', 'legenda', 'precisao', 'enquadrar', 'quadros', 'peso', 'nomes', 'relatorio'];
/** Lê os pedidos, com `--nome=valor` ou `--nome valor`. Os que são do Chromium passam direto. */
export function parseBatch(argv: readonly string[], cwd: string): Asked {
  const got: Record<string, string> = {};
  let check = false, asked = false;
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([a-z-]+)(?:=([\s\S]*))?$/.exec(argv[i]);
    if (!m) continue;
    const [, name, value] = m;
    if (name === 'ajuda') return { kind: 'help' };
    if (name === 'conferir') { check = true; continue; }
    if (!OPTIONS.includes(name)) continue;
    asked ||= name === 'lote';
    const next = argv[i + 1];
    if (value !== undefined) got[name] = value; else if (next !== undefined && !next.startsWith('--')) { got[name] = next; i++; } else got[name] = '';
  }
  if (!asked) return { kind: 'none' };
  const wrong = (message: string): Asked => ({ kind: 'error', message });
  for (const [name, what] of [['lote', 'a entrada'], ['modelo', 'o modelo'], ['saida', 'a pasta de saída']]) if (!got[name]?.trim()) return wrong(`Falta dizer ${what}: --${name}=...`);
  const channels = [...new Set((got.canais ?? CHANNELS.join(',')).split(',').map(c => c.trim()).filter(Boolean))], language = (got.legenda ?? 'pt').toLowerCase(), quality = got.precisao ?? 'precisa', framed = got.enquadrar ?? 'auto', fps = Number(got.quadros ?? 30), limit = Number(got.peso ?? 0);
  if (!channels.length || channels.some(c => !CHANNELS.includes(c))) return wrong(`Canal desconhecido. Use: ${CHANNELS.join(', ')}.`);
  if (!/^([a-z]{2}|nao|não)$/.test(language)) return wrong('Idioma da legenda com duas letras, como pt, ou nao.');
  if (quality !== 'precisa' && quality !== 'rapida') return wrong('Precisão: precisa ou rapida.');
  if (!FRAMES.includes(framed)) return wrong(`Enquadramento desconhecido. Use: ${FRAMES.join(', ')}.`);
  if (fps !== 30 && fps !== 60) return wrong('Quadros por segundo: 30 ou 60.');
  if (!(limit === 0 && !got.peso) && !(limit >= 1 && limit <= 100_000)) return wrong('Peso máximo em MB, de 1 a 100000.');
  const at = (path: string) => resolve(cwd, path), out = at(got.saida);
  return { kind: 'run', args: { input: at(got.lote), kit: /\.json$/i.test(got.modelo) ? at(got.modelo) : got.modelo, out, channels, language: language.startsWith('n') && language !== 'nl' && language !== 'no' ? null : language, model: quality === 'rapida' ? 'whisper-base' : 'whisper-small', framed, fps, limit,
    names: got.nomes ? at(got.nomes) : '', report: at(got.relatorio || join(got.saida, 'relatorio.json')), check } };
}

const CONTROL = /\p{Cc}/u;
/** Só um nome de arquivo comum: nada de pastas, pontos no começo ou nomes que o Windows reserva. */
export const isPlainName = (name: string) => name.length > 0 && name.length <= 220 && !/[\\/:*?"<>|]/.test(name) && !CONTROL.test(name) && !/^\.|[. ]$/.test(name) && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name);

const readJson = async (path: string): Promise<unknown> => {
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) return null;
  if (info.size > JSON_LIMIT) throw new Error(`arquivo de dados grande demais: ${basename(path)}`);
  try { return JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')); } catch { throw new Error(`arquivo de dados com erro: ${basename(path)}`); }
};

export interface Finish { code: number; report: unknown }
interface Writing { file: FileHandle; part: string; final: string }

/** Um lote em andamento. A página só fala com ele por números e nomes simples, nunca por caminhos. */
export class Batch {
  private files: { name: string; path: string; size: number }[] = [];
  private writing = new Map<number, Writing>();
  private finals = new Map<number, string>();
  private count = 0;
  private folder = '';
  private constructor(private args: BatchArgs, private say: (line: string) => void, private finish: (end: Finish) => void) {}

  static async start(args: BatchArgs, say: (line: string) => void, finish: (end: Finish) => void): Promise<Batch> {
    const batch = new Batch(args, say, finish), info = await stat(args.input).catch(() => null);
    if (!info) throw new Error('a entrada não existe');
    const paths = info.isDirectory() ? (await readdir(args.input, { withFileTypes: true })).filter(e => e.isFile() && VIDEO.test(e.name) && !e.name.startsWith('.')).map(e => join(args.input, e.name)).sort((a, b) => a.localeCompare(b)) : VIDEO.test(args.input) ? [args.input] : [];
    if (!paths.length) throw new Error('nenhum vídeo na entrada');
    if (paths.length > MOST_FILES) throw new Error(`são muitos vídeos de uma vez; o máximo é ${MOST_FILES}`);
    for (const path of paths) batch.files.push({ name: basename(path), path, size: (await stat(path)).size });
    await mkdir(args.out, { recursive: true });
    return batch;
  }

  private async job() {
    const { kit, channels, language, model, framed, fps, limit, names, check } = this.args;
    const items = await Promise.all(this.files.map(async ({ name, path, size }) => {
      try { return { name, size, data: await readJson(path.replace(/\.\w+$/, '.json')) ?? await readJson(`${path}.json`), error: null }; } catch (e) { return { name, size, data: null, error: (e as Error).message }; }
    }));
    let kitFile: unknown = null;
    if (/\.json$/i.test(kit)) { kitFile = await readJson(kit); if (!kitFile) throw new Error('o arquivo do modelo não existe'); }
    const terms = names ? (await readFile(names, 'utf8').catch(() => { throw new Error('o dicionário de nomes não existe'); })).slice(0, JSON_LIMIT) : '';
    return { items, kit: kitFile ?? kit, channels, language, model, framed, fps, limit, terms, check };
  }

  /** Cria o arquivo com um nome livre, sem nunca passar por cima de outro. */
  private async create(name: string) {
    if (!isPlainName(name)) throw new Error('nome de arquivo recusado');
    if (!this.folder) { const d = new Date(), two = (n: number) => String(n).padStart(2, '0'); this.folder = join(this.args.out, `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`); await mkdir(this.folder, { recursive: true }); }
    const dot = name.lastIndexOf('.'), base = dot > 0 ? name.slice(0, dot) : name, end = dot > 0 ? name.slice(dot) : '';
    for (let n = 1; n < 10_000; n++) {
      const final = join(this.folder, n === 1 ? name : `${base} (${n})${end}`), part = `${final}.parte`;
      if (await stat(final).catch(() => null)) continue;
      try {
        const id = ++this.count;
        this.writing.set(id, { file: await open(part, 'wx'), part, final });
        return { id, name: basename(final) };
      } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
    }
    throw new Error('sem nome livre na pasta de saída');
  }
  private async write(id: number, at: number, body: Buffer) {
    const w = this.writing.get(id);
    if (!w) throw new Error('arquivo não aberto');
    await w.file.write(body, 0, body.length, at);
  }
  private async close(id: number) {
    const w = this.writing.get(id);
    if (!w) throw new Error('arquivo não aberto');
    this.writing.delete(id);
    await w.file.close();
    await rename(w.part, w.final);
    this.finals.set(id, w.final);
  }
  private async drop(id: number) {
    const w = this.writing.get(id), done = this.finals.get(id);
    if (w) { this.writing.delete(id); await w.file.close().catch(() => {}); await rm(w.part, { force: true }); }
    if (done) { this.finals.delete(id); await rm(done, { force: true }); }
  }

  private async end(report: unknown, code: number) {
    for (const id of this.writing.keys()) await this.drop(id);
    await mkdir(dirname(this.args.report), { recursive: true });
    await writeFile(this.args.report, `${JSON.stringify(report, null, 2)}\n`);
    this.finish({ code, report });
  }
  /** A página caiu ou nem começou: o relatório sai mesmo assim. */
  async fail(message: string) { await this.end({ formato: 'flipcut-lote', versao: 1, erro: message, itens: [], codigo: EXIT.failed }, EXIT.failed).catch(() => this.finish({ code: EXIT.failed, report: null })); }

  /** Responde a um pedido da página, ou null se não for do lote. */
  async serve(route: string, req: Request): Promise<Response | null> {
    const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' } });
    const stream = (path: string, size: number) => new Response(Readable.toWeb(createReadStream(path)) as ReadableStream<Uint8Array>, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(size), 'x-content-type-options': 'nosniff' } });
    const body = async (most: number) => { const b = Buffer.from(await req.arrayBuffer()); if (b.length > most) throw new Error('pedido grande demais'); return b; };
    if (route === 'GET lote') return json(await this.job());
    if (route === 'POST lote/aviso') { this.say((await body(4096)).toString('utf8').replace(/\p{Cc}+/gu, ' ')); return json({ ok: true }); }
    if (route === 'POST lote/criar') return json(await this.create((await body(4096)).toString('utf8')));
    if (route === 'POST lote/fim') { const { report, code } = JSON.parse((await body(64 * JSON_LIMIT)).toString('utf8')) as { report: unknown; code: number }; await this.end(report, Object.values(EXIT).includes(code as 0) ? code : EXIT.failed); return json({ ok: true }); }
    const read = /^GET lote\/entrada\/(\d{1,4})$/.exec(route);
    if (read) { const file = this.files[+read[1]]; return file ? stream(file.path, file.size) : null; }
    const act = /^(GET|POST) lote\/saida\/(\d{1,6})(?:\/(\d{1,13}|fechar|apagar))?$/.exec(route);
    if (!act) return null;
    const id = +act[2];
    if (act[1] === 'GET') { const path = act[3] ? undefined : this.finals.get(id); return path ? stream(path, (await stat(path)).size) : null; }
    if (act[3] === 'fechar') await this.close(id); else if (act[3] === 'apagar') await this.drop(id); else if (act[3]) await this.write(id, +act[3], await body(PIECE)); else return null;
    return json({ ok: true });
  }
}
