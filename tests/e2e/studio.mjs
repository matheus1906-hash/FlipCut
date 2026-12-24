// Cor, efeitos, idiomas, desempenho, cópias leves e exportação paralela, pela tela, como uma pessoa faria.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, inspect, nearSoon, step } from './harness.mjs';

const OUT = process.env.E2E_OUT;
const server = await preview({ root: ROOT, preview: { port: 4181, strictPort: true } });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' });
// Finge uma máquina forte, para exercitar a exportação com vários processos em qualquer servidor de testes.
await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 16 }));
const ed = editor(page);
const wait = ms => page.waitForTimeout(ms);
const shot = name => OUT && page.screenshot({ path: `${OUT}/${name}.png` });
const tab = name => page.getByRole('tab', { name, exact: true }).click();
const usage = async value => {
  await page.click('#cmd-performance');
  await page.locator(`.performance [value=${value}]`).check();
  await page.locator('.performance .primary').click();
};

try {
  await page.goto('http://localhost:4181/?memory=32');
  await ed.import('fala.webm', 'azul.png');
  await step('efeito escolhido na galeria muda a imagem e volta ao desfazer', async () => {
    await ed.card('azul.png').click();
    await ed.seek(1);
    await nearSoon(() => ed.pixel(0.5, 0.5), [0, 0, 255], 4, 'antes');
    await tab('Efeitos');
    await page.getByRole('button', { name: 'Adicionar efeito' }).click();
    const [, count] = /\((\d+)\)/.exec(await page.getAttribute('.catalog [type=search]', 'placeholder'));
    assert.ok(Number(count) >= 290);
    await page.waitForFunction(() => [...document.querySelectorAll('.gallery canvas')].slice(0, 12)
      .every(c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0)));
    await shot('efeitos');
    await page.locator('.catalog [type=search]').fill('negativo');
    await page.locator('[data-item=invert], .gallery button').first().click();
    await nearSoon(() => ed.pixel(0.5, 0.5), [255, 255, 0], 6, 'negativo');
    await page.keyboard.press('Control+z');
    await nearSoon(() => ed.pixel(0.5, 0.5), [0, 0, 255], 4, 'desfeito');
  });
  await step('camada de ajuste recolore o que está embaixo', async () => {
    await ed.seek(1);
    await page.click('#cmd-layer');
    await page.click('dialog.add-layer [data-tab=adjust]');
    await page.click('dialog.add-layer .catalog-body .primary');
    await tab('Cor');
    await page.getByRole('button', { name: 'Novo nó' }).click();
    await ed.slider('Saturação', -1);
    await wait(200);
    const [r, g, b] = await ed.pixel(0.5, 0.5);
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) < 8, `cinza esperado, veio ${[r, g, b]}`);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
  });
  await step('curva, seleção por cor e instrumentos', async () => {
    await ed.clip('main', 0).click();
    await tab('Cor');
    await page.locator('.row', { hasText: 'Curva' }).locator('select').selectOption('blue');
    await page.locator('.curve').scrollIntoViewIfNeeded();
    const box = await page.locator('.curve').boundingBox();
    await page.mouse.move(box.x + box.width - 1, box.y + 1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 1, box.y + box.height * 0.6, { steps: 4 });
    await page.mouse.up();
    await wait(200);
    assert.ok((await ed.pixel(0.5, 0.5))[2] < 170, 'a curva deveria escurecer o azul');
    await page.getByText('Só nesta cor').click();
    await nearSoon(() => ed.pixel(0.5, 0.5), [0, 0, 255], 6, 'azul fora da seleção verde');
    for (const kind of ['waveform', 'vector', 'histogram', 'parade']) {
      await page.locator('.scope-kind select').selectOption(kind);
      const lit = await page.$eval('.scope', c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.filter((v, i) => i % 4 < 3 && v > 40).length);
      assert.ok(lit > 20, `instrumento ${kind} vazio`);
    }
    await shot('curvas');
    await page.getByRole('button', { name: 'Zerar cor' }).click();
  });
  await step('copia a cor para todos os clipes', async () => {
    await page.locator('#inspector').getByRole('button', { name: 'Visuais', exact: true }).click();
    await wait(600);
    await shot('visuais');
    await page.locator('.gallery button').first().click();
    await page.keyboard.press('Control+Shift+c');
    await ed.card('fala.webm').click();
    assert.equal(await page.locator('.node').count(), 1);
    await page.keyboard.press('Control+Shift+v');
    assert.equal(await page.locator('.node').count(), 2);
    await page.keyboard.press('Control+z');
  });
  await step('compara antes e depois, iguala a cor e baixa a música na fala', async () => {
    const command = async text => { await page.keyboard.press('Control+k'); await page.keyboard.type(text); await page.keyboard.press('Enter'); };
    await ed.clip('main', 0).click();
    await ed.seek(1);
    await ed.slider('Saturação', -1);
    await wait(150);
    const grey = await ed.pixel(0.55, 0.5);
    await page.keyboard.press('c');
    await nearSoon(() => ed.pixel(0.45, 0.5), [0, 0, 255], 12, 'metade sem tratamento');
    assert.deepEqual(await ed.pixel(0.55, 0.5), grey);
    await shot('comparar');
    await page.keyboard.press('c');
    await nearSoon(() => ed.pixel(0.45, 0.5), grey, 3, 'comparação desligada');
    await page.keyboard.press('Control+z');
    await ed.seek(5);
    await command('referencia de cor');
    await ed.clip('main', 1).click();
    const nodes = await page.locator('.node').count();
    await command('igualar a cor');
    assert.equal(await page.locator('.node').count(), nodes + 1);
    await page.keyboard.press('Control+z');
    await ed.import('musica.mp3');
    await ed.seek(0.2);
    await ed.card('musica.mp3').click();
    await command('durante a fala');
    assert.match(await page.textContent('#toast'), /O som baixa \d+ vezes/);
    assert.ok(await page.locator('.keymark').count() >= 3);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
  });
  await step('troca de idioma na hora', async () => {
    await ed.clip('main', 0).click();
    await tab('Cor');
    const before = await ed.clips();
    for (const [id, tabName, search] of [['en', 'Color', 'Search commands'], ['ja', 'カラー', 'コマンドを検索'], ['es', 'Color', 'Buscar comando'], ['de', 'Farbe', 'Befehl suchen'], ['fr', 'Couleur', 'Rechercher une commande'], ['zh', '颜色', '搜索命令']]) {
      await page.selectOption('#language', id);
      assert.equal(await page.locator('#search span').first().textContent(), search);
      await page.getByRole('tab', { name: tabName, exact: true }).waitFor({ timeout: 1000 });
      assert.deepEqual(await ed.clips(), before, 'o projeto não pode mudar');
      await shot(`idioma-${id}`);
    }
    await page.selectOption('#language', 'pt');
  });
  await step('cria e usa uma cópia leve', async () => {
    await page.click('#cmd-performance');
    await shot('desempenho');
    await page.getByRole('button', { name: 'Criar para todos' }).click();
    await page.locator('.performance .primary').click();
    await page.waitForFunction(() => document.querySelector('.card .proxy')?.textContent === 'Proxy', null, { timeout: 60_000 });
    await page.reload();
    await page.waitForFunction(() => document.querySelector('.card .proxy')?.textContent === 'Proxy');
  });
  await step('exportação paralela é igual à de um processo só', async () => {
    await ed.card('fala.webm').click();
    await ed.stubSavePicker();
    const folder = await mkdtemp(join(tmpdir(), 'flipcut-'));
    const files = {};
    for (const mode of ['light', 'max']) {
      await usage(mode);
      files[mode] = join(folder, `${mode}.webm`);
      const started = Date.now();
      await writeFile(files[mode], await ed.export({ format: 'webm-vp9', size: 360, rate: 30 }, 'webm'));
      console.log(`  ${mode}: ${((Date.now() - started) / 1000).toFixed(1)} s`, JSON.stringify(inspect(files[mode])));
    }
    const [one, many] = [inspect(files.light), inspect(files.max)];
    assert.equal(many.packets, one.packets);
    assert.ok(Math.abs(many.duration - one.duration) < 0.05);
    const times = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', files.max], { encoding: 'utf8' })
      .trim().split('\n').map(parseFloat);
    times.forEach((t, i) => assert.ok(Math.abs(t - i / 30) < 0.002, `quadro ${i} em ${t}s`));
    const { stderr } = await import('node:child_process').then(c => c.spawnSync('ffmpeg',
      ['-i', files.light, '-i', files.max, '-lavfi', 'psnr', '-f', 'null', '-'], { encoding: 'utf8' }));
    const lowest = Number(/ min:([\d.]+|inf)/.exec(stderr)?.[1].replace('inf', '99'));
    assert.ok(lowest > 28, `quadro mais diferente com PSNR ${lowest}`);
    console.log(`  semelhança mínima entre quadros: ${lowest} dB`);
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} catch (e) {
  await shot('falha');
  console.error(e.message, ed.problems);
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}
