/**
 * massifTerrain.ts — kształt masywu Śpiącego Górnika: szczyty, granie, rycerska grań ze ścianą
 * północną, dolina z dwoma kotłami, potoki, drogi i szlaki. Czysta matematyka (bez THREE).
 *
 * Bryła góry jest liczona raz na siatce 8 m (kafle 512 m, leniwie) i czytana tymi samymi
 * trójkątami, z których powstaje siatka — fizyka i grafika są zgodne. Drogi, szlaki i polany
 * wchodzą w wierzchołki siatki (`surfaceVertex`), a wstęgi nawierzchni leżą na niej (`massifHeight`).
 */

import { MASSIF_LAKES, MASSIF_RECT, MASSIF_ROADS, MASSIF_TRAILS, type MassifLake } from '../data/massif';
import { ROAD_LINES as WILD_LINES } from './wildTerrain';

const R = MASSIF_RECT;

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (v: number): number => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};

export function hash2(ix: number, iz: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Szum wartościowy −1…1. */
export function noise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

/** Wysokość świata pod masywem (wzgórza i doliny) — podaje ją CapitalWorldBuilder. */
let baseFn: (x: number, z: number) => number = () => 30;
export function setMassifBase(fn: (x: number, z: number) => number): void {
  baseFn = fn;
}

export function inMassif(x: number, z: number): boolean {
  return x >= R.x0 && x <= R.x1 && z >= R.z0 && z <= R.z1;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Geometria 2D
// ─────────────────────────────────────────────────────────────────────────────

export function polyDist(x: number, z: number, poly: ReadonlyArray<readonly [number, number]>): number {
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j][0], az = poly[j][1], bx = poly[i][0], bz = poly[i][1];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const d = (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2;
    if (d < best) best = d;
    if (az > z !== bz > z && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
  }
  return inside ? -Math.sqrt(best) : Math.sqrt(best);
}

/** Interpolacja po tabeli [t, wartość] (t rosnące). */
function table(t: number, keys: ReadonlyArray<readonly [number, number]>): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [a, va] = keys[i - 1];
      const [b, vb] = keys[i];
      return va + (vb - va) * ((t - a) / (b - a));
    }
  }
  return keys[keys.length - 1][1];
}

// ─────────────────────────────────────────────────────────────────────────────
//  Bryła góry
// ─────────────────────────────────────────────────────────────────────────────

/** Wierzchołki poboczne: x, z, wysokość, promień stopy. */
const CONES: ReadonlyArray<readonly [number, number, number, number]> = [
  [11100, -11950, 1620, 1150], [12600, -11900, 1540, 1000], [10750, -11250, 1460, 1250], [12850, -11150, 1340, 1050],
  [12900, -13850, 1260, 1150], [13800, -10750, 1190, 1150], [9550, -12150, 1080, 1250], [14500, -12900, 1120, 1100],
  [9500, -13900, 930, 1150], [11200, -14150, 820, 1000], [14300, -14300, 960, 900], [9000, -10900, 420, 700],
];

/** Granie: ax, az, ah, bx, bz, bh, siodło (o ile niżej w środku), półszerokość u stóp. */
const RIDGES: ReadonlyArray<readonly [number, number, number, number, number, number, number, number]> = [
  [11250, -12470, 1720, 11100, -11950, 1620, 60, 850], [11100, -11950, 1620, 10750, -11250, 1460, 190, 800],
  [10750, -11250, 1460, 10350, -10750, 800, 0, 650], [11100, -11950, 1620, 10250, -12350, 1000, 80, 800],
  [10250, -12350, 1000, 9550, -12150, 1080, 130, 750], [12640, -12480, 1680, 12600, -11900, 1540, 90, 750],
  [12600, -11900, 1540, 12850, -11150, 1340, 140, 700], [12850, -11150, 1340, 13800, -10750, 1190, 210, 700],
  [12720, -12520, 1600, 13700, -12850, 1150, 150, 850], [13700, -12850, 1150, 14500, -12900, 1120, 120, 800],
  [13700, -12850, 1150, 12900, -13850, 1260, 160, 800], [9550, -12150, 1080, 9500, -13900, 930, 220, 800],
];

/** Sylwetka śpiącego rycerza: [x, wysokość grani] — hełm, czoło, brew, nos, usta, broda, szyja, pierś. */
export const KNIGHT: ReadonlyArray<readonly [number, number]> = [
  // ciemię, czoło
  [10900, 1000], [11080, 1330], [11220, 1620], [11330, 1800], [11430, 1845], [11530, 1830],
  // oczodół
  [11610, 1745], [11660, 1735],
  // nos z krzyżem
  [11715, 1800], [11776, 1996], [11792, 2000], [11808, 2000], [11850, 1930],
  // wargi i broda
  [11920, 1665], [11975, 1770], [12010, 1670], [12080, 1815], [12130, 1790],
  // szyja, szeroka pierś, nogi
  [12230, 1470], [12300, 1560], [12400, 1850], [12500, 1925], [12640, 1900], [12750, 1760], [12880, 1420], [13050, 1000],
];

/** Obwiednia stoków: ząbki profilu widać tylko na samej grani, niżej zbocza są gładsze. */
const FLANK: ReadonlyArray<readonly [number, number]> = [
  [10900, 900], [11000, 1150], [11150, 1520], [11240, 1720], [11340, 1780], [11420, 1905], [11500, 1930], [11570, 1915], [11640, 1822],
  [11690, 1862], [11745, 1945], [11776, 1996], [11792, 2000], [11808, 2000], [11840, 1945], [11890, 1832], [11945, 1900], [12010, 1915],
  [12070, 1850], [12150, 1738], [12240, 1860], [12320, 1940], [12420, 1950], [12500, 1885], [12600, 1745], [12720, 1600], [12850, 1350], [13050, 900],
];

