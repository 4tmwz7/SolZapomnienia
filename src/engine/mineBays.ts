/**
 * mineBays.ts — wnęki przy chodnikach Kopalni S-47: przodki, warsztaty, kapliczki, składy i ludzie przy pracy.
 *
 * Wnęka powstaje, gdy gracz jest bliżej niż `NEAR`, i znika za `FAR`; po drodze i tak zasłania ją mgła.
 * Układ sceny: `a` = wzdłuż chodnika od środka wnęki, `b` = od osi toru w głąb wnęki.
 */

import { openSite, type BuiltCavern, type CavernCtx, type MinerAct } from './mineCaverns';
import { makeRng, type Mats, type Signs } from './mineKit';
import { along, mineTunnels, type Bay, type Tunnel } from './mineLevels';
import { barrels, boxes, crystals, heap, roadheader, statue, wagon } from './mineWorks';
import type { Worker } from './mineCrew';
import { roomSites, type RoomSite } from './mineRooms';

const NEAR = 215;
const FAR = 290;

interface Scene {
  ctx: CavernCtx;
  /** Punkt (a, b) w układzie grupy. */
  at: (a: number, b: number) => [number, number];
  y: (a: number, b: number) => number;
  /** Zwrot w głąb wnęki; `side` wzdłuż chodnika. */
  into: number;
  run: number;
  /** Ściana wnęki i pół jej długości. */
  back: number;
  half: number;
  man: (a: number, b: number, ry: number, act: MinerAct, y?: number) => void;
}

/** Lampa na stojaku. */
function stand(s: Scene, a: number, b: number): void {
  const { k, m } = s.ctx, [x, z] = s.at(a, b), y = s.y(a, b);
  for (let i = 0; i < 3; i++) { const r = i * 2.09; s.ctx.strut(m.steel, [x + Math.cos(r) * 0.45, y, z + Math.sin(r) * 0.45], [x, y + 1.3, z], 0.04); }
  k.box(m.steel, 0.05, 1.3, 0.05, x, y + 1.2, z);
  k.box(m.iron, 0.5, 0.32, 0.14, x, y + 2.35, z, { ry: s.into });
  k.box(m.bulbCold, 0.42, 0.24, 0.04, x + Math.sin(s.into) * 0.09, y + 2.39, z + Math.cos(s.into) * 0.09, { ry: s.into });
  // światło bliżej środka wnęki i od strony toru: ma padać na ludzi, a nie na ścianę obok stojaka
  const [lx, lz] = s.at(a * 0.3, Math.max(2.4, b - 0.6));
  s.ctx.light(lx, y + 2.9, lz, 0xffe0b0, 46, 24);
  s.ctx.block(x, z, 0.7, 0.7);
}

/** Naftowa latarnia wisząca na haku. */
function lantern(s: Scene, a: number, b: number, h = 2.7): void {
  const { k, m } = s.ctx, [x, z] = s.at(a, b), y = s.y(a, b) + h;
  k.cyl(m.black, 0.012, 0.012, 1.6, x, y + 0.95, z, { seg: 5 });
  k.cyl(m.brass, 0.05, 0.13, 0.12, x, y + 0.17, z, { seg: 12 });
  k.cyl(m.brass, 0.12, 0.12, 0.06, x, y - 0.16, z, { seg: 12 });
  k.ball(m.bulb, 0.1, x, y, z, 1.2);
  s.ctx.light(x, y - 0.1, z, 0xffbe76, 85, 24);
}

function face(s: Scene, tools: MinerAct[]): void {
  const { ctx } = s;
  const n = Math.min(tools.length, Math.max(1, Math.floor((s.half * 2 - 3) / 2.3)));
  for (let i = 0; i < n; i++) s.man((i - (n - 1) / 2) * 2.4, s.back - (tools[i] === 'drill' ? 1.12 : 1.4), s.into + (ctx.rnd() - 0.5) * 0.35, tools[i]);
  const [hx, hz] = s.at(-s.half + 1.6, s.back - 1.9);
  heap(ctx, hx, hz, 1.1);
  s.man(-s.half + 2.9, s.back - 2.7, s.into - s.run * 0.9, 'shovel');
  stand(s, s.half - 1.4, Math.max(3, s.back - 3.4));
}

