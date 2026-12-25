/**
 * landTerrain.ts — rzeźba i woda krajobrazu: pagórki, rzeka Kłosówka, strumienie, stawy, maska lasów
 * i podział pól. Czysta matematyka nakładana na wysokość świata (po przeróbkach północy i zachodu).
 */

import { CITY_OUTLINE, CITY_RING, CITY_RING_WIDTH, inCity } from '../data/cityStreets';
import * as THREE from 'three';
import {
  CROP_COLORS, LAND_FIELDS, farmDepth, plotAt, LAND_HILLS, LAND_PONDS, LAND_RIVER, LAND_STREAMS, LAND_WOODS, LAND_HOUSES, LAND_ALLOTMENTS,
  type LandPond, type LandWood, type Pts,
} from '../data/landscape';
import { WILD_KEEP, WILD_LAKES, WILD_PLACES } from '../data/wildlands';
import { ROAD_HALF, ROAD_LINES, clamp, lerp, noise, pointInPoly, polyDist, smooth, inWildForest, wildMask, nearLine, nearPond, pondLevels, lakeLevelOf, RIVER_LINE } from './wildTerrain';
import { AIRPORT_FLAT } from '../data/airport';
import { coastX, seaTownGap } from './SeaBuilder';
import { bluffAt, ravineAt } from './uplands';

export { plotAt };

export type Sample = (x: number, z: number) => number;

/** To, co zna tylko budowniczy świata: punkty do ominięcia, pozostałe drogi i strefy. */
export interface LandConfig {
  sample: Sample;
  /** [x, z, promień] miejsc, które mają zostać na swoim poziomie, suche i bez drzew */
  keeps: ReadonlyArray<readonly [number, number, number]>;
  roads: ReadonlyArray<{ pts: ReadonlyArray<readonly [number, number]>; half: number }>;
  ring: { minX: number; maxX: number; minZ: number; maxZ: number };
  cuts: ReadonlyArray<{ x0: number; x1: number; z0: number; z1: number }>;
  half: number;
  /** lustro jeziora, którego poziom wynika z terenu */
  lake: Sample;
}

let cfg: LandConfig | null = null;
export function configureLand(c: LandConfig): void {
  cfg = c;
}

// ── siatki przestrzenne ──

const G = 200;
const gkey = (i: number, j: number): number => (i + 500) * 1000 + (j + 500);

class Grid<T> {
  private readonly m = new Map<number, T[]>();
  add(x0: number, x1: number, z0: number, z1: number, v: T): void {
    for (let i = Math.floor(x0 / G); i <= Math.floor(x1 / G); i++) {
      for (let j = Math.floor(z0 / G); j <= Math.floor(z1 / G); j++) {
        let c = this.m.get(gkey(i, j));
        if (!c) this.m.set(gkey(i, j), (c = []));
        c.push(v);
      }
    }
  }
  at(x: number, z: number): T[] | undefined {
    return this.m.get(gkey(Math.floor(x / G), Math.floor(z / G)));
  }
}

interface Seg { ax: number; az: number; bx: number; bz: number; half: number; line: number; i: number }

