/**
 * BenchmarkController — test płynności z menu głównego: pięć miejsc świata, licznik klatek, potem
 * dobór profilu grafiki w najcięższej scenie i wynik do skopiowania.
 */
import type { FlightPath, GameEngine } from '../engine/Engine';
import { IS_MOBILE } from '../mobile/device';
import type { GameSettings } from '../types/game';
import { GAME_VERSION } from '../version';
import { PRESETS } from './ExtrasController';

interface BenchCallbacks {
  engine: Pick<GameEngine, 'startCinematicCutscene' | 'stopCinematicCutscene' | 'setCinematicTime' | 'isWorldArriving' | 'measureFrames' | 'setBenchMine' | 'describeOutput'>;
  getSettings(): GameSettings;
  /** Ustawia grafikę tylko na czas próby, bez zapisu. */
  preview(patch: Partial<GameSettings>): void;
  keep(patch: Partial<GameSettings>): void;
  onOverlayChange(): void;
}

interface Scene { name: string; path: FlightPath | null }
export interface FrameStats { fps: number; low: number; worst: number }

const SCENES: readonly Scene[] = [
  { name: 'Dolina o zmierzchu', path: { hour: 17.2, weather: 'amber_dusk', pos: [[-195, 34, -130], [-35, 20, -230], [48, 15, -295]], look: [[-60, 8, -265], [40, 8, -340], [30, 6, -420]] } },
  { name: 'Solnogród, śródmieście', path: { hour: 13, weather: 'stillness', pos: [[6590, 60, -2300], [6520, 34, -2360], [6458, 26, -2436]], look: [[6500, 24, -2560], [6460, 18, -2620], [6400, 16, -2660]] } },
  { name: 'Góry nad Zarzeczem', path: { hour: 11, weather: 'stillness', pos: [[12640, 190, -8760], [12760, 180, -8900], [12900, 175, -9000]], look: [[12900, 170, -9100], [13000, 200, -9500], [13100, 260, -9900]] } },
  { name: 'Morze i kurort nocą', path: { hour: 21.5, weather: 'stillness', pos: [[-10420, 40, 2250], [-10520, 26, 2330], [-10600, 22, 2420]], look: [[-10600, 8, 2400], [-10680, 6, 2440], [-10800, 4, 2500]] } },
  { name: 'Kopalnia S-47, podziemna osada', path: null },
];
/** Sekundy: rozbieg na shadery i siatki, potem pomiar. */
const WARM = 2, MEASURE = 6, TUNE_WARM = 1.4, TUNE_MEASURE = 2.6;

/** Profile od najlżejszego; gra bierze ostatni, który utrzyma swój próg. */
const LADDER: ReadonlyArray<readonly [id: string, minFps: number, minLow: number]> = IS_MOBILE
  ? [['m_save', 0, 0], ['m_auto', 34, 22], ['m_quality', 50, 34]]
  : [['ultra_90', 0, 0], ['performance_60', 52, 36], ['best_fsr', 55, 42]];

export function frameStats(ms: readonly number[]): FrameStats {
  if (!ms.length) return { fps: 0, low: 0, worst: 0 };
  const sorted = [...ms].sort((a, b) => b - a), n = Math.max(1, Math.round(sorted.length / 100));
  const sum = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0);
  return { fps: 1000 / (sum(ms) / ms.length), low: 1000 / (sum(sorted.slice(0, n)) / n), worst: sorted[0] };
}

