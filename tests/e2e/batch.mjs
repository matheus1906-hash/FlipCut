// Entrada e lote pela tela: pasta com dados ao lado, montagem, aprovação, pasta vigiada e momentos de uma gravação longa.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, fixture, step } from './harness.mjs';

const OUT = process.env.E2E_OUT, PORT = Number(process.env.PORT ?? 4197), LONG = 90_000;
const server = await preview({ root: ROOT, preview: { port: PORT, strictPort: true } });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'pt-BR', deviceScaleFactor: OUT ? 2 : 1 });
const shot = name => OUT && page.screenshot({ path: `${OUT}/${name}.png` });
/** Põe um arquivo numa das pastas de mentira do navegador. */
const put = (folder, name, file) => page.evaluate(async ([dir, to, body]) => {
  const handle = await (await (await navigator.storage.getDirectory()).getDirectoryHandle(dir, { create: true })).getFileHandle(to, { create: true }), out = await handle.createWritable();
  await out.write(typeof body === 'string' && body.startsWith('{') ? body : Uint8Array.from(atob(body), c => c.charCodeAt(0))); await out.close();
}, [folder, name, file.startsWith('{') ? file : readFileSync(fixture(file)).toString('base64')]);
const saved = () => page.evaluate(async () => {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('saida', { create: true }), out = [];
  for await (const [, dir] of root.entries()) for await (const [name] of dir.entries()) out.push(name);
  return out.sort();
});
const rows = state => page.locator(state ? `.batch-row[data-row=${state}]` : '.batch-row');

try {
  await page.goto(`http://localhost:${PORT}/?memory=32`);
  await page.waitForSelector('#home .starts');
  await page.evaluate(() => { window.showDirectoryPicker = async o => (await navigator.storage.getDirectory()).getDirectoryHandle(o.id === 'exportar' ? 'saida' : 'entrada', { create: true }); });
  await put('entrada', 'bella_no-parque.webm', 'frase.webm');
  await put('entrada', 'caneca.webm', 'verde.webm');
  await put('entrada', 'caneca.json', JSON.stringify({ etiqueta: 'achado', achado: { numero: 7, produto: 'Caneca térmica', preco: 'R$ 39,90', link: 'https://loja.com.br/caneca' } }));
  await step('uma pasta inteira entra, com os dados que estão ao lado', async () => {
    await page.click('[data-start=batch]');
    await page.click('[data-batch-folder]');
    await rows().nth(1).waitFor({ timeout: 30_000 });
    assert.equal(await page.locator('[data-row-field=title]').first().inputValue(), 'Bella no parque');
    const find = rows().nth(1);
    assert.equal(await find.locator('[data-row-kit]').inputValue(), 'find');
    assert.equal(await find.locator('[data-row-field=price]').inputValue(), 'R$ 39,90');
    assert.match(await find.locator('.row-stops').textContent(), /Confira preço e link/);
    await shot('lote');
  });
  await step('monta com enquadramento, legenda e kit, e espera a revisão', async () => {
    await page.selectOption('[data-batch-model]', 'whisper-base');
    await page.selectOption('[data-batch-frame]', 'face');
    await page.click('[data-batch-make]');
    await rows('review').nth(1).waitFor({ timeout: LONG });
    assert.deepEqual(await saved(), []);
    await shot('lote-revisar');
  });
  await step('o achado sem conferência não pode ser aprovado', async () => {
    await rows().nth(1).locator('[data-approve]').click();
    await page.waitForFunction(() => /Confira preço e link/.test(document.querySelectorAll('.batch-row')[1].textContent));
    assert.equal(await rows().nth(1).locator('[data-approve]').isChecked(), false);
    assert.ok(await page.locator('[data-batch-send]').isDisabled());
  });
  await step('só o aprovado é exportado, com todos os arquivos', async () => {
    await rows().nth(0).locator('[data-approve]').click();
    await page.locator('[data-batch-send]:not([disabled])').waitFor();
    for (const app of ['TikTok', 'Instagram Reels']) { await page.evaluate(() => { document.querySelector('#batch details').open = true; }); await page.getByLabel(app, { exact: true }).uncheck(); }
    await page.click('[data-batch-send]');
    for (let i = 0; ; i++) { const list = await saved(); if (list.some(n => n.startsWith('Relatório'))) { for (const end of ['.mp4', '.jpg', '.srt', '.txt', '.json']) assert.ok(list.some(n => /Bella no parque - YouTube Shorts/.test(n) && n.endsWith(end)), `${end}: ${list}`); assert.ok(!list.some(n => /aneca/.test(n))); break; } if (i > 240) assert.fail(`${list} ${await page.textContent('#batch')}`.slice(0, 1500)); await page.waitForTimeout(1000); }
    await page.keyboard.press('Escape');
  });
  await step('abre um corte montado na edição', async () => {
    await page.click('[data-start=batch]');
    await rows().nth(1).locator('[data-row-open]').click();
    await page.waitForSelector('#cmd-play'); await page.waitForSelector('.channel [data-field=price]');
    assert.equal(await page.inputValue('.channel [data-field=price]'), 'R$ 39,90');
  });
  await step('a pasta vigiada avisa e põe na lista, sem montar nada', async () => {
    await page.click('[data-batch]');
    await page.click('[data-batch-watch]');
    await page.waitForSelector('[data-watching]');
    await put('entrada', 'novo cachorro.webm', 'verde.webm');
    await rows('waiting').first().waitFor({ timeout: 20_000 });
    assert.match(await rows('waiting').first().textContent(), /novo cachorro/);
    await rows('waiting').first().locator('[data-row-tag]').selectOption('trend');
    await rows('waiting').first().locator('[data-row-keep]').click();
    await page.waitForFunction(() => /Guardado na biblioteca/.test(document.querySelector('#toast').textContent));
  });
  await step('gravação longa: marca, procura e leva os trechos para a lista', async () => {
    const chooser = page.waitForEvent('filechooser');
    await page.click('[data-batch-long]');
    await (await chooser).setFiles(fixture('frase.webm'));
    await page.waitForSelector('[data-long-mark]');
    await page.click('[data-long-mark]');
    await page.selectOption('[data-long-length]', '15');
    await page.click('[data-long-find]');
    await page.waitForSelector('[data-moment]');
    assert.match(await page.locator('[data-moment]').first().textContent(), /Você marcou aqui/);
    await shot('live');
    await page.click('[data-long-use]');
    const last = rows('waiting').last();
    assert.equal(await last.locator('[data-row-kit]').inputValue(), 'live');
  });
} finally { await browser.close(); await server.close(); }
