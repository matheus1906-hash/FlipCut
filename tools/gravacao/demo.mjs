// Usa o FlipCut como uma pessoa usaria, com a tela sendo gravada. Argumentos: executável, pasta de mídias, pasta de saída.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { createRequire } from 'node:module';

const [exe, media, out, repo, ...extra] = process.argv.slice(2);
const { chromium } = createRequire(join(repo, 'package.json'))('playwright');
const WIN = process.platform === 'win32';
const wait = ms => new Promise(ok => setTimeout(ok, ms));
const log = [];
let t0 = Date.now();

// ---- gravação
const input = WIN ? ['-f', 'gdigrab', '-framerate', '60', '-draw_mouse', '1', '-i', 'desktop'] : ['-f', 'x11grab', '-framerate', '30', '-video_size', '1920x1080', '-i', process.env.DISPLAY];
let rec, recLog = '', part = 0;
const now = () => (Date.now() - t0) / 1000;
async function startRecording() {
  recLog = ''; part++;
  rec = spawn('ffmpeg', ['-y', '-hide_banner', ...input, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '16', '-pix_fmt', 'yuv420p', '-g', '120', join(out, `tela-${part}.mkv`)], { stdio: ['pipe', 'ignore', 'pipe'] });
  await new Promise((ok, fail) => {
    rec.stderr.on('data', d => { recLog += d; if (/frame=\s*[1-9]/.test(recLog)) ok(); });
    rec.on('close', () => fail(new Error(`o gravador parou: ${recLog.slice(-1500)}`)));
  });
  t0 = Date.now() - 500;
}
async function stopRecording() {
  const closed = new Promise(ok => rec.on('close', ok));
  rec.stdin.write('q'); await closed;
  writeFileSync(join(out, `ffmpeg-${part}.log`), recLog.replaceAll('\r', '\n').slice(-3000));
}
await startRecording();

// ---- mouse
let mouse = null;
if (WIN) {
  const ps = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(import.meta.dirname, 'mouse.ps1')], { stdio: ['pipe', 'pipe', 'inherit'] });
  const answers = createInterface({ input: ps.stdout })[Symbol.asyncIterator]();
  mouse = async line => { ps.stdin.write(`${line}\n`); await answers.next(); };
  await mouse('go 960 1000 300');
}
await wait(WIN ? 1500 : 0);

