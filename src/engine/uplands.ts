/**
 * uplands.ts — wielka rzeźba województwa: wyżyny, doliny rzek i wzgórza, na których stoi Solnogród.
 *
 *  • `uplandAt(x, z)` — ile metrów dokłada wyżyna do terenu poza miastem. Liczona raz na siatce 100 m
 *    i czytana gładkim splajnem. Przy rzekach spada do zera, wzdłuż strumieni tylko opada z prądem,
 *    pod jeziorami, wsiami i lotniskiem jest płaska.
 *  • `cityY(x, z)` — grunt Solnogrodu. Wzgórza schodzą ku Słonce, a place i budynki fabularne stoją
 *    na wyrównanych tarasach. Powierzchnia składa się z trójkątów 60 m zgodnych z siatką terenu
 *    (20 m, ta sama przekątna), więc jezdnie i fizyka leżą dokładnie na tym, co widać.
 */

import { CITY_KEEPS, CITY_LANDMARKS, CITY_RIVER, CITY_SQUARES } from '../data/cityStreets';
import { LAND_PONDS, LAND_RIVER, LAND_STREAMS } from '../data/landscape';
import { MASSIF_RECT } from '../data/massif';
import { WILD_KEEP, WILD_LAKES, WILD_PLACES, WILD_PONDS, WILD_RIVERS, WILD_STREAMS } from '../data/wildlands';
import { coastX } from './SeaBuilder';
import { clamp, lerp, noise, smooth } from './wildTerrain';

/** Poziom Słonki i najniższych ulic; do niego dochodzą autostrada i łączniki. */
export const CITY_BASE_Y = 11.2;

type Pad = readonly [x: number, z: number, r: number];

interface UplandConfig {
  /** teren bez wyżyn: potrzebny, żeby strumienie nie płynęły pod górę */
  base(x: number, z: number): number;
  /** wsie i inne miejsca poza miastem, które mają stać na równym */
  readonly pads: ReadonlyArray<Pad>;
  /** stawy i fontanny w parkach (usługi i budynki fabularne są w `CITY_KEEPS`) */
  readonly cityPads: ReadonlyArray<Pad>;
}

let cfg: UplandConfig | null = null;
/** Dane są czytane dopiero przy pierwszym pytaniu o wysokość (moduły importują się w kółko). */
export function configureUplands(c: UplandConfig): void {
  cfg = c;
}

const rectGap = (x: number, z: number, x0: number, x1: number, z0: number, z1: number): number =>
  Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));

// ── wyżyny ──

const HALF = 15000;
const CELL = 100;
const N = (HALF * 2) / CELL + 1;
let grid: Float32Array | null = null;

/** 0 przy strefach o stałej wysokości (miasto, dolina, autostrada, lotnisko, morze), 1 w otwartym terenie. */
function openness(x: number, z: number): number {
  let k = smooth((rectGap(x, z, 1500, 11500, -7500, 2500) - 150) / 1300);
  if (k <= 0) return 0;
  k *= smooth((rectGap(x, z, -1400, 1400, -1400, 1400) - 100) / 1200);
  k *= smooth((rectGap(x, z, -2260, 250, -3560, -545) - 100) / 1200);
  k *= smooth((rectGap(x, z, MASSIF_RECT.x0, MASSIF_RECT.x1, MASSIF_RECT.z0, MASSIF_RECT.z1) - 50) / 1300);
  // pas startowy z podejściami
  k *= smooth((rectGap(x, z, 1400, 7400, -9720, -9260) - 250) / 1300);
  return k * smooth((x - coastX(z) - 450) / 1800);
}

function rawUpland(x: number, z: number): number {
  const k = openness(x, z);
  if (k <= 0) return 0;
  // zawinięte współrzędne: grzbiety nie idą równo z siatką świata
  const wx = x + (noise(x / 1500, z / 1500, 521) - 0.5) * 900;
  const wz = z + (noise(x / 1500, z / 1500, 522) - 0.5) * 900;
  const plateau = smooth((noise(wx / 2300, wz / 2300, 511) - 0.24) / 0.5) * 82;
  const hill = smooth((noise(wx / 900, wz / 900, 512) - 0.2) / 0.6) * 46;
  const knoll = noise(wx / 480, wz / 480, 513) * 15;
  return (plateau + hill + knoll) * k;
}

/** Łamana zagęszczona do ~50 m. */
function dense(pts: ReadonlyArray<readonly [number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = [[pts[0][0], pts[0][1]]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 50));
    for (let k = 1; k <= n; k++) out.push([lerp(ax, bx, k / n), lerp(az, bz, k / n)]);
  }
  return out;
}

