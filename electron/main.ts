import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';
import { BrowserWindow, Menu, app, dialog, protocol, session, shell } from 'electron';
import { Batch, EXIT, HELP, parseBatch } from './batch';
import { closeInSteps } from './closing';
import { Clouds } from './clouds';
import { CONTENT_SECURITY_POLICY, ISOLATION, SCHEME, START_URL, contentType, isAllowedPermission, isLocalRequest, resolveAsset } from './policy';
import { serve, type Services } from './services';
import { isWrongVersion, textFor } from './translated';
import { Updater } from './update';

const ROOT = join(__dirname, '..', 'dist');
// No AppImage, a pasta atual é a do próprio programa; a de quem chamou vem em OWD.
const asked = parseBatch(process.argv.slice(1), process.env.OWD ?? process.cwd());
if (asked.kind === 'run') {
  // Um lugar só deste lote: não disputa com a janela aberta nem deixa cópias dos vídeos para trás.
  const mark = 'flipcut-lote-', temp = tmpdir(), clear = (folder: string) => { try { rmSync(folder, { recursive: true, force: true }); } catch { /* o próximo lote tenta de novo */ } };
  // O Chromium ainda grava uns restos depois da saída: os de ontem saem agora.
  for (const name of readdirSync(temp)) if (name.startsWith(mark)) try { if (Date.now() - statSync(join(temp, name)).mtimeMs > 864e5) clear(join(temp, name)); } catch { /* outro lote já limpou */ }
  const folder = mkdtempSync(join(temp, mark));
  app.setPath('userData', folder);
  process.on('exit', () => clear(folder));
}

app.enableSandbox();
// O bloqueio em lockDown() cobre a página. Isto cobre os serviços internos do Chromium,
// que passam a apontar para um endereço local onde nada responde.
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
app.commandLine.appendSwitch('proxy-server', 'http://127.0.0.1:9');
app.commandLine.appendSwitch('proxy-bypass-list', '<-loopback>');
// Notebooks com duas placas usariam a mais fraca, e placas fora da lista do Chromium nem seriam usadas.
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
// Leitura e gravação de vídeo pela placa também no Linux.
if (process.platform === 'linux') app.commandLine.appendSwitch('enable-features', 'AcceleratedVideoEncoder,AcceleratedVideoDecodeLinuxGL,AcceleratedVideoDecodeLinuxZeroCopyGL');
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

/** Tudo que a página pode pedir além dos arquivos do app. A internet só é alcançada daqui, em endereços fixos (ver services.ts). */
function makeServices(batch?: Batch): Services {
  let songs: Promise<Map<number, string>> | undefined;
  return {
    batch,
    updater: new Updater({ version: app.getVersion(), arch: process.arch, platform: process.platform, exe: app.getPath('exe'), appImage: process.env.APPIMAGE,
      folder: join(app.getPath('userData'), 'atualizacao'), quit: () => app.quit(), openFile: path => void shell.openPath(path) }),
    clouds: new Clouds({ platform: process.platform, home: app.getPath('home'), env: process.env,
      choose: async (defaultPath, title) => {
        const options: Electron.OpenDialogOptions = { title, defaultPath, properties: ['openFile', 'multiSelections'] }, window = BrowserWindow.getFocusedWindow();
        return (window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options)).filePaths;
      },
      browse: url => void shell.openExternal(url) }),
    songPath: async id => (await (songs ??= readFile(join(ROOT, 'musicas.json'), 'utf8').then(text => new Map((JSON.parse(text) as { id: number; f: string }[]).map(x => [x.id, x.f]))))).get(id) ?? null,
  };
}

function serveApp(batch?: Batch) {
  const services = makeServices(batch);
  protocol.handle(SCHEME, async request => {
    const answer = await serve(request, services);
    if (answer) return answer;
    const file = resolveAsset(ROOT, request.url);
    if (!file) return new Response(null, { status: 404 });
    try {
      return new Response(new Uint8Array(await readFile(file)), {
        headers: { 'content-type': contentType(file)!, 'content-security-policy': CONTENT_SECURITY_POLICY, 'x-content-type-options': 'nosniff', ...ISOLATION },
      });
    } catch { return new Response(null, { status: 404 }); }
  });
}

function lockDown() {
  const { webRequest } = session.defaultSession;
  webRequest.onBeforeRequest((details, done) => done({ cancel: !isLocalRequest(details.url) }));
  session.defaultSession.setPermissionRequestHandler((_contents, permission, done) => done(isAllowedPermission(permission)));
  session.defaultSession.setPermissionCheckHandler((_contents, permission) => isAllowedPermission(permission));
}

app.on('web-contents-created', (_event, contents) => {
  contents.on('will-navigate', event => event.preventDefault());
  contents.on('will-attach-webview', event => event.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
});

const watchClosing = closeInSteps(app);

const SAFE = { sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, spellcheck: false, backgroundThrottling: false } as const;

function openWindow() {
  const window = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600, backgroundColor: '#0e0f12', autoHideMenuBar: true, show: false,
    webPreferences: { ...SAFE, devTools: !app.isPackaged },
  });
  watchClosing(window);
  window.once('ready-to-show', () => window.show());
  // A memória total ajuda a página a decidir quanto pode usar, sem abrir nenhum canal com o sistema.
  void window.loadURL(`${START_URL}?memory=${Math.round(totalmem() / 2 ** 30)}`);
  return window;
}

const DOWNLOADS = 'https://github.com/matheus1906-hash/FlipCut/releases/latest';
/** Não segura a abertura: a pessoa pode ignorar o aviso e continuar. */
async function warnWrongVersion() {
  const [message, detail, download, keep] = textFor(app.getLocale());
  const { response } = await dialog.showMessageBox({ type: 'warning', message, detail, buttons: [download, keep], defaultId: 0, cancelId: 1 });
  if (response === 0) await shell.openExternal(DOWNLOADS);
}

function setMenu() {
  // No Mac, copiar e colar em campos de texto dependem deste menu.
  Menu.setApplicationMenu(process.platform === 'darwin'
    ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'togglefullscreen' }, { type: 'separator' }, { role: 'front' }] }]) : null);
}

/** Prepara os vídeos sem mostrar janela e sai com um código que diz como foi. */
async function runBatch(args: Parameters<typeof Batch.start>[0]) {
  await app.whenReady();
  lockDown();
  const end = (code: number) => { app.exit(code); };
  let batch: Batch;
  try { batch = await Batch.start(args, line => console.log(line), ({ code }) => setTimeout(() => end(code), 50)); } catch (e) { console.error(`FlipCut: ${(e as Error).message}`); end(EXIT.usage); return; }
  serveApp(batch);
  const window = new BrowserWindow({ show: false, webPreferences: { ...SAFE, devTools: false } });
  window.webContents.on('render-process-gone', () => void batch.fail('o programa parou no meio do lote'));
  window.webContents.on('did-fail-load', () => void batch.fail('o programa não abriu'));
  void window.loadURL(`${START_URL}?lote=1&memory=${Math.round(totalmem() / 2 ** 30)}`);
}

if (asked.kind === 'help') { console.log(HELP); app.exit(EXIT.ok); }
else if (asked.kind === 'error') { console.error(`FlipCut: ${asked.message}\n\n${HELP}`); app.exit(EXIT.usage); }
else if (asked.kind === 'run') void runBatch(asked.args);
else if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) openWindow(); });
  void app.whenReady().then(() => {
    setMenu();
    lockDown();
    serveApp();
    openWindow();
    if (isWrongVersion(process.platform, app.runningUnderARM64Translation)) void warnWrongVersion();
  });
} else app.quit();
