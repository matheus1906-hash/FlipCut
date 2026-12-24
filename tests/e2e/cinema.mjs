// Camadas, corte entre cenas, roteiro, rastreio, estabilização e 3D de cinema, pela tela.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, nearSoon, step } from './harness.mjs';

const OUT = process.env.E2E_OUT, folder = mkdtempSync(join(tmpdir(), 'flipcut-'));
const server = await preview({ root: ROOT, preview: { port: 4185, strictPort: true } });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' });
const ed = editor(page);
const shot = name => OUT && page.screenshot({ path: `${OUT}/${name}.png` });
const space = id => page.click(`[data-space-id=${id}]`), shelf = id => page.click(`[data-shelf=${id}]`), undo = () => page.keyboard.press('Control+z');

/** Centro do quadrado vermelho na visualização, em fração da tela. */
const red = () => page.$eval('#view', v => {
  const c = new OffscreenCanvas(480, 270), g = c.getContext('2d');
  g.drawImage(v, 0, 0, 480, 270);
  const d = g.getImageData(0, 0, 480, 270).data;
  let n = 0, x = 0, y = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] < 90 && d[i + 2] < 90) { n++; x += i / 4 % 480; y += Math.floor(i / 4 / 480); }
  return n ? [x / n / 480, y / n / 270] : null;
});
const path = async times => { const found = []; for (const t of times) { await ed.seek(t); found.push(await red()); } return found; };
const spread = points => Math.max(...[0, 1].map(k => { const v = points.map(p => p[k]); return Math.max(...v) - Math.min(...v); }));
const TIMES = [0.2, 0.5, 0.8, 1.1, 1.4, 1.7];

