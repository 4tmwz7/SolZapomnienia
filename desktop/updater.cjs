/**
 * Aktualizacje z GitHub Releases dla paczek bez instalatora (.AppImage i .exe „portable”).
 * electron-updater nie obsługuje wersji portable, a tu wystarczy podmienić jeden plik:
 *   1. pytamy API o najnowsze wydanie i bierzemy z niego plik dla tego systemu,
 *   2. pobieramy go obok gry jako `<gra>.nowa` i sprawdzamy rozmiar oraz SHA-256 podane przez API,
 *   3. podmieniamy plik gry. Linux: od razu (działająca gra trzyma stary). Windows: po zamknięciu gry,
 *      bo uruchomionego .exe nie da się ruszyć; robi to krótki skrypt cmd czekający na zwolnienie pliku.
 * Nazwa pliku gry zostaje ta sama, żeby nie psuć skrótów.
 */
const { app, net } = require('electron');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO = '4tmwz7/SolZapomnienia';
/** Tylko dla `test-aktualizacji.mjs`: adres udawanego API. */
const TEST_API = process.env.SOL_TEST_AKTUALIZACJI;
const API = TEST_API || `https://api.github.com/repos/${REPO}/releases/latest`;
const FILES = TEST_API ? new URL('/', TEST_API).href : `https://github.com/${REPO}/releases/download/`;
const SUFFIX = process.platform === 'win32' ? '-windows.exe' : '-linux-x86_64.AppImage';
/** Tyle ciszy na łączu uznajemy za zerwane połączenie. */
const STALL_MS = 30_000;

let send = () => {};
let state = { phase: 'idle' };
let asset = null;
let busy = false;
let restart = false;

function set(next) {
  state = next;
  send(state);
}

