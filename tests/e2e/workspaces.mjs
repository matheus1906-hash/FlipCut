// As áreas de trabalho, pela tela: biblioteca, som, 3D, modelos, agentes, plugins e arquivos de câmera.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, inspect, nearSoon, step } from './harness.mjs';

const OUT = process.env.E2E_OUT, folder = mkdtempSync(join(tmpdir(), 'flipcut-'));
const server = await preview({ root: ROOT, preview: { port: 4183, strictPort: true, headers: { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' } } });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' });
const ed = editor(page);
const space = id => page.click(`[data-space-id=${id}]`), shelf = id => page.click(`[data-shelf=${id}]`), item = id => page.locator(`#shelf [data-item="${id}"]`);
const undo = () => page.keyboard.press('Control+z');
const toast = text => page.waitForFunction(t => document.querySelector('#toast').textContent.includes(t), text);
const lit = () => page.$eval('#view', v => { const c = new OffscreenCanvas(64, 36), g = c.getContext('2d'); g.drawImage(v, 0, 0, 64, 36); const d = g.getImageData(0, 0, 64, 36).data, s = new Set(); for (let i = 0; i < d.length; i += 4) s.add(d[i] >> 4 << 8 | d[i + 1] >> 4 << 4 | d[i + 2] >> 4); return s.size; });

try {
  await page.goto('http://localhost:4183/');
  await ed.import('fala.webm', 'azul.png');
  await step('efeito arrastado da biblioteca para o clipe', async () => {
    await ed.card('fala.webm').click(); await ed.card('azul.png').click();
    await ed.seek(5);
    await nearSoon(() => ed.pixel(0.5, 0.5), [0, 0, 255], 4, 'antes');
    await shelf('effects');
    await page.fill('#shelf [type=search]', 'negativo');
    await item('invert').dragTo(ed.clip('main', 1));
    await nearSoon(() => ed.pixel(0.5, 0.5), [255, 255, 0], 6, 'negativo');
    await undo();
  });
  await step('transição e título com um clique', async () => {
    await shelf('transitions'); await item('push').click();
    assert.equal(await page.locator('.clip .fade.cross').count(), 1);
    await shelf('titles'); await page.locator('#shelf [data-item]').first().click();
    assert.equal(await page.locator('.clip.text').count(), 1);
    await undo(); await undo();
  });
  await step('área de som: predefinição no clipe, efeito no canal e medição de volume', async () => {
    await ed.clip('main', 0).click();
    await space('sound');
    await item('voice-podcast').click();
    assert.ok(await page.locator('#inspector .effect').count() >= 3);
    // "Nenhuma" é a primeira da lista, em qualquer categoria, e deixa o som como foi gravado.
    await page.locator('#shelf .chips button').nth(3).click();
    await page.locator('#shelf .gallery button').first().click();
    assert.equal(await page.locator('#inspector .effect').count(), 0);
    if (OUT) await page.screenshot({ path: `${OUT}/nenhuma.png` });
    await undo();
    assert.ok(await page.locator('#inspector .effect').count() >= 3);
    await page.locator('.strip-name').last().click();
    assert.equal(await page.locator('#inspector .effect').count(), 0);
    await page.locator('#shelf .switch button').last().click();
    await item('eq-parametric').click();
    await page.locator('#inspector .eq').waitFor();
    await page.locator('.loudness button').first().click();
    await page.waitForFunction(() => /LUFS/.test(document.querySelector('.lufs').textContent), null, { timeout: 30_000 });
    await page.keyboard.press('Home'); await page.keyboard.press('Space');
    await page.waitForFunction(() => [...document.querySelectorAll('.strip .meter i')].some(x => /scaleY\(0\.[0-8]/.test(x.style.transform)));
    await page.keyboard.press('k');
    if (OUT) await page.screenshot({ path: `${OUT}/som.png` });
    await undo(); await undo();
  });
  await step('área de cor: rodas, tons e curvas na mesa', async () => {
    await ed.clip('main', 1).click(); await ed.seek(5); await space('color');
    assert.equal(await page.locator('#desk .disc').count(), 4);
    await ed.slider('Saturação', -1);
    const [r, g, b] = await ed.pixel(0.5, 0.5);
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) < 12, `cinza esperado, veio ${[r, g, b]}`);
    await undo();
  });
  await step('plugin aberto entra na biblioteca; plugin com defeito é recusado', async () => {
    await space('edit');
    writeFileSync(join(folder, 'Vermelho.fs'), '/*{"ISFVSN":"2","INPUTS":[{"NAME":"inputImage","TYPE":"image"},{"NAME":"level","TYPE":"float","DEFAULT":1.0,"MIN":0.0,"MAX":1.0}]}*/\nvoid main(){ gl_FragColor = mix(IMG_THIS_PIXEL(inputImage), vec4(1.0,0.0,0.0,1.0), level); }');
    writeFileSync(join(folder, 'ruim.fs'), '/*{"ISFVSN":"2","INPUTS":[]}*/\nvoid main(){ gl_FragColor = nada; }');
    await page.setInputFiles('#file', join(folder, 'Vermelho.fs')); await toast('Plugin instalado');
    await page.setInputFiles('#file', join(folder, 'ruim.fs')); await toast('Não foi possível abrir ruim.fs');
    await shelf('effects'); await page.fill('#shelf [type=search]', 'Vermelho');
    await page.locator('#shelf [data-item*=ermelho]').first().click();
    await nearSoon(() => ed.pixel(0.5, 0.5), [255, 0, 0], 4, 'plugin');
    await page.waitForTimeout(700); await page.reload(); await page.waitForSelector('.clip'); await ed.seek(5);
    await nearSoon(() => ed.pixel(0.5, 0.5), [255, 0, 0], 4, 'plugin depois de reabrir');
    await ed.clip('main', 1).click(); await undo();
  });
  await step('cena 3D com texto próprio, exportada como na tela', async () => {
    await space('scene'); await item('title-cartoon').or(page.locator('#shelf [data-item^=title-]').first()).first().click();
    await page.locator('#inspector textarea').first().fill('OLÁ');
    await page.waitForFunction(() => document.querySelectorAll('.clip.scene').length === 1);
    await page.waitForTimeout(1200);
    assert.ok(await lit() > 12, 'a cena deveria aparecer');
    if (OUT) await page.screenshot({ path: `${OUT}/cena.png` });
    await ed.stubSavePicker();
    const file = join(folder, 'cena.webm');
    writeFileSync(file, await ed.export({ format: 'webm-vp9', size: 360, rate: 30 }, 'webm'));
    assert.ok(inspect(file).packets > 100);
    const at = Number(await page.$eval('.clip.scene', e => parseFloat(e.style.left))) / await ed.zoom() + 2.5;
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(at), '-i', file, '-frames:v', '1', '-vf', 'scale=64:36', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']), shades = new Set();
    for (let i = 0; i < raw.length; i += 3) shades.add(raw[i] >> 4 << 8 | raw[i + 1] >> 4 << 4 | raw[i + 2] >> 4);
    assert.ok(shades.size > 12, `cena vazia no arquivo: ${shades.size} cores`);
    await undo(); await undo();
  });
  await step('gráfico, forma 4D e camada de ajuste pronta', async () => {
    await space('edit'); const before = (await page.locator('.clip').count());
    await page.click('[data-shelf=graphics]'); await item('graphic-slant').click();
    await page.waitForFunction(n => document.querySelectorAll('.clip').length === n + 1, before);
    assert.match(await page.locator('#inspector').innerText(), /Gráfico/);
    await page.click('[data-shelf=scenes]'); await item('hyper-title').click();
    await page.waitForFunction(() => document.querySelectorAll('.clip.scene').length === 1);
    await page.waitForTimeout(1200);
    assert.ok(await lit() > 5, 'o hipercubo deveria aparecer');
    await page.keyboard.press('Shift+L'); await page.click('dialog [data-tab=adjust]');
    await page.locator('dialog [data-item]').first().click();
    await page.waitForSelector('dialog', { state: 'detached' });
    assert.equal(await page.locator('.clip').count(), before + 3);
    await undo(); await undo(); await undo();
    assert.equal(await page.locator('.clip').count(), before);
  });
  await step('agentes: entendem o pedido, mostram o plano e um desfazer volta tudo', async () => {
    await space('agents');
    const before = await ed.clips();
    await page.fill('.agents textarea', 'corta os silêncios e deixa em preto e branco');
    await page.getByRole('button', { name: 'Montar plano' }).click();
    await page.locator('.proposal').nth(1).waitFor({ timeout: 30_000 });
    if (OUT) await page.screenshot({ path: `${OUT}/agentes.png` });
    assert.deepEqual(await ed.clips(), before, 'nada muda antes do sim');
    await page.getByRole('button', { name: 'Aplicar o que está marcado' }).click();
    assert.ok((await ed.clips('main')).length > before.length);
    await undo();
    assert.deepEqual(await ed.clips(), before);
  });
  await step('modelo montado com as mídias da pessoa', async () => {
    await space('edit'); await shelf('templates'); await item('short-cuts').or(page.locator('#shelf [data-item]').first()).first().click();
    await page.getByRole('button', { name: 'Usar este modelo' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.lane.main .clip').length >= 4, null, { timeout: 30_000 });
    assert.ok(await page.locator('.lane.audio .clip').count() >= 1, 'a música do modelo deveria entrar');
    await undo();
  });
  await step('abre ProRes de câmera e recusa RAW fechado explicando', async () => {
    const mov = join(folder, 'camera.mov');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x00c040:s=320x180:r=25:d=1', '-f', 'lavfi', '-i', 'sine=d=1', '-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le', '-c:a', 'pcm_s24le', mov]);
    writeFileSync(join(folder, 'A001.R3D'), Buffer.concat([Buffer.from([0, 0, 1, 0]), Buffer.from('RED2'), Buffer.alloc(4096)]));
    await shelf('media');
    await page.setInputFiles('#file', join(folder, 'A001.R3D')); await toast('RAW');
    await page.setInputFiles('#file', mov);
    await page.waitForFunction(() => [...document.querySelectorAll('.card')].some(c => c.textContent.includes('camera.mov') && !c.querySelector('progress')), null, { timeout: 40_000 });
    await ed.card('camera.mov').click();
    const left = (await ed.clips('main')).at(-1).left / await ed.zoom();
    await ed.seek(left + 0.5);
    await nearSoon(() => ed.pixel(0.5, 0.5), [0, 192, 64], 14, 'verde da câmera');
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} catch (e) {
  if (OUT) await page.screenshot({ path: `${OUT}/falha.png` });
  console.error(e.message, ed.problems);
  process.exitCode = 1;
} finally { await browser.close(); await server.close(); }