const STYLE = `
.sz-bench{position:fixed;inset:0;z-index:9600;display:grid;place-items:center;padding:14px;background:rgba(10,9,7,.78);color:#2a2320;font:14px/1.5 'IBM Plex Mono',monospace}
.sz-bench[hidden]{display:none}
.sz-bench.is-running{place-items:end start;background:none;padding:max(18px,env(safe-area-inset-bottom)) 18px}
.sz-bench__card{box-sizing:border-box;width:min(640px,100%);max-height:94vh;overflow:auto;background:#e9e0c8;border:2px solid #8f6f3e;padding:16px 20px 18px}
.sz-bench h2{margin:0 0 8px;font:700 24px/1.2 'IBM Plex Serif',Georgia,serif}
.sz-bench p{margin:6px 0}
.sz-bench table{width:100%;border-collapse:collapse;margin:10px 0;font-variant-numeric:tabular-nums}
.sz-bench th{font-size:11px;text-align:right;color:#6a5a44}
.sz-bench td{border-top:1px solid #b9a77f;padding:5px 0;text-align:right}
.sz-bench :is(td,th):first-child{text-align:left}
.sz-bench td b{font-size:17px}
.sz-bench textarea{box-sizing:border-box;width:100%;height:92px;resize:none;background:#f6f0df;border:1px solid #8f6f3e;color:#2a2320;font:11.5px/1.45 'IBM Plex Mono',monospace;padding:8px}
.sz-bench__row{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.sz-bench button{min-height:42px;padding:8px 16px;border:1px solid #1c2c24;background:#2f4a3c;color:#f4eedd;font:600 14px/1.2 'IBM Plex Mono',monospace;cursor:pointer}
.sz-bench button.is-quiet{background:none;color:#2a2320;border-color:#8f6f3e}
.sz-bench button:focus-visible{outline:3px solid #d9781f;outline-offset:2px}
.sz-bench__live{background:rgba(20,17,13,.82);color:#f1e8d2;padding:10px 16px 12px;min-width:250px}
.sz-bench__live strong{display:block;font:700 17px/1.3 'IBM Plex Serif',Georgia,serif}
.sz-bench__live progress{display:block;width:100%;height:5px;margin-top:8px;accent-color:#d99a2b}
@media (max-width:560px){.sz-bench__card{padding:14px}.sz-bench__row button{flex:1 1 45%}}
body.is-bench #ui-root,body.is-bench .mui{visibility:hidden}
`;

export class BenchmarkController {
  private readonly el: HTMLDivElement;
  private readonly style = document.createElement('style');
  private state: 'zamkniety' | 'karta' | 'pomiar' = 'zamkniety';
  /** numer przebiegu: przerwany test nie dopisuje się do nowego */
  private run = 0;
  private report = '';
  private before: Partial<GameSettings> = {};

  constructor(private readonly cb: BenchCallbacks) {
    this.style.textContent = STYLE;
    document.head.append(this.style);
    this.el = document.createElement('div');
    this.el.className = 'sz-bench';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Test płynności');
    this.el.addEventListener('click', this.onClick);
    document.body.append(this.el);
    window.addEventListener('keydown', this.onKey, true);
  }

  isOpen(): boolean { return this.state !== 'zamkniety'; }

  dispose(): void {
    this.close();
    window.removeEventListener('keydown', this.onKey, true);
    this.el.remove();
    this.style.remove();
  }

  open(): void {
    if (this.state !== 'zamkniety') return;
    this.card(`<h2>Test płynności</h2>
      <p>Kamera przeleci przez pięć miejsc: dolinę, Solnogród, góry, kurort i kopalnię. Gra policzy klatki, a na końcu sama dobierze grafikę do tego sprzętu.</p>
      <p>Trwa to około minuty, na wolniejszym sprzęcie dłużej. Nie przełączaj w tym czasie okna.</p>
      <div class="sz-bench__row"><button type="button" data-b="start">Zacznij test</button><button type="button" class="is-quiet" data-b="close">Wróć</button></div>`);
  }

  close(): void {
    if (this.state === 'zamkniety') return;
    if (this.state === 'pomiar') this.stopRun();
    this.state = 'zamkniety';
    this.el.hidden = true;
    this.cb.onOverlayChange();
  }

  private card(html: string): void {
    this.state = 'karta';
    this.el.hidden = false;
    this.el.classList.remove('is-running');
    this.el.innerHTML = `<div class="sz-bench__card">${html}</div>`;
    this.el.querySelector<HTMLButtonElement>('button')?.focus();
    this.cb.onOverlayChange();
  }

