// Monta o vídeo do README com as tomadas de record.mjs: câmera, legendas, cursor e música. Uso: npm run video
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ROOT } from '../tests/e2e/harness.mjs';
import { HEADLINE, LOGO, STYLE } from './compose.mjs';
import { FOLDER } from './footage.mjs';
import { RATE, TAKES, VIEW } from './record.mjs';

const WIDTH = 1920, HEIGHT = 1080, OUT = join(FOLDER, 'video');
const smooth = t => { const x = Math.min(1, Math.max(0, t)); return x * x * x * (x * (x * 6 - 15) + 10); };
/** Quadro da câmera em volta de um lugar da tela, na proporção do vídeo. */
const around = (b, room = 1.06) => { const w = Math.min(VIEW.width, Math.max(b.width, b.height * 16 / 9) * room), h = w * 9 / 16; return { x: Math.min(VIEW.width - w, Math.max(0, b.x + b.width / 2 - w / 2)), y: Math.min(VIEW.height - h, Math.max(0, b.y + b.height / 2 - h / 2)), w }; };
const ALL = { x: 0, y: 0, w: VIEW.width };
/** Só a imagem do filme, sem as faixas da visualização. */
const film = b => { const h = Math.min(b.height, b.width * 9 / 16), w = h * 16 / 9; return { x: b.x + (b.width - w) / 2 + 2, y: b.y + (b.height - h) / 2 + 2, w: w - 4 }; };

/** Cada cena: tomada, quadros, legenda e as posições da câmera, com o instante de cada uma. */
const CUTS = [
  { take: 'abertura', headline: 46, camera: s => [[0, film(s.view)], [44, film(s.view)], [84, ALL], [110, ALL]] },
  { take: 'linha', text: 'Estique a animação<br>com o mouse', camera: () => [[0, { x: 330, y: 396, w: 800 }], [48, { x: 360, y: 396, w: 760 }], [68, { x: 230, y: 250, w: 1200 }], [98, { x: 230, y: 250, w: 1180 }]] },
  { take: 'corte', text: '781 transições,<br>vistas no seu vídeo', camera: s => [[0, around(s.dialog, 1.04)], [68, around({ x: s.dialog.x, y: s.dialog.y + 130, width: s.dialog.width, height: 380 }, 0.86)]] },
  { take: 'cor', text: 'Cor de cinema', camera: () => [[0, ALL], [16, ALL], [86, { x: 120, y: 60, w: 1130 }]] },
  { take: 'som', frames: 64, text: 'Som de estúdio', camera: s => [[0, { x: 0, y: s.desk.y - 30, w: 800 }], [64, { x: 0, y: s.desk.y - 10, w: 700 }]] },
  { take: 'cena3d', text: 'Explosões sobre<br>a filmagem', camera: s => [[0, around(s.view, 1.3)], [40, film(s.view)]] },
  { take: 'hipercubo', text: 'Objetos em<br>quatro dimensões', camera: s => [[0, film(s.view)], [46, around(s.view, 1.5)]] },
  { take: 'modelos', text: '2.290 modelos prontos', camera: s => [[0, around(s.library, 1)], [56, { x: 60, y: 60, w: 860 }]] },
  { take: 'final', camera: s => [[0, film(s.view)], [62, film(s.view)]], frames: 50 },
  { ending: true, frames: 66 },
];

function plan() {
  const list = [];
  for (const cut of CUTS) {
    const take = cut.take && JSON.parse(readFileSync(join(TAKES, cut.take, 'tomada.json'), 'utf8')), total = cut.frames ?? take.frames, times = take?.spots.times;
    const stops = take && cut.camera(take.spots);
    for (let i = 0; i < total; i++) {
      if (!take) { list.push({ ending: i }); continue; }
      const k = Math.max(1, stops.findIndex(([at]) => at >= i)), [a, from] = stops[k - 1], [b, to] = stops[k] ?? stops[k - 1], t = b > a ? smooth((i - a) / (b - a)) : 1;
      const n = times ? Math.max(0, times.findLastIndex(x => x <= i / RATE)) : Math.min(take.frames - 1, i);
      list.push({ image: join(TAKES, cut.take, `${String(n).padStart(4, '0')}.jpg`), cursor: take.cursor[n], camera: { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, w: from.w + (to.w - from.w) * t },
        text: cut.text, at: i, left: total - i, headline: cut.headline ? 1 - smooth((i - cut.headline + 14) / 14) : 0, intro: cut.headline ? smooth(i / 12) : 1, first: i === 0 });
    }
  }
  return list;
}

