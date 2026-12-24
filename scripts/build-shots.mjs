// Tira as fotos do README com o programa de verdade e projetos de exemplo. Uso: npm run build && npm run shots (precisa do ffmpeg). Só a capa: npm run shots capa
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, fixture } from '../tests/e2e/harness.mjs';

const OUT = join(ROOT, 'docs/imagens'), folder = mkdtempSync(join(tmpdir(), 'flipcut-'));
mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
const server = await preview({ root: ROOT, preview: { port: 4186, strictPort: true } });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'pt-BR' });
const ed = editor(page, { home: true });
page.setDefaultTimeout(9000);

async function shot(name, target = page) {
  if (only.length && !only.includes(name)) return;
  await page.evaluate(() => { document.activeElement?.blur(); document.querySelector('#toast').textContent = ''; document.querySelector('#toast').classList.remove('show'); });
  await page.waitForTimeout(1500);
  const png = join(folder, `${name}.png`);
  await target.screenshot({ path: png });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', png, '-vf', "scale='min(2000,iw)':-1:flags=lanczos", '-c:v', 'libwebp', '-quality', '86', join(OUT, `${name}.webp`)]);
  console.log(`✓ ${name}`);
}
const space = id => page.click(`[data-space-id=${id}]`), shelf = id => page.click(`[data-shelf=${id}]`);
const sample = file => join(ROOT, 'public/samples', file);

/** Capa do README e imagem de divulgação, montadas com a foto da área 3D. */
async function cover() {
  const data = (file, type) => `data:${type};base64,${readFileSync(file).toString('base64')}`;
  const font = weight => data(join(ROOT, `node_modules/@fontsource/inter/files/inter-latin-${weight}-normal.woff2`), 'font/woff2');
  const html = `<style>@font-face{font-family:I;font-weight:800;src:url(${font(800)})}@font-face{font-family:I;font-weight:400;src:url(${font(400)})}
    *{margin:0;box-sizing:border-box}body{width:1280px;height:640px;overflow:hidden;font-family:I;color:#fff;background:radial-gradient(700px 480px at 8% 0,#ffb22433,#0000),radial-gradient(760px 520px at 100% 100%,#4cc2d633,#0000),#0b0d12}
    div{position:absolute;left:64px;top:0;bottom:0;width:400px;display:flex;flex-direction:column;justify-content:center;gap:22px}
    h1{display:flex;align-items:center;gap:16px;font-size:64px;font-weight:800;letter-spacing:-.03em}h1 img{width:68px}
    h2{font-size:31px;line-height:1.22;font-weight:800;letter-spacing:-.01em}p{font-size:19px;line-height:1.5;color:#b9bfcc}
    .s{position:absolute;left:510px;top:84px;width:1000px;border-radius:14px;box-shadow:0 30px 90px #000c,0 0 0 1px #ffffff1f}</style>
    <div><h1><img src="${data(join(ROOT, 'public/icon.svg'), 'image/svg+xml')}">FlipCut</h1><h2>Edição, cor, som, 3D e cinema num programa só.</h2><p>Windows, Mac e Linux. Seus vídeos ficam no seu computador.</p></div>
    <img class="s" src="${data(join(OUT, 'cinema.webp'), 'image/webp')}">`;
  const sheet = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 2 });
  await sheet.setContent(html); await sheet.evaluate(() => document.fonts.ready);
  const png = join(folder, 'capa.png');
  await sheet.screenshot({ path: png });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', png, '-vf', 'scale=2000:-1:flags=lanczos', '-c:v', 'libwebp', '-quality', '88', join(OUT, 'capa.webp')]);
  // O GitHub só aceita JPG ou PNG de até 1 MB como imagem de divulgação.
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', png, '-vf', 'scale=1280:-1:flags=lanczos', '-q:v', '2', join(OUT, 'divulgacao.jpg')]);
  console.log('✓ capa');
}