export const crestZ = (x: number): number => -12500 + 30 * Math.sin((x - 11800) / 185) * smooth((Math.abs(x - 11800) - 40) / 160);

/** Środkowa grań z pionową ścianą północną. */
function knight(x: number, z: number): number {
  if (x < 10900 || x > 13050 || z < -13700 || z > -11500) return 0;
  const near = smooth((Math.abs(x - 11800) - 10) / 40);
  const jag = near * (noise(x / 27, 3.7) * 9 + noise(x / 11, 9.1) * 4);
  const top = lerp(table(x, KNIGHT), table(x, FLANK), smooth((Math.abs(z - crestZ(x)) - 30) / 210)) + jag;
  const s = z - crestZ(x);
  if (s >= 0) {
    // południe: skalny próg pod granią, niżej płytsze zbocze
    const a = Math.max(0, s - 7);
    const rib = noise(x / 55 + 4, z / 130) * 34 + noise(x / 21, z / 45) * 11;
    return top - Math.min(a * 1.25, 120) - Math.max(0, a - 96) * 0.78 + rib * smooth((s - 14) / 80);
  }
  const n = -s;
  // północ: urwisko kilkaset metrów, potem piargi
  const depth = 440 + noise(x / 140, 1.3) * 60;
  const pillars = noise(x / 34, z / 260) * 13 + noise(x / 13, z / 90) * 5;
  const a = Math.max(0, n - 7 + pillars * smooth((n - 6) / 20));
  return top - Math.min(a * 5.5, depth) - Math.max(0, a - depth / 5.5) * 0.62;
}

/** Oś i dno doliny polodowcowej: od przedgórza po kocioł pod ścianą. */
export const VALLEY_X = 11830;
const VALLEY: ReadonlyArray<readonly [number, number]> = [
  [-12250, 1520], [-12060, 1400], [-11870, 1392], [-11750, 1230], [-11600, 1070], [-11150, 1045], [-11050, 990], [-10800, 840],
  [-10400, 520], [-10000, 260], [-9650, 110], [-9300, 45],
];

