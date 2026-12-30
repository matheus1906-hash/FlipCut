// A bancada 3D pela tela: teclado, seleção, malha, modificadores, física, keyframes e câmera.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, SOFTWARE_GPU, editor, step } from './harness.mjs';

const OUT = process.env.E2E_OUT, PORT = Number(process.env.PORT ?? 4197);
const server = await preview({ root: ROOT, preview: { port: PORT, strictPort: true, headers: { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' } } });
const browser = await chromium.launch({ args: SOFTWARE_GPU });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', acceptDownloads: true });
const ed = editor(page), shot = name => OUT && page.screenshot({ path: `${OUT}/bancada-${name}.png` });
const field = name => page.locator('#workshop .props .field').filter({ has: page.locator(`span[title="${name}"]`) });
const value = name => field(name).locator('output').innerText();
const keys = async (...list) => { for (const k of list) await page.keyboard.press(k); };
const part = name => page.locator('#workshop .parts').getByRole('tab', { name }).click();
const count = async () => (await page.locator('#workshop .props > p').nth(1).innerText()).match(/\d+/g).map(Number);
const canvas = page.locator('.view3d canvas');

try {
  await page.goto(`http://localhost:${PORT}/`);
  await page.click('[data-space-id=scene]');
  await page.locator('#shelf [type=search]').fill('Mola saltitante');
  await page.locator('#shelf [data-item="shape-spring"]').click();
  await page.waitForSelector('.clip.scene');
  await step('abre a bancada e adiciona objetos', async () => {
    await page.getByRole('button', { name: 'Abrir a bancada 3D' }).click();
    await page.waitForSelector('#workshop .solid', { timeout: 60_000 });
    const before = await page.locator('#workshop .solid').count();
    await page.locator('#workshop .bar select').first().selectOption('mesh');
    assert.equal(await page.locator('#workshop .solid').count(), before + 1);
    await keys('Alt+h');
  });
  await step('mover, girar e escalar com medida digitada; cancelar volta', async () => {
    await canvas.hover({ timeout: 60_000 }); // o primeiro desenho, sem placa de vídeo, pode demorar
    await keys('g', 'x', '2', 'Enter');
    assert.equal(await value('Horizontal'), '2.00');
    await keys('g', 'y', '-', '1', '.', '5', 'Enter');
    assert.equal(await value('Vertical'), '-1.50');
    await keys('r', 'z', '4', '5', 'Enter');
    assert.equal(await value('Inclinação'), '45°');
    await keys('s', 'y', '2', 'Escape');
    assert.equal(await value('Altura'), '1.00');
    await keys('Alt+r', 'Alt+g');
    assert.equal(await value('Horizontal'), '0.00');
    await keys('Control+z');
    assert.equal(await value('Horizontal'), '2.00');
    await keys('Control+y');
  });
  await step('malha: puxar, encolher, cortar em anel, dividir e desfazer', async () => {
    await keys('Tab', 'a');
    assert.deepEqual(await count(), [8, 6]);
    await keys('a', '3');
    await page.locator('#workshop .bar select').nth(1).selectOption('front');
    const box = await canvas.boundingBox();
    await keys('.');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await keys('e', 'z', '1', 'Enter');
    assert.deepEqual(await count(), [12, 10]);
    await keys('i');
    assert.deepEqual(await count(), [16, 14]);
    await keys('d');
    assert.equal((await count())[1], 56);
    await keys('Control+z', 'Control+z');
    assert.deepEqual(await count(), [12, 10]);
    await page.locator('#workshop .bar select').nth(1).selectOption('free');
    await shot('malha');
    await keys('Tab');
    assert.equal(await page.locator('#workshop .ops').count(), 0);
  });
  await step('modificadores na pilha, com ordem e keyframe', async () => {
    await part('Modificadores');
    for (const m of ['subdivide', 'twist']) await page.locator('#workshop .props > select').selectOption(m);
    assert.equal(await page.locator('.stack-item').count(), 2);
    await page.locator('.stack-item').nth(1).locator('button.key').first().click();
    assert.equal(await page.locator('.moments .moment').count(), 1);
    await page.locator('.stack-item').nth(1).getByRole('button', { name: 'Aplicar antes' }).click();
    assert.match(await page.locator('.stack-item').first().innerText(), /Torcer/);
    await part('Material');
    await page.locator('#workshop .props select').first().selectOption('own');
    await page.locator('#workshop .props select').nth(1).selectOption('marble');
    await shot('material');
  });
  await step('animação: gravar, andar no tempo e gravar de novo', async () => {
    await part('Objeto');
    await canvas.hover();
    await keys('i');
    const line = await page.locator('.moments .line').boundingBox();
    await page.mouse.click(line.x + line.width * 0.8, line.y + 24);
    await canvas.hover();
    await keys('g', 'x', '3', 'Enter');
    assert.equal(await value('Horizontal'), '3.00');
    await page.mouse.click(line.x + line.width * 0.4, line.y + 24);
    const middle = Number(await value('Horizontal'));
    assert.ok(middle > 0.8 && middle < 2.2, `meio do caminho: ${middle}`);
  });
  await step('física cai, luz entra e a câmera do vídeo olha da vista', async () => {
    await part('Física');
    await page.locator('#workshop .props select').first().selectOption('solid');
    await page.waitForTimeout(600);
    await page.locator('#workshop .bar select').first().selectOption('lamp');
    await page.getByRole('button', { name: 'Usar esta vista na câmera' }).click();
    await page.locator('#workshop .bar select').nth(1).selectOption('camera');
    await page.waitForTimeout(400);
    await shot('camera');
  });
  await step('caminho: cria e apaga pontos, sem operações de face', async () => {
    await page.locator('#workshop .bar select').nth(1).selectOption('free');
    await page.locator('#workshop .bar select').first().selectOption('path');
    await canvas.hover();
    await keys('Tab');
    const points = async () => Number((await page.locator('#workshop .props > p').nth(1).innerText()).match(/\d+/)[0]), before = await points();
    assert.equal(await page.locator('#workshop .ops button').count(), 3);
    await keys('Control+b', 'd', 'p');
    assert.equal(await points(), before);
    await keys('e', 'y', '1', 'Enter');
    assert.equal(await points(), before + 1);
    await keys('x');
    assert.equal(await points(), before);
    await keys('Tab');
  });
  await step('exporta GLB válido', async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar GLB' }).click()]);
    const bytes = readFileSync(await file.path());
    assert.equal(bytes.toString('latin1', 0, 4), 'glTF');
    assert.ok(bytes.length > 5000);
  });
  await step('fecha e a cena continua na prévia', async () => {
    await page.getByRole('button', { name: 'Pronto' }).click();
    assert.equal(await page.locator('#workshop').count(), 0);
    await page.waitForTimeout(800);
    await shot('fim');
    assert.equal(await page.locator('.clip.scene').count(), 1);
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} catch (e) {
  if (OUT) await page.screenshot({ path: `${OUT}/falha-bancada.png` });
  console.error(e.message, ed.problems);
  process.exitCode = 1;
} finally { await browser.close(); await server.close(); }
