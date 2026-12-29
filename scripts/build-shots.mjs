// Fotografa o programa de verdade, com projetos de demonstração, e monta as imagens do README.
// Uso: npm run build && npm run shots (precisa do ffmpeg). Só remontar, sem fotografar de novo: npm run shots montar
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, fixture } from '../tests/e2e/harness.mjs';
import { compose } from './compose.mjs';
import { openDemo, prepareDemos } from './demo.mjs';
import { FOLDER } from './footage.mjs';

const RAW = join(FOLDER, 'fotos');
mkdirSync(RAW, { recursive: true });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

async function photograph() {
  const demos = await prepareDemos(), server = await preview({ root: ROOT, preview: { port: 4186, strictPort: true } });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2.5, locale: 'pt-BR' });
  const ed = editor(page, { home: true });
  page.setDefaultTimeout(12_000);
  const space = id => page.click(`[data-space-id=${id}]`), shelf = id => page.click(`[data-shelf=${id}]`);
  const heights = (timeline, desk = 250) => page.evaluate(([t, d]) => { document.body.style.setProperty('--timeline', `${t}px`); document.body.style.setProperty('--desk', `${d}px`); dispatchEvent(new Event('resize')); }, [timeline, desk]);
  const settle = async () => {
    await page.evaluate(() => { document.activeElement?.blur(); const t = document.querySelector('#toast'); t.textContent = ''; t.classList.remove('show'); });
    await page.mouse.move(720, 4);
    await page.waitForTimeout(1300);
  };
  /** Fotografa a janela inteira ou só um pedaço dela. */
  const shot = async (name, target = null, clip = null) => {
    await settle();
    // A visualização pode ter faixas em volta da imagem: fica só a imagem.
    if (target === '#view') clip = await page.$eval('#view', v => { const b = v.getBoundingClientRect(), k = Math.min(b.width / v.width, b.height / v.height), w = v.width * k, h = v.height * k; return { x: b.x + (b.width - w) / 2 + 1, y: b.y + (b.height - h) / 2 + 1, width: w - 2, height: h - 2 }; });
    if (clip) target = null;
    await (target ? page.locator(target).first() : page).screenshot({ path: join(RAW, `${name}.png`), ...clip && { clip } });
    console.log(`✓ ${name}`);
  };
  try {
    await page.goto('http://localhost:4186/');
    await page.waitForSelector('#home .starts');
    for (const demo of demos) { await openDemo(page, demo); await ed.seek(demo.cover); await page.waitForTimeout(900); }
    await page.click('#go-home'); await page.waitForSelector('#home article'); await shot('inicio');
    await page.locator('#home .last').click(); await page.waitForSelector('#home', { state: 'hidden' });

    await space('edit'); await shelf('effects'); await ed.seek(6.9); await ed.clip('main', 2).click(); await heights(322);
    await page.fill('#lane-size', '1.15');
    await shot('editar'); await shot('neon', '#view');
    await page.locator('[data-cut]').nth(3).click(); await page.waitForSelector('dialog.at-cut'); await shot('corte', 'dialog.at-cut'); await page.keyboard.press('Escape');
    await ed.clip('main', 5).click(); await page.fill('#lane-size', '1.5'); await heights(420); await shot('linha', '#timeline'); await heights(300);
    await page.fill('#lane-size', '1');

    await ed.clip('main', 4).click(); await ed.seek(11.9 - 0.4); await space('color'); await heights(200, 300);
    await shot('cor'); await shot('mesa-cor', '#desk'); await shot('medidor', '#inspector');
    await space('sound'); await ed.seek(14); await heights(240, 330);
    await page.keyboard.press('Space'); await page.waitForTimeout(1500); await page.screenshot({ path: join(RAW, 'audio.png') });
    await page.locator('#desk').screenshot({ path: join(RAW, 'mesa-som.png') }); await page.keyboard.press('k');
    await space('agents'); await page.locator('#library textarea').first().fill('Deixe com cara de cinema, corte no ritmo da música e realce a voz'); await shot('agentes', '#library');
    await space('edit'); await shelf('templates'); await page.evaluate(() => document.body.style.setProperty('--library', '900px')); await page.waitForTimeout(1500); await shot('modelos-lista', '#library'); await page.evaluate(() => document.body.style.removeProperty('--library'));
    await ed.seek(14.4); await shot('silhueta', '#view'); await ed.seek(16.6); await shot('torre', '#view'); await ed.seek(11.5); await shot('olhar', '#view'); await ed.seek(1); await shot('orbita', '#view');
    await ed.seek(24.6); await shot('titulo', '#view');

    await space('film');
    await page.locator('#film textarea').fill('INT. LABORATÓRIO - NOITE\n\nDuas pesquisadoras ligam a máquina.\n\nPESQUISADORA\nEstá respondendo.\n\nEXT. TORRE - AMANHECER\n\nAs peças voam em volta da torre.\n\nEXT. SACADA - DIA\n\nO vigia vê o robô chegar.');
    await page.getByRole('button', { name: 'Criar os planos do roteiro' }).click();
    await page.locator('.shot').first().waitFor();
    for (const [i, name] of ['Laboratório neon', 'Olhar', 'Torre dourada', 'Vigia'].entries()) {
      await page.locator('.shot').nth(i).getByRole('button', { name: 'Usar mídia' }).click();
      await page.locator('dialog[open] button, dialog[open] .card').filter({ hasText: name }).first().click();
      await page.locator('.shot').nth(i).locator('.frame img').waitFor();
    }
    await shot('planos', '#film');

    await space('scene');
    for (const [words, id] of [['Hipercubo', null], ['explosão', 'film-explosion']]) {
      await ed.seek(16.1);
      await page.fill('#shelf [type=search]', words);
      await page.locator(id ? `#shelf [data-item=${id}]` : '#shelf [data-item]').first().click();
      await page.waitForSelector('.clip.scene');
      await ed.seek(16.8);
      await page.fill('#shelf [type=search]', '');
      await shot(id ? 'explosao' : 'hipercubo', '#view'); await shot(id ? 'tres-explosao' : 'tres-hipercubo');
      await page.keyboard.press('Control+z');
    }
    await ed.seek(16.1); await page.fill('#shelf [type=search]', 'Bola de pelos'); await page.locator('#shelf [data-item=model-hair]').click();
    await page.waitForSelector('.clip.scene'); await page.fill('#shelf [type=search]', '');
    await page.getByRole('button', { name: 'Abrir a bancada 3D' }).click(); await page.waitForSelector('#workshop .solid');
    await page.keyboard.press('r'); await page.keyboard.press('Escape'); await page.locator('.view3d .tools button').first().click();
    await page.locator('#workshop .parts').getByRole('tab', { name: 'Modificadores' }).click(); await shot('bancada');
    await page.getByRole('button', { name: 'Pronto' }).click(); await page.keyboard.press('Control+z');
    await page.click('#go-home'); await page.click('[data-start=import]');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-way=video]')]);
    await chooser.setFiles(fixture('pronto.webm'));
    await page.locator('[data-option=speech]').uncheck(); await page.click('[data-go]'); await page.waitForSelector('[data-open]', { timeout: 60_000 });
    await shot('importar', 'dialog.importing');
  } catch (e) { console.error(e.message); await page.screenshot({ path: join(RAW, 'falha.png') }); process.exitCode = 1; } finally { await server.close(); }
}
try {
  if (!process.argv.includes('montar')) await photograph();
  if (!process.exitCode) await compose(browser, RAW);
} finally { await browser.close(); }
