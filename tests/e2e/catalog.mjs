// Compila e confere, na placa de vídeo, cada efeito, transição, mistura, visual de cor e cena 3D do catálogo. Uso: catalog.mjs [effects|transitions|look|scenes]; SHARD=0/2 confere só metade
import assert from 'node:assert/strict';
import { step } from './harness.mjs';
import { checkAll, openCatalog } from './catalog-server.mjs';

const [shard, shards] = (process.env.SHARD ?? '0/1').split('/').map(Number), mine = list => list.filter((_, i) => i % shards === shard);
const only = process.argv[2], wants = name => !only || only === name;
const passes = (page, kind, name) => step(name, async () => {
  assert.deepEqual(await checkAll(page, kind, shard, shards), []);
  console.log(`  ${(await page.evaluate(() => window.bench.count()))[kind]} no catálogo${shards > 1 ? `, parte ${shard + 1} de ${shards}` : ''}`);
});
const open = [];
const start = async (...args) => { const c = await openCatalog(...args); open.push(c); return c.page; };
try {
  if (!only || only !== 'scenes') {
    const page = await start();
    if (wants('effects')) await passes(page, 'effects', 'todo efeito compila, muda a imagem e não gera valores inválidos');
    if (wants('transitions')) await passes(page, 'transitions', 'toda transição começa no clipe que sai e termina no que entra');
    if (wants('look')) for (const [kind, name] of [['blends', 'todo modo de mistura funciona'], ['grading', 'nós, curvas, janelas, qualificador e visuais']]) await step(name, async () => {
      assert.deepEqual((await page.evaluate(k => window.bench[k](), kind)).problems, []);
    });
  }
  if (wants('scenes')) {
    const page = await start(Number(process.env.PORT ?? 4190) + 10, 'tests/e2e/scenes.html');
    await step('toda cena 3D aparece e sai igual ao redesenhar', async () => {
      const ids = mine(await page.evaluate(() => window.bench.ids())), problems = [];
      for (let i = 0; i < ids.length; i += 10) problems.push(...await page.evaluate(x => window.bench.check(x), ids.slice(i, i + 10)));
      assert.deepEqual(problems, []);
      console.log(`  ${ids.length} conferidas`);
    });
  }
  console.log('Tudo certo.');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally { for (const c of open) await c.close(); }
