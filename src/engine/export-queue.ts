import { checksOf, learnSpeed, speedKey, type Check, type Measured, type Speeds } from '../core/delivery';
import { Hold } from '../core/hold';
import type { Budget } from '../core/resources';
import { exportProject, type ExportOptions, type ExportProgress, type ExportReport, type Material } from './exporter';
import type { FromVerify, VerifyJob } from './verify-worker';

/** Onde o arquivo vai parar. */
export interface Place {
  /** Nome final; numa pasta, só é escolhido na hora de gravar. */
  name: string;
  open(): Promise<WritableStream | null>;
  /** O arquivo pronto. Recebe o conteúdo quando ele ficou na memória. */
  finish(blob: Blob | null): Promise<Blob>;
  /** Não deu certo: não deixa um arquivo vazio para trás. */
  drop(): Promise<void>;
}
export interface Order { label: string; material: Material; options: ExportOptions; place: Place; duration: number; captions: boolean; hash: boolean; /** Depois do vídeo pronto, como gravar a legenda separada. */ beside?: (video: string) => Promise<void>; /** Depois de conferido: o que acompanha o vídeo. */ after?: (video: string, done: Outcome) => Promise<void> }
export type TicketState = 'waiting' | 'running' | 'checking' | 'done' | 'failed' | 'cancelled';
export interface Outcome { report: ExportReport; bytes: number; checks: Check[]; measured: Measured | null; /** Por que não foi possível conferir. */ unchecked: string | null; /** O vídeo saiu, mas a legenda separada não. */ loose: string | null }

export class Ticket {
  state: TicketState = 'waiting';
  progress: ExportProgress = { ratio: 0, workers: 0, speed: 0, hardware: false };
  checking = 0;
  began = 0;
  error: string | null = null;
  outcome: Outcome | null = null;
  readonly hold = new Hold();
  readonly ctl = new AbortController();
  constructor(readonly id: number, readonly order: Order) {}

  get paused() { return this.hold.paused; }
  get active() { return this.state === 'running' || this.state === 'checking'; }
  get over() { return !this.active && this.state !== 'waiting'; }
  /** Segundos que faltam gravar, pelo ritmo até aqui; null enquanto não dá para saber. */
  get left(): number | null {
    const { ratio } = this.progress, passed = (performance.now() - this.began - this.hold.lost) / 1000;
    return this.state === 'running' && ratio > 0.03 && passed > 1 ? passed * (1 - ratio) / ratio : null;
  }
}

/** Confere o arquivo pronto fora da tela principal. */
export function verifyFile(job: VerifyJob, signal: AbortSignal, onProgress: (ratio: number) => void): Promise<Measured> {
  const worker = new Worker(new URL('./verify-worker.ts', import.meta.url), { type: 'module' });
  return new Promise<Measured>((ok, fail) => {
    signal.addEventListener('abort', () => fail(signal.reason), { once: true });
    worker.onerror = e => fail(new Error(e.message || 'a conferência parou'));
    worker.onmessage = ({ data }: MessageEvent<FromVerify>) => { if ('ratio' in data) onProgress(data.ratio); else if ('error' in data) fail(new Error(data.error)); else ok(data.measured); };
    worker.postMessage(job);
  }).finally(() => worker.terminate());
}

interface Hooks { budget(): Budget; /** Começou a gravar, ou a fila esvaziou. */ busy(on: boolean): void; change(ticket: Ticket | null): void; learned(speeds: Speeds): void }

/** Faz um vídeo por vez, porque cada um já usa a máquina inteira. O erro de um não derruba os outros. */
export class ExportQueue {
  tickets: Ticket[] = [];
  private count = 0;
  private active: Ticket | null = null;
  constructor(public speeds: Speeds, private hooks: Hooks) {}

  get running() { return this.active; }
  /** Ainda há o que gravar. */
  get busy() { return this.tickets.some(t => !t.over); }

  /** `first`: passa na frente dos que ainda não começaram. */
  add(order: Order, first = false): Ticket {
    const ticket = new Ticket(++this.count, order), at = first ? this.tickets.findIndex(t => t.state === 'waiting') : -1;
    this.tickets.splice(at < 0 ? this.tickets.length : at, 0, ticket);
    this.hooks.change(ticket);
    void this.advance();
    return ticket;
  }