const segDist = (x: number, z: number, s: Seg): { d: number; t: number } => {
  const dx = s.bx - s.ax, dz = s.bz - s.az;
  const t = clamp(((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  hitT.d = Math.hypot(x - s.ax - dx * t, z - s.az - dz * t);
  hitT.t = t;
  return hitT;
};
const hitT = { d: 0, t: 0 };

// ── drogi ──

const ROAD_REACH = 190;
const roadGrid = new Grid<Seg>();

/** Jak `roadEdge`, ale bez polnych dróg: te nie mają nasypów i wspinają się na pagórki. */
function builtRoadEdge(x: number, z: number): number {
  let best = Infinity;
  const c = roadGrid.at(x, z);
  if (c) for (const s of c) best = Math.min(best, segDist(x, z, s).d - s.half);
  return best;
}

/** Proste drogi polne w gospodarstwie: co kilometr z północy na południe, x danej drogi. */
export const farmTrack = (n: number): number => n * 1000 + 120;
export const FARM_TRACK_HALF = 2.8;
/** Pas, w którym drogi z pól przechodzą mostami przez Kłosówkę. */
export const FARM_BRIDGES = { first: -4, last: 14, minZ: 3700, maxZ: 4700 } as const;

/** Odległość od krawędzi najbliższej drogi (ujemna na jezdni); Infinity, gdy dalej niż zasięg. */
export function roadEdge(x: number, z: number): number {
  let best = builtRoadEdge(x, z);
  // polne drogi w lesie (ta sama siatka co w CapitalWorldBuilder)
  const k = Math.round((x - 300) / 1000);
  const m = Math.round((z - 700) / 1500);
  const inFarm = x >= LAND_FIELDS.minX && z >= LAND_FIELDS.minZ && z <= LAND_FIELDS.maxZ + 8; // z = 13000 to ostatnia droga
  if (!inFarm) {
    best = Math.min(best, Math.abs(x - (k * 1000 + 300 + 70 * Math.sin(z / 310 + k))) - 2.3);
    best = Math.min(best, Math.abs(z - (m * 1500 + 700 + 80 * Math.sin(x / 410 + m))) - 2.3);
  } else {
    // drogi w gospodarstwie co kilometr w obie strony; ta wzdłuż Kłosówki kończy się przed wodą, więc nie dostaje nasypu
    best = Math.min(best, Math.abs(x - farmTrack(Math.round((x - 120) / 1000))) - FARM_TRACK_HALF);
    const row = Math.abs(z - Math.round(z / 1000) * 1000) - FARM_TRACK_HALF;
    if (row < best && (Math.abs(z - 4000) > 500 || riverDist(x, z) > DECK_END + DECK_RAMP + 5)) best = row;
  }
  return best;
}

// ── miejsca chronione ──

const keepGrid = new Grid<readonly [number, number, number]>();

/** 0 w kole chronionym, 1 dalej niż `fade` metrów od niego. */
function keepFree(x: number, z: number, fade: number): number {
  const c = keepGrid.at(x, z);
  let k = 1;
  if (c) for (const [px, pz, r] of c) {
    const d = Math.hypot(x - px, z - pz);
    if (d < r + fade) k = Math.min(k, smooth((d - r) / fade));
  }
  return k;
}

export function nearKeep(x: number, z: number, pad: number): boolean {
  const c = keepGrid.at(x, z);
  if (c) for (const [px, pz, r] of c) if ((x - px) ** 2 + (z - pz) ** 2 < (r + pad) ** 2) return true;
  return false;
}

// ── maska obszaru ──

const GAP = { x0: 1400, z0: -7700, step: 40, nx: 261, nz: 261 };
let gapGrid: Float32Array | null = null;

function distToLine(x: number, z: number, pts: ReadonlyArray<readonly [number, number]>): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1][0], az = pts[i - 1][1];
    const dx = pts[i][0] - ax, dz = pts[i][1] - az;
    const ox = x - ax, oz = z - az;
    let t = (ox * dx + oz * dz) / (dx * dx + dz * dz || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ox - dx * t, ez = oz - dz * t, d2 = ex * ex + ez * ez;
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

/** Odległość od zabudowy Solnogrodu (obrys i obwodnica); 0 w mieście. Próbkowana co 40 m. */
/** Węzeł siatki liczony przy pierwszym pytaniu: całe miasto naraz to ponad sekunda startu gry. */
function gapNode(a: number): number {
  const g = gapGrid!;
  if (g[a] >= 0) return g[a];
  const px = GAP.x0 + (a % GAP.nx) * GAP.step, pz = GAP.z0 + Math.floor(a / GAP.nx) * GAP.step;
  return (g[a] = inCity(px, pz) ? 0 : Math.max(0, Math.min(distToLine(px, pz, CITY_OUTLINE), distToLine(px, pz, CITY_RING) - CITY_RING_WIDTH / 2 - 4)));
}

export function urbanGap(x: number, z: number): number {
  gapGrid ??= new Float32Array(GAP.nx * GAP.nz).fill(-1);
  const u = (x - GAP.x0) / GAP.step, v = (z - GAP.z0) / GAP.step;
  if (u < 0 || v < 0 || u >= GAP.nx - 1 || v >= GAP.nz - 1) return 1000;
  const i = u | 0, j = v | 0, fu = u - i, fv = v - j, a = j * GAP.nx + i;
  return (gapNode(a) * (1 - fu) + gapNode(a + 1) * fu) * (1 - fv) + (gapNode(a + GAP.nx) * (1 - fu) + gapNode(a + GAP.nx + 1) * fu) * fv;
}

/** Waga mojego krajobrazu: poza strefami ręcznymi, miastem, morzem i terenem północy/zachodu. */
export function landMask(x: number, z: number): number {
  const c = cfg!;
  if (Math.abs(x) > c.half || Math.abs(z) > c.half) return 0;
  let k = 1;
  for (const q of c.cuts) {
    const d = Math.hypot(Math.max(q.x0 - x, 0, x - q.x1), Math.max(q.z0 - z, 0, z - q.z1));
    if (d < 330) k *= smooth((d - 30) / 300);
    if (k <= 0) return 0;
  }
  const gap = urbanGap(x, z);
  if (gap <= 2) return 0;
  k *= smooth((gap - 2) / 60);
  // północno-wschodni narożnik należy do masywu górskiego
  if (x > 7900 && z < -8500) k *= smooth(Math.max((8300 - x) / 400, (z + 8900) / 400));
  if (x < -9000) k *= smooth((x - coastX(z) - 220) / 320) * smooth(seaTownGap(x, z) / 160);
  if (k <= 0) return 0;
  return k * (1 - Math.min(1, wildMask(x, z) * 2.5));
}

/** Korytarz pasa startowego z podejściami: tu teren zostaje niski i nie rosną drzewa. */
export function approachZone(x: number, z: number): number {
  const along = Math.max(2500 - x, 0, x - 6300);
  const across = Math.abs(z + 9600);
  return along > 200 ? 0 : (1 - smooth((across - 80) / 60)) * (1 - smooth(along / 200));
}

// ── pagórki ──

function relief(x: number, z: number): number {
  let k = landMask(x, z);
  if (k <= 0.001) return 0;
  const road = builtRoadEdge(x, z);
  if (road <= 8) return 0;
  k *= smooth((road - 8) / 90) * keepFree(x, z, 170);
  // dolina strumienia: pagórki nie stają w poprzek nurtu
  k *= 0.08 + 0.92 * smooth((nearFlow(x, z).d - 25) / 120);
  if (k <= 0.001) return 0;
  const air = Math.hypot(Math.max(AIRPORT_FLAT.x0 - x, 0, x - AIRPORT_FLAT.x1), Math.max(AIRPORT_FLAT.z0 - z, 0, z - AIRPORT_FLAT.z1));
  k *= smooth((air - 30) / 280) * (1 - approachZone(x, z));
  let h = (noise(x / 430, z / 430, 401) - 0.42) * 24 + (noise(x / 150, z / 150, 402) - 0.5) * 5.5;
  const farm = smooth(farmDepth(x, z) / 200);
  h *= 1 - 0.3 * farm;
  // skarpy i wąwozy: w polach ledwo zaznaczone, polne drogi pokonują je łagodniej
  h += bluffAt(x, z) * (1 - 0.75 * farm) * (0.4 + 0.6 * smooth((roadEdge(x, z) - 5) / 45));
  for (const b of LAND_HILLS) {
    if (Math.abs(x - b.x) > b.r || Math.abs(z - b.z) > b.r) continue;
    const d = Math.hypot(x - b.x, z - b.z) / b.r;
    // lekko nierówny obrys, żeby wzniesienie nie było kopułą
    if (d < 1) h += b.h * smooth(1 - d) * (0.82 + 0.36 * noise(x / 120, z / 120, 403));
  }
  return h * k;
}

/** Teren z pagórkami, bez wody: poziom mostów i poziom odniesienia dla wody. */
function dryHeight(x: number, z: number, h: number): number {
  const y = h + relief(x, z);
  return Math.max(y, Math.min(h, 9));
}

// ── woda ──

const STEP = 20;
export interface Water { name: string; kind: 'river' | 'stream'; xz: number[]; y: number[] }
export const WATERS: Water[] = [];
export interface PondShape extends LandPond { level: number; box: [number, number, number, number] }
export const PONDS: PondShape[] = [];
const waterGrid = new Grid<Seg>();
const pondGrid = new Grid<PondShape>();
/** pół szerokości płaskiego dna i brzegu */
const BED = { river: 22, stream: 12 } as const;
const BANK = { river: 38, stream: 27 } as const;
export const WATER_HALF = { river: 36, stream: 26 } as const;
let ready = false;

function resample(pts: Pts): number[] {
  const out = [pts[0][0], pts[0][1]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / STEP));
    for (let k = 1; k <= n; k++) out.push(lerp(ax, bx, k / n), lerp(az, bz, k / n));
  }
  // łagodne zakola i drobne meandry
  const n = out.length / 2;
  for (let pass = 0; pass < 24; pass++) {
    for (let i = 2; i < out.length - 2; i++) out[i] = out[i] * 0.5 + (out[i - 2] + out[i + 2]) * 0.25;
  }
  for (let i = 4; i < n - 4; i++) {
    const w = Math.sin(i * 0.23 + out[1]) * 12 + Math.sin(i * 0.071) * 16;
    const dx = out[i * 2 + 2] - out[i * 2 - 2], dz = out[i * 2 + 3] - out[i * 2 - 1];
    const l = Math.hypot(dx, dz) || 1;
    out[i * 2] -= (dz / l) * w;
    out[i * 2 + 1] += (dx / l) * w;
  }
  return out;
}

export function prepareLand(): void {
  if (ready) return;
  ready = true;
  const c = cfg!;
  for (const line of ROAD_LINES) {
    const half = ROAD_HALF[line.kind];
    for (let i = 0; i < line.n - 1; i++) {
      addRoad(line.xz[i * 2], line.xz[i * 2 + 1], line.xz[i * 2 + 2], line.xz[i * 2 + 3], half);
    }
  }
  for (const road of c.roads) {
    for (let i = 1; i < road.pts.length; i++) {
      const [ax, az] = road.pts[i - 1];
      const [bx, bz] = road.pts[i];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 100));
      for (let k = 0; k < n; k++) addRoad(lerp(ax, bx, k / n), lerp(az, bz, k / n), lerp(ax, bx, (k + 1) / n), lerp(az, bz, (k + 1) / n), road.half);
    }
  }
  const keeps: Array<readonly [number, number, number]> = [
    ...c.keeps,
    ...WILD_KEEP,
    ...WILD_PLACES.map((p) => [p.x, p.z, p.r] as const),
    ...WILD_LAKES.map((l) => [l.x, l.z, l.r + 30] as const),
    ...LAND_HOUSES.map(([x, z]) => [x, z, 16] as const),
    [(LAND_ALLOTMENTS.x0 + LAND_ALLOTMENTS.x1) / 2, (LAND_ALLOTMENTS.z0 + LAND_ALLOTMENTS.z1) / 2, 180],
  ];
  for (const k of keeps) keepGrid.add(k[0] - k[2] - 190, k[0] + k[2] + 190, k[1] - k[2] - 190, k[1] + k[2] + 190, k);

  // woda: poziom lustra idzie z prądem tylko w dół
  const lines: Array<[string, 'river' | 'stream', Pts]> = [
    [LAND_RIVER.name, 'river', LAND_RIVER.pts],
    ...LAND_STREAMS.map((s) => [s.name, 'stream', s.pts] as [string, 'stream', Pts]),
  ];
  // najpierw przebieg wszystkich wód (rzeźba omija ich doliny), potem poziomy
  const reach = 150;
  lines.forEach(([name, kind, pts], wi) => {
    const xz = resample(pts);
    const n = xz.length / 2;
    WATERS.push({ name, kind, xz, y: new Array<number>(n).fill(0) });
    for (let i = 0; i < n - 1; i++) {
      const s: Seg = { ax: xz[i * 2], az: xz[i * 2 + 1], bx: xz[i * 2 + 2], bz: xz[i * 2 + 3], half: 0, line: wi, i };
      waterGrid.add(Math.min(s.ax, s.bx) - reach, Math.max(s.ax, s.bx) + reach, Math.min(s.az, s.bz) - reach, Math.max(s.az, s.bz) + reach, s);
    }
  });
  for (const { kind, xz, y } of WATERS) {
    let level = Infinity;
    for (let i = 0; i < y.length; i++) {
      const h = dryHeight(xz[i * 2], xz[i * 2 + 1], c.sample(xz[i * 2], xz[i * 2 + 1]));
      const free = h - (kind === 'river' ? 1.6 : 1);
      level = kind === 'river' ? Math.min(level, free) : clamp(Math.min(level, free), free - 12, free);
      y[i] = Math.max(6.1, level);
    }
    // ujście: ostatnie odcinki strumienia schodzą do lustra rzeki
    if (kind === 'stream') {
      const end = xz.length - 2;
      const river = WATERS[0];
      let best = 80 * 80;
      let at = -1;
      for (let i = 0; i < river.xz.length; i += 2) {
        const d = (river.xz[i] - xz[end]) ** 2 + (river.xz[i + 1] - xz[end + 1]) ** 2;
        if (d < best) {
          best = d;
          at = i / 2;
        }
      }
      if (at >= 0) for (let k = 0; k < y.length && k < 24; k++) y[y.length - 1 - k] = lerp(river.y[at] + 0.02, y[y.length - 1 - k], smooth(k / 24));
    }
  }
  for (const p of LAND_PONDS) {
    let level = Infinity;
    for (const [x, z] of p.poly) level = Math.min(level, dryHeight(x, z, c.sample(x, z)));
    level = Math.max(6.1, Math.min(level, dryHeight(p.x, p.z, c.sample(p.x, p.z))) - 0.5);
    const xs = p.poly.map((q) => q[0]), zs = p.poly.map((q) => q[1]);
    const box: [number, number, number, number] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const shape: PondShape = { ...p, level, box };
    PONDS.push(shape);
    pondGrid.add(box[0] - 80, box[1] + 80, box[2] - 80, box[3] + 80, shape);
  }
}

