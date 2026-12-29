import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, nearSoon, step } from './harness.mjs';

const OUT = process.env.E2E_OUT;
const server = await preview({ root: ROOT, preview: { port: 4180, strictPort: true } });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' });
const ed = editor(page);
const wait = ms => page.waitForTimeout(ms);

try {
  await page.goto('http://localhost:4180/');
  await step('importa mídias e recusa arquivo inválido', async () => {
    await ed.import('fala.webm', 'verde.webm', 'azul.png', 'musica.mp3', 'inverter.cube', 'ruim.mp4');
    await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('ruim.mp4'));
  });
  await step('remove silêncios e desfaz', async () => {
    await ed.card('fala.webm').click();
    await page.locator('#cmd-silence:not([disabled])').click();
    const pieces = await ed.clips('main');
    assert.equal(pieces.length, 2);
    assert.ok(pieces[1].left + pieces[1].width < 150, 'o vídeo deve encurtar');
    await page.keyboard.press('Control+z');
    assert.equal((await ed.clips('main')).length, 1);
  });
  await step('corta, vira para o lado B e volta', async () => {
    await ed.seek(2);
    await page.keyboard.press('s');
    assert.equal((await ed.clips('main')).length, 2);
    await page.keyboard.press('f');
    await page.selectOption('#inspector select', { label: 'azul.png' });
    await wait(400);
    await nearSoon(() => ed.pixel(0.5, 0.5), [0, 0, 255], 4, 'lado B');
    assert.equal((await ed.clips('main'))[1].side, 'B');
    await page.keyboard.press('f');
    await wait(400);
    assert.notDeepEqual(await ed.pixel(0.5, 0.5), [0, 0, 255]);
    await page.keyboard.press('f');
  });
  await step('fundo desfocado preenche as laterais', async () => {
    await nearSoon(() => ed.pixel(0.05, 0.5), [0, 0, 0], 2, 'antes');
    await page.getByText('Preencher o fundo').click();
    await wait(200);
    await nearSoon(() => ed.pixel(0.05, 0.5), [0, 0, 255], 8, 'depois');
  });
  await step('LUT inverte as cores e volta ao desfazer', async () => {
    await ed.card('inverter.cube').click();
    await wait(200);
    await nearSoon(() => ed.pixel(0.5, 0.5), [255, 255, 0], 4, 'LUT');
    await page.keyboard.press('Control+z');
    await wait(200);
    await nearSoon(() => ed.pixel(0.5, 0.5), [0, 0, 255], 4, 'sem LUT');
  });
  await step('roda de cor e scopes', async () => {
    await page.getByRole('tab', { name: 'Cor' }).click();
    await page.locator('.disc').nth(0).scrollIntoViewIfNeeded();
    const box = await page.locator('.disc').nth(0).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 2, { steps: 4 });
    await page.mouse.up();
    await wait(200);
    const [r] = await ed.pixel(0.5, 0.5);
    assert.ok(r > 40, `vermelho deveria subir nas sombras, veio ${r}`);
    const lit = await page.$eval('.scope', c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(v => v > 100));
    assert.ok(lit, 'scope vazio');
    if (OUT) await page.screenshot({ path: `${OUT}/cor.png` });
    await page.getByRole('button', { name: 'Zerar cor' }).click();
  });
  await step('chroma key revela a trilha de baixo', async () => {
    const box = await page.locator('.lane.video').first().boundingBox();
    await ed.card('verde.webm').dragTo(page.locator('.lane.video').first(), { targetPosition: { x: 105, y: box.height / 2 } });
    await ed.seek(2.5);
    await nearSoon(() => ed.pixel(0.2, 0.2), [0, 177, 64], 25, 'verde');
    await page.getByRole('tab', { name: 'Imagem' }).click();
    await page.getByText('Remover fundo', { exact: true }).click();
    await wait(300);
    await nearSoon(() => ed.pixel(0.2, 0.2), [0, 0, 255], 14, 'fundo');
    await nearSoon(() => ed.pixel(0.5, 0.5), [254, 0, 0], 40, 'objeto');
  });
  await step('keyframes animam a posição', async () => {
    const [clip] = await ed.clips('video');
    await ed.seek(clip.left / 50 + 0.1);
    await page.getByRole('button', { name: 'Keyframe: Horizontal' }).click();
    await ed.seek(clip.left / 50 + 1.1);
    await ed.slider('Horizontal', 0.3);
    assert.equal(await page.locator('.keymark').count(), 2);
    await nearSoon(() => ed.pixel(0.8, 0.5), [254, 0, 0], 40, 'objeto no destino');
    await ed.seek(clip.left / 50 + 0.6);
    assert.equal(await page.locator('.field', { hasText: 'Horizontal' }).locator('output').textContent(), '+15');
  });
  await step('transição mistura os dois clipes', async () => {
    await ed.clip('main', 1).click({ position: { x: 60, y: 45 } });
    await page.locator('.pick').click();
    await page.locator('[data-item=dissolve]').click();
    await ed.seek(2.24);
    const c = await ed.pixel(0.05, 0.9);
    assert.ok(c[2] > 60 && c[2] < 235, `mistura esperada, veio ${c}`);
  });
  await step('legendas importadas aparecem', async () => {
    await page.setInputFiles('#file', new URL('../fixtures/legenda.srt', import.meta.url).pathname);
    await page.waitForFunction(() => document.querySelectorAll('.clip.text').length === 2);
  });
  await step('busca de comando funciona sem acento', async () => {
    await page.keyboard.press('Control+k');
    await page.keyboard.type('nova trilha audio');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.lane.audio').count(), 2);
  });
  await step('reproduz em tempo real', async () => {
    await ed.card('musica.mp3').click();
    await page.keyboard.press('Home');
    await page.keyboard.press('Space');
    await wait(1500);
    await page.keyboard.press('k');
    const [, , s] = (await page.textContent('#clock')).split(':').map(Number);
    assert.ok(s >= 1 && s <= 2, `relógio em ${s}s`);
  });
  await ed.seek(1);
  if (OUT) await page.screenshot({ path: `${OUT}/tela.png` });
  await step('sobrevive a recarregar a página', async () => {
    // Ao abrir, a linha do tempo mostra o projeto inteiro: compara em segundos, não em pixels.
    const seconds = async () => { const zoom = await ed.zoom(); return (await ed.clips()).map(c => ({ ...c, left: (c.left / zoom).toFixed(1), width: ((c.width + 2) / zoom).toFixed(1) })); };
    const before = await seconds();
    await wait(600);
    await page.reload();
    await page.waitForSelector('.clip');
    assert.deepEqual(await seconds(), before);
  });
  await step('exporta direto para o disco', async () => {
    await ed.stubSavePicker();
    const bytes = await ed.export({ format: 'webm-vp9', size: 720 }, 'webm');
    assert.ok(bytes.length > 20_000, `arquivo com ${bytes.length} bytes`);
    if (OUT) await writeFile(`${OUT}/video.webm`, bytes);
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} catch (e) {
  if (OUT) await page.screenshot({ path: `${OUT}/falha.png` });
  console.error(e.message, ed.problems);
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}
