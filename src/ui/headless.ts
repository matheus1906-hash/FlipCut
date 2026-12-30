// Lote sem janela: monta cada vídeo com os mesmos passos da tela, grava a pasta do dia e escreve o relatório. Nada é publicado.
import { buildCut, channelsFor, readData, titleFrom, type Framed } from '../core/batch';
import { parseTerms } from '../core/dictionary';
import { blockers, kitById, type Kit, type Package } from '../core/post';
import { projectDuration } from '../core/project';
import { budgetFor } from '../core/resources';
import { kitOrNull } from '../core/validate';
import { CutMaker } from '../engine/cuts';
import { ExportQueue, type Place } from '../engine/export-queue';
import { materialOf } from '../engine/exporter';
import { Library } from '../engine/library';
import { detectMachine } from '../engine/machine';
import { batchDesk, type BatchJob } from '../engine/services';
import type { SpeechModel } from '../engine/speech';
import { bestFrame, coverFile } from '../engine/stills';
import { setLocale, tr } from '../i18n';
import { noteText, ordersFor, reportText, today, type Destination } from './deliver';
import { messageOf } from './dom';
import { blockerText } from './post-panel';

const PIECE = 8 * 1024 * 1024;

async function pour(id: number, at: number, body: Blob) { for (let from = 0; from < body.size; from += PIECE) await batchDesk.write(id, at + from, body.slice(from, from + PIECE)); }
/** Um arquivo na pasta de saída, gravado aos pedaços: vídeo longo não precisa caber na memória. */
function placeOut(name: string): Place {
  let id = 0;
  const place: Place = {
    name,
    open: async () => {
      if (id) await batchDesk.drop(id);
      const made = await batchDesk.create(name);
      id = made.id; place.name = made.name;
      return new WritableStream<{ type: 'write'; position: number; data: Uint8Array<ArrayBuffer> }>({ write: c => pour(id, c.position, new Blob([c.data])) });
    },
    finish: async () => { await batchDesk.close(id); return batchDesk.output(id); },
    drop: async () => { if (id) await batchDesk.drop(id); },
  };
  return place;
}
const where: Destination = { place: placeOut, write: async (name, body) => { const { id } = await batchDesk.create(name); await pour(id, 0, body instanceof Blob ? body : new Blob([body])); await batchDesk.close(id); } };

interface Item { arquivo: string; estado: 'pronto' | 'pendente' | 'falhou'; motivos: string[]; avisos: string[]; canais: Record<string, unknown>[] }

