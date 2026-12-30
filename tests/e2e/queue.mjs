// Fila de exportação pela tela: destinos prontos, variantes, pausa, prioridade, cancelamento, erro e conferência do arquivo.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, inspect, step } from './harness.mjs';

const OUT = process.env.E2E_OUT, PORT = 4189, LONG = 90_000;
const server = await preview({ root: ROOT, preview: { port: PORT, strictPort: true } });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', deviceScaleFactor: OUT ? 2 : 1 });
const ed = editor(page), folder = mkdtempSync(join(tmpdir(), 'flipcut-'));
const shot = name => OUT && page.screenshot({ path: `${OUT}/${name}.png` });
const dialog = page.locator('#exporting'), tickets = page.locator('#queue .ticket');
const ticket = text => page.locator('#queue .ticket', { hasText: text });
const ready = () => page.locator('#exporting .primary:not([disabled])').waitFor();
const use = async id => { await page.locator(`[data-delivery=${id}]`).click(); await ready(); };
const queue = async id => { await use(id); const before = await tickets.count(); await dialog.locator('button', { hasText: 'Pôr na fila' }).click(); await page.waitForFunction(n => document.querySelectorAll('#queue .ticket').length !== n || document.querySelector('#toast').textContent.includes('Na fila'), before); };
const over = (text, state) => page.locator(`#queue .ticket[data-state=${state}]`, { hasText: text }).waitFor({ timeout: LONG });