function addRoad(ax: number, az: number, bx: number, bz: number, half: number): void {
  roadGrid.add(Math.min(ax, bx) - ROAD_REACH, Math.max(ax, bx) + ROAD_REACH, Math.min(az, bz) - ROAD_REACH, Math.max(az, bz) + ROAD_REACH, { ax, az, bx, bz, half, line: 0, i: 0 });
}

const wet = { d: Infinity, y: 0, kind: 'river' as 'river' | 'stream' };

/** Najbliższa płynąca woda (wspólny obiekt wyniku). */
export function nearFlow(x: number, z: number): typeof wet {
  wet.d = Infinity;
  const c = waterGrid.at(x, z);
  if (!c) return wet;
  for (const s of c) {
    const h = segDist(x, z, s);
    const kind = WATERS[s.line].kind;
    // rzeka ma pierwszeństwo przy ujściach
    if (h.d - BED[kind] < wet.d - BED[wet.kind]) {
      wet.d = h.d;
      wet.kind = kind;
      wet.y = lerp(WATERS[s.line].y[s.i], WATERS[s.line].y[s.i + 1], h.t);
    }
  }
  return wet;
}

/** Odległość od lustra stawu (ujemna w wodzie) albo Infinity. */
export function pondDist(x: number, z: number): number {
  const c = pondGrid.at(x, z);
  let best = Infinity;
  if (c) for (const p of c) {
    if (x < p.box[0] - 60 || x > p.box[1] + 60 || z < p.box[2] - 60 || z > p.box[3] + 60) continue;
    best = Math.min(best, polyDist(x, z, p.poly));
  }
  return best;
}

