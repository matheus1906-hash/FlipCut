// Monta as imagens do README: a cena editada ao fundo e, por cima, os pedaços do programa que importam.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../tests/e2e/harness.mjs';

const OUT = join(ROOT, 'docs/imagens'), SCALE = 2.5;
const data = (file, type) => `data:${type};base64,${readFileSync(file).toString('base64')}`;
const font = weight => `@font-face{font-family:I;font-weight:${weight};src:url(${data(join(ROOT, `node_modules/@fontsource/inter/files/inter-latin-${weight}-normal.woff2`), 'font/woff2')})}`;
export const HEADLINE = 'Do primeiro corte<br>à estreia.';
export const TAGLINE = 'O editor de vídeo profissional que acompanha o filme inteiro.';
export const LOGO = data(join(ROOT, 'public/icon.svg'), 'image/svg+xml');
export const STYLE = `${font(400)}${font(500)}${font(800)}*{margin:0;box-sizing:border-box}body{position:relative;overflow:hidden;background:#08090c;color:#fff;font-family:I}
  .back{position:absolute;inset:0;background-size:cover}.shade{position:absolute;inset:0}
  .panel{position:absolute;overflow:hidden;border-radius:12px;box-shadow:0 0 0 1px #ffffff24,0 30px 80px #000b,0 6px 20px #0008}.panel img{position:absolute;max-width:none}`;

export async function compose(browser, raw) {
  mkdirSync(OUT, { recursive: true });
  const image = name => data(join(raw, `${name}.png`), 'image/png');
  /** Pedaço de uma foto: posição e largura na imagem final; recorte em pixels do programa. */
  const panel = (name, x, y, width, crop) => {
    const head = readFileSync(join(raw, `${name}.png`)), size = head.readUInt32BE(16) / SCALE;
    const [cx, cy, cw, ch] = crop ?? [0, 0, size, head.readUInt32BE(20) / SCALE], k = width / cw;
    return `<div class="panel" style="left:${x}px;top:${y}px;width:${width}px;height:${ch * k}px"><img src="${image(name)}" style="width:${size * k}px;left:${-cx * k}px;top:${-cy * k}px"></div>`;
  };
  const back = (name, css = '') => `<div class="back" style="background-image:url(${image(name)});${css}"></div>`;
  const shade = css => `<div class="shade" style="background:${css}"></div>`;
  const render = async (name, width, height, body, extra) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2000 / width });
    await page.setContent(`<style>${STYLE}</style>${body}`);
    await page.evaluate(() => document.fonts.ready);
    const png = join(raw, `_${name}.png`);
    await page.screenshot({ path: png });
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', png, '-c:v', 'libwebp', '-quality', '88', join(OUT, `${name}.webp`)]);
    // O GitHub só aceita JPG ou PNG de até 1 MB como imagem de divulgação.
    if (extra) execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', png, '-vf', 'scale=1280:-1:flags=lanczos', '-q:v', '3', join(OUT, extra)]);
    rmSync(png);
    await page.close();
    console.log(`✓ montada: ${name}`);
  };

  await render('capa', 1280, 640, `${back('neon', 'inset:-60px;filter:blur(38px) saturate(1.5) brightness(.55)')}${shade('linear-gradient(#08090cd9,#08090c66 45%,#08090c00)')}
    <div style="position:absolute;left:64px;top:50px;display:flex;align-items:center;gap:12px;font-size:25px;font-weight:800;letter-spacing:-.02em"><img src="${LOGO}" width="32">FlipCut</div>
    <h1 style="position:absolute;left:62px;top:112px;font-size:78px;line-height:.98;font-weight:800;letter-spacing:-.05em">${HEADLINE}</h1>
    <p style="position:absolute;right:64px;top:214px;width:330px;font-size:20px;line-height:1.42;color:#ffffffd9">${TAGLINE}</p>
    ${panel('editar', 64, 308, 1152, [0, 0, 1440, 870])}`, 'divulgacao.jpg');
  const CARD = [1600, 900];
  await render('linha', ...CARD, `${back('orbita')}${shade('linear-gradient(#0000 45%,#08090ccc)')}${panel('linha', 90, 350, 1520, [0, 0, 1130, 420])}`);
  await render('corte', ...CARD, `${back('neon', 'inset:-40px;filter:blur(26px) brightness(.6)')}${panel('corte', 200, 70, 1200)}`);
  await render('cor', ...CARD, `${back('olhar')}${shade('linear-gradient(#0000 40%,#08090cb3)')}${panel('mesa-cor', 60, 560, 1180, [0, 0, 980, 250])}${panel('medidor', 1270, 560, 270, [10, 70, 286, 319])}`);
  await render('audio', ...CARD, `${back('silhueta')}${shade('linear-gradient(90deg,#08090c99,#0000 80%)')}${panel('audio', 70, 120, 860, [0, 270, 596, 330])}${panel('audio', 70, 640, 1530, [0, 652, 1240, 200])}`);
  await render('cinema', ...CARD, `${back('explosao')}${panel('tres-explosao', 70, 90, 430, [84, 44, 290, 486])}`);
  await render('hipercubo', ...CARD, `${back('hipercubo')}${panel('tres-hipercubo', 1090, 90, 430, [1134, 44, 306, 486])}`);
  await render('bancada', ...CARD, `${back('orbita', 'inset:-40px;filter:blur(24px) brightness(.6)')}${panel('bancada', 80, 0, 1440, [0, 0, 1440, 900])}`);
  await render('filme', ...CARD, `${back('torre', 'inset:-40px;filter:blur(24px) brightness(.6)')}${panel('planos', 80, 110, 1560, [0, 0, 1240, 540])}`);
  await render('agentes', ...CARD, `${back('torre')}${shade('linear-gradient(90deg,#08090c80,#0000)')}${panel('agentes', 90, 90, 560, [0, 0, 372, 478])}`);
  await render('modelos', ...CARD, `${back('neon', 'inset:-40px;filter:blur(24px) brightness(.6)')}${panel('modelos-lista', 100, 80, 1400)}`);
  await render('inicio', ...CARD, `${back('orbita', 'inset:-40px;filter:blur(24px) brightness(.7)')}${panel('inicio', 90, 110, 1420, [0, 0, 1440, 690])}`);
  await render('importar', ...CARD, `${back('olhar', 'inset:-40px;filter:blur(24px) brightness(.6)')}${panel('importar', 340, 130, 920)}`);
}
