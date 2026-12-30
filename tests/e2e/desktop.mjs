import assert from 'node:assert/strict';
import { editor, launchApp, skipHome, step } from './harness.mjs';


const app = await launchApp();
try {
  const page = await app.firstWindow();
  const ed = editor(page);
  await step('a tela inicial deixa escolher se avisa de versão nova', async () => {
    await page.waitForSelector('#home .starts', { timeout: 30_000 });
    const option = page.locator('#home label', { hasText: 'Avisar quando sair versão nova' }).locator('input');
    assert.equal(await option.isChecked(), true);
    await option.uncheck();
    assert.equal(await page.evaluate(() => localStorage.getItem('flipcut-sem-atualizacoes')), '1');
  });
  await skipHome(page);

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
  await step('os serviços do programa só atendem aos pedidos previstos', async () => {
    const ask = (route, method = 'GET') => page.evaluate(([r, m]) => fetch(`servicos/${r}`, { method: m }).then(async x => [x.status, await x.json().catch(() => null)]), [route, method]);
    const [status, clouds] = await ask('nuvens');
    assert.equal(status, 200);
    assert.ok(clouds.length >= 4 && clouds.every(c => !JSON.stringify(c).includes('/')), 'a página não deve ver caminhos do computador');
    assert.deepEqual(Object.keys((await ask('atualizacao'))[1]), ['state']);
    const refused = [['musica/999999999'], ['musica/..%2f..%2fpackage.json'], ['nuvens/arquivo/00000000-0000-0000-0000-000000000000'], ['atualizacao/instalar'], ['nuvens/drive/apagar', 'POST'], ['http://example.com']];
    for (const [route, method] of refused) assert.equal((await ask(route, method))[0], 404, route);
    assert.equal((await ask('atualizacao/instalar', 'POST'))[0], 502, 'sem atualização baixada, nada é instalado');
    await page.waitForTimeout(100);
    assert.equal(ed.problems.splice(0).filter(p => !/status of (404|502)/.test(p)).length, 0);
  });
  await step('a janela da nuvem mostra os serviços', async () => {
    await page.click('#cmd-cloud');
    await page.locator('dialog', { hasText: 'Google Drive' }).waitFor();
    if (process.env.E2E_OUT) await page.screenshot({ path: `${process.env.E2E_OUT}/nuvem-app.png` });
    await page.keyboard.press('Escape');
  });
  await step('avisa da versão nova, baixa sem parar a edição e salva antes de reiniciar', async () => {
    await page.evaluate(() => {
      const real = window.fetch, size = 200 * 2 ** 20, base = { version: '9.0.0', notes: '', size };
      let done = 0;
      window.asked = [];
      window.fetch = (url, init) => {
        const route = /^servicos\/atualizacao(.*)/.exec(String(url))?.[1];
        if (route === undefined) return real(url, init);
        window.asked.push(route);
        if (route === '/procurar') return Promise.resolve(Response.json({ ...base, state: 'available' }));
        done += size / 4;
        return Promise.resolve(Response.json(done < size ? { ...base, state: 'downloading', done } : { ...base, state: 'ready' }));
      };
    });
    const command = async text => { await page.keyboard.press('Control+k'); await page.keyboard.type(text); await page.keyboard.press('Enter'); };
    await command('Procurar atualizações');
    await page.locator('#update', { hasText: 'FlipCut 9.0.0 chegou' }).waitFor();
    if (process.env.E2E_OUT) await page.screenshot({ path: `${process.env.E2E_OUT}/atualizar.png` });
    await page.locator('#update .primary').click();
    await page.locator('#update progress').waitFor();
    await page.locator('#update', { hasText: 'FlipCut 9.0.0 está pronto' }).waitFor();
    await page.locator('#update .primary').click();
    await page.waitForFunction(() => window.asked.includes('/instalar'));
  });
  const pressX = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await step('física, bancada 3D e filme de cor funcionam com a rede bloqueada', async () => {
    const colors = () => page.$eval('#view', v => { const g = new OffscreenCanvas(64, 36).getContext('2d'); g.drawImage(v, 0, 0, 64, 36); return [...g.getImageData(0, 0, 64, 36).data]; });
    await page.click('[data-space-id=scene]');
    await page.fill('#shelf [type=search]', 'Pano sobre o produto'); await page.locator('#shelf [data-item="cloth-reveal"]').click();
    await page.waitForSelector('.clip.scene');
    let seen = 0;
    for (let i = 0; i < 40 && seen <= 20; i++) { await page.waitForTimeout(500); seen = new Set(await colors()).size; }
    assert.ok(seen > 20, 'a cena com pano deveria aparecer');
    await page.getByRole('button', { name: 'Abrir a bancada 3D' }).click(); await page.waitForSelector('#workshop .solid');
    await page.getByRole('button', { name: 'Pronto' }).click();
    await page.click('[data-space-id=color]');
    await page.fill('#shelf [type=search]', 'TRI-X 400 +2'); await page.locator('#shelf [data-item^="film-"]').first().click();
    await page.waitForTimeout(800);
    const after = await colors();
    for (let i = 0; i < after.length; i += 40) assert.ok(Math.max(...after.slice(i, i + 3)) - Math.min(...after.slice(i, i + 3)) < 14, 'o filme preto e branco deveria tirar a cor');
    await page.fill('#shelf [type=search]', ''); await page.click('[data-space-id=edit]');
    for (let i = 0; i < 2; i++) await page.keyboard.press('Control+z');
    assert.deepEqual(ed.problems, []);
  });
  await step('plugin de edição roda isolado com a rede bloqueada', async () => {
    const plugin = code => ({ name: 'x.flipcutplugin', mimeType: 'text/plain', buffer: Buffer.from(`/*{"flipcut":1,"id":"x","name":"x","version":"1","permissions":["markers"]}*/ ${code}`) });
    for (const [code, seen] of [['function run(p) { p.markers.push(2); return p; }', '[data-change=markers]'], ['function run() { return typeof process + fetch("app://flipcut/"); }', '[data-tool-error]']]) {
      await page.setInputFiles('#file', plugin(code)); await page.click('[data-accept-tool]'); await page.waitForFunction(() => !document.querySelector('#tool'));
      await page.keyboard.press('Control+k'); await page.keyboard.type('Plugins'); await page.keyboard.press('Enter');
      await page.click('[data-tool=x] [data-use-tool]'); await page.click('[data-see-plan]'); await page.waitForSelector(seen, { timeout: 20_000 }); await page.keyboard.press('Escape');
    }
  });
  await step('o X na edição salva e volta à tela inicial', async () => {
    await ed.import('azul.png');
    await ed.card('azul.png').click();
    await page.fill('#name', 'Fechado no X'); await page.press('#name', 'Enter');
    await ed.stubSavePicker();
    await page.click('#export'); await page.locator('#exporting .primary:not([disabled])').waitFor();
    await page.locator('#exporting [data-delivery=youtube]').click(); await page.locator('#exporting .primary:not([disabled])').click();
    await page.locator('#exporting button', { hasText: 'Pausar' }).click();
    await page.locator('#exporting button', { hasText: 'Continuar editando' }).click();
    await pressX();
    await page.locator('#home article', { hasText: 'Fechado no X' }).waitFor();
    await pressX(); // na tela inicial, fecharia o programa
    await page.locator('#toast', { hasText: 'ainda está gravando' }).waitFor();
    assert.equal(await page.locator('#queue .ticket').count(), 1, 'a exportação não pode ser perdida');
    await page.locator('#queue [aria-label=Cancelar]').click();
    await page.locator('#queue .ticket[data-state=cancelled]').waitFor();
    await page.locator('#queue button', { hasText: 'Limpar prontos' }).click();
    await page.locator('#queue button', { hasText: 'Fechar' }).click();
    await page.locator('#home article', { hasText: 'Fechado no X' }).waitFor();
    assert.equal(await page.locator('dialog[open]').count(), 0);
    if (process.env.E2E_OUT) await page.screenshot({ path: `${process.env.E2E_OUT}/fechou.png` });
    assert.deepEqual(ed.problems, []);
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
  await step('na tela inicial, o X fecha o programa', async () => { await Promise.all([page.waitForEvent('close'), pressX()]); });
  console.log('Tudo certo.');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally { await app.close(); }