const SCENES: Array<{ need: number; make: (s: Scene) => void }> = [
  { need: 0, make: (s) => face(s, ['pick', 'pick', 'pick']) },
  { need: 0, make: (s) => face(s, ['drill', 'pick', 'drill']) },
  {
    // załadunek na wózek
    need: 3.5, make: (s) => {
      const { ctx } = s;
      const [hx, hz] = s.at(0, s.back - 1.6);
      heap(ctx, hx, hz, 1.7);
      const [wx, wz] = s.at(3.4, s.back - 2.2);
      wagon(ctx, wx, s.y(3.4, s.back - 2.2) - 0.1, wz, s.into, true);
      ctx.block(wx, wz, 1.9, 1.9);
      s.man(1.9, s.back - 2.9, s.into + 0.5, 'shovel');
      s.man(-2.1, s.back - 1.9, s.into + 1.1, 'shovel');
      s.man(-0.6, s.back - 0.75, s.into, 'pick');
      stand(s, -s.half + 1.2, 3.1);
    },
  },
  {
    // przerwa: stół, ławy, herbata
    need: 3, make: (s) => {
      const { ctx } = s, { k, m } = ctx, b = s.back - 1.9, y = s.y(0, b), [x, z] = s.at(0, b), ry = s.into;
      k.box(m.woodH, 2.6, 0.08, 0.95, x, y + 0.74, z, { ry });
      for (const a of [-1.1, 1.1]) { const [lx, lz] = s.at(a, b); k.box(m.wood, 0.12, 0.74, 0.8, lx, y, lz, { ry }); }
      for (const e of [-0.95, 0.95]) { const [px, pz] = s.at(0, b + e); k.box(m.woodH, 2.5, 0.07, 0.34, px, y + 0.42, pz, { ry }); for (const a of [-1, 1]) { const [lx, lz] = s.at(a, b + e); k.box(m.wood, 0.1, 0.42, 0.3, lx, y, lz, { ry }); } }
      for (let i = 0; i < 4; i++) { const [cx, cz] = s.at(-0.9 + i * 0.6, b + (i % 2 ? 0.22 : -0.22)); k.cyl(m.white, 0.05, 0.04, 0.1, cx, y + 0.87, cz, { seg: 10 }); }
      const [tx, tz] = s.at(0.35, b); k.cyl(m.steel, 0.1, 0.13, 0.26, tx, y + 0.95, tz, { seg: 14 });
      const [bx, bz] = s.at(-0.3, b); k.box(m.linen, 0.34, 0.12, 0.2, bx, y + 0.82, bz, { ry: ry + 0.4 });
      s.man(-0.7, b - 0.95, s.into, 'sit', y - 0.02);
      s.man(0.6, b - 0.95, s.into, 'sit', y - 0.02);
      s.man(0.1, b + 0.95, s.into + Math.PI, 'sit', y - 0.02);
      if (s.half > 7) s.man(3.2, b - 0.4, s.into - s.run * 1.2, 'stand');
      lantern(s, 0, b, 2.3);
      const [px, pz] = s.at(0, s.back - 0.38);
      ctx.sign(['PRZERWA 15 MINUT', 'SÓL POCZEKA'], 2.6, 0.7, px, y + 2.5, pz, s.into + Math.PI, { glow: 0.5 });
      ctx.block(x, z, 2.7, 2.7);
    },
  },
  {
    // skład drewna i cieśla
    need: 3, make: (s) => {
      const { ctx } = s, { k, m, rnd } = ctx, b = s.back - 1.6, ry = s.into + Math.PI / 2;
      for (let l = 0; l < 4; l++) for (let i = 0; i < 6 - l; i++) { const [x, z] = s.at(-1.6, b + (i - (5 - l) / 2) * 0.36); k.cyl(m.wood, 0.17, 0.17, 4.4 + rnd() * 0.4, x, s.y(-1.6, b) + 0.17 + l * 0.31, z, { seg: 10, rx: Math.PI / 2, ry }); }
      const [cx, cz] = s.at(-1.6, b); ctx.block(cx, cz, 4, 4);
      const wb = Math.max(3.4, b - 0.6), [x, z] = s.at(3.4, wb), y = s.y(3.4, wb);
      for (const a of [-0.8, 0.8]) { const [lx, lz] = s.at(3.4 + a, wb); ctx.strut(m.wood, [lx - 0.3, y, lz - 0.3], [lx + 0.3, y + 0.8, lz + 0.3], 0.08); ctx.strut(m.wood, [lx + 0.3, y, lz + 0.3], [lx - 0.3, y + 0.8, lz - 0.3], 0.08); }
      k.cyl(m.wood, 0.15, 0.15, 2.8, x, y + 0.78, z, { seg: 10, rx: Math.PI / 2, ry });
      ctx.block(x, z, 2, 2);
      s.man(3.4, wb - 1, s.into, 'pick');
      s.man(1.6, wb - 0.7, s.into + 0.6, 'kneel');
      lantern(s, 2.2, s.back - 1);
    },
  },
  {
    // rozdzielnia
    need: 0, make: (s) => {
      const { ctx } = s, { k, m } = ctx, b = s.back - 0.75;
      for (let i = 0; i < 4; i++) {
        const [x, z] = s.at(-2.6 + i * 1.3, b), y = s.y(-2.6 + i * 1.3, b);
        k.box(m.green, 1.2, 2.1, 0.7, x, y, z, { ry: s.into });
        const f = s.into + Math.PI, fx = Math.sin(f) * 0.37, fz = Math.cos(f) * 0.37, [ux, uz] = s.at(-2.6 + i * 1.3 - 0.3, b);
        k.cyl(m.white, 0.13, 0.13, 0.03, ux + fx, y + 1.6, uz + fz, { seg: 16, rx: Math.PI / 2, ry: f });
        k.ball(i % 2 ? m.bulbRed : m.bulb, 0.045, x + fx, y + 1.62, z + fz);
        k.box(m.brass, 0.05, 0.3, 0.06, x + fx, y + 0.95, z + fz, { ry: f });
      }
      const [x, z] = s.at(-0.65, b); ctx.block(x, z, Math.abs(Math.cos(s.into)) * 5.3 + 1, Math.abs(Math.sin(s.into)) * 5.3 + 1);
      const y = s.y(0, b), f = s.into + Math.PI, [sx, sz] = s.at(-0.65, s.back - 0.3);
      ctx.sign(['ROZDZIELNIA 6000 V', 'NIE DOTYKAĆ · GROZI KALECTWEM'], 3.2, 0.7, sx, y + 2.65, sz, f, { bg: '#c9a12c', fg: '#1a1610', border: '#1a1610', glow: 0.5 });
      s.man(-1.3, b - 1, s.into, 'point');
      s.man(1.8, b - 1.2, s.into - s.run * 0.8, 'stand');
      lantern(s, 0.6, b - 1.3);
    },
  },
  {
    // pompa odwadniająca
    need: 2.8, make: (s) => {
      const { ctx } = s, { k, m } = ctx, b = s.back - 1.5, [x, z] = s.at(0, b), y = s.y(0, b), ry = s.into + Math.PI / 2;
      k.box(m.concrete, 1.5, 0.3, 3, x, y - 0.05, z, { ry });
      k.cyl(m.blue, 0.45, 0.45, 1.3, x, y + 0.75, z, { seg: 20, rx: Math.PI / 2, ry });
      const [vx, vz] = s.at(1.25, b); k.cyl(m.rust, 0.62, 0.62, 0.4, vx, y + 0.75, vz, { seg: 22, rx: Math.PI / 2, ry });
      ctx.strut(m.rust, [vx, y + 1.2, vz], [vx, y + 3.4, vz], 0.24);
      const [wx, wz] = s.at(1.25, s.back - 0.2); ctx.strut(m.rust, [vx, y + 3.4, vz], [wx, y + 3.4, wz], 0.24);
      const [gx, gz] = s.at(-1.3, b); k.cyl(m.white, 0.16, 0.16, 0.05, gx, y + 1.5, gz, { seg: 16, rx: Math.PI / 2, ry: s.into });
      ctx.block(x, z, 3, 3);
      const [px, pz] = s.at(3.3, b); k.cyl(m.brine, 1.1, 1.1, 0.03, px, s.y(3.3, b) + 0.02, pz, { seg: 24 });
      s.man(-0.9, b - 1.35, s.into, 'kneel');
      s.man(-2.6, b - 0.8, s.into + s.run * 0.8, 'stand');
      stand(s, -s.half + 1.3, 3.2);
    },
  },
  {
    // kapliczka
    need: 0, make: (s) => {
      const { ctx } = s, { k, m } = ctx, b = s.back - 0.9, [x, z] = s.at(0, b), y = s.y(0, b), f = s.into + Math.PI;
      for (const [w, h, d, o] of [[3, 0.25, 1.5, 0], [2.2, 0.5, 1.1, 0.1], [1.2, 1.2, 0.8, 0.15]] as const) { const [px, pz] = s.at(0, b + o); k.box(m.white, w, h, d, px, y, pz, { ry: s.into }); }
      const [tx, tz] = s.at(0, b + 0.15); statue(ctx, tx, y + 1.2, tz, f, 0.85, true);
      for (let i = 0; i < 9; i++) { const a = -1 + i * 0.25, [cx, cz] = s.at(a, b - 0.32); k.cyl(m.linen, 0.03, 0.035, 0.14 + (i % 3) * 0.05, cx, y + (Math.abs(a) < 0.62 ? 0.57 : 0.32) + 0.02, cz, { seg: 7 }); k.ball(m.ember, 0.03, cx, y + (Math.abs(a) < 0.62 ? 0.71 : 0.46) + (i % 3) * 0.02, cz, 1.8); }
      ctx.light(...([s.at(0, b - 0.8)[0], y + 1.7, s.at(0, b - 0.8)[1]] as [number, number, number]), 0xffb060, 60, 18);
      ctx.block(x, z, 2.6, 2.6);
      s.man(-0.45, b - 2.1, s.into, 'kneel');
      if (ctx.rnd() < 0.6) s.man(1.1, b - 2.3, s.into, 'stand');
    },
  },
  {
    // kombajn w szerokiej wnęce
    need: 5.4, make: (s) => {
      const [x, z] = s.at(0, s.back - 5.2);
      roadheader(s.ctx, x, z, s.into);
      s.man(-3.4, s.back - 1.8, s.into + 0.3, 'shovel');
      s.man(3.6, s.back - 1.5, s.into - 0.2, 'pick');
      s.man(-s.half + 1.4, s.back - 4.4, s.into + s.run, 'point');
    },
  },
  {
    // gniazdo kryształów
    need: 2.6, make: (s) => {
      const { ctx } = s;
      for (const [a, d, n, h] of [[0, 0.9, 12, 3.4], [-2.9, 0.7, 8, 2.3], [2.8, 0.8, 9, 2.7]] as const) { const [x, z] = s.at(a, s.back - d); crystals(ctx, x, z, n, h); }
      const [lx, lz] = s.at(0, s.back - 2.1);
      ctx.light(lx, s.y(0, s.back - 2) + 1.1, lz, 0x9fe8dc, 80, 20);
      s.man(-1.4, s.back - 2.7, s.into + 0.3, 'kneel');
      s.man(1.2, s.back - 3, s.into - 0.2, 'stand');
    },
  },
  {
    // odstawione wózki, mechanik pod kołem
    need: 3.2, make: (s) => {
      const { ctx } = s, ry = s.into + Math.PI / 2, b = s.back - 1.4;
      for (let i = 0; i < 3; i++) { const a = -2.6 + i * 2.35, [x, z] = s.at(a, b); wagon(ctx, x, s.y(a, b) - 0.1, z, ry, i === 0); }
      const [x, z] = s.at(-0.3, b); ctx.block(x, z, Math.abs(Math.cos(s.into)) * 7 + 1.3, Math.abs(Math.sin(s.into)) * 7 + 1.3);
      s.man(0.3, b - 1.3, s.into, 'kneel');
      s.man(-2, b - 1.4, s.into + 0.6, 'stand');
      lantern(s, 0.6, b - 0.9);
    },
  },
  {
    // skład beczek i skrzyń
    need: 0, make: (s) => {
      const { ctx } = s;
      const [x, z] = s.at(-1.9, s.back - 1.4), [bx, bz] = s.at(2, s.back - 1.5);
      barrels(ctx, x, z, 6);
      boxes(ctx, bx, bz, 7, s.into);
      s.man(0.2, s.back - 1.8, s.into + s.run * 0.7, 'stand');
      lantern(s, 0, s.back - 1.6);
    },
  },
];

