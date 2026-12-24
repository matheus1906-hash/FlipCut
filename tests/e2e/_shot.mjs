import { createServer } from 'vite'; import { chromium } from 'playwright';
import { SOFTWARE_GPU, editor, fixture } from '/home/user/flipcut/tests/e2e/harness.mjs';
const server = await createServer({ root: '/home/user/flipcut', server: { port: 4197, strictPort: true, hmr: false, watch: null }, logLevel: 'error' }); await server.listen();
const browser = await chromium.launch({ args: [...SOFTWARE_GPU] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR' });
const { problems } = editor(page); page.on('console', m => { if (m.type()==='error'||m.type()==='warning') console.log(m.type(), m.text().slice(0,300)); });
await page.goto('http://localhost:4197/'); await page.waitForSelector('#rail button');
const run = async () => { const { default: steps } = await import(process.argv[2]); await steps(page, async n => { await page.screenshot({ path: `${process.argv[3]}/${n}.png` }); console.log('foto', n); }, fixture); };
try { await run(); } catch (e) { console.log('FALHA', e.message.slice(0,600)); await page.screenshot({ path: `${process.argv[3]}/falha.png` }); }
console.log(problems); await browser.close(); await server.close();
