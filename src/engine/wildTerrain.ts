/**
 * wildTerrain.ts — kształt terenu północy i zachodu: wzgórza, polany pod miejsca, rzeka
 * z zalewem, niwelety dróg i mosty. Czysta matematyka, wołana z wysokości świata.
 */

import * as THREE from 'three';
import { HILL_SHOPS } from '../data/hillShops';
import { WILD_DAM, WILD_KEEP, WILD_LAKES, WILD_PONDS, WILD_STREAMS, WILD_PLACES, WILD_RIVERS, WILD_ROADS, WILD_FORESTS, type WildLake, type WildRoadKind } from '../data/wildlands';
import { STREET_HALF, villageStreetDist, VILLAGES } from '../data/villages';
import { bluffAt } from './uplands';

export type HeightFn = (x: number, z: number) => number;

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (v: number): number => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};

export function hash2(ix: number, iz: number, salt = 0): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(salt + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function noise(x: number, z: number, salt: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  return lerp(lerp(hash2(ix, iz, salt), hash2(ix + 1, iz, salt), fx), lerp(hash2(ix, iz + 1, salt), hash2(ix + 1, iz + 1, salt), fx), fz);
}

export const ROAD_HALF: Record<WildRoadKind, number> = { szosa: 3.6, polna: 2.6, kolejka: 1.5 };
const SEA_LEVEL = 6;

// ── geometria 2D ──

export function pointInPoly(x: number, z: number, poly: ReadonlyArray<readonly [number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** Odległość od brzegu wielokąta, ujemna w środku. */
export function polyDist(x: number, z: number, poly: ReadonlyArray<readonly [number, number]>): number {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j][0], az = poly[j][1];
    const dx = poly[i][0] - ax, dz = poly[i][1] - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const d = (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2;
    if (d < best) best = d;
  }
  return pointInPoly(x, z, poly) ? -Math.sqrt(best) : Math.sqrt(best);
}

const ZALEW = WILD_LAKES.find((l) => l.id === 'zalew')!;
const TURKUS = WILD_LAKES.find((l) => l.id === 'turkus')!;

// ── próbkowane łamane (drogi i rzeka) ──

export interface Line {
  id: string;
  kind: WildRoadKind;
  /** x, z co ~20 m */
  xz: Float32Array;
  /** wysokość niwelety / lustra wody w próbkach */
  y: Float32Array;
  n: number;
  step: number;
  minX: number; maxX: number; minZ: number; maxZ: number;
}

const STEP = 20;

function resample(id: string, kind: WildRoadKind, pts: ReadonlyArray<readonly [number, number]>): Line {
  const out: number[] = [pts[0][0], pts[0][1]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / STEP));
    for (let k = 1; k <= n; k++) out.push(lerp(ax, bx, k / n), lerp(az, bz, k / n));
  }
  const xz = Float32Array.from(out);
  const n = xz.length / 2;
  // łagodne łuki: kilka przejść wygładzających narożniki (końce zostają)
  for (let pass = 0; pass < 14; pass++) {
    for (let i = 1; i < n - 1; i++) {
      for (let c = 0; c < 2; c++) xz[i * 2 + c] = xz[i * 2 + c] * 0.5 + (xz[i * 2 - 2 + c] + xz[i * 2 + 2 + c]) * 0.25;
    }
  }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, xz[i * 2]);
    maxX = Math.max(maxX, xz[i * 2]);
    minZ = Math.min(minZ, xz[i * 2 + 1]);
    maxZ = Math.max(maxZ, xz[i * 2 + 1]);
  }
  return { id, kind, xz, y: new Float32Array(n), n, step: STEP, minX, maxX, minZ, maxZ };
}

export const ROAD_LINES: Line[] = WILD_ROADS.map((r) => resample(r.id, r.kind, r.pts));

