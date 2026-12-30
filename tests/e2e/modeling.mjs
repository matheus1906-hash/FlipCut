// Modelagem fina e curvas de animação na bancada 3D, pela tela.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, SOFTWARE_GPU, editor, step } from './harness.mjs';

const OUT = process.env.E2E_OUT, PORT = Number(process.env.PORT ?? 4194);
const server = await preview({ root: ROOT, preview: { port: PORT, strictPort: true, headers: { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' } } });
const browser = await chromium.launch({ args: SOFTWARE_GPU });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' });
const ed = editor(page), shot = name => OUT && page.screenshot({ path: `${OUT}/modelagem-${name}.png` });
const field = name => page.locator('#workshop .props .field').filter({ has: page.locator(`span[title="${name}"]`) });
const value = name => field(name).locator('output').innerText();
const keys = async (...list) => { for (const k of list) await page.keyboard.press(k); };
const count = async () => (await page.locator('#workshop .props > p').nth(1).innerText()).match(/\d+/g).map(Number);
const canvas = page.locator('.view3d canvas');

try {
  await page.goto(`http://localhost:${PORT}/`);
  await page.click('[data-space-id=scene]');
  await page.locator('#shelf [type=search]').fill('Mola saltitante');
  await page.locator('#shelf [data-item="shape-spring"]').click();
  await page.waitForSelector('.clip.scene');
  await page.getByRole('button', { name: 'Abrir a bancada 3D' }).click();
  await canvas.waitFor({ timeout: 60_000 }); await canvas.hover({ timeout: 60_000 });
  await step('chanfro só na aresta escolhida, faca à vista e atravessando, ponte entre duas faces', async () => {
    const box = await canvas.boundingBox(), middle = [box.x + box.width / 2, box.y + box.height / 2], look = v => page.locator('#workshop .bar select').nth(1).selectOption(v);
    await page.locator('#workshop .bar select').first().selectOption('mesh');
    await canvas.hover(); await keys('Tab');
    assert.deepEqual(await count(), [8, 6]);
    const slash = async (...before) => { await look('front'); await canvas.hover(); await keys('.', 'k', ...before); await page.mouse.click(middle[0] - 300, middle[1]); await page.mouse.move(middle[0], middle[1] + 5, { steps: 3 }); if (!before.length) await shot('faca'); await page.mouse.click(middle[0] + 300, middle[1]); };
    await slash();
    assert.deepEqual(await count(), [10, 7], 'só a face da frente');
    await keys('Control+z'); await slash('z');
    assert.deepEqual(await count(), [12, 10], 'a peça inteira');
    await keys('Control+z', 'k', 'Escape');
    assert.deepEqual(await count(), [8, 6]);
    // As faces da frente e de trás somem e a ponte abre um túnel.
    await keys('3', '.'); await page.mouse.click(middle[0] - 70, middle[1] + 60); await look('back'); await page.keyboard.down('Shift'); await page.mouse.click(middle[0] - 70, middle[1] + 60); await page.keyboard.up('Shift');
    await keys('Shift+e');
    assert.deepEqual(await count(), [8, 8]);
    await keys('Control+z', '3', 'a', 'a'); await look('front'); await page.mouse.click(middle[0] - 70, middle[1] + 60); await keys('Control+b');
    assert.deepEqual(await count(), [12, 10], 'as quatro arestas da face');
    await look('free'); await shot('chanfro');
    await keys('Tab');
  });
  await step('grava dois pontos', async () => {
    const line = await page.locator('.moments .line').boundingBox();
    await page.mouse.click(line.x + 1, line.y + 24); await canvas.hover(); await keys('i');
    await page.mouse.click(line.x + line.width * 0.8, line.y + 24); await canvas.hover(); await keys('g', 'x', '3', 'Enter');
    await page.mouse.click(line.x + line.width * 0.4, line.y + 24);
  });
  await step('curvas: muda o ritmo, o valor e as alças no gráfico', async () => {
    await page.click('[data-graph]');
    await page.locator('.graph .channels button', { hasText: 'Horizontal' }).click();
    const dot = i => page.locator(`.graph circle[data-key="x|${i}"]`), half = async () => { await canvas.hover(); return Number(await value('Horizontal')); }, before = await half();
    await dot(0).click();
    await page.locator('.moments select').selectOption('in');
    assert.ok(await half() < before - 0.5, 'começa devagar: no meio andou menos');
    await dot(0).click(); await page.locator('.moments select').selectOption('curve');
    const arm = await page.locator('.graph rect').nth(0).boundingBox();
    await page.mouse.move(arm.x + 4, arm.y + 4); await page.mouse.down(); await page.mouse.move(arm.x + 4, arm.y - 60, { steps: 6 }); await page.mouse.up();
    assert.ok(await half() > before + 0.2, 'alça para cima: anda antes');
    const at = await dot(1).boundingBox();
    await page.mouse.move(at.x + 5, at.y + 5); await page.mouse.down(); await page.mouse.move(at.x + 5, at.y + 45, { steps: 5 }); await page.mouse.up();
    const lowered = await half();
    await shot('curvas');
    await page.locator('.graph .plot').focus(); await keys('ArrowUp', 'ArrowUp');
    assert.ok(await half() > lowered, 'seta para cima sobe o valor');
    await keys('Control+z', 'Control+z'); assert.equal(await half(), lowered);
    await page.click('[data-graph]'); assert.equal(await page.locator('.graph').count(), 0);
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} catch (e) {
  if (OUT) await page.screenshot({ path: `${OUT}/falha-modelagem.png` });
  console.error(e.message, ed.problems);
  process.exitCode = 1;
} finally { await browser.close(); await server.close(); }