function build(t: Tunnel, bay: Bay, m: Mats, signs: Signs): { built: BuiltCavern; crew: Worker[] } {
  const rnd = makeRng(Math.round(bay.s * 7 + t.at * 3 + bay.side * 11) >>> 0);
  const y0 = along(t, t.y, bay.s), axis = t.at + along(t, t.off, bay.s);
  const origin = t.alongX ? { x: bay.s, y: y0, z: axis } : { x: axis, y: y0, z: bay.s };
  const ground = (u: number, v: number): number => along(t, t.y, bay.s + (t.alongX ? u : v)) - y0;
  const { ctx, built } = openSite(m, signs, rnd, 'wneka', origin, ground, null as never);
  // oś chodnika może w obrębie wnęki uciekać w bok; scena jedzie razem z nią
  const at = (a: number, b: number): [number, number] => {
    const o = along(t, t.off, bay.s + a) + t.at - axis + b * bay.side;
    return t.alongX ? [a, o] : [o, a];
  };
  const back = t.hw + bay.deep - 0.35;
  const s: Scene = {
    ctx, at, back, half: bay.len / 2,
    y: (a, b) => { const [x, z] = at(a, b); return ground(x, z); },
    into: t.alongX ? (bay.side > 0 ? 0 : Math.PI) : (bay.side * Math.PI) / 2,
    // znak obrotu, przy którym postać patrzy w stronę dodatniego `a`
    run: (t.alongX ? 1 : -1) * bay.side,
    man: (a, b, ry, act, y) => { const [x, z] = at(a, b); built.miners.push({ x, z, ry, act, y: y ?? ground(x, z) }); },
  };
  const fit = SCENES.filter((k) => bay.deep >= k.need);
  fit[Math.min(fit.length - 1, Math.floor(bay.pick * fit.length))].make(s);
  ctx.group.add(ctx.k.finish());
  ctx.group.updateMatrix();
  ctx.group.matrixAutoUpdate = false;
  const crewList: Worker[] = built.miners.map((w) => ({ x: origin.x + w.x, y: origin.y + (w.y ?? ground(w.x, w.z)), z: origin.z + w.z, ry: w.ry, act: w.act }));
  // ktoś idzie chodnikiem po przeciwnej stronie toru
  if (rnd() < 0.55) {
    const a = bay.s - 30 - rnd() * 14, b = bay.s + 26 + rnd() * 16;
    if (a > t.lo + 8 && b < t.hi - 8) crewList.push({ x: 0, y: y0, z: 0, ry: 0, act: 'walk', along: { t, a, b, lat: -bay.side * 2.7 } });
  }
  return { built, crew: crewList };
}

