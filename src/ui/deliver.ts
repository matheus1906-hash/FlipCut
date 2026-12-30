// Entrega por canal: o que vai na fila para cada aplicativo e os arquivos que acompanham o vídeo. Usado pela tela de publicação, pelo lote e pela linha de comando.
import { captionClips, captionFile } from '../core/captions';
import { bitrateFor, deliveryById, fitSize, rateFor, usualBitrate, type Codec, type Loss } from '../core/delivery';
import type { Platform } from '../core/platforms';
import { cutPrint, fileBase, packageOf, packageText, type Package, type Prepared } from '../core/post';
import { projectDuration } from '../core/project';
import type { Project } from '../core/types';
import type { CutNote } from '../engine/cuts';
import type { Order, Outcome, Place } from '../engine/export-queue';
import type { Material } from '../engine/exporter';
import { FORMATS } from '../engine/formats';
import { formatNumber, tr } from '../i18n';
import { download, safeFileName } from './dom';
import { canPickFolder, chooseFolder, placeAt, placeIn, writeIn, type Folder } from './save-file';

const KEY = 'flipcut.preparados', MOST = 5000;
export const SOUND = 192e3;
export function journal(): Prepared[] {
  try { const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(saved) ? saved.filter((x): x is Prepared => !!x && ['print', 'canal', 'titulo', 'arquivo', 'quando'].every(k => typeof (x as Record<string, unknown>)[k] === 'string')) : []; } catch { return []; }
}
const remember = (entry: Prepared) => { try { localStorage.setItem(KEY, JSON.stringify([...journal(), entry].slice(-MOST))); } catch { /* só perde o aviso de repetido */ } };
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;


/** Onde os arquivos de um dia são gravados. */
export interface Destination { write(name: string, body: string | Blob): Promise<void>; place(name: string): Place }
let folder: Folder | null = null;
/** Pasta com a data, dentro da que a pessoa escolheu uma vez. Sem acesso a pastas, tudo vira download. */
export async function dayFolder(day: string): Promise<Destination> {
  if (!folder && canPickFolder()) folder = await chooseFolder();
  if (!folder) return { write: async (name, body) => download(body instanceof Blob ? body : new Blob([body], { type: 'text/plain' }), name), place: name => placeAt(null, name) };
  const inside = await folder.getDirectoryHandle(day, { create: true }) as Folder;
  return { write: (name, body) => writeIn(inside, name, body), place: name => placeIn(inside, name) };
}

/** Taxa e perda estimada de um canal. `megabytes` zero: sem limite. */
export function fitFor(a: Platform, p: Project, length: number, megabytes: number) {
  const d = deliveryById(a.id)!, k = Math.min(1, d.size / Math.min(p.width, p.height)), rate = rateFor(d, p.fps), wanted = bitrateFor(d, rate)!, usual = usualBitrate('avc' as Codec, p.width * k, p.height * k, 'high') * (rate > 30 ? 1.5 : 1);
  return { d, rate, wanted, fit: megabytes ? fitSize(megabytes, SOUND, length, Math.min(usual, wanted), wanted) : { bitrate: wanted, loss: 'none' as Loss } };
}

export interface Delivery { limit: number; day: string; cover: Blob; where: Destination; /** Um canal ficou pronto, com todos os arquivos já gravados. */ finished(pack: Package, outcome: Outcome): Promise<void> | void }
/** Um pedido por canal. Vídeo, capa, legenda, textos e dados saem com o mesmo nome. */
export function ordersFor(material: Material, channels: readonly Platform[], { limit, day, cover, where, finished }: Delivery): Order[] {
  const { project: p } = material, length = projectDuration(p), print = cutPrint(p), captions = captionClips(p).length > 0, srt = captions ? captionFile(p, 'srt') : '';
  return channels.map(a => {
    const { d, rate, fit } = fitFor(a, p, length, limit), format = FORMATS.find(f => f.id === d.format)!;
    if (!fit) throw new Error('não cabe no peso escolhido');
    const after = async (video: string, outcome: Outcome) => {
      const { report: { expected }, bytes, measured } = outcome, base = video.replace(/\.\w+$/, ''), files = { video, capa: `${base}.jpg`, legenda: srt ? `${base}.srt` : null };
      const pack = packageOf(p, a, { arquivos: files, duracao: expected.duration, largura: expected.width, altura: expected.height, bytes, sha256: measured?.sha256 ?? null, criado_em: new Date().toISOString() });
      await where.write(files.capa, cover);
      if (files.legenda) await where.write(files.legenda, srt);
      await where.write(`${base}.txt`, packageText(pack, tr));
      await where.write(`${base}.json`, JSON.stringify(pack, null, 2));
      remember({ print, canal: a.label, titulo: pack.titulo, arquivo: video, sha256: pack.sha256, quando: pack.criado_em });
      await finished(pack, outcome);
    };
    return { label: a.label, material, options: { format, shortSide: Math.min(d.size, Math.min(p.width, p.height)), frameRate: rate, quality: d.quality, bitrate: fit.bitrate, encoder: 'auto', range: null },
      place: where.place(`${safeFileName(fileBase(p, a, day))}.${format.extension}`), duration: length, captions, hash: true, after };
  });
}

/** O que foi entregue, por canal, e o que ainda falta. */
export function reportText(list: readonly Package[]): string {
  const line = (name: string, value: string) => `  ${tr(name)}: ${value}`;
  return [tr('Relatório de entrega'), '', ...list.flatMap(k => [k.canal, line('Vídeo', k.arquivos.video), line('Título', k.titulo || '—'), line('Duração', `${formatNumber(k.duracao, 1)} s`), line('Tamanho', `${k.largura} × ${k.altura}, ${formatNumber(k.bytes / 1e6, 1)} MB`), line('Capa', k.arquivos.capa ?? '—'), line('Legenda', k.arquivos.legenda ?? '—'), `  SHA-256: ${k.sha256 ?? '—'}`, line('Ainda por conferir', k.pendencias.length ? k.pendencias.join('; ') : tr('nada')), '']), tr('Nada foi publicado. A aprovação é sua, fora do FlipCut.'), ''].join('\n');
}

/** O que conferir num corte montado pelo programa. */
const NOTE_TEXT: Record<CutNote['kind'], string> = { nobody: 'Ninguém foi achado: a imagem ficou no centro.', silent: 'O vídeo não tem som: ficou sem legenda.', noSpeech: 'Nenhuma fala encontrada: ficou sem legenda.', doubts: 'Nomes parecidos com os do dicionário para conferir na legenda: {n}.' };
export const noteText = (n: CutNote) => tr(NOTE_TEXT[n.kind], n.kind === 'doubts' ? { n: n.n } : {});
