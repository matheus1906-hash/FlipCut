// Resultados digitados ou de CSV, e plugins de edição com permissão, plano e desfazer.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, step } from './harness.mjs';

const OUT = process.env.E2E_OUT, server = await preview({ root: ROOT, preview: { port: 4197, strictPort: true } }), browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'pt-BR' }), page = await context.newPage(), ed = editor(page), shot = async name => OUT && page.screenshot({ path: `${OUT}/${name}.png` });
const outside = []; context.on('request', r => { if (!/^(blob:|data:)/.test(r.url()) && new URL(r.url()).host !== 'localhost:4197') outside.push(r.url()); });
const command = async name => { await page.keyboard.press('Control+k'); await page.keyboard.type(name); await page.keyboard.press('Enter'); };
const file = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
const cell = (row, key) => page.locator('[data-row]').nth(row).locator(`[data-result=${key}]`), verdicts = () => page.$$eval('[data-metric]', els => els.map(e => `${e.dataset.metric} ${e.dataset.verdict}`));
const plugin = (name, permissions, code) => file(`${name}.flipcutplugin`, `/*${JSON.stringify({ flipcut: 1, id: name, name, version: '1', author: 'Alguém', permissions })}*/\n${code}`);

try {
  await page.goto('http://localhost:4197/?memory=32'); await page.waitForSelector('#cmd-play');
  await step('traz o CSV do YouTube Studio e compara A com B', async () => {
    await command('Resultados dos vídeos'); await page.waitForSelector('#results');
    const csv = rows => file('Tabela.csv', `Conteúdo,Título do vídeo,Visualizações,Inscritos,Porcentagem visualizada média (%),Comentários adicionados\nTotal,,1,1,1,1\n${rows}`);
    await page.setInputFiles('#results input[type=file]', csv('a,Bella e a caixa - A,8200,31,"81,4",96\nb,Bella e a caixa - B,7900,27,"63,0",41\nc,Quebrado,muitos,1,1,1'));
    await page.waitForFunction(() => document.querySelectorAll('[data-metric]').length === 3);
    assert.deepEqual(await verdicts(), ['retention A', 'comments A', 'subscribers close']); await shot('resultados');
    // Trazer de novo atualiza, sem repetir.
    await page.setInputFiles('#results input[type=file]', csv('a,Bella e a caixa - A,300,31,"81,4",96'));
    await page.waitForFunction(() => document.querySelector('[data-metric]')?.dataset.verdict === 'few'); assert.equal(await page.locator('[data-row]').count(), 2);
    await page.click('[data-undo-results]'); assert.deepEqual(await verdicts(), ['retention A', 'comments A', 'subscribers close']);
  });
  await step('digita à mão, recusa letra no lugar de número e guarda', async () => {
    await page.click('[data-add-result]'); await cell(2, 'name').fill('Caneca'); await cell(2, 'views').fill('mil'); await cell(2, 'views').press('Tab');
    assert.equal(await cell(2, 'views').inputValue(), '0'); await cell(2, 'views').fill('1.500'); await cell(2, 'views').press('Tab'); assert.equal(await cell(2, 'views').inputValue(), '1500');
    const [got] = await Promise.all([page.waitForEvent('download'), page.click('[data-export-results]')]); assert.match(await readFile(await got.path(), 'utf8'), /Caneca,,,1500/);
    await page.locator('#results .buttons button').last().click(); await page.waitForTimeout(300);
    await command('Resultados dos vídeos'); await page.waitForFunction(() => document.querySelectorAll('[data-row]').length === 3); await page.locator('#results .buttons button').last().click();
  });
  const use = async (id, options = {}) => { await command('Plugins'); await page.click(`[data-tool="${id}"] [data-use-tool]`); for (const [k, v] of Object.entries(options)) await page.fill(`[data-option=${k}]`, v); await page.click('[data-see-plan]'); };
  await ed.import('pronto.webm'); for (let i = 0; i < 2; i++) await ed.card('pronto.webm').click();
  await page.waitForFunction(() => document.querySelectorAll('.lane.main .clip').length === 2);
  await step('instala um exemplo: permissão, plano, aplicar e desfazer', async () => {
    await command('Plugins'); await page.click('[data-example="flipcut.zoom-alternado"] button');
    assert.equal(await page.locator('#tool [data-permissions] li').count(), 1); await shot('plugin-permissao'); await page.click('[data-accept-tool]');
    await page.waitForSelector('[data-tool="flipcut.zoom-alternado"]'); await page.keyboard.press('Escape');
    await use('flipcut.zoom-alternado', { zoom: '30' });
    await page.waitForSelector('[data-change=look]'); await shot('plugin-plano');
    await page.click('[data-apply-plan]'); await page.waitForFunction(() => !document.querySelector('#tool'));
    await ed.clip('main', 1).click(); assert.match(await page.locator('#inspector').innerText(), /130%/);
    await page.keyboard.press('Control+z'); await ed.clip('main', 1).click(); assert.doesNotMatch(await page.locator('#inspector').innerText(), /130%/);
  });
  await step('plugin que mente, trava ou tenta sair é barrado, e o projeto não muda', async () => {
    const bad = { mentiroso: 'function run(p) { p.tracks.find(t => t.kind === "main").clips.pop(); return p; }', trava: 'function run() { for (;;); }', rede: 'function run(p) { return fetch("https://example.com/?" + JSON.stringify(p)); }' };
    const count = await page.locator('.lane.main .clip').count();
    for (const [name, code] of Object.entries(bad)) {
      await page.setInputFiles('#file', plugin(name, ['markers'], code)); await page.click('[data-accept-tool]'); await page.waitForFunction(() => !document.querySelector('#tool'));
      await use(name); const why = await page.waitForSelector('[data-tool-error]', { timeout: 20_000 }).then(e => e.textContent()); assert.match(why, { mentiroso: /sem permissão/, trava: /demorou/, rede: /fetch/ }[name]);
      if (name === 'mentiroso') await shot('plugin-recusado');
      assert.ok(await page.locator('[data-apply-plan]').isHidden()); await page.keyboard.press('Escape');
    }
    assert.equal(await page.locator('.lane.main .clip').count(), count); assert.deepEqual(outside, []);
  });
  await step('versão nova que pede mais permissão avisa; cancelar não instala', async () => {
    await page.setInputFiles('#file', plugin('mentiroso', ['markers', 'timeline'], 'function run(p) { return p; }')); await page.waitForSelector('#tool [role=alert]'); await page.keyboard.press('Escape');
    await use('mentiroso'); await page.waitForSelector('[data-tool-error]'); await page.keyboard.press('Escape');
  });
  await step('os plugins continuam lá depois de reabrir', async () => {
    await page.waitForTimeout(1500); await page.reload(); await page.waitForSelector('#cmd-play, [data-start]'); await page.waitForTimeout(1500);
    const kept = await page.evaluate(() => new Promise((ok, no) => { const q = indexedDB.open('flipcut-2'); q.onerror = no; q.onsuccess = () => { const g = q.result.transaction('state').objectStore('state').get('tools'); g.onsuccess = () => ok(g.result.length); g.onerror = no; }; })); assert.equal(kept, 4);
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} catch (e) { await shot('resultados-falha')?.catch(() => {}); throw e; } finally { await browser.close(); await server.close(); }
