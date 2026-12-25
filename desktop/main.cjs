/**
 * Powłoka komputerowa (Electron): jedno okno z grą z katalogu `game/` (kopia `dist/`).
 * Gra idzie z własnego adresu `sol://gra/`, bo zapis (localStorage) wymaga stałego pochodzenia,
 * a `file://` go nie gwarantuje. Z siecią łączą się tylko aktualizacje (`updater.cjs`).
 */
const { app, BrowserWindow, ipcMain, Menu, protocol, session, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const updater = require('./updater.cjs');

const ROOT = path.join(__dirname, 'game');
const HOME = 'sol://gra/index.html';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

// Laptopy z dwiema kartami: gra ma iść na mocniejszej. Czarna lista sterowników w Chromium
// wyłącza WebGL także tam, gdzie gra działa.
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

protocol.registerSchemesAsPrivileged([
  { scheme: 'sol', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

let win = null;

async function serve(request) {
  const url = new URL(request.url);
  const file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
  if (url.host !== 'gra' || !file.startsWith(ROOT + path.sep)) return new Response('', { status: 403 });
  try {
    const body = await fs.readFile(file);
    return new Response(body, { headers: { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' } });
  } catch {
    return new Response('', { status: 404 });
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    show: false,
    backgroundColor: '#17191d',
    title: 'Sól Zapomnienia',
    icon: process.platform === 'linux' ? path.join(__dirname, 'icon.png') : undefined,
    webPreferences: { backgroundThrottling: false, spellcheck: false, preload: path.join(__dirname, 'preload.cjs') },
  });
  win.once('ready-to-show', () => {
    win.maximize();
    win.show();
  });
  win.on('closed', () => (win = null));

  // F11 i Alt+Enter: pełny ekran. Pozostałe klawisze należą do gry.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return;
    if (input.key === 'F11' || (input.key === 'Enter' && input.alt)) {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });
  // okno nigdy nie opuszcza gry; odnośniki zewnętrzne otwiera przeglądarka
  const external = (url) => /^https:\/\//.test(url) && void shell.openExternal(url);
  win.webContents.setWindowOpenHandler(({ url }) => {
    external(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event) => {
    if (event.url.startsWith('sol://gra/')) return;
    event.preventDefault();
    external(event.url);
  });
  void win.loadURL(HOME);
}

const fromGame = (event) => event.senderFrame?.url.startsWith('sol://gra/');
ipcMain.on('update-version', (event) => (event.returnValue = app.getVersion()));
ipcMain.on('update', (event, what) => {
  if (fromGame(event) && ['check', 'download', 'install'].includes(what)) void updater[what]();
});
updater.listen((state) => {
  if (win) win.webContents.executeJavaScript(`window.solUpdate?.(${JSON.stringify(state)})`).catch(() => {});
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    protocol.handle('sol', serve);
    // gra prosi tylko o pełny ekran i przechwycenie myszy
    session.defaultSession.setPermissionRequestHandler((_wc, permission, done) =>
      done(permission === 'fullscreen' || permission === 'pointerLock'),
    );
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', updater.finish);
}