/** Łamana bez zbędnych punktów: odchyłka od oryginału najwyżej `eps` m. */
export function thin(xz: ArrayLike<number>, eps = 0.25): Array<[number, number]> {
  const n = xz.length / 2;
  const out: Array<[number, number]> = [[xz[0], xz[1]]];
  const walk = (a: number, b: number): void => {
    const ax = xz[a * 2], az = xz[a * 2 + 1], dx = xz[b * 2] - ax, dz = xz[b * 2 + 1] - az;
    let far = eps, at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = xz[i * 2] - ax, pz = xz[i * 2 + 1] - az;
      const t = clamp((px * dx + pz * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const d = Math.hypot(px - dx * t, pz - dz * t);
      if (d > far) {
        far = d;
        at = i;
      }
    }
    if (at < 0) {
      out.push([xz[b * 2], xz[b * 2 + 1]]);
      return;
    }
    walk(a, at);
    walk(at, b);
  };
  walk(0, n - 1);
  return out;
}

/** Oś drogi tak, jak leży nawierzchnia (z łukami), dla ruchu i nawigacji. */
export const roadAxis = (id: string): Array<[number, number]> => thin(ROAD_LINES.find((l) => l.id === id)!.xz);
export const RIVER_LINE: Line = resample('solanka', 'polna', WILD_RIVERS[0].pts);
export const STREAM_LINES: Line[] = WILD_STREAMS.map((r) => resample(r.name, 'polna', r.pts));
export const STREAM_HALF: number[] = WILD_STREAMS.map((r) => r.width / 2);

/** Odległość od najbliższego strumienia (Infinity dalej niż `reach`). */
export function streamDistance(x: number, z: number, reach: number): number {
  let best = Infinity;
  for (const line of STREAM_LINES) {
    const d = nearLine(line, x, z, reach).d;
    if (d < best) best = d;
  }
  return best;
}

const key = (i: number, j: number): number => (i + 500) * 1000 + (j + 500);

// stawy w siatce 200 m
const pondGrid = new Map<number, number[]>();
WILD_PONDS.forEach((p, i) => {
  for (let a = Math.floor((p.x - p.r - 90) / 200); a <= Math.floor((p.x + p.r + 90) / 200); a++) {
    for (let b = Math.floor((p.z - p.r - 90) / 200); b <= Math.floor((p.z + p.r + 90) / 200); b++) {
      let c = pondGrid.get(key(a, b));
      if (!c) pondGrid.set(key(a, b), (c = []));
      c.push(i);
    }
  }
});
export const pondLevels = new Float32Array(WILD_PONDS.length);

/** Najbliższy brzeg stawu (ujemne = w wodzie) i numer stawu. */
export const pondHit = { d: Infinity, i: -1 };
export function nearPond(x: number, z: number): typeof pondHit {
  pondHit.d = Infinity;
  pondHit.i = -1;
  const c = pondGrid.get(key(Math.floor(x / 200), Math.floor(z / 200)));
  if (!c) return pondHit;
  for (const i of c) {
    const p = WILD_PONDS[i];
    if (Math.abs(x - p.x) > p.r + 80 || Math.abs(z - p.z) > p.r + 80) continue;
    const d = polyDist(x, z, p.poly);
    if (d < pondHit.d) {
      pondHit.d = d;
      pondHit.i = i;
    }
  }
  return pondHit;
}

// siatka odcinków dróg: komórka 120 m, odcinki wpisane z zapasem na skarpy
const GRID = 120;
const REACH = 100;
const roadGrid = new Map<number, number[]>();
ROAD_LINES.forEach((line, li) => {
  for (let s = 0; s < line.n - 1; s++) {
    const ax = line.xz[s * 2], az = line.xz[s * 2 + 1], bx = line.xz[s * 2 + 2], bz = line.xz[s * 2 + 3];
    for (let i = Math.floor((Math.min(ax, bx) - REACH) / GRID); i <= Math.floor((Math.max(ax, bx) + REACH) / GRID); i++) {
      for (let j = Math.floor((Math.min(az, bz) - REACH) / GRID); j <= Math.floor((Math.max(az, bz) + REACH) / GRID); j++) {
        let c = roadGrid.get(key(i, j));
        if (!c) roadGrid.set(key(i, j), (c = []));
        c.push(li, s);
      }
    }
  }
});

/** Wynik `nearLine`: odległość i wysokość w rzucie — wspólny obiekt, bez alokacji. */
const hit = { d: Infinity, y: 0, s: 0 };
export function nearLine(line: Line, x: number, z: number, reach: number): typeof hit {
  hit.d = Infinity;
  if (x < line.minX - reach || x > line.maxX + reach || z < line.minZ - reach || z > line.maxZ + reach) return hit;
  let best = Infinity;
  for (let s = 0; s < line.n - 1; s++) {
    const ax = line.xz[s * 2], az = line.xz[s * 2 + 1];
    const dx = line.xz[s * 2 + 2] - ax, dz = line.xz[s * 2 + 3] - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const d = (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2;
    if (d < best) {
      best = d;
      hit.y = line.y[s] + (line.y[s + 1] - line.y[s]) * t;
      hit.s = s + t;
    }
  }
  hit.d = Math.sqrt(best);
  return hit;
}

export function nearRoadDistance(x: number, z: number): { d: number; half: number } {
  near.d = Infinity;
  near.half = 0;
  const c = roadGrid.get(key(Math.floor(x / GRID), Math.floor(z / GRID)));
  if (!c) return near;
  for (let k = 0; k < c.length; k += 2) {
    const line = ROAD_LINES[c[k]];
    const s = c[k + 1];
    const ax = line.xz[s * 2], az = line.xz[s * 2 + 1];
    const dx = line.xz[s * 2 + 2] - ax, dz = line.xz[s * 2 + 3] - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d - ROAD_HALF[line.kind] < near.d - near.half) {
      near.d = d;
      near.half = ROAD_HALF[line.kind];
    }
  }
  return near;
}
const near = { d: Infinity, half: 0 };

// ── wzgórza, polany ──

/** 0 przy rzeczach, których nie wolno ruszać, 1 w otwartym terenie. */
function freedom(x: number, z: number): number {
  let k = 1;
  for (const [kx, kz, r] of WILD_KEEP) {
    if (Math.abs(x - kx) > r + 250 || Math.abs(z - kz) > r + 250) continue;
    k *= smooth((Math.hypot(x - kx, z - kz) - r) / 200);
  }
  for (const l of WILD_LAKES) {
    if (Math.abs(x - l.x) > l.r + 300 || Math.abs(z - l.z) > l.r + 300) continue;
    k *= smooth((Math.hypot(x - l.x, z - l.z) - l.r - 40) / 220);
  }
  return k;
}

const VILLAGE_KEEP: Array<[number, number]> = [[-5200, -2000], [2600, -10500], [-9900, -7200], [12800, -9000]];

/** Waga obszaru, który przerabiam: zachód i północ, bez lotniska, stref i drogi nadmorskiej. */
export function wildMask(x: number, z: number): number {
  const west = smooth((x + 10250) / 400) * smooth((-2850 - x) / 500) * smooth((z + 8200) / 400) * smooth((2100 - z) / 300);
  const north = smooth((x + 10300) / 400) * smooth((14800 - x) / 300) * smooth((z + 14900) / 300) * smooth((-7700 - z) / 500);
  let k = Math.max(west, north);
  if (k <= 0) return 0;
  // północno-wschodni róg należy do masywu górskiego
  const gx = Math.max(8300 - x, 0);
  const gz = Math.max(z + 8900, 0);
  if (gx < 400 && gz < 400) k *= smooth(Math.hypot(gx, gz) / 400);
  // lotnisko i okolice kształtuje osobny krajobraz
  const ax = Math.max(2000 - x, 0, x - 7000);
  const az = Math.max(-10600 - z, 0, z + 7350);
  if (ax < 400 && az < 400) k *= smooth(Math.hypot(ax, az) / 400);
  for (const [vx, vz] of VILLAGE_KEEP) k *= smooth((Math.hypot(x - vx, z - vz) - 200) / 250);
  return k;
}

const BUMPS: Array<[number, number, number, number]> = [
  [-8300, -5650, 340, 40], [4550, -12000, 190, 20], [-1200, -11560, 320, 24], [10500, -8450, 420, -5], [-2900, -2600, 420, 18],
];

function sculpt(x: number, z: number, h: number): number {
  const k = wildMask(x, z);
  if (k <= 0) return h;
  const f = k * freedom(x, z);
  if (f <= 0) return h;
  // długie grzbiety i kręte wąwozy
  const roll = (noise(x / 520, z / 520, 201) - 0.5) * 24 + (noise(x / 170, z / 170, 202) - 0.5) * 6 + smooth((noise(x / 830, z / 830, 204) - 0.5) / 0.4) * 34;
  const g = Math.abs(noise(x / 640 + 3.7, z / 640 - 1.9, 203) - 0.5);
  const gully = g < 0.045 ? -7 * smooth(1 - g / 0.045) : 0;
  let y = h + (roll + gully + bluffAt(x, z)) * f;
  for (const [bx, bz, r, amp] of BUMPS) {
    const d = Math.hypot(x - bx, z - bz);
    if (d < r) y += amp * smooth(1 - d / r) * f;
  }
  // nic nie schodzi pod poziom morza
  y = Math.max(y, Math.min(h, SEA_LEVEL + 3));
  // dolinki strumieni
  const sd = streamDistance(x, z, 46);
  if (sd < 46) y -= 2.8 * smooth(1 - sd / 46);
  return y;
}

const POLIGON = WILD_PLACES.find((p) => p.kind === 'poligon')!;

let pads: Array<{ x: number; z: number; r: number; y: number }> | null = null;

export function padHeight(id: string): number {
  const p = WILD_PLACES.find((q) => q.id === id)!;
  return pads ? pads[WILD_PLACES.indexOf(p)].y : 0;
}

function shaped(x: number, z: number, natural: HeightFn): number {
  let h = sculpt(x, z, natural(x, z));
  for (const p of pads!) {
    if (p.r <= 0 || Math.abs(x - p.x) > p.r + 160 || Math.abs(z - p.z) > p.r + 160) continue;
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r + 160) h = lerp(p.y, h, smooth((d - p.r) / 160));
  }
  return range(x, z, h);
}