function smax(a: number, b: number, k: number): number {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

/** Bryła bez potoków, jezior i dróg (metry n.p.m.; 0 = góry tu nie ma). */
function body(x: number, z: number): number {
  // łagodne przedgórze
  const inX = smooth((x - 8450) / 1700);
  const inZ = smooth((-9350 - z) / 1900) * (1 - 0.6 * smooth((-13700 - z) / 1100));
  let m = 470 * inX * inZ + noise(x / 620, z / 620) * 70 * inX * inZ;

  // promieniste żebra i żleby: przesunięcie punktu zależne od szumu
  const wx = x + noise(x / 290, z / 290) * 90 + noise(x / 97 + 5, z / 97) * 30;
  const wz = z + noise(x / 290 + 8, z / 290) * 90 + noise(x / 97, z / 97 + 3) * 30;

  for (let i = 0; i < CONES.length; i++) {
    const c = CONES[i];
    const dx = wx - c[0], dz = wz - c[1];
    const rr = c[3] * 1.2;
    if (dx > rr || dx < -rr || dz > rr || dz < -rr) continue;
    const r = Math.hypot(x - c[0], z - c[1]);
    const th = Math.atan2(dz, dx);
    const rib = 1 + 0.2 * Math.sin(th * 7 + c[0] + noise(x / 210, z / 210) * 2) * smooth((r - 20) / 150);
    const k = 1 - Math.hypot(dx, dz) * rib / c[3];
    let h = k > 0 ? c[2] * Math.pow(k, 1.35) : 0;
    // prawdziwy wierzchołek dokładnie w punkcie z danych
    const peak = c[2] - r * 0.95;
    h = lerp(h, peak, 1 - smooth((r - 30) / 140));
    if (h > 0) m = smax(m, h, 55);
  }

  for (let i = 0; i < RIDGES.length; i++) {
    const g = RIDGES[i];
    const vx = g[3] - g[0], vz = g[4] - g[1];
    const t = clamp(((wx - g[0]) * vx + (wz - g[1]) * vz) / (vx * vx + vz * vz), 0, 1);
    const d = Math.hypot(wx - g[0] - vx * t, wz - g[1] - vz * t);
    if (d >= g[7]) continue;
    const crest = g[2] + (g[5] - g[2]) * t - g[6] * Math.sin(Math.PI * t) + noise(wx / 75, wz / 75) * 20;
    const h = crest * Math.pow(1 - d / g[7], 1.3);
    if (h > 0) m = smax(m, h, 45);
  }

  const k = knight(x, z);
  if (k > 0) m = Math.max(m, k);

  // dolina polodowcowa w kształcie U
  if (x > 10800 && x < 12900 && z > -12250 && z < -9300) {
    const floor = table(z, VALLEY);
    const d = Math.max(0, Math.abs(x - VALLEY_X - noise(z / 330, 7) * 40) - 235);
    const w = smooth((z + 12230) / 170) * smooth((-9300 - z) / 250);
    const rough = noise(x / 90, z / 90) * 14 * smooth(d / 60);
    const c = clamp(m, floor - d * 0.62 + rough, floor + d * 0.95 + d * d * 0.0007 + rough);
    m = lerp(m, c, w);
  }

  // chropowatość skał i poziome ławice
  if (m > 120) {
    const rocky = smooth((m - 250) / 500);
    let crag = (noise(x / 210, z / 210) * 30 + noise(x / 71 + 9, z / 71) * 13 + noise(x / 27, z / 27 + 5) * 5) * rocky;
    // przy wierzchołkach z kolejką i drogą teren jest spokojniejszy
    const calm = smooth((Math.hypot(x - 11800, z - crestZ(x)) - 25) / 90);
    crag *= calm;
    m += crag;
    const ledge = smooth((noise(x / 130 + 3, z / 130) + 0.35) / 0.7);
    m -= Math.sin((m + (x * 0.83 + z * 0.57) * 0.34 + noise(x / 160, z / 160) * 55) * (Math.PI * 2 / 52)) * 4.2 * rocky * calm * ledge;
  }
  return m;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Potoki
// ─────────────────────────────────────────────────────────────────────────────

export interface MassifStream {
  /** x, z co 6 m, od góry w dół */
  xz: Float32Array;
  /** wysokość dna (tylko maleje) */
  floor: Float32Array;
  n: number;
  half: number;
  minX: number; maxX: number; minZ: number; maxZ: number;
}

const STREAM_DEFS: ReadonlyArray<{ half: number; pts: Array<[number, number]> }> = [
  // z Czarnego Kagańca progiem do Zielonego Oka
  { half: 2.2, pts: [[11870, -11885], [11885, -11820], [11862, -11740], [11890, -11660], [11865, -11590], [11850, -11545]] },
  // odpływ doliną na przedgórze, do stawu
  { half: 2.4, pts: [[11800, -11160], [11755, -11040], [11790, -10880], [11930, -10780], [11990, -10600], [11930, -10420], [12000, -10250], [11920, -10060], [11960, -9850], [12090, -9720], [12050, -9480]] },
  { half: 1.8, pts: [[13170, -11150], [13320, -10900], [13520, -10650], [13440, -10350], [13470, -10050], [13320, -9800], [13280, -9500]] },
  { half: 1.8, pts: [[10650, -11550], [10350, -11250], [10050, -11050], [9650, -10950], [9350, -10700], [9000, -10500]] },
  { half: 1.8, pts: [[11650, -12950], [11500, -13300], [11750, -13700], [11600, -14050], [11850, -14500]] },
];

/** Stawy, w których kończą się potoki: [x, z, promień]. */
export const MASSIF_TARNS: ReadonlyArray<readonly [number, number, number]> = [
  [12050, -9440, 45], [13275, -9450, 40], [8950, -10490, 45], [11860, -14540, 40],
];

export const STREAMS: MassifStream[] = [];
const BANK = 22;

function sampleStreams(): void {
  for (const def of STREAM_DEFS) {
    const out: number[] = [];
    for (let i = 1; i < def.pts.length; i++) {
      const [ax, az] = def.pts[i - 1];
      const [bx, bz] = def.pts[i];
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 6));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push(lerp(ax, bx, k / n), lerp(az, bz, k / n));
    }
    const xz = Float32Array.from(out);
    const n = xz.length / 2;
    for (let pass = 0; pass < 20; pass++) {
      for (let i = 1; i < n - 1; i++) {
        for (let c = 0; c < 2; c++) xz[i * 2 + c] = xz[i * 2 + c] * 0.5 + (xz[i * 2 - 2 + c] + xz[i * 2 + 2 + c]) * 0.25;
      }
    }
    const floor = new Float32Array(n);
    let low = Infinity;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = xz[i * 2], z = xz[i * 2 + 1];
      const h = Math.max(baseFn(x, z), body(x, z));
      low = Math.min(low, h - 3.2);
      floor[i] = low;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    STREAMS.push({ xz, floor, n, half: def.half, minX, maxX, minZ, maxZ });
  }
}

export const streamHit = { d: Infinity, floor: 0, half: 0 };

export function queryStream(x: number, z: number, reach = BANK): boolean {
  streamHit.d = Infinity;
  for (const s of STREAMS) {
    if (x < s.minX - reach || x > s.maxX + reach || z < s.minZ - reach || z > s.maxZ + reach) continue;
    for (let i = 0; i < s.n - 1; i++) {
      const ax = s.xz[i * 2], az = s.xz[i * 2 + 1];
      if (Math.abs(x - ax) > reach + 8 || Math.abs(z - az) > reach + 8) continue;
      const dx = s.xz[i * 2 + 2] - ax, dz = s.xz[i * 2 + 3] - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < streamHit.d) {
        streamHit.d = d;
        streamHit.floor = lerp(s.floor[i], s.floor[i + 1], t);
        streamHit.half = s.half;
      }
    }
  }
  return streamHit.d < reach;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Jeziora
// ─────────────────────────────────────────────────────────────────────────────

const LAKE_BOXES = MASSIF_LAKES.map((l) => {
  const xs = l.poly.map((p) => p[0]);
  const zs = l.poly.map((p) => p[1]);
  return [Math.min(...xs) - 260, Math.max(...xs) + 260, Math.min(...zs) - 260, Math.max(...zs) + 260] as const;
});

