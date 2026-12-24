/**
 * pinball.ts — flipper „Odrzutowiec”: stół 360 × 600, kulka, dwie łapki, grzybki i lampki.
 * Bez DOM-u; rysuje i steruje PrlFunController.
 */

import { FUN_LEVELS, type FunLevel } from '../../data/prlFun';

export const TABLE_W = 360;
export const TABLE_H = 600;
export const BALL_R = 8;
const STEP = 1 / 480;

export interface Seg { ax: number; ay: number; bx: number; by: number; kick?: number }
export interface Bumper { x: number; y: number; r: number; pts: number; hit: number }
export interface Lamp { x: number; y: number; on: boolean; label: string }

const arc: Seg[] = [];
for (let i = 0; i < 18; i++) {
  const a = Math.PI + (i / 18) * Math.PI, b = Math.PI + ((i + 1) / 18) * Math.PI;
  arc.push({ ax: 180 + Math.cos(a) * 166, ay: 180 + Math.sin(a) * 166, bx: 180 + Math.cos(b) * 166, by: 180 + Math.sin(b) * 166 });
}

export const WALLS: readonly Seg[] = [
  ...arc,
  { ax: 14, ay: 180, bx: 14, by: 462 }, { ax: 14, ay: 462, bx: 92, by: 516 },
  { ax: 346, ay: 180, bx: 346, by: 600 }, { ax: 318, ay: 150, bx: 318, by: 462 }, { ax: 318, ay: 462, bx: 240, by: 516 },
  { ax: 318, ay: 462, bx: 318, by: 600 },
  // proce nad łapkami
  { ax: 56, ay: 372, bx: 56, by: 430 }, { ax: 56, ay: 430, bx: 96, by: 458 }, { ax: 56, ay: 372, bx: 96, by: 458, kick: 330 },
  { ax: 276, ay: 372, bx: 276, by: 430 }, { ax: 276, ay: 430, bx: 236, by: 458 }, { ax: 276, ay: 372, bx: 236, by: 458, kick: 330 },
];
/** Zapadka u wylotu toru startowego: puszcza kulkę tylko w stronę stołu. */
const GATE: Seg = { ax: 318, ay: 150, bx: 338, by: 126 };

export interface Flipper { x: number; y: number; dir: 1 | -1; angle: number; omega: number; up: boolean }
export const FLIPPER_LEN = 56;
const REST = 0.5, RAISED = -0.52;

export class Pinball {
  x = 332;
  y = 560;
  vx = 0;
  vy = 0;
  balls: number;
  score = 0;
  combo = 1;
  lane = true;
  over = false;
  charge = 0;
  readonly bumpers: Bumper[] = [
    { x: 112, y: 196, r: 24, pts: 100, hit: 0 }, { x: 218, y: 196, r: 24, pts: 100, hit: 0 }, { x: 165, y: 276, r: 26, pts: 150, hit: 0 },
  ];
  readonly lamps: Lamp[] = [
    { x: 92, y: 104, on: false, label: 'S' }, { x: 165, y: 82, on: false, label: 'Ó' }, { x: 238, y: 104, on: false, label: 'L' },
  ];
  readonly flippers: [Flipper, Flipper] = [
    { x: 96, y: 520, dir: 1, angle: REST, omega: 0, up: false }, { x: 236, y: 520, dir: -1, angle: REST, omega: 0, up: false },
  ];
  /** ostatnie zdarzenie dla dźwięku, zerowane przez czytającego */
  sound: '' | 'bump' | 'lamp' | 'bonus' | 'drain' | 'flip' | 'save' = '';
  private carry = 0;
  private still = 0;

  /** czas kulki na stole, od niego zależy jej zwrot na łatwym */
  private alive = 0;

  constructor(private readonly rnd: () => number = Math.random, readonly level: FunLevel = FUN_LEVELS[1]) {
    this.balls = level.balls;
  }

  private add(points: number): void {
    this.score += Math.round(points * this.combo * this.level.points);
  }

  hold(side: 0 | 1, on: boolean): void {
    if (on && !this.flippers[side].up) this.sound = 'flip';
    this.flippers[side].up = on;
  }

  launch(power: number): void {
    if (!this.lane || this.over || Math.abs(this.vy) > 5 || this.y < 540) return;
    this.vy = -(760 + 330 * Math.max(0, Math.min(1, power))) - this.rnd() * 18;
  }

  tip(f: Flipper): [number, number] {
    return [f.x + Math.cos(f.angle) * FLIPPER_LEN * f.dir, f.y + Math.sin(f.angle) * FLIPPER_LEN];
  }

  update(dt: number): void {
    if (this.over) return;
    this.carry = Math.min(this.carry + dt, 0.05);
    while (this.carry >= STEP) {
      this.carry -= STEP;
      this.tick(STEP);
      if (this.over) return;
    }
  }

