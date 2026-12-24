// Só no Windows: instala, cria um projeto e atualiza do mesmo jeito que o programa faz. O projeto precisa continuar lá. Mexe na instalação e nos dados do FlipCut: é para o servidor de testes.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ROOT, SOFTWARE_GPU, step } from './harness.mjs';

assert.ok(process.platform === 'win32' && process.env.CI, 'só roda no Windows do servidor de testes');
const PORT = 9444, NAME = 'Projeto de antes';
const setup = join(ROOT, 'release', readdirSync(join(ROOT, 'release')).find(f => /^FlipCut-.*-win-x64\.exe$/.test(f)));
const exe = join(process.env.LOCALAPPDATA, 'Programs', 'flipcut', 'FlipCut.exe');
const wait = ms => new Promise(ok => setTimeout(ok, ms));
const running = () => execFileSync('tasklist', ['/FI', 'IMAGENAME eq FlipCut.exe', '/NH'], { encoding: 'utf8' }).includes('FlipCut.exe');
const until = async (what, test, seconds = 90) => { for (let i = 0; i < seconds * 2; i++) { if (await test()) return; await wait(500); } throw new Error(`demorou demais: ${what}`); };

async function open() {
  spawn(exe, [`--remote-debugging-port=${PORT}`, ...SOFTWARE_GPU], { detached: true, stdio: 'ignore' }).unref();
  let browser;
  await until('abrir o programa', async () => { try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`); return true; } catch { return false; } });
  const [context] = browser.contexts(), page = context.pages()[0] ?? await context.waitForEvent('page');
  await page.waitForSelector('#home .starts', { timeout: 60_000 });
  return { page, quit: async () => { const cdp = await browser.newBrowserCDPSession(); void cdp.send('Browser.close').catch(() => {}); await wait(1000); } }; // fechado, o programa não responde mais
}

try {
  await step('instala sem perguntas', async () => {
    execFileSync(setup, ['/S'], { timeout: 180_000 });
    await until('o programa aparecer', () => existsSync(exe));
  });
  const before = statSync(exe).ctimeMs;
  await step('atualiza com o programa aberto e volta sozinho', async () => {
    const { page, quit } = await open();
    await page.click('[data-format="9:16"]');
    await page.waitForSelector('#home', { state: 'hidden' });
    await page.waitForTimeout(1500);
    await page.click('#go-home');
    await page.locator('#home article button.icon').first().click();
    await page.click('[data-do=rename]');
    await page.fill('dialog.share input', NAME);
    await page.click('dialog.share .primary');
    await page.locator('#home article b', { hasText: NAME }).waitFor();
    await page.waitForTimeout(1000);
    // Igual a Updater.install: chama o instalador e fecha.
    spawn(setup, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
    await quit();
    await until('trocar os arquivos', () => existsSync(exe) && statSync(exe).ctimeMs !== before, 180);
    await until('abrir de novo', running, 120);
    await wait(5000);
  });
  await step('o projeto continua lá depois de atualizar', async () => {
    execFileSync('taskkill', ['/IM', 'FlipCut.exe']);
    await until('fechar', () => !running(), 30).catch(() => execFileSync('taskkill', ['/F', '/T', '/IM', 'FlipCut.exe']));
    await wait(1000);
    const { page, quit } = await open();
    await page.locator('#home article b', { hasText: NAME }).waitFor({ timeout: 30_000 });
    await quit();
  });
  console.log('Tudo certo.');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
process.exit();
