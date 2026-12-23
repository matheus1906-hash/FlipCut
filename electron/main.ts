import { readFile } from 'node:fs/promises';
import { totalmem } from 'node:os';
import { join } from 'node:path';
import { BrowserWindow, Menu, app, protocol, session } from 'electron';
import { CONTENT_SECURITY_POLICY, ISOLATION, SCHEME, START_URL, contentType, isAllowedPermission, isLocalRequest, resolveAsset } from './policy';

const ROOT = join(__dirname, '..', 'dist');

app.enableSandbox();
// O bloqueio em lockDown() cobre a página. Isto cobre os serviços internos do Chromium,
// que passam a apontar para um endereço local onde nada responde.
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
app.commandLine.appendSwitch('proxy-server', 'http://127.0.0.1:9');
app.commandLine.appendSwitch('proxy-bypass-list', '<-loopback>');
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

function serveApp() {
  protocol.handle(SCHEME, async request => {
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

function openWindow() {
  const window = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600, backgroundColor: '#0e0f12', autoHideMenuBar: true, show: false,
    webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, spellcheck: false,
      devTools: !app.isPackaged, backgroundThrottling: false,
    },
  });
  window.once('ready-to-show', () => window.show());
  // A memória total ajuda a página a decidir quanto pode usar, sem abrir nenhum canal com o sistema.
  void window.loadURL(`${START_URL}?memory=${Math.round(totalmem() / 2 ** 30)}`);
  return window;
}

function setMenu() {
  // No Mac, copiar e colar em campos de texto dependem deste menu.
  Menu.setApplicationMenu(process.platform === 'darwin'
    ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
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
  });
} else app.quit();
