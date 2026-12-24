import { chromium } from 'playwright';
import { createServer } from 'vite';
import { ROOT, SOFTWARE_GPU } from './harness.mjs';

/** Abre a página que desenha o catálogo numa placa de vídeo de verdade (ou simulada). */
export async function openCatalog(port = Number(process.env.PORT ?? 4190), path = 'tests/e2e/catalog.html?packs') {
  const server = await createServer({ root: ROOT, server: { port, strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
  await server.listen();
  const browser = await chromium.launch({ args: [...SOFTWARE_GPU, '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  page.on('pageerror', e => console.error(e.message));
  await page.goto(`${server.resolvedUrls.local[0]}${path}`);
  await page.waitForFunction(() => window.bench, null, { timeout: 30_000 });
  return { page, close: async () => { await browser.close(); await server.close(); } };
}

/** Confere um tipo inteiro do catálogo, em partes, e devolve os problemas. */
export async function checkAll(page, kind, shard = 0, shards = 1) {
  const total = (await page.evaluate(() => window.bench.count()))[kind], problems = [];
  for (let from = shard * 60; from < total; from += 60 * shards) problems.push(...(await page.evaluate(([k, f]) => window.bench[k](f), [kind, from])).problems);
  return problems;
}
