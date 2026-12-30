// Kits do canal, bloqueio do achado, biblioteca de personagens, folha de contato e a pasta do dia, pela tela.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, fixture, step } from './harness.mjs';

const OUT = process.env.E2E_OUT, PORT = Number(process.env.PORT ?? 4195), LONG = Number(process.env.LONG ?? 90_000);
const server = await preview({ root: ROOT, preview: { port: PORT, strictPort: true } });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'pt-BR', deviceScaleFactor: OUT ? 2 : 1 });
const ed = editor(page), shot = name => OUT && page.screenshot({ path: `${OUT}/${name}.png` });
const fill = async (field, text) => { await page.fill(`[data-field=${field}]`, text); await page.locator(`[data-field=${field}]`).press('Tab'); };
const stops = () => page.$$eval('[data-stop]', all => all.map(e => e.dataset.stop));
/** Arquivos da pasta do dia, com o tamanho e, nos de texto, o conteúdo. */
const saved = () => page.evaluate(async () => {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('saida', { create: true }), out = {};
  for await (const [day, dir] of root.entries()) for await (const [name, handle] of dir.entries()) { const file = await handle.getFile(); out[`${day}/${name}`] = { size: file.size, text: /\.(txt|json|srt)$/.test(name) ? await file.text() : '' }; }
  return out;
});

try {
  await page.goto(`http://localhost:${PORT}/?memory=32`);
  await page.evaluate(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('saida', { create: true }); });
  await ed.import('verde.webm', 'azul.png');
  await step('o mesmo arquivo com outro nome não entra duas vezes', async () => {
    await page.setInputFiles('#file', { name: 'copia.webm', mimeType: 'video/webm', buffer: readFileSync(fixture('verde.webm')) });
    await page.waitForFunction(() => /já está no projeto, como verde\.webm/.test(document.querySelector('#toast').textContent));
    assert.equal(await page.locator('.card').count(), 2);
  });
  await ed.card('verde.webm').click();
  await page.click('[data-shelf=channel]');
  await step('o achado fica preso até ter preço, link e conferência', async () => {
    await page.click('[data-kit=find]');
    assert.equal(await page.inputValue('#format'), '1080x1920');
    assert.deepEqual(await stops(), ['number', 'product', 'price', 'link']);
    assert.equal(await page.inputValue('[data-field=price]'), '');
    await page.click('#export');
    await page.waitForFunction(() => /⛔/.test(document.querySelector('#exporting').textContent));
    assert.ok(await page.locator('#exporting .primary').isDisabled());
    await page.keyboard.press('Escape');
    await fill('number', '12'); await fill('product', 'Caneca térmica'); await fill('price', 'R$ 39,90'); await fill('link', 'https://loja.com.br/caneca');
    assert.deepEqual(await stops(), ['verify']);
    await page.check('[data-flag=verified]');
    assert.deepEqual(await stops(), []);
    await fill('tags', 'achado caneca'); await fill('endA', 'Compraria?\nComente A ou B');
    await ed.seek(1); await shot('canal');
  });
  await step('guarda a personagem com etiqueta e acha pela busca', async () => {
    await ed.clip('main', 0).click();
    await page.click('[data-keep-asset]');
    await page.locator('.asset').waitFor();
    const tags = page.locator('.asset input').first();
    await tags.fill('Bella, vovó'); await tags.press('Tab');
    await page.waitForFunction(() => [...document.querySelectorAll('.channel select option')].some(o => o.value === 'vovó'));
    await page.fill('.channel [type=search]', 'vovo'); assert.equal(await page.locator('.asset').count(), 1);
    await page.fill('.channel [type=search]', 'gato'); assert.equal(await page.locator('.asset').count(), 0);
    await page.fill('.channel [type=search]', '');
  });
  await step('folha de contato mostra o vídeo inteiro ao lado da lista', async () => {
    await page.click('[data-sheet]');
    await page.locator('#sheet .buttons button:not([disabled])', { hasText: 'Salvar folha' }).waitFor({ timeout: LONG });
    assert.ok(await page.locator('#sheet .sheet canvas').count() >= 2);
    await page.locator('#sheet .checks input[type=checkbox]').first().check();
    await shot('folha');
    await page.locator('#sheet .buttons button', { hasText: 'Fechar' }).click();
  });
  await step('prepara a pasta do dia para dois canais, com textos próprios', async () => {
    await page.click('[data-publish]');
    await page.locator('[data-channel=reels] > .check input').uncheck();
    await page.locator('[data-channel=tiktok] summary').click();
    await page.fill('[data-channel=tiktok] [data-own=title]', 'Só no TikTok'); await page.locator('[data-channel=tiktok] [data-own=title]').press('Tab');
    await page.selectOption('#publish [data-limit]', '16');
    await shot('publicar');
    await page.click('[data-go]');
    // Quando trava, diz em que ponto: a mensagem do tempo esgotado sozinha não ajuda.
    await page.waitForFunction(() => document.querySelectorAll('.ticket[data-state=done]').length === 2, null, { timeout: LONG }).catch(async e => {
      throw new Error(`${e.message}\n${await page.evaluate(() => [...document.querySelectorAll('.ticket, #publish, #toast')].map(x => `${x.id || x.dataset.state}: ${x.textContent}`).join('\n'))}`);
    });
    const files = await saved(), names = Object.keys(files);
    for (const [app, title] of [['YouTube Shorts', 'Nº 12- Caneca térmica'], ['TikTok', 'Só no TikTok']]) for (const end of ['mp4', 'jpg', 'txt', 'json']) assert.ok(names.some(n => n.includes(`${title} - ${app}.${end}`)), `${app} ${end}: ${names}`);
    const data = JSON.parse(Object.entries(files).find(([n]) => n.endsWith('TikTok.json'))[1].text);
    assert.equal(data.aprovado, false); assert.equal(data.achado.preco, 'R$ 39,90'); assert.equal(data.publicidade, true); assert.match(data.sha256, /^[0-9a-f]{64}$/);
    assert.ok(data.pendencias.length); assert.ok(data.bytes < 16e6);
    assert.match(Object.entries(files).find(([n]) => /Relatório/.test(n))[1].text, /Nada foi publicado/);
  });
  await step('avisa que o mesmo corte já foi preparado', async () => {
    await page.click('[data-publish]');
    assert.match(await page.textContent('#publish .issues'), /já foi preparado/);
    assert.ok(await page.locator('[data-go]').isDisabled());
    await page.check('[data-twice]');
    assert.ok(await page.locator('[data-go]').isEnabled());
    await page.keyboard.press('Escape');
  });
  await step('o projeto vira um kit, e tudo se desfaz', async () => {
    page.once('dialog', d => d.accept('Meu achado'));
    await page.click('[data-keep-kit]');
    await page.locator('[data-kit^=own-]').waitFor();
    await page.click('[data-kit=theory]');
    await page.locator('[data-field=price]').waitFor({ state: 'detached' });
    await page.click('[data-shelf=media]'); await page.keyboard.press('Control+z'); await page.click('[data-shelf=channel]');
    assert.equal(await page.inputValue('[data-field=price]'), 'R$ 39,90');
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} catch (e) { console.error(e.message, ed.problems); await shot('erro-canal'); process.exitCode = 1; } finally { await browser.close(); await server.close(); }
