// Abre o app com opções de vídeo diferentes e fotografa a tela do Windows em cada uma.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
const [exe, out, image] = process.argv.slice(2);
const wait = ms => new Promise(ok => setTimeout(ok, ms));
const SW = ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'];
const cases = { padrao: [], warp: ['--use-angle=d3d11-warp'], 'sw-sem-dcomp': [...SW, '--disable-direct-composition'], 'sw-composicao-cpu': [...SW, '--disable-gpu-compositing'], 'padrao-composicao-cpu': ['--disable-gpu-compositing', '--enable-unsafe-swiftshader'] };
let port = 9400;
for (const [name, flags] of Object.entries(cases)) {
  const app = spawn(exe, [`--remote-debugging-port=${++port}`, '--lang=pt-BR', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'demo-'))}`, ...flags], { stdio: 'ignore' });
  try {
    let b; for (let i = 0; !b; i++) { try { b = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); } catch (e) { if (i > 40) throw e; await wait(400); } }
    const page = b.contexts()[0].pages()[0]; page.setDefaultTimeout(15000);
    await page.waitForSelector('#cmd-play');
    await page.setInputFiles('#file', image); await page.locator('.card').first().click(); await wait(2500);
    const gl = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const e = g?.getExtension('WEBGL_debug_renderer_info'); return g ? g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER) : 'sem webgl2'; });
    const fps = await page.evaluate(() => new Promise(ok => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t < 2000 ? requestAnimationFrame(f) : ok(n / 2); }; requestAnimationFrame(f); }));
    console.log(name, '|', gl, '|', fps, 'qps |', await page.textContent('#toast'));
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'gdigrab', '-i', 'desktop', '-frames:v', '1', join(out, `${name}.png`)]);
    await b.close().catch(() => {});
  } catch (e) { console.log(name, 'falhou:', String(e.message).slice(0, 300)); }
  app.kill(); await wait(2000);
}
process.exit();
