// Painel de áudio: conferência, tratamento da voz, silêncios, ritmo, separação e velocidade sem mudar o tom, pela tela.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor, fixture, step } from './harness.mjs';

const OUT = process.env.E2E_OUT, PORT = 4196, LONG = process.env.CI ? 90_000 : 25_000, RATE = 48_000;
const server = await preview({ root: ROOT, preview: { port: PORT, strictPort: true } });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'pt-BR', deviceScaleFactor: OUT ? 2 : 1 });
const ed = editor(page), shot = name => OUT && page.screenshot({ path: `${OUT}/${name}.png` });
const toast = text => page.waitForFunction(t => new RegExp(t).test(document.querySelector('#toast').textContent), text, { timeout: LONG });
const issues = () => page.$$eval('.sound-issue', all => all.map(e => e.dataset.issue));
const idle = () => page.waitForFunction(() => document.querySelector('.audio-panel .working').hidden, null, { timeout: LONG });
const click = async name => { await page.evaluate(() => { document.querySelector('#toast').textContent = ''; }); await page.click(`[data-${name}]`); };
const count = async () => Number(/clipe: (\d+)/.exec(await page.textContent('.audio-panel section output:not(.slide output)'))?.[1]);
/** WAV estéreo de 16 bits a partir de uma função de tempo e lado. */
function wav(seconds, at) {
  const n = seconds * RATE, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) for (const ch of [0, 1]) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, at(i / RATE, ch))) * 32767), 44 + i * 4 + ch * 2);
  return b;
}
const file = (name, buffer, mimeType = 'audio/wav') => ({ name, mimeType, buffer });
const TONE = 440, tone = (t, level) => Math.sin(2 * Math.PI * TONE * t) * level;

try {
  await page.goto(`http://localhost:${PORT}/?memory=32`);
  await page.evaluate(() => { document.querySelector('#toast').textContent = ''; });
  await page.setInputFiles('#file', [file('lado.wav', wav(6, (t, ch) => ch || t < 1.5 ? 0 : tone(t, 0.03))), file('batida.wav', wav(12, t => tone(t, t % 0.5 < 0.06 ? 0.8 : 0.03)))]);
  await page.waitForFunction(() => document.querySelectorAll('.card').length === 2);
  await ed.card('lado.wav').click();
  await page.click('[data-shelf=audio]');
  await step('mede e avisa: um lado só, baixo e silêncio no começo', async () => {
    await click('listen'); await page.waitForSelector('.audio-panel .measure', { timeout: LONG });
    assert.deepEqual(await issues(), ['oneSide', 'quiet', 'lateStart']);
  });
  await step('põe nos dois lados e acerta o volume', async () => {
    await page.click('[data-fix=oneSide]');
    await page.waitForFunction(() => document.querySelectorAll('.sound-issue').length === 1, null, { timeout: LONG });
    assert.deepEqual(await issues(), ['lateStart']);
    assert.match(await page.textContent('.audio-panel .measure'), /-1[34](,\d)? LUFS/);
  });
  await step('acha os silêncios com limiar ajustável e corta', async () => {
    await ed.clip('audio', 0).click();
    assert.equal(await count(), 1);
    await page.locator('.audio-panel .slide input').nth(2).fill('2'); assert.equal(await count(), 0);
    await page.locator('.audio-panel .slide input').nth(2).fill('0.5');
    await click('cut-silence'); await toast('removidos: 1');
    assert.ok(Math.abs((await ed.clips('audio'))[0].width / await ed.zoom() - 4.62) < 0.1);
    await page.waitForSelector('[data-old]');
  });
  await step('marca as batidas e corta no ritmo', async () => {
    await page.click('[data-shelf=media]'); await ed.card('lado.wav').waitFor();
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
    await ed.import('verde.webm', 'frase.webm'); await ed.seek(0); await ed.card('batida.wav').click(); await ed.card('frase.webm').click(); await ed.card('verde.webm').click(); await ed.card('verde.webm').click();
    await page.click('[data-shelf=audio]');
    await click('beats'); await toast('Batidas marcadas: 1[12]');
    await ed.clip('main', 0).click();
    await ed.clip('main', 2).click(); await click('beat-cuts'); await toast('Cortes no ritmo: [1-9]');
    assert.ok((await ed.clips('main')).length > 3);
    await ed.clip('main', 3).click(); await click('mirror');
    await shot('ritmo');
  });
  await step('deixa pronto de uma vez, compara e desfaz de uma vez', async () => {
    const before = await page.locator('.clip .fx').count();
    await click('ready'); await toast('Falas tratadas: 1'); await idle();
    assert.equal(await page.locator('.clip .fx').count(), before + 1);
    assert.equal(await page.locator('.audio-panel .measure').count(), 1);
    await page.click('[data-plain]'); assert.equal(await page.getAttribute('[data-plain]', 'aria-pressed'), 'true');
    await page.click('[data-plain]'); await shot('audio');
    await page.keyboard.press('Control+z'); assert.equal(await page.locator('.clip .fx').count(), before);
  });
  await step('separa voz e música em duas trilhas, e desfaz', async () => {
    const lanes = await page.locator('.lane.audio').count();
    await ed.clip('main', 0).click();
    await click('separate'); await toast('duas trilhas'); await idle();
    assert.equal(await page.locator('.lane.audio').count(), lanes + 2);
    await shot('separar');
    await page.keyboard.press('Control+z'); assert.equal(await page.locator('.lane.audio').count(), lanes);
  });
  await step('vídeo de referência fica fora do projeto', async () => {
    const chooser = page.waitForEvent('filechooser'); await page.click('[data-study]'); await (await chooser).setFiles(fixture('azul.png').replace('azul.png', 'verde.webm'));
    await page.waitForSelector('.study:not([hidden])');
    await page.click('[data-shelf=media]'); assert.equal(await page.locator('.card').count(), 4);
  });
  await step('velocidade 2x mantém o tom no arquivo exportado', async () => {
    await page.reload(); await page.evaluate(() => localStorage.clear());
    const fresh = await browser.newPage({ locale: 'pt-BR' }), other = editor(fresh);
    await fresh.goto(`http://localhost:${PORT}/?memory=32`); await other.stubSavePicker();
    await fresh.setInputFiles('#file', [file('tom.wav', wav(8, t => tone(t, 0.3)))]);
    await other.card('tom.wav').click(); await other.clip('audio', 0).click();
    await fresh.locator('.row', { hasText: 'Velocidade' }).locator('select').selectOption('2');
    const heard = async () => {
      const bytes = await other.export({ format: 'wav' }, 'wav'), raw = execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-ac', '1', '-ar', String(RATE), '-f', 's16le', 'pipe:1'], { input: bytes, maxBuffer: 1e8 });
      let n = 0; const from = RATE, to = RATE * 3; for (let i = from + 1; i < to; i++) if (raw.readInt16LE(i * 2 - 2) < 0 && raw.readInt16LE(i * 2) >= 0) n++;
      return n / 2;
    };
    assert.ok(Math.abs(await heard() - TONE * 2) < 5, 'sem manter o tom, dobra');
    await fresh.locator('label', { hasText: 'Manter o tom da voz' }).locator('input').check();
    const kept = await heard(); assert.ok(Math.abs(kept - TONE) < 6, `tom mantido: ${kept}`);
    assert.deepEqual(other.problems, []);
  });
  assert.deepEqual(ed.problems, []);
  console.log('Tudo certo.');
} catch (e) { console.error(e); if (OUT) await shot('erro-som'); process.exitCode = 1; } finally { await browser.close(); await server.close(); }
