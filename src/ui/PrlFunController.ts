/**
 * PrlFunController — zabawy z podwórek GS: wyścig kapsli, flipper, album historyjek z gumy
 * balonowej, skup butelek i seans kina objazdowego. Stan zapisuje przez `getState`/`setState`.
 */
import { IS_MOBILE } from '../mobile/device';
import { CAPS_STAGES } from '../data/capsStages';
import { HILL_LAYOUT, HILL_SHOPS, hillAt } from '../data/hillShops';
import {
  BOTTLE_PRICE, CRATE_BONUS, CRATE_SIZE, FLIPPER_GOALS, FLIPPER_PRICE, FUN_LEVELS, GUM_PRICE, GUM_PRIZE, GUM_STRIPS, STAGE_PRIZE, STAGE_REPEAT,
  bottleSpots, drawStrip, spareStrips, type GumStrip, type PrlState,
} from '../data/prlFun';
import type { JobSpot } from '../engine/Engine';
import { drawReel, REEL_SECONDS } from '../engine/filmReel';
import { CAP_R, CapsRace, MAX_FLICK } from './prl/capsRace';
import { BALL_R, Pinball, TABLE_H, TABLE_W, WALLS } from './prl/pinball';
import { stripHtml } from './prl/strips';

type Panel = 'kapsle' | 'flipper' | 'guma' | 'skup' | 'kino';

export interface PrlFunCallbacks {
  getState(): PrlState;
  setState(next: PrlState): void;
  getCash(): number;
  spendCash(amount: number): boolean;
  addCash(amount: number, reason: string): void;
  heal(amount: number): void;
  useSaturator(): void;
  setSpots(spots: JobSpot[]): void;
  onBottles(taken: ReadonlySet<string>): void;
  toast(kicker: string, title: string, text: string): void;
  sound(kind: 'click' | 'cash' | 'hit' | 'win' | 'tick'): void;
  onOverlayChange(): void;
}

const KWAS_PRICE = 30;
const KWAS_HEAL = 45;
const STYLE_ID = 'sz-prlfun-styles';
const STYLES = `
.sz-fun .fun-card{width:min(820px,100%);max-height:94vh;overflow:auto;background:#e9e0c8;color:#2a2320;border:2px solid #8f6f3e;border-radius:6px;padding:14px 18px 16px;box-shadow:0 24px 60px rgba(0,0,0,.7);font:14px/1.5 'IBM Plex Mono','Courier New',monospace}
.sz-fun .fun-card.is-narrow{width:min(470px,100%)}
.sz-fun .fun-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;border-bottom:2px solid #2a2320;padding-bottom:8px;margin-bottom:10px}
.sz-fun h2{margin:0;font:700 21px/1.2 'IBM Plex Serif',Georgia,serif}
.sz-fun p{margin:4px 0}
.sz-fun button{font:600 13px/1.2 inherit;font-family:inherit;background:#2f4a3c;color:#f4eedd;border:1px solid #1c2c24;border-radius:4px;padding:8px 13px;cursor:pointer;min-height:36px}
.sz-fun button:hover:not(:disabled){background:#3f6350}
.sz-fun button:focus-visible{outline:3px solid #d9781f;outline-offset:2px}
.sz-fun button:disabled{background:#b5ab93;color:#5f5847;border-color:#a2977d;cursor:default}
.sz-fun .fun-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0}
.sz-fun button[aria-pressed="false"]{background:#f3ecd8;color:#2a2320;border-color:#8f6f3e}
.sz-fun canvas{display:block;width:100%;height:auto;border:2px solid #2a2320;border-radius:4px;touch-action:none}
.sz-fun .fun-msg{min-height:1.5em;font-weight:700;color:#8a2a1c}
.sz-fun .fun-stages{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}
.sz-fun .fun-stages article{border:1px solid #8f6f3e;padding:10px;background:#f3ecd8;display:flex;flex-direction:column;gap:4px}
.sz-fun .fun-stages article button{margin-top:auto}
.sz-fun .fun-album{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin-top:10px}
.sz-fun .fun-album button{background:#f3ecd8;color:#2a2320;border:1px solid #8f6f3e;text-align:left;min-height:58px}
.sz-fun .fun-album button:hover:not(:disabled){background:#fff6dc}
.sz-fun .fun-album button:disabled{background:repeating-linear-gradient(45deg,#d8cfb8 0 7px,#cfc5ac 7px 14px);color:#6a614e}
.sz-fun .fun-album small{display:block;font-weight:400}
.sz-fun .fun-strip{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;background:#fff;border:1px solid #2a2320;padding:8px;margin-top:8px}
.sz-fun .fun-strip figure{margin:0}
.sz-fun .fun-strip svg{display:block;width:100%;border:2px solid #2a2320}
.sz-fun .fun-strip figcaption{font:700 12px/1.3 'Comic Sans MS','Arial Narrow',Arial,sans-serif;text-align:center;padding-top:5px}
@media (max-width:560px){.sz-fun .fun-strip{grid-template-columns:1fr}.sz-fun .fun-card{padding:10px}}
.sz-fun .fun-film{width:min(1180px,96vw);background:#0c0a07;border:0;padding:12px;color:#d8d0ba}
.sz-fun .fun-film canvas{border-color:#0c0a07}
.sz-fun .fun-track{max-width:min(100%,calc((94vh - 235px)*1.5));min-width:min(100%,300px);margin:0 auto;touch-action:none}
.sz-fun .fun-screen{max-width:calc((94vh - 95px)*1.777);margin:0 auto}
.sz-fun .fun-table{max-width:min(340px,calc((94vh - 190px)*.6));margin:0 auto}
@media (max-height:520px){.sz-fun .fun-table{max-width:none}.sz-fun .fun-table canvas{width:auto;height:calc(100vh - 128px);min-height:190px;margin:0 auto}.sz-fun .fun-on~p:not(.fun-msg){display:none}}
`;