function lakes(x: number, z: number, h: number): number {
  for (let i = 0; i < MASSIF_LAKES.length; i++) {
    const b = LAKE_BOXES[i];
    if (x < b[0] || x > b[1] || z < b[2] || z > b[3]) continue;
    const l = MASSIF_LAKES[i];
    const d = polyDist(x, z, l.poly);
    if (d < 0) h = l.y - Math.min(17, 0.4 - d * 0.17);
    else {
      const shore = l.y - 0.4 + Math.min(d, 16) * 0.08 + Math.max(0, d - 16) * 0.02;
      const e = Math.max(0, d - 16);
      h = clamp(h, shore - e * 0.85, shore + e * 1.5 + e * e * 0.002);
    }
  }
  for (let i = 0; i < MASSIF_TARNS.length; i++) {
    const [tx, tz, r] = MASSIF_TARNS[i];
    if (Math.abs(x - tx) > r + 60 || Math.abs(z - tz) > r + 60) continue;
    const d = Math.hypot(x - tx, z - tz) - r;
    const y = tarnLevel(i);
    if (d < 0) h = y - Math.min(3, 0.3 - d * 0.1);
    else {
      const e = Math.max(0, d - 8);
      h = clamp(h, y + 0.4 - e * 0.7, y + 0.4 + e * 1.1);
    }
  }
  return h;
}

const tarnY: number[] = [];
export function tarnLevel(i: number): number {
  return (tarnY[i] ??= Math.max(baseFn(MASSIF_TARNS[i][0], MASSIF_TARNS[i][1]), body(MASSIF_TARNS[i][0], MASSIF_TARNS[i][1])) - 2);
}

/** Jezioro, w którego niecce (z zapasem) leży punkt. */
export function lakeAt(x: number, z: number, pad = 0): MassifLake | null {
  for (let i = 0; i < MASSIF_LAKES.length; i++) {
    const b = LAKE_BOXES[i];
    if (x < b[0] || x > b[1] || z < b[2] || z > b[3]) continue;
    if (polyDist(x, z, MASSIF_LAKES[i].poly) < pad) return MASSIF_LAKES[i];
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Siatka 8 m
// ─────────────────────────────────────────────────────────────────────────────

export const CELL = 8;
export const TILE = 64;
export const TILE_M = CELL * TILE;
const tiles = new Map<number, Float32Array>();
let ready = false;

/** Punkt siatki (i, j liczone od rogu MASSIF_RECT): góra, potoki, jeziora i styk ze światem. */
function gridPoint(x: number, z: number): number {
  const base = baseFn(x, z);
  let m = body(x, z);
  // oś pasa lotniska: w pasie z −10100…−9100 na zachód od x 10500 zostaje nisko
  const strip = smooth(Math.max((x - 10500) / 600, (-10100 - z) / 450));
  // styk z resztą świata (północ i wschód to krawędź mapy)
  const edge = Math.min(smooth((x - R.x0) / 320), smooth((R.z1 - z) / 300), 0.35 + 0.65 * smooth((R.x1 - x) / 400), 0.35 + 0.65 * smooth((z - R.z0) / 400));
  let h = base + Math.max(0, m - base) * edge * strip;
  h = lakes(x, z, h);
  if (queryStream(x, z)) {
    const floor = streamHit.floor;
    const t = smooth((streamHit.d - 3) / (BANK - 3));
    if (h > floor) h = floor + (h - floor) * t;
  }
  return h;
}

function tile(ti: number, tj: number): Float32Array {
  const key = ti * 64 + tj;
  let t = tiles.get(key);
  if (!t) {
    t = new Float32Array((TILE + 1) * (TILE + 1));
    const x0 = R.x0 + ti * TILE_M;
    const z0 = R.z0 + tj * TILE_M;
    for (let j = 0; j <= TILE; j++) {
      for (let i = 0; i <= TILE; i++) t[i + j * (TILE + 1)] = gridPoint(Math.min(R.x1, x0 + i * CELL), Math.min(R.z1, z0 + j * CELL));
    }
    tiles.set(key, t);
  }
  return t;
}

export const TILES_X = Math.ceil((R.x1 - R.x0) / TILE_M);
export const TILES_Z = Math.ceil((R.z1 - R.z0) / TILE_M);

function prepare(): void {
  if (ready) return;
  ready = true;
  sampleStreams();
  buildLines();
}

/** Teren góry z siatki (te same trójkąty co najdokładniejsza siatka). */
export function gridHeight(x: number, z: number): number {
  prepare();
  const fx = clamp((x - R.x0) / CELL, 0, (TILES_X * TILE) - 0.001);
  const fz = clamp((z - R.z0) / CELL, 0, (TILES_Z * TILE) - 0.001);
  const gi = Math.floor(fx), gj = Math.floor(fz);
  const ti = (gi / TILE) | 0, tj = (gj / TILE) | 0;
  const t = tile(ti, tj);
  const k = gi - ti * TILE + (gj - tj * TILE) * (TILE + 1);
  const u = fx - gi, v = fz - gj;
  if (u + v <= 1) return t[k] + (t[k + 1] - t[k]) * u + (t[k + TILE + 1] - t[k]) * v;
  const d = t[k + TILE + 2];
  return d + (t[k + TILE + 1] - d) * (1 - u) + (t[k + 1] - d) * (1 - v);
}

/** Wierzchołek siatki (do budowy kafli w Builderze). */
export function gridVertex(gi: number, gj: number): number {
  prepare();
  const ci = clamp(gi, 0, TILES_X * TILE);
  const cj = clamp(gj, 0, TILES_Z * TILE);
  const ti = Math.min(TILES_X - 1, (ci / TILE) | 0);
  const tj = Math.min(TILES_Z - 1, (cj / TILE) | 0);
  return tile(ti, tj)[ci - ti * TILE + (cj - tj * TILE) * (TILE + 1)];
}

export function hasTile(ti: number, tj: number): boolean {
  return tiles.has(ti * 64 + tj);
}

/** Buduje fragment pracy z góry (ładowanie w klatkach): wylicza kafel wysokości. */
export function warmTile(ti: number, tj: number): void {
  prepare();
  if (ti >= 0 && tj >= 0 && ti < TILES_X && tj < TILES_Z) tile(ti, tj);
}

/** Zgrubna wysokość bez liczenia kafli (daleka sylwetka). */
export function farHeight(x: number, z: number): number {
  const base = baseFn(x, z);
  const strip = smooth(Math.max((x - 10500) / 600, (-10100 - z) / 450));
  const edge = Math.min(smooth((x - R.x0) / 320), smooth((R.z1 - z) / 300), 0.35 + 0.65 * smooth((R.x1 - x) / 400), 0.35 + 0.65 * smooth((z - R.z0) / 400));
  return lakes(x, z, base + Math.max(0, body(x, z) - base) * edge * strip);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Drogi i szlaki
// ─────────────────────────────────────────────────────────────────────────────

export interface Line {
  id: string;
  /** x, z, y co ~6 m */
  xyz: Float32Array;
  /** długość od początku [m] */
  s: Float32Array;
  n: number;
  /** pół szerokości płaskiej części */
  core: number;
}

export const ROAD_HALF = 3.6;
export const TRAIL_HALF = 1.3;
export const ROAD_LINES: Line[] = [];
export const TRAIL_LINES: Line[] = [];

/** Płaskie miejsca: polany, parkingi, wierzchołki z drogą. */
export interface Pad { id: string; x: number; z: number; r: number; y: number; fade: number }
export const PADS: Pad[] = [];

const CELL_S = 48;
const roadCells = new Map<number, number[]>();
const trailCells = new Map<number, number[]>();
const cellKey = (cx: number, cz: number): number => cx * 8192 + cz;

function register(map: Map<number, number[]>, lines: Line[], pad: number): void {
  lines.forEach((line, li) => {
    for (let i = 0; i < line.n - 1; i++) {
      const ax = line.xyz[i * 3], az = line.xyz[i * 3 + 1], bx = line.xyz[i * 3 + 3], bz = line.xyz[i * 3 + 4];
      for (let cx = Math.floor((Math.min(ax, bx) - pad) / CELL_S); cx <= Math.floor((Math.max(ax, bx) + pad) / CELL_S); cx++) {
        for (let cz = Math.floor((Math.min(az, bz) - pad) / CELL_S); cz <= Math.floor((Math.max(az, bz) + pad) / CELL_S); cz++) {
          let c = map.get(cellKey(cx, cz));
          if (!c) map.set(cellKey(cx, cz), (c = []));
          c.push(li, i);
        }
      }
    }
  });
}

/** Łamana wygładzona, próbkowana co ~6 m. */
function resample(pts: ReadonlyArray<readonly [number, number]>, passes: number): { xz: number[]; s: number[] } {
  const xz: number[] = [pts[0][0], pts[0][1]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 6));
    for (let k = 1; k <= n; k++) xz.push(lerp(ax, bx, k / n), lerp(az, bz, k / n));
  }
  const n = xz.length / 2;
  for (let pass = 0; pass < passes; pass++) {
    for (let i = 1; i < n - 1; i++) {
      for (let c = 0; c < 2; c++) xz[i * 2 + c] = xz[i * 2 + c] * 0.5 + (xz[i * 2 - 2 + c] + xz[i * 2 + 2 + c]) * 0.25;
    }
  }
  const s = [0];
  for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(xz[i * 2] - xz[i * 2 - 2], xz[i * 2 + 1] - xz[i * 2 - 1]));
  return { xz, s };
}

