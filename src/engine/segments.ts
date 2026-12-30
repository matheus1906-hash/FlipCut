import { Pace, firstWorkers } from '../core/resources';
import { noTime, type Spent } from '../core/delivery';
import type { Hold } from '../core/hold';
import type { FromWorker, Job, Packet, Segment } from './export-worker';

const SHORTEST = 1.5, LONGEST = 8; // segundos
/** Trechos que cada processo pode adiantar em relação ao que já foi gravado; só o vídeo comprimido fica na memória. */
const AHEAD = 4;
const MOST_TRIES = 3;

export type Piece = { packet: Packet; config: VideoDecoderConfig | null };
export interface Progress { frames: number; workers: number; speed: number }

/** Divide o vídeo em trechos: curtos o bastante para todos terem trabalho, longos o bastante para não recomeçar à toa. */
export function splitFrames(frames: number, fps: number, workers: number, first = 0): Segment[] {
  const seconds = Math.min(LONGEST, Math.max(SHORTEST, frames / fps / (workers * 3)));
  const size = Math.max(1, Math.round(seconds * fps));
  return Array.from({ length: Math.ceil(frames / size) }, (_, index) => ({ index, from: first + index * size, to: first + Math.min(frames, (index + 1) * size) }));
}

export const sameConfig = (a: VideoDecoderConfig, b: VideoDecoderConfig) => {
  const bytes = (c: VideoDecoderConfig) => c.description
    ? String(ArrayBuffer.isView(c.description) ? new Uint8Array(c.description.buffer, c.description.byteOffset, c.description.byteLength) : new Uint8Array(c.description as ArrayBuffer)) : '';
  return a.codec === b.codec && bytes(a) === bytes(b);
};

interface Hand { worker: Worker; segment: Segment | null; leaving: boolean }

/** Distribui os trechos entre processos, ajusta quantos trabalham e devolve os quadros comprimidos na ordem certa. */
export class SegmentPool {
  private hands: Hand[] = [];
  private queues: Piece[][];
  private finished: boolean[];
  private tries: number[];
  private waiting: Segment[];
  private reading = 0;
  private done = 0;
  private config: VideoDecoderConfig | null = null;
  private failure: Error | null = null;
  private pace: Pace;
  private wake = () => {};
  /** Tempo gasto em cada etapa, em segundos somados de todos os processos. */
  readonly spent: Spent = noTime();
  private unwatch: () => void;

  constructor(private job: Job, private segments: Segment[], most: number, private hold: Hold, private onProgress: (p: Progress) => void = () => {}) {
    this.unwatch = hold.watch(paused => {
      for (const h of this.hands) h.worker.postMessage({ paused });
      if (!paused) this.pace.restart(performance.now()); // o tempo parado não conta no ritmo
    });
    this.queues = segments.map(() => []);
    this.finished = segments.map(() => false);
    this.tries = segments.map(() => 0);
    this.waiting = [...segments];
    const limit = Math.min(most, segments.length);
    this.pace = new Pace(firstWorkers(limit), limit);
    for (let i = 0; i < this.pace.workers; i++) this.hire();
  }

  async *pieces(signal: AbortSignal): AsyncGenerator<Piece> {
    const onAbort = () => this.wake();
    signal.addEventListener('abort', onAbort);
    try {
      for (; this.reading < this.segments.length; this.reading++) {
        this.assign();
        // Um trecho só sai inteiro: se o processo dele falhar no meio, outro o refaz do começo.
        while (!this.finished[this.reading]) {
          signal.throwIfAborted();
          if (this.failure) throw this.failure;
          await new Promise<void>(ok => { this.wake = ok; });
        }
        yield* this.queues[this.reading];
        this.queues[this.reading] = [];
      }
    } finally {
      signal.removeEventListener('abort', onAbort);
      this.close();
    }
  }

  close() { this.unwatch(); for (const h of this.hands) h.worker.terminate(); this.hands = []; }

  private hire() {
    const worker = new Worker(new URL('./export-worker.ts', import.meta.url), { type: 'module' });
    const hand: Hand = { worker, segment: null, leaving: false };
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => { if (this.hands.includes(hand)) this.receive(hand, data); };
    worker.onerror = e => this.lose(hand, e.message || 'um processo de exportação parou');
    if (this.hold.paused) worker.postMessage({ paused: true });
    worker.postMessage({ job: this.job });
    this.hands.push(hand);
  }

  private receive(hand: Hand, m: FromWorker) {
    if (m.kind === 'error') { this.lose(hand, m.message); return; }
    if (m.kind === 'ready') this.pace.restart(performance.now());
    if (m.kind === 'packet') {
      // Todos os trechos vão no mesmo arquivo: quem gravou de outro jeito não serve.
      if (m.config) { if (this.config && !sameConfig(this.config, m.config)) { this.lose(hand, 'os trechos não são compatíveis entre si'); return; } this.config ??= m.config; }
      this.queues[m.segment].push(m);
      this.done++;
      this.adjust(this.pace.frame(performance.now()));
      this.report();
      return;
    }
    if (m.kind === 'done') { for (const stage of ['read', 'draw', 'write'] as const) this.spent[stage] += m.spent[stage] / 1000; this.finished[m.segment] = true; hand.segment = null; this.free.add(hand); } else this.free.add(hand);
    this.assign();
    this.wake();
  }

  /** Processos prontos, à espera de um trecho. */
  private free = new Set<Hand>();

  private assign() {
    for (const hand of this.free) {
      if (hand.leaving && this.hands.length > 1) { this.free.delete(hand); this.dismiss(hand); continue; }
      hand.leaving = false;
      const next = this.waiting[0];
      if (!next || next.index >= this.reading + this.hands.length * AHEAD) continue;
      this.waiting.shift();
      this.free.delete(hand);
      hand.segment = next;
      hand.worker.postMessage({ segment: next });
    }
  }

  private adjust(change: number) {
    // No fim, um processo novo levaria mais tempo se preparando do que ajudando.
    if (change > 0) { if (this.waiting.length > this.hands.length) this.hire(); } else if (change < 0) {
      // O ritmo pode contar um processo que não chegou a ser aberto: o último que trabalha sempre fica.
      const staying = this.hands.filter(h => !h.leaving);
      if (staying.length > 1) staying[staying.length - 1].leaving = true;
      this.assign();
    }
  }

  private report() { this.onProgress({ frames: this.done, workers: this.hands.filter(h => !h.leaving).length, speed: this.pace.speed }); }

  private dismiss(hand: Hand) { hand.worker.terminate(); this.hands = this.hands.filter(h => h !== hand); }

  /** Placas de vídeo limitam quantas gravações fazem juntas. O trecho volta para a fila e os outros continuam. */
  private lose(hand: Hand, reason: string) {
    if (!this.hands.includes(hand)) return;
    const { segment } = hand;
    this.free.delete(hand);
    this.dismiss(hand);
    if (segment) {
      this.done -= this.queues[segment.index].length;
      this.queues[segment.index] = [];
      this.waiting = [segment, ...this.waiting].sort((a, b) => a.index - b.index);
      this.tries[segment.index]++;
    }
    console.warn(`Exportação com ${this.hands.length} processos: ${reason}`);
    if (!this.hands.length || segment && this.tries[segment.index] >= MOST_TRIES) this.failure = new Error(reason);
    else { this.pace.refuse(this.hands.length); this.assign(); }
    this.wake();
  }
}