  pause(ticket: Ticket, on: boolean) {
    if (ticket.over) return;
    ticket.hold.set(on);
    this.hooks.change(ticket);
    if (!on) void this.advance();
  }

  cancel(ticket: Ticket) {
    if (ticket.over) return;
    ticket.ctl.abort(new DOMException('cancelado', 'AbortError'));
    if (!ticket.active) ticket.state = 'cancelled';
    this.hooks.change(ticket);
  }

  /** Troca de lugar com o vizinho que também espera. */
  move(ticket: Ticket, step: -1 | 1) {
    const at = this.tickets.indexOf(ticket), other = this.tickets[at + step];
    if (ticket.state !== 'waiting' || other?.state !== 'waiting') return;
    [this.tickets[at], this.tickets[at + step]] = [other, ticket];
    this.hooks.change(ticket);
  }

  clear() { this.tickets = this.tickets.filter(t => !t.over); this.hooks.change(null); }

  /** Grava poucos segundos na memória, para medir a máquina com este projeto. */
  async sample(material: Material, options: ExportOptions, range: { from: number; to: number }, signal: AbortSignal, progress: (ratio: number) => void) {
    this.hooks.busy(true);
    try {
      const report = await exportProject(material, { ...options, range }, this.hooks.budget(), { open: async () => null, progress: p => progress(p.ratio), signal });
      this.learn(options, report);
      return report;
    } finally { if (!this.active) this.hooks.busy(false); }
  }

  private async advance() {
    // Um item pausado antes de começar deixa os outros passarem.
    const next = this.active ? null : this.tickets.find(t => t.state === 'waiting' && !t.paused);
    if (!next) return;
    this.active = next;
    this.hooks.busy(true);
    try { await this.make(next); } catch (e) {
      if (next.ctl.signal.aborted) next.state = 'cancelled';
      else { console.error(e); next.state = 'failed'; next.error = e instanceof Error ? e.message : String(e); }
      await next.order.place.drop().catch(() => {});
    }
    this.active = null;
    this.hooks.change(next);
    if (!this.tickets.some(t => t.state === 'waiting' && !t.paused)) this.hooks.busy(false);
    void this.advance();
  }

  private async make(ticket: Ticket) {
    const { order: { material, options, place, captions, hash, beside }, ctl: { signal }, hold } = ticket;
    ticket.state = 'running';
    ticket.began = performance.now() + hold.lost;
    this.hooks.change(ticket);
    const report = await exportProject(material, options, this.hooks.budget(), { open: () => place.open(), signal, hold, progress: p => { ticket.progress = p; this.hooks.change(ticket); } });
    const file = await place.finish(report.blob);
    report.blob = null; // já foi entregue: não segura a memória
    this.learn(options, report);
    ticket.state = 'checking';
    this.hooks.change(ticket);
    const outcome: Outcome = { report, bytes: file.size, checks: [], measured: null, unchecked: null, loose: null }, { start, expected } = report;
    try { await beside?.(place.name); } catch (e) { console.error(e); outcome.loose = e instanceof Error ? e.message : String(e); }
    try {
      outcome.measured = await verifyFile({ ...material, project: { ...material.project, fps: options.frameRate }, file, start, duration: expected.duration, captions, hash }, signal, r => { ticket.checking = r; this.hooks.change(ticket); });
      outcome.checks = checksOf(expected, outcome.measured);
    } catch (e) {
      // O vídeo já está gravado: interromper ou falhar a conferência não o estraga.
      console.warn('Arquivo não conferido', e);
      outcome.unchecked = e instanceof Error ? e.message : String(e);
    }
    try { await ticket.order.after?.(place.name, outcome); } catch (e) { console.error(e); outcome.loose = e instanceof Error ? e.message : String(e); }
    ticket.outcome = outcome;
    ticket.state = 'done';
  }

  private learn({ format }: ExportOptions, { expected: { width, height }, frames, seconds, hardware }: ExportReport) {
    if (!format.video || !frames) return;
    this.speeds = learnSpeed(this.speeds, speedKey(format.video, hardware), width * height * frames / seconds);
    this.hooks.learned(this.speeds);
  }
}