const zl = (n: number): string => `${n.toLocaleString('pl-PL')} zł`;
const plural = (n: number, one: string, few: string, many: string): string =>
  `${n} ${n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many}`;
const butelek = (n: number): string => plural(n, 'butelka', 'butelki', 'butelek');

export class PrlFunController {
  private readonly overlay: HTMLDivElement;
  private panel: Panel | null = null;
  private raf = 0;
  private last = 0;
  private message = '';
  private strip: GumStrip | null = null;
  private race: CapsRace | null = null;
  private angle = 0;
  private hold = -1;
  private wait = 0;
  private spin = 0;
  private ball: Pinball | null = null;
  private pull = -1;
  private filmAt = 0;
  private canvas: HTMLCanvasElement | null = null;

  constructor(private readonly cb: PrlFunCallbacks) {
    if (!document.getElementById(STYLE_ID)) {
      const el = document.createElement('style');
      el.id = STYLE_ID;
      el.textContent = STYLES;
      document.head.appendChild(el);
    }
    this.overlay = document.createElement('div');
    this.overlay.className = 'prl-overlay sz-fun';
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-modal', 'true');
    this.overlay.hidden = true;
    this.overlay.addEventListener('click', this.onClick);
    document.body.appendChild(this.overlay);
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.onBlur);
  }

  isOpen(): boolean {
    return this.panel !== null;
  }

  /** Po wczytaniu innego zapisu. */
  reload(): void {
    this.close();
    this.sync();
  }

  close(): void {
    if (!this.panel) return;
    cancelAnimationFrame(this.raf);
    this.panel = null;
    this.race = null;
    this.ball = null;
    this.canvas = null;
    this.hold = this.pull = -1;
    this.spin = 0;
    this.message = '';
    this.overlay.hidden = true;
    this.overlay.innerHTML = '';
    this.cb.onOverlayChange();
  }

  dispose(): void {
    this.close();
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.onBlur);
    this.overlay.remove();
    document.getElementById(STYLE_ID)?.remove();
  }

  /** Podpowiedzi [E] i butelki w świecie według bieżącego zapisu. */
  sync(): void {
    const st = this.cb.getState(), taken = new Set(st.bottles);
    const spots: JobSpot[] = [];
    const add = (id: string, at: { x: number; z: number }, radius: number, label: string, sublabel: string): void => {
      spots.push({ id, x: at.x, z: at.z, radius, interiorId: null, label, sublabel });
    };
    for (const s of HILL_SHOPS) {
      const at = (k: 'board' | 'sweets' | 'drink' | 'play'): { x: number; z: number } => hillAt(s, HILL_LAYOUT[k][0], HILL_LAYOUT[k][1]);
      add('job:board', at('board'), 3, 'Tablica zleceń', 'Przewozy: weź kurs prosto ze wzgórza');
      add('prl:guma', at('sweets'), 2.1, 'Guma balonowa z historyjką', `${GUM_PRICE} zł · album ${Object.keys(st.gum).length}/${GUM_STRIPS.length}`);
      if (s.drink === 'saturator') add('prl:saturator', at('drink'), 2.6, 'Saturator', 'Woda z sokiem · 20 zł');
      if (s.drink === 'kwas') add('prl:kwas', at('drink'), 2.6, 'Kwas chlebowy z beczki', `Kubek · ${KWAS_PRICE} zł`);
      if (s.play === 'kapsle') add('prl:kapsle', at('play'), 3.4, 'Wyścig Pokoju', 'Kapsle · zagraj z chłopakami z podwórka');
      if (s.play === 'skup') add('prl:skup', at('play'), 3.4, 'Skup butelek', `${zl(BOTTLE_PRICE)} za sztukę · masz: ${st.bottles.length - st.sold}`);
      if (s.play === 'salon') add('prl:flipper', at('play'), 3.4, 'Salon gier', `Flipper „Odrzutowiec” · ${FLIPPER_PRICE} zł`);
      if (s.play === 'kino') add('prl:kino', at('play'), 3.4, 'Kino objazdowe', 'Usiądź i obejrzyj kreskówkę');
    }
    for (const b of bottleSpots()) if (!taken.has(b.id)) add(`prl:butelka:${b.id}`, b, 2.2, 'Butelka po oranżadzie', 'Zabierz na skup');
    this.cb.setSpots(spots);
    this.cb.onBottles(taken);
  }

  interact(id: string): void {
    const kind = id.split(':')[1];
    if (kind === 'butelka') this.takeBottle(id.slice('prl:butelka:'.length));
    else if (kind === 'saturator') this.cb.useSaturator();
    else if (kind === 'kwas') {
      if (!this.cb.spendCash(KWAS_PRICE)) this.cb.toast('Kwas chlebowy', 'Brakuje drobnych', `Kubek kosztuje ${KWAS_PRICE} zł.`);
      else this.cb.heal(KWAS_HEAL);
    } else if (kind === 'kapsle' || kind === 'flipper' || kind === 'guma' || kind === 'skup' || kind === 'kino') this.open(kind);
  }

  private takeBottle(id: string): void {
    const st = this.cb.getState();
    if (st.bottles.includes(id)) return;
    st.bottles.push(id);
    this.cb.setState(st);
    this.sync();
    this.cb.sound('click');
    const have = st.bottles.length - st.sold;
    this.cb.toast('Butelki', `W siatce: ${butelek(have)}`, st.bottles.length === 1 ? 'Skup jest przy sklepie GS w Brzozówce, na wzgórzu na południowym zachodzie.' : `Znalezione: ${st.bottles.length}/${bottleSpots().length}.`);
  }

  private open(panel: Panel): void {
    const was = this.panel === null;
    this.panel = panel;
    this.message = '';
    this.strip = null;
    this.overlay.hidden = false;
    if (panel === 'kino') this.filmAt = 0;
    this.render();
    if (was) this.cb.onOverlayChange();
  }

  // ── widoki ──

  private render(): void {
    const v = this.panel;
    if (!v) return;
    cancelAnimationFrame(this.raf);
    const [title, body, cls] =
      v === 'kapsle' ? this.viewCaps() : v === 'flipper' ? this.viewPinball() : v === 'guma' ? this.viewGum() : v === 'skup' ? this.viewBuyback() : this.viewFilm();
    this.overlay.setAttribute('aria-label', title);
    this.overlay.innerHTML = `<div class="fun-card ${cls}"><header class="fun-head"><h2>${title}</h2><button type="button" data-fun="close">Zamknij [Esc]</button></header>${body}</div>`;
    this.canvas = this.overlay.querySelector('canvas');
    if (this.canvas) {
      // flipper słucha całej szerokości okna: kciuki trzyma się obok stołu, nie na nim
      const pad = this.canvas.closest<HTMLElement>('.fun-table') ?? this.canvas;
      pad.addEventListener('pointerdown', this.onPointer);
      pad.addEventListener('pointermove', this.onPointer);
      pad.addEventListener('pointerup', this.onPointer);
      pad.addEventListener('pointercancel', this.onPointer);
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }
    this.overlay.querySelector<HTMLButtonElement>('[data-focus]')?.focus();
  }

  /** Wspólny wybór trudności dla kapsli i flippera. */
  private levelRow(): string {
    const now = this.cb.getState().level;
    return `<div class="fun-row" role="group" aria-label="Trudność">${FUN_LEVELS.map((l, i) => `<button type="button" data-fun="level" data-val="${i}" aria-pressed="${i === now}">${l.name}</button>`).join('')}</div>`;
  }

  private viewCaps(): [string, string, string] {
    if (this.race) {
      return [`Wyścig Pokoju · ${this.race.stage.title}`, `<div class="fun-track"><canvas width="1080" height="720" aria-label="Trasa narysowana kredą"></canvas></div>
        <p class="fun-msg" data-msg role="status"></p>
        <p>Wskaż kierunek, przytrzymaj, żeby zebrać siłę, i puść.${IS_MOBILE ? '' : ' Z klawiatury: strzałki i spacja.'} Kto wypadnie za kredę, wraca.</p>
        <div class="fun-row"><button type="button" data-fun="caps-menu">Wróć do etapów</button></div>`, ''];
    }
    const won = this.cb.getState().stages, pay = FUN_LEVELS[this.cb.getState().level].pay;
    const cards = CAPS_STAGES.map((s, i) => {
      const locked = i > 0 && !won.includes(CAPS_STAGES[i - 1].id), done = won.includes(s.id);
      return `<article><b>${s.title}</b><span>${s.note}</span><span>${done ? `Wygrany. Powtórka: ${zl(STAGE_REPEAT * pay)}` : `Nagroda: ${zl(STAGE_PRIZE * (i + 1) * pay)}`}</span>
        <button type="button" data-fun="caps-start" data-val="${i}"${locked ? ' disabled' : ''}${!locked && !done ? ' data-focus' : ''}>${locked ? 'Najpierw poprzedni etap' : 'Startuj'}</button></article>`;
    }).join('');
    return ['Wyścig Pokoju', `<p>Kapsel z biało-czerwoną flagą pod szkiełkiem, trasa kredą, trzech rywali. Pierwszy na mecie bierze pulę. Im trudniej, tym pewniejsza ręka rywali i większa pula, a na trudnym pstrykasz ostatni.</p>${this.levelRow()}<div class="fun-stages">${cards}</div><p class="fun-msg" role="status">${this.message}</p>`, ''];
  }

  private viewPinball(): [string, string, string] {
    const st = this.cb.getState(), next = FLIPPER_GOALS[st.flipperPaid];
    const free = !this.ball || this.ball.over;
    return ['Flipper „Odrzutowiec”', `${free ? `${this.levelRow()}<p>${['Pięć kulek, lżejszy stół, szybko stracona kulka wraca. Punkty ×0,5.', 'Trzy kulki, stół jak w Ustce.', 'Trzy kulki, stromy stół. Punkty ×2.'][st.level]}</p>
      <div class="fun-row"><button type="button" data-fun="ball-start">Wrzuć monetę · ${zl(FLIPPER_PRICE)}</button></div>` : ''}<div class="fun-table${free ? '' : ' fun-on'}"><canvas width="${TABLE_W * 2}" height="${TABLE_H * 2}" aria-label="Stół flippera"></canvas></div>
      <p class="fun-msg" data-msg role="status">${this.message}</p>
      <p>Rekord: <b data-best>${st.flipper}</b> · ${next ? `przy ${next.score} pkt nagroda ${zl(next.zloty)}` : 'wszystkie nagrody odebrane'}</p>
      <p>${IS_MOBILE ? 'Przytrzymaj stół i puść, żeby wystrzelić kulkę. Potem lewy kciuk to lewa łapka, prawy to prawa.' : 'Łapki: ← → albo A i D (na ekranie lewa i prawa połowa stołu). Spacja: przytrzymaj i puść, żeby wystrzelić kulkę.'}</p>
      `, 'is-narrow'];
  }

  private viewGum(): [string, string, string] {
    const st = this.cb.getState(), have = GUM_STRIPS.filter((s) => st.gum[s.id]).length, spare = spareStrips(st);
    const album = GUM_STRIPS.map((s, i) => {
      const n = st.gum[s.id] ?? 0;
      return `<button type="button" data-fun="strip" data-val="${s.id}"${n ? '' : ' disabled'}>${i + 1}. ${n ? s.title : 'brak'}<small>${n > 1 ? `sztuk: ${n}` : n ? 'jest' : 'szukaj dalej'}</small></button>`;
    }).join('');
    const shown = this.strip ? `<p><b>${this.strip.title}</b></p><div class="fun-strip">${stripHtml(this.strip, GUM_STRIPS.indexOf(this.strip))}</div>` : '';
    const prize = have === GUM_STRIPS.length && !st.gumPrize ? `<button type="button" data-fun="gum-prize">Pokaż pełny album · ${zl(GUM_PRIZE)}</button>` : '';
    return ['Guma balonowa z historyjką', `<p>Album: <b>${have}/${GUM_STRIPS.length}</b> · na wymianę: <b>${spare}</b></p>
      <div class="fun-row"><button type="button" data-fun="gum-buy" data-focus>Kup gumę · ${zl(GUM_PRICE)}</button>
      <button type="button" data-fun="gum-swap"${spare >= 3 && have < GUM_STRIPS.length ? '' : ' disabled'}>Wymień 3 podwójne na brakującą</button>${prize}</div>
      <p class="fun-msg" role="status">${this.message}</p>${shown}<div class="fun-album">${album}</div>`, ''];
  }

  private viewBuyback(): [string, string, string] {
    const st = this.cb.getState(), have = st.bottles.length - st.sold, all = bottleSpots().length;
    const next = CRATE_SIZE - (st.sold % CRATE_SIZE);
    return ['Skup butelek i makulatury', `<p>„Szkło całe, bez korka. Za skrzynkę dwudziestu dopłacam, bo nie muszę liczyć”.</p>
      <p>W siatce: <b>${butelek(have)}</b> · znalezione w okolicy: <b>${st.bottles.length}/${all}</b></p>
      <p>Cena: ${zl(BOTTLE_PRICE)} za sztukę. Do dopłaty ${zl(CRATE_BONUS)} za skrzynkę brakuje: ${next}.</p>
      <p>Butelki stoją przy sklepach, stacjach CPN, leśnych chatkach i na podwórkach GS.</p>
      <p class="fun-msg" role="status">${this.message}</p>
      <div class="fun-row"><button type="button" data-fun="sell" data-focus${have ? '' : ' disabled'}>Oddaj wszystkie · ${zl(this.worth(st))}</button></div>`, 'is-narrow'];
  }

  private viewFilm(): [string, string, string] {
    return ['Kino objazdowe', '<div class="fun-screen"><canvas width="960" height="540" aria-label="Kreskówka: Kropek i Solniczka"></canvas></div>', 'fun-film'];
  }

  private worth(st: PrlState): number {
    const n = st.bottles.length;
    return (n - st.sold) * BOTTLE_PRICE + (Math.floor(n / CRATE_SIZE) - Math.floor(st.sold / CRATE_SIZE)) * CRATE_BONUS;
  }

  // ── zdarzenia ──

  private readonly onClick = (ev: MouseEvent): void => {
    if (ev.target === this.overlay) return this.close();
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-fun]');
    if (!btn || btn.disabled) return;
    const val = btn.dataset.val ?? '';
    const st = this.cb.getState();
    switch (btn.dataset.fun) {
      case 'close': return this.close();
      case 'level':
        st.level = Number(val);
        this.cb.setState(st);
        this.cb.sound('click');
        break;
      case 'caps-menu': this.race = null; break;
      case 'caps-start':
        this.race = new CapsRace(CAPS_STAGES[Number(val)], Math.random, st.level === 2);
        this.hold = -1;
        this.wait = 0;
        this.lookAhead();
        this.cb.sound('click');
        break;
      case 'ball-start':
        if (this.ball && !this.ball.over) { this.message = 'Najpierw dokończ te kulki.'; this.say(this.message); return; }
        if (!this.cb.spendCash(FLIPPER_PRICE)) { this.message = 'Automat połyka tylko pełne dwadzieścia złotych.'; break; }
        this.ball = new Pinball(Math.random, FUN_LEVELS[st.level]);
        this.message = '';
        this.cb.sound('cash');
        break;
      case 'strip': this.strip = GUM_STRIPS.find((s) => s.id === val) ?? null; this.message = ''; break;
      case 'gum-buy': {
        if (!this.cb.spendCash(GUM_PRICE)) { this.message = 'Za mało drobnych.'; break; }
        const strip = drawStrip(st), fresh = !st.gum[strip.id];
        st.gum[strip.id] = (st.gum[strip.id] ?? 0) + 1;
        this.cb.setState(st);
        this.strip = strip;
        this.message = fresh ? `Nowa historyjka: „${strip.title}”!` : `„${strip.title}” już jest. Będzie na wymianę.`;
        this.cb.sound(fresh ? 'win' : 'click');
        this.sync();
        break;
      }
      case 'gum-swap': {
        const missing = GUM_STRIPS.filter((s) => !st.gum[s.id]);
        if (spareStrips(st) < 3 || !missing.length) break;
        for (let n = 3; n > 0;) for (const k of Object.keys(st.gum)) if (n > 0 && st.gum[k] > 1) { st.gum[k]--; n--; }
        const got = missing[Math.floor(Math.random() * missing.length)];
        st.gum[got.id] = 1;
        this.cb.setState(st);
        this.strip = got;
        this.message = `Kolega z trzeciej klatki oddał „${got.title}”.`;
        this.cb.sound('win');
        this.sync();
        break;
      }
      case 'gum-prize':
        if (st.gumPrize || GUM_STRIPS.some((s) => !st.gum[s.id])) break;
        st.gumPrize = true;
        this.cb.setState(st);
        this.cb.addCash(GUM_PRIZE, 'Pełny album historyjek');
        this.message = 'Ekspedientka zawołała kierownika. Kierownik zawołał żonę.';
        this.cb.sound('win');
        break;
      case 'sell': {
        const pay = this.worth(st), n = st.bottles.length - st.sold;
        if (n <= 0) break;
        st.sold = st.bottles.length;
        this.cb.setState(st);
        this.cb.addCash(pay, 'Skup butelek');
        this.message = `Oddano: ${butelek(n)}. Do ręki ${zl(pay)}.`;
        this.sync();
        break;
      }
    }
    this.render();
  };

  private readonly onKeyDown = (ev: KeyboardEvent): void => {
    if (!this.panel || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (!ev.repeat) this.close();
      return;
    }
    const code = ev.code;
    if (this.ball && !this.ball.over) {
      if (code === 'ArrowLeft' || code === 'KeyA') this.ball.hold(0, true);
      else if (code === 'ArrowRight' || code === 'KeyD') this.ball.hold(1, true);
      else if (code === 'Space') { if (this.pull < 0) this.pull = 0; }
      else return this.swallow(ev);
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }
    if (this.race && !this.race.over) {
      if (code === 'ArrowLeft' || code === 'KeyA') this.spin = -1;
      else if (code === 'ArrowRight' || code === 'KeyD') this.spin = 1;
      else if (code === 'Space') { if (!ev.repeat) this.press(); }
      else return this.swallow(ev);
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }
    this.swallow(ev);
  };

  /** Klawisze gry nie przechodzą przez otwarty panel; Tab, Enter i spacja zostają dla fokusu. */
  private swallow(ev: KeyboardEvent): void {
    if (ev.key !== 'Tab' && ev.key !== 'Enter' && ev.code !== 'Space') ev.stopImmediatePropagation();
  }

  private readonly onKeyUp = (ev: KeyboardEvent): void => {
    if (!this.panel) return;
    const code = ev.code;
    if (this.ball) {
      if (code === 'ArrowLeft' || code === 'KeyA') this.ball.hold(0, false);
      else if (code === 'ArrowRight' || code === 'KeyD') this.ball.hold(1, false);
      else if (code === 'Space' && this.pull >= 0) this.shoot();
    }
    if (this.race) {
      if (code === 'ArrowLeft' || code === 'KeyA' || code === 'ArrowRight' || code === 'KeyD') this.spin = 0;
      else if (code === 'Space') this.releaseCap();
    }
    // spacja na przycisku pod fokusem nie może przy okazji kliknąć
    if (code === 'Space' && (this.race || this.ball)) ev.preventDefault();
  };

  private readonly onBlur = (): void => {
    this.hold = this.pull = -1;
    this.spin = 0;
    this.ball?.hold(0, false);
    this.ball?.hold(1, false);
  };

  private readonly onPointer = (ev: PointerEvent): void => {
    const c = this.canvas;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const u = (ev.clientX - r.left) / r.width, v = (ev.clientY - r.top) / r.height;
    if (this.ball && !this.ball.over) {
      if (ev.type === 'pointerdown') {
        (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
        if (this.ball.lane) this.pull = 0;
        else this.ball.hold(u < 0.46 ? 0 : 1, true);
      } else if (ev.type !== 'pointermove') {
        if (this.pull >= 0) this.shoot();
        this.ball.hold(u < 0.46 ? 0 : 1, false);
      }
      ev.preventDefault();
      return;
    }
    const race = this.race;
    if (!race || race.turn !== 0 || race.moving || race.over) return;
    const me = race.caps[0], x = u * 720, y = v * 480;
    if (ev.type !== 'pointerup' && ev.type !== 'pointercancel' && Math.hypot(x - me.x, y - me.y) > 6) this.angle = Math.atan2(y - me.y, x - me.x);
    if (ev.type === 'pointerdown') { c.setPointerCapture(ev.pointerId); this.press(); }
    else if (ev.type === 'pointerup') this.releaseCap();
    else if (ev.type === 'pointercancel') this.hold = -1;
    ev.preventDefault();
  };

  // ── pętla ──

  private readonly loop = (now: number): void => {
    if (!this.panel || !this.canvas) return;
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.panel === 'kapsle') this.stepCaps(dt);
    else if (this.panel === 'flipper') this.stepBall(dt);
    else {
      this.filmAt += dt;
      const g = this.canvas.getContext('2d')!;
      drawReel(g, this.canvas.width, this.canvas.height, this.filmAt % REEL_SECONDS);
    }
    if (this.panel && this.canvas) this.raf = requestAnimationFrame(this.loop);
  };

  private say(text: string): void {
    const el = this.overlay.querySelector('[data-msg]');
    if (el && el.textContent !== text) el.textContent = text;
  }

  // ── kapsle ──

  private press(): void {
    const r = this.race;
    if (r && r.turn === 0 && !r.moving && !r.over && this.hold < 0) this.hold = 0;
  }

  /** Siła rośnie i opada, póki palec trzyma. */
  private get power(): number {
    const u = (this.hold / 0.95) % 2;
    return 0.06 + 0.94 * (u < 1 ? u : 2 - u);
  }

  private releaseCap(): void {
    if (this.hold < 0 || !this.race) return;
    const p = this.power;
    this.hold = -1;
    this.race.flick(this.angle, p);
    this.cb.sound('tick');
  }

  private lookAhead(): void {
    const r = this.race!, me = r.caps[0], [x, y] = r.pointAt(me.progress + 90);
    this.angle = Math.atan2(y - me.y, x - me.x);
  }

  private stepCaps(dt: number): void {
    const r = this.race;
    if (!r) return;
    if (this.hold >= 0) this.hold += dt;
    this.angle += this.spin * dt * 1.7;
    if (r.moving) {
      const before = r.event;
      for (let left = dt; left > 0; left -= 1 / 180) if (r.step(Math.min(left, 1 / 180))) { this.afterMove(r); break; }
      if (r.event === 'hit' && before === 'none') this.cb.sound('hit');
    } else if (!r.over && r.turn !== 0) {
      this.wait += dt;
      if (this.wait > 0.55) {
        this.wait = 0;
        const a = r.aim(FUN_LEVELS[this.cb.getState().level].shake);
        r.flick(a.angle, a.power);
        this.cb.sound('tick');
      }
    }
    if (this.race) this.drawCaps(r);
  }

  private afterMove(r: CapsRace): void {
    this.wait = 0;
    if (r.over) {
      const place = r.caps[0].finished || r.order.length + 1, st = this.cb.getState();
      const i = CAPS_STAGES.indexOf(r.stage), fresh = !st.stages.includes(r.stage.id);
      if (place === 1) {
        const pay = (fresh ? STAGE_PRIZE * (i + 1) : STAGE_REPEAT) * FUN_LEVELS[st.level].pay;
        if (fresh) st.stages.push(r.stage.id);
        this.cb.setState(st);
        this.cb.addCash(pay, `Wyścig Pokoju: ${r.stage.title}`);
        this.cb.sound('win');
        this.message = fresh && i === CAPS_STAGES.length - 1 ? `Cały wyścig wygrany! ${zl(pay)} i żółta koszulka z ręcznika.` : `Meta! Pierwsze miejsce i ${zl(pay)}.`;
      } else this.message = `Na mecie jako ${place}. Chłopaki dają rewanż od ręki.`;
      this.race = null;
      this.render();
      return;
    }
    if (r.turn === 0) this.lookAhead();
  }

  private drawCaps(r: CapsRace): void {
    const c = this.canvas!, g = c.getContext('2d')!, me = r.caps[0];
    g.setTransform(c.width / 720, 0, 0, c.height / 480, 0, 0);
    g.fillStyle = '#6f6b62';
    g.fillRect(0, 0, 720, 480);
    // płyty chodnikowe
    g.strokeStyle = 'rgba(30,28,24,.35)';
    g.lineWidth = 2;
    g.beginPath();
    for (let x = 0; x <= 720; x += 120) { g.moveTo(x, 0); g.lineTo(x, 480); }
    for (let y = 0; y <= 480; y += 120) { g.moveTo(0, y); g.lineTo(720, y); }
    g.stroke();
    const line = (): void => {
      g.beginPath();
      r.stage.path.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    };
    g.lineJoin = 'round';
    g.lineCap = 'round';
    line();
    g.strokeStyle = '#f0ebdc';
    g.lineWidth = r.stage.width + 5;
    g.stroke();
    line();
    g.strokeStyle = '#7d796f';
    g.lineWidth = r.stage.width;
    g.stroke();
    // meta i postęp na trasie
    const p = r.stage.path, [ex, ey] = p[p.length - 1], [qx, qy] = p[p.length - 2];
    g.save();
    g.translate(ex, ey);
    g.rotate(Math.atan2(ey - qy, ex - qx));
    for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) {
      g.fillStyle = (i + j) % 2 ? '#1c1a18' : '#f0ebdc';
      g.fillRect(-14 + j * 8, -r.stage.width / 2 + (i * r.stage.width) / 8, 8, r.stage.width / 8);
    }
    g.restore();
    g.fillStyle = 'rgba(240,235,220,.8)';
    g.font = "bold 15px 'Courier New', monospace";
    g.textAlign = 'center';
    g.fillText('START', p[0][0], p[0][1] + r.stage.width / 2 + 17);
    g.fillText('META', ex, ey - r.stage.width / 2 - 8);
    const mine = r.turn === 0 && !r.moving && !r.over;
    if (mine) {
      const reach = this.hold >= 0 ? this.power : 1;
      g.strokeStyle = this.hold >= 0 ? '#ffd24a' : 'rgba(255,210,74,.55)';
      g.lineWidth = 3;
      g.setLineDash([9, 7]);
      g.beginPath();
      g.moveTo(me.x, me.y);
      g.lineTo(me.x + Math.cos(this.angle) * MAX_FLICK * reach, me.y + Math.sin(this.angle) * MAX_FLICK * reach);
      g.stroke();
      g.setLineDash([]);
    }
    r.caps.forEach((k, i) => {
      if (k.finished) return;
      g.fillStyle = 'rgba(0,0,0,.35)';
      g.beginPath();
      g.arc(k.x + 2, k.y + 3, CAP_R, 0, 7);
      g.fill();
      g.fillStyle = '#d8d6cc';
      g.beginPath();
      for (let a = 0; a < 42; a++) {
        const q = (a / 42) * Math.PI * 2, rr = a % 2 ? CAP_R + 1 : CAP_R - 1.2;
        g.lineTo(k.x + Math.cos(q) * rr, k.y + Math.sin(q) * rr);
      }
      g.fill();
      g.fillStyle = k.hex;
      g.beginPath();
      g.arc(k.x, k.y, CAP_R - 3, 0, 7);
      g.fill();
      if (i === 0) {
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(k.x, k.y, CAP_R - 3, Math.PI, 0);
        g.fill();
      }
      if (i === r.turn) {
        g.strokeStyle = '#ffd24a';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(k.x, k.y, CAP_R + 5, 0, 7);
        g.stroke();
      }
    });
    if (this.hold >= 0) {
      g.fillStyle = 'rgba(20,18,14,.7)';
      g.fillRect(250, 454, 220, 16);
      g.fillStyle = this.power > 0.85 ? '#e0523a' : '#ffd24a';
      g.fillRect(252, 456, 216 * this.power, 12);
    }
    const lead = r.caps.map((k) => ({ n: k.name, s: k.finished ? 1e6 - k.finished : k.progress })).sort((a, b) => b.s - a.s).map((k, i) => `${i + 1}. ${k.n}`).join('  ');
    this.say(mine ? `Twój ruch · ${lead}` : r.event === 'out' && !r.moving ? `Za kredą, powrót! · ${lead}` : `${r.caps[r.turn].name} · ${lead}`);
  }

  // ── flipper ──

  /** jak długo jeszcze widać komunikat o zwrocie kulki */
  private note = 0;

  private shoot(): void {
    if (this.pull < 0) return;
    this.ball?.launch(Math.min(1, this.pull / 0.9));
    this.pull = -1;
    this.cb.sound('tick');
  }

  private stepBall(dt: number): void {
    const b = this.ball;
    if (b && !b.over) {
      if (this.pull >= 0) this.pull += dt;
      b.update(dt);
      if (b.sound) {
        this.cb.sound(b.sound === 'bump' ? 'hit' : b.sound === 'bonus' ? 'win' : 'tick');
        if (b.sound === 'save') this.note = 2.5;
        b.sound = '';
      }
      this.note = Math.max(0, this.note - dt);
      this.say(this.note > 0 ? 'Kulka wraca, gramy dalej.' : `Punkty: ${b.score} · kulki: ${b.balls}${b.combo > 1 ? ` · mnożnik ×${b.combo}` : ''}`);
      if (b.over) this.endBall(b);
    }
    if (this.canvas) this.drawBall(b);
  }

  private endBall(b: Pinball): void {
    const st = this.cb.getState(), record = b.score > st.flipper;
    if (record) st.flipper = b.score;
    let pay = 0;
    while (st.flipperPaid < FLIPPER_GOALS.length && b.score >= FLIPPER_GOALS[st.flipperPaid].score) pay += FLIPPER_GOALS[st.flipperPaid++].zloty;
    this.cb.setState(st);
    if (pay) this.cb.addCash(pay, 'Nagroda w salonie gier');
    this.message = `Koniec gry: ${b.score} pkt${record ? ', nowy rekord' : ''}${pay ? `. Nagroda ${zl(pay)}!` : '.'}`;
    this.render();
  }

  private drawBall(b: Pinball | null): void {
    const c = this.canvas!, g = c.getContext('2d')!;
    g.setTransform(2, 0, 0, 2, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, TABLE_H);
    sky.addColorStop(0, '#12264a');
    sky.addColorStop(0.55, '#2a5a7a');
    sky.addColorStop(1, '#7a3a2c');
    g.fillStyle = '#4a1a16';
    g.fillRect(0, 0, TABLE_W, TABLE_H);
    g.fillStyle = sky;
    g.beginPath();
    g.moveTo(14, TABLE_H);
    g.lineTo(14, 180);
    g.arc(180, 180, 166, Math.PI, 0);
    g.lineTo(346, TABLE_H);
    g.fill();
    // odrzutowiec na szkle: smuga, kadłub, skrzydła
    g.save();
    g.translate(166, 350);
    g.rotate(-0.5);
    g.fillStyle = 'rgba(240,235,220,.2)';
    g.fillRect(-190, -5, 150, 10);
    g.fillStyle = 'rgba(232,226,208,.55)';
    g.beginPath();
    g.moveTo(74, 0);
    g.quadraticCurveTo(40, -13, -46, -9);
    g.lineTo(-46, 9);
    g.quadraticCurveTo(40, 13, 74, 0);
    g.moveTo(16, 0);
    g.lineTo(-26, -52);
    g.lineTo(-38, -52);
    g.lineTo(-18, 0);
    g.lineTo(-38, 52);
    g.lineTo(-26, 52);
    g.fill();
    g.restore();
    g.fillStyle = 'rgba(240,235,220,.75)';
    g.font = "bold 17px 'Arial Narrow', Arial, sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('ODRZUTOWIEC', 166, 146);
    g.lineCap = 'round';
    for (const s of WALLS) {
      g.strokeStyle = s.kick ? '#e85a4a' : '#e8e2d0';
      g.lineWidth = s.kick ? 5 : 3;
      g.beginPath();
      g.moveTo(s.ax, s.ay);
      g.lineTo(s.bx, s.by);
      g.stroke();
    }
    const t = b ?? new Pinball();
    for (const l of t.lamps) {
      g.fillStyle = l.on ? '#ffe27a' : 'rgba(255,226,122,.2)';
      g.beginPath();
      g.arc(l.x, l.y, 13, 0, 7);
      g.fill();
      g.fillStyle = l.on ? '#4a1a16' : '#ffe27a';
      g.font = 'bold 14px Arial, sans-serif';
      g.fillText(l.label, l.x, l.y + 1);
    }
    for (const q of t.bumpers) {
      g.fillStyle = q.hit > 0 ? '#fff4c0' : '#d9a83b';
      g.beginPath();
      g.arc(q.x, q.y, q.r + q.hit * 3, 0, 7);
      g.fill();
      g.fillStyle = '#a82f28';
      g.beginPath();
      g.arc(q.x, q.y, q.r * 0.68, 0, 7);
      g.fill();
      g.fillStyle = '#f0ebdc';
      g.font = 'bold 13px Arial, sans-serif';
      g.fillText(String(q.pts), q.x, q.y + 1);
    }
    for (const f of t.flippers) {
      const [x, y] = t.tip(f);
      g.strokeStyle = '#ffce4a';
      g.lineWidth = 12;
      g.beginPath();
      g.moveTo(f.x, f.y);
      g.lineTo(x, y);
      g.stroke();
      g.fillStyle = '#4a1a16';
      g.beginPath();
      g.arc(f.x, f.y, 3.5, 0, 7);
      g.fill();
    }
    // sprężyna wyrzutni
    const pull = this.pull >= 0 ? Math.min(1, this.pull / 0.9) : 0;
    g.fillStyle = '#b9bfbd';
    g.fillRect(325, 569 + pull * 20, 14, 31 - pull * 20);
    if (!b || b.over) return;
    const shine = g.createRadialGradient(b.x - 3, b.y - 3, 1, b.x, b.y, BALL_R);
    shine.addColorStop(0, '#fff');
    shine.addColorStop(1, '#7d8a92');
    g.fillStyle = shine;
    g.beginPath();
    g.arc(b.x, b.y, BALL_R, 0, 7);
    g.fill();
  }
}

