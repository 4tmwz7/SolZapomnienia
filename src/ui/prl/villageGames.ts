/**
 * villageGames.ts — siedem zabaw z ośmiu wsi: targ, oberek, wędka, kości, karne, warzenie soli i strzelnica.
 * Każda jest osobną klasą z tym samym interfejsem; kartę, przyciski i pętlę prowadzi VillageController.
 * Płótno ma zawsze 720 × 480 jednostek.
 */
import type { VillageId } from '../../data/villages';

export const GAME_W = 720;
export const GAME_H = 480;

export interface GameHost {
  sound(kind: 'click' | 'cash' | 'hit' | 'win' | 'tick'): void;
  /** krótki dźwięk instrumentu: harmonia, bas albo dzwonek */
  note(freq: number, seconds: number, voice: 'harmonia' | 'bas' | 'dzwon'): void;
  pay(amount: number): boolean;
}

export interface GameButton { id: string; label: string; off?: boolean }

export abstract class VillageGame {
  abstract readonly help: string;
  message = '';
  result: 'win' | 'lose' | null = null;
  constructor(protected readonly host: GameHost) {}
  buttons(): GameButton[] { return []; }
  act(_id: string): void { /* gra bez przycisków */ }
  /** Zwraca true, gdy klawisz należy do gry. */
  key(_code: string, _down: boolean): boolean { return false; }
  pointer(_type: 'down' | 'move' | 'up', _x: number, _y: number): void { /* gra bez wskaźnika */ }
  abstract step(dt: number): void;
  abstract draw(g: CanvasRenderingContext2D): void;
  /** Puszcza wszystko, co gracz trzyma (utrata fokusu, zamknięcie). */
  release(): void { /* nic do puszczenia */ }
}

type G = CanvasRenderingContext2D;
const MONO = "'IBM Plex Mono', monospace";
const SERIF = "'IBM Plex Serif', Georgia, serif";
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
const isGo = (code: string): boolean => code === 'Space' || code === 'Enter';