  private tick(dt: number): void {
    for (const f of this.flippers) {
      const goal = f.up ? RAISED : REST, was = f.angle;
      f.angle += Math.max(-17 * dt, Math.min(17 * dt, goal - f.angle));
      f.omega = (f.angle - was) / dt;
    }
    this.vy += this.level.gravity * dt;
    if (!this.lane) this.alive += dt;
    const v = Math.hypot(this.vx, this.vy);
    if (v > 1150) { this.vx *= 1150 / v; this.vy *= 1150 / v; }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    for (const s of WALLS) this.wall(s);
    if (!this.lane) this.wall(GATE);
    if (this.lane && this.x < 312) this.lane = false;
    if (this.lane && this.y > 560) { this.y = 560; this.vy = Math.abs(this.vy) > 60 ? -this.vy * 0.25 : 0; }
    for (const b of this.bumpers) {
      b.hit = Math.max(0, b.hit - dt * 5);
      const dx = this.x - b.x, dy = this.y - b.y, d = Math.hypot(dx, dy);
      if (d >= b.r + BALL_R || d < 1e-6) continue;
      const nx = dx / d, ny = dy / d;
      this.x = b.x + nx * (b.r + BALL_R);
      this.y = b.y + ny * (b.r + BALL_R);
      const vn = this.vx * nx + this.vy * ny;
      if (vn > 0) continue;
      const out = Math.max(360, -vn * 0.9);
      this.vx += nx * (out - vn);
      this.vy += ny * (out - vn);
      b.hit = 1;
      this.add(b.pts);
      this.sound = 'bump';
    }
    for (const l of this.lamps) {
      if (l.on || Math.hypot(this.x - l.x, this.y - l.y) > 17) continue;
      l.on = true;
      this.add(50);
      this.sound = 'lamp';
      if (this.lamps.every((q) => q.on)) {
        for (const q of this.lamps) q.on = false;
        this.add(1000);
        this.combo = Math.min(5, this.combo + 1);
        this.sound = 'bonus';
      }
    }
    for (const f of this.flippers) this.flip(f);
    // kulka zaklinowana na czymś płaskim dostaje szturchnięcie
    this.still = !this.lane && Math.hypot(this.vx, this.vy) < 14 ? this.still + dt : 0;
    if (this.still > 1.2 && !this.flippers.some((f) => f.up)) {
      this.vx += (this.rnd() - 0.5) * 240;
      this.vy -= 160;
      this.still = 0;
    }
    if (this.y > TABLE_H + 20) this.drain();
  }

  private drain(): void {
    const saved = this.alive < this.level.save;
    this.alive = 0;
    if (!saved) this.balls--;
    this.sound = saved ? 'save' : 'drain';
    if (this.balls <= 0) { this.over = true; return; }
    this.x = 332; this.y = 560; this.vx = 0; this.vy = 0;
    this.lane = true;
    this.combo = 1;
  }

  private near(s: Seg): { nx: number; ny: number; d: number; t: number } {
    const bx = s.bx - s.ax, by = s.by - s.ay;
    const t = Math.max(0, Math.min(1, ((this.x - s.ax) * bx + (this.y - s.ay) * by) / (bx * bx + by * by)));
    const dx = this.x - s.ax - bx * t, dy = this.y - s.ay - by * t, d = Math.hypot(dx, dy) || 1e-6;
    return { nx: dx / d, ny: dy / d, d, t };
  }

  private wall(s: Seg): void {
    const n = this.near(s);
    if (n.d >= BALL_R) return;
    this.x += n.nx * (BALL_R - n.d);
    this.y += n.ny * (BALL_R - n.d);
    const vn = this.vx * n.nx + this.vy * n.ny;
    if (vn >= 0) return;
    const kick = s.kick && vn < -40 ? s.kick : 0;
    const out = -vn * 0.42 + kick;
    this.vx += n.nx * (out - vn);
    this.vy += n.ny * (out - vn);
    if (kick) { this.add(20); this.sound = 'bump'; }
  }

  private flip(f: Flipper): void {
    const [tx, ty] = this.tip(f);
    const n = this.near({ ax: f.x, ay: f.y, bx: tx, by: ty });
    const r = BALL_R + 7 - n.t * 2.5;
    if (n.d >= r) return;
    this.x += n.nx * (r - n.d);
    this.y += n.ny * (r - n.d);
    // prędkość punktu łapki w miejscu styku
    const lx = Math.cos(f.angle) * FLIPPER_LEN * n.t, ly = Math.sin(f.angle) * FLIPPER_LEN * n.t;
    const wx = -ly * f.omega * f.dir, wy = lx * f.omega;
    const rel = (this.vx - wx) * n.nx + (this.vy - wy) * n.ny;
    if (rel >= 0) return;
    const j = -rel * (f.omega ? 1.25 : 1.3);
    this.vx += n.nx * j;
    this.vy += n.ny * j;
  }
}