export interface BaySink {
  open: (key: string, built: BuiltCavern, crew: Worker[]) => void;
  close: (key: string, built: BuiltCavern) => void;
}

/** Otwiera i zamyka wnęki wokół gracza, najwyżej jedną na wywołanie (`all` = wszystkie, po teleporcie). */
export class BayStreamer {
  private readonly bays: Array<RoomSite & { built: BuiltCavern | null }> = [];

  constructor(m: Mats, signs: Signs, private readonly sink: BaySink) {
    for (const site of roomSites(m, signs)) this.bays.push({ ...site, built: null });
    mineTunnels().forEach((t, i) => {
      if (!t.live) return;
      for (const bay of t.bays) {
        const o = t.at + along(t, t.off, bay.s);
        this.bays.push({ key: `wneka-${i}-${bay.s}`, x: t.alongX ? bay.s : o, z: t.alongX ? o : bay.s, make: () => build(t, bay, m, signs), built: null });
      }
    });
  }

  update(px: number, pz: number, all: boolean): void {
    let best = -1, bd = NEAR;
    for (let i = 0; i < this.bays.length; i++) {
      const b = this.bays[i], d = Math.hypot(b.x - px, b.z - pz);
      if (b.built) {
        if (d > FAR) { this.sink.close(b.key, b.built); b.built = null; }
      } else if (d < NEAR && all) this.open(i);
      else if (d < bd) { bd = d; best = i; }
    }
    if (best >= 0) this.open(best);
  }

  private open(i: number): void {
    const b = this.bays[i];
    const { built, crew: people } = b.make();
    b.built = built;
    this.sink.open(b.key, built, people);
  }
}