function fill(g: G, color: string, x = 0, y = 0, w = GAME_W, h = GAME_H): void {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}
function text(g: G, s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', font = MONO): void {
  g.font = `600 ${size}px ${font}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(s, x, y);
}
function disc(g: G, x: number, y: number, r: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  g.fill();
}
function line(g: G, pts: number[], color: string, width: number): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.stroke();
}
function shape(g: G, pts: number[], color: string): void {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.closePath();
  g.fill();
}
function wrap(g: G, s: string, x: number, y: number, w: number, size: number, color: string): void {
  g.font = `600 ${size}px ${SERIF}`;
  g.fillStyle = color;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  let row = '';
  for (const word of s.split(' ')) {
    if (row && g.measureText(`${row} ${word}`).width > w) {
      g.fillText(row, x, y);
      y += size * 1.35;
      row = word;
    } else row = row ? `${row} ${word}` : word;
  }
  g.fillText(row, x, y);
}

// ── Kamionka: targ ────────────────────────────────────────────────────────────

type Tactic = 'pochwal' | 'wytknij' | 'milcz' | 'odejdz';
const MOODS: ReadonlyArray<readonly [Tactic, string]> = [
  ['pochwal', '„Trzydzieści lat na tym rynku i nikt mi dobrego słowa nie powie”.'],
  ['pochwal', '„Polerowałam je w niedzielę. Myśli pan, że ktoś zauważył?”'],
  ['wytknij', '„Jak nowe! Ani ryski, może pan sprawdzać”. Kciukiem zasłania literę „S”.'],
  ['wytknij', '„Komplet, proszę pana, pełny komplet”. Mówi to trochę za szybko.'],
  ['milcz', '„No i co? Co pan taki cichy będzie? Ja to nie lubię, jak jest cicho”.'],
  ['milcz', '„Zaraz sama zacznę gadać, a jak ja zacznę, to na swoją stratę”.'],
  ['odejdz', '„Mam jeszcze trzech chętnych”. Na rynku nie ma nikogo, tylko gołębie.'],
  ['odejdz', '„Taniej pan nie znajdzie”. Zerka, czy nie patrzy pan na sąsiedni stragan.'],
];
const TACTICS: ReadonlyArray<readonly [Tactic, string]> = [
  ['pochwal', 'Pochwal'], ['wytknij', 'Wytknij rysę'], ['milcz', 'Milcz'], ['odejdz', 'Odejdź dwa kroki'],
];
const GOOD: Record<Tactic, string> = {
  pochwal: 'Poprawia chustkę. Cena mięknie razem z nią.',
  wytknij: 'Ogląda literę pod światło. „To od transportu”. Spuszcza.',
  milcz: 'Po dziesięciu sekundach sama podaje niższą cenę.',
  odejdz: '„Panie! No panie! Niech pan wróci!”',
};
const BAD: Record<Tactic, string> = {
  pochwal: '„Komplementy na wagę nie idą”. Zakłada ręce.',
  wytknij: '„Nie podoba się, to nie dotykać”.',
  milcz: 'Też milczy. Jest w tym lepsza.',
  odejdz: 'Nie woła. Obsługuje gołębia.',
};

class Market extends VillageGame {
  readonly help = 'Słuchaj, co mówi Zenobia, i dobierz do tego sposób. Trzy pudła i zwija stragan. Kupić można w każdej chwili.';
  private price = 240;
  private patience = 3;
  private mood = pick(MOODS);
  private glow = 0;

  buttons(): GameButton[] {
    return [...TACTICS.map(([id, label]) => ({ id, label })), { id: 'kup', label: `Płać ${this.price} zł` }];
  }

  act(id: string): void {
    if (this.result) return;
    if (id === 'kup') {
      if (!this.host.pay(this.price)) this.message = 'Brakuje pieniędzy. Zenobia liczy szybciej niż ty.';
      else {
        this.message = this.price <= 100 ? '„Zdarł pan ze mnie skórę”. Wygląda na zadowoloną.' : '„Miło się handluje z kimś, kto nie umie”.';
        this.result = 'win';
      }
      return;
    }
    const t = id as Tactic;
    if (t === this.mood[0]) {
      this.price = Math.max(60, this.price - 45);
      this.message = this.price === 60 ? 'Sześćdziesiąt złotych. Niżej jest już tylko prezent.' : GOOD[t];
      this.glow = 1;
      this.host.sound('cash');
    } else {
      this.patience--;
      this.message = BAD[t];
      this.host.sound('hit');
      if (this.patience <= 0) {
        this.message = 'Zenobia nakrywa stragan ceratą. „Zapraszam, jak się pan nauczy słuchać”.';
        this.result = 'lose';
      }
    }
    const was = this.mood;
    while (this.mood === was) this.mood = pick(MOODS);
  }

  step(dt: number): void { this.glow = Math.max(0, this.glow - dt * 1.5); }

  draw(g: G): void {
    fill(g, '#c8b98f');
    for (let i = 0; i < 9; i++) shape(g, [i * 80, 0, i * 80 + 80, 0, i * 80 + 72, 64, i * 80 + 8, 64], i % 2 ? '#ede3c6' : '#a8362a');
    fill(g, '#6b4b2c', 0, 330, GAME_W, 150);
    fill(g, '#8a6338', 0, 322, GAME_W, 20);
    // Zenobia
    disc(g, 176, 170, 62, '#8a3a4a');
    disc(g, 176, 178, 46, '#e2b896');
    shape(g, [96, 330, 120, 246, 232, 246, 258, 330], '#5b3550');
    const brow = (3 - this.patience) * 5;
    line(g, [150, 160 + brow * 0.2, 168, 162 + brow], '#4a2a20', 5);
    line(g, [184, 162 + brow, 202, 160 + brow * 0.2], '#4a2a20', 5);
    disc(g, 160, 176, 4.5, '#2a1a16');
    disc(g, 192, 176, 4.5, '#2a1a16');
    line(g, [160, 204 + brow * 0.5, 176, 208 - this.glow * 4 - brow * 0.3, 192, 204 + brow * 0.5], '#8a2a24', 5);
    // dymek
    g.fillStyle = '#fbf6e6';
    g.beginPath();
    g.roundRect(282, 92, 412, 148, 14);
    g.fill();
    shape(g, [288, 168, 288, 200, 250, 192], '#fbf6e6');
    wrap(g, this.mood[1], 302, 122, 374, 21, '#2a2320');
    // litery i waga cierpliwości
    ['R', 'O', 'Z', 'A', 'L', 'S'].forEach((ch, i) => {
      fill(g, '#4a3320', 290 + i * 66, 352, 58, 70);
      text(g, ch, 319 + i * 66, 389, 46, i === 5 ? '#c9a04a' : '#e8c56a', 'center', SERIF);
    });
    for (let i = 0; i < 3; i++) disc(g, 40 + i * 30, 452, 9, i < this.patience ? '#e8c56a' : '#3a2718');
    text(g, 'cierpliwość', 134, 453, 17, '#e9dfc4');
    text(g, `${this.price} zł`, 176, 390, 50 + this.glow * 8, this.glow > 0 ? '#fff0b0' : '#f4e7c0', 'center');
  }
}

// ── Lipowiec: oberek ──────────────────────────────────────────────────────────

const LANES = ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'] as const;
const LANES_WASD = ['KeyA', 'KeyS', 'KeyW', 'KeyD'] as const;
const LANE_COLOR = ['#c23a2e', '#d8a03a', '#4a8a5a', '#3a6a9a'];
/** melodia oberka: stopnie gamy D-dur, trójka na takt; -1 to pauza */
const TUNE = [4, 5, 6, 7, 6, 4, 5, 4, 2, 4, -1, -1, 4, 5, 6, 7, 8, 9, 8, 7, 5, 7, -1, -1, 9, 8, 7, 8, 6, 4, 7, 6, 5, 6, 4, 2, 4, 5, 6, 5, 3, 1, 2, 1, 0, 0, -1, -1];
const SCALE = [293.7, 329.6, 370, 392, 440, 493.9, 554.4, 587.3, 659.3, 740];
const BEAT = 0.31;

class Dance extends VillageGame {
  readonly help = 'Strzałki (albo WASD) w chwili, gdy krok mija czarną linię. Na telefonie dotykaj toru. Genowefa wybacza co trzeci krok.';
  private t = -2.2;
  private beat = -1;
  private good = 0;
  private streak = 0;
  private readonly total: number;
  private readonly steps: Array<{ at: number; lane: number; state: 0 | 1 | 2 }> = [];
  private readonly flash = [0, 0, 0, 0];
  private spin = 0;

  constructor(host: GameHost) {
    super(host);
    let last = -1;
    for (let i = 0; i < TUNE.length * 2; i++) {
      const strong = i % 3 === 0;
      if (TUNE[i % TUNE.length] < 0 || (!strong && (i < 48 ? i % 6 !== 4 : i % 3 !== 2 || i % 9 === 5))) continue;
      let lane = Math.floor(Math.random() * 4);
      if (lane === last) lane = (lane + 1 + Math.floor(Math.random() * 3)) % 4;
      last = lane;
      this.steps.push({ at: i * BEAT, lane, state: 0 });
    }
    this.total = this.steps.length;
    this.message = 'Walenty nabiera powietrza w miech…';
  }

  private tap(lane: number): void {
    this.flash[lane] = 1;
    const s = this.steps.find((q) => q.state === 0 && q.lane === lane && Math.abs(q.at - this.t) < 0.17);
    if (!s) { this.streak = 0; return; }
    s.state = 1;
    this.good++;
    this.streak++;
    this.message = Math.abs(s.at - this.t) < 0.07 ? (this.streak > 8 ? 'Sala robi miejsce!' : 'Równo!') : 'Dobrze';
  }

  key(code: string, down: boolean): boolean {
    let lane = (LANES as readonly string[]).indexOf(code);
    if (lane < 0) lane = (LANES_WASD as readonly string[]).indexOf(code);
    if (lane < 0) return false;
    if (down && !this.result) this.tap(lane);
    return true;
  }

  pointer(type: 'down' | 'move' | 'up', x: number): void {
    if (type === 'down' && !this.result && x < 420) this.tap(clamp(Math.floor((x - 20) / 100), 0, 3));
  }

  step(dt: number): void {
    if (this.result) return;
    this.t += dt;
    for (let i = 0; i < 4; i++) this.flash[i] = Math.max(0, this.flash[i] - dt * 5);
    this.spin += dt * (2 + Math.min(4, this.streak * 0.3));
    const b = Math.floor(this.t / BEAT);
    if (b !== this.beat && b >= 0 && b < TUNE.length * 2) {
      this.beat = b;
      const n = TUNE[b % TUNE.length];
      if (n >= 0) this.host.note(SCALE[n], BEAT * 1.05, 'harmonia');
      this.host.note(b % 3 ? 220 : b % 6 ? 110 : 146.8, 0.16, 'bas');
    }
    for (const s of this.steps) if (s.state === 0 && this.t - s.at > 0.17) {
      s.state = 2;
      this.streak = 0;
      this.message = 'Oj, noga!';
    }
    if (this.t > TUNE.length * 2 * BEAT + 0.6) {
      const part = this.good / this.total;
      this.result = part >= 0.62 ? 'win' : 'lose';
      this.message = part >= 0.9 ? `${this.good} z ${this.total} kroków. Walenty odłożył harmonię i bił brawo.`
        : part >= 0.62 ? `${this.good} z ${this.total} kroków. Do samego końca.` : `${this.good} z ${this.total} kroków. Oberek uciekł w połowie.`;
    }
  }

  draw(g: G): void {
    fill(g, '#e0cfa2');
    for (let i = 0; i < 8; i++) fill(g, i % 2 ? '#a9793f' : '#b5854a', 0, i * 60, GAME_W, 60);
    fill(g, 'rgba(40,24,14,.82)', 20, 0, 400, GAME_H);
    for (let i = 0; i < 4; i++) {
      fill(g, `rgba(255,240,200,${0.05 + this.flash[i] * 0.25})`, 22 + i * 100, 0, 96, GAME_H);
      this.arrow(g, 70 + i * 100, 400, i, 'rgba(255,245,220,.35)', 30);
    }
    fill(g, '#f7ecce', 20, 398, 400, 3);
    for (const s of this.steps) {
      const y = 400 - (s.at - this.t) * 215;
      if (s.state === 1 || y < -40 || y > 520) continue;
      this.arrow(g, 70 + s.lane * 100, y, s.lane, s.state === 2 ? '#6a5a4a' : LANE_COLOR[s.lane], 34);
    }
    // para na parkiecie
    const x = 566 + Math.cos(this.spin * 0.45) * 46, y = 270 + Math.sin(this.spin * 0.9) * 16, w = Math.cos(this.spin * 1.6);
    fill(g, 'rgba(0,0,0,.2)', x - 62, y + 104, 124, 12);
    for (const side of [-1, 1]) {
      const px = x + side * 26 * w;
      if (side < 0) shape(g, [px - 12, y - 8, px + 12, y - 8, px + 42 + this.streak, y + 92, px - 42 - this.streak, y + 92], '#7a5aa0');
      else { fill(g, '#2f3a4a', px - 15, y - 12, 30, 62); fill(g, '#22262e', px - 14, y + 48, 11, 58); fill(g, '#22262e', px + 3, y + 48, 11, 58); }
      disc(g, px, y - 32, 19, '#e0b592');
      disc(g, px, y - 42, 17, side < 0 ? '#d9d5cc' : '#4a3626');
    }
    line(g, [x - 26 * w, y + 6, x + 26 * w, y + 2], '#e0b592', 8);
    for (let i = 0; i < 12; i++) disc(g, 446 + i * 25, 34 + Math.sin(i * 1.1) * 9, 6, ['#ffd98a', '#e8705a', '#8ac08a'][(i + Math.floor(this.t * 3 + 9)) % 3]);
    text(g, `${this.good}/${this.total}`, 570, 440, 34, '#2a1c10', 'center');
  }

  private arrow(g: G, x: number, y: number, lane: number, color: string, r: number): void {
    g.save();
    g.translate(x, y);
    g.rotate([Math.PI, Math.PI / 2, -Math.PI / 2, 0][lane]);
    shape(g, [r, 0, 0, -r, 0, -r * 0.42, -r, -r * 0.42, -r, r * 0.42, 0, r * 0.42, 0, r], color);
    g.restore();
  }
}

// ── Borki: wędka ──────────────────────────────────────────────────────────────

const CATCHES = [
  { name: 'Kalosz. Lewy.', pull: 0.75 }, { name: 'Szczupak. Patrzy z wyrzutem, wraca do wody.', pull: 1 }, { name: 'Sygnaturka! Cała w mule, ale serce ma.', pull: 1.3 },
];

class Fishing extends VillageGame {
  readonly help = 'Czekaj, aż spławik zniknie pod wodą, i wtedy zatnij (spacja albo dotyk). Potem trzymaj, żeby kręcić, i puszczaj, gdy żyłka robi się czerwona.';
  private catchNo = 0;
  private phase: 'czekaj' | 'branie' | 'hol' = 'czekaj';
  private wait = 2.4;
  private nibble = 0;
  private tension = 0.3;
  private reel = 0;
  private held = false;
  private surge = 0;
  private t = 0;

  private press(): void {
    if (this.result) return;
    if (this.phase === 'branie') {
      this.phase = 'hol';
      this.tension = 0.35;
      this.reel = 0;
      this.message = this.catchNo === 2 ? 'Ciężkie. To nie jest ryba.' : 'Siedzi! Kręć.';
      this.host.sound('tick');
    } else if (this.phase === 'czekaj') {
      this.message = 'Za wcześnie. Florian cmoka.';
      this.wait = 1.8 + Math.random() * 2;
    }
  }

  key(code: string, down: boolean): boolean {
    if (!isGo(code)) return false;
    if (down && !this.held) this.press();
    this.held = down;
    return true;
  }

  pointer(type: 'down' | 'move' | 'up'): void {
    if (type === 'down') { this.press(); this.held = true; }
    if (type === 'up') this.held = false;
  }

  release(): void { this.held = false; }

  step(dt: number): void {
    this.t += dt;
    if (this.result) return;
    const c = CATCHES[this.catchNo];
    this.nibble = Math.max(0, this.nibble - dt * 3);
    if (this.phase === 'czekaj') {
      this.wait -= dt;
      if (this.wait > 0.7 && Math.random() < dt * 0.55) this.nibble = 0.5;
      if (this.wait <= 0) {
        this.phase = 'branie';
        this.wait = 0.95;
        this.host.sound('click');
      }
    } else if (this.phase === 'branie') {
      this.wait -= dt;
      if (this.wait <= 0) {
        this.phase = 'czekaj';
        this.wait = 1.6 + Math.random() * 2.4;
        this.message = 'Zeszło. Robak też.';
      }
    } else {
      this.surge = Math.max(0, this.surge - dt);
      if (Math.random() < dt * 0.6 * c.pull) this.surge = 0.55;
      this.tension += dt * (this.held ? 0.5 * c.pull + (this.surge > 0 ? 0.75 : 0) : -0.62 + (this.surge > 0 ? 0.35 : 0));
      this.reel += dt * (this.held ? 0.24 / c.pull : -0.035);
      this.reel = Math.max(0, this.reel);
      this.tension = Math.max(0, this.tension);
      if (this.tension >= 1) {
        this.phase = 'czekaj';
        this.wait = 2;
        this.message = 'Trzask. Żyłka z Pewexu, a jednak.';
        this.host.sound('hit');
      } else if (this.reel >= 1) {
        this.message = c.name;
        this.catchNo++;
        this.phase = 'czekaj';
        this.wait = 2 + Math.random() * 2;
        this.host.sound('win');
        if (this.catchNo >= CATCHES.length) {
          this.result = 'win';
          this.host.note(880, 2.4, 'dzwon');
        }
      }
    }
  }

  draw(g: G): void {
    const sky = g.createLinearGradient(0, 0, 0, 200);
    sky.addColorStop(0, '#d8b07a');
    sky.addColorStop(1, '#f0dcae');
    g.fillStyle = sky;
    g.fillRect(0, 0, GAME_W, 200);
    for (let i = 0; i < 15; i++) disc(g, i * 54, 186 - ((i * 37) % 22), 34 + ((i * 13) % 16), i % 2 ? '#4f6238' : '#5d7040');
    fill(g, '#3f584e', 0, 196, GAME_W, 284);
    for (let i = 0; i < 16; i++) fill(g, 'rgba(240,226,180,.14)', ((i * 97 + this.t * 11) % 800) - 60, 212 + i * 16, 46 + i * 6, 2);
    const hol = this.phase === 'hol';
    const fx = hol ? 400 - this.reel * 130 + Math.sin(this.t * 7) * 14 * (this.surge > 0 ? 2.4 : 1) : 400;
    const fy = hol ? 290 + this.reel * 110 : 290 + Math.sin(this.t * 2) * 2 + (this.phase === 'branie' ? 22 : this.nibble * 14);
    line(g, [60, 480, 190, 210, 300, 96], '#6b4a26', 7);
    line(g, [300, 96, hol ? 340 : 330, hol ? 180 : 210, fx, fy], hol && this.tension > 0.75 ? '#d8402a' : '#f2ecd8', 2);
    g.strokeStyle = 'rgba(245,238,215,.5)';
    g.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const u = (this.t * 0.6 + i / 3) % 1;
      g.beginPath();
      g.ellipse(fx, 296 + (hol ? this.reel * 110 : 0), 12 + u * (this.phase === 'branie' || hol ? 60 : 24), 4 + u * 10, 0, 0, Math.PI * 2);
      g.stroke();
    }
    if (this.phase === 'czekaj') {
      fill(g, '#c2392b', fx - 5, fy - 24, 10, 16);
      fill(g, '#f4efe0', fx - 5, fy - 8, 10, 9);
    } else if (this.phase === 'branie') text(g, 'TERAZ!', fx, 240, 34, '#fff3c4', 'center');
    if (hol) {
      fill(g, '#241c14', 500, 60, 190, 30);
      fill(g, this.tension > 0.75 ? '#d8402a' : this.tension > 0.5 ? '#d8a03a' : '#6a9a5a', 503, 63, 184 * clamp(this.tension, 0, 1), 24);
      text(g, 'żyłka', 500, 44, 17, '#2a2015');
      fill(g, '#241c14', 500, 122, 190, 30);
      fill(g, '#e8dcb8', 503, 125, 184 * this.reel, 24);
      text(g, 'do brzegu', 500, 106, 17, '#2a2015');
    }
    text(g, `${this.catchNo}/3`, 690, 450, 30, '#f2ecd8', 'right');
  }
}

// ── Zarzecze: kości ───────────────────────────────────────────────────────────

const HANDS = ['nic wielkiego', 'para', 'dwie pary', 'trójka', 'strit', 'full', 'kareta', 'poker'];
/** Siła układu: miejsce na liście, a przy remisie oczka od najliczniejszych. */
export function diceHand(d: readonly number[]): { rank: number; value: number } {
  const n = [0, 0, 0, 0, 0, 0, 0];
  for (const v of d) n[v]++;
  const groups = [1, 2, 3, 4, 5, 6].filter((v) => n[v]).sort((a, b) => n[b] - n[a] || b - a);
  const a = n[groups[0]], b = groups.length > 1 ? n[groups[1]] : 0;
  const straight = groups.length === 5 && (n[1] === 0 || n[6] === 0);
  const rank = a === 5 ? 7 : a === 4 ? 6 : a === 3 && b === 2 ? 5 : straight ? 4 : a === 3 ? 3 : a === 2 && b === 2 ? 2 : a === 2 ? 1 : 0;
  return { rank, value: groups.reduce((s, v) => s * 7 + v, 0) };
}
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

class Dice extends VillageGame {
  readonly help = 'Pięć kości, jeden przerzut. Dotknij kości, które zostają (klawisze 1–5), i przerzuć resztę. Kto wygra dwie rundy z trzech, bierze nazwisko.';
  private mine = [0, 0, 0, 0, 0];
  private hers = [0, 0, 0, 0, 0];
  private keep = [false, false, false, false, false];
  private stage: 'start' | 'wybor' | 'koniec' = 'start';
  private won = 0;
  private lost = 0;
  private roll = 0;

  buttons(): GameButton[] {
    if (this.stage === 'start') return [{ id: 'rzut', label: 'Rzuć [spacja]' }];
    if (this.stage === 'wybor') return [{ id: 'przerzut', label: this.keep.every(Boolean) ? 'Zostaję przy tym [spacja]' : 'Przerzuć resztę [spacja]' }];
    return [{ id: 'dalej', label: 'Następna runda [spacja]' }];
  }

  act(id: string): void {
    if (this.result) return;
    const d = (): number => 1 + Math.floor(Math.random() * 6);
    this.host.sound('tick');
    if (id === 'dalej') { this.stage = 'start'; this.mine.fill(0); this.hers.fill(0); this.message = 'Aniela stawia kubek denkiem do góry.'; return; }
    this.roll = 1;
    if (id === 'rzut') {
      this.mine = this.mine.map(d);
      this.hers = this.hers.map(d);
      this.keep = [false, false, false, false, false];
      this.stage = 'wybor';
      this.message = `Masz: ${HANDS[diceHand(this.mine).rank]}. Co zostaje?`;
      return;
    }
    this.mine = this.mine.map((v, i) => (this.keep[i] ? v : d()));
    // ona trzyma wszystko, co się powtarza, a z niczego zostawia najwyższą
    const many = this.hers.map((v) => this.hers.filter((q) => q === v).length), set = diceHand(this.hers).rank === 4;
    const top = Math.max(...this.hers);
    this.hers = this.hers.map((v, i) => (set || many[i] > 1 || (many.every((m) => m === 1) && v === top) ? v : d()));
    const a = diceHand(this.mine), b = diceHand(this.hers), win = a.rank - b.rank || a.value - b.value;
    if (win > 0) this.won++;
    else if (win < 0) this.lost++;
    this.message = `Ty: ${HANDS[a.rank]}. Ona: ${HANDS[b.rank]}. ${win > 0 ? 'Runda twoja.' : win < 0 ? 'Runda jej.' : 'Remis, rzucacie jeszcze raz.'}`;
    this.stage = 'koniec';
    if (this.won === 2) this.result = 'win';
    if (this.lost === 2) this.result = 'lose';
  }

  key(code: string, down: boolean): boolean {
    const i = /^Digit([1-5])$/.exec(code);
    if (i) { if (down) this.toggle(Number(i[1]) - 1); return true; }
    if (code !== 'Space') return false;
    if (down) this.act(this.buttons()[0].id);
    return true;
  }

  private toggle(i: number): void {
    if (this.stage !== 'wybor' || i < 0 || i > 4) return;
    this.keep[i] = !this.keep[i];
    this.host.sound('click');
  }

  pointer(type: 'down' | 'move' | 'up', x: number, y: number): void {
    if (type === 'down' && y > 270 && y < 450) this.toggle(Math.floor((x - 60) / 120));
  }

  step(dt: number): void { this.roll = Math.max(0, this.roll - dt * 2.4); }

  draw(g: G): void {
    fill(g, '#5a3a20');
    for (let i = 0; i < 7; i++) fill(g, i % 2 ? '#64421f' : '#6e4926', 0, i * 70, GAME_W, 66);
    disc(g, 640, 236, 38, '#caa04a');
    disc(g, 640, 236, 32, '#3f2410');
    disc(g, 612, 226, 30, 'rgba(0,0,0,.14)');
    text(g, 'Aniela', 60, 28, 20, '#f0e0b8');
    text(g, 'Ty', 60, 268, 20, '#f0e0b8');
    for (let i = 0; i < 5; i++) {
      this.die(g, 120 + i * 120, 104, this.hers[i], '#d8cba8', false, i);
      this.die(g, 120 + i * 120, 356, this.mine[i], '#f7f1df', this.keep[i], i + 5);
    }
    text(g, `${this.won} : ${this.lost}`, 360, 232, 44, '#ffe9a8', 'center');
  }

  private die(g: G, x: number, y: number, v: number, color: string, kept: boolean, seed: number): void {
    g.save();
    g.translate(x, y - this.roll * 26 * Math.abs(Math.sin(seed * 2.1)) + (kept ? 12 : 0));
    g.rotate(((seed * 37) % 9 - 4) * 0.03 + (kept ? 0 : this.roll * 5));
    if (kept) { g.fillStyle = '#f0a030'; g.beginPath(); g.roundRect(-52, -52, 104, 104, 18); g.fill(); }
    g.fillStyle = v ? color : 'rgba(0,0,0,.25)';
    g.beginPath();
    g.roundRect(-44, -44, 88, 88, 13);
    g.fill();
    for (const p of PIPS[v] ?? []) disc(g, ((p % 3) - 1) * 25, (Math.floor(p / 3) - 1) * 25, 8.5, v === 1 ? '#a8302a' : '#2a201a');
    g.restore();
  }
}

// ── Brzozówka: karne ──────────────────────────────────────────────────────────

class Penalties extends VillageGame {
  readonly help = 'Wskaż miejsce w bramce (mysz, palec albo strzałki), przytrzymaj, żeby nabrać siły, i puść. Za mocno: nad poprzeczką. Trzy gole z pięciu.';
  private aimX = 360;
  private aimY = 200;
  private hold = -1;
  private shot = 0;
  private readonly marks: boolean[] = [];
  private lastSide = Math.floor(Math.random() * 3);
  private fly = -1;
  private pause = 0;
  private to = { x: 0, y: 0, power: 0, side: 0 };
  private dive = 1;
  private goal = false;
  private readonly keys = new Set<string>();

  private get power(): number { const u = (this.hold / 0.9) % 2; return u < 1 ? u : 2 - u; }

  private down(): void { if (!this.result && this.fly < 0 && this.pause <= 0 && this.hold < 0) this.hold = 0.04; }

  private kick(): void {
    if (this.hold < 0) return;
    const p = this.power;
    this.hold = -1;
    const x = this.aimX + (Math.random() - 0.5) * 26, y = p > 0.88 ? 84 - (p - 0.88) * 300 : this.aimY + (Math.random() - 0.5) * 18;
    const side = x < 286 ? 0 : x > 434 ? 2 : 1;
    this.to = { x, y, power: p, side };
    // Mazur pamięta poprzedni strzał i zwykle rzuca się właśnie tam
    this.dive = Math.random() < 0.8 ? this.lastSide : Math.floor(Math.random() * 3);
    this.lastSide = side;
    const inside = x > 138 && x < 582 && y > 104 && y < 300;
    const slow = p < 0.34;
    this.goal = inside && !slow && (this.dive !== side || (p > 0.7 && (side === 1 ? y < 140 : x < 178 || x > 542)));
    this.fly = 0;
    this.host.sound('hit');
  }

  key(code: string, down: boolean): boolean {
    if (code === 'Space') { if (down) this.down(); else this.kick(); return true; }
    if (!/^Arrow|^Key[WASD]$/.test(code)) return false;
    if (down) this.keys.add(code); else this.keys.delete(code);
    return true;
  }

  pointer(type: 'down' | 'move' | 'up', x: number, y: number): void {
    if (type !== 'up' && this.fly < 0) { this.aimX = clamp(x, 120, 600); this.aimY = clamp(y, 100, 300); }
    if (type === 'down') this.down();
    if (type === 'up') this.kick();
  }

  release(): void { this.keys.clear(); this.hold = -1; }

  step(dt: number): void {
    const k = (a: string, b: string): number => (this.keys.has(a) || this.keys.has(b) ? 1 : 0);
    this.aimX = clamp(this.aimX + (k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA')) * 330 * dt, 120, 600);
    this.aimY = clamp(this.aimY + (k('ArrowDown', 'KeyS') - k('ArrowUp', 'KeyW')) * 260 * dt, 100, 300);
    if (this.hold >= 0) this.hold += dt;
    if (this.fly >= 0 && this.fly < 1) {
      this.fly = Math.min(1, this.fly + dt * (1.3 + this.to.power * 1.6));
      if (this.fly === 1) {
        this.marks.push(this.goal);
        this.shot++;
        this.pause = 1.1;
        const hits = this.marks.filter(Boolean).length;
        this.message = this.goal ? pick(['GOL! Ola gwiżdże na palcach.', 'Siatka! Dokładnie: firanka z remizy.', 'Mazur patrzy za piłką.'])
          : this.to.y < 104 ? 'Nad poprzeczką. Piłka idzie w brzozy.' : this.to.power < 0.34 ? 'Za lekko. Złapał jedną ręką.' : 'Obronił! „Ręka” to nie przezwisko.';
        this.host.sound(this.goal ? 'win' : 'click');
        if (hits >= 3) this.result = 'win';
        else if (hits + 5 - this.shot < 3) { this.result = 'lose'; this.message += ' Dziś już nie wystarczy strzałów.'; }
      }
    } else if (this.pause > 0) {
      this.pause -= dt;
      if (this.pause <= 0 && !this.result) this.fly = -1;
    }
  }

  draw(g: G): void {
    fill(g, '#b8c4b4', 0, 0, GAME_W, 200);
    for (let i = 0; i < 13; i++) {
      disc(g, i * 62, 92 - ((i * 29) % 26), 46, i % 2 ? '#7f9a5a' : '#8fa866');
      fill(g, '#ece8dc', i * 62 - 4, 96, 8, 110);
    }
    fill(g, '#5f8a46', 0, 200, GAME_W, 280);
    for (let i = 0; i < 4; i++) fill(g, 'rgba(255,255,255,.05)', 0, 220 + i * 70, GAME_W, 34);
    g.strokeStyle = 'rgba(245,245,235,.42)';
    g.lineWidth = 1.5;
    for (let x = 140; x <= 580; x += 22) { g.beginPath(); g.moveTo(x, 100); g.lineTo(x, 306); g.stroke(); }
    for (let y = 100; y <= 306; y += 22) { g.beginPath(); g.moveTo(140, y); g.lineTo(580, y); g.stroke(); }
    line(g, [136, 308, 136, 100, 584, 100, 584, 308], '#f6f4ea', 11);
    line(g, [0, 308, 720, 308], 'rgba(255,255,255,.7)', 4);
    // bramkarz
    const u = this.fly >= 0 ? Math.min(1, this.fly * 1.25) : 0, dir = this.dive - 1;
    g.save();
    g.translate(360 + dir * u * 138, 300 - Math.sin(u * Math.PI) * 24 - Math.abs(dir) * u * 18);
    g.rotate(dir * u * 1.15);
    fill(g, '#22282e', -17, -46, 13, 46);
    fill(g, '#22282e', 4, -46, 13, 46);
    fill(g, '#2f6a4a', -23, -108, 46, 66);
    line(g, [-20, -98, -42, -128 - u * 16], '#2f6a4a', 13);
    line(g, [20, -98, 42, -128 - u * 16], '#2f6a4a', 13);
    disc(g, -43, -134 - u * 16, 10, '#f0d23a');
    disc(g, 43, -134 - u * 16, 10, '#f0d23a');
    disc(g, 0, -126, 18, '#dcae8a');
    fill(g, '#6a3a24', -18, -146, 36, 12);
    g.restore();
    // piłka
    const f = Math.max(0, this.fly), bx = 360 + (this.to.x - 360) * f, by = 430 + (this.to.y - 430) * f - Math.sin(f * Math.PI) * 26, r = 23 - f * 12;
    disc(g, bx, by, r, '#f5f1e4');
    disc(g, bx, by, r * 0.38, '#2a2622');
    for (let i = 0; i < 5; i++) disc(g, bx + Math.cos(i * 1.257 + f * 9) * r * 0.8, by + Math.sin(i * 1.257 + f * 9) * r * 0.8, r * 0.2, '#2a2622');
    if (this.fly < 0) {
      g.strokeStyle = '#ffde59';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(this.aimX, this.aimY, 17, 0, Math.PI * 2);
      g.stroke();
    }
    fill(g, '#22281e', 646, 120, 34, 300);
    fill(g, '#8a2a20', 650, 124, 26, 36);
    fill(g, '#6a9a4a', 650, 160, 26, 160);
    const p = this.hold >= 0 ? this.power : 0;
    fill(g, '#fff3c4', 640, 414 - p * 288, 46, 6);
    for (let i = 0; i < 5; i++) disc(g, 40 + i * 34, 450, 12, i < this.marks.length ? (this.marks[i] ? '#ffe07a' : '#8a2a20') : 'rgba(0,0,0,.35)');
  }
}

// ── Solny Dół: warzenie ───────────────────────────────────────────────────────

class SaltPan extends VillageGame {
  readonly help = 'Trzymaj spację albo palec, żeby dokładać do pieca. Wskazówka ma stać na białym polu, a pole wędruje, bo solanki ubywa. Przypalonej soli nikt nie weźmie.';
  private heat = 0.25;
  private push = 0;
  private salt = 0;
  private burn = 0;
  private t = 0;
  private held = false;

  private get mark(): number { return 0.56 + Math.sin(this.t * 0.42) * 0.15 + Math.sin(this.t * 1.13) * 0.06 * Math.min(1, this.salt * 2); }

  key(code: string, down: boolean): boolean {
    if (!isGo(code)) return false;
    this.held = down;
    return true;
  }
  pointer(type: 'down' | 'move' | 'up'): void { if (type !== 'move') this.held = type === 'down'; }
  release(): void { this.held = false; }

  step(dt: number): void {
    if (this.result) return;
    this.t += dt;
    this.push += ((this.held ? 0.3 : -0.2) - this.push) * Math.min(1, dt * 2.6);
    this.heat = clamp(this.heat + this.push * dt, 0, 1);
    const off = this.heat - this.mark;
    if (Math.abs(off) < 0.085) { this.salt += dt / 21; this.message = 'Kwitnie. Ignacy nic nie mówi, a to pochwała.'; }
    else if (off > 0) {
      this.burn += dt * (off > 0.2 ? 1.6 : 0.7);
      this.message = 'Za gorąco! Żółknie przy brzegu.';
    } else this.message = 'Za chłodno. Panew stygnie.';
    if (this.burn >= 7) { this.result = 'lose'; this.message = 'Przypalona. „Na drogę się nada”, mówi Ignacy.'; }
    if (this.salt >= 1) { this.result = 'win'; this.message = 'Biała, gruba, bez smrodu. Taka jak w siedemdziesiątym.'; }
  }

  draw(g: G): void {
    fill(g, '#33251a');
    for (let i = 0; i < 10; i++) fill(g, i % 2 ? '#3b2b1e' : '#403022', i * 72, 0, 70, 250);
    // panew
    shape(g, [60, 230, 660, 230, 620, 316, 100, 316], '#6a6258');
    shape(g, [78, 238, 642, 238, 628, 268, 92, 268], '#9aa6a0');
    shape(g, [78 + 40 * (1 - this.salt), 252, 642 - 40 * (1 - this.salt), 252, 632, 268, 88, 268], `rgba(255,255,255,${0.15 + this.salt * 0.85})`);
    if (this.burn > 0) shape(g, [78, 238, 180, 238, 160, 268, 92, 268], `rgba(150,90,20,${clamp(this.burn / 7, 0, 0.8)})`);
    for (let i = 0; i < 16; i++) {
      const u = (this.t * (0.25 + (i % 4) * 0.06) + i * 0.137) % 1;
      disc(g, 120 + ((i * 83) % 490) + Math.sin(this.t + i) * 10, 232 - u * 210, 12 + u * 28, `rgba(235,232,220,${0.18 * (1 - u) * (0.3 + this.heat)})`);
    }
    // palenisko
    fill(g, '#1c130d', 60, 316, 600, 164);
    for (let i = 0; i < 22; i++) {
      const h = (24 + this.heat * 104) * (0.6 + 0.4 * Math.sin(this.t * 9 + i * 1.7)), x = 90 + i * 25.5;
      shape(g, [x - 15, 470, x, 470 - h, x + 15, 470], i % 3 ? '#e07a24' : '#f2b83a');
    }
    for (let i = 0; i < 6; i++) line(g, [100 + i * 95, 466, 170 + i * 95, 456], '#4a2f1a', 14);
    // zegar
    disc(g, 360, 122, 96, '#c9a04a');
    disc(g, 360, 122, 88, '#efe4c4');
    const ang = (v: number): number => Math.PI * (0.8 + v * 1.4);
    g.lineWidth = 20;
    for (const [a, b, color] of [[0, 1, '#b8a888'], [this.mark - 0.085, this.mark + 0.085, '#ffffff'], [this.mark + 0.085, 1, '#b8452e']] as const) {
      g.strokeStyle = color;
      g.lineCap = 'butt';
      g.beginPath();
      g.arc(360, 122, 70, ang(clamp(a, 0, 1)), ang(clamp(b, 0, 1)));
      g.stroke();
    }
    line(g, [360, 122, 360 + Math.cos(ang(this.heat)) * 74, 122 + Math.sin(ang(this.heat)) * 74], '#2a1c14', 6);
    disc(g, 360, 122, 9, '#2a1c14');
    fill(g, '#1c130d', 500, 34, 190, 26);
    fill(g, '#ffffff', 503, 37, 184 * this.salt, 20);
    text(g, 'sól', 500, 20, 17, '#efe4c4');
    fill(g, '#1c130d', 30, 34, 190, 26);
    fill(g, '#c2762a', 33, 37, 184 * clamp(this.burn / 7, 0, 1), 20);
    text(g, 'przypalenie', 30, 20, 17, '#efe4c4');
  }
}

// ── Podgórze: strzelnica ──────────────────────────────────────────────────────

const ROWS = [{ y: 150, v: 74 }, { y: 232, v: -98 }, { y: 314, v: 126 }];
/** O tyle wiatrówka ściąga w lewo. */
const DRIFT = 20;

class Shooting extends VillageGame {
  readonly help = 'Celuj myszą albo strzałkami, strzelaj kliknięciem lub spacją. Na telefonie przesuń palcem i puść. Dziesięć śrucin, osiem trafień. Lufa ściąga w lewo.';
  private x = 360;
  private y = 200;
  private t = 0;
  private ammo = 10;
  private hits = 0;
  private cool = 0;
  private readonly keys = new Set<string>();
  private readonly tins = Array.from({ length: 12 }, (_, i) => ({ row: i % 3, x: i * 74 + (i % 3) * 40, down: 0, art: i % 4 }));
  private readonly holes: Array<{ x: number; y: number; hit: boolean }> = [];
  private touch = false;

  private get sway(): { x: number; y: number } {
    return { x: this.x + Math.sin(this.t * 1.7) * 7 + Math.sin(this.t * 4.1) * 2, y: this.y + Math.cos(this.t * 1.3) * 6 };
  }

  private fire(): void {
    if (this.result || this.cool > 0 || this.ammo <= 0) return;
    this.cool = 0.42;
    this.ammo--;
    const s = this.sway, hx = s.x - DRIFT, hy = s.y;
    const tin = this.tins.find((q) => q.down === 0 && Math.abs(q.x - hx) < 23 && Math.abs(ROWS[q.row].y - 26 - hy) < 29);
    this.holes.push({ x: hx, y: hy, hit: !!tin });
    if (tin) { tin.down = 0.01; this.hits++; this.message = pick(['Brzdęk!', 'Leży.', 'Puszka po groszku nie żyje.']); this.host.note(1500 + this.hits * 90, 0.25, 'dzwon'); }
    else this.message = pick(['Pudło. Dykta, brzoza, pole.', 'Obok. Ściąga w lewo, mówili.']);
    this.host.sound('hit');
    if (this.hits >= 8) { this.result = 'win'; this.message = `${this.hits} trafień. Miś schodzi z półki.`; }
    else if (this.hits + this.ammo < 8) { this.result = 'lose'; this.message = `Trafione: ${this.hits}. Do misia trzeba ośmiu.`; }
  }

  key(code: string, down: boolean): boolean {
    if (code === 'Space') { if (down) this.fire(); return true; }
    if (!/^Arrow|^Key[WASD]$/.test(code)) return false;
    if (down) this.keys.add(code); else this.keys.delete(code);
    return true;
  }

  pointer(type: 'down' | 'move' | 'up', x: number, y: number): void {
    if (type !== 'up') { this.x = clamp(x, 10, 710); this.y = clamp(y, 60, 330); }
    if (type === 'down') this.touch = true;
    if (type === 'up' && this.touch) { this.touch = false; this.fire(); }
  }

  release(): void { this.keys.clear(); this.touch = false; }

  step(dt: number): void {
    this.t += dt;
    this.cool = Math.max(0, this.cool - dt);
    const k = (a: string, b: string): number => (this.keys.has(a) || this.keys.has(b) ? 1 : 0);
    this.x = clamp(this.x + (k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA')) * 260 * dt, 10, 710);
    this.y = clamp(this.y + (k('ArrowDown', 'KeyS') - k('ArrowUp', 'KeyW')) * 220 * dt, 60, 330);
    for (const q of this.tins) {
      q.x += ROWS[q.row].v * dt;
      if (q.down) q.down = Math.min(1, q.down + dt * 4);
      const out = q.x > 780 ? -60 : q.x < -60 ? 780 : 0;
      if (out) { q.x = out; q.down = 0; }
    }
  }

  draw(g: G): void {
    fill(g, '#24405a');
    for (let i = 0; i < 24; i++) disc(g, (i * 131) % 720, 60 + ((i * 71) % 250), 2.5, '#e8d8a0');
    for (const [i, row] of ROWS.entries()) {
      for (const q of this.tins) if (q.row === i && q.down < 1) {
        g.save();
        g.translate(q.x, row.y);
        g.scale(1, 1 - q.down);
        fill(g, ['#c23a2e', '#d8a03a', '#4a8a5a', '#8aa4b4'][q.art], -21, -52, 42, 52);
        fill(g, '#f2ead0', -21, -36, 42, 18);
        disc(g, 0, -27, 6, ['#4a8a5a', '#c23a2e', '#d8a03a', '#24405a'][q.art]);
        fill(g, '#d8d4c8', -23, -54, 46, 5);
        g.restore();
      }
      fill(g, i % 2 ? '#b8452e' : '#e8d8a0', 0, row.y, GAME_W, 15);
      for (let x = 0; x < GAME_W; x += 60) fill(g, i % 2 ? '#e8d8a0' : '#b8452e', x, row.y, 30, 15);
    }
    for (const h of this.holes) if (!h.hit) disc(g, h.x, h.y, 4, '#0c1218');
    for (let i = 0; i < 12; i++) shape(g, [i * 60, 0, i * 60 + 60, 0, i * 60 + 52, 44, i * 60 + 8, 44], i % 2 ? '#e8d8a0' : '#b8452e');
    fill(g, '#5a3a20', 0, 380, GAME_W, 100);
    fill(g, '#7a522c', 0, 372, GAME_W, 14);
    const s = this.sway;
    line(g, [430, 480, 372 + (s.x - 360) * 0.4, 392], '#2a2018', 30);
    line(g, [398, 430, 366 + (s.x - 360) * 0.5, 372 - this.cool * 26], '#3c4046', 13);
    g.strokeStyle = '#fff2b8';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(s.x, s.y, 17, 0, Math.PI * 2);
    g.moveTo(s.x - 27, s.y); g.lineTo(s.x - 7, s.y);
    g.moveTo(s.x + 7, s.y); g.lineTo(s.x + 27, s.y);
    g.moveTo(s.x, s.y + 27); g.lineTo(s.x, s.y + 7);
    g.stroke();
    for (let i = 0; i < 10; i++) disc(g, 30 + i * 22, 452, 7, i < this.ammo ? '#d8d4c8' : '#38240f');
    text(g, `${this.hits}/8`, 690, 446, 34, '#ffe9a8', 'right');
  }
}

export function villageGame(id: VillageId, host: GameHost): VillageGame | null {
  switch (id) {
    case 'kamionka': return new Market(host);
    case 'lipowiec': return new Dance(host);
    case 'borki': return new Fishing(host);
    case 'zarzecze': return new Dice(host);
    case 'brzozowka': return new Penalties(host);
    case 'solny_dol': return new SaltPan(host);
    case 'podgorze': return new Shooting(host);
    default: return null;
  }
}
