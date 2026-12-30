// História que vira storyboard, conferência de continuidade e busca dentro das mídias.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, step } from './harness.mjs';

const OUT = process.env.E2E_OUT, server = await preview({ root: ROOT, preview: { port: 4199, strictPort: true } }), browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'pt-BR' }), ed = editor(page), shot = async name => OUT && page.screenshot({ path: `${OUT}/${name}.png` });
const command = async name => { await page.keyboard.press('Control+k'); await page.keyboard.type(name); await page.keyboard.press('Enter'); };

try {
  await page.goto('http://localhost:4199/?memory=32'); await page.waitForSelector('#cmd-play');
  await step('história: preenche, vê o que falta e cria o storyboard', async () => {
    await page.click('[data-space-id=film]'); await page.click('[data-film=story]'); await page.click('[data-add-scene]');
    const fill = async (n, key, value) => { const f = page.locator('.scene-card').nth(n).locator(`[data-story=${key}]`); await f.fill(value); await f.press('Tab'); };
    await fill(0, 'title', 'A caixa'); await fill(0, 'goal', 'Bella procura o barulho'); await fill(0, 'who', 'Bella'); await fill(0, 'line', 'Quem está aí?');
    assert.deepEqual(await page.$$eval('[data-gap]', els => els.map(e => e.dataset.gap)), ['noHook', 'noTurn']);
    await fill(0, 'hook', 'Um barulho no escuro'); await fill(0, 'turn', 'A caixa abre sozinha');
    await page.waitForFunction(() => !document.querySelector('[data-gap]')); await shot('historia');
    await page.click('[data-make-story]'); await page.waitForFunction(() => document.querySelectorAll('[data-shot]').length === 4); await shot('storyboard');
    await page.click('[data-film=story]'); await fill(0, 'title', 'O barulho'); await page.click('[data-make-story]');
    assert.deepEqual(await page.$$eval('[data-shot] header span', els => [...new Set(els.map(e => e.textContent))]), ['1. O barulho']);
    assert.equal(await page.locator('[data-shot]').count(), 4);
  });
  await step('desfaz tudo da história', async () => {
    await page.click('[data-space-id=edit]');
    for (let i = 0; i < 12; i++) await page.keyboard.press('Control+z');
    await page.click('[data-space-id=film]'); await page.click('[data-film=shots]');
    assert.equal(await page.locator('[data-shot]').count(), 0);
    await page.click('[data-space-id=edit]');
  });
  await step('continuidade: aponta a luz que cai, e aceita que foi de propósito', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'flipcut-')), make = (name, filter) => { const out = join(dir, name); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x8fa08a:s=640x360`, '-vf', filter, '-frames:v', '1', out]); return out; };
    const files = [make('dia.png', 'drawbox=40:40:200:280:0x7a5a3a:fill'), make('noite.png', 'drawbox=40:40:200:280:0x7a5a3a:fill,lutrgb=r=val*0.45:g=val*0.45:b=val*0.45'), make('dia2.png', 'drawbox=44:40:200:280:0x7a5a3a:fill')];
    await page.setInputFiles('#file', files); await page.waitForFunction(() => document.querySelectorAll('.card').length === 3);
    for (const n of ['dia.png', 'noite.png', 'dia2.png']) await ed.card(n).click();
    await page.waitForFunction(() => document.querySelectorAll('.lane.main .clip').length === 3);
    await command('Conferir continuidade');
    await page.waitForFunction(() => document.querySelectorAll('.breaks > article').length === 2, null, { timeout: 60_000 }); await shot('continuidade');
    assert.deepEqual(await page.$$eval('.breaks > article', els => els.map(e => e.dataset.break)), ['light', 'light']);
    await page.locator('.breaks > article input').first().click(); await page.waitForSelector('[data-breaks=fine]', { state: 'attached' });
    assert.equal(await page.locator('[data-breaks=fine]').count(), 1); assert.equal(await page.locator('.breaks > article').count(), 1);
    await page.locator('#continuity .buttons button').last().click();
  });
  await step('busca: analisa aqui mesmo, acha o texto da imagem e leva até ele', async () => {
    await ed.import('pronto.webm');
    await page.keyboard.press('Control+f'); await page.waitForSelector('#finder [data-analyze]:not([disabled])');
    await page.click('[data-analyze]');
    await page.waitForFunction(() => document.querySelector('[data-analyze]')?.disabled, null, { timeout: 120_000 });
    await page.fill('#finder > input', 'cena'); await page.waitForSelector('[data-hit=scene]'); await shot('busca');
    await page.fill('#finder > input', 'pronto'); await page.waitForSelector('[data-hit=name]');
    await page.locator('[data-hit=name] [data-hit-place]').click();
    await page.waitForFunction(() => document.querySelectorAll('.lane.main .clip').length === 4);
    // A análise fica guardada: ao abrir de novo não há nada a fazer.
    await page.keyboard.press('Control+f'); await page.waitForFunction(() => document.querySelector('[data-analyze]')?.disabled);
    await page.fill('#finder > input', 'girafa roxa'); await page.waitForFunction(() => document.querySelector('#finder [role=status]').textContent.startsWith('Nada'));
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} catch (e) { await shot('historia-falha')?.catch(() => {}); throw e; } finally { await browser.close(); await server.close(); }