/** Lustro rzeki, strumienia, stawu albo zalewu poza doliną Przypławia; -Infinity na suchym lądzie. */
export function openWater(x: number, z: number): number {
  let y = -Infinity;
  const f = nearFlow(x, z);
  if (f.d < WATER_HALF[f.kind]) y = f.y;
  const c = pondGrid.at(x, z);
  if (c) for (const p of c) {
    if (x < p.box[0] || x > p.box[1] || z < p.box[2] || z > p.box[3]) continue;
    if (polyDist(x, z, p.poly) < 6) y = Math.max(y, p.level);
  }
  const solanka = nearLine(RIVER_LINE, x, z, 40);
  if (solanka.d < 33) y = Math.max(y, solanka.y);
  const pond = nearPond(x, z);
  if (pond.d < 6) y = Math.max(y, pondLevels[pond.i]);
  for (const l of WILD_LAKES) {
    if (Math.abs(x - l.x) > l.r * 2 || Math.abs(z - l.z) > l.r * 2 || polyDist(x, z, l.poly) > 20) continue;
    y = Math.max(y, lakeLevelOf(l, cfg?.lake(l.x, l.z) ?? -Infinity));
  }
  return y;
}

/** Odległość od linii brzegowej dowolnej wody (ujemna w wodzie). */
export function waterEdge(x: number, z: number): number {
  const f = nearFlow(x, z);
  const flow = f.d === Infinity ? Infinity : f.d - (f.kind === 'river' ? 31 : 19);
  return Math.min(flow, pondDist(x, z) - 3);
}

