// Toca cada efeito e predefinição de som de verdade e confere o resultado.
import assert from 'node:assert/strict';
import { openCatalog } from './catalog-server.mjs';
import { step } from './harness.mjs';

const { page, close } = await openCatalog(Number(process.env.PORT ?? 4193), 'tests/e2e/audio.html');
try {
  const total = await page.evaluate(() => window.bench.count()), part = await page.evaluate(() => window.bench.part);
  const only = process.argv[2];
  for (const [kind, name] of [['effects', 'todo efeito de som age, sem silêncio nem estouro'], ['runaways', 'nenhum efeito cresce sozinho depois que o som acaba'], ['presets', 'toda predefinição de som age']]) {
    if (only && only !== kind) continue;
    await step(`${name} (${total[kind]})`, async () => {
      const problems = [];
      for (let from = 0; from < total[kind]; from += part) problems.push(...await page.evaluate(([k, f]) => window.bench[k](f), [kind, from]));
      assert.deepEqual(problems, []);
    });
  }
  if (!only || only === 'desk') await step('a mesa soma, envia, abaixa, automatiza e equaliza como prometido', async () => { assert.deepEqual(await page.evaluate(() => window.bench.desk()), []); });
  if (!only || only === 'seams') await step('blocos da exportação se emendam sem estalos', async () => {
    assert.deepEqual(await page.evaluate(() => window.bench.seams(['reverb-hall', 'echo', 'tape-echo', 'chorus', 'flanger', 'phaser', 'tremolo', 'auto-wah', 'robot', 'slicer', 'pitch', 'rotary', 'compressor', 'eq-graphic', 'vocoder', 'talk-wah', 'freq-shift', 'beat-repeat', 'reverse-chunks', 'glitch', 'noise-vinyl', 'noise-rain', 'tape-wobble', 'record-stop', 'pump', 'gate-pattern', 'three-band', 'sub-octave', 'granular', 'chord-resonator', 'echo-pattern', 'echo-shy', 'tape-worn', 'orbit', 'mono-to-wide'])), []);
  });
  console.log('Tudo certo.');
} catch (e) { console.error(e.message.slice(0, 6000)); process.exitCode = 1; } finally { await close(); }
