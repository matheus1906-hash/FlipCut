import type { FromWorker, Job, Packet, Segment } from './export-worker';

const SEGMENT_SECONDS = 2;
/** Trechos que cada processo pode adiantar em relação ao que já foi gravado; limita a memória. */
const AHEAD = 2;

export type Piece = { packet: Packet; config: VideoDecoderConfig | null };

/** Divide o vídeo em trechos. Um processo só recebe o vídeo inteiro: não há o que juntar depois. */
export function splitFrames(frames: number, fps: number, workers: number): Segment[] {
  if (workers === 1) return [{ index: 0, from: 0, to: frames }];
  const size = Math.max(1, Math.round(SEGMENT_SECONDS * fps));
  return Array.from({ length: Math.ceil(frames / size) }, (_, index) => ({ index, from: index * size, to: Math.min(frames, (index + 1) * size) }));
}

/** Distribui os trechos entre processos e devolve os quadros comprimidos na ordem certa. */
export class SegmentPool {
  private workers: Worker[] = [];
  private queues: Piece[][];
  private finished: boolean[];
  private next = 0;
  private reading = 0;
  private idle: Worker[] = [];
  private failure: Error | null = null;
  private wake = () => {};

  constructor(job: Job, private segments: Segment[], count: number) {
    this.queues = segments.map(() => []);
    this.finished = segments.map(() => false);
    for (let i = 0; i < Math.min(count, segments.length); i++) {
      const worker = new Worker(new URL('./export-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<FromWorker>) => this.receive(worker, data);
      worker.onerror = e => this.fail(e.message || 'um processo de exportação parou');
      worker.postMessage({ job });
      this.workers.push(worker);
    }
  }

  async *pieces(signal: AbortSignal): AsyncGenerator<Piece> {
    const onAbort = () => this.wake();
    signal.addEventListener('abort', onAbort);
    try {
      for (; this.reading < this.segments.length; this.reading++) {
        this.assign();
        const queue = this.queues[this.reading];
        for (;;) {
          signal.throwIfAborted();
          if (this.failure) throw this.failure;
          const piece = queue.shift();
          if (piece) yield piece;
          else if (this.finished[this.reading]) break;
          else await new Promise<void>(ok => { this.wake = ok; });
        }
      }
    } finally {
      signal.removeEventListener('abort', onAbort);
      this.close();
    }
  }

  close() { for (const w of this.workers) w.terminate(); }

  private receive(worker: Worker, m: FromWorker) {
    if (m.kind === 'error') { this.fail(m.message); return; }
    if (m.kind === 'packet') this.queues[m.segment].push(m);
    else {
      if (m.kind === 'done') this.finished[m.segment] = true;
      this.idle.push(worker);
      this.assign();
    }
    this.wake();
  }

  private assign() {
    while (this.idle.length && this.next < Math.min(this.segments.length, this.reading + this.workers.length * AHEAD)) {
      this.idle.pop()!.postMessage({ segment: this.segments[this.next++] });
    }
  }

  private fail(message: string) { this.failure = new Error(message); this.wake(); }
}
