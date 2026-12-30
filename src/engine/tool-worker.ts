import { runSandboxed } from './sandbox';

self.onmessage = async ({ data }: MessageEvent<{ code: string; input: string }>) => {
  try { self.postMessage({ ok: await runSandboxed(data.code, data.input) }); } catch (e) { self.postMessage({ error: e instanceof Error ? e.message : String(e) }); }
};
