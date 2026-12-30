// Aberturas A e B, avisos medidos, lista de conferência e exportação das duas versões, pela tela.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, step } from './harness.mjs';

const OUT = process.env.E2E_OUT, PORT = 4193, LONG = 60_000;
const server = await preview({ root: ROOT, preview: { port: PORT, strictPort: true } });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', deviceScaleFactor: OUT ? 2 : 1 });
const ed = editor(page);
const shot = name => OUT && page.screenshot({ path: `${OUT}/${name}.png` });
const compare = async () => { await page.click('[data-opening-look]'); await page.locator('#openings .primary').waitFor({ timeout: LONG }); };
const issues = side => page.$$eval(`[data-opening="${side}"] .issue`, els => els.map(e => e.dataset.issue));

try {
  await page.goto(`http://localhost:${PORT}/?memory=32`);
  await ed.import('verde.webm', 'azul.png');
  await ed.card('azul.png').click(); await ed.card('verde.webm').click();
  await page.selectOption('#format', '1080x1920');
  await page.click('[data-shelf=shorts]');
  await page.fill('[data-title]', 'Olha isso'); await page.locator('[data-title]').press('Tab');

  await step('marca os instantes e mede a abertura sem dar nota', async () => {
    await page.click('[data-marks]');
    assert.equal(await page.locator('#ruler i').count(), 3);
    await compare();
    assert.equal(await page.locator('#openings section').count(), 1);
    const found = await issues('A');
    for (const kind of ['alone', 'still', 'silent']) assert.ok(found.includes(kind), `${kind} em ${found}`); // uma cor lisa, parada e sem som
    assert.match(await page.textContent('#openings'), /não uma previsão de audiência/);
  });
  await step('cria a abertura B e compara lado a lado', async () => {
    await page.click('[data-second]');
    const media = page.locator('.field, .row', { hasText: 'Mídia' }).locator('select').first();
    await ed.clip('main', 0).click(); await media.selectOption({ label: 'verde.webm' });
    await compare();
    assert.equal(await page.locator('#openings section').count(), 2);
    const colors = await page.$$eval('#openings canvas', all => all.map(c => [...c.getContext('2d').getImageData(c.width / 4, c.height / 2, 1, 1).data].slice(0, 3)));
    assert.ok(Math.max(...colors[0].map((v, i) => Math.abs(v - colors[1][i]))) > 60, `as duas deveriam ser diferentes: ${JSON.stringify(colors)}`);
    await page.click('[data-at="1"]'); await page.click('[data-play]'); await page.waitForTimeout(400);
    await shot('aberturas');
    await page.click('[data-use=A]');
    assert.equal((await ed.clips('main'))[0].side, 'A');
    await page.keyboard.press('Control+z');
    assert.equal((await ed.clips('main'))[0].side, 'B');
  });
  await step('a lista de conferência se edita e avisa ao exportar', async () => {
    const items = page.locator('.checks li');
    assert.equal(await items.count(), 6);
    await items.nth(0).locator('input[type=checkbox]').check();
    await page.locator('.checks li.done').waitFor();
    await items.nth(5).locator('button').click();
    assert.equal(await items.count(), 5);
    await page.fill('.check-area > input', 'Combinar com a Bella'); await page.locator('.check-area > input').press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('.checks li').length === 6);
  });
  await step('exporta as duas versões, cada uma com o seu nome', async () => {
    await page.evaluate(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('saida', { create: true }); });
    await compare(); await page.locator('#openings button', { hasText: 'Exportar as duas' }).click();
    await page.locator('#exporting button:not([disabled])', { hasText: 'Pôr na fila' }).waitFor();
    assert.match(await page.textContent('#exporting'), /Itens por conferir antes de publicar: 5/);
    await page.click('[data-delivery=preview]');
    await page.locator('#exporting button:not([disabled])', { hasText: 'Pôr na fila' }).click();
    await page.locator('#toast', { hasText: 'Na fila' }).waitFor();
    await page.locator('#exporting button', { hasText: 'Cancelar' }).click();
    await page.click('#show-queue');
    await page.waitForFunction(() => document.querySelectorAll('#queue .ticket[data-state=done]').length === 2, null, { timeout: LONG });
    const names = await page.evaluate(async () => { const n = []; for await (const k of (await (await navigator.storage.getDirectory()).getDirectoryHandle('saida')).keys()) n.push(k); return n.sort(); });
    assert.deepEqual(names, ['Projeto sem título - Prévia rápida - Abertura A.mp4', 'Projeto sem título - Prévia rápida - Abertura B.mp4']);
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} finally { await browser.close(); await new Promise(ok => server.httpServer.close(ok)); }
