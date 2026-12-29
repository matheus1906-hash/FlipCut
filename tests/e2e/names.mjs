// O caso que mais errava: fala curta com música por baixo, nomes próprios e alguém no lugar da legenda. App de verdade, sem rede.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, editor, fixture, launchApp, skipHome, step } from './harness.mjs';

const LIMIT = 150_000, OUT = process.env.E2E_OUT;
const folder = mkdtempSync(join(tmpdir(), 'flipcut-'));
/** Vídeo em pé de 4 s, com voz e música; se pedido, um cachorro ocupa a parte de baixo. */
const short = (name, dog) => {
  const file = join(folder, name), picture = dog ? ['-loop', '1', '-t', '4', '-i', join(ROOT, 'public/samples/fotos/cachorro-2.webp')] : ['-f', 'lavfi', '-t', '4', '-i', 'color=0x2060a0:s=720x480'];
  execFileSync('ffmpeg', ['-v', 'error', '-ss', '1', '-t', '4', '-i', fixture('frase.webm'), '-t', '4', '-i', fixture('musica.mp3'), ...picture, '-f', 'lavfi', '-t', '4', '-i', 'color=0x204060:s=720x1280:r=10',
    '-filter_complex', '[1:a]volume=0.25[m];[0:a][m]amix=inputs=2:normalize=0[a];[2:v]scale=720:-2,setsar=1[p];[3:v][p]overlay=0:560:shortest=1[v]',
    '-map', '[v]', '-map', '[a]', '-t', '4', '-c:v', 'libvpx', '-b:v', '2M', '-deadline', 'realtime', '-cpu-used', '8', '-c:a', 'libopus', file]);
  return file;
};

const app = await launchApp();
try {
  const page = await app.firstWindow(), ed = editor(page);
  await skipHome(page);
  const captions = () => page.$$eval('.lane .clip', els => els.map(e => e.title).filter(t => !t.endsWith('.webm')));
  const field = label => page.locator('#captioning .row', { hasText: label }).locator('select');
  const use = async file => {
    await page.click('[data-shelf=media]');
    const before = await page.locator('.lane.main .clip').count(), name = file.split(/[\\/]/).pop();
    await page.setInputFiles('#file', file);
    await page.locator('.card', { hasText: name }).click();
    await page.waitForFunction(n => document.querySelectorAll('.lane.main .clip').length === n + 1, before);
  };
  /** Cria as legendas do clipe e devolve o lugar escolhido, lido do ajuste vertical da primeira. */
  const create = async onCheck => {
    await page.evaluate(() => { document.querySelector('#toast').textContent = ''; });
    await page.locator('#captioning .primary').click();
    await page.waitForFunction(() => document.querySelector('#captioning h2')?.textContent === 'Confira antes de criar', null, { timeout: LIMIT });
    await onCheck?.();
    await page.locator('#captioning .primary').click();
    await page.waitForFunction(() => /criadas/.test(document.querySelector('#toast').textContent), null, { timeout: LIMIT });
    await page.click('[data-shelf=captions]');
    await page.locator('.caption-row .time').first().click(); await page.waitForTimeout(600);
    return Number(await page.locator('.field', { hasText: 'Vertical' }).locator('input').first().inputValue());
  };

  await page.selectOption('#format', '1080x1920');
  await use(short('curto.webm', false));
  let low;
  await step('fala curta com música: português sem ninguém escolher, e o nome sai como no dicionário', async () => {
    await page.click('#cmd-captions');
    assert.equal(await field('Idioma falado').inputValue(), 'pt');
    assert.equal(await field('Estilo').inputValue(), 'shorts');
    await page.locator('#captioning button', { hasText: 'Dicionário de nomes' }).click();
    await page.locator('#dictionary textarea').first().fill('Objetivo Principal\nCiência');
    await page.locator('#dictionary .primary').click();
    let listed = '';
    low = await create(async () => {
      listed = await page.locator('#captioning .fixes').innerText();
      if (OUT) await page.screenshot({ path: `${OUT}/legendas-conferir.png` });
    });
    const text = (await captions()).join(' ');
    console.log(`  ${text}`);
    // O que a transcrição ouve varia um pouco entre processadores (já veio "objeixo principal"); a correção não pode variar.
    assert.match(listed, /\S+ → Objetivo Principal/);
    assert.match(text, /Objetivo Principal/); assert.match(text, /Ciência/); assert.doesNotMatch(text, /[\u0400-\u04ff]/);
  });
  await step('com um cachorro embaixo, a legenda sobe sozinha', async () => {
    await page.locator('#clock').click(); await page.keyboard.press('Control+z');
    assert.deepEqual(await captions(), []);
    await page.locator('.lane.main .clip').first().click(); await page.keyboard.press('Delete');
    await use(short('cachorro.webm', true));
    await page.click('#cmd-captions');
    const high = await create();
    console.log(`  altura sem ninguém: ${low}; com o cachorro: ${high}`);
    if (OUT) await page.screenshot({ path: `${OUT}/legendas-cachorro.png` });
    assert.equal(await page.locator('.caption-review select[aria-label="Lugar na tela"]').inputValue(), 'high');
    assert.ok(high < low - 0.1, `${low} → ${high}`);
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} finally { await app.close(); }
