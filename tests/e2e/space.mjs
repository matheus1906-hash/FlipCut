// Espaço usado, versões anteriores, recuperação após queda, mídia sem cópia que muda de lugar e cópia de segurança.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, fixture, step } from './harness.mjs';

// Perfil de verdade, como o do programa: em janela anônima, o Chromium 1243 cai ao ler do IndexedDB um arquivo ligado ao disco.
const OUT = process.env.E2E_OUT, URL = 'http://localhost:4198/?memory=32';
const server = await preview({ root: ROOT, preview: { port: 4198, strictPort: true } }), context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'flipcut-perfil-')), { viewport: { width: 1440, height: 900 }, locale: 'pt-BR' });
let page = await context.newPage(), ed = editor(page, { home: true });
const problems = [], shot = async name => OUT && page.screenshot({ path: `${OUT}/${name}.png` });
const toast = text => page.waitForFunction(t => document.querySelector('#toast').textContent.includes(t), text);
const saved = () => page.waitForFunction(() => document.querySelector('#saved').textContent === 'Salvo');
const command = async name => { await page.keyboard.press('Control+k'); await page.keyboard.type(name); await page.keyboard.press('Enter'); };
const close = id => page.locator(`#${id} .buttons button`).last().click();
const count = store => page.evaluate(s => new Promise(ok => { const r = indexedDB.open('flipcut-2'); r.onsuccess = () => { const q = r.result.transaction(s).objectStore(s).getAllKeys(); q.onsuccess = () => { r.result.close(); ok(q.result.length); }; }; }), store);
/** O seletor do sistema não abre num teste: uma pasta particular do navegador faz o papel do disco. */
const disk = () => page.evaluate(() => {
  const root = navigator.storage.getDirectory();
  window.showDirectoryPicker = async () => (await root).getDirectoryHandle('disco', { create: true });
  window.showOpenFilePicker = async () => { const d = await (await root).getDirectoryHandle('disco', { create: true }); return [await d.getFileHandle('praia.png')]; };
});

