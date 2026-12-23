// Compila e confere, na placa de vídeo, cada efeito, transição, mistura e visual de cor do catálogo.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { ROOT, step } from './harness.mjs';

const server = await createServer({ root: ROOT, server: { port: Number(process.env.PORT ?? 4190), strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', e => console.error(e.message));
  await page.goto(`${server.resolvedUrls.local[0]}tests/e2e/catalog.html`);
  await page.waitForFunction(() => window.bench, null, { timeout: 20_000 });
  const check = kind => page.evaluate(k => window.bench[k](), kind);
  const passes = (kind, name) => step(name, async () => {
    const { total, problems } = await check(kind);
    assert.deepEqual(problems, []);
    console.log(`  ${total} conferidos`);
  });
  await passes('effects', 'todo efeito compila, muda a imagem e não gera valores inválidos');
  await passes('transitions', 'toda transição começa no clipe que sai e termina no que entra');
  await passes('blends', 'todo modo de mistura funciona');
  await passes('grading', 'nós, curvas, janelas, qualificador e visuais');
  console.log('Tudo certo.');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally { await browser.close(); await server.close(); }
