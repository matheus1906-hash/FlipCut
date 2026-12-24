// Desenha as prévias (parada e animada) de cenas, modelos e vídeos de exemplo. Precisa do ffmpeg. Uso: node scripts/build-stills.mjs [ids…]
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openCatalog } from '../tests/e2e/catalog-server.mjs';
import { ROOT } from '../tests/e2e/harness.mjs';

const FRAMES = 13, only = new Set(process.argv.slice(2)), out = join(ROOT, 'public/stills'), tmp = mkdtempSync(join(tmpdir(), 'previas-'));
mkdirSync(out, { recursive: true });
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
const pack = (id, files) => {
  files.forEach((data, i) => writeFileSync(join(tmp, `${id}-${i}.png`), data));
  ffmpeg('-i', join(tmp, `${id}-0.png`), '-c:v', 'libwebp', '-quality', '72', join(out, `${id}.webp`));
  ffmpeg('-framerate', '6', '-start_number', '1', '-i', join(tmp, `${id}-%d.png`), '-c:v', 'libwebp_anim', '-loop', '0', '-quality', '38', '-compression_level', '6', join(out, `${id}-a.webp`));
};
const { page, close } = await openCatalog(4196, 'tests/e2e/stills.html');
try {
  const ids = await page.evaluate(() => window.bench.ids());
  for (const [id, file] of ids.videos) {
    const source = join(ROOT, 'public/samples', file), dir = join(tmp, id);
    mkdirSync(dir);
    ffmpeg('-i', source, '-vf', 'fps=2,scale=480:-2', join(dir, '%03d.jpg'));
    const names = readdirSync(dir).sort(), data = names.map(n => readFileSync(join(dir, n)));
    await page.evaluate(([i, urls]) => window.bench.load(i, urls, 1280, 720), [id, data.map(d => `data:image/jpeg;base64,${d.toString('base64')}`)]);
    const small = Array.from({ length: FRAMES }, (_, i) => { const to = join(tmp, `s-${id}-${i}.png`); ffmpeg('-i', join(dir, names[Math.floor((i ? (i - 0.5) / (FRAMES - 1) : 0.4) * names.length)]), '-vf', 'scale=240:135', to); return readFileSync(to); });
    pack(id, small);
  }
  for (const id of [...ids.scenes, ...ids.templates]) if (!only.size || only.has(id)) pack(id, (await page.evaluate(([i, n]) => window.bench.draw(i, n), [id, FRAMES])).map(u => Buffer.from(u.split(',')[1], 'base64')));
} finally { await close(); rmSync(tmp, { recursive: true }); }
console.log(`${readdirSync(out).length} prévias`);