/** Oś drogi w masywie tak, jak leży asfalt (łuki serpentyn). */
export const massifRoadXZ = (pts: ReadonlyArray<readonly [number, number]>): number[] => resample(pts, ROAD_PASSES).xz;
const ROAD_PASSES = 10;

/** Niweleta: trzyma się terenu, ale nie przekracza spadku `grade`; `fix` = przypięte próbki. */
function grade(y: number[], s: number[], max: number, fix: Map<number, number>): void {
  const n = y.length;
  for (const [i, v] of fix) y[i] = v;
  for (let pass = 0; pass < 40; pass++) {
    for (let i = 1; i < n - 1; i++) if (!fix.has(i)) y[i] = (y[i - 1] + y[i] * 2 + y[i + 1]) / 4;
  }
  // dwie obwiednie spełniające spadek; ich średnia też go spełnia
  const lo = y.slice();
  const hi = y.slice();
  for (const [i, v] of fix) lo[i] = hi[i] = v;
  for (let i = 1; i < n; i++) {
    const g = (s[i] - s[i - 1]) * max;
    lo[i] = Math.max(lo[i], lo[i - 1] - g);
    hi[i] = Math.min(hi[i], hi[i - 1] + g);
  }
  for (let i = n - 2; i >= 0; i--) {
    const g = (s[i + 1] - s[i]) * max;
    lo[i] = Math.max(lo[i], lo[i + 1] - g);
    hi[i] = Math.min(hi[i], hi[i + 1] + g);
  }
  for (let i = 0; i < n; i++) y[i] = (lo[i] + hi[i]) / 2;
  // przypięte końce i punkty: stożek o nachyleniu max wokół każdego
  for (const [p, v] of fix) {
    for (let i = 0; i < n; i++) {
      const g = Math.abs(s[i] - s[p]) * max;
      y[i] = clamp(y[i], v - g, v + g);
    }
  }
}

