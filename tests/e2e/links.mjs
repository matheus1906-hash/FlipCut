// No programa instalado: usa um arquivo do disco sem copiar, fecha, abre de novo e o arquivo continua lá.
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { editor, fixture, launchApp, skipHome, step } from './harness.mjs';

const dir = mkdtempSync(join(tmpdir(), 'flipcut-elos-')), data = mkdtempSync(join(tmpdir(), 'flipcut-dados-')), file = join(dir, 'azul.png');
copyFileSync(fixture('azul.png'), file);
const open = async () => { const app = await launchApp({ data }), page = await app.firstWindow(); await page.waitForSelector('#home .starts, .lane.main .clip', { timeout: 30_000 }); return { app, page, ed: editor(page) }; };
const kept = page => page.evaluate(() => new Promise(ok => { const r = indexedDB.open('flipcut-2'); r.onsuccess = () => { const q = r.result.transaction('files').objectStore('files').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result.map(v => 'link' in v ? 'original' : 'cópia')); }; }; }));

let { app, page, ed } = await open();
try {
  await step('arrasta um arquivo do disco e guarda só o caminho', async () => {
    await page.evaluate(() => localStorage.setItem('flipcut-sem-copiar', '1'));
    await skipHome(page);
    const cdp = await page.context().newCDPSession(page), drop = { x: 500, y: 300, data: { items: [], files: [file], dragOperationsMask: 1 } };
    for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, ...drop });
    await ed.card('azul.png').waitFor(); await ed.card('azul.png').click();
    await page.waitForSelector('.lane.main .clip');
    assert.deepEqual(await kept(page), ['original']);
    await page.waitForTimeout(700); await page.waitForFunction(() => document.querySelector('#saved').textContent === 'Salvo');
  });
  await step('depois de fechar e abrir, o arquivo é lido de onde está', async () => {
    await app.close();
    ({ app, page, ed } = await open());
    await page.waitForSelector('#cmd-play');
    await page.waitForSelector('.lane.main .clip');
    if (await page.locator('[data-find-lost]').count()) { console.log('  (o sistema pediu a permissão de novo)'); await page.click('[data-find-lost]'); }
    await page.waitForSelector('.card.missing', { state: 'detached' });
    await page.waitForFunction(() => document.querySelector('.card') && !document.querySelector('[data-find-lost]'));
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} finally { await app.close(); }
