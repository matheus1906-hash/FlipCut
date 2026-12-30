// Modo Shorts pela tela: projeto em pé, montagem, enquadramento por rosto, fundo desfocado, tela final A/B, capa e repetição.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, step } from './harness.mjs';

const OUT = process.env.E2E_OUT, PORT = 4191, LONG = 60_000;
const server = await preview({ root: ROOT, preview: { port: PORT, strictPort: true } });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', deviceScaleFactor: OUT ? 2 : 1 });
const ed = editor(page, { home: true });
const shot = name => OUT && page.screenshot({ path: `${OUT}/${name}.png` });
const issues = () => page.$$eval('.issue', els => els.map(e => e.dataset.issue));
const toast = text => page.locator('#toast', { hasText: text }).waitFor({ timeout: LONG });
const field = async label => Number(await page.locator('.field', { hasText: label }).locator('input[type=range]').first().inputValue());

try {
  await page.goto(`http://localhost:${PORT}/?memory=32`);
  await step('começa pela tela inicial, já em pé e com a moldura', async () => {
    await page.click('[data-start=shorts]');
    await page.waitForSelector('.shorts [data-build]');
    assert.equal(await page.inputValue('#format'), '1080x1920');
    assert.equal(await page.inputValue('#guides'), 'shorts');
    assert.deepEqual(await issues(), ['empty']);
  });
  await step('monta tudo de uma vez e desfaz de uma vez', async () => {
    await page.click('[data-shelf=samples]'); await page.locator('#shelf .switch button', { hasText: 'Fotos e vídeos' }).click();
    // Uma foto deitada do acervo do programa, com um cachorro fora do centro.
    await page.fill('#shelf [type=search]', 'Cachorro 2'); await page.locator('#shelf [data-item]').first().click();
    await page.click('[data-shelf=media]'); await page.locator('.card').first().waitFor({ timeout: LONG });
    if (!(await ed.clips()).length) await page.locator('.card').first().click();
    await page.click('[data-shelf=shorts]');
    assert.ok((await issues()).includes('bars'));
    await page.click('[data-build]'); await toast('Short montado');
    assert.equal((await ed.clips()).length, 3);
    assert.deepEqual(await issues(), ['sampleTitle', 'noCaptions']);
    await shot('short-montado');
    await page.keyboard.press('Control+z');
    assert.equal((await ed.clips()).length, 1);
    await page.keyboard.press('Control+Shift+z');
    assert.equal((await ed.clips()).length, 3);
  });
  await step('segue o bicho e deixa ajustar à mão', async () => {
    await ed.clip('main', 0).click();
    const x = await field('Horizontal');
    assert.ok(Math.abs(x) > 0.02, `a cabeça está fora do centro da foto; veio ${x}`);
    await page.locator('.shorts select').first().selectOption('center'); await page.click('[data-frame=all]'); await toast('Enquadrado');
    assert.equal(await field('Horizontal'), 0);
    await ed.slider('Horizontal', 0.3);
    assert.equal(await field('Horizontal'), 0.3);
    await page.click('[data-frame=blur]');
    assert.equal((await issues()).includes('bars'), false);
  });
  await step('título e tela final com duas versões', async () => {
    await page.fill('.shorts input[type=text]', 'Olha isso'); await page.locator('.shorts input[type=text]').press('Tab');
    assert.equal((await issues()).includes('sampleTitle'), false);
    const swap = page.locator('[data-swap]');
    assert.match(await swap.textContent(), /A$/); await swap.click(); assert.match(await swap.textContent(), /B$/);
  });
  await step('sugere quadros para a capa e salva no tamanho do vídeo', async () => {
    await page.evaluate(() => { window.showSaveFilePicker = undefined; }); // sem a janela do sistema, vira download
    await page.click('[data-cover]');
    await page.locator('.cover-grid [aria-pressed=true]').waitFor({ timeout: LONG });
    assert.equal(await page.locator('.cover-grid button').count(), 12);
    await page.fill('#cover textarea', 'Minha capa'); await page.waitForTimeout(900);
    await shot('capa');
    const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#cover .primary').click()]);
    const data = await readFile(await d.path());
    assert.match(d.suggestedFilename(), /Capa\.jpg$/); assert.equal(data.readUInt16BE(0), 0xffd8);
    let at = 2;
    while (data[at + 1] < 0xc0 || data[at + 1] > 0xc2) at += 2 + data.readUInt16BE(at + 2); // cabeçalho com o tamanho da imagem
    assert.deepEqual([data.readUInt16BE(at + 7), data.readUInt16BE(at + 5)], [1080, 1920]);
    await page.locator('#cover button', { hasText: 'Fechar' }).click();
  });
  await step('emenda o fim com o começo e repete', async () => {
    const before = await ed.clips();
    await page.click('[data-loop]'); await toast('Emendado');
    assert.equal((await ed.clips()).length, before.length + 1);
    const seam = page.locator('.shorts button', { hasText: 'Ver a emenda' });
    await seam.click();
    await page.waitForFunction(() => { const now = Number(document.querySelector('#corner').textContent.split(':')[2]); window.high = Math.max(window.high ?? 0, now); return window.high >= 2 && now < 1; }, null, { timeout: 15_000 });
    await page.locator('.shorts button', { hasText: 'Parar de repetir' }).click();
    await page.keyboard.press('Control+z');
    assert.equal((await ed.clips()).length, before.length);
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} finally { await browser.close(); await new Promise(ok => server.httpServer.close(ok)); }
