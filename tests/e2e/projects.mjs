// Tela inicial, compartilhamento, edição trazida de outro programa e modelos, como uma pessoa faria.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, fixture, nearSoon, step } from './harness.mjs';

const OUT = process.env.E2E_OUT, folder = mkdtempSync(join(tmpdir(), 'flipcut-'));
const server = await preview({ root: ROOT, preview: { port: 4184, strictPort: true } });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' });
const ed = editor(page, { home: true });
const shot = name => OUT && page.screenshot({ path: `${OUT}/${name}.png` });
const goHome = () => page.click('#go-home');
const cards = () => page.$$eval('#home article b', els => els.map(e => e.textContent));
const option = async (name, id) => { await page.locator('#home article', { hasText: name }).first().locator('button.icon').click(); await page.click(`[data-do=${id}]`); };
const toast = text => page.waitForFunction(t => document.querySelector('#toast').textContent.includes(t), text);
const pickFile = async (click, files) => { const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click()]); await chooser.setFiles(files); };
const range = (start, duration) => ({ start: start * 1e6, duration: duration * 1e6 });

try {
  await page.goto('http://localhost:4184/');
  await step('abre na tela dos projetos e cria um vídeo em pé', async () => {
    await page.waitForSelector('#home .starts');
    await shot('inicio');
    await page.click('[data-format="9:16"]');
    await page.waitForSelector('#home', { state: 'hidden' });
    assert.equal(await page.inputValue('#format'), '1080x1920');
    await ed.import('azul.png');
    await ed.card('azul.png').click();
    await nearSoon(() => ed.pixel(0.5, 0.5), [0, 0, 255], 4, 'imagem no projeto');
  });
  await step('o projeto fica guardado, muda de nome, duplica e apaga', async () => {
    await page.waitForTimeout(700);
    await goHome();
    await page.waitForFunction(() => document.querySelectorAll('#home article').length === 1);
    await option('', 'rename');
    await page.fill('dialog.share input', 'Meu teste');
    await page.click('dialog.share .primary');
    await page.waitForFunction(() => document.querySelector('#home article b').textContent === 'Meu teste');
    await option('Meu teste', 'copy');
    await page.waitForFunction(() => document.querySelectorAll('#home article').length === 2);
    assert.deepEqual((await cards()).sort(), ['Meu teste', 'Meu teste (cópia)']);
    await shot('projetos');
    page.once('dialog', d => void d.accept());
    await option('(cópia)', 'delete');
    await page.waitForFunction(() => document.querySelectorAll('#home article').length === 1);
  });
  const pack = join(folder, 'privado.flipcutpack');
  await step('compartilha com senha; o arquivo não mostra nada por fora', async () => {
    await ed.stubSavePicker();
    await option('Meu teste', 'share');
    await page.locator('dialog.share [data-secret=true]').check();
    const [first, second] = [0, 1].map(i => page.locator('dialog.share input[type=password]').nth(i));
    await first.fill('segredo-123'); await second.fill('outra-senha');
    await page.click('dialog.share .primary');
    await toast('senhas estão diferentes');
    await second.fill('segredo-123');
    await page.click('dialog.share .primary');
    await toast('Projeto pronto para enviar');
    const bytes = Buffer.from(await ed.savedFile('Meu teste.flipcutpack'), 'base64');
    assert.ok(bytes.length > 500);
    assert.ok(!bytes.includes('azul.png') && !bytes.includes('Meu teste'), 'o conteúdo deveria estar cifrado');
    writeFileSync(pack, bytes);
  });
  await step('quem recebe só abre com a senha certa', async () => {
    await pickFile(() => page.click('[data-start=file]'), pack);
    await page.fill('dialog.share input[type=password]', 'errada-errada');
    await page.click('dialog.share .primary');
    await page.getByText('Senha errada ou arquivo alterado').waitFor();
    await page.fill('dialog.share input[type=password]', 'segredo-123');
    await page.click('dialog.share .primary');
    await page.waitForSelector('#home', { state: 'hidden' });
    await nearSoon(() => ed.pixel(0.5, 0.5), [0, 0, 255], 4, 'projeto recebido');
  });
  await step('projeto do CapCut entra com cortes, texto e transição soltos', async () => {
    const draft = join(folder, 'Praia');
    mkdirSync(draft); copyFileSync(fixture('azul.png'), join(draft, 'azul.png')); copyFileSync(fixture('verde.webm'), join(draft, 'verde.webm'));
    const place = { scale: { x: 1, y: 1 }, rotation: 0, transform: { x: 0, y: 0 }, alpha: 1 };
    writeFileSync(join(draft, 'draft_content.json'), JSON.stringify({ fps: 30, canvas_config: { width: 1920, height: 1080 }, tracks: [
      { type: 'video', segments: [{ material_id: 'p', target_timerange: range(0, 2), source_timerange: range(0, 2), clip: place, extra_material_refs: ['t'] }, { material_id: 'v', target_timerange: range(2, 1), source_timerange: range(0, 1), clip: place }] },
      { type: 'text', segments: [{ material_id: 'x', target_timerange: range(0, 2), clip: place }] }],
      materials: { videos: [{ id: 'p', type: 'photo', path: 'C:\\f\\azul.png', width: 640, height: 360 }, { id: 'v', type: 'video', path: 'C:\\f\\verde.webm', duration: 2e6, width: 640, height: 360 }], transitions: [{ id: 't', name: 'Pull in', duration: 4e5 }], texts: [{ id: 'x', type: 'text', content: JSON.stringify({ text: 'Veio do CapCut', styles: [{ size: 12 }] }) }] } }));
    await goHome();
    await page.click('[data-start=import]');
    await pickFile(() => page.click('[data-way=capcut]'), draft);
    await page.getByText('Todos os arquivos foram encontrados.').waitFor();
    await shot('importar');
    await page.click('[data-open]');
    await page.waitForSelector('dialog.importing', { state: 'detached' });
    assert.equal((await ed.clips('main')).length, 2);
    assert.equal(await page.locator('.clip .fade.cross').count(), 1);
    assert.equal(await page.locator('.clip[title="Veio do CapCut"]').count(), 1);
    await ed.seek(2.7);
    await nearSoon(() => ed.pixel(0.1, 0.1), [0, 177, 64], 25, 'vídeo do CapCut');
  });
  await step('XML de Premiere e DaVinci vira linha do tempo e pede os arquivos que faltam', async () => {
    const xml = join(folder, 'corte.xml');
    writeFileSync(xml, `<?xml version="1.0"?><!DOCTYPE xmeml><xmeml version="5"><sequence><name>Filme</name><rate><timebase>25</timebase><ntsc>FALSE</ntsc></rate><media><video><format><samplecharacteristics><width>1280</width><height>720</height></samplecharacteristics></format><track>
      <clipitem id="a"><name>azul.png</name><rate><timebase>25</timebase></rate><start>0</start><end>50</end><in>0</in><out>50</out><file id="f1"><name>azul.png</name><pathurl>file:///C:/f/azul.png</pathurl><rate><timebase>25</timebase></rate><duration>250</duration><media><video/></media></file></clipitem></track></video></media></sequence></xmeml>`);
    await goHome();
    await page.click('[data-start=import]');
    await pickFile(() => page.click('[data-way=xml]'), xml);
    await pickFile(() => page.click('[data-find]'), join(folder, 'Praia'));
    await page.getByText('Todos os arquivos foram encontrados.').waitFor();
    await page.click('[data-open]');
    await page.waitForSelector('dialog.importing', { state: 'detached' });
    assert.equal((await ed.clips('main')).length, 1);
    await nearSoon(() => ed.pixel(0.5, 0.5), [0, 0, 255], 6, 'imagem do XML');
  });
  await step('vídeo já exportado é separado em cenas, texto e som', async () => {
    await goHome();
    await page.click('[data-start=import]');
    await pickFile(() => page.click('[data-way=video]'), fixture('pronto.webm'));
    await page.locator('[data-option=speech]').uncheck();
    await page.click('[data-go]');
    await page.waitForSelector('[data-open]', { timeout: 60_000 });
    await shot('video-pronto');
    await page.click('[data-open]');
    await page.waitForSelector('dialog.importing', { state: 'detached' });
    assert.equal((await ed.clips('main')).length, 2, 'uma parte para cada cena');
    assert.equal(await page.locator('.clip[title*="FESTA NA PRAIA"]').count(), 1, 'texto editável');
    assert.ok((await ed.clips('audio')).length >= 1, 'som separado');
    await ed.seek(3.5);
    await page.waitForTimeout(500);
    await shot('video-aberto');
  });
  await step('modelo com fotos de exemplo monta um projeto inteiro', async () => {
    await page.click('[data-shelf=templates]');
    assert.ok(Number(/\((\d+)\)/.exec(await page.getAttribute('#shelf [type=search]', 'placeholder'))[1]) >= 2000);
    await page.waitForFunction(() => [...document.querySelectorAll('#shelf .gallery img')].slice(0, 6).every(i => i.complete && i.naturalWidth > 0));
    await shot('modelos');
    await page.locator('#shelf [data-item*="--"]').first().click();
    // A prévia toca o modelo antes de qualquer mudança no projeto.
    const before = await ed.clips();
    await page.getByRole('button', { name: 'Vídeos de exemplo' }).click();
    const picture = () => page.evaluate(() => {
      const view = document.querySelector('dialog.template canvas'), copy = document.createElement('canvas');
      if (!view) return null;
      copy.width = 32; copy.height = 18;
      const g = copy.getContext('2d');
      g.drawImage(view, 0, 0, 32, 18);
      return [...g.getImageData(0, 0, 32, 18).data];
    });
    await page.waitForFunction(() => document.querySelector('dialog.template .player button:not([disabled])') && +document.querySelector('dialog.template input[type=range]').value > 0.4, null, { timeout: 30_000 });
    const first = await picture();
    await page.waitForFunction(() => +document.querySelector('dialog.template input[type=range]').value > 1.6, null, { timeout: 30_000 });
    const second = await picture();
    assert.ok(second.some(v => v > 60 && v < 255), 'a prévia não pode ser preta');
    assert.ok(first.reduce((sum, v, i) => sum + Math.abs(v - second[i]), 0) / first.length > 2, 'a prévia precisa se mexer');
    await shot('modelo-previa');
    assert.deepEqual(await ed.clips(), before, 'só ver não muda o projeto');
    await page.getByRole('button', { name: 'Usar este modelo' }).click();
    await page.waitForSelector('dialog.template', { state: 'detached', timeout: 30_000 });
    assert.ok((await ed.clips()).length >= 4);
  });
  await step('painéis mudam de tamanho e lembram do lugar', async () => {
    const width = () => page.$eval('#library', e => Math.round(e.getBoundingClientRect().width)), before = await width();
    const box = await page.locator('#split-library').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 200); await page.mouse.down(); await page.mouse.move(box.x + 90, box.y + 200, { steps: 4 }); await page.mouse.up();
    const after = await width();
    assert.ok(after > before + 50, `de ${before} para ${after}`);
    await page.waitForTimeout(700); await page.reload();
    await page.waitForSelector('#home .starts');
    await page.locator('#home article .open').first().click();
    await page.waitForSelector('#home', { state: 'hidden' });
    assert.equal(await width(), after);
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} catch (e) {
  await shot('falha-projetos');
  console.error(e.message, ed.problems);
  process.exitCode = 1;
} finally { await browser.close(); await server.close(); }
