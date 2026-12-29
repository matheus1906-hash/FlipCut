// MAC_APP=mac testa a versão Intel num Mac de chip Apple, pelo Rosetta: o Mac Intel do GitHub não tem placa de vídeo.
// Mede o programa instalado num Mac de verdade: placa, gravação, fluidez, repouso e atalhos do MacBook.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { cpus, tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ROOT, editor, skipHome, step } from './harness.mjs';

const APP = join(ROOT, 'release', process.env.MAC_APP ?? (process.arch === 'arm64' ? 'mac-arm64' : 'mac'), 'FlipCut.app'), PORT = 9334, OUT = join(ROOT, 'medidas');
mkdirSync(OUT, { recursive: true });
const run = (cmd, ...args) => { try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch (e) { return `${e.stdout ?? ''}${e.stderr ?? ''}`.trim(); } };
console.log(cpus()[0].model, `${cpus().length} núcleos`, `${Math.round(totalmem() / 2 ** 30)} GB`, run('sw_vers', '-productVersion'));
console.log('arquitetura:', run('lipo', '-archs', join(APP, 'Contents/MacOS/FlipCut')), '| macOS mínimo:', run('defaults', 'read', join(APP, 'Contents/Info.plist'), 'LSMinimumSystemVersion'));
console.log('assinatura:', run('codesign', '--verify', '--deep', '--strict', APP) || 'íntegra');
const app = spawn(join(APP, 'Contents/MacOS/FlipCut'), [`--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'flipcut-'))}`], { stdio: 'inherit' });
const opened = Date.now();
/** Processador e memória do programa e dos processos dele. */
const load = () => { const rows = run('ps', '-Ao', '%cpu,rss,command').split('\n').filter(l => l.includes('FlipCut.app') && !l.includes(' ps ')).map(l => l.trim().split(/\s+/)); return `${rows.reduce((s, r) => s + Number(r[0].replace(',', '.')), 0).toFixed(0)}% de um núcleo, ${Math.round(rows.reduce((s, r) => s + Number(r[1]), 0) / 1024)} MB`; };

