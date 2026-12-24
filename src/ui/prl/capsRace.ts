/**
 * capsRace.ts — fizyka i zasady wyścigu kapsli: pstryk, ślizg, zderzenia, powrót za wypadnięcie
 * z trasy. Bez DOM-u; rysuje i steruje PrlFunController.
 */
import type { CapsStage } from '../../data/capsStages';

export const CAP_R = 11;
/** Hamowanie kapsla na betonie (px/s²) i najdłuższy pstryk (px). */
const DRAG = 430;
export const MAX_FLICK = 215;

export interface Cap {
  name: string;
  hex: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** miejsce sprzed ruchu, tam wraca po wypadnięciu */
  sx: number;
  sy: number;
  progress: number;
  finished: number;
}

export const TEAMS: ReadonlyArray<{ name: string; hex: string }> = [
  { name: 'Polska', hex: '#d8303a' }, { name: 'ZSRR', hex: '#a01818' }, { name: 'NRD', hex: '#d9a520' }, { name: 'CSRS', hex: '#2f58a8' },
];

export class CapsRace {
  readonly caps: Cap[];
  readonly length: number;
  turn = 0;
  round = 1;
  moving = false;
  /** kolejność na mecie */
  readonly order: number[] = [];
  /** komunikat o ostatnim ruchu */
  event: 'none' | 'out' | 'finish' | 'hit' = 'none';
  private readonly at: number[] = [0];

  /** `last`: rywale pstrykają przed graczem. */
  constructor(readonly stage: CapsStage, private readonly rnd: () => number = Math.random, last = false) {
    if (last) this.turn = 1;
    const p = stage.path;
    for (let i = 1; i < p.length; i++) this.at.push(this.at[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    this.length = this.at[p.length - 1];
    const dx = (p[1][0] - p[0][0]) / this.at[1], dy = (p[1][1] - p[0][1]) / this.at[1];
    this.caps = TEAMS.map((t, i) => {
      const side = (i % 2 ? 1 : -1) * stage.width * 0.2, ahead = 14 + (i < 2 ? 27 : 0);
      const x = p[0][0] + dx * (ahead - 6) - dy * side, y = p[0][1] + dy * (ahead - 6) + dx * side;
      return { ...t, x, y, vx: 0, vy: 0, sx: x, sy: y, progress: 0, finished: 0 };
    });
    for (const c of this.caps) c.progress = this.project(c.x, c.y, 0).s;
  }

  /** Rzut na trasę w pobliżu dotychczasowego postępu: droga na skróty się nie liczy. */
  project(x: number, y: number, near: number): { s: number; d: number } {
    let s = near, d = Infinity;
    const p = this.stage.path;
    for (let i = 1; i < p.length; i++) {
      if (this.at[i] < near - 260 || this.at[i - 1] > near + 260) continue;
      const ax = p[i - 1][0], ay = p[i - 1][1], bx = p[i][0] - ax, by = p[i][1] - ay, l2 = bx * bx + by * by;
      const t = Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / l2));
      const q = Math.hypot(x - ax - bx * t, y - ay - by * t);
      if (q < d) { d = q; s = this.at[i - 1] + Math.sqrt(l2) * t; }
    }
    return { s, d };
  }

