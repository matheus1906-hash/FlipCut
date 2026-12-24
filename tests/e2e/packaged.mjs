// Abre o app já empacotado, como o usuário recebe, e faz uma exportação.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ROOT, SOFTWARE_GPU, editor, inspect, inspectWithoutFfprobe, step } from './harness.mjs';

const PORT = 9333;
const path = [
  'linux-unpacked/flipcut', 'win-unpacked/FlipCut.exe',
  `${process.arch === 'arm64' ? 'mac-arm64' : 'mac'}/FlipCut.app/Contents/MacOS/FlipCut`,
].map(p => join(ROOT, 'release', p)).find(existsSync);
assert.ok(path, 'app não empacotado: rode "npm run dist" antes');

// Instalar o ffmpeg no Mac do GitHub leva mais tempo que todo o resto.
const check = process.platform === 'darwin' || process.env.NO_FFPROBE ? inspectWithoutFfprobe : inspect;
const profile = await mkdtemp(join(tmpdir(), 'flipcut-'));
const app = spawn(path, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, ...SOFTWARE_GPU], { stdio: 'inherit' });

async function connect() {
  for (let i = 0; ; i++) {
    try { return await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`); } catch (e) {
      if (i > 60) throw e;
      await new Promise(ok => setTimeout(ok, 500));
    }
  }
}

try {
  const browser = await connect();
  const [context] = browser.contexts();
  const page = context.pages()[0] ?? await context.waitForEvent('page');
  const ed = editor(page);
  await step('abre a tela de edição', () => page.waitForSelector('#cmd-play', { timeout: 30_000 }));
  await step('todos os idiomas aparecem completos', async () => {
    for (const id of ['en', 'es', 'fr', 'de', 'ja', 'zh', 'pt']) {
      await page.selectOption('#language', id);
      assert.doesNotMatch(await page.textContent('body'), /undefined/, id);
    }
  });
  // O app abre no idioma do sistema; os testes procuram os textos em português.
  await page.selectOption('#language', 'pt');
  await step('edita e exporta', async () => {
    await ed.import('fala.webm');
    await ed.card('fala.webm').click();
    await page.locator('.row', { hasText: 'Duração' }).locator('input').fill('0.5');
    await page.keyboard.press('Enter');
    await ed.stubSavePicker();
    const file = join(profile, 'saida.mp4');
    await writeFile(file, await ed.export({ format: 'mp4-h264', size: 1080, rate: 60 }, 'mp4'));
    assert.deepEqual({ ...await check(file), duration: 0 }, { video: 'h264 1920x1080', packets: 30, audio: 'aac', duration: 0 });
  });
  await step('faz legenda automática com o modelo que veio no instalador', async () => {
    await ed.import('frase.webm');
    await ed.card('frase.webm').click();
    await page.click('#cmd-captions');
    await page.locator('#captioning .row', { hasText: 'Transcrição' }).locator('select').selectOption('whisper-base');
    await page.locator('#captioning .primary').click();
    await page.waitForFunction(() => [...document.querySelectorAll('.lane .clip')].some(c => c.title.includes('objetivo')), null, { timeout: 120_000 });
  });
  await step('não pode ser usado como interpretador de código', async () => {
    const output = await new Promise(done => execFile(path, ['-e', 'console.log("INVADIDO")'],
      { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 4000 }, (_e, out) => done(out)));
    assert.doesNotMatch(String(output), /INVADIDO/);
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally { app.kill(); }
process.exit();