/** Wysokość terenu z krajobrazem; `h` to teren świata przed nim. */
export function landHeight(x: number, z: number, h: number): number {
  if (!cfg) return h;
  prepareLand();
  let y = dryHeight(x, z, h);

  const f = nearFlow(x, z);
  if (f.d < 150) {
    const L = f.y;
    const bed = BED[f.kind], bank = BANK[f.kind];
    const depth = f.kind === 'river' ? 2.1 : 0.9;
    const lip = f.kind === 'river' ? 0.9 : 0.65;
    const outer = bank + clamp((y - L) * 4.5, 26, 105);
    if (f.d < outer) {
      let carved: number;
      if (f.d < bed) carved = L - depth;
      else if (f.d < bank) carved = lerp(L - depth, L + lip, (f.d - bed) / (bank - bed));
      else carved = lerp(L + lip, y, smooth((f.d - bank) / (outer - bank)));
      // strumień przechodzi pod drogą przepustem: nasyp zostaje
      if (f.kind === 'stream') carved = lerp(y, carved, smooth((roadEdge(x, z) - 4) / 14));
      // rzeka: poza samym mostem droga idzie nasypem, żeby nie było uskoku w dolinie
      else carved = lerp(carved, y, (1 - smooth((roadEdge(x, z) - 4) / 26)) * smooth((f.d - 38) / 8));
      y = carved;
    }
  }

  const c = pondGrid.at(x, z);
  if (c) for (const p of c) {
    if (x < p.box[0] - 75 || x > p.box[1] + 75 || z < p.box[2] - 75 || z > p.box[3] + 75) continue;
    const sd = polyDist(x, z, p.poly);
    const L = p.level;
    const outer = 12 + clamp((y - L) * 4.5, 22, 62);
    if (sd >= outer) continue;
    let carved: number;
    if (sd < -6) carved = L - 0.6 - Math.min(1.1, (-6 - sd) / 14);
    else if (sd < 12) carved = lerp(L - 0.6, L + 0.6, (sd + 6) / 18);
    else carved = lerp(L + 0.6, y, smooth((sd - 12) / (outer - 12)));
    y = lerp(y, carved, smooth((roadEdge(x, z) - 3) / 10));
  }
  return y;
}

/** Odległość od osi samej rzeki: przy ujściu strumienia `nearFlow` wskazuje strumień i most urywał się przed brzegiem. */
export function riverDist(x: number, z: number): number {
  let best = Infinity;
  const c = waterGrid.at(x, z);
  if (c) for (const s of c) if (WATERS[s.line].kind === 'river') best = Math.min(best, segDist(x, z, s).d);
  return best;
}

/** Koniec pokładu i długość najazdu, licząc od osi rzeki (m). */
export const DECK_END = 62, DECK_RAMP = 55;

/** Pokład mostu nad Kłosówką: droga idzie dalej na swoim poziomie, a za mostem najazd schodzi do gruntu `ground`. */
export function landDeck(x: number, z: number, ground = -Infinity): number | null {
  if (!cfg || !ready || z < 3300 || z > 5300) return null;
  const d = riverDist(x, z);
  if (d > DECK_END + DECK_RAMP || roadEdge(x, z) > 0.9) return null;
  const deck = dryHeight(x, z, cfg.sample(x, z)) + 0.12;
  if (d <= DECK_END) return deck;
  // rzadka siatka gruntu gubi wąski nasyp i za mostem zostawał próg
  return ground > -Infinity && ground < deck ? lerp(deck, ground, smooth((d - DECK_END) / DECK_RAMP)) : null;
}

// ── lasy i zarośla ──

interface WoodBox extends LandWood { box: [number, number, number, number] }
const woodGrid = new Grid<WoodBox>();
for (const w of LAND_WOODS) {
  const xs = w.poly.map((p) => p[0]), zs = w.poly.map((p) => p[1]);
  const box: [number, number, number, number] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  woodGrid.add(box[0] - 40, box[1] + 40, box[2] - 40, box[3] + 40, { ...w, box });
}

const woodOut = { kind: null as LandWood['kind'] | null, d: 0 };

