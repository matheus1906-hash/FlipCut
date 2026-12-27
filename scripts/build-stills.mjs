// Desenha as prévias (parada e animada) de cenas, modelos e vídeos de exemplo. Precisa do ffmpeg. Uso: node scripts/build-stills.mjs [ids…]
// SHARD=0/4 divide o trabalho entre processos.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openCatalog } from '../tests/e2e/catalog-server.mjs';
import { ROOT } from '../tests/e2e/harness.mjs';

const FRAMES = 13, [shard, shards] = (process.env.SHARD ?? '0/1').split('/').map(Number), mine = (_, i) => i % shards === shard;
const only = new Set(process.argv.slice(2)), out = join(ROOT, 'public/stills'), tmp = mkdtempSync(join(tmpdir(), 'previas-'));
mkdirSync(join(out, 'modelos'), { recursive: true });
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
const pack = (id, files, folder = out) => {
  files.forEach((data, i) => writeFileSync(join(tmp, `${id}-${i}.png`), data));
  ffmpeg('-i', join(tmp, `${id}-0.png`), '-c:v', 'libwebp', '-quality', '72', join(folder, `${id}.webp`));
  ffmpeg('-framerate', '6', '-start_number', '1', '-i', join(tmp, `${id}-%d.png`), '-c:v', 'libwebp_anim', '-loop', '0', '-quality', '38', '-compression_level', '6', join(folder, `${id}-a.webp`));
};
const { page, close } = await openCatalog(4196 + shard, 'tests/e2e/stills.html');
try {
  if (!shard && (!only.size || only.has('capa'))) writeFileSync(join(ROOT, 'public/capa.webp'), Buffer.from((await page.evaluate(() => window.bench.cover())).split(',')[1], 'base64'));
  const ids = await page.evaluate(() => window.bench.ids());
  for (const [id, file] of ids.videos) {
    const source = join(ROOT, 'public/samples', file), dir = join(tmp, id);
    mkdirSync(dir);
    ffmpeg('-i', source, '-vf', 'fps=2,scale=480:-2', join(dir, '%03d.jpg'));
    const names = readdirSync(dir).sort(), data = names.map(n => readFileSync(join(dir, n)));
    await page.evaluate(([i, urls]) => window.bench.load(i, urls, 1280, 720), [id, data.map(d => `data:image/jpeg;base64,${d.toString('base64')}`)]);
    const small = Array.from({ length: FRAMES }, (_, i) => { const to = join(tmp, `s-${id}-${i}.png`); ffmpeg('-i', join(dir, names[Math.floor((i ? (i - 0.5) / (FRAMES - 1) : 0.4) * names.length)]), '-vf', 'scale=240:135', to); return readFileSync(to); });
    if (!shard && !only.size) pack(id, small);
  }
  const wanted = id => !only.size || only.has(id), bytes = urls => urls.map(u => Buffer.from(u.split(',')[1], 'base64'));
  for (const id of [...ids.scenes, ...ids.templates].filter(wanted).filter(mine)) pack(id, bytes(await page.evaluate(([i, n]) => window.bench.draw(i, n), [id, FRAMES])));
  // Modelos por tema: uma imagem de cada, e uma prévia animada por técnica.
  const themed = ids.themed.filter(([id, technique]) => wanted(id) || only.has(technique)), first = new Map(themed.map(([id, technique]) => [technique, id]).reverse());
  const work = themed.filter(mine);
  await page.evaluate(list => window.bench.loadPhotos(list), [...work.map(x => x[0]), ...first.values()]);
  for (const [id] of work) writeFileSync(join(out, 'modelos', `${id}.webp`), bytes(await page.evaluate(i => window.bench.draw(i, 1, 'image/webp'), id))[0]);
  for (const [technique, id] of [...first].filter(mine)) { pack(technique, bytes(await page.evaluate(([i, n]) => window.bench.draw(i, n), [id, FRAMES])), join(out, 'modelos')); rmSync(join(out, 'modelos', `${technique}.webp`)); }
} finally { await close(); rmSync(tmp, { recursive: true }); }
console.log(`${readdirSync(out).length} prévias`);
