/**
 * Uruchamia gotową paczkę i czeka na ekran tytułowy (pojawia się dopiero po zbudowaniu świata 3D).
 *   node desktop/test-paczki.mjs release/SolZapomnienia-1.0.0-windows.exe ekran.png
 * Renderuje programowo, bo maszyny GitHuba nie mają karty graficznej.
 *
 * Trzeci argument (inna paczka na ten sam system) włącza próbę aktualizacji: udawany serwer wydań podaje ją
 * jako wersję 99.0.0, najpierw z błędną sumą. Gra ma odrzucić zły plik, a z dobrym podmienić się i ruszyć od nowa.
 */
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, createReadStream, existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const [source, shot, next] = process.argv.slice(2);
const WIN = process.platform === 'win32';
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
let file = path.resolve(source);
let digest = '0'.repeat(64);
// bez próby aktualizacji gra ma nie pobierać niczego z prawdziwych wydań
let api = 'http://127.0.0.1:9/brak';
if (next) {
  // kopia pod niewygodną nazwą: spacje, polskie litery i znak specjalny wiersza poleceń
  file = path.join(mkdtempSync(path.join(os.tmpdir(), 'sól & gra ')), `Sól próba${path.extname(source)}`);
  copyFileSync(source, file);
  const server = http.createServer((q, a) => {
    if (q.url === '/plik') return createReadStream(next).pipe(a);
    a.setHeader('content-type', 'application/json');
    a.end(
      JSON.stringify({
        tag_name: 'v99.0.0',
        body: '- Próbna nowość\n* zmiana by @ktos in https://example.com',
        assets: [
          {
            name: WIN ? 'SolZapomnienia-99.0.0-windows.exe' : 'SolZapomnienia-99.0.0-linux-x86_64.AppImage',
            state: 'uploaded',
            size: statSync(next).size,
            digest: `sha256:${digest}`,
            browser_download_url: `${new URL(api).origin}/plik`,
          },
        ],
      }),
    );
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  api = `http://127.0.0.1:${server.address().port}/wydanie`;
}
const PORT = 9455;
const LIMIT = 6 * 60_000;
const start = Date.now();
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const log = (text) => console.log(`${Math.round((Date.now() - start) / 1000)} s: ${text}`);

const child = spawn(
  file,
  [`--remote-debugging-port=${PORT}`, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])],
  { stdio: 'inherit', env: { ...process.env, SOL_TEST_AKTUALIZACJI: api } },
);
child.on('error', (err) => fail(err.message));

function fail(text) {
  console.error(`BŁĄD: ${text}`);
  child.kill();
  process.exit(1);
}

/** Ponawia próbę, aż da wynik albo minie limit. */
async function until(what, attempt) {
  while (Date.now() - start < LIMIT) {
    const result = await attempt().catch(() => null);
    if (result) return result;
    await sleep(1000);
  }
  return fail(`${what}: przekroczony czas`);
}

const page = await until('okno gry', async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
  return list.find((t) => t.type === 'page' && t.url.startsWith('sol://gra/'));
});
log('okno otwarte');

const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((done, bad) => {
  socket.onopen = done;
  socket.onerror = () => bad(new Error('brak połączenia z oknem'));
});
const waiting = new Map();
const errors = [];
let id = 0;
socket.onmessage = ({ data }) => {
  const msg = JSON.parse(data);
  if (msg.method === 'Runtime.exceptionThrown') {
    const e = msg.params.exceptionDetails;
    errors.push(e.exception?.description ?? e.text);
  }
  waiting.get(msg.id)?.(msg.result);
  waiting.delete(msg.id);
};
const send = (method, params = {}) =>
  new Promise((done) => {
    waiting.set(++id, done);
    socket.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression }))?.result?.value;

await send('Runtime.enable');
await until('ekran tytułowy', () => evaluate(`!!document.querySelector('[data-action=title-new]')?.offsetParent`));
log('ekran tytułowy');
if (shot) {
  const image = await Promise.race([send('Page.captureScreenshot'), sleep(60_000)]);
  if (image) writeFileSync(shot, Buffer.from(image.data, 'base64'));
}
if (errors.length) fail(errors.join('\n'));
if (next) await tryUpdate();

async function tryUpdate() {
  const phase = (name) => until(`aktualizacja: ${name}`, () => evaluate(`document.querySelector('.upd')?.dataset.phase === '${name}'`));
  const before = sha(file);
  await phase('error');
  if (sha(file) !== before) fail('gra przyjęła plik ze złą sumą');
  log('plik ze złą sumą odrzucony');
  digest = sha(next);
  await evaluate('SolUpdate.check()');
  await phase('ready');
  log('nowa wersja pobrana');
  if (shot) {
    const image = await Promise.race([send('Page.captureScreenshot'), sleep(60_000)]);
    if (image) writeFileSync(shot, Buffer.from(image.data, 'base64'));
  }
  const gone = new Promise((done) => child.once('exit', () => done(true)));
  void evaluate(`document.querySelector('[data-upd=install]').click()`);
  if (!(await Promise.race([gone, sleep(60_000)]))) fail('gra nie zamknęła się do aktualizacji');
  await until('podmiana pliku', async () => sha(file) === digest && !existsSync(`${file}.nowa`));
  log('plik gry podmieniony');
  // nowa gra ma ruszyć sama; stara już się skończyła, więc każdy jej proces jest nowy
  const running = () =>
    WIN
      ? execFileSync('tasklist', ['/FI', 'IMAGENAME eq Sol Zapomnienia.exe', '/NH']).toString().includes('.exe')
      : fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.ok);
  await until('ponowne uruchomienie', async () => running());
  log('nowa wersja uruchomiona');
  if (WIN) execFileSync('taskkill', ['/F', '/T', '/IM', 'Sol Zapomnienia.exe']);
  else {
    const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
    const end = new WebSocket(webSocketDebuggerUrl);
    end.onopen = () => end.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
    await sleep(3000);
  }
  process.exit(0);
}

// zamknięcie okna ma zakończyć cały program
const closed = new Promise((done) => child.once('exit', () => done(true)));
void evaluate('window.close()');
if (!(await Promise.race([closed, sleep(60_000)]))) fail('program nie zamknął się razem z oknem');
log('zamknięte, wszystko działa');
process.exit(0);