function buildUplands(): Float32Array {
  const c = cfg!;
  const g = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) g[j * N + i] = rawUpland(i * CELL - HALF, j * CELL - HALF);

  /** ściąga węzły w zasięgu `reach` do wysokości `y` najbliższego punktu linii */
  const valley = (line: Array<[number, number]>, y: (i: number) => number, floor: number, reach: number): void => {
    const best = new Map<number, [number, number]>();
    line.forEach(([x, z], n) => {
      for (let j = Math.max(0, Math.ceil((z - reach + HALF) / CELL)); j <= Math.min(N - 1, (z + reach + HALF) / CELL); j++) {
        for (let i = Math.max(0, Math.ceil((x - reach + HALF) / CELL)); i <= Math.min(N - 1, (x + reach + HALF) / CELL); i++) {
          const d = Math.hypot(i * CELL - HALF - x, j * CELL - HALF - z);
          if (d >= reach) continue;
          const at = j * N + i;
          const b = best.get(at);
          if (!b) best.set(at, [d, n]);
          else if (d < b[0]) {
            b[0] = d;
            b[1] = n;
          }
        }
      }
    });
    for (const [at, [d, n]] of best) g[at] = lerp(y(n), g[at], smooth((d - floor) / (reach - floor)));
  };
  const read = (x: number, z: number): number => spline(g, x, z);

  for (const r of [LAND_RIVER, ...WILD_RIVERS]) valley(dense(r.pts), () => 0, 220, 1400);
  for (const s of [...LAND_STREAMS, ...WILD_STREAMS]) {
    const line = dense(s.pts);
    let level = Infinity;
    const y = line.map(([x, z]) => {
      const b = c.base(x, z);
      level = Math.min(level, b + read(x, z));
      return Math.max(0, level - b);
    });
    valley(line, (i) => y[i], 130, 700);
  }

  const flat = ([x, z, r]: Pad, fade: number): void => {
    const y = read(x, z);
    const reach = r + fade;
    for (let j = Math.max(0, Math.ceil((z - reach + HALF) / CELL)); j <= Math.min(N - 1, (z + reach + HALF) / CELL); j++) {
      for (let i = Math.max(0, Math.ceil((x - reach + HALF) / CELL)); i <= Math.min(N - 1, (x + reach + HALF) / CELL); i++) {
        const d = Math.hypot(i * CELL - HALF - x, j * CELL - HALF - z);
        if (d < reach) g[j * N + i] = lerp(y, g[j * N + i], smooth((d - r) / fade));
      }
    }
  };
  for (const p of LAND_PONDS) flat([p.x, p.z, p.r + 90], 320);
  for (const p of WILD_PONDS) flat([p.x, p.z, p.r + 90], 320);
  for (const [x, z, r] of WILD_KEEP) flat([x, z, r + 60], 300);
  for (const p of WILD_PLACES) flat([p.x, p.z, p.r + 120], 600);
  for (const p of c.pads) flat([p[0], p[1], p[2] + 110], 500);
  for (const l of WILD_LAKES) flat([l.x, l.z, l.r + 180], 800);
  return g;
}

/** Splajn sześcienny B: ciągłe nachylenie i krzywizna, więc siatki 100 m nie widać w cieniowaniu. */
function spline(g: Float32Array, x: number, z: number): number {
  const u = clamp((x + HALF) / CELL, 0, N - 1.001), v = clamp((z + HALF) / CELL, 0, N - 1.001);
  const i = Math.floor(u), j = Math.floor(v), f = u - i, h = v - j;
  const f2 = f * f, f3 = f2 * f, h2 = h * h, h3 = h2 * h;
  const a0 = (1 - 3 * f + 3 * f2 - f3) / 6, a1 = (4 - 6 * f2 + 3 * f3) / 6, a2 = (1 + 3 * f + 3 * f2 - 3 * f3) / 6, a3 = f3 / 6;
  const b0 = (1 - 3 * h + 3 * h2 - h3) / 6, b1 = (4 - 6 * h2 + 3 * h3) / 6, b2 = (1 + 3 * h + 3 * h2 - 3 * h3) / 6, b3 = h3 / 6;
  const i0 = Math.max(0, i - 1), i2 = i + 1, i3 = Math.min(N - 1, i + 2);
  const row = (jj: number): number => {
    const o = clamp(jj, 0, N - 1) * N;
    return g[o + i0] * a0 + g[o + i] * a1 + g[o + i2] * a2 + g[o + i3] * a3;
  };
  return row(j - 1) * b0 + row(j) * b1 + row(j + 1) * b2 + row(j + 2) * b3;
}

/** Ile metrów dokłada wyżyna w tym miejscu (zawsze ≥ 0). */
export function uplandAt(x: number, z: number): number {
  if (!cfg) return 0;
  grid ??= buildUplands();
  return spline(grid, x, z);
}

