import { readFile } from 'node:fs/promises';
import { totalmem } from 'node:os';
import { join } from 'node:path';
import { BrowserWindow, Menu, app, dialog, protocol, session, shell } from 'electron';
import { closeInSteps } from './closing';
import { Clouds } from './clouds';
import { CONTENT_SECURITY_POLICY, ISOLATION, SCHEME, START_URL, contentType, isAllowedPermission, isLocalRequest, resolveAsset } from './policy';
import { serve, type Services } from './services';
import { isWrongVersion, textFor } from './translated';
import { Updater } from './update';

const ROOT = join(__dirname, '..', 'dist');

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
function makeServices(): Services {
  let songs: Promise<Map<number, string>> | undefined;
  return {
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

function serveApp() {
  const services = makeServices();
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

function openWindow() {
  const window = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600, backgroundColor: '#0e0f12', autoHideMenuBar: true, show: false,
    webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, spellcheck: false,
      devTools: !app.isPackaged, backgroundThrottling: false,
    },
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

if (app.requestSingleInstanceLock()) {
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
