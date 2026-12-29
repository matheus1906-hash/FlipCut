// Grava o programa em uso, quadro a quadro, para o vídeo do README. Uso: node scripts/record.mjs <cena…>
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { ROOT, editor } from '../tests/e2e/harness.mjs';
import { openDemo, prepareDemos } from './demo.mjs';
import { FOLDER } from './footage.mjs';

export const RATE = 24, VIEW = { width: 1440, height: 810 }, TAKES = join(FOLDER, 'tomadas');
const smooth = t => t * t * (3 - 2 * t);

/** Uma tomada: guarda cada quadro, a posição do cursor e onde fica o que a câmera deve olhar. */
class Take {
  frames = 0; cursor = []; spots = {}; at = [720, 400]; shown = false;
  constructor(page, name) { this.page = page; this.folder = join(TAKES, name); rmSync(this.folder, { recursive: true, force: true }); mkdirSync(this.folder, { recursive: true }); }
  async frame() {
    await this.page.screenshot({ path: join(this.folder, `${String(this.frames++).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 });
    this.cursor.push(this.shown ? this.at : null);
  }
  async spot(name, selector) { this.spots[name] = await this.page.locator(selector).first().boundingBox(); }
  async hold(n) { for (let i = 0; i < n; i++) await this.frame(); }
  async move(x, y, n) {
    const [x0, y0] = this.at;
    this.shown = true;
    for (let i = 1; i <= n; i++) { const k = smooth(i / n); this.at = [x0 + (x - x0) * k, y0 + (y - y0) * k]; await this.page.mouse.move(...this.at); await this.page.waitForTimeout(30); await this.frame(); }
  }
  /** Toca o projeto um quadro por vez, esperando cada um aparecer. */
  async play(n) { for (let i = 0; i < n; i++) { await this.page.keyboard.press('ArrowRight'); await this.page.waitForTimeout(70); await this.frame(); } }
  save() { writeFileSync(join(this.folder, 'tomada.json'), JSON.stringify({ frames: this.frames, cursor: this.cursor, spots: this.spots })); console.log(`✓ ${this.folder.split('/').pop()}: ${this.frames} quadros`); }
}
const middle = async locator => { const b = await locator.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

const SCENES = {
  async abertura(take, ed) { await ed.seek(5.6); await take.spot('view', '#view'); await take.play(110); },
  async linha(take, ed, page) {
    await ed.seek(8.4); await ed.clip('main', 3).click();
    await page.evaluate(() => { document.body.style.setProperty('--timeline', '430px'); dispatchEvent(new Event('resize')); });
    await page.fill('#lane-size', '1.5'); await page.evaluate(() => document.activeElement.blur()); await take.spot('timeline', '#timeline'); await page.waitForTimeout(500);
    const grip = page.locator('.lane.main .grip.cross, .lane.main .clip .grip').first(), all = await page.locator('.lane.main .grip').evaluateAll(els => els.map(e => ({ c: e.className, x: e.getBoundingClientRect().x, y: e.getBoundingClientRect().y, w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height })));
    const cross = all.filter(g => /cross/.test(g.c))[2] ?? await grip.boundingBox(), x = cross.x + cross.w / 2, y = cross.y + cross.h / 2;
    take.at = [x - 190, y - 130];
    await take.move(x, y, 14); await page.mouse.down(); await take.move(x + 34, y, 16); await take.move(x - 6, y, 10); await take.move(x + 24, y, 8); await page.mouse.up(); await take.hold(4);
    const lane = await page.locator('.lane.main').boundingBox();
    await take.move(1345, lane.y + lane.height + 104, 14); await page.mouse.down(); await take.move(lane.x + 470, lane.y + 20, 22); await page.mouse.up(); await take.hold(10);
  },
  async corte(take, ed, page) {
    await ed.seek(7.2); await page.click('[data-shelf=effects]'); await page.waitForTimeout(1500); await page.locator('[data-cut]').nth(3).click(); await page.waitForSelector('dialog.at-cut'); await page.waitForTimeout(1500);
    await take.spot('dialog', 'dialog.at-cut');
    take.at = [900, 640];
    const items = page.locator('dialog.at-cut [data-item]');
    for (const i of [6, 8, 13]) { await take.move(...await middle(items.nth(i)), 9); for (let k = 0; k < 11; k++) { await page.waitForTimeout(20); await take.frame(); } }
    await page.mouse.down(); await page.mouse.up(); await take.hold(8);
  },
  async cor(take, ed, page) {
    await ed.clip('main', 4).click(); await ed.seek(12.9); await page.click('[data-space-id=color]');
    await page.evaluate(() => { document.body.style.setProperty('--timeline', '120px'); document.body.style.setProperty('--desk', '262px'); dispatchEvent(new Event('resize')); });
    await page.waitForTimeout(1500);
    await take.spot('view', '#view'); await take.spot('desk', '#desk');
    const wheels = page.locator('#desk .wheel .disc'), at = async i => middle(wheels.nth(i));
    take.at = [560, 330];
    for (const [i, dx, dy] of [[0, -26, 20], [2, 30, -14], [1, 8, -10]]) { const [x, y] = await at(i); await take.move(x, y, 8); await page.mouse.down(); await take.move(x + dx, y + dy, 15); await page.mouse.up(); await take.hold(3); }
    await take.hold(8);
  },
  async cena3d(take, ed, page) {
    await page.click('[data-space-id=scene]'); await ed.seek(16.1);
    await page.fill('#shelf [type=search]', 'explosão'); await page.locator('#shelf [data-item=film-explosion]').click(); await page.waitForSelector('.clip.scene');
    await page.fill('#shelf [type=search]', ''); await ed.seek(16.1); await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(1200);
    await take.spot('view', '#view'); await take.play(44);
  },
  async hipercubo(take, ed, page) {
    await page.click('[data-space-id=scene]'); await ed.seek(21);
    await page.fill('#shelf [type=search]', 'hipercubo'); await page.locator('#shelf [data-item]').first().click(); await page.waitForSelector('.clip.scene');
    await page.fill('#shelf [type=search]', ''); await ed.seek(21.6); await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(1200);
    await take.spot('view', '#view'); await take.play(46);
  },
  async modelos(take, ed, page) {
    await ed.seek(6.5); await page.click('[data-space-id=edit]'); await page.click('[data-shelf=templates]'); await page.evaluate(() => { document.body.style.setProperty('--library', '900px'); document.body.style.setProperty('--timeline', '120px'); }); await page.waitForTimeout(2500);
    await take.spot('library', '#library');
    for (let i = 0; i < 56; i++) { await page.evaluate(y => { document.querySelector('#shelf .gallery').scrollTop = y; }, smooth(i / 55) * 1100); await page.waitForTimeout(40); await take.frame(); }
  },
  async final(take, ed) { await ed.seek(23.3); await take.spot('view', '#view'); await take.play(62); },
  /** O medidor só anda com o som tocando: grava em tempo real e guarda o instante de cada quadro. */
  async som(take, ed, page) {
    await ed.seek(13); await page.click('[data-space-id=sound]');
    await page.evaluate(() => { document.body.style.setProperty('--timeline', '230px'); document.body.style.setProperty('--desk', '330px'); dispatchEvent(new Event('resize')); });
    await page.selectOption('#quality', '0.25'); await page.waitForTimeout(1200); await take.spot('desk', '#desk');
    await page.keyboard.press('Space'); await page.waitForTimeout(900);
    const start = Date.now(); take.times = [];
    while (Date.now() - start < 2700) { take.times.push((Date.now() - start) / 1000); await take.frame(); }
    await page.keyboard.press('k');
    console.log('quadros em tempo real:', take.times.length); take.spots.times = take.times;
  },
};

if (process.argv[1] === import.meta.filename) {
  const demos = await prepareDemos(), names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES);
  const port = 4300 + process.pid % 500, server = await preview({ root: ROOT, preview: { port, strictPort: true } });
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  for (const name of names) {
    const page = await browser.newPage({ viewport: VIEW, deviceScaleFactor: name === 'som' ? 1.34 : name === 'abertura' || name === 'final' ? 2.6 : 2, locale: 'pt-BR' }), ed = editor(page, { home: true });
    page.setDefaultTimeout(15_000);
    const take = new Take(page, name);
    try {
      await page.goto(`http://localhost:${port}/`); await page.waitForSelector('#home .starts');
      await openDemo(page, demos.at(-1)); await page.waitForTimeout(1500);
      await page.evaluate(() => { const t = document.querySelector('#toast'); t.style.display = 'none'; });
      await SCENES[name](take, ed, page); take.save();
    } catch (e) { console.error(name, e.message); await page.screenshot({ path: join(TAKES, `falha-${name}.png`) }); process.exitCode = 1; }
    await page.close();
  }
  await browser.close(); await server.close();
}
