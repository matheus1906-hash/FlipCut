import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Hold } from '../../src/core/hold';
import type { FromWorker, Job, Segment, ToWorker } from '../../src/engine/export-worker';
import { SegmentPool, splitFrames } from '../../src/engine/segments';

let clock = 0, made = 0, pacing = (_n: number) => 10;
class FakeWorker {
  static alive = 0;
  onmessage: ((e: { data: FromWorker }) => void) | null = null;
  onerror = null;
  private gone = false;
  constructor() { FakeWorker.alive++; }
  terminate() { if (!this.gone) FakeWorker.alive--; this.gone = true; }
  postMessage(m: ToWorker) { queueMicrotask(() => { if ('job' in m) this.say({ kind: 'ready' }); else if ('segment' in m) void this.make(m.segment); }); }
  private say(data: FromWorker) { if (!this.gone) this.onmessage?.({ data }); }
  private async make({ index, from, to }: Segment) {
    for (let i = from; i < to; i++) { await Promise.resolve(); clock += pacing(made++); this.say({ kind: 'packet', segment: index, config: null, packet: { data: new Uint8Array(1), type: 'delta', timestamp: i, duration: 1 } }); }
    this.say({ kind: 'done', segment: index, spent: { read: 0, draw: 0, write: 0 } });
  }
}
beforeEach(() => { clock = 1; made = 0; FakeWorker.alive = 0; vi.stubGlobal('Worker', FakeWorker); vi.spyOn(performance, 'now').mockImplementation(() => clock); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const run = async (segments: Segment[], most: number) => {
  const pool = new SegmentPool({} as Job, segments, most, new Hold()), got: number[] = [];
  for await (const { packet } of pool.pieces(new AbortController().signal)) got.push(packet.timestamp);
  return got;
};

/** Já travou para sempre: o ritmo contava um processo que não abriu e dispensava o único que restava. */
it('entrega tudo na ordem com qualquer ritmo e número de processos', async () => {
  for (let seed = 1; seed <= 150; seed++) {
    let r = seed; pacing = () => { r = r * 16807 % 2147483647; return r % 5 ? 20 + r % 60 : 700; };
    clock = 1; made = 0;
    const frames = 60 + seed * 7 % 400, got = await run(splitFrames(frames, 30, 1 + seed % 4), 1 + seed % 6);
    expect(got).toEqual(Array.from({ length: frames }, (_, i) => i));
    expect(FakeWorker.alive).toBe(0);
  }
}, 8000);