/** W którym lesie leży punkt i jak głęboko (d > 0 od brzegu). Poszarpany brzeg z szumu. */
export function woodAt(x: number, z: number): typeof woodOut {
  woodOut.kind = null;
  woodOut.d = 0;
  const c = woodGrid.at(x, z);
  if (!c) return woodOut;
  const jx = x + (noise(x / 45, z / 45, 411) - 0.5) * 46;
  const jz = z + (noise(x / 45, z / 45, 412) - 0.5) * 46;
  for (const w of c) {
    if (jx < w.box[0] || jx > w.box[1] || jz < w.box[2] || jz > w.box[3] || !pointInPoly(jx, jz, w.poly)) continue;
    woodOut.kind = w.kind;
    woodOut.d = -polyDist(jx, jz, w.poly);
    break;
  }
  return woodOut;
}

// ── pola ──

/** Czy rosną tu uprawy (pole, nie miedza, nie woda, las ani droga). */
export function standingCrop(x: number, z: number): number {
  const p = plotAt(x, z);
  if (!p.inside || p.edge < 4.5 || landMask(x, z) < 0.6) return -1;
  if (roadEdge(x, z) < 7 || waterEdge(x, z) < 26 || woodAt(x, z).kind || nearKeep(x, z, 4)) return -1;
  return p.crop;
}

// ── kolory i maska pól dla siatki terenu ──

const tint = new THREE.Color();

/** Ściółka, brzegi wody i łąki; zapisuje też atrybut `aField` dla shadera gruntu. */
export function landPaint(geo: THREE.BufferGeometry): void {
  if (!cfg) return;
  prepareLand();
  const pos = geo.getAttribute('position');
  const col = geo.getAttribute('color');
  /** x: pole malowane przez shader, y: naturalny grunt (murawa, glina, skała), z: dno wąwozu, -1 w lesie */
  const field = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const k = landMask(x, z);
    const wild = Math.max(k, wildMask(x, z));
    if (wild > 0.02) {
      const road = roadEdge(x, z);
      field[i * 3 + 1] = wild * smooth((road - 2) / 12) * smooth((x - coastX(z) - 260) / 120) * smooth(seaTownGap(x, z) / 60);
      field[i * 3 + 2] = woodAt(x, z).kind || inWildForest(x, z) ? -1 : ravineAt(x, z);
    }
    if (k <= 0.02) continue;
    c.fromBufferAttribute(col, i);
    const n = noise(x / 41, z / 41, 431);
    const farm = plotAt(x, z).inside;
    if (farm) c.set(0x56692f).lerp(tint.set(0x70783c), n);
    else {
      // plamy łąk: wyblakłe trawy, kwietne połacie, gołe łachy
      const m = noise(x / 150, z / 150, 432);
      if (m > 0.6) c.lerp(tint.set(0x8d8448), (m - 0.6) * 1.9 * k);
      else if (m < 0.34) c.lerp(tint.set(0x3c5524), (0.34 - m) * 2.2 * k);
      const s = noise(x / 37, z / 290, 433);
      if (s > 0.72) c.lerp(tint.set(0x7a6c48), (s - 0.72) * 2 * k);
    }
    const w = woodAt(x, z);
    if (w.kind) c.lerp(tint.set(w.kind === 'bor' ? 0x3b3a26 : w.kind === 'sad' ? 0x52682f : 0x42452a).lerp(new THREE.Color(0x5a4a2c), n * 0.6), smooth(w.d / 25) * 0.85);
    let e = waterEdge(x, z);
    if (e < 22) {
      // nasyp drogi nad przepustem porasta trawa, nie muł z dna
      const f = nearFlow(x, z);
      if (f.kind === 'stream' && f.d < 45) e += 22 * smooth((pos.getY(i) - f.y - 0.4) / 0.9);
    }
    if (e < 22) c.lerp(tint.set(e < 2 ? 0x55503a : 0x56642e), smooth((22 - e) / 14));
    col.setXYZ(i, c.r, c.g, c.b);
    field[i * 3] = farm && !w.kind ? k * smooth((e - 18) / 14) : 0;
  }
  geo.setAttribute('aField', new THREE.BufferAttribute(field, 3));
}

const linear = (hex: number): string => {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};