/** Wysokości zadane w wybranych punktach (x, z, y) — przypinają niwelety. */
const PINS: ReadonlyArray<readonly [number, number, number]> = [
  // wierzchołki z drogą i przełęcz
  [9550, -12150, 1081], [13800, -10750, 1191],
  // wjazdy na plac na przełęczy
  [13326, -10925, 926], [13337, -10916, 926], [13350, -10917, 925.5], [13357, -10906, 925],
  // parking i schronisko nad Zielonym Okiem
  [11950, -11040, 985], [11600, -11200, 1051.5],
  // obejście jeziora
  [11720, -11138, 1052], [11880, -11130, 1052], [12000, -11210, 1051.5], [12025, -11340, 1051.5], [11990, -11470, 1051.5], [11900, -11575, 1052], [11760, -11585, 1052], [11650, -11550, 1052], [11615, -11330, 1051.5], [11610, -11450, 1051.5],
  // kocioł Czarnego Kagańca i grań
  [11670, -12040, 1403], [11800, -12500, 2000],
  // wierzchołki szlaków
  [10750, -11250, 1461], [12600, -11900, 1541],
];

/**
 * Zjazd z drogi, która już leży: póki obie nitki biegną obok siebie, nowa ma dokładnie wysokość starej,
 * a potem w `EASE` metrów przechodzi na własną niweletę. Bez tego w widłach zostawał garb.
 */
const EASE = 60;
function join(xz: ReadonlyArray<number>, s: ReadonlyArray<number>, y: number[], end: number, earlier: Line[]): void {
  const dir = end === 0 ? 1 : -1;
  let own = -1, off = 0;
  for (let i = end; i >= 0 && i < s.length; i += dir) {
    const x = xz[i * 2], z = xz[i * 2 + 1];
    let best = Infinity, h = 0;
    for (const o of earlier) {
      for (let k = 1; k < o.n; k++) {
        const ax = o.xyz[k * 3 - 3], az = o.xyz[k * 3 - 2], dx = o.xyz[k * 3] - ax, dz = o.xyz[k * 3 + 1] - az;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
        if (d < best) { best = d; h = o.xyz[k * 3 - 1] + (o.xyz[k * 3 + 2] - o.xyz[k * 3 - 1]) * t; }
      }
    }
    if (own < 0) {
      if (best > 26) {
        if (i === end) return;
        own = s[i];
      } else { off = h - y[i]; y[i] = h; continue; }
    }
    const u = Math.abs(s[i] - own) / EASE;
    if (u >= 1) return;
    y[i] += off * (1 - smooth(u));
  }
}

function buildLine(id: string, pts: ReadonlyArray<readonly [number, number]>, max: number, core: number, passes: number, earlier: Line[]): Line {
  const { xz, s } = resample(pts, passes);
  const n = s.length;
  const y: number[] = [];
  for (let i = 0; i < n; i++) y.push(inMassif(xz[i * 2], xz[i * 2 + 1]) ? gridHeight(xz[i * 2], xz[i * 2 + 1]) : baseFn(xz[i * 2], xz[i * 2 + 1]));
  const fix = new Map<number, number>();
  const nearest = (px: number, pz: number): [number, number] => {
    let best = Infinity, at = -1;
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(xz[i * 2] - px, xz[i * 2 + 1] - pz);
      if (d < best) { best = d; at = i; }
    }
    return [at, best];
  };
  for (const [px, pz, py] of PINS) {
    const [i, d] = nearest(px, pz);
    if (d < 16) fix.set(i, py);
  }
  // koniec leżący na wcześniejszej drodze bierze jej wysokość
  for (const end of [0, n - 1]) {
    if (fix.has(end)) continue;
    let done = false;
    for (const o of earlier) {
      for (let i = 0; i < o.n && !done; i++) {
        if (Math.hypot(o.xyz[i * 3] - xz[end * 2], o.xyz[i * 3 + 1] - xz[end * 2 + 1]) < 8) {
          fix.set(end, o.xyz[i * 3 + 2]);
          done = true;
        }
      }
    }
  }
  if (id === 'na_sztygara') fix.set(0, baseFn(xz[0], xz[1]));
  // dojazd z Zarzecza: równa niweleta od skraju masywu do początku drogi nad jezioro
  if (id === 'zarzecka') for (let i = 0; i < n; i++) y[i] = lerp(y[0], y[n - 1], s[i] / s[n - 1]);
  grade(y, s, max, fix);
  if (core > 3) for (const end of [0, n - 1]) join(xz, s, y, end, earlier);
  const xyz = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) xyz.set([xz[i * 2], xz[i * 2 + 1], y[i]], i * 3);
  return { id, xyz, s: Float32Array.from(s), n, core };
}

/** Końcówka drogi `zarzecka` w prostokącie masywu, po tej samej osi co asfalt z WildlandsBuilder. */
function approach(): Array<[number, number]> {
  const xz = WILD_LINES.find((l) => l.id === 'zarzecka')!.xz;
  const out: Array<[number, number]> = [];
  for (let i = 0; i < xz.length; i += 2) if (xz[i + 1] <= R.z1) out.push([xz[i], xz[i + 1]]);
  // pierwszy punkt dokładnie na granicy masywu
  const k = xz.length / 2 - out.length;
  if (k > 0) {
    const t = (R.z1 - xz[k * 2 - 1]) / (xz[k * 2 + 1] - xz[k * 2 - 1]);
    out.unshift([lerp(xz[k * 2 - 2], xz[k * 2], t), R.z1]);
  }
  return out;
}