try {
  // Fundo cheio de detalhes com um quadrado vermelho, filmado por uma "mão" que treme.
  const shaky = join(folder, 'tremido.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'mandelbrot=s=800x450:r=30:end_scale=0.3,trim=end_frame=1,loop=59:1:0,setpts=N/30/TB,hue=s=0,drawbox=x=380:y=205:w=40:h=40:c=red:t=fill', '-vf', "crop=640:360:'80+24*sin(n*0.9)':'45+16*cos(n*1.3)'", '-t', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', shaky]);
  await page.goto('http://localhost:4185/');
  await page.setInputFiles('#file', shaky);
  await ed.card('tremido.mp4').click();
  const open = async () => { await ed.clip('main', 0).click(); await page.locator('#inspector').getByRole('button', { name: 'Seguir e estabilizar' }).click(); await page.waitForSelector('dialog.track'); };
  const done = async () => { await page.click('[data-go]'); await page.waitForSelector('dialog.track', { state: 'detached', timeout: 45_000 }); };
  let before;
  await step('travar a câmera deixa a imagem parada', async () => {
    before = await path(TIMES);
    assert.ok(spread(before) > 0.04, `o vídeo de teste deveria tremer: ${spread(before)}`);
    await open();
    await page.locator('dialog.track .switch button').nth(2).click();
    await done();
    const after = await path(TIMES); if (process.env.VERBOSE) console.log(JSON.stringify({ before, after })); await shot('travado');
    assert.ok(spread(after) < 0.006, `ainda treme ${spread(after).toFixed(4)} (antes ${spread(before).toFixed(4)})`);
    await undo();
  });
  await step('texto preso a um ponto acompanha o vídeo', async () => {
    await ed.seek(0);
    const [x, y] = await red();
    await open();
    const box = await page.locator('.marks').boundingBox();
    // O canto do quadrado tem contraste; o meio dele, não.
    await page.locator('.marks').click({ position: { x: (x - 0.031) * box.width, y: (y - 0.055) * box.height } });
    await shot('rastreio');
    await done();
    const marks = await page.locator('.keymark').count();
    assert.ok(marks > 5, `quadros-chave: ${marks}`);
    assert.equal(await page.locator('.lane.video .clip.text').count(), 1);
    await undo();
  });
  await step('camada por cima com fundo verde removido', async () => {
    await ed.import('azul.png', 'verde.webm');
    await ed.card('azul.png').click();
    await ed.seek(2.5);
    await page.click('#cmd-layer');
    await page.locator('dialog.add-layer .card', { hasText: 'verde.webm' }).click();
    await page.click('dialog.add-layer [data-place=full]');
    await page.locator('dialog.add-layer .row', { hasText: 'Fundo' }).locator('select').selectOption({ label: 'Fundo verde' });
    await shot('camada');
    await page.locator('dialog.add-layer .primary').click();
    await nearSoon(() => ed.pixel(0.4, 0.15), [0, 0, 255], 14, 'fundo verde removido');
    await nearSoon(() => ed.pixel(0.5, 0.5), [254, 0, 0], 40, 'objeto por cima');
    await undo();
  });
  await step('botão no corte põe transição, efeito e som', async () => {
    await page.locator('[data-cut]').first().click();
    await page.locator('dialog.at-cut [data-item=dissolve]').click();
    assert.equal(await page.locator('.clip .transition').count(), 1);
    await page.click('dialog.at-cut [data-tab=effect]');
    await page.locator('dialog.at-cut [data-item]').first().click();
    await page.click('dialog.at-cut [data-tab=sound]');
    await page.locator('dialog.at-cut [data-item]').first().click();
    await page.waitForFunction(() => document.querySelectorAll('.lane.audio .clip').length >= 1);
    await shot('corte');
    await page.locator('dialog.at-cut .primary').click();
    assert.ok(await page.locator('[data-cut].used').count() >= 1);
  });
  await step('roteiro vira planos, desenho e linha do tempo', async () => {
    await space('film');
    await page.locator('#film textarea').fill('INT. CASA - DIA\n\nAna abre a porta.\n\nANA\nOi.\n\nEXT. RUA - NOITE\n\nUm portal se abre.');
    await page.getByRole('button', { name: 'Criar os planos do roteiro' }).click();
    const shots = await page.locator('.shot').count();
    assert.ok(shots >= 2);
    await page.locator('.shot').first().getByRole('button', { name: 'Desenhar' }).click();
    const box = await page.locator('canvas.sketch').boundingBox();
    await page.mouse.move(box.x + 100, box.y + 100); await page.mouse.down(); await page.mouse.move(box.x + 300, box.y + 220, { steps: 6 }); await page.mouse.up();
    await shot('desenho');
    await page.getByRole('button', { name: 'Usar este desenho' }).click();
    await page.locator('.shot .frame img').first().waitFor();
    await shot('planos');
    await page.click('[data-film=team]');
    await page.locator('.crew').first().waitFor();
    await shot('equipe');
    await page.click('[data-film=shots]');
    await page.getByRole('button', { name: 'Pôr na linha do tempo' }).click();
    await page.waitForFunction(n => document.querySelector('#toast').textContent.includes(`${n} planos na linha do tempo`), shots);
  });
  await step('explosão e movimento capturado aparecem na cena 3D', async () => {
    const colours = () => page.$eval('#view', v => { const g = new OffscreenCanvas(64, 36).getContext('2d'); g.drawImage(v, 0, 0, 64, 36); const d = g.getImageData(0, 0, 64, 36).data, s = new Set(); for (let i = 0; i < d.length; i += 4) s.add(d[i] >> 4 << 8 | d[i + 1] >> 4 << 4 | d[i + 2] >> 4); return s.size; });
    await space('scene');
    await page.fill('#shelf [type=search]', 'explosão');
    await page.locator('#shelf [data-item=film-explosion]').click();
    await page.waitForSelector('.clip.scene');
    await ed.seek((await page.$eval('.clip.scene', e => parseFloat(e.style.left))) / await ed.zoom() + 0.7);
    await page.waitForTimeout(1200);
    assert.ok(await colours() > 20, 'a explosão deveria aparecer');
    await shot('explosao');
    const bvh = join(folder, 'andar.bvh');
    const joint = (name, offset, inner) => `JOINT ${name}\n{\nOFFSET ${offset}\nCHANNELS 3 Zrotation Xrotation Yrotation\n${inner}\n}\n`, tip = offset => `End Site\n{\nOFFSET ${offset}\n}\n`;
    writeFileSync(bvh, `HIERARCHY\nROOT Hips\n{\nOFFSET 0 0 0\nCHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation\n${joint('Chest', '0 20 0', joint('Head', '0 25 0', tip('0 12 0')) + joint('LeftArm', '12 20 0', tip('25 0 0')) + joint('RightArm', '-12 20 0', tip('-25 0 0')))}${joint('LeftLeg', '8 0 0', tip('0 -45 0'))}${joint('RightLeg', '-8 0 0', tip('0 -45 0'))}}\nMOTION\nFrames: 3\nFrame Time: 0.5\n${[0, 40, 0].map(a => `0 0 0 0 0 0 ${'0 0 0 '.repeat(2)}${a} 0 0 ${-a} 0 0 0 ${a} 0 0 ${-a} 0`).join('\n')}\n`);
    await space('edit'); await shelf('media');
    await page.setInputFiles('#file', bvh);
    await ed.card('andar.bvh').click();
    await page.waitForFunction(() => document.querySelectorAll('.clip.scene').length >= 2);
    await ed.seek((await page.$$eval('.clip.scene', els => Math.max(...els.map(e => parseFloat(e.style.left))))) / await ed.zoom() + 0.6);
    await page.waitForTimeout(1200);
    await shot('boneco');
    assert.ok(await colours() > 8, 'o boneco deveria aparecer');
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} catch (e) {
  await shot('falha-cinema');
  console.error(e.message, ed.problems);
  process.exitCode = 1;
} finally { await browser.close(); await server.close(); }
