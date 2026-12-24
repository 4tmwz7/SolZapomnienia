/**
 * Uruchamia gotową paczkę i czeka na ekran tytułowy (pojawia się dopiero po zbudowaniu świata 3D).
 *   node desktop/test-paczki.mjs release/SolZapomnienia-1.0.0-windows.exe ekran.png
 * Renderuje programowo, bo maszyny GitHuba nie mają karty graficznej.
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const [file, shot] = process.argv.slice(2);
const PORT = 9455;
const LIMIT = 6 * 60_000;
const start = Date.now();
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const log = (text) => console.log(`${Math.round((Date.now() - start) / 1000)} s: ${text}`);

const child = spawn(
  path.resolve(file),
  [`--remote-debugging-port=${PORT}`, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  { stdio: 'inherit' },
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

// zamknięcie okna ma zakończyć cały program
const closed = new Promise((done) => child.once('exit', () => done(true)));
void evaluate('window.close()');
if (!(await Promise.race([closed, sleep(60_000)]))) fail('program nie zamknął się razem z oknem');
log('zamknięte, wszystko działa');
process.exit(0);