const parts = (v) => v.split('.').map(Number);
function newer(a, b) {
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** Plik, z którego gracz uruchomił grę; null, gdy to nie jest paczka z wydania. */
function gameFile() {
  if (!app.isPackaged) return null;
  if (process.platform === 'win32') return process.env.PORTABLE_EXECUTABLE_FILE || null;
  const { APPIMAGE, APPDIR } = process.env;
  // zmienne mogły przyjść od innego programu, który nas uruchomił; wtedy to jego plik, nie nasz
  if (!APPIMAGE || !APPDIR || !process.execPath.startsWith(APPDIR + path.sep)) return null;
  try {
    return fs.realpathSync(APPIMAGE);
  } catch {
    return null;
  }
}

async function get(url, timer) {
  const res = await net.fetch(url, { signal: timer.signal, cache: 'no-store', headers: { accept: '*/*' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

function stallTimer() {
  const ctl = new AbortController();
  let t;
  const touch = () => {
    clearTimeout(t);
    t = setTimeout(() => ctl.abort(), STALL_MS);
  };
  touch();
  return { signal: ctl.signal, touch, stop: () => clearTimeout(t) };
}

async function check() {
  if (busy || state.phase === 'ready') return send(state);
  busy = true;
  set({ phase: 'checking' });
  const timer = stallTimer();
  try {
    const release = await (await get(API, timer)).json();
    const version = /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name)?.[1];
    // wydanie bywa widoczne, zanim serwer dołoży paczki: wtedy udajemy, że go jeszcze nie ma
    const file = (release.assets ?? []).find(
      (a) =>
        a.name.endsWith(SUFFIX) &&
        a.state === 'uploaded' &&
        /^sha256:[0-9a-f]{64}$/.test(a.digest ?? '') &&
        a.browser_download_url.startsWith(FILES),
    );
    if (!version || !file || !newer(version, app.getVersion())) {
      asset = null;
      const target = gameFile();
      if (target) fs.rm(`${target}.nowa`, { force: true }, () => {});
      return set({ phase: 'current' });
    }
    asset = { version, url: file.browser_download_url, size: file.size, sha: file.digest.slice(7) };
    asset.info = {
      version,
      size: file.size,
      notes: String(release.body ?? '').slice(0, 8000),
      page: `https://github.com/${REPO}/releases/tag/v${version}`,
    };
    set({ phase: gameFile() ? 'available' : 'manual', ...asset.info });
  } catch (err) {
    console.error('aktualizacje:', err.message);
    set({ phase: 'error', step: 'check' });
  } finally {
    timer.stop();
    busy = false;
  }
}

async function shaOf(file) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

/** Czy pobrany wcześniej plik jest cały (np. gdy Windows zamknął się przed podmianą). */
async function alreadyThere(file) {
  try {
    return fs.statSync(file).size === asset.size && (await shaOf(file)) === asset.sha;
  } catch {
    return false;
  }
}

async function fetchTo(file) {
  const out = await fs.promises.open(file, 'w');
  const timer = stallTimer();
  try {
    const hash = crypto.createHash('sha256');
    const res = await get(asset.url, timer);
    let done = 0;
    let shown = 0;
    for await (const chunk of res.body) {
      timer.touch();
      done += chunk.length;
      if (done > asset.size) throw new Error('plik większy niż w wydaniu');
      hash.update(chunk);
      await out.writeFile(chunk);
      const percent = Math.floor((done / asset.size) * 100);
      if (percent !== shown) set({ phase: 'downloading', percent: (shown = percent), ...asset.info });
    }
    if (done !== asset.size || hash.digest('hex') !== asset.sha) throw new Error('plik uszkodzony po drodze');
    await out.sync();
  } finally {
    timer.stop();
    await out.close();
  }
}

async function download() {
  const target = gameFile();
  if (busy || !asset || !target || state.phase === 'ready') return;
  busy = true;
  const fresh = `${target}.nowa`;
  set({ phase: 'downloading', percent: 0, ...asset.info });
  try {
    if (!(await alreadyThere(fresh))) await fetchTo(fresh);
    if (process.platform !== 'win32') {
      fs.chmodSync(fresh, fs.statSync(target).mode | 0o755);
      fs.renameSync(fresh, target);
    }
    set({ phase: 'ready', ...asset.info });
  } catch (err) {
    console.error('aktualizacje:', err.message);
    // katalog tylko do odczytu albo pełny dysk: ponawianie nic nie da, zostaje pobranie ręczne
    if (['EACCES', 'EPERM', 'EROFS', 'ENOSPC', 'EBUSY'].includes(err.code)) set({ phase: 'manual', ...asset.info });
    else set({ phase: 'error', step: 'download', ...asset.info });
    fs.rm(fresh, { force: true }, () => {});
  } finally {
    busy = false;
  }
}

function install() {
  if (state.phase !== 'ready') return;
  restart = true;
  app.quit();
}

// Ścieżki idą przez zmienne środowiska, więc polskie litery, spacje i `&` w nazwie nie mają znaczenia.
const WINDOWS_SWAP = [
  '@echo off',
  'set /a proba=0',
  ':czekaj',
  'ping -n 2 127.0.0.1 >nul',
  'move /y "%SOL_NOWA%" "%SOL_GRA%" >nul 2>&1',
  'if not exist "%SOL_NOWA%" goto gotowe',
  'set /a proba+=1',
  'if %proba% lss 60 goto czekaj',
  ':gotowe',
  'if "%SOL_START%"=="1" start "" "%SOL_GRA%"',
  'del "%~f0"',
  '',
].join('\r\n');

/**
 * Electron zostawia potomkom otwarte pliki zapisu, połączenie z ekranem i plik samej paczki, a sh nie umie
 * zamknąć uchwytów powyżej 9. Przykrywamy więc wszystkie przez /dev/null.
 */
function cleanStdio() {
  const none = fs.openSync('/dev/null', 'r+');
  const last = Math.max(2, ...fs.readdirSync('/proc/self/fd').map(Number));
  return Array(last + 1).fill(none);
}

/** Ostatnia rzecz przed końcem programu. Pomocnik jest osobnym procesem i przeżywa grę. */
function finish() {
  if (state.phase !== 'ready') return;
  const target = gameFile();
  const own = { detached: true, stdio: 'ignore', windowsHide: true, cwd: os.tmpdir() };
  if (process.platform === 'win32') {
    const script = path.join(os.tmpdir(), `sol-aktualizacja-${process.pid}.cmd`);
    fs.writeFileSync(script, WINDOWS_SWAP);
    const env = { ...process.env, SOL_NOWA: `${target}.nowa`, SOL_GRA: target, SOL_START: restart ? '1' : '0' };
    spawn('cmd.exe', ['/d', '/c', script], { ...own, env }).unref();
  } else if (restart) {
    // nowa gra rusza dopiero po końcu starej: dwie naraz biłyby się o plik zapisu
    const env = { ...process.env };
    for (const name of ['APPIMAGE', 'APPDIR', 'ARGV0', 'OWD']) delete env[name];
    const wait = 'while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; shift; exec "$@"';
    spawn('/bin/sh', ['-c', wait, 'sh', String(process.pid), target, ...process.argv.slice(1)], { ...own, env, stdio: cleanStdio() }).unref();
  }
}

module.exports = {
  check,
  download,
  install,
  finish,
  listen: (fn) => (send = fn),
};