async function prepare(job: BatchJob, base: Kit, items: Item[], packs: Package[]) {
  const { cores } = detectMachine(), lib = new Library(), ctl = new AbortController(), budget = budgetFor(detectMachine(), 'max');
  const maker = new CutMaker({ framed: job.framed as Framed, language: job.language, model: job.model as SpeechModel, fps: job.fps, terms: parseTerms(job.terms) }, cores, ctl.signal);
  const queue = new ExportQueue({}, { budget: () => budget, busy: () => {}, change: () => {}, learned: () => {} });
  try {
    for (const [i, { name, data: raw, error }] of job.items.entries()) {
      const item: Item = { arquivo: name, estado: 'falhou', motivos: [], avisos: [], canais: [] };
      items.push(item);
      await batchDesk.say(`[${i + 1}/${job.items.length}] ${name}`);
      try {
        if (error) throw new Error(error);
        const data = readData(raw), kit = data.kit ? kitById(data.kit) ?? base : base;
        if (data.kit && !kitById(data.kit)) item.avisos.push(tr('Modelo desconhecido nos dados: foi usado o do lote.'));
        if (!data.values.title && kit.required.includes('title')) { data.values.title = titleFrom(name); if (data.values.title) item.avisos.push(tr('O título veio do nome do arquivo.')); }
        const file = await batchDesk.input(i, name), { media, playable } = await lib.prepare(file);
        if (media.kind !== 'video') throw new Error('o arquivo não tem vídeo nem áudio');
        const channels = channelsFor(job.channels, media.duration);
        if (channels.length < job.channels.length) item.avisos.push(tr('Longo demais para: {apps}.', { apps: job.channels.filter(c => !channels.some(a => a.id === c)).join(', ') }));
        const source = { media, file: playable, from: 0, to: media.duration }, draft = buildCut(name, media, kit, data, { from: 0, to: media.duration, fps: job.fps, framing: null, captions: [], language: '', terms: [] }, tr);
        const stops = blockers(draft).map(blockerText);
        if (!channels.length) stops.push(tr('Nenhum canal escolhido aceita esta duração.'));
        if (kit.required.includes('title') && !draft.post?.values.title) stops.push(tr('Falta o título.'));
        if (stops.length) { item.estado = 'pendente'; item.motivos.push(...new Set(stops)); continue; }
        if (job.check) { item.estado = 'pronto'; continue; }
        // Só depois de saber que nada falta: olhar e ouvir o vídeo é o que mais demora.
        const { project, notes } = await maker.make(name, source, kit, data, tr, () => {});
        item.avisos.push(...notes.map(noteText));
        lib.files.set(media.id, playable);
        const material = materialOf(project, lib), cover = await coverFile(material, await bestFrame(material, ctl.signal), '', ctl.signal), length = projectDuration(project);
        for (const order of ordersFor(material, channels, { limit: job.limit, day: today(), cover, where, finished: (pack, { report }) => { packs.push(pack); item.canais.push({ canal: pack.canal, ...pack.arquivos, bytes: pack.bytes, sha256: pack.sha256, segundos_de_video: Math.round(length * 100) / 100, segundos_de_exportacao: Math.round(report.seconds * 10) / 10 }); } })) {
          const ticket = queue.add(order);
          let told = 0;
          while (!ticket.over) {
            await new Promise(ok => setTimeout(ok, 100));
            const done = Math.floor(ticket.progress.ratio * 4) * 25;
            if (done > told) { told = done; await batchDesk.say(`  ${order.label}: ${done}%`); }
          }
          if (ticket.state !== 'done') throw new Error(ticket.error ?? 'a exportação parou');
          if (ticket.outcome?.loose) throw new Error(ticket.outcome.loose);
          const bad = ticket.outcome?.checks.filter(c => !c.ok).map(c => c.id) ?? [];
          if (bad.length || ticket.outcome?.unchecked) item.avisos.push(tr('Confira o arquivo do {app}: {reason}.', { app: order.label, reason: ticket.outcome?.unchecked ? tr(ticket.outcome.unchecked) : bad.join(', ') }));
          queue.clear();
        }
        item.estado = 'pronto';
      } catch (e) { console.error(e); item.motivos.push(messageOf(e)); }
      finally { lib.close(); await batchDesk.say(`  ${item.estado}${item.motivos.length ? `: ${item.motivos.join(' ')}` : ''}`); }
    }
  } finally { maker.close(); }
}

export async function runLote() {
  setLocale('pt');
  const began = new Date().toISOString(), items: Item[] = [], packs: Package[] = [];
  let failure: string | null = null;
  try {
    const job = await batchDesk.job(), kit = typeof job.kit === 'string' ? kitById(job.kit) : kitOrNull(job.kit);
    if (!kit) throw new Error('modelo desconhecido');
    await prepare(job, kit, items, packs);
    if (packs.length) await where.write(`${tr('Relatório de entrega')}.txt`, reportText(packs));
  } catch (e) { console.error(e); failure = messageOf(e); }
  const count = (s: Item['estado']) => items.filter(i => i.estado === s).length, resumo = { prontos: count('pronto'), pendentes: count('pendente'), falhas: count('falhou') };
  const codigo = failure || resumo.falhas ? 1 : resumo.pendentes ? 3 : 0;
  await batchDesk.say(failure ? `Erro: ${failure}` : `Prontos: ${resumo.prontos}. Esperando dados: ${resumo.pendentes}. Falhas: ${resumo.falhas}.`);
  await batchDesk.end({ formato: 'flipcut-lote', versao: 1, iniciado: began, terminado: new Date().toISOString(), ...(failure ? { erro: failure } : {}), resumo, itens: items, aprovado: false, codigo }, codigo);
}
