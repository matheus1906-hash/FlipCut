// Revisão de legendas, dicionário, molduras dos aplicativos e legenda fora da imagem, pela tela, como uma pessoa faria.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, step } from './harness.mjs';

const OUT = process.env.E2E_OUT, PORT = 4187;
const server = await preview({ root: ROOT, preview: { port: PORT, strictPort: true } });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', deviceScaleFactor: OUT ? 2 : 1 });
const ed = editor(page), folder = mkdtempSync(join(tmpdir(), 'flipcut-'));
const shot = name => OUT && page.screenshot({ path: `${OUT}/${name}.png` });
const texts = () => page.$$eval('.caption-row textarea', els => els.map(e => e.value));
const command = async name => { await page.keyboard.press('Control+k'); await page.locator('.palette input').fill(name); await page.locator('.palette .results button').first().click(); };
const saved = async act => { const [d] = await Promise.all([page.waitForEvent('download'), act()]); return { name: d.suggestedFilename(), text: await readFile(await d.path(), 'utf8') }; };
const undo = () => page.keyboard.press('Control+z');
/** Quanto a imagem da prévia tem de branco puro numa faixa: é onde está a letra. */
const ink = (from, to) => page.evaluate(([a, b]) => {
  const view = document.querySelector('#view'), c = document.createElement('canvas'); c.width = view.width; c.height = view.height;
  const g = c.getContext('2d'); g.drawImage(view, 0, 0);
  const d = g.getImageData(0, Math.floor(view.height * a), view.width, Math.floor(view.height * (b - a))).data;
  let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) n++;
  return n / (d.length / 4);
}, [from, to]);

