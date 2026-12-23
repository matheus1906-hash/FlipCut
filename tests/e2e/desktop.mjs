import assert from 'node:assert/strict';
import { editor, launchApp, step } from './harness.mjs';


const app = await launchApp();
try {
  const page = await app.firstWindow();
  const ed = editor(page);
  await page.waitForSelector('#cmd-play');

  await step('a página não alcança o sistema', async () => {
    assert.deepEqual(await page.evaluate(() => [typeof require, typeof process, typeof module]), ['undefined', 'undefined', 'undefined']);
    const prefs = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences());
    assert.equal(prefs.sandbox, true);
    assert.equal(prefs.contextIsolation, true);
    assert.equal(prefs.nodeIntegration, false);
  });
  await step('a rede está bloqueada na página e no app', async () => {
    assert.equal(await page.evaluate(() => fetch('https://example.com').then(() => 'passou', () => 'bloqueado')), 'bloqueado');
    const loaded = await page.evaluate(() => new Promise(done => {
      const img = new Image();
      img.onload = () => done('passou'); img.onerror = () => done('bloqueado');
      img.src = 'https://example.com/x.png';
    }));
    assert.equal(loaded, 'bloqueado');
    const inApp = await app.evaluate(async ({ session }) =>
      session.defaultSession.fetch('https://example.com').then(() => 'passou', e => e.message));
    assert.match(inApp, /ERR_BLOCKED_BY_CLIENT/);
  });
  await step('scripts embutidos e eval não rodam', async () => {
    assert.equal(await page.evaluate(() => {
      const s = document.createElement('script');
      s.textContent = 'window.invadido = true';
      document.body.append(s);
      return window.invadido === undefined;
    }), true);
    assert.equal(await page.evaluate(() => new Promise(done => {
      const s = document.createElement('div');
      s.setAttribute('onclick', 'window.invadido = true');
      s.click();
      setTimeout(() => done(window.invadido === undefined), 50);
    })), true);
  });
  await step('não abre janelas, não navega e não lê arquivos fora do app', async () => {
    assert.equal(await page.evaluate(() => window.open('https://example.com')), null);
    await page.evaluate(() => { location.href = 'https://example.com'; });
    await page.waitForTimeout(300);
    assert.match(page.url(), /^app:\/\/flipcut\//);
    const outside = await page.evaluate(() => fetch('app://flipcut/%2e%2e%2fpackage.json').then(r => r.status));
    assert.equal(outside, 404);
    // A recusa aparece no console; qualquer outro erro continua reprovando o teste.
    await page.waitForTimeout(100);
    assert.match(ed.problems.shift(), /status of 404/);
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally { await app.close(); }
