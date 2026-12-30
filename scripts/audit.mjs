// Relatório simples de cada versão: falhas conhecidas nas bibliotecas, licenças e o SHA-256 de cada instalador.
// Uso: node scripts/audit.mjs relatorio.md [pasta dos instaladores]   |   node scripts/audit.mjs --notas notas.md
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Licenças que permitem distribuir o programa junto com a biblioteca, com crédito. */
const FINE = /^(MIT|MIT-0|ISC|0BSD|Apache-2\.0|BSD-[23]-Clause|Zlib|Unlicense|CC0-1\.0|BlueOak-1\.0\.0|MPL-2\.0|Python-2\.0|CC-BY-4\.0|WTFPL|OFL-1\.1)$/;
export const isFine = license => license.replaceAll(/[()]/g, '').split(' OR ').some(l => l.split(' AND ').every(x => FINE.test(x.trim())));

/** Vêm junto com uma biblioteca, mas o instalador não as leva: só servem fora do navegador. */
const LEFT_OUT = /^(@img\/|sharp$|onnxruntime-node$)/;
/** Bibliotecas do arquivo de travas, separadas entre as que vão no programa e as que só servem para montá-lo. */
export function libraries(lock) {
  return Object.entries(lock.packages).filter(([path]) => path).map(([path, p]) => ({ name: path.slice(path.lastIndexOf('node_modules/') + 13), version: p.version, license: typeof p.license === 'string' ? p.license : 'não informada', shipped: !p.dev && !p.devOptional })).map(l => ({ ...l, shipped: l.shipped && !LEFT_OUT.test(l.name) }));
}
/** A parte do histórico que fala de uma versão. */
export function notesFor(text, version) {
  const start = text.indexOf(`## ${version}`);
  if (start < 0) throw new Error(`docs/NOVIDADES.md não fala da ${version}`);
  const end = text.indexOf('\n## ', start + 3);
  return text.slice(start, end < 0 ? undefined : end).trim();
}
const hash = path => new Promise((ok, fail) => { const h = createHash('sha256'); createReadStream(path).on('data', d => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', fail); });

async function main([out, extra]) {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  if (out === '--notas') {
    writeFileSync(extra, `${notesFor(readFileSync('docs/NOVIDADES.md', 'utf8'), version).replaceAll('](LINHA-DE-COMANDO.md)', '](https://github.com/matheus1906-hash/FlipCut/blob/main/docs/LINHA-DE-COMANDO.md)')}\n\n[Como instalar, e por que o Windows e o Mac avisam na primeira vez](https://github.com/matheus1906-hash/FlipCut#instalar)\n`);
    return;
  }
  const audit = JSON.parse(spawnSync('npm', ['audit', '--json'], { encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 1 << 26 }).stdout);
  if (!audit.metadata?.vulnerabilities) throw new Error(`a conferência de falhas não respondeu: ${JSON.stringify(audit).slice(0, 300)}`);
  const v = audit.metadata.vulnerabilities, all = libraries(JSON.parse(readFileSync('package-lock.json', 'utf8'))), odd = all.filter(l => !isFine(l.license)), count = new Map();
  for (const l of all) count.set(l.license, (count.get(l.license) ?? 0) + 1);
  const files = extra ? readdirSync(extra, { recursive: true, withFileTypes: true }).filter(f => f.isFile() && /\.(exe|dmg|zip|deb|AppImage)$/.test(f.name)).map(f => [f.name, join(f.parentPath, f.name)]) : [];
  const sums = await Promise.all(files.sort().map(async ([name, path]) => `| ${name} | \`${await hash(path)}\` |`));
  writeFileSync(out, [`# FlipCut ${version}: relatório de segurança`, '', `Gerado sozinho em ${new Date().toISOString().slice(0, 10)}, ao montar esta versão.`, '',
    '## Falhas conhecidas nas bibliotecas', '', v.total ? `Críticas: ${v.critical}. Altas: ${v.high}. Médias: ${v.moderate}. Baixas: ${v.low + v.info}. Uma versão com falha média ou pior não é publicada.` : 'Nenhuma falha conhecida hoje, segundo o banco público do npm.', '',
    '## Licenças', '', `${all.length} bibliotecas: ${all.filter(l => l.shipped).length} usadas pelo programa; as outras só servem para montá-lo e testá-lo.`, '', '| Licença | Bibliotecas |', '| --- | --- |', ...[...count].sort((a, b) => b[1] - a[1]).map(([l, n]) => `| ${l} | ${n} |`), '',
    odd.length ? `Pedem leitura de uma pessoa: ${odd.map(l => `${l.name} (${l.license}${l.shipped ? '' : ', não vai no instalador'})`).join(', ')}.` : 'Todas permitem distribuir junto com o programa, com crédito.', '',
    ...sums.length ? ['## Instaladores', '', 'Se o SHA-256 do arquivo que você baixou for igual a este, ele não foi alterado no caminho.', '', '| Arquivo | SHA-256 |', '| --- | --- |', ...sums, ''] : []].join('\n'));
  const bad = odd.filter(l => l.shipped);
  if (bad.length) { console.error(`Licença a conferir antes de publicar: ${bad.map(l => `${l.name} (${l.license})`).join(', ')}`); process.exitCode = 1; }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