try {
  await page.goto(`http://localhost:${PORT}/?memory=32`);
  await ed.import('verde.webm');
  await ed.card('verde.webm').click();
  await page.selectOption('#format', '1080x1920');
  const srt = join(folder, 'fala.srt');
  await writeFile(srt, '1\n00:00:00,200 --> 00:00:01,800\nOlha só que beleza\n');
  await page.setInputFiles('#file', srt);
  // Uma pasta de verdade, dentro do navegador. O destino "WhatsApp" falha de propósito.
  await page.evaluate(() => {
    window.showDirectoryPicker = async () => {
      window.asked = (window.asked ?? 0) + 1;
      const real = await (await navigator.storage.getDirectory()).getDirectoryHandle('saida', { create: true });
      return { keys: () => real.keys(), removeEntry: n => real.removeEntry(n), getFileHandle: (n, o) => n.includes('WhatsApp') ? Promise.reject(new Error('disco cheio')) : real.getFileHandle(n, o) };
    };
  });
  const files = () => page.evaluate(async () => { const names = []; for await (const n of (await (await navigator.storage.getDirectory()).getDirectoryHandle('saida')).keys()) names.push(n); return names.sort(); });
  const save = async name => {
    const data = await page.evaluate(async n => { const f = await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('saida')).getFileHandle(n)).getFile(); const b = new Uint8Array(await f.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }, name);
    const path = join(folder, name); await writeFile(path, Buffer.from(data, 'base64')); return path;
  };

  await step('cada destino mostra tamanho, quadros, formato, taxa e peso', async () => {
    await page.click('#export'); await ready();
    const text = await page.locator('[data-delivery=shorts] small').textContent();
    assert.match(text, /1080 × 1920 · 30 fps · H\.264 · 12 Mbps · [\d,]+ (MB|kB)/);
    await use('preview');
    assert.equal(await page.locator('[data-delivery=preview]').getAttribute('aria-pressed'), 'true');
    assert.match(await dialog.locator('.estimate').textContent(), /tempo ainda não medido/, 'não inventa um tempo');
    await dialog.locator('.row', { hasText: 'Tamanho' }).locator('select').selectOption('480');
    assert.equal(await page.locator('[data-delivery=preview]').getAttribute('aria-pressed'), 'false', 'mudou à mão: já não é o destino pronto');
  });

  await step('mede com o próprio vídeo e passa a prever o tempo', async () => {
    await use('preview');
    await dialog.locator('button', { hasText: 'Medir com 5 segundos' }).click();
    await page.locator('#exporting .hint', { hasText: /Medido|Levou/ }).waitFor({ timeout: LONG });
    assert.match(await dialog.locator('.estimate').textContent(), /cerca de .+ para gravar/);
  });

  await step('põe variantes na fila, pergunta a pasta uma vez e sai uma por vez', async () => {
    await dialog.locator('label', { hasText: 'SHA-256' }).locator('input').check();
    await queue('shorts');
    await page.locator('#show-queue').waitFor({ state: 'attached' });
    for (const id of ['message', 'tiktok', 'preview']) await queue(id);
    await shot('exportar');
    await dialog.locator('button', { hasText: 'Cancelar' }).click();
    await page.click('#show-queue');
    assert.equal(await tickets.count(), 4);
    assert.equal(await page.evaluate(() => window.asked), 1);
    assert.equal(await page.locator('#queue .ticket[data-state=running]').count(), 1);
  });

  await step('pausar para de verdade e continuar retoma de onde estava', async () => {
    const first = ticket('YouTube Shorts');
    await page.waitForFunction(() => document.querySelector('#queue .ticket progress').value > 0.05, null, { timeout: LONG });
    await first.locator('[aria-label=Pausar]').click();
    await first.locator('small', { hasText: 'Pausado' }).waitFor();
    await page.waitForTimeout(1500); // quadros que já estavam a caminho
    const held = await first.locator('progress').evaluate(e => e.value);
    await page.waitForTimeout(1500);
    assert.equal(await first.locator('progress').evaluate(e => e.value), held, 'pausado, não anda');
    assert.ok(held < 1);
    // Prioridade: a prévia passa na frente do TikTok e do WhatsApp.
    await ticket('Prévia rápida').locator('[aria-label="Fazer antes"]').click();
    await ticket('Prévia rápida').locator('[aria-label="Fazer antes"]').click();
    assert.match(await tickets.nth(1).locator('b').textContent(), /Prévia rápida/);
    await shot('fila');
    await first.locator('[aria-label=Continuar]').click();
  });

  await step('dá para editar enquanto grava', async () => {
    await page.locator('#cmd-title, [data-command=title]').first().click();
    assert.ok((await ed.clips()).length >= 3);
    await page.keyboard.press('Control+z');
  });

  await step('um erro não derruba a fila e cancelar não deixa arquivo pela metade', async () => {
    await over('YouTube Shorts', 'done'); await over('Prévia rápida', 'done'); await over('WhatsApp', 'failed');
    assert.match(await ticket('WhatsApp').textContent(), /disco cheio/);
    await page.waitForFunction(() => document.querySelector('#queue .ticket[data-state=running] progress')?.value > 0.02, null, { timeout: LONG });
    await ticket('TikTok').locator('[aria-label=Cancelar]').click();
    await over('TikTok', 'cancelled');
    assert.deepEqual(await files(), ['Projeto sem título - Prévia rápida.mp4', 'Projeto sem título - YouTube Shorts.mp4']);
  });

  await step('o arquivo é conferido: imagem, quadros, som, volume, legenda e SHA-256', async () => {
    const text = await ticket('YouTube Shorts').textContent(), path = await save('Projeto sem título - YouTube Shorts.mp4');
    assert.match(text, /Pronto e conferido/);
    for (const want of ['Duração: 2', 'Tamanho da imagem: 1080 × 1920', 'Quadros: 30 fps, 60', 'Som no arquivo: Sim', 'Legenda gravada na imagem: Sim']) assert.ok(text.includes(`✓ ${want}`), `${want} em ${text}`);
    assert.ok(text.includes(createHash('sha256').update(await readFile(path)).digest('hex')));
    const real = inspect(path);
    assert.equal(real.video, 'h264 1080x1920'); assert.equal(real.packets, 60);
    await shot('fila-pronta');
  });

  await step('salva o relatório e limpa a fila', async () => {
    const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#queue button', { hasText: 'Salvar relatório' }).click()]);
    const text = await readFile(await d.path(), 'utf8');
    assert.match(text, /disco cheio/); assert.match(text, /SHA-256: [0-9a-f]{64}/);
    await page.locator('#queue button', { hasText: 'Limpar prontos' }).click();
    assert.equal(await tickets.count(), 0);
  });
  assert.deepEqual(ed.problems.filter(p => !/disco cheio/.test(p)), []);
  console.log('Tudo certo.');
} finally { await browser.close(); await new Promise(ok => server.httpServer.close(ok)); }
