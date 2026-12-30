import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const fixture = name => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));

/** Erros de console que o teste provoca de propósito. */
const EXPECTED = /ruim\.mp4|formato não reconhecido|Content Security Policy|ERR_BLOCKED_BY_CLIENT|ReadPixels|'nada' : undeclared|R3D é o RAW/;

/** Sem placa de vídeo, 4K a 120 fps passa de um minuto nos servidores do GitHub. */
const EXPORT_LIMIT = 150_000;

export function editor(page, { home = false } = {}) {
  const problems = [];
  page.on('pageerror', e => problems.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !EXPECTED.test(m.text())) problems.push(m.text()); });
  // Nos servidores do GitHub, sem placa de vídeo, um único desenho em 3D pode segurar a página por mais de 8 s.
  page.setDefaultTimeout(process.env.CI ? 60_000 : 8000);
  // Estes testes começam direto na edição; a tela inicial tem os seus.
  if (!home) void page.addInitScript(() => localStorage.setItem('flipcut-abrir-ultimo', '1'));

  const clips = kind => page.$$eval(`.lane${kind ? `.${kind}` : ''} .clip`, els => els.map(e => ({
    name: e.title, left: parseFloat(e.style.left), width: parseFloat(e.style.width), side: e.classList.contains('b') ? 'B' : 'A' })));
  const api = {
    problems, clips,
    import: async (...names) => {
      const before = await page.locator('.card').count();
      await page.setInputFiles('#file', names.map(fixture));
      const media = names.filter(n => !/ruim|\.srt/.test(n)).length;
      await page.waitForFunction(n => document.querySelectorAll('.card').length === n, before + media, { timeout: 30_000 }); // servidores cheios demoram na primeira importação
    },
    card: name => page.locator('.card', { hasText: name }),
    clip: (kind, i) => page.locator(`.lane.${kind} .clip`).nth(i),
    /** Pixels por segundo da linha do tempo, lidos das marcas da régua. */
    zoom: () => page.$$eval('#ruler span', marks => {
      const [t, x] = marks.map(m => [m.textContent.split(':').reduce((sum, n) => sum * 60 + Number(n), 0), parseFloat(m.style.left)]).find(([seconds]) => seconds > 0);
      return x / t;
    }),
    seek: async seconds => {
      const zoom = await api.zoom();
      await page.locator('#ruler').click({ position: { x: seconds * zoom, y: 10 } });
      await page.waitForTimeout(350);
    },
    /** Cor da visualização em posição relativa. */
    pixel: (x, y) => page.evaluate(([fx, fy]) => {
      const view = document.querySelector('#view'), copy = document.createElement('canvas');
      copy.width = view.width; copy.height = view.height;
      const g = copy.getContext('2d');
      g.drawImage(view, 0, 0);
      return [...g.getImageData(Math.floor(view.width * fx), Math.floor(view.height * fy), 1, 1).data].slice(0, 3);
    }, [x, y]),
    slider: async (label, value) => {
      const input = page.locator('.field', { hasText: label }).locator('input').first();
      await input.fill(String(value));
      await input.dispatchEvent('change');
      await page.waitForTimeout(120);
    },
    /** Exporta pela tela, como uma pessoa faria, e devolve o conteúdo do arquivo. */
    export: async ({ format, size, rate, part }, extension) => {
      await page.evaluate(() => { document.querySelector('#toast').textContent = ''; });
      await page.click('#export');
      const pick = (label, value) => value && page.locator('#exporting .row', { hasText: label }).locator('select').selectOption(String(value));
      await page.waitForFunction(() => document.querySelector('#exporting .hint').textContent);
      if (part) await page.locator('#exporting .row', { hasText: 'Trecho' }).locator('select').selectOption({ index: part });
      await pick('Tamanho', size);
      await pick('Quadros', rate);
      await pick('Formato', format);
      await page.locator('#exporting .primary:not([disabled])').click();
      await page.waitForFunction(() => /exportado|falhou/.test(document.querySelector('#toast').textContent), null, { timeout: EXPORT_LIMIT });
      assert.match(await page.textContent('#toast'), /exportado/);
      return Buffer.from(await api.savedFile(`Projeto sem título.${extension}`), 'base64');
    },
    /** Troca a janela "Salvar como" por um arquivo interno, para testar a gravação direta em disco. */
    stubSavePicker: () => page.evaluate(() => {
      window.showSaveFilePicker = async ({ suggestedName }) => {
        const root = await navigator.storage.getDirectory();
        return root.getFileHandle(suggestedName, { create: true });
      };
    }),
    savedFile: name => page.evaluate(async n => {
      const file = await (await (await navigator.storage.getDirectory()).getFileHandle(n)).getFile();
      const bytes = new Uint8Array(await file.arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return btoa(text);
    }, name),
  };
  return api;
}

