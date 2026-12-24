// Mede o tempo de resposta da interface com um projeto grande. Uso: speed.mjs [pasta do projeto compilado]
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor } from './harness.mjs';

const root = process.argv[2] ?? ROOT, port = Number(process.env.PORT ?? 4185);
const server = await preview({ root, preview: { port, strictPort: true } });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' });
try {
  const ed = editor(page), result = {};
  const t0 = Date.now();
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => document.querySelector('#cmd-play svg'));
  result['abrir (ms)'] = Date.now() - t0;
  await ed.import('fala.webm', 'azul.png');
  await ed.card('fala.webm').click();
  // 256 clipes, dobrando a seleção com o próprio app.
  await page.evaluate(async () => { for (let i = 0; i < 255; i++) { document.querySelector('#cmd-duplicate').click(); if (i % 20 === 0) await new Promise(requestAnimationFrame); } });
  await page.waitForTimeout(800);
  result.clipes = await page.locator('.clip').count();
  const timed = fn => page.evaluate(fn);
  await page.locator('.clip').nth(1).click();
  await page.getByRole('tab', { name: 'Imagem', exact: true }).click();
  // Controle deslizante: cada passo muda o projeto e redesenha.
  result['mexer num controle, 60 passos (ms)'] = await timed(async () => {
    const input = [...document.querySelectorAll('.field')].find(f => f.textContent.includes('Horizontal')).querySelector('input'), start = performance.now();
    for (let i = 0; i < 60; i++) { input.value = String(i % 30 / 100); input.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(requestAnimationFrame); }
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return performance.now() - start;
  });
  result['desfazer e refazer (ms cada)'] = await timed(async () => {
    const start = performance.now();
    for (let i = 0; i < 10; i++) { document.querySelector('#cmd-undo').click(); document.body.getBoundingClientRect(); document.querySelector('#cmd-redo').click(); document.body.getBoundingClientRect(); }
    return (performance.now() - start) / 20;
  });
  result['selecionar clipe (ms)'] = await timed(async () => {
    const start = performance.now();
    for (let i = 0; i < 20; i++) {
      const el = document.querySelectorAll('.lane.main .clip')[i % 6], box = el.getBoundingClientRect(), at = { bubbles: true, pointerId: 1, button: 0, clientX: box.left + 5, clientY: box.top + 30 };
      el.dispatchEvent(new PointerEvent('pointerdown', at)); window.dispatchEvent(new PointerEvent('pointerup', at)); el.dispatchEvent(new PointerEvent('pointerup', at));
      document.body.getBoundingClientRect();
    }
    return (performance.now() - start) / 20;
  });
  const box = await page.locator('.lane.main .clip').nth(1).boundingBox();
  await page.evaluate(() => { window.busy = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) window.busy += e.duration; }).observe({ type: 'longtask' }); });
  const cdp = process.env.PROFILE && await page.context().newCDPSession(page);
  if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
  const start = Date.now();
  await page.mouse.move(box.x + box.width - 3, box.y + 20); await page.mouse.down();
  await page.mouse.move(box.x + 20, box.y + 20, { steps: 60 }); await page.mouse.up();
  result['arrastar a ponta, 60 passos (ms)'] = Date.now() - start;
  if (cdp) {
    const { profile } = await cdp.send('Profiler.stop'), self = new Map(), names = new Map(profile.nodes.map(n => [n.id, `${n.callFrame.functionName || '(anônima)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}:${n.callFrame.columnNumber}`]));
    profile.samples.forEach((id, i) => self.set(names.get(id), (self.get(names.get(id)) ?? 0) + profile.timeDeltas[i] / 1000));
    console.log([...self].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([n, t]) => `${t.toFixed(0).padStart(6)} ms ${n}`).join('\n'));
  }
  await page.waitForTimeout(300);
  result['travadas ao arrastar (ms)'] = await page.evaluate(() => window.busy);
  console.log(JSON.stringify(result, (k, v) => typeof v === 'number' ? Math.round(v * 10) / 10 : v, 1));
} finally { await browser.close(); await server.close(); }