/** Leje po pociskach: [x, z, promień, głębokość]. */
export const CRATERS: ReadonlyArray<readonly [number, number, number, number]> = Array.from({ length: 34 }, (_, i) => {
  const a = i * 2.39996;
  const d = 90 + 480 * Math.sqrt(hash2(i, 401));
  return [POLIGON.x + Math.cos(a) * d, POLIGON.z + Math.sin(a) * d * 0.75, 22 + hash2(i, 402) * 26, 2.4 + hash2(i, 403) * 3] as const;
});

/** Poligon: piaszczyste wydmy i leje (płaskie zostaje tylko stanowisko pośrodku). */
function range(x: number, z: number, h: number): number {
  const dx = x - POLIGON.x;
  const dz = z - POLIGON.z;
  if (Math.abs(dx) > 800 || Math.abs(dz) > 700) return h;
  const k = smooth((780 - Math.hypot(dx, dz)) / 250) * smooth((Math.hypot(dx, dz) - 38) / 45);
  if (k <= 0) return h;
  const ridge = 1 - Math.abs(noise(x / 120 + dz / 900, z / 55, 404) * 2 - 1);
  let y = h + (ridge * ridge * 8 - 2.4) * k;
  for (const [cx, cz, r, depth] of CRATERS) {
    if (Math.abs(x - cx) > r * 1.5 || Math.abs(z - cz) > r * 1.5) continue;
    const d = Math.hypot(x - cx, z - cz) / r;
    if (d < 1) y -= depth * (1 - d * d) * k;
    else if (d < 1.5) y += depth * 0.3 * Math.sin((d - 1) * 2 * Math.PI) * k;
  }
  return y;
}