/** Espera a cor aparecer: o vídeo pode levar um instante para carregar o quadro. */
export async function nearSoon(read, want, tolerance, what) {
  const matches = c => c.every((v, i) => Math.abs(v - want[i]) <= tolerance);
  let got = await read();
  for (let i = 0; i < 25 && !matches(got); i++) { await new Promise(ok => setTimeout(ok, 120)); got = await read(); }
  near(got, want, tolerance, what);
}

export const near = (got, want, tolerance, what) =>
  assert.ok(got.every((v, i) => Math.abs(v - want[i]) <= tolerance), `${what}: esperado ${want}, veio ${got}`);

export async function step(name, fn) {
  await fn();
  console.log(`✓ ${name}`);
}

/** Lê o arquivo quadro a quadro sem programas externos. Menos independente que o ffprobe: usa a biblioteca do próprio FlipCut. */
export async function inspectWithoutFfprobe(path) {
  const { ALL_FORMATS, EncodedPacketSink, FilePathSource, Input } = await import('mediabunny');
  const input = new Input({ source: new FilePathSource(path), formats: ALL_FORMATS });
  try {
    const video = await input.getPrimaryVideoTrack(), audio = await input.getPrimaryAudioTrack();
    let packets = 0;
    for await (const packet of new EncodedPacketSink(video).packets()) if (packet.data.length) packets++;
    const codec = (await video.getCodec()).replace('avc', 'h264');
    return { video: `${codec} ${await video.getDisplayWidth()}x${await video.getDisplayHeight()}`, packets, audio: await audio.getCodec(), duration: await input.computeDuration() };
  } finally { input.dispose(); }
}

/** Confere o arquivo com o ffprobe, que é independente do FlipCut. */
export function inspect(path) {
  const { streams, format } = JSON.parse(execFileSync('ffprobe',
    ['-v', 'error', '-count_packets', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8' }));
  const video = streams.find(s => s.codec_type === 'video'), audio = streams.find(s => s.codec_type === 'audio');
  return { video: video && `${video.codec_name} ${video.width}x${video.height}`, packets: Number(video?.nb_read_packets ?? 0),
    audio: audio?.codec_name, duration: Number(format.duration) };
}

// Servidores de teste não têm placa de vídeo: o WebGL roda por software. O Mac resolve isso sozinho, com o Metal.
export const SOFTWARE_GPU = process.platform === 'darwin' ? [] : ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'];
/** Abre o app com um perfil vazio, para o projeto salvo de uma rodada não aparecer na outra; `data` reabre um perfil. */
export const launchApp = ({ data = mkdtempSync(join(tmpdir(), 'flipcut-')) } = {}) => _electron.launch({
  args: [ROOT, '--lang=pt-BR', `--user-data-dir=${data}`, ...SOFTWARE_GPU], cwd: ROOT });

/** O programa abre na tela inicial: daqui em diante os testes caem direto na edição. */
export async function skipHome(page) {
  await page.waitForSelector('#home .starts', { timeout: 30_000 });
  await page.evaluate(() => localStorage.setItem('flipcut-abrir-ultimo', '1'));
  await page.reload();
  await page.waitForSelector('#cmd-play');
}

/** O programa já empacotado por `npm run dist`, como o usuário recebe. */
export const packagedApp = () => ['linux-unpacked/flipcut', 'win-unpacked/FlipCut.exe', `${process.arch === 'arm64' ? 'mac-arm64' : 'mac'}/FlipCut.app/Contents/MacOS/FlipCut`].map(p => join(ROOT, 'release', p)).find(existsSync);