  private readonly onKey = (ev: KeyboardEvent): void => {
    if (this.state === 'zamkniety') return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      if (!ev.repeat) this.close();
    }
    // reszta klawiszy zostaje dla przycisków karty, gra ich nie widzi
    if (ev.key === 'Escape' || this.state === 'pomiar' || !['Tab', 'Enter', ' '].includes(ev.key)) ev.stopImmediatePropagation();
  };

  private readonly onClick = (ev: MouseEvent): void => {
    const what = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-b]')?.dataset.b;
    if (what === 'close' || what === 'stop') this.close();
    else if (what === 'start') void this.measureAll();
    else if (what === 'copy') void this.copy();
    else if (what === 'share') void navigator.share({ title: 'Sól Zapomnienia: test płynności', text: this.report }).catch(() => undefined);
    else if (what === 'undo') {
      this.cb.keep(this.before);
      this.el.querySelector('[data-note]')!.textContent = 'Wróciły poprzednie ustawienia grafiki.';
      (ev.target as HTMLButtonElement).remove();
    }
  };

  /** Schowek w WebView bywa zamknięty, wtedy zostaje zaznaczony tekst i stare polecenie kopiowania. */
  private async copy(): Promise<void> {
    const area = this.el.querySelector('textarea')!;
    let ok = true;
    try {
      await navigator.clipboard.writeText(this.report);
    } catch {
      area.focus();
      area.select();
      ok = document.execCommand('copy');
    }
    this.el.querySelector('[data-note]')!.textContent = ok ? 'Skopiowane. Wklej wynik w wiadomości.' : 'Zaznacz tekst poniżej i skopiuj go ręcznie.';
  }

  private stopRun(): void {
    this.run++;
    this.cb.engine.measureFrames(false);
    this.cb.engine.stopCinematicCutscene();
    this.cb.engine.setBenchMine(false);
    this.cb.preview({});
    document.body.classList.remove('is-bench');
  }

  /** Czeka klatkami przeglądarki; `false`, gdy test przerwano. */
  private wait(seconds: number, id: number, each?: (t: number) => void, frames = 0): Promise<boolean> {
    return new Promise((done) => {
      const t0 = performance.now();
      let n = 0;
      const tick = (): void => {
        if (id !== this.run) return done(false);
        const t = (performance.now() - t0) / 1000;
        each?.(t);
        if (t >= seconds && n++ >= frames) done(true);
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  private async arrive(id: number): Promise<boolean> {
    for (let i = 0; i < 40 && (i < 1 || this.cb.engine.isWorldArriving()); i++) if (!(await this.wait(0.25, id))) return false;
    return true;
  }

  private show(scene: Scene, seconds: number): void {
    const e = this.cb.engine;
    e.stopCinematicCutscene();
    e.setBenchMine(!scene.path);
    if (scene.path) e.startCinematicCutscene('intro', seconds, scene.path);
  }

  private async measureAll(): Promise<void> {
    const id = ++this.run, e = this.cb.engine, results: FrameStats[] = [];
    const own = this.cb.getSettings();
    this.before = {};
    for (const p of PRESETS) for (const k of Object.keys(p.patch) as Array<keyof GameSettings>) (this.before as Record<string, unknown>)[k] = own[k];
    this.state = 'pomiar';
    document.body.classList.add('is-bench');
    this.el.classList.add('is-running');
    this.el.innerHTML = `<div class="sz-bench__live"><strong data-name></strong><span data-fps></span><progress max="1" value="0"></progress></div>`;
    const name = this.el.querySelector('[data-name]')!, live = this.el.querySelector('[data-fps]')!, bar = this.el.querySelector('progress')!;
    this.cb.onOverlayChange();
    this.cb.preview({ fpsLimit: 0 });
    const steps = SCENES.length + LADDER.length;

    for (const [i, scene] of SCENES.entries()) {
      name.textContent = scene.name;
      live.textContent = 'rozbieg';
      this.show(scene, WARM + MEASURE);
      if (!(await this.arrive(id))) return;
      const fly = (from: number) => (t: number): void => {
        if (scene.path) e.setCinematicTime(from + t);
        bar.value = (i + (from + t) / (WARM + MEASURE)) / steps;
      };
      if (!(await this.wait(WARM, id, fly(0), 6))) return;
      e.measureFrames(true);
      live.textContent = 'liczę klatki';
      if (!(await this.wait(MEASURE, id, fly(WARM)))) return;
      results.push(frameStats(e.measureFrames(false)));
    }

    // dobór: w najcięższej scenie, od najlżejszego profilu w górę, do pierwszego za ciężkiego
    const hard = results.reduce((a, r, i) => (r.fps < results[a].fps ? i : a), 0);
    let best = LADDER[0][0];
    const tuned: string[] = [];
    this.show(SCENES[hard], LADDER.length * (TUNE_WARM + TUNE_MEASURE));
    if (!(await this.arrive(id))) return;
    for (const [i, [preset, minFps, minLow]] of LADDER.entries()) {
      const p = PRESETS.find((q) => q.id === preset)!;
      name.textContent = `Dobieram grafikę: ${p.title}`;
      live.textContent = SCENES[hard].name;
      this.cb.preview({ ...p.patch, fpsLimit: 0 });
      const at = i * (TUNE_WARM + TUNE_MEASURE);
      const fly = (from: number) => (t: number): void => {
        if (SCENES[hard].path) e.setCinematicTime(from + t);
        bar.value = (SCENES.length + (from + t) / (TUNE_WARM + TUNE_MEASURE)) / steps;
      };
      if (!(await this.wait(TUNE_WARM, id, fly(at), 4))) return;
      e.measureFrames(true);
      if (!(await this.wait(TUNE_MEASURE, id, fly(at + TUNE_WARM)))) return;
      const r = frameStats(e.measureFrames(false));
      tuned.push(`${preset} ${r.fps.toFixed(0)}/${r.low.toFixed(0)}`);
      if (r.fps < minFps || r.low < minLow) break;
      best = preset;
    }
    const out = e.describeOutput(), chosen = PRESETS.find((p) => p.id === best)!;
    this.stopRun();
    this.cb.keep(chosen.patch);
    this.finish(results, tuned, chosen, out, own);
  }

  private finish(results: FrameStats[], tuned: string[], chosen: (typeof PRESETS)[number], out: { gpu: string; canvas: string; scene: string }, own: GameSettings): void {
    const avg = results.reduce((s, r) => s + 1000 / r.fps, 0) / results.length;
    const nav = navigator as Navigator & { deviceMemory?: number };
    this.report = [
      `Sól Zapomnienia ${GAME_VERSION} · test płynności`,
      `Karta: ${out.gpu}`,
      `Ekran: ${out.canvas} (scena ${out.scene}), ${IS_MOBILE ? 'telefon' : 'komputer'}, wątki: ${nav.hardwareConcurrency ?? '?'}${nav.deviceMemory ? `, pamięć: ${nav.deviceMemory} GB` : ''}`,
      `Ustawienia: ${own.resolutionMode ?? 'native'}, cienie ${own.shadowQuality}, RT ${own.rayTracing ?? 'off'}, tłum ${own.crowdDensity ?? 'high'}`,
      ...results.map((r, i) => `${SCENES[i].name}: ${r.fps.toFixed(0)} FPS, 1% ${r.low.toFixed(0)}, najdłuższa ${r.worst.toFixed(0)} ms`),
      `Razem: ${(1000 / avg).toFixed(0)} FPS · profile (śr./1%): ${tuned.join(', ')}`,
      `Wybrano: ${chosen.title}`,
    ].join('\n');
    const rows = results.map((r, i) => `<tr><td>${SCENES[i].name}</td><td><b>${r.fps.toFixed(0)}</b></td><td>${r.low.toFixed(0)}</td><td>${r.worst.toFixed(0)} ms</td></tr>`).join('');
    this.card(`<h2>Średnio ${(1000 / avg).toFixed(0)} klatek na sekundę</h2>
      <table><thead><tr><th>Miejsce</th><th>średnio</th><th>najgorszy 1%</th><th>najdłuższa</th></tr></thead><tbody>${rows}</tbody></table>
      <p>Ustawiony profil: <b>${chosen.title}</b>. ${chosen.desc}.</p>
      <textarea readonly aria-label="Wynik do skopiowania">${this.report.replace(/</g, '&lt;')}</textarea>
      <p data-note role="status"></p>
      <div class="sz-bench__row"><button type="button" data-b="copy">Skopiuj wynik</button>
        ${'share' in navigator ? '<button type="button" data-b="share">Udostępnij</button>' : ''}
        <button type="button" class="is-quiet" data-b="undo">Przywróć moją grafikę</button>
        <button type="button" class="is-quiet" data-b="close">Zamknij</button></div>`);
  }
}