try {
  let browser;
  for (let i = 0; !browser; i++) try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`); } catch (e) { if (i > 480 || app.exitCode !== null) throw new Error(`o programa não respondeu; saída ${app.exitCode ?? 'nenhuma, ainda aberto'}`, { cause: e });
    /* O Rosetta traduz tudo na primeira vez: pode levar minutos. */ await new Promise(ok => setTimeout(ok, 250)); }
  const context = browser.contexts()[0], page = context.pages()[0] ?? await context.waitForEvent('page'), ed = editor(page);
  page.on('console', m => ['error', 'warning'].includes(m.type()) && console.log('  página:', m.text().slice(0, 300)));
  await page.waitForSelector('#home .starts, .fatal', { timeout: 180_000 }).catch(async e => { // o que a pessoa veria no lugar
    console.log('tela no lugar da inicial:', JSON.stringify(await page.evaluate(() => [document.readyState, document.body.innerText.slice(0, 400)]).catch(String)));
    await page.screenshot({ path: join(OUT, 'nao-abriu.png'), timeout: 10_000 }).catch(() => {});
    throw e;
  });
  console.log(`abriu em ${((Date.now() - opened) / 1000).toFixed(1)} s`);
  if (await page.locator('.fatal').count()) { console.log('sem placa de vídeo, o programa explica:', JSON.stringify(await page.textContent('.fatal'))); app.kill(); process.exit(); }
  await skipHome(page);
  await page.selectOption('#language', 'pt');
  console.log('página:', await page.evaluate(async () => {
    const gl = document.createElement('canvas').getContext('webgl2'), ext = gl.getExtension('WEBGL_debug_renderer_info'), codecs = {};
    for (const [name, codec, width, height] of [['H.264 1080p', 'avc1.640028', 1920, 1080], ['H.264 4K', 'avc1.640033', 3840, 2160], ['H.265 4K', 'hvc1.1.6.L153.B0', 3840, 2160], ['H.265 8K', 'hvc1.1.6.L183.B0', 7680, 4320]])
      codecs[name] = (await VideoEncoder.isConfigSupported({ codec, width, height, framerate: 30, bitrate: 2e7, hardwareAcceleration: 'prefer-hardware' })).supported;
    return { placa: gl.getParameter(ext.UNMASKED_RENDERER_WEBGL), nitidez: devicePixelRatio, gravaPelaPlaca: codecs };
  }));

  await step('importa e monta', async () => {
    await ed.import('pronto.webm', 'verde.webm');
    for (let i = 0; i < 6; i++) await page.locator('.card').nth(i % 2).click();
    assert.equal(await page.locator('.lane.main .clip').count(), 6);
  });
  await step('atalhos do MacBook: ⌫ apaga, ⌘Z desfaz, ⌘← e ⌘→ vão às pontas, pinça dá zoom', async () => {
    const count = () => page.locator('.lane.main .clip').count();
    await ed.clip('main', 5).click(); await page.keyboard.press('Backspace'); assert.equal(await count(), 5);
    await page.keyboard.press('Meta+z'); assert.equal(await count(), 6);
    const at = () => page.textContent('#clock').catch(() => '');
    await page.keyboard.press('Meta+ArrowRight'); await page.waitForTimeout(200); const end = await at();
    await page.keyboard.press('Meta+ArrowLeft'); await page.waitForTimeout(200); assert.notEqual(await at(), end);
    const before = await ed.zoom();
    await page.evaluate(() => { const s = document.querySelector('#scroll'), b = s.getBoundingClientRect(); s.dispatchEvent(new WheelEvent('wheel', { deltaY: -40, ctrlKey: true, bubbles: true, cancelable: true, clientX: b.x + 300, clientY: b.y + 20 })); });
    await page.waitForTimeout(200); assert.notEqual(await ed.zoom(), before);
    await page.keyboard.press('Shift+Z');
  });
  await step('toca com cor e efeitos', async () => {
    await ed.clip('main', 0).click();
    await page.click('[data-shelf=effects]');
    for (const name of ['Brilho', 'Grão']) { await page.fill('#shelf [type=search]', name); await page.waitForTimeout(400); await page.locator('#shelf .gallery button').first().click().catch(() => {}); }
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Home');
    const drawn = page.evaluate(() => new Promise(done => { // conta quadros diferentes na tela durante 3 s
      const view = document.querySelector('#view'), small = document.createElement('canvas'), g = small.getContext('2d', { willReadFrequently: true });
      small.width = 32; small.height = 18; let last = '', changes = 0, ticks = 0; const start = performance.now();
      const tick = () => { ticks++; g.drawImage(view, 0, 0, 32, 18); const now = String(g.getImageData(0, 0, 32, 18).data); if (now !== last) { changes++; last = now; } if (performance.now() - start < 3000) requestAnimationFrame(tick); else done({ telaPorSegundo: Math.round(ticks / 3), quadrosNovosPorSegundo: Math.round(changes / 3) }); };
      requestAnimationFrame(tick);
    }));
    await page.keyboard.press('Space');
    console.log('  reprodução:', await drawn, load());
    await page.keyboard.press('k');
  });
  await page.screenshot({ path: join(OUT, `${process.env.MAC_APP ?? process.arch}.png`) });
  await page.waitForTimeout(8000);
  console.log('  parado:', load());
  await ed.stubSavePicker();
  const hevc = await page.evaluate(async () => (await VideoEncoder.isConfigSupported({ codec: 'hvc1.1.6.L153.B0', width: 3840, height: 2160, framerate: 30, bitrate: 2e7 })).supported);
  for (const [name, size, rate, format] of [['1080p 60', 1080, 60, 'mp4-h264'], ['4K 30', 2160, 30, 'mp4-h264'], ['720p 30 H.265', 720, 30, 'mp4-hevc'], ['4K 30 H.265', 2160, 30, 'mp4-hevc']]) if (format === 'mp4-hevc' && !hevc) console.log('  sem gravador de H.265 neste Mac'); else await step(`exporta ${name}`, async () => {
    const seen = page.evaluate(() => new Promise(done => { let best = ''; const id = setInterval(() => { const t = document.querySelector('#exporting')?.textContent ?? '', m = /[\d,.]+ quadros por segundo[^·]*·[^·]*· gravação pel. [^\d]*?(placa de vídeo|CPU)/.exec(t); if (m) best = m[0]; if (/exportado|falhou/.test(document.querySelector('#toast').textContent) && best) { clearInterval(id); done(best); } }, 50); setTimeout(() => { clearInterval(id); done(best); }, 120000); }));
    const start = Date.now();
    // Se passar do tempo, o andamento diz se travou ou se só é lento.
    const watch = setInterval(() => void page.textContent('#exporting').then(s => console.log('  andamento:', /\d+% pronto.{0,140}/.exec(s)?.[0] ?? 'sem números ainda')).catch(() => {}), 20_000);
    try { await ed.export({ format, size, rate }, 'mp4'); } finally { clearInterval(watch); }
    const total = (Date.now() - start) / 1000;
    console.log(`  ${total.toFixed(1)} s |`, await Promise.race([seen, new Promise(ok => setTimeout(() => ok('rápido demais para medir'), 1500))]));
  });
  console.log('  depois de exportar:', load());
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} catch (e) { console.error(e); process.exitCode = 1; } finally { app.kill(); }
process.exit();
