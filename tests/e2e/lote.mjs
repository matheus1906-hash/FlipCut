// Lote pela linha de comando: o programa de computador prepara a pasta sozinho, sem janela, sem rede e sem publicar.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { ROOT, SOFTWARE_GPU, fixture, inspect, inspectWithoutFfprobe, packagedApp, step } from './harness.mjs';

// Com "pacote", usa o programa já empacotado; sem isso, o código deste diretório.
const packaged = process.argv[2] === 'pacote' ? packagedApp() : null, program = packaged ?? createRequire(import.meta.url)('electron'), look = process.platform === 'darwin' || process.env.NO_FFPROBE ? inspectWithoutFfprobe : inspect;
if (process.argv[2]) assert.ok(packaged, 'app não empacotado: rode "npm run dist" antes');
const dir = mkdtempSync(join(tmpdir(), 'flipcut-e2e-lote-')), input = join(dir, 'entrada'), out = join(dir, 'saída da vovó');
mkdirSync(input);
/** Roda e devolve o código de saída e o que foi escrito. */
const run = (...args) => new Promise(ok => execFile(program, [...packaged ? [] : [ROOT], ...SOFTWARE_GPU, ...args], { timeout: 240_000 }, (e, stdout, stderr) => ok({ code: e ? e.code ?? 'parou' : 0, stdout, stderr })));
const report = path => JSON.parse(readFileSync(path, 'utf8'));

await step('explica o uso e recusa pedido errado', async () => {
  const [help, wrong] = await Promise.all([run('--ajuda'), run(`--lote=${input}`)]);
  assert.equal(help.code, 0); if (process.platform !== 'win32') assert.match(help.stdout, /--relatorio/);
  assert.equal(wrong.code, 2);
});
// Dois segundos: sem placa de vídeo, cada segundo de vídeo em pé leva uns dez para gravar.
copyFileSync(fixture('verde.webm'), join(input, 'bella no parque.webm'));
copyFileSync(fixture('azul.png'), join(input, 'foto.png'));
copyFileSync(fixture('verde.webm'), join(input, 'caneca.webm'));
writeFileSync(join(input, 'caneca.json'), JSON.stringify({ modelo: 'find', achado: { numero: '7', produto: 'Caneca térmica', preco: 'R$ 39,90', link: 'https://loja.com.br/caneca' } }));

await step('só conferir não grava vídeo e diz o que falta', async () => {
  const path = join(dir, 'conferir.json'), { code, stdout } = await run(`--lote=${input}`, '--modelo=bella', `--saida=${out}`, `--relatorio=${path}`, '--conferir');
  assert.equal(code, 3, stdout);
  const { itens, resumo } = report(path);
  assert.deepEqual(resumo, { prontos: 1, pendentes: 1, falhas: 0 });
  assert.match(itens.find(i => i.arquivo === 'caneca.webm').motivos.join(), /Confira preço e link/);
  assert.deepEqual(readdirSync(out), []);
});
await step('prepara vídeo, capa, legenda, textos e dados, e segura o achado não conferido', async () => {
  const began = Date.now(), { code, stdout, stderr } = await run(`--lote=${input}`, '--modelo=bella', `--saida=${out}`, '--canais=shorts', '--precisao=rapida', '--enquadrar=face');
  assert.equal(code, 3, stdout + stderr.slice(-2000));
  const r = report(join(out, 'relatorio.json')), done = r.itens.find(i => i.arquivo === 'bella no parque.webm'), [day] = readdirSync(out).filter(n => /^\d{4}-/.test(n)), files = readdirSync(join(out, day));
  assert.equal(done.estado, 'pronto', JSON.stringify(done));
  assert.equal(r.aprovado, false); assert.equal(r.codigo, 3);
  const [c] = done.canais;
  assert.equal(c.video, `${day} - Bella no parque - YouTube Shorts.mp4`);
  assert.match(c.sha256, /^[0-9a-f]{64}$/);
  assert.match(done.avisos.join(), /não tem som/);
  for (const end of ['.mp4', '.jpg', '.txt', '.json']) assert.ok(files.some(f => f.endsWith(end)), `${end}: ${files}`);
  assert.ok(!files.some(f => f.endsWith('.parte')), `${files}`);
  assert.ok(!files.some(f => /aneca/.test(f)), 'o achado não conferido não pode sair');
  const seen = await look(join(out, day, c.video));
  assert.match(seen.video, /h264 \d+x\d+/); assert.ok(seen.packets > 10);
  const pack = report(join(out, day, c.video.replace('.mp4', '.json')));
  assert.equal(pack.aprovado, false); assert.equal(pack.titulo, 'Bella no parque');
  console.log(`  ${Math.round((Date.now() - began) / 1000)} s; ${stdout.trim().split('\n').at(-1)}; ${seen.video}, ${seen.duration} s`);
});
await step('modelo desconhecido termina com erro e relatório', async () => {
  const path = join(dir, 'erro.json'), { code } = await run(`--lote=${input}`, '--modelo=nada', `--saida=${out}`, `--relatorio=${path}`);
  assert.equal(code, 1); assert.match(report(path).erro, /modelo desconhecido/i);
});