function buildLines(): void {
  ROAD_LINES.push(buildLine('zarzecka', approach(), 0.235, ROAD_HALF + 0.9, 1, ROAD_LINES));
  for (const r of MASSIF_ROADS) ROAD_LINES.push(buildLine(r.id, r.pts, r.id === 'na_warzelna' ? 0.38 : 0.235, ROAD_HALF + 0.9, ROAD_PASSES, ROAD_LINES));
  register(roadCells, ROAD_LINES, 46);
  for (const t of MASSIF_TRAILS) TRAIL_LINES.push(buildLine(t.id, t.pts, 0.68, TRAIL_HALF, 2, [...ROAD_LINES, ...TRAIL_LINES]));
  register(trailCells, TRAIL_LINES, 24);
  const roadY = (x: number, z: number): number => (queryLines(roadCells, ROAD_LINES, x, z, ROAD_HALF + 0.9, 40) ? lineHit.y : gridHeight(x, z));
  const pad = (id: string, x: number, z: number, r: number, y: number, fade = r): void => {
    PADS.push({ id, x, z, r, y, fade });
  };
  pad('parking', 11975, -11030, 30, 985, 26);
  pad('schronisko', 11622, -11185, 24, 1051.6, 22);
  pad('sztygar', 9550, -12150, 22, 1081, 30);
  pad('warzelna', 13800, -10750, 12, 1191, 12);
  pad('przelecz', 13320, -10940, 24, roadY(13320, -10940), 40);
  pad('kopieniec', 10750, -11250, 20, 1461, 26);
  pad('karbidowka', 12600, -11900, 9, 1541, 16);
  pad('gornik', 11800, -12500, 8, 2000, 3);
  pad('kolej_dol', 10420, -10420, 28, gridHeight(10420, -10420), 40);
  pad('bacowka', 12460, -9760, 20, gridHeight(12460, -9760), 30);
  pad('gopr', 11990, -10995, 9, 985.2, 14);
}

export const lineHit = { d: Infinity, y: 0, s: 0, line: -1 };

/** Najbliższa linia i gładko uśredniona wysokość; `reach` to zasięg wpływu. */
function queryLines(map: Map<number, number[]>, lines: Line[], x: number, z: number, core: number, reach: number): boolean {
  lineHit.d = Infinity;
  lineHit.line = -1;
  const c = map.get(cellKey(Math.floor(x / CELL_S), Math.floor(z / CELL_S)));
  if (!c) return false;
  let sum = 0;
  let weights = 0;
  for (let k = 0; k < c.length; k += 2) {
    const a = lines[c[k]].xyz;
    const i = c[k + 1] * 3;
    const vx = a[i + 3] - a[i];
    const vz = a[i + 4] - a[i + 1];
    const t = clamp(((x - a[i]) * vx + (z - a[i + 1]) * vz) / (vx * vx + vz * vz || 1), 0, 1);
    const d = Math.hypot(x - a[i] - vx * t, z - a[i + 1] - vz * t);
    if (d < lineHit.d) {
      lineHit.d = d;
      lineHit.line = c[k];
      lineHit.s = lines[c[k]].s[c[k + 1]] + t * Math.hypot(vx, vz);
    }
    const e = Math.max(0, d - core);
    if (e >= reach) continue;
    const f = 1 - e / reach;
    const w = (f * f) / (d * d * d * d + 0.05);
    sum += (a[i + 2] + (a[i + 5] - a[i + 2]) * t) * w;
    weights += w;
  }
  if (weights <= 0) return false;
  lineHit.y = sum / weights;
  return true;
}

export function queryRoadLine(x: number, z: number): boolean {
  prepare();
  return queryLines(roadCells, ROAD_LINES, x, z, ROAD_HALF + 0.9, 40);
}

export function queryTrailLine(x: number, z: number): boolean {
  prepare();
  return queryLines(trailCells, TRAIL_LINES, x, z, TRAIL_HALF, 18);
}

/** Ile śniegu leży na zboczu (0–1): ta sama łata maluje teren i zmienia przyczepność kół. */
export function snowCover(x: number, z: number, h: number, slope: number, north: number): number {
  if (h < 1490) return 0;
  const patch = noise(x / 38 + 11, z / 70) + noise(x / 11, z / 17) * 0.35 + north * 0.22;
  return smooth((patch - 0.5) / 0.12) * smooth((h - 1490) / 110) * smooth((1.35 - slope) / 0.4);
}

/** Kształt góry z drogami, szlakami i polanami; z niego powstaje siatka, po której się chodzi. */
export function massifShape(x: number, z: number): number {
  let h = gridHeight(x, z);
  if (queryTrailLine(x, z)) {
    const e = Math.max(0, lineHit.d - TRAIL_HALF);
    const blend = clamp(Math.abs(h - lineHit.y) * 0.9, 2.5, 17);
    h = lineHit.y + (h - lineHit.y) * smooth(e / blend);
  }
  if (queryRoadLine(x, z)) {
    const e = Math.max(0, lineHit.d - (ROAD_HALF + 0.9));
    const blend = clamp(Math.abs(h - lineHit.y) * 0.9, 7, 36);
    h = lineHit.y + (h - lineHit.y) * smooth(e / blend);
    // w wykopie skarpa zaczyna się dalej od jezdni, bo siatka co 8 m ścinałaby asfalt trawą
    const far = lineHit.d - 9;
    h = Math.min(h, lineHit.y + 0.5 * Math.max(0, far) + 0.6 * Math.max(0, far - 5) ** 2);
  }
  for (let i = 0; i < PADS.length; i++) {
    const p = PADS[i];
    const dx = x - p.x, dz = z - p.z;
    const out = p.r + p.fade;
    if (dx > out || dx < -out || dz > out || dz < -out) continue;
    const d = Math.hypot(dx, dz);
    if (d < out) h = lerp(p.y, h, smooth((d - p.r) / p.fade));
  }
  return h;
}