try {
  await page.goto(URL);
  await step('cria um projeto e guarda uma versão antes de cada mudança grande', async () => {
    await page.click('[data-format="9:16"]');
    await ed.import('azul.png'); await ed.card('azul.png').click(); await saved();
    await page.fill('#name', 'Praia'); await page.locator('#name').press('Enter'); await saved();
    await page.waitForTimeout(600); await saved();
    assert.ok(await count('versions') >= 1);
    await page.evaluate(() => { const real = Date.now.bind(Date); Date.now = () => real() + 11 * 60_000; });
    await ed.clip('main', 0).click(); await page.keyboard.press('Delete');
    await page.waitForFunction(() => !document.querySelector('.lane.main .clip')); await page.waitForTimeout(600); await saved();
    assert.ok(await count('versions') >= 2);
  });
  await step('volta a uma versão com o clipe, e o estado de agora também fica guardado', async () => {
    await command('Versões anteriores');
    await page.waitForSelector('#versions [data-version]'); await shot('versoes');
    await page.locator('#versions [data-restore]').first().click();
    await page.waitForSelector('#versions', { state: 'detached' });
    await page.waitForSelector('.lane.main .clip');
    await command('Versões anteriores');
    await page.waitForSelector('#versions [data-version=restore]');
    await close('versions');
  });
  await step('o programa cai no meio da edição e tudo volta', async () => {
    await saved(); await page.waitForTimeout(500);
    problems.push(...ed.problems);
    const cdp = await context.newCDPSession(page), crashed = page.waitForEvent('crash');
    void cdp.send('Page.crash').catch(() => {});
    await crashed; await page.close();
    page = await context.newPage(); ed = editor(page, { home: true });
    await page.goto(URL);
    await page.waitForSelector('.recovered'); assert.match(await page.textContent('.recovered'), /Praia/); await shot('recuperado');
    await page.click('[data-recover]');
    await page.waitForSelector('#home', { state: 'hidden' }); await page.waitForSelector('.lane.main .clip');
  });
  await step('fechar direito não mostra aviso de queda', async () => {
    await saved(); await page.reload(); await page.waitForSelector('#home article');
    assert.equal(await page.locator('.recovered').count(), 0);
    // Abrir um projeto desta mesma versão do programa não pode parecer uma atualização.
    const reasons = await page.evaluate(() => new Promise(ok => { const r = indexedDB.open('flipcut-2'); r.onsuccess = () => { const q = r.result.transaction('versions').objectStore('versions').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result.map(v => v.reason)); }; }; }));
    assert.ok(!reasons.includes('update'), reasons.join());
  });
  await step('mídia usada sem copiar: some, e é achada em outra pasta com outro nome', async () => {
    await disk();
    const bytes = [...readFileSync(fixture('azul.png'))];
    // Mais de 100 kB, como uma foto de verdade: só assim um arquivo renomeado pode ser reconhecido pelo tamanho.
    await page.evaluate(async data => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('disco', { create: true }), w = await (await d.getFileHandle('praia.png', { create: true })).createWritable(); await w.write(new Uint8Array(data)); await w.write(new Uint8Array(150_000)); await w.close(); }, bytes);
    await page.click('[data-start=space]'); await page.waitForSelector('#space article'); await page.check('[data-originals]'); await close('space');
    await page.click('[data-format="9:16"]'); await page.waitForSelector('#home', { state: 'hidden' });
    const before = await count('files');
    await page.keyboard.press('Control+i'); await ed.card('praia.png').waitFor(); await ed.card('praia.png').click(); await page.waitForSelector('.lane.main .clip'); await page.waitForTimeout(600); await saved();
    assert.equal(await count('files'), before + 1);
    await command('Espaço e segurança'); await page.waitForSelector('#space article');
    assert.match(await page.locator('#space').textContent(), /Usadas de onde estão/); await shot('espaco'); await close('space');
    await page.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('disco'), f = await (await d.getFileHandle('praia.png')).getFile(), data = await f.arrayBuffer(), sub = await d.getDirectoryHandle('viagem', { create: true }), w = await (await sub.getFileHandle('IMG_0001.png', { create: true })).createWritable(); await w.write(data); await w.close(); await d.removeEntry('praia.png'); });
    await page.reload(); await disk(); await page.locator('#home article .open').first().click();
    await page.waitForSelector('[data-find-lost]'); await shot('procurar'); await page.click('[data-find-lost]');
    await toast('religadas'); await page.waitForSelector('.card.missing', { state: 'detached' });
  });
  await step('mídia sem uso só sai depois de confirmar, e a dos projetos fica', async () => {
    await page.evaluate(() => new Promise(ok => { const r = indexedDB.open('flipcut-2'); r.onsuccess = () => { const tx = r.result.transaction('files', 'readwrite'); tx.objectStore('files').put(new Blob([new Uint8Array(3e6)]), 'orfa'); tx.oncomplete = () => { r.result.close(); ok(); }; }; }));
    const before = await count('files');
    await command('Espaço e segurança'); await page.waitForSelector('[data-unused="1"]');
    page.once('dialog', d => void d.accept()); await page.click('[data-space=unused]');
    await page.waitForSelector('[data-unused="0"]');
    assert.equal(await count('files'), before - 1);
  });
  await step('copia todos os projetos e a cópia abre de novo', async () => {
    await page.click('[data-space=backup]'); await toast('Cópia pronta: 2 de 2');
    const data = await page.evaluate(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('disco'); for await (const [name, dir] of d.entries()) if (name.startsWith('FlipCut ')) { const f = await (await dir.getFileHandle('Praia.flipcutpack')).getFile(); return [...new Uint8Array(await f.arrayBuffer())]; } return null; });
    assert.ok(data); const file = join(mkdtempSync(join(tmpdir(), 'flipcut-')), 'Praia.flipcutpack'); writeFileSync(file, Uint8Array.from(data));
    await close('space'); await page.setInputFiles('#file', file);
    await page.waitForFunction(() => document.querySelector('#name').value === 'Praia' && document.querySelector('.lane.main .clip'));
    assert.equal(await page.locator('.card.missing').count(), 0);
  });
  assert.deepEqual([...problems, ...ed.problems], []);
  console.log('Tudo certo.');
} catch (e) { await shot('espaco-falha').catch?.(() => {}); throw e;
} finally { await context.close(); await server.close(); }