try {
  await page.goto(`http://localhost:${PORT}/?memory=32`);
  await ed.import('verde.webm');
  await ed.card('verde.webm').click();
  await page.selectOption('#format', '1080x1920');
  const srt = join(folder, 'fala.srt');
  await writeFile(srt, ['O Víctor Kraus chegou', 'que coisa mais bela', 'veja no mercado livre', 'com o Ricardo e a Bela'].map((t, i) => `${i + 1}\n00:00:0${i},100 --> 00:00:0${i},900\n${t}\n`).join('\n'));
  await page.setInputFiles('#file', srt);
  await page.click('[data-shelf=captions]');

  await step('lista as legendas e avisa sobre nomes desconhecidos', async () => {
    assert.deepEqual(await texts(), ['O Víctor Kraus chegou', 'que coisa mais bela', 'veja no mercado livre', 'com o Ricardo e a Bela']);
    assert.match(await page.locator('.caption-review > .hint').innerText(), /Legendas: 4/);
    assert.ok(await page.locator('.doubt-name', { hasText: 'Ricardo' }).count());
  });
  await step('clicar no tempo leva o vídeo até a legenda, e ela fica destacada', async () => {
    await page.locator('.caption-row .time').nth(2).click();
    await page.waitForFunction(() => document.querySelectorAll('.caption-row')[2].classList.contains('now'));
    assert.match(await page.textContent('#clock'), /^00:00:02:/);
  });
  await step('dicionário corrige com aprovação: dúvida desmarcada, nome certo aplicado, desfazer volta', async () => {
    const before = await texts();
    await page.getByRole('button', { name: 'Dicionário', exact: true }).click();
    await page.locator('#dictionary textarea').first().fill('Victor Krauss\nMercado Livre\nBella');
    await page.locator('#dictionary textarea').nth(1).fill('Ryzen');
    const at = await page.locator('#dictionary').boundingBox();
    assert.ok(Math.abs(at.x + at.width / 2 - 720) < 2, 'a janela deveria abrir no centro');
    await shot('dicionario');
    await page.locator('#dictionary .primary').click();
    await page.click('[data-fixes]');
    const rows = await page.$$eval('#fix-names .fix', els => els.map(e => [e.querySelector('del').textContent, e.querySelector('ins').textContent, e.querySelector('input').checked]));
    assert.deepEqual(rows, [['Víctor Kraus', 'Victor Krauss', true], ['bela', 'Bella', false], ['mercado livre', 'Mercado Livre', true], ['Bela', 'Bella', true]]);
    await shot('corrigir-nomes');
    await page.locator('#fix-names .primary').click();
    assert.deepEqual(await texts(), ['O Victor Krauss chegou', 'que coisa mais bela', 'veja no Mercado Livre', 'com o Ricardo e a Bella']);
    await page.locator('#clock').click(); await undo();
    assert.deepEqual(await texts(), before);
    await page.keyboard.press('Control+Shift+z');
  });
  await step('escreve na lista, passa com Enter e com Alt e setas', async () => {
    const box = i => page.locator('.caption-row textarea').nth(i);
    await box(1).click(); await box(1).fill('que coisa mais linda'); await page.keyboard.press('Enter');
    assert.equal(await box(2).evaluate(e => e === document.activeElement), true);
    await page.keyboard.press('Alt+ArrowUp');
    assert.equal(await box(1).evaluate(e => e === document.activeElement), true);
    assert.equal((await texts())[1], 'que coisa mais linda');
  });
  await step('troca uma palavra em todas e corrige um nome guardando no dicionário', async () => {
    await page.locator('.caption-review input[type=search]').fill('chegou');
    await page.waitForFunction(() => document.querySelectorAll('.caption-row').length === 1);
    await page.locator('.caption-review .pair input[type=text]').fill('voltou');
    await page.click('[data-replace]');
    assert.equal((await texts())[0], 'O Victor Krauss voltou');
    await page.locator('.doubt-name', { hasText: 'Ricardo' }).click();
    await page.locator('#fix-name input[type=text]').fill('Riccardo'); await page.locator('#fix-name .primary').click();
    assert.equal((await texts())[3], 'com o Riccardo e a Bella');
    assert.equal(await page.locator('.doubt-name').count(), 0);
  });
  await step('moldura mostra a área coberta, some no vídeo deitado e não entra na imagem', async () => {
    const before = await ed.pixel(0.5, 0.95);
    for (const [id, name] of [['shorts', 'YouTube Shorts'], ['tiktok', 'TikTok'], ['reels', 'Instagram Reels']]) {
      await page.selectOption('#guides', id);
      assert.match(await page.textContent('#guide'), new RegExp(name));
      await shot(`moldura-${id}`);
    }
    const [frame, view] = await page.evaluate(() => ['#guide svg .covered', '#view'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y, r.width]; }));
    frame.forEach((v, i) => assert.ok(Math.abs(v - view[i]) < 2, `moldura ${frame} × quadro ${view}`));
    assert.deepEqual(await ed.pixel(0.5, 0.95), before);
    await page.selectOption('#format', '1920x1080');
    assert.equal(await page.locator('#guide').isVisible(), false);
    await page.locator('#clock').click(); await undo();
  });
  await step('estilo de Shorts fica fora da área coberta; legenda antiga recebe aviso', async () => {
    await page.locator('.caption-review select[aria-label=Estilo]').selectOption('shorts');
    await page.getByRole('button', { name: 'Usar em todas' }).click();
    assert.equal(await page.locator('.caption-review .warning').count(), 0);
    await page.locator('.caption-row .time').first().click(); await page.waitForTimeout(500);
    assert.ok(await ink(0.5, 0.65) > 0.01, 'a letra deveria estar logo acima da área coberta');
    assert.ok(await ink(0.66, 1) < 0.0005, 'nada na área coberta');
    await shot('legenda-shorts');
  });
  await step('exporta SRT, VTT e ASS', async () => {
    const files = {};
    for (const kind of ['srt', 'vtt', 'ass']) files[kind] = await saved(() => page.locator('.caption-review select[aria-label="Exportar legendas"]').selectOption(kind));
    assert.match(files.srt.text, /1\n00:00:00,100 --> 00:00:00,900\nO Victor Krauss voltou/);
    assert.match(files.vtt.text, /^WEBVTT/); assert.match(files.ass.text, /\[V4\+ Styles\]/);
    assert.match(files.ass.name, /\.ass$/);
  });
  await step('legenda sai fora da imagem quando pedido', async () => {
    await ed.stubSavePicker();
    await page.click('#export');
    const pick = (label, value) => page.locator('#exporting .row').filter({ has: page.locator('span', { hasText: new RegExp(`^${label}$`) }) }).locator('select').selectOption(value);
    await page.locator('#exporting .primary:not([disabled])').waitFor();
    await pick('Tamanho', '144'); await pick('Formato', 'webm-vp8'); await pick('Legenda', 'file');
    const file = await saved(async () => { await page.locator('#exporting .primary:not([disabled])').click(); });
    assert.match(file.name, /\.srt$/); assert.match(file.text, /Mercado Livre/);
    await page.waitForFunction(() => /exportado/.test(document.querySelector('#toast').textContent), null, { timeout: 60_000 });
    const path = join(folder, 'sem.webm');
    await writeFile(path, Buffer.from(await ed.savedFile('Projeto sem título.webm'), 'base64'));
    const { execFileSync } = await import('node:child_process');
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', '0.5', '-i', path, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
    assert.ok(raw.filter(v => v > 225).length < 5, 'o vídeo não deveria ter letras');
  });
  await step('teclado: o comando de busca abre a revisão', async () => {
    await page.click('[data-shelf=media]'); await page.locator('#clock').click();
    await command('Revisar legendas');
    assert.equal(await page.locator('.caption-review').isVisible(), true);
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} catch (e) {
  if (OUT) await page.screenshot({ path: `${OUT}/falha-revisao.png` });
  console.error(e.message, ed.problems);
  process.exitCode = 1;
} finally { await browser.close(); await server.close(); }