const app = spawn(exe, ['--remote-debugging-port=9333', '--lang=pt-BR', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'demo-'))}`,
  ...(WIN ? [] : ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']), ...extra], { stdio: 'ignore' });
let browser;
for (let i = 0; !browser; i++) { try { browser = await chromium.connectOverCDP('http://127.0.0.1:9333'); } catch (e) { if (i > 80) throw e; await wait(400); } }
const [context] = browser.contexts();
const page = context.pages()[0] ?? await context.waitForEvent('page');
page.setDefaultTimeout(9000);
const problems = [];
page.on('pageerror', e => problems.push(e.message));
page.on('console', m => m.type() === 'error' && problems.push(m.text()));
await page.waitForSelector('#cmd-play');
if (WIN) await mouse('max');
await wait(1200);
const info = await page.evaluate(() => {
  addEventListener('mousemove', e => { window.__at = [e.clientX, e.clientY]; }, true);
  return { ox: screenX + (outerWidth - innerWidth) / 2, oy: screenY + outerHeight - innerHeight - Math.max(0, (outerWidth - innerWidth) / 2), dpr: devicePixelRatio, w: innerWidth, h: innerHeight, ua: navigator.userAgent, isolated: crossOriginIsolated };
});
let off = [info.ox, info.oy];
if (WIN) { // acerta a diferença entre a tela e a página medindo de verdade
  await mouse('go 960 500 300'); await wait(300);
  const at = await page.evaluate(() => window.__at);
  if (at) off = [960 - at[0], 500 - at[1]];
}
console.log(JSON.stringify(info), off);

let pos = [900, 500];
const go = async (x, y, ms = 450) => {
  if (WIN) await mouse(`go ${Math.round(x + off[0])} ${Math.round(y + off[1])} ${ms}`);
  else await page.mouse.move(x, y, { steps: 8 });
  pos = [x, y];
};
const press = () => WIN ? mouse('down') : page.mouse.down();
const release = () => WIN ? mouse('up') : page.mouse.up();
const click = async () => { await wait(120); await press(); await wait(60); await release(); await wait(250); };
const loc = s => typeof s === 'string' ? page.locator(s).first() : s.first();
const center = async (s, fx = 0.5, fy = 0.5) => {
  const l = loc(s);
  let b = null;
  for (let i = 0; !b; i++) { // a tela pode ser redesenhada no meio
    try { await l.evaluate(e => e.scrollIntoViewIfNeeded(), null, { timeout: 5000 }); await wait(60); b = await l.boundingBox({ timeout: 3000 }); } catch (e) { if (i > 4) throw e; await wait(300); }
  }
  return [b.x + b.width * fx, b.y + b.height * fy];
};
const tap = async (s, fx, fy, ms) => { await go(...await center(s, fx, fy), ms); await click(); };
const hover = async (s, ms = 900) => { await go(...await center(s)); await wait(ms); };
const drag = async (s, from, to, ms = 900) => {
  await go(...await center(s, ...from)); await press();
  await go(...await center(s, ...to), ms); await release(); await wait(300);
};
const pick = async (s, value) => { await go(...await center(s)); await wait(250); await loc(s).selectOption(value); await wait(500); };
const wheel = async (n, ms = 160) => { for (let i = 0; i < Math.abs(n); i++) { if (WIN) await mouse(`wheel ${n > 0 ? -120 : 120}`); else await page.mouse.wheel(0, n > 0 ? 100 : -100); await wait(ms); } };
const key = async (k, ms = 350) => { await page.keyboard.press(k); await wait(ms); };
const type = (text, delay = 55) => page.keyboard.type(text, { delay });
const tab = name => tap(page.getByRole('tab', { name, exact: true }));
const field = label => page.locator('.field', { hasText: label }).locator('input[type=range]').first();
const slide = async (label, to) => { // arrasta o controle até a fração pedida
  const input = field(label);
  const now = await input.evaluate(e => (e.value - e.min) / (e.max - e.min));
  await drag(input, [0.06 + now * 0.88, 0.5], [0.06 + to * 0.88, 0.5], 800);
};
const seek = async seconds => {
  const [zoom, b] = await page.evaluate(() => [4 * 150 ** (+document.querySelector('#zoom').value / 100), document.querySelector('#ruler').getBoundingClientRect().toJSON()]);
  await go(b.x + seconds * scale, b.y + 10); await click();
};
let scale = 50;
const clip = (kind, i) => page.locator(`.lane.${kind} .clip`).nth(i);
const clipHead = async (kind, i) => { await clip(kind, i).evaluate(e => e.scrollIntoViewIfNeeded()); await wait(150); const b = await clip(kind, i).boundingBox(); await go(b.x + Math.min(60, b.width / 2), b.y + b.height * 0.75); await click(); };
const play = async ms => { await key('Space', 100); await wait(ms); await key('k', 300); };
const command = async text => { await key('Control+k', 500); await type(text); await wait(500); await key('Enter', 700); };
const choose = async (query, id, browse = 0) => { // galeria: passeia, busca e escolhe
  await page.waitForSelector('dialog.catalog .gallery button');
  await wait(2000);
  if (browse) { await go(...await center('dialog.catalog .gallery', 0.5, 0.5)); await wheel(browse, 260); await wait(900); }
  await tap('dialog.catalog [type=search]'); await type(query, 70); await wait(1200);
  await hover(page.locator(`dialog.catalog [data-item="${id}"]`), 1800);
  await click();
  await wait(700);
};
const isOpen = s => page.locator(s).count();
const native = async path => { // janela do Windows de abrir ou salvar
  await wait(2500); await mouse(`keys ${path}`); await wait(900); await mouse('keys {ENTER}'); await wait(1200);
};

async function step(title, fn, speed = 1) {
  const entry = { title, part, start: now(), speed };
  log.push(entry);
  try { await fn(entry); } catch (e) {
    entry.error = String(e.message).slice(0, 400);
    await page.screenshot({ path: join(out, `falha-${log.length}.png`) }).catch(() => {});
    for (let i = 0; i < 3 && await isOpen('dialog'); i++) await key('Escape');
    if (!WIN) await page.mouse.up(); else await mouse('up');
  }
  entry.end = now();
  if (entry.error && process.env.FAILFAST) { rec.kill(); app.kill(); console.error(entry); process.exit(1); }
  console.log(`${entry.error ? '✗' : '✓'} ${title} ${entry.start.toFixed(1)}–${entry.end.toFixed(1)}${entry.error ? ` ${entry.error}` : ''}`);
  if (process.env.SHOTS) await page.screenshot({ path: join(out, `passo-${String(log.length).padStart(2, '0')}.png`) });
}
const EFFECT = ['vhs', 'vhs'], TRANSITION = ['cubo', 'cube'];
const files = ['coelho.mp4', 'borboleta.mp4', 'floresta.mp4', 'deserto.mp4', 'narracao.mp4', 'logo-fundo-verde.mp4', 'musica.mp3'];

await step('Importar vídeos e músicas', async () => {
  if (WIN) {
    await tap('#cmd-import');
    await native(files.map(f => `"${join(media, f)}"`).join(' '));
  } else { await hover('#cmd-import', 200); 
    const cdp = await context.newCDPSession(page);
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#file' });
    await cdp.send('DOM.setFileInputFiles', { nodeId, files: files.map(f => join(media, f)) });
  }
  await page.waitForFunction(n => document.querySelectorAll('.card').length === n, files.length, { timeout: 60_000 });
  await wait(1500);
});
const card = name => page.locator('.card', { hasText: name });
await step('Montar a linha do tempo e reproduzir', async () => {
  for (const name of ['coelho', 'borboleta', 'floresta', 'deserto']) { await tap(card(name)); await wait(500); }
  await pick('#fps', '60'); await key('Home'); await play(4000);
});
await step('Cortar, apagar e desfazer', async () => {
  await seek(3); await key('s', 700);
  await seek(4.5); await key('s', 700);
  await clipHead('main', 1); await wait(400); await key('Delete', 1200);
  await key('Control+z', 900);
  await seek(1); await key('Control+z', 700); await key('Control+z', 700);
});
await step('Virar o clipe: lado A e lado B', async () => {
  await seek(2); await clipHead('main', 0);
  await tap('#cmd-flip'); await wait(900);
  await pick('#inspector select', { label: 'deserto.mp4' }); await wait(1000);
  for (let i = 0; i < 3; i++) { await key('f', 1100); }
});
await step('Cor: visuais prontos, rodas, curvas e medidores', async () => {
  await clipHead('main', 0); await tab('Cor'); await wait(600);
  await tap(page.getByRole('button', { name: 'Visuais', exact: true }));
  await page.waitForSelector('dialog.catalog .gallery button'); await wait(2500);
  await hover(page.locator('dialog.catalog .gallery button').nth(5), 900); await hover(page.locator('dialog.catalog .gallery button').nth(2), 1200);
  await click(); await wait(900);
  await drag('.disc >> nth=0', [0.5, 0.5], [0.44, 0.6]); await drag('.disc >> nth=2', [0.5, 0.5], [0.57, 0.42]);
  await slide('Saturação', 0.6); await slide('Contraste', 0.56);
  await drag('.curve', [0.5, 0.5], [0.53, 0.58], 900); await wait(500);
  for (const kind of ['waveform', 'vector', 'histogram']) await pick('.scope-kind select', kind);
  await key('c', 2500); await key('c', 400);
});
await step('168 efeitos, com prévia animada', async () => {
  await seek(8); await clipHead('main', 1); await tab('Efeitos');
  await tap(page.getByRole('button', { name: 'Adicionar efeito' }));
  await choose(EFFECT[0], EFFECT[1], 9);
  await play(2500);
});
await step('186 transições', async () => {
  await clipHead('main', 2); await tab('Imagem');
  await tap('.pick');
  await choose(TRANSITION[0], TRANSITION[1], 9);
  const duration = page.locator('.pair input'); await tap(duration); await duration.fill('1.2'); await key('Enter', 600);
  await tap(page.getByRole('button', { name: 'Usar em todos os cortes' })); await wait(500);
  await seek(4.8); await play(3000); await seek(10.8); await play(3000);
});
await step('Camadas: remover o fundo verde', async () => {
  const lane = await page.locator('.lane.video').first().boundingBox();
  await go(...await center(card('logo-fundo-verde'))); await wait(300);
  if (WIN) { await press(); await go(lane.x + 13 * scale, lane.y + lane.height / 2, 1100); await wait(300); await release(); } else await card('logo-fundo-verde').dragTo(page.locator('.lane.video').first(), { targetPosition: { x: 13 * scale, y: lane.height / 2 } });
  await wait(800); await clipHead('video', 0); await seek(15); await wait(900);
  await tab('Imagem'); await tap(page.getByText('Remover fundo colorido')); await wait(1000);
  await slide('Tamanho', 0.09); await slide('Horizontal', 0.65); await slide('Vertical', 0.35);
  await seek(14); await play(2500);
});
await step('Títulos animados', async () => {
  await seek(0.3); await tap('#cmd-title'); await wait(500);
  await tap('#inspector textarea'); await key('Control+a', 100); await type('FlipCut no Windows', 70);
  await pick(page.locator('.row', { hasText: 'Animação' }).locator('select'), 'type');
  await key('Tab'); await key('Home'); await play(3500);
});
await step('Legendas automáticas, sem internet', async () => {
  await tap(card('narracao')); await wait(700);
  await clipHead('main', 4);
  await tap('#cmd-captions'); await wait(1500);
  await pick(page.locator('#captioning .row', { hasText: 'Onde' }).locator('select'), 'clip');
  await pick(page.locator('#captioning .row', { hasText: 'Transcrição' }).locator('select'), 'whisper-small'); await wait(500);
  await tap('#captioning .primary');
}); 
await step('Transcrevendo a fala no próprio computador', async () => {
  await go(960, 760, 600);
  await page.waitForFunction(() => /Legendas criadas/.test(document.querySelector('#toast').textContent), null, { timeout: 240_000 });
}, 4);
await step('Cada palavra acende na hora em que é dita', async () => {
  await wait(1200); await clipHead('main', 4);
  await key('Home'); for (let i = 0; i < 0; i++) await key('l');
  const left = await clip('main', 4).evaluate(e => parseFloat(e.style.left));
  await page.evaluate(x => { document.querySelector('#scroll').scrollLeft = x - 200; }, left); await wait(400);
  const b = await clip('main', 4).boundingBox(), r = await page.locator('#ruler').boundingBox();
  await go(b.x + 1.2 * scale, r.y + 10); await click(); await play(7500);
});
await step('Música que abaixa sozinha durante a fala', async () => {
  await seek(9.5); await tap(card('musica')); await wait(700);
  await command('durante a fala'); await wait(1500);
});
await step('Sete idiomas, com troca na hora', async () => {
  for (const id of ['en', 'es', 'fr', 'de', 'ja', 'zh', 'pt']) {
    await pick('#language', id); await wait(700);
    if ((await page.textContent('body')).includes('undefined')) throw new Error(`texto faltando em ${id}`);
  }
});
await step('Desempenho: quanto do computador usar', async () => {
  await tap('#cmd-performance'); await wait(1000);
  for (const v of ['light', 'max', 'balanced']) if (await isOpen(`.performance [value=${v}]`)) await tap(`.performance [value=${v}]`);
  await wait(900); await tap('.performance .primary');
});
const target = join(out, 'Meu video FlipCut.mp4');
await step('Exportar em 1080p a 60 quadros', async () => {
  if (!WIN) await page.evaluate(() => { window.showSaveFilePicker = async ({ suggestedName }) => (await navigator.storage.getDirectory()).getFileHandle(suggestedName, { create: true }); });
  await page.evaluate(() => { document.querySelector('#toast').textContent = ''; });
  await tap('#export'); await page.waitForFunction(() => document.querySelector('#exporting .hint').textContent); await wait(1200);
  const row = l => page.locator('#exporting .row', { hasText: l }).locator('select');
  await pick(row('Formato'), 'mp4-h264'); await pick(row('Tamanho'), '1080'); await pick(row('Quadros'), '60'); await wait(700);
  await tap('#exporting .primary');
  if (WIN) await native(target);
});
const exported = page.waitForFunction(() => /exportado|falhou/.test(document.querySelector('#toast').textContent), null, { timeout: 2_000_000 });
exported.catch(() => {});
await step('Exportando', () => wait(9000));
await stopRecording(); // a espera longa não é filmada, e a máquina fica livre para exportar
const save = () => writeFileSync(join(out, 'passos.json'), JSON.stringify({ info, problems, log }, null, 1));
save();
const began = Date.now();
await exported.catch(e => problems.push(`exportação: ${e.message}`));
const seconds = Math.round((Date.now() - began) / 1000) + 9;
console.log('exportou em', seconds, 's:', await page.textContent('#toast'));
await startRecording();
await step('Arquivo pronto', async entry => {
  entry.exportSeconds = seconds;
  await wait(1500);
  if (!WIN) return;
  if (!existsSync(target)) throw new Error('arquivo exportado não apareceu');
  console.log('arquivo', statSync(target).size);
  spawn('explorer.exe', [`/select,${target}`], { windowsVerbatimArguments: false, stdio: 'ignore' }); await wait(9000);
});
await stopRecording(); save();
app.kill(); console.log('problemas:', problems.length, problems.slice(0, 5)); process.exit();
