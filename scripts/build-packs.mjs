// Monta os pacotes de plugins abertos que vêm com o FlipCut: só entram os que compilam e fazem o que prometem.
// Uso: node scripts/build-packs.mjs <pasta do gl-transitions> <pasta do ISF-Files/ISF>
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { checkAll, openCatalog } from '../tests/e2e/catalog-server.mjs';

const [transitionsFolder, isfFolder] = process.argv.slice(2);
const read = async (folder, extension, skip = () => false) => Promise.all((await readdir(folder)).filter(f => f.endsWith(extension) && !skip(f))
  .map(async name => ({ name, text: await readFile(join(folder, name), 'utf8') })));
const files = [...await read(join(transitionsFolder, 'transitions'), '.glsl'),
  ...await read(isfFolder, '.fs', f => existsSync(join(isfFolder, f.replace(/fs$/, 'vs'))) || /test|mask/i.test(f))];

const { page, close } = await openCatalog(4190, 'tests/e2e/catalog.html');
try {
  const { effects, transitions, refused } = await page.evaluate(f => window.bench.load(f), files);
  const problems = [...await checkAll(page, 'effects'), ...await checkAll(page, 'transitions')];
  const bad = new Set(problems.map(p => p.split(':')[0]));
  const good = types => types.filter(t => !bad.has(t.id)).sort((a, b) => a.label.localeCompare(b.label));
  for (const [name, types] of Object.entries({ effects, transitions })) {
    const kept = good(types);
    await writeFile(new URL(`../src/core/catalog/packs/${name}.json`, import.meta.url), `[\n${kept.map(t => JSON.stringify(t)).join(',\n')}\n]\n`);
    console.log(`${name}: ${kept.length} de ${types.length}`);
  }
  console.log([...refused, ...problems].map(p => p.slice(0, 200)).join('\n'));
} finally { await close(); }