// ── rzeka i niwelety ──

export let damLevel = 0;
let ready = false;

export interface Bridge { road: number; s0: number; half: number }
export const BRIDGES: Bridge[] = [];

function prepare(natural: HeightFn): void {
  // wyrównania pod miejsca (zalew i rzeka mają własny kształt)
  pads = WILD_PLACES.map((p) => ({
    x: p.x,
    z: p.z,
    r: p.kind === 'zalew' ? 0 : p.kind === 'poligon' ? 40 : p.r * 0.9,
    y: Math.max(SEA_LEVEL + 3, natural(p.x, p.z) - 1, sculpt(p.x, p.z, natural(p.x, p.z))),
  }));

  // rzeka: lustro tylko opada
  const R = RIVER_LINE;
  let level = Infinity;
  let damIndex = 0;
  for (let i = 0; i < R.n; i++) {
    level = Math.min(level, shaped(R.xz[i * 2], R.xz[i * 2 + 1], natural) - 2.4);
    R.y[i] = Math.max(SEA_LEVEL + 0.05, level);
    if (R.xz[i * 2] >= WILD_DAM.x) damIndex = i;
  }
  damLevel = R.y[damIndex];
  for (let i = 0; i < R.n; i++) {
    const x = R.xz[i * 2];
    if (x >= WILD_DAM.x && x < -3900) R.y[i] = damLevel;
    else if (x < WILD_DAM.x) R.y[i] = Math.max(SEA_LEVEL + 0.05, Math.min(R.y[i], damLevel - 4.5));
  }

  WILD_PONDS.forEach((p, i) => {
    pondLevels[i] = Math.max(SEA_LEVEL + 0.4, shaped(p.x, p.z, natural) - 1.2);
  });

  // niwelety
  const floor = new Float32Array(4096);
  // skrzyżowania są płaskie: jezdnie leżą na sobie tylko wtedy, gdy mają wspólny poziom
  const joints: Array<{ x: number; z: number; y: number }> = [];
  ROAD_LINES.forEach((line, li) => {
    for (const end of [0, line.n - 1]) {
      const x = line.xz[end * 2], z = line.xz[end * 2 + 1];
      if (joints.some((q) => Math.hypot(q.x - x, q.z - z) < 60)) continue;
      if (!ROAD_LINES.some((o, oi) => oi !== li && nearLine(o, x, z, 30).d < 25)) continue;
      const r = nearLine(R, x, z, 80);
      joints.push({ x, z, y: Math.max(shaped(x, z, natural), r.d < 70 ? r.y + 3.2 : -Infinity) });
    }
  });
  const pinned = new Uint8Array(4096);
  ROAD_LINES.forEach((line, li) => {
    const n = line.n;
    const y = line.y;
    for (let i = 0; i < n; i++) y[i] = shaped(line.xz[i * 2], line.xz[i * 2 + 1], natural);
    // końce leżące na wcześniejszej drodze biorą jej wysokość
    for (const end of [0, n - 1]) {
      for (let o = 0; o < li; o++) {
        const h = nearLine(ROAD_LINES[o], line.xz[end * 2], line.xz[end * 2 + 1], 30);
        if (h.d < 25) {
          y[end] = h.y;
          break;
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const r = nearLine(R, line.xz[i * 2], line.xz[i * 2 + 1], 80);
      floor[i] = r.d < 70 ? r.y + (line.id === 'zaporowa' ? 1.6 : 3.2) : -Infinity;
      if (y[i] < floor[i]) y[i] = floor[i];
    }
    for (let i = 0; i < n; i++) {
      const x = line.xz[i * 2], z = line.xz[i * 2 + 1];
      const q = joints.find((o) => Math.hypot(o.x - x, o.z - z) < 46);
      pinned[i] = q ? 1 : 0;
      if (q) y[i] = q.y;
    }
    for (let pass = 0; pass < 60; pass++) {
      for (let i = 1; i < n - 1; i++) if (!pinned[i]) y[i] = Math.max(floor[i], (y[i - 1] + y[i] * 2 + y[i + 1]) / 4);
    }
    const g = (line.kind === 'kolejka' ? 0.05 : 0.12) * STEP;
    // nadmiar spadku rozkłada się na sąsiednie odcinki, skrzyżowania i końce stoją w miejscu
    for (let pass = 0; pass < 300; pass++) {
      let worst = 0;
      for (let i = 1; i < n; i++) {
        const over = Math.abs(y[i] - y[i - 1]) - g;
        const a = pinned[i - 1] || i === 1, b = pinned[i] || i === n - 1;
        if (over <= 0.01 || (a && b)) continue;
        worst = Math.max(worst, over);
        const s = y[i] > y[i - 1] ? over : -over;
        const k = a ? 0 : b ? 1 : 0.5;
        y[i - 1] += s * k;
        y[i] -= s * (1 - k);
      }
      if (worst === 0) break;
    }
    for (let i = 1; i < n - 1; i++) if (!pinned[i] && y[i] < floor[i]) y[i] = floor[i];
  });

  // mosty: przecięcia z rzeką (poza zaporą)
  BRIDGES.length = 0;
  ROAD_LINES.forEach((line, li) => {
    if (line.id === 'zaporowa') return;
    let inRun = false;
    let from = 0;
    for (let i = 0; i < line.n; i++) {
      const d = nearLine(R, line.xz[i * 2], line.xz[i * 2 + 1], 60).d;
      if (d < 46 && !inRun) {
        inRun = true;
        from = i;
      } else if (d >= 46 && inRun) {
        inRun = false;
        BRIDGES.push({ road: li, s0: (from + i - 1) / 2, half: ((i - from) / 2 + 1.4) * STEP });
      }
    }
  });
  ready = true;
}

/** Wysokość terenu po wszystkich przeróbkach (bez mostów). */
export function wildHeight(x: number, z: number, natural: HeightFn): number {
  if (!ready) prepare(natural);
  const west = x > -11200 && x < -2450 && z > -8400 && z < 2500;
  const north = z < -7200 && x > -10700;
  const cell = roadGrid.get(key(Math.floor(x / GRID), Math.floor(z / GRID)));
  if (!west && !north && !cell) return natural(x, z);

  let h = shaped(x, z, natural);

  // rzeka i zalew
  let riverD = Infinity;
  const R = RIVER_LINE;
  if (x > R.minX - 220 && x < R.maxX + 220 && z > R.minZ - 220 && z < R.maxZ + 220) {
    const r = nearLine(R, x, z, 220);
    riverD = r.d;
    if (r.d < 200) {
      const L = r.y;
      const outer = 40 + Math.min(130, Math.max(4, h - L) * 4);
      if (r.d < 22) h = L - 1.8;
      else if (r.d < 34) h = lerp(L - 1.8, L + 0.8, (r.d - 22) / 12);
      else if (r.d < outer) h = lerp(L + 0.8, h, smooth((r.d - 34) / (outer - 34)));
    }
    if (x > WILD_DAM.x && x < -3650 && z > -2900 && z < -2230) {
      const sd = polyDist(x, z, ZALEW.poly);
      if (sd < 0) h = damLevel - 3;
      else if (sd < 25) h = lerp(damLevel - 3, damLevel + 0.8, sd / 25);
      else if (sd < 100) h = lerp(damLevel + 0.8, h, smooth((sd - 25) / 75));
      riverD = Math.min(riverD, Math.max(0, sd));
    }
  }

  // stawy
  const pond = nearPond(x, z);
  if (pond.d < 70) {
    const L = pondLevels[pond.i];
    if (pond.d < 0) h = L - 0.6 - Math.min(1.6, -pond.d * 0.12);
    else if (pond.d < 14) h = lerp(L - 0.6, L + 0.7, pond.d / 14);
    else h = lerp(L + 0.7, h, smooth((pond.d - 14) / 56));
  }

  // wyrobisko
  if (Math.abs(x - TURKUS.x) < 260 && Math.abs(z - TURKUS.z) < 220) {
    const sd = polyDist(x, z, TURKUS.poly);
    if (sd < 30) h = padHeight('kamieniolom') - 15 * smooth((30 - sd) / 60);
  }

  // drogi
  if (cell) {
    let wsum = 0;
    let ysum = 0;
    let dmin = Infinity;
    let dam = false;
    for (let k = 0; k < cell.length; k += 2) {
      const line = ROAD_LINES[cell[k]];
      const s = cell[k + 1];
      const ax = line.xz[s * 2], az = line.xz[s * 2 + 1];
      const dx = line.xz[s * 2 + 2] - ax, dz = line.xz[s * 2 + 3] - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d >= REACH) continue;
      const w = 1 / (d * d * d * d + 4);
      wsum += w;
      ysum += w * (line.y[s] + (line.y[s + 1] - line.y[s]) * t);
      if (d < dmin) dmin = d;
      if (line.id === 'zaporowa' && d < 45) dam = true;
    }
    if (wsum > 0) {
      const y = ysum / wsum;
      const flat = 19;
      const outer = Math.min(REACH - 2, flat + 26 + Math.abs(h - y) * 4);
      let b = 1 - smooth((dmin - flat) / (outer - flat));
      if (!dam) b *= smooth((riverD - 32) / 16);
      // od strony dolnej wody zapora kończy się ścianą, nie nasypem
      else if (x < WILD_DAM.x - 22) b *= smooth((riverD - 32) / 16);
      if (b > 0) h = lerp(h, y, b);
    }
  }
  return h;
}

/** Pokład mostu pod punktem albo null. */
export function wildDeck(x: number, z: number, ground = -Infinity): number | null {
  if (!ready || z < -3600 || z > -2000 || x < -10500 || x > -2600) return null;
  for (const b of BRIDGES) {
    const line = ROAD_LINES[b.road];
    const i = Math.round(b.s0);
    if (Math.abs(x - line.xz[i * 2]) > b.half + 50 || Math.abs(z - line.xz[i * 2 + 1]) > b.half + 50) continue;
    const h = nearLine(line, x, z, 10);
    if (h.d > ROAD_HALF[line.kind] + 0.9) continue;
    const over = Math.abs(h.s - b.s0) * STEP - b.half;
    if (over <= 0) return h.y + 0.12;
    // za pokładem najazd schodzi do gruntu, bez progu
    if (over < 40 && ground > -Infinity && ground < h.y + 0.12) return lerp(h.y + 0.12, ground, smooth(over / 40));
  }
  return null;
}

/** Czy zwykły las i drobnica świata mają omijać to miejsce. */
export function wildReserved(x: number, z: number, r: number): boolean {
  for (const s of HILL_SHOPS) if ((x - s.x) ** 2 + (z - s.z) ** 2 < (32 + r) ** 2) return true;
  const road = nearRoadDistance(x, z);
  if (road.d < road.half + 4 + r) return true;
  // końce wiejskich ulic wychodzą poza polanę wsi
  for (const v of VILLAGES) if (Math.abs(x - v.x) < 160 && Math.abs(z - v.z) < 160 && villageStreetDist(v, x - v.x, z - v.z) < STREET_HALF + 2 + r) return true;
  if (nearPond(x, z).d < 9 + r) return true;
  if (streamDistance(x, z, 30) < 8 + r) return true;
  for (const p of WILD_PLACES) {
    const k = p.kind === 'poligon' ? 45 : p.r * 0.85;
    if (Math.abs(x - p.x) < k + r && Math.abs(z - p.z) < k + r && (x - p.x) ** 2 + (z - p.z) ** 2 < (k + r) ** 2) return true;
  }
  if (x > RIVER_LINE.minX - 60 && x < RIVER_LINE.maxX + 60 && z > RIVER_LINE.minZ - 60 && z < RIVER_LINE.maxZ + 60) {
    if (nearLine(RIVER_LINE, x, z, 60).d < 38 + r) return true;
    if (polyDist(x, z, ZALEW.poly) < 25 + r) return true;
  }
  return false;
}

export function inWildForest(x: number, z: number): boolean {
  return WILD_FORESTS.some((f) => pointInPoly(x, z, f.poly));
}

/** Wrzosowiska, mokradła, piargi: [x, z, promień, kolor, siła]. */
const GROUND_PATCHES: Array<[number, number, number, number, number]> = [
  [10500, -8450, 620, 0x7d5a72, 0.75], [-6100, -500, 420, 0x8c8a48, 0.6], [-7600, -11400, 520, 0x4f6b3c, 0.7], [-8600, -9500, 500, 0x3f4f38, 0.8],
  [-5200, -12950, 320, 0x8a6a78, 0.7], [-4600, -5760, 290, 0xd9d4c2, 0.95], [-10150, -3200, 300, 0x8f8a68, 0.5], [-3000, -7600, 600, 0x7d5a72, 0.55],
  [3300, -13300, 800, 0x8a7d4a, 0.5], [3200, -14000, 520, 0xb29a5e, 0.75], [-7200, -3600, 260, 0x5f6e36, 0.8], [-2600, -12900, 500, 0x6b7f40, 0.5],
];

/** Gdzie ziemię porasta wrzos: 0..1, z tych samych plam co kolor gruntu. */
export function heathAt(x: number, z: number): number {
  for (const i of [0, 4, 7]) {
    const [px, pz, r] = GROUND_PATCHES[i];
    if (Math.abs(x - px) > r * 1.3 || Math.abs(z - pz) > r * 1.3) continue;
    const d = Math.hypot(x - px, z - pz) / r + (noise(x / 90, z / 90, 208) - 0.5) * 0.5;
    if (d < 1) return smooth((1 - d) * 3) * (0.55 + noise(x / 37, z / 37, 207) * 0.45);
  }
  return 0;
}

const tint = new THREE.Color();

/** Kolor podłoża: ściółka, wrzos, mokradła, pobocza i brzegi. */
export function wildColor(x: number, z: number, c: THREE.Color): void {
  const west = x > -11000 && x < -2450 && z > -8400 && z < 2500;
  if (!west && z > -7200) return;
  const n = noise(x / 37, z / 37, 207);
  for (const [px, pz, r, hex, k] of GROUND_PATCHES) {
    if (Math.abs(x - px) > r * 1.3 || Math.abs(z - pz) > r * 1.3) continue;
    const d = Math.hypot(x - px, z - pz) / r + (noise(x / 90, z / 90, 208) - 0.5) * 0.5;
    if (d < 1) c.lerp(tint.set(hex), k * smooth((1 - d) * 3) * (0.55 + n * 0.45));
  }
  if (inWildForest(x, z)) c.lerp(tint.set(n > 0.6 ? 0x4a3f28 : 0x2c3a22), 0.6);
  const sd = streamDistance(x, z, 40);
  if (sd < 40) c.lerp(tint.set(sd < 8 ? 0x55513a : 0x57662f), smooth((40 - sd) / 26));
  const pond = nearPond(x, z).d;
  if (pond < 26) c.lerp(tint.set(pond < 5 ? 0x6a6144 : 0x5c6836), smooth((26 - pond) / 18));
  const road = nearRoadDistance(x, z);
  if (road.d < road.half + 14) c.lerp(tint.set(0x8a7f5e), 0.55 * smooth((road.half + 14 - road.d) / 11));
  if (x > RIVER_LINE.minX - 60 && x < RIVER_LINE.maxX + 60 && z > RIVER_LINE.minZ - 60 && z < RIVER_LINE.maxZ + 60) {
    const d = nearLine(RIVER_LINE, x, z, 60).d;
    if (d < 52) c.lerp(tint.set(d < 30 ? 0x5d573f : 0x58672f), smooth((52 - d) / 20));
  }
}

export function lakeLevelOf(l: WildLake, fallback: number): number {
  if (l.id === 'zalew') return damLevel;
  if (l.id === 'turkus') return padHeight('kamieniolom') - 7;
  return fallback;
}

/** Wysokość trójkąta siatki terenu (20 m) pod punktem — do wstęg leżących dokładnie na niej. */
export function meshHeight(x: number, z: number, height: HeightFn): number {
  const i = Math.floor(x / 20) * 20;
  const j = Math.floor(z / 20) * 20;
  const u = (x - i) / 20;
  const v = (z - j) / 20;
  if (u + v <= 1) {
    const a = height(i, j);
    return a + (height(i + 20, j) - a) * u + (height(i, j + 20) - a) * v;
  }
  const e = height(i + 20, j + 20);
  return e + (height(i, j + 20) - e) * (1 - u) + (height(i + 20, j) - e) * (1 - v);
}
