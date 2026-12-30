/** Um portão: quem trabalha espera nele enquanto estiver fechado. Serve para pausar sem perder o que já foi feito. */
export class Hold {
  private opened: (() => void)[] = [];
  private watchers = new Set<(paused: boolean) => void>();
  private since = 0;
  private stopped = 0;
  constructor(public paused = false) { if (paused) this.since = performance.now(); }

  set(paused: boolean) {
    if (paused === this.paused) return;
    this.paused = paused;
    if (paused) this.since = performance.now();
    else { this.stopped += performance.now() - this.since; for (const go of this.opened.splice(0)) go(); }
    for (const tell of this.watchers) tell(paused);
  }
  /** Tempo parado até agora, em ms: não conta como tempo de trabalho. */
  get lost() { return this.stopped + (this.paused ? performance.now() - this.since : 0); }

  async wait(signal?: AbortSignal) {
    while (this.paused) {
      signal?.throwIfAborted();
      await new Promise<void>((ok, fail) => {
        const stop = () => fail(signal!.reason);
        this.opened.push(() => { signal?.removeEventListener('abort', stop); ok(); });
        signal?.addEventListener('abort', stop, { once: true });
      });
    }
  }
  /** Avisa a cada mudança; devolve como parar de avisar. */
  watch(tell: (paused: boolean) => void) { this.watchers.add(tell); return () => { this.watchers.delete(tell); }; }
}