const PAGE = `<!doctype html><meta charset="utf8"><style>${STYLE}body{width:${WIDTH}px;height:${HEIGHT}px}#cam{position:absolute;left:0;top:0;transform-origin:0 0;width:${VIEW.width}px}#cam img{display:block;width:100%}
  #shade{position:absolute;inset:0;background:linear-gradient(#0000 52%,#050608e6 92%)}#text{position:absolute;left:84px;bottom:74px;font-size:84px;line-height:1;font-weight:800;letter-spacing:-.045em}
  #headline{position:absolute;inset:0;display:grid;align-content:center;padding-left:110px;font-size:156px;line-height:.96;font-weight:800;letter-spacing:-.055em;background:linear-gradient(90deg,#050608cc,#05060833)}
  #end{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:34px;background:#08090c}#end div{display:flex;align-items:center;gap:34px;font-size:150px;font-weight:800;letter-spacing:-.05em}#end p{font-size:44px;color:#ffffffc0;letter-spacing:-.01em}
  #cursor{position:absolute;width:34px;filter:drop-shadow(0 3px 6px #000a)}</style>
  <div id="cam"><img id="shot"></div><div id="shade"></div><div id="text"></div><svg id="cursor" viewBox="0 0 20 24"><path d="M2 1v18l5-4.500 3.200 7.500 3-1.300-3.200-7.300H17z" fill="#fff" stroke="#111" stroke-width="1.200"/></svg><div id="headline"><span>${HEADLINE}</span></div>
  <div id="end"><div><img src="${LOGO}" width="150">FlipCut</div><p>${HEADLINE.replace('<br>', ' ')} &nbsp;Windows, Mac e Linux.</p></div>`;

async function draw(browser, frames, first) {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } }), file = join(OUT, `pagina-${first}.html`);
  writeFileSync(file, PAGE);
  await page.goto(`file://${file}`);
  await page.evaluate(() => document.fonts.ready);
  for (const [i, f] of frames.entries()) {
    await page.evaluate(async ([f, W]) => {
      const $ = id => document.getElementById(id), out = x => 1 - (1 - Math.min(1, Math.max(0, x))) ** 4;
      $('end').style.display = f.ending === undefined ? 'none' : '';
      if (f.ending !== undefined) { $('end').firstElementChild.style.cssText = `opacity:${out(f.ending / 10)};transform:scale(${1.06 - 0.06 * out(f.ending / 22)})`; $('end').lastElementChild.style.cssText = `opacity:${out((f.ending - 12) / 14)};transform:translateY(${(1 - out((f.ending - 12) / 18)) * 26}px)`; return; }
      const k = W / f.camera.w;
      $('shot').src = `file://${f.image}`; await $('shot').decode();
      $('cam').style.transform = `scale(${k}) translate(${-f.camera.x}px,${-f.camera.y}px)`;
      $('cursor').style.display = f.cursor ? '' : 'none';
      if (f.cursor) { $('cursor').style.left = `${(f.cursor[0] - f.camera.x) * k - 3}px`; $('cursor').style.top = `${(f.cursor[1] - f.camera.y) * k - 2}px`; }
      const show = f.text ? out((f.at - 2) / 14) : 0;
      $('shade').style.opacity = f.text ? 1 : 0; $('text').innerHTML = f.text ?? ''; $('text').style.cssText = `opacity:${show};transform:translateY(${(1 - show) * 46}px)`;
      $('headline').style.opacity = f.headline; $('headline').firstElementChild.style.cssText = `opacity:${f.intro};transform:translateY(${(1 - f.intro) * 40}px)`;
    }, [f, WIDTH]);
    await page.screenshot({ path: join(OUT, `${String(first + i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 95 });
  }
  await page.close();
}

rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const frames = plan(), workers = 4, size = Math.ceil(frames.length / workers);
const browser = await chromium.launch();
await Promise.all(Array.from({ length: workers }, (_, i) => draw(browser, frames.slice(i * size, (i + 1) * size), i * size)));
await browser.close();
// Música e batidas do próprio programa; uma batida em cada troca de cena.
const seconds = frames.length / RATE, hits = frames.flatMap((f, i) => f.first && i || f.ending === 0 ? [Math.round(i / RATE * 1000)] : []);
const song = join(ROOT, 'public/samples/musica-tensa.mp3'), hit = join(ROOT, 'public/samples/impacto.mp3'), docs = join(ROOT, 'docs/imagens');
const mix = `[1:a]atrim=0:${seconds},volume=0.8[m];[2:a]volume=0.45,asplit=${hits.length}${hits.map((_, i) => `[h${i}]`).join('')};${hits.map((ms, i) => `[h${i}]adelay=${ms}:all=1[d${i}]`).join(';')};[m]${hits.map((_, i) => `[d${i}]`).join('')}amix=inputs=${hits.length + 1}:normalize=0,alimiter=limit=0.9,afade=t=out:st=${seconds - 1.6}:d=1.6[a]`;
execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(RATE), '-i', join(OUT, '%05d.jpg'), '-stream_loop', '-1', '-i', song, '-i', hit, '-filter_complex', mix, '-map', '0:v', '-map', '[a]', '-t', String(seconds), '-c:v', 'libx264', '-vf', 'scale=1280:-2:flags=lanczos,hqdn3d=2:2:4:4', '-crf', '27', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '160k', join(docs, 'flipcut.mp4')]);
// O GitHub toca imagens animadas sozinho, mas não vídeos guardados no repositório: a versão muda aparece na página e leva à versão com som.
execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(RATE), '-i', join(OUT, '%05d.jpg'), '-vf', 'fps=12,scale=960:-2:flags=lanczos', '-c:v', 'libwebp_anim', '-quality', '62', '-compression_level', '5', '-loop', '0', join(docs, 'flipcut.webp')]);
console.log(`✓ ${seconds.toFixed(1)} s`);
