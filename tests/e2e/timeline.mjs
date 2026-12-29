// Linha do tempo com o mouse: animações esticadas no próprio desenho e seleção por retângulo.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, inspect, nearSoon, step } from './harness.mjs';

const OUT = process.env.E2E_OUT;
const server = await preview({ root: ROOT, preview: { port: 4191, strictPort: true } });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' });
const ed = editor(page);
const shot = name => OUT && page.screenshot({ path: `${OUT}/${name}.png` });
const drag = async (from, to, { modifier, hold } = {}) => {
  if (modifier) await page.keyboard.down(modifier);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(from.x + (to.x - from.x) * i / 6, from.y + (to.y - from.y) * i / 6);
  if (hold) await hold();
  await page.mouse.up();
  if (modifier) await page.keyboard.up(modifier);
  await page.waitForTimeout(120);
};
const middle = async locator => { const b = await locator.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const by = (p, dx, dy = 0) => ({ x: p.x + dx, y: p.y + dy });
const chosen = () => page.locator('.clip.selected').count();
const width = async selector => (await page.locator(selector).first().boundingBox())?.width ?? 0;

try {
  await page.goto('http://localhost:4191/?memory=32');
  await ed.import('azul.png', 'azul.png');
  for (const i of [0, 1]) await page.locator('.card').nth(i).click();

  await step('a entrada nasce arrastando a alça do canto e desfaz num passo só', async () => {
    const grip = page.locator('.lane.main .clip').first().locator('[data-fade=in]');
    const from = await middle(grip);
    await drag(from, by(from, 90), { hold: async () => { assert.match(await page.textContent('.grip-time'), /s$/); await shot('entrada'); } });
    const w = await width('.fade.in');
    assert.ok(w > 70 && w < 110, `entrada com ${w} px`);
    await ed.seek(0);
    await nearSoon(() => ed.pixel(0.5, 0.5), [0, 0, 0], 60, 'começa escuro');
    await page.keyboard.press('Control+z');
    assert.equal(await page.locator('.fade.in').count(), 0);
  });
  await step('a transição estica e encolhe no próprio desenho', async () => {
    await page.locator('.lane.main .clip').nth(1).click({ position: { x: 60, y: 30 } });
    await page.locator('.cut').first().click();
    await page.locator('dialog [data-item]').first().click();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    const before = await width('.fade.cross');
    const grip = page.locator('[data-fade=cross]'), from = await middle(grip);
    await drag(from, by(from, 70));
    const longer = await width('.fade.cross');
    assert.ok(longer > before + 50, `${before} → ${longer}`);
    await shot('transicao');
    const at = await middle(grip);
    await drag(at, by(at, -50));
    assert.ok(await width('.fade.cross') < longer - 30);
  });
  await step('botão direito muda o ritmo e tira', async () => {
    const line = () => page.locator('.fade.cross polyline').getAttribute('points');
    const before = await line();
    await page.locator('[data-fade=cross]').click({ button: 'right' });
    await shot('ritmo');
    await page.locator('.fade-menu').getByRole('button', { name: 'Rápido no começo' }).click();
    assert.notEqual(await line(), before);
    await page.locator('[data-fade=cross]').click({ button: 'right' });
    await page.locator('.fade-menu').getByRole('button', { name: 'Tirar' }).click();
    assert.equal(await page.locator('.fade.cross').count(), 0);
  });
  await step('retângulo a partir da área vazia abaixo das trilhas seleciona os clipes', async () => {
    const area = await page.locator('#scroll').boundingBox(), clip = await page.locator('.lane.main .clip').first().boundingBox();
    const lanes = await page.$$eval('.lane', els => Math.max(...els.map(e => e.getBoundingClientRect().bottom)));
    const start = { x: clip.x + 20, y: Math.min(area.y + area.height - 14, lanes + 30) };
    assert.ok(start.y > lanes, 'precisa haver área vazia');
    const second = await middle(page.locator('.lane.main .clip').nth(1));
    await drag(start, second, { hold: () => shot('retangulo') });
    assert.equal(await chosen(), 2);
    assert.equal(await page.locator('#marquee').count(), 0);
  });
  await step('Ctrl com clique tira do grupo; o grupo é apagado e volta junto', async () => {
    await page.locator('.lane.main .clip').nth(1).click({ position: { x: 60, y: 30 }, modifiers: ['Control'] });
    assert.equal(await chosen(), 1);
    await page.keyboard.press('Control+a');
    assert.equal(await chosen(), 2);
    await page.keyboard.press('Delete');
    assert.equal(await page.locator('.clip').count(), 0);
    await page.keyboard.press('Control+z');
    assert.equal(await page.locator('.clip').count(), 2);
  });
  await step('clique em área vazia limpa a seleção e leva o cursor', async () => {
    await page.keyboard.press('Control+a');
    const lane = await page.locator('.lane:not(.main)').first().boundingBox();
    await page.mouse.click(lane.x + 200, lane.y + 20);
    assert.equal(await chosen(), 0);
    await page.waitForFunction(() => document.querySelector('#corner').textContent !== '00:00:00:00');
  });
  await step('quadrinhos mostram a cena e só o trecho selecionado é exportado', async () => {
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await ed.import('pronto.webm', 'verde.webm');
    for (const name of ['pronto.webm', 'verde.webm']) await ed.card(name).click();
    await page.waitForFunction(() => { // o meio de cada tira já tem imagem
      const strips = [...document.querySelectorAll('.lane.main .clip-frames')];
      return strips.length === 2 && strips.every(s => s.width > 1 && s.getContext('2d').getImageData(s.width >> 1, s.height >> 1, 1, 1).data[3] === 255);
    });
    await page.locator('.lane.main .clip').nth(1).click({ position: { x: 40, y: 30 } });
    await ed.stubSavePicker();
    const file = join(await mkdtemp(join(tmpdir(), 'flipcut-')), 'trecho.webm');
    await writeFile(file, await ed.export({ format: 'webm-vp8', size: 144, rate: 24, part: 1 }, 'webm'));
    const got = inspect(file);
    assert.equal(got.packets, 48);
    assert.ok(Math.abs(got.duration - 2) < 0.1, `duração ${got.duration}`);
    const [r, g, b] = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
    assert.ok(g > r + 30 && g > b + 30, `o primeiro quadro deveria ser verde: ${r},${g},${b}`);
  });
  assert.deepEqual(ed.problems, []);
} finally { await browser.close(); await server.close(); }