/** Cria um projeto a partir de um modelo, com as mídias de exemplo. */
async function template(words, id) {
  if (await page.locator('#home').isHidden()) await page.click('#go-home');
  await page.click('[data-format="16:9"]'); await page.waitForSelector('#home', { state: 'hidden' });
  await space('edit'); await shelf('templates');
  await page.fill('#shelf [type=search]', words);
  await page.locator(`#shelf [data-item="${id}"]`).click();
  await page.getByRole('button', { name: 'Usar vídeos de exemplo' }).click();
  await page.waitForSelector('dialog.template', { state: 'detached' });
  await page.waitForTimeout(900);
  await ed.seek(3); // a capa do projeto é o quadro em que ele foi deixado
  await page.waitForTimeout(900);
}

try {
  if (only[0] === 'capa') await cover(); else {
  await page.goto('http://localhost:4186/'); await page.waitForSelector('#home .starts');
  for (const [words, id] of [['Casamento', 'wedding'], ['Telejornal', 'news'], ['Lembranças', 'memories'], ['Lançamento', 'product-launch'], ['Diário de viagem', 'travel']]) await template(words, id);
  await shelf('templates'); await page.fill('#shelf [type=search]', '');
  await page.waitForFunction(() => [...document.querySelectorAll('#shelf .gallery img')].slice(0, 8).every(i => i.complete && i.naturalWidth));
  await ed.seek(3);
  await shot('modelos');
  await ed.clip('main', 1).click(); await space('color'); await shot('cor');
  await space('sound'); await shot('audio');
  await template('Trailer', 'trailer');
  await ed.seek(4); await shelf('effects'); await ed.clip('main', 1).click();
  await shot('editar');
  await page.locator('[data-cut]').first().click(); await page.waitForSelector('dialog.at-cut'); await shot('corte', page.locator('dialog.at-cut')); await page.keyboard.press('Escape');
  await space('agents'); await shot('agentes');
  await space('film');
  await page.locator('#film textarea').fill('EXT. DESERTO - DIA\n\nUma viajante caminha contra o vento.\n\nVIAJANTE\nFalta pouco.\n\nEXT. FLORESTA - NOITE\n\nUm portal se abre entre as árvores.\n\nINT. NAVE - NOITE\n\nOs escudos caem. Uma explosão ilumina a ponte.');
  await page.getByRole('button', { name: 'Criar os planos do roteiro' }).click();
  await page.locator('.shot').first().waitFor();
  for (const [i, name] of ['deserto', 'deserto', 'floresta', 'borboleta'].entries()) {
    await page.locator('.shot').nth(i).getByRole('button', { name: 'Usar mídia' }).click();
    await page.locator('dialog[open] button, dialog[open] .card').filter({ hasText: name }).first().click();
    await page.locator('.shot').nth(i).locator('.frame img').waitFor();
  }
  await shot('planos');
  await page.click('[data-film=team]'); await page.locator('.crew').first().waitFor(); await shot('filme');
  await page.click('#go-home'); await page.waitForSelector('#home article'); await shot('inicio');
  await page.click('[data-start=import]');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-way=video]')]);
  await chooser.setFiles(fixture('pronto.webm'));
  await page.locator('[data-option=speech]').uncheck(); await page.click('[data-go]'); await page.waitForSelector('[data-open]', { timeout: 60_000 });
  await shot('importar', page.locator('dialog.importing')); await page.keyboard.press('Escape');
  await page.click('[data-format="16:9"]'); await page.waitForSelector('#home', { state: 'hidden' }); await space('edit'); await shelf('media');
  await page.setInputFiles('#file', [sample('deserto.mp4')]); await ed.card('deserto.mp4').click();
  await space('scene'); await page.fill('#shelf [type=search]', 'explosão'); await page.locator('#shelf [data-item=film-explosion]').click();
  await page.waitForSelector('.clip.scene');
  await page.locator('.clip.scene').click(); await page.fill('#shelf [type=search]', '');
  await ed.seek((await page.$eval('.clip.scene', e => parseFloat(e.style.left))) / await ed.zoom() + 0.7);
  await shot('cinema');
  await cover();
  }
} catch (e) { console.error(e.message); await page.screenshot({ path: join(folder, 'falha.png') }); console.error(folder); process.exitCode = 1; } finally { await browser.close(); await server.close(); }
