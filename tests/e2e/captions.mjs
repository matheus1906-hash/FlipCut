// Legenda automática no app de verdade, com a rede bloqueada: voz real entra, texto certo sai no tempo certo.
import assert from 'node:assert/strict';
import { editor, launchApp, skipHome, step } from './harness.mjs';

const LIMIT = 150_000;
const OUT = process.env.E2E_OUT;
const MODELS = (process.env.MODELS ?? 'whisper-base,whisper-small').split(',');
const app = await launchApp();
try {
  const page = await app.firstWindow();
  const ed = editor(page);
  await skipHome(page);
  const captions = () => page.$$eval('.lane .clip', els => els.map(e => ({ text: e.title, left: parseFloat(e.style.left) })).filter(c => !c.text.endsWith('.webm')));
  const create = async (options, answer = /Legendas criadas/, onCheck = async () => {}) => {
    await page.click('[data-shelf=media]');
    await page.click('#cmd-captions');
    for (const [label, value] of Object.entries(options)) await page.locator('#captioning .row', { hasText: label }).locator('select').selectOption(value);
    if (OUT) await page.screenshot({ path: `${OUT}/legendas-janela.png` });
    await page.evaluate(() => { document.querySelector('#toast').textContent = ''; });
    await page.locator('#captioning .primary').click();
    await page.waitForFunction(() => /[Ll]egendas criadas|fala/.test(document.querySelector('#toast').textContent) || document.querySelector('#captioning h2')?.textContent === 'Confira antes de criar', null, { timeout: LIMIT });
    if (await page.locator('#captioning h2', { hasText: 'Confira' }).count()) { await onCheck(); await page.locator('#captioning .primary').click(); }
    await page.waitForFunction(() => /[Ll]egendas|fala/.test(document.querySelector('#toast').textContent), null, { timeout: LIMIT });
    assert.match(await page.textContent('#toast'), answer);
  };

  await step('sem clipe com som, o comando fica desligado', async () => {
    assert.equal(await page.locator('#cmd-captions').isDisabled(), true);
  });
  await ed.import('fala.webm', 'frase.webm');
  await ed.card('fala.webm').click();
  await page.waitForFunction(() => document.querySelectorAll('.lane.main .clip').length === 1);
  await step('o app libera memória dividida entre núcleos', async () => assert.equal(await page.evaluate(() => crossOriginIsolated), true));
  await step('cancelar no meio não cria nada', async () => {
    await page.click('#cmd-captions');
    await page.locator('#captioning .primary').click();
    await page.waitForTimeout(800);
    await page.locator('#captioning button', { hasText: 'Cancelar' }).click();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#captioning').count(), 0);
    assert.deepEqual(await captions(), []);
  });
  // Som sem fala não pode virar texto inventado nem decidir o idioma do resto do projeto.
  await step('som sem fala não gera legendas', async () => {
    await create({ 'Transcrição': 'whisper-base', 'Onde': 'clip' }, /Nenhuma fala/);
    assert.deepEqual(await captions(), []);
    await ed.card('frase.webm').click(); // entra depois do clipe sem fala
    await page.waitForFunction(() => document.querySelectorAll('.lane.main .clip').length === 2);
  });
  for (const model of MODELS) {
    await step(`${model} descobre o português e escreve a frase`, async () => {
      const began = Date.now();
      let checked = false;
      await create({ 'Transcrição': model, 'Idioma falado': '' }, undefined, async () => {
        // O idioma descoberto aparece antes de qualquer mudança no projeto.
        assert.equal(await page.locator('#captioning .row', { hasText: 'Idioma detectado' }).locator('select').inputValue(), 'pt');
        checked = true;
      });
      assert.ok(checked, 'a detecção deveria pedir confirmação');
      const got = await captions(), text = got.map(c => c.text).join(' ').toLowerCase();
      if (OUT) await page.screenshot({ path: `${OUT}/legendas-${model}.png` });
      console.log(`  ${((Date.now() - began) / 1000).toFixed(1)} s: ${text}`);
      for (const words of ['objetivo principal da ciência', 'entender como o mundo funciona', 'método científico']) assert.ok(text.includes(words), words);
      assert.ok(got.length >= 4, `${got.length} legendas`);
      // A voz começa perto de 1,4 s. O vídeo, de 11,8 s, dá a escala da linha do tempo.
      const video = (await ed.clips('main'))[1], scale = video.width / 11.82;
      const first = (Math.min(...got.map(c => c.left)) - video.left) / scale;
      assert.ok(first > 1 && first < 1.8, `começo em ${first}`);
    });
  }
  if (OUT) { await page.screenshot({ path: `${OUT}/legendas.png` }); }
  await step('criar de novo substitui, e desfazer volta', async () => {
    const before = await captions();
    await create({ 'Transcrição': 'whisper-base', 'Estilo': 'phrases' });
    const after = await captions();
    assert.ok(after.length < before.length, `${before.length} → ${after.length}`);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await captions(), before);
  });
  assert.deepEqual(ed.problems, []);
} finally { await app.close(); }