/** Jak głęboko (0..1) leży punkt w wąwozie rozcinającym wyżynę. */
export function ravineAt(x: number, z: number, up = uplandAt(x, z)): number {
  const high = smooth((up - 14) / 26);
  if (high <= 0) return 0;
  const where = smooth((noise(x / 1100, z / 1100, 541) - 0.42) / 0.16) * high;
  if (where <= 0) return 0;
  const r = Math.abs(noise(x / 390 + z / 1900, z / 390 - x / 1700, 542) - 0.5);
  return r < 0.075 ? smooth(1 - r / 0.075) * where : 0;
}

/**
 * Skarpy, półki i wąwozy wyżyn: poprawka w metrach do dodania na terenie bez dróg i zabudowy.
 * Zbocze składa się miejscami w stopnie: płaska półka, potem krótka stroma skarpa.
 */
export function bluffAt(x: number, z: number): number {
  const up = uplandAt(x, z);
  if (up < 8) return 0;
  const S = 25;
  const steps = smooth((noise(x / 1500, z / 1500, 543) - 0.36) / 0.2) * smooth((up - 8) / 20)
    // skarpa się urywa i przechodzi w łagodny stok, nie obiega wzgórza jak poziomica
    * (0.15 + 0.85 * smooth((noise(x / 430, z / 430, 545) - 0.34) / 0.22));
  let y = 0;
  if (steps > 0) {
    const level = up + noise(x / 310, z / 310, 544) * 13;
    const i = Math.floor(level / S);
    y = ((i + smooth((level / S - i - 0.31) / 0.38)) * S - level) * 0.88 * steps;
  }
  return y - 10 * ravineAt(x, z, up);
}

// ── wzgórza miasta ──

const C_STEP = 60;
const CX = 400;
const CZ = -8600;
const CN = 205;
let nodes: Float32Array | null = null;
/** największy spadek ulic między węzłami */
const C_GRADE = 0.075;
let terraces: Array<{ x: number; z: number; r: number; y: number }> | null = null;
const TERRACE_FADE = 290;

function riverGap(x: number, z: number): number {
  let best = Infinity;
  for (const pts of [CITY_RIVER.pts, CITY_RIVER.island]) {
    for (const [px, pz] of pts) best = Math.min(best, (px - x) ** 2 + (pz - z) ** 2);
  }
  return Math.sqrt(best);
}

function rawCity(x: number, z: number): number {
  const v = smooth((riverGap(x, z) - 90) / 1000);
  if (v <= 0) return 0;
  const wx = x + (noise(x / 800, z / 800, 531) - 0.5) * 420;
  const wz = z + (noise(x / 800, z / 800, 532) - 0.5) * 420;
  return v * (3 + smooth((noise(wx / 1150, wz / 1150, 533) - 0.18) / 0.62) * 38 + noise(wx / 560, wz / 560, 534) * 10);
}

function terraced(x: number, z: number, count: number): number {
  let y = rawCity(x, z);
  for (let i = 0; i < count; i++) {
    const t = terraces![i];
    if (Math.abs(x - t.x) > t.r + TERRACE_FADE || Math.abs(z - t.z) > t.r + TERRACE_FADE) continue;
    const d = Math.hypot(x - t.x, z - t.z);
    if (d < t.r + TERRACE_FADE) y = lerp(t.y, y, smooth((d - t.r) / TERRACE_FADE));
  }
  return y;
}

function buildCity(): Float32Array {
  // śródmieście wokół placu to jeden duży taras, reszta idzie od największych do najmniejszych
  const list: Pad[] = [
    [6500, -2470, 400], ...CITY_SQUARES.map((q): Pad => [q.x, q.z, q.r]), ...CITY_LANDMARKS.map((l): Pad => [l.x, l.z, l.r]),
    ...CITY_KEEPS.filter((k) => k[2] > 10), ...cfg!.cityPads,
  ];
  terraces = [];
  for (const [x, z, r] of list.sort((a, b) => b[2] - a[2])) {
    const y = terraced(x, z, terraces.length);
    // zapas na przekątną komórki: taras ma być równy także między węzłami
    terraces.push({ x, z, r: r + C_STEP * 1.42, y });
  }
  const g = new Float32Array(CN * CN);
  const fixed = new Uint8Array(CN * CN);
  for (let j = 0; j < CN; j++) {
    for (let i = 0; i < CN; i++) {
      const x = CX + i * C_STEP, z = CZ + j * C_STEP, at = j * CN + i;
      g[at] = terraced(x, z, terraces.length);
      if (g[at] === 0 || terraces.some((t) => (x - t.x) ** 2 + (z - t.z) ** 2 < t.r * t.r)) fixed[at] = 1;
    }
  }
  // zbyt strome miejsca rozkładają się na dłuższe zbocze; tarasy i bulwary nad rzeką zostają
  const most = C_GRADE * C_STEP;
  const ease = (a: number, b: number): void => {
    const over = Math.abs(g[a] - g[b]) - most;
    if (over <= 0 || (fixed[a] && fixed[b])) return;
    const s = g[a] > g[b] ? over : -over;
    const k = fixed[a] ? 0 : fixed[b] ? 1 : 0.5;
    g[a] -= s * k;
    g[b] += s * (1 - k);
  };
  for (let pass = 0; pass < 60; pass++) {
    for (let j = 0; j < CN; j++) {
      for (let i = 0; i < CN; i++) {
        const at = j * CN + i;
        if (i + 1 < CN) ease(at, at + 1);
        if (j + 1 < CN) ease(at, at + CN);
      }
    }
  }
  return g;
}