/** Pola liczone w pikselu: ostre granice działek, bruzdy w różnych kierunkach i miedze. */
export function patchFields<T extends THREE.Material>(mat: T): T {
  const base = mat.onBeforeCompile;
  const F = LAND_FIELDS;
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.vertexShader = 'attribute vec3 aField;\nvarying vec3 vLand;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLand = aField;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
varying vec3 vLand;
float lgHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float lgNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lgHash(i), lgHash(i + vec2(1.0, 0.0)), f.x), mix(lgHash(i + vec2(0.0, 1.0)), lgHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float lfHash(int ix, int iz, int salt) {
  uint h = (uint(ix) * 374761393u) ^ (uint(iz) * 668265263u) ^ (uint(salt + 1) * 1442695041u);
  h = (h ^ (h >> 13u)) * 1274126177u;
  return float(h ^ (h >> 16u)) / 4294967296.0;
}
const vec2 lfRiver[${LAND_RIVER.pts.length}] = vec2[](${LAND_RIVER.pts.map(([px, pz]) => `vec2(${px.toFixed(1)}, ${pz.toFixed(1)})`).join(', ')});
float lfBend(vec2 p) {
  float r = lfRiver[0].y;
  for (int i = 1; i < ${LAND_RIVER.pts.length}; i++) {
    vec2 a = lfRiver[i - 1], b = lfRiver[i];
    if (p.x <= a.x && p.x >= b.x) { r = mix(b.y, a.y, (p.x - b.x) / (a.x - b.x)); break; }
    if (p.x < b.x) r = b.y;
  }
  return (r - 4300.0) * max(0.0, 1.0 - abs(p.y - r) / 2200.0);
}
vec4 lfPlot(vec2 p) {
  vec2 q = vec2((p.x + 46.0 * sin(p.y / 210.0 + 1.3) + 22.0 * sin(p.y / 77.0)) / ${F.cellX.toFixed(1)},
                (p.y - lfBend(p) + 38.0 * sin(p.x / 260.0) + 18.0 * sin(p.x / 91.0 + 2.0)) / ${F.cellZ.toFixed(1)});
  ivec2 b = ivec2(floor(q));
  float d1 = 1e9, d2 = 1e9;
  ivec2 id = b;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    ivec2 c = b + ivec2(i, j);
    vec2 s = vec2(c) + 0.15 + 0.7 * vec2(lfHash(c.x, c.y, 421), lfHash(c.x, c.y, 422));
    float d = length((q - s) * vec2(${F.cellX.toFixed(1)}, ${F.cellZ.toFixed(1)}));
    if (d < d1) { d2 = d1; d1 = d; id = c; } else if (d < d2) d2 = d;
  }
  return vec4(min(6.0, floor(lfHash(id.x, id.y, 423) * 7.0)), lfHash(id.x, id.y, 424) * 3.14159265, (d2 - d1) * 0.5, lfHash(id.x, id.y, 425));
}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  float vField = vLand.x;
  float wildK = vLand.y * (1.0 - vField);
  if (wildK > 0.01) {
    vec2 p = vAtPos.xz;
    float far = length(vAtPos - cameraPosition);
    float near = 1.0 - smoothstep(60.0, 190.0, far);
    float n0 = lgNoise(p / 61.0), n1 = lgNoise(p / 17.0 + 7.0), n2 = lgNoise(p / 4.3);
    float n3 = near > 0.0 ? lgNoise(p / 0.9) : 0.5;
    n2 = mix(0.5, n2, 1.0 - smoothstep(300.0, 700.0, far));
    float up = inverseTransformDirection(normalize(vNormal), viewMatrix).y;
    float tilt = sqrt(max(0.0, 1.0 - up * up)) / max(up, 0.1) + (n1 - 0.5) * 0.09 + (n2 - 0.5) * 0.07;
    // łąka: kępy soczystej i wypłowiałej trawy zamiast jednej barwy
    vec3 base = diffuseColor.rgb;
    base *= 0.80 + 0.26 * n0 + 0.18 * n1 + (n2 - 0.5) * 0.22 + (n3 - 0.5) * 0.24 * near;
    base = mix(base, base * vec3(1.28, 1.12, 0.72), smoothstep(0.52, 0.8, n1 * 0.6 + n0 * 0.4) * 0.6);
    // zbocze: sucha murawa, wyżej w stromiźnie odsłonięta glina, na końcu skała w warstwach
    float forest = max(0.0, -vLand.z);
    vec3 grit = vec3(1.0);
    #ifdef USE_MAP
      grit = mix(vec3(1.0), sampledDiffuseColor.rgb * 1.25, 0.75);
    #endif
    float fine = far < 60.0 ? (lgNoise(p / 0.23) - 0.5) * (1.0 - smoothstep(18.0, 60.0, far)) : 0.0;
    float dry = smoothstep(0.13, 0.27, tilt) * (1.0 - forest);
    base = mix(base, ${linear(0x7d7a45)} * grit * (0.72 + 0.5 * n2 + 0.3 * (n3 - 0.5) + 0.25 * fine), dry * 0.5);
    // glina wychodzi płatami: kępy darni trzymają się nawet stromizny
    float bare = smoothstep(0.33, 0.45, tilt + (n1 - 0.5) * 0.16 + (n2 - 0.5) * 0.14 + (n3 - 0.5) * 0.10 * near) * (1.0 - forest * 0.75);
    vec3 clay = mix(${linear(0x75603f)}, ${linear(0x978159)}, n1) * grit * (0.72 + 0.4 * n2 + 0.42 * (n3 - 0.5) * near + 0.4 * fine);
    // skała: nieregularne, pofalowane warstwy z cienkimi spękaniami
    float lay = vAtPos.y + dot(p, vec2(0.05, -0.035)) + n1 * 2.6 + n2 * 0.9;
    float s1 = lgNoise(vec2(dot(p, vec2(0.71, 0.70)) / 9.0, lay / 0.95)), s2 = lgNoise(vec2(dot(p, vec2(0.66, -0.75)) / 2.4, lay / 0.36));
    float soft = smoothstep(0.35, 1.1, fwidth(lay));
    s1 = mix(s1, 0.5, soft * 0.6);
    s2 = mix(s2, 0.5, soft);
    float crack = 1.0 - smoothstep(0.02, 0.10 + fwidth(s1), abs(s1 - 0.42));
    vec3 stone = mix(${linear(0x686356)}, ${linear(0xa09680)}, clamp(s1 * 0.75 + s2 * 0.5 - 0.12, 0.0, 1.0)) * grit * (0.80 + 0.32 * n2 + 0.4 * (n3 - 0.5) * near + 0.35 * fine);
    stone *= 1.0 - 0.42 * crack * (1.0 - soft);
    // mech i trawa na półkach skalnych
    stone = mix(stone, base, smoothstep(0.62, 0.78, s1 * 0.5 + n2 * 0.6) * 0.6);
    clay = mix(clay, stone, smoothstep(0.47, 0.60, tilt + (n1 - 0.5) * 0.28 + (n2 - 0.5) * 0.24 + (n3 - 0.5) * 0.1 * near));
    base = mix(base, clay, bare);
    // dno wąwozu trzyma wilgoć
    base = mix(base, ${linear(0x35491f)} * (0.75 + 0.5 * n2), smoothstep(0.55, 1.0, vLand.z) * (1.0 - bare) * 0.7);
    // las: ściółka z igieł i liści, a na niej poduchy mchu
    if (forest > 0.02) {
      float moss = smoothstep(0.50, 0.68, n2 * 0.55 + n1 * 0.45 + (n3 - 0.5) * 0.25);
      vec3 duff = mix(${linear(0x4a3a24)}, ${linear(0x6b5230)}, n1) * (0.72 + 0.5 * n3 + 0.45 * fine);
      float litter = 1.0 - smoothstep(12.0, 34.0, far);
      if (litter > 0.0) {
        for (int k = 0; k < 2; k++) {
          vec2 q = p / (k == 0 ? 0.17 : 0.11) + float(k) * 7.3;
          vec2 id = floor(q);
          float h1 = lgHash(id), h2 = lgHash(id + 31.7), a = h1 * 6.283;
          vec2 f = fract(q) - 0.5 - (vec2(h2, lgHash(id + 71.1)) - 0.5) * 0.4;
          f = vec2(f.x * cos(a) - f.y * sin(a), f.x * sin(a) + f.y * cos(a)) * vec2(1.0, 2.1);
          float leaf = (1.0 - smoothstep(0.26, 0.36, length(f))) * step(0.35, h2);
          vec3 lc = mix(${linear(0x7d5a2a)}, ${linear(0xa0803c)}, h1);
          lc = mix(lc, ${linear(0x6e3a20)}, step(0.8, h2));
          duff = mix(duff, lc * (0.8 + 0.4 * abs(f.x)), leaf * litter * 0.75);
        }
      }
      vec3 pad = mix(${linear(0x3d4d1e)}, ${linear(0x66752c)}, n3) * (0.8 + 0.6 * fine + 0.2 * n2);
      base = mix(base, mix(duff, pad, moss * 0.8), forest * (1.0 - bare) * 0.8);
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, base, wildK);
  }
  if (vField > 0.01) {
    vec2 p = vAtPos.xz;
    vec4 pl = lfPlot(p);
    int crop = int(pl.x);
    vec3 cc = ${linear(CROP_COLORS[0])};
    ${CROP_COLORS.slice(1).map((hex, i) => `if (crop == ${i + 1}) cc = ${linear(hex)};`).join('\n    ')}
    float along = dot(p, vec2(cos(pl.y), sin(pl.y)));
    float period = crop == 4 ? 3.2 : crop == 2 ? 4.0 : crop == 3 ? 2.4 : 2.0;
    float px = fwidth(along) / period;
    float row = sin(along * 6.2831853 / period);
    // z bliska bruzdy, z daleka szersze pasy przejazdów — bez migotania
    float furrow = row * (crop == 4 ? 0.24 : 0.13) * (1.0 - smoothstep(0.18, 0.42, px));
    float tram = smoothstep(0.82, 1.0, sin(along * 6.2831853 / 21.0)) * 0.13 * (1.0 - smoothstep(0.15, 0.4, fwidth(along) / 21.0));
    float blot = sin(p.x / 23.0 + sin(p.y / 31.0) * 2.0) * sin(p.y / 19.0 + pl.w * 9.0);
    cc *= (0.86 + pl.w * 0.3) * (1.0 + furrow - tram + blot * 0.06);
    float mied = 1.0 - smoothstep(2.2, 4.2 + fwidth(pl.z), pl.z);
    cc = mix(cc, ${linear(0x536b2c)} * (0.9 + blot * 0.12), mied);
    #ifdef USE_MAP
      cc *= sampledDiffuseColor.rgb;
    #endif
    diffuseColor.rgb = mix(diffuseColor.rgb, cc, vField);
  }
  // obrzeże doliny: słomiana trawa przechodzi płatami w zieleń województwa, bez szwu wzdłuż granicy siatek
  float brim = max(abs(vAtPos.x), abs(vAtPos.z));
  if (brim < 1620.0) {
    vec2 p = vAtPos.xz;
    float n = lgNoise(p / 23.0) * 0.6 + lgNoise(p / 6.1) * 0.4, blade = lgNoise(p / 0.7) * 0.6 + lgNoise(p / 0.21) * 0.4;
    float k = 1.0 - smoothstep(-0.10, 0.10, (brim - 1400.0) / 200.0 - n * 1.05 + 0.12);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(${linear(0x5d5a26)}, ${linear(0x918542)}, blade) * (0.8 + 0.4 * n), k * 0.9);
  }`);
  };
  mat.customProgramCacheKey = () => 'land-fields3';
  return mat;
}