  pointAt(s: number): [number, number] {
    const p = this.stage.path;
    let i = 1;
    while (i < p.length - 1 && this.at[i] < s) i++;
    const t = Math.max(0, Math.min(1, (s - this.at[i - 1]) / (this.at[i] - this.at[i - 1])));
    return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t];
  }

  get over(): boolean { return this.order.length >= this.caps.length || this.caps[0].finished > 0; }

  /** Pstryk: kąt w radianach, siła 0–1. */
  flick(angle: number, power: number): void {
    if (this.moving || this.over) return;
    const c = this.caps[this.turn];
    const v = Math.sqrt(2 * DRAG * MAX_FLICK * Math.max(0.04, Math.min(1, power)));
    for (const o of this.caps) { o.sx = o.x; o.sy = o.y; }
    c.vx = Math.cos(angle) * v;
    c.vy = Math.sin(angle) * v;
    this.moving = true;
    this.event = 'none';
  }

  /** Jeden krok fizyki; zwraca true, gdy ruch właśnie się skończył. */
  step(dt: number): boolean {
    if (!this.moving) return false;
    let any = false;
    for (const c of this.caps) {
      const v = Math.hypot(c.vx, c.vy);
      if (v < 1e-3) continue;
      const k = Math.max(0, v - DRAG * dt) / v;
      c.vx *= k;
      c.vy *= k;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      any ||= k > 0;
    }
    for (let i = 0; i < this.caps.length; i++) for (let j = i + 1; j < this.caps.length; j++) {
      const a = this.caps[i], b = this.caps[j];
      if (a.finished || b.finished) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d >= CAP_R * 2 || d < 1e-6) continue;
      const nx = dx / d, ny = dy / d, push = (CAP_R * 2 - d) / 2;
      a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
      const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (rel <= 0) continue;
      const imp = rel * 0.88;
      a.vx -= nx * imp; a.vy -= ny * imp; b.vx += nx * imp; b.vy += ny * imp;
      if (this.event === 'none') this.event = 'hit';
      any = true;
    }
    if (any) return false;
    this.settle();
    return true;
  }

  private settle(): void {
    this.moving = false;
    this.caps.forEach((c, i) => {
      if (c.finished) return;
      const at = this.project(c.x, c.y, c.progress);
      if (at.d > this.stage.width / 2 + 2) {
        // za kredą: powrót na miejsce sprzed ruchu
        c.x = c.sx;
        c.y = c.sy;
        if (i === this.turn) this.event = 'out';
        return;
      }
      c.progress = at.s;
      if (at.s >= this.length - 14) {
        this.order.push(i);
        c.finished = this.order.length;
        if (i === this.turn) this.event = 'finish';
      }
    });
    this.unstack();
    if (this.over) return;
    do {
      this.turn = (this.turn + 1) % this.caps.length;
      if (this.turn === 0) this.round++;
    } while (this.caps[this.turn].finished);
  }

  /** Po powrocie zza kredy dwa kapsle mogłyby stać w jednym miejscu. */
  private unstack(): void {
    for (let n = 0; n < 6; n++) for (let i = 0; i < this.caps.length; i++) for (let j = i + 1; j < this.caps.length; j++) {
      const a = this.caps[i], b = this.caps[j];
      if (a.finished || b.finished) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d >= CAP_R * 2) continue;
      const nx = d > 1e-3 ? dx / d : 1, ny = d > 1e-3 ? dy / d : 0, push = (CAP_R * 2 + 0.5 - d) / 2;
      a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
    }
  }

  /** Ruch rywala: najdalszy punkt trasy, do którego da się dojechać po prostej, plus drżenie ręki. */
  aim(shake = 1): { angle: number; power: number } {
    const c = this.caps[this.turn];
    const inside = (tx: number, ty: number): boolean => {
      for (let i = 1; i <= 8; i++) {
        if (this.project(c.x + ((tx - c.x) * i) / 8, c.y + ((ty - c.y) * i) / 8, c.progress + 40).d > this.stage.width / 2 - 10) return false;
      }
      return true;
    };
    let best = this.pointAt(c.progress + 30);
    for (let s = 40; s <= MAX_FLICK; s += 10) {
      const q = this.pointAt(Math.min(this.length, c.progress + s));
      if (Math.hypot(q[0] - c.x, q[1] - c.y) > MAX_FLICK) break;
      if (inside(q[0], q[1])) best = q;
    }
    const bell = (): number => this.rnd() + this.rnd() - 1;
    return {
      angle: Math.atan2(best[1] - c.y, best[0] - c.x) + bell() * 0.11 * shake,
      power: Math.max(0.06, (Math.hypot(best[0] - c.x, best[1] - c.y) / MAX_FLICK) * (0.94 + bell() * 0.16 * shake)),
    };
  }
}