/** Wysokość gruntu Solnogrodu. */
export function cityY(x: number, z: number): number {
  if (!cfg) return CITY_BASE_Y;
  const g = (nodes ??= buildCity());
  const u = clamp((x - CX) / C_STEP, 0, CN - 1.001), v = clamp((z - CZ) / C_STEP, 0, CN - 1.001);
  const i = Math.floor(u), j = Math.floor(v), f = u - i, h = v - j, at = j * CN + i;
  const b = g[at + 1], d = g[at + CN];
  if (f + h <= 1) {
    const a = g[at];
    return CITY_BASE_Y + a + (b - a) * f + (d - a) * h;
  }
  const e = g[at + CN + 1];
  return CITY_BASE_Y + e + (d - e) * (1 - f) + (b - e) * (1 - h);
}

/** Tnie wypukły wielokąt [x, z] wzdłuż trójkątów `cityY`; każdy kawałek leży płasko na gruncie. */
export function onCityGround(poly: ReadonlyArray<readonly [number, number]>, out: (piece: Array<[number, number]>) => void): void {
  let parts: Array<Array<[number, number]>> = [poly.map(([x, z]) => [x, z])];
  for (const axis of [([x]: [number, number]) => x - CX, ([, z]: [number, number]) => z - CZ, ([x, z]: [number, number]) => x - CX + z - CZ]) {
    const next: Array<Array<[number, number]>> = [];
    for (let p of parts) {
      let lo = Infinity, hi = -Infinity;
      for (const q of p) {
        const s = axis(q) / C_STEP;
        lo = Math.min(lo, s);
        hi = Math.max(hi, s);
      }
      for (let k = Math.floor(lo + 1e-6) + 1; k < hi - 1e-6; k++) {
        const low: Array<[number, number]> = [], high: Array<[number, number]> = [];
        for (let i = 0; i < p.length; i++) {
          const a = p[i], b = p[(i + 1) % p.length];
          const sa = axis(a) / C_STEP - k, sb = axis(b) / C_STEP - k;
          if (sa <= 0) low.push(a);
          if (sa >= 0) high.push(a);
          if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) {
            const t = sa / (sa - sb);
            const m: [number, number] = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
            low.push(m);
            high.push(m);
          }
        }
        if (low.length > 2) next.push(low);
        p = high;
      }
      if (p.length > 2) next.push(p);
    }
    parts = next;
  }
  for (const p of parts) out(p);
}

/** Pochylenie przedmiotu o obrocie `yaw` tak, żeby stał kołami na stoku: [pochył wzdłuż, przechył] w radianach (Euler YXZ). */
export function slopeAt(height: (x: number, z: number) => number, x: number, z: number, yaw: number, halfLength: number, halfWidth: number, out: { pitch: number; roll: number }): void {
  const sx = Math.sin(yaw), cx = Math.cos(yaw);
  const front = height(x + sx * halfLength, z + cx * halfLength), back = height(x - sx * halfLength, z - cx * halfLength);
  const right = height(x + cx * halfWidth, z - sx * halfWidth), left = height(x - cx * halfWidth, z + sx * halfWidth);
  out.pitch = -Math.atan2(front - back, halfLength * 2);
  out.roll = Math.atan2(right - left, halfWidth * 2);
}

const lean = { pitch: 0, roll: 0 };

/** Stawia pojazd na stoku kołami: wysokość ze środka między osiami, przechył wzdłuż i w poprzek (Euler YXZ). */
export function parkOnSlope(
  root: { position: { y: number }; rotation: { order: string; x: number; y: number; z: number } },
  height: (x: number, z: number) => number, x: number, z: number, yaw: number, halfLength: number, halfWidth: number,
): void {
  slopeAt(height, x, z, yaw, halfLength, halfWidth, lean);
  const sx = Math.sin(yaw) * halfLength, cx = Math.cos(yaw) * halfLength;
  root.position.y = (height(x + sx, z + cx) + height(x - sx, z - cx)) / 2 + 0.02;
  root.rotation.order = 'YXZ';
  root.rotation.x = lean.pitch;
  root.rotation.y = yaw;
  root.rotation.z = lean.roll;
}