/** Wysokość wierzchołka siatki: pod wstęgami drogi i szlaku grunt obniżony. */
export function meshY(x: number, z: number, step: number): number {
  let h = massifShape(x, z);
  const reach = step > 8 ? 14 : 9;
  if (queryRoadLine(x, z) && lineHit.d < reach) h = Math.min(h, lineHit.y) - (step > 8 ? 1.6 : 0.45);
  else if (queryTrailLine(x, z) && lineHit.d < (step > 8 ? 9 : 5.5)) h = Math.min(h, lineHit.y) - (step > 8 ? 0.9 : 0.4);
  return h;
}

const surface = new Map<number, Float32Array>();
/** Wierzchołek rysowanej siatki 8 m, liczony przy pierwszym użyciu. */
export function surfaceVertex(gi: number, gj: number): number {
  const ci = clamp(gi, 0, Math.floor((R.x1 - R.x0) / CELL));
  const cj = clamp(gj, 0, Math.floor((R.z1 - R.z0) / CELL));
  const key = ((ci / TILE) | 0) * 64 + ((cj / TILE) | 0);
  let t = surface.get(key);
  if (!t) surface.set(key, (t = new Float32Array(TILE * TILE).fill(NaN)));
  const k = (ci % TILE) + (cj % TILE) * TILE;
  const h = t[k];
  return Number.isNaN(h) ? (t[k] = meshY(R.x0 + ci * CELL, R.z0 + cj * CELL, CELL)) : h;
}

/**
 * Wysokość, po której się chodzi i jeździ: dokładnie to, co widać — trójkąt siatki,
 * a na wierzchu wstęgi drogi (pobocze do 4,4 m, skarpa do 5,6 m) i szlaku (3 m i 5,8 m).
 */
export function massifHeight(x: number, z: number): number {
  prepare();
  const fx = clamp((x - R.x0) / CELL, 0, (R.x1 - R.x0) / CELL - 0.001);
  const fz = clamp((z - R.z0) / CELL, 0, (R.z1 - R.z0) / CELL - 0.001);
  const gi = Math.floor(fx), gj = Math.floor(fz);
  const u = fx - gi, v = fz - gj;
  const b = surfaceVertex(gi + 1, gj), c = surfaceVertex(gi, gj + 1);
  let h: number;
  if (u + v <= 1) {
    const a = surfaceVertex(gi, gj);
    h = a + (b - a) * u + (c - a) * v;
  } else {
    const d = surfaceVertex(gi + 1, gj + 1);
    h = d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  if (queryTrailLine(x, z) && lineHit.d < 5.8) h = Math.max(h, lineHit.y - 0.5 * Math.max(0, lineHit.d - 3));
  if (queryRoadLine(x, z) && lineHit.d < 5.6) h = lineHit.d < 4 ? lineHit.y : Math.max(h, lineHit.y - 2.1 * Math.max(0, lineHit.d - 4.4));
  return h;
}

/** null poza prostokątem masywu. */
export function getMassifHeight(x: number, z: number): number | null {
  if (x < R.x0 || x > R.x1 || z < R.z0 || z > R.z1) return null;
  return massifHeight(x, z);
}

/**
 * Czy krok (ax,az) → (bx,bz) to wspinaczka po ścianie (stromiej niż ~52°). Po drogach,
 * szlakach i polanach chodzi się zawsze; w dół nic nie blokuje (można spaść).
 */
export function massifBlocks(ax: number, az: number, bx: number, bz: number): boolean {
  if (!inMassif(bx, bz)) return false;
  const run = Math.hypot(bx - ax, bz - az);
  if (run < 1e-4) return false;
  // mierzymy na odcinku co najmniej 0,6 m, żeby drobne kroki nie przechodziły ściany
  const probe = Math.max(run, 0.6);
  const px = ax + ((bx - ax) / run) * probe;
  const pz = az + ((bz - az) / run) * probe;
  const rise = massifHeight(px, pz) - massifHeight(ax, az);
  if (rise <= probe * 1.25) return false;
  if (queryTrailLine(px, pz) && lineHit.d < TRAIL_HALF + 0.6) return false;
  if (queryRoadLine(px, pz) && lineHit.d < ROAD_HALF + 1) return false;
  return true;
}

/** Miejsce na runo i trawę: 0 poza masywem, −1 na drodze, szlaku, w wodzie i na placach, 1 las, 2 hala. */
export function massifCover(x: number, z: number, y: number): number {
  if (!inMassif(x, z)) return 0;
  if ((queryRoadLine(x, z) && lineHit.d < 4.6) || (queryTrailLine(x, z) && lineHit.d < 1.4) || (queryStream(x, z, 8) && streamHit.d < 4.4) || lakeAt(x, z, 1.5)) return -1;
  if (y > 1620 || PADS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 1)) return -1;
  return y > 1240 ? 2 : y > 60 ? 1 : 2;
}
