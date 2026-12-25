/**
 * MountainZoneBuilder.ts — Góra Solna (1015 m) na zachód od Osady Szyb-7.
 *
 * Wysokość gruntu daje `getMountainZoneHeight` (null = poza strefą), pokłady wieży i podłogę
 * schroniska `getMountainDeckHeight`. Droga serpentynowa liczona jest raz przy imporcie
 * (deterministycznie) i ta sama linia rzeźbi teren, szutrową wstęgę i mostki.
 *
 * Kolizje: pasmo GROUND działa na ziemi, pasmo DECK na wyższych kondygnacjach wieży
 * (silnik przełącza się na DECK, gdy podłoga jest > 0,4 m nad terenem).
 */

import * as THREE from 'three';
import { mottleGround } from './weathering';
import { alpinePlants, treeKit, type TreeItem } from './landTrees';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DECK, GROUND, type CollisionWorld } from './Collision';
import { landGridSpan } from './CapitalWorldBuilder';
import { getHighwayZoneHeight } from './HighwayZoneBuilder';
import { applyAtmosphere, farFog } from './Shaders';

export const MOUNTAIN_TRAILHEAD = { x: -125, z: -2495 } as const;
export const MOUNTAIN_SUMMIT = { x: -1250, z: -2550, y: 1015 } as const;
export const MOUNTAIN_BOUNDS = { minX: -2250, maxX: -95, minZ: -3550, maxZ: -1550 } as const;
/** Środek klatki schodowej wieży; taras widokowy leży na wschód od niej (x + 8 … x + 14). */
export const MOUNTAIN_TOWER = { x: -1286, z: -2567, y: 1015, deckY: 1035 } as const;
export const MOUNTAIN_SHELTER = { x: -1276, z: -2541, y: 1015.2 } as const;

const BASE_Y = 11.2;
const TOP_Y = MOUNTAIN_SUMMIT.y;
const SX = MOUNTAIN_SUMMIT.x;
const SZ = MOUNTAIN_SUMMIT.z;
const EXT = { minX: -2260, maxX: -105, minZ: -3560, maxZ: -1540 } as const;
/** Siatka gór: kafle po ok. 200 m, gęste (48) przy drodze i potokach, rzadkie (16) gdzie indziej. */
const CHUNKS_X = 11;
const CHUNKS_Z = 10;
const CHUNK_W = (EXT.maxX - EXT.minX) / CHUNKS_X;
const CHUNK_D = (EXT.maxZ - EXT.minZ) / CHUNKS_Z;
const FINE = 48;
const COARSE = 16;

// ─────────────────────────────────────────────────────────────────────────────
//  Matematyka i szum
// ─────────────────────────────────────────────────────────────────────────────

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const smooth = (v: number): number => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const rectDist = (x: number, z: number, x0: number, x1: number, z0: number, z1: number): number =>
  Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix: number, iz: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Szum wartościowy −1…1. */
function noise(x: number, z: number): number {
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

// ─────────────────────────────────────────────────────────────────────────────
//  Masyw: stożek o wklęsłym profilu
// ─────────────────────────────────────────────────────────────────────────────

const FOOT_Y = 20;
const R_TOP = 55;
const R_FOOT = 1150;
const PROFILE = 1.35;

const coneHeight = (r: number): number =>
  FOOT_Y + (TOP_Y - FOOT_Y) * Math.pow(1 - clamp((r - R_TOP) / (R_FOOT - R_TOP), 0, 1), PROFILE);

const coneRadius = (y: number): number =>
  R_TOP + (1 - Math.pow(clamp((y - FOOT_Y) / (TOP_Y - FOOT_Y), 0, 1), 1 / PROFILE)) * (R_FOOT - R_TOP);

// ─────────────────────────────────────────────────────────────────────────────
//  Droga serpentynowa
// ─────────────────────────────────────────────────────────────────────────────

export interface MountainRoadPoint {
  x: number;
  z: number;
  y: number;
  /** długość drogi od postoju [m] */
  s: number;
}

const ROAD_CORE = 4.5;
const ROAD_HALF = 3.75;
const TURN_R = 17;
const FLAT_START = 45;

function traceRoad(): MountainRoadPoint[] {
  const raw: Array<[number, number]> = [];
  const lead: Array<[number, number]> = [
    [-125, -2495], [-140, -2497], [-152, -2506], [-161, -2524], [-167, -2560], [-171, -2610], [-179, -2660], [-206, -2696], [-244, -2712],
  ];
  const step = 4;
  const add = (x: number, z: number): void => {
    const last = raw[raw.length - 1];
    if (!last) {
      raw.push([x, z]);
      return;
    }
    const d = Math.hypot(x - last[0], z - last[1]);
    const n = Math.max(1, Math.round(d / step));
    for (let i = 1; i <= n; i++) raw.push([last[0] + ((x - last[0]) * i) / n, last[1] + ((z - last[1]) * i) / n]);
  };
  for (const [x, z] of lead) add(x, z);
  const corner = raw.length - 1;

  const grade = 0.238;
  let s = 0;
  for (let i = 1; i < raw.length; i++) s += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]);
  const yAt = (len: number): number => BASE_Y + Math.max(0, len - FLAT_START) * grade;
  let [x, z] = raw[raw.length - 1];
  let r = Math.hypot(x - SX, z - SZ);
  let th = Math.atan2(z - SZ, x - SX);
  let dir = 1;
  for (let guard = 0; guard < 4000 && yAt(s) < TOP_Y && r > 66; guard++) {
    if (dir * th > Math.min(1.55, 235 / r)) {
      // serpentyna: półokrąg w stronę szczytu
      const tx = -Math.sin(th) * dir;
      const tz = Math.cos(th) * dir;
      const nx = -Math.cos(th);
      const nz = -Math.sin(th);
      for (let k = 1; k <= 12; k++) {
        const a = (k / 12) * Math.PI;
        add(x + (tx * Math.sin(a) + nx * (1 - Math.cos(a))) * TURN_R, z + (tz * Math.sin(a) + nz * (1 - Math.cos(a))) * TURN_R);
      }
      s += Math.PI * TURN_R;
      [x, z] = raw[raw.length - 1];
      r = Math.hypot(x - SX, z - SZ);
      th = Math.atan2(z - SZ, x - SX);
      dir = -dir;
      continue;
    }
    const inward = clamp((coneRadius(yAt(s)) - r) / 30, -0.7, -0.02);
    r += inward * step;
    th += (dir * Math.sqrt(1 - inward * inward) * step) / r;
    x = SX + Math.cos(th) * r;
    z = SZ + Math.sin(th) * r;
    add(x, z);
    s += step;
  }
  add(SX + Math.cos(th) * 40, SZ + Math.sin(th) * 40);
  add(SX, SZ);

  // pierwsza agrafka: łuk zamiast ostrego załamania, na którym jezdnia się rozdzierała
  {
    const back = 6, [cx, cz] = raw[corner], a = raw[corner - back], b = raw[corner + back];
    const unit = (q: [number, number]): [number, number] => { const l = Math.hypot(q[0] - cx, q[1] - cz); return [(q[0] - cx) / l, (q[1] - cz) / l]; };
    const u = unit(a), v = unit(b);
    const half = Math.acos(clamp(u[0] * v[0] + u[1] * v[1], -1, 1)) / 2;
    const reach = 23, r0 = reach * Math.tan(half);
    const m = unit([cx + u[0] + v[0], cz + u[1] + v[1]]);
    const ox = cx + (m[0] * r0) / Math.sin(half), oz = cz + (m[1] * r0) / Math.sin(half);
    const from = Math.atan2(cz + u[1] * reach - oz, cx + u[0] * reach - ox);
    const turn = Math.atan2(cz + v[1] * reach - oz, cx + v[0] * reach - ox) - from;
    const sweep = Math.atan2(Math.sin(turn), Math.cos(turn));
    const steps = Math.ceil((Math.abs(sweep) * r0) / 2.5);
    const arc: Array<[number, number]> = [];
    for (let k = 0; k <= steps; k++) arc.push([ox + Math.cos(from + (sweep * k) / steps) * r0, oz + Math.sin(from + (sweep * k) / steps) * r0]);
    raw.splice(corner - back, back * 2 + 1, ...arc);
  }

  const len: number[] = [0];
  for (let i = 1; i < raw.length; i++) len.push(len[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  let end = raw.findIndex(([px, pz], i) => i > lead.length && Math.hypot(px - SX, pz - SZ) <= 76);
  if (end < 0) end = raw.length - 1;
  return raw.map(([px, pz], i) => ({
    x: px,
    z: pz,
    y: i >= end ? TOP_Y : BASE_Y + (TOP_Y - BASE_Y) * clamp((len[i] - FLAT_START) / (len[end] - FLAT_START), 0, 1),
    s: len[i],
  }));
}

/** Cała droga od postoju na szczyt (próbki co ~4 m). */
export const MOUNTAIN_ROAD: ReadonlyArray<MountainRoadPoint> = traceRoad();

const SEG_CELL = 32;
const SEG_REACH = 40;
const cellKey = (cx: number, cz: number): number => (cx + 512) * 4096 + (cz + 512);
const segCells = new Map<number, number[]>();
for (let i = 0; i + 1 < MOUNTAIN_ROAD.length; i++) {
  const a = MOUNTAIN_ROAD[i];
  const b = MOUNTAIN_ROAD[i + 1];
  const pad = SEG_REACH + ROAD_CORE;
  for (let cx = Math.floor((Math.min(a.x, b.x) - pad) / SEG_CELL); cx <= Math.floor((Math.max(a.x, b.x) + pad) / SEG_CELL); cx++) {
    for (let cz = Math.floor((Math.min(a.z, b.z) - pad) / SEG_CELL); cz <= Math.floor((Math.max(a.z, b.z) + pad) / SEG_CELL); cz++) {
      const key = cellKey(cx, cz);
      const list = segCells.get(key);
      if (list) list.push(i);
      else segCells.set(key, [i]);
    }
  }
}

const road = { d: Infinity, y: 0 };

/** Najbliższa odległość od osi drogi i gładko uśredniona wysokość; false = drogi nie ma w pobliżu. */
function queryRoad(x: number, z: number): boolean {
  const list = segCells.get(cellKey(Math.floor(x / SEG_CELL), Math.floor(z / SEG_CELL)));
  road.d = Infinity;
  if (!list) return false;
  let sum = 0;
  let weights = 0;
  for (let k = 0; k < list.length; k++) {
    const a = MOUNTAIN_ROAD[list[k]];
    const b = MOUNTAIN_ROAD[list[k] + 1];
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const t = clamp(((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz || 1), 0, 1);
    const d = Math.hypot(x - a.x - vx * t, z - a.z - vz * t);
    if (d < road.d) road.d = d;
    const e = Math.max(0, d - ROAD_CORE);
    if (e >= SEG_REACH) continue;
    const f = 1 - e / SEG_REACH;
    const w = (f * f) / (d * d * d * d + 0.05);
    sum += (a.y + (b.y - a.y) * t) * w;
    weights += w;
  }
  if (weights <= 0) return false;
  road.y = sum / weights;
  return true;
}

// zgrubne pole odległości od drogi: przy trasie masyw jest gładszy (mniejsze wykopy)
const DF_CELL = 10;
const DF_W = Math.ceil((EXT.maxX - EXT.minX) / DF_CELL) + 2;
const DF_H = Math.ceil((EXT.maxZ - EXT.minZ) / DF_CELL) + 2;
const DF_MAX = 120;
const roadField = new Float32Array(DF_W * DF_H).fill(DF_MAX);
for (const p of MOUNTAIN_ROAD) {
  const ci = Math.round((p.x - EXT.minX) / DF_CELL);
  const cj = Math.round((p.z - EXT.minZ) / DF_CELL);
  const n = DF_MAX / DF_CELL;
  for (let i = Math.max(0, ci - n); i <= Math.min(DF_W - 1, ci + n); i++) {
    for (let j = Math.max(0, cj - n); j <= Math.min(DF_H - 1, cj + n); j++) {
      const d = Math.hypot(EXT.minX + i * DF_CELL - p.x, EXT.minZ + j * DF_CELL - p.z);
      if (d < roadField[i + j * DF_W]) roadField[i + j * DF_W] = d;
    }
  }
}

function roadDistanceCoarse(x: number, z: number): number {
  const u = clamp((x - EXT.minX) / DF_CELL, 0, DF_W - 1.001);
  const v = clamp((z - EXT.minZ) / DF_CELL, 0, DF_H - 1.001);
  const i = Math.floor(u);
  const j = Math.floor(v);
  const fu = u - i;
  const fv = v - j;
  const k = i + j * DF_W;
  return (
    (roadField[k] * (1 - fu) + roadField[k + 1] * fu) * (1 - fv) +
    (roadField[k + DF_W] * (1 - fu) + roadField[k + DF_W + 1] * fu) * fv
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Masyw bez drogi i strumyków
// ─────────────────────────────────────────────────────────────────────────────

function bump(x: number, z: number, cx: number, cz: number, amp: number, sigma: number): number {
  return amp * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (sigma * sigma));
}

function massif(x: number, z: number): number {
  const r = Math.hypot(x - SX, z - SZ);
  if (r <= R_TOP) return TOP_Y;
  const th = Math.atan2(z - SZ, x - SX);
  const fade = smooth((r - 70) / 180);
  const calm = 0.12 + 0.88 * smooth((roadDistanceCoarse(x, z) - 8) / 100);
  // promieniste granie i żleby + chropowatość
  const rib = Math.sin(th * 7 + noise(x / 260, z / 260) * 2.2) * 46 + Math.sin(th * 17 + r / 190) * 14;
  const rough = noise(x / 150, z / 150) * 34 + noise(x / 61 + 9, z / 61) * 13 + noise(x / 19, z / 19 + 5) * 3.5;
  let h = coneHeight(r);
  h += (rib * (1 - smooth((r - 820) / 330)) + rough) * fade * calm;
  // boczne wierzchołki z przełęczami (zachód i północ) oraz urwisko pod zachodnią ścianą
  const west = smooth((SX - x + 60) / 260);
  h += (bump(x, z, -1700, -2950, 250, 210) + bump(x, z, -1840, -2180, 190, 230) + bump(x, z, -930, -3230, 150, 200)) * fade * calm;
  h -= 70 * west * Math.exp(-((r - 330) ** 2) / 3600) * calm * fade;
  return clamp(h, 6, TOP_Y - 4 * smooth((r - R_TOP) / 30));
}

const FOOT_REACH = 120;
/** Masyw z dopasowaniem do Osady Szyb-7 i autostrady na wschodzie. */
function foothill(x: number, z: number): number {
  let h = massif(x, z);
  if (x < -240) {
    // żleby opadają od skraju autostrady łagodnie; bez tego na granicy stała ściana do 28 m
    const w = (1 - smooth((-240 - x) / FOOT_REACH)) * smooth((z + 2640) / 80);
    return w > 0 ? h + (foothill(-240, z) - h) * w : h;
  }
  const hw = getHighwayZoneHeight(x, z);
  h = BASE_Y + (h - BASE_Y) * smooth(rectDist(x, z, -150, -105, -2560, -2430) / 95);
  const east = smooth((-105 - x) / 75);
  // na północ od strefy autostrady zbocze podnosi się od jej krawędzi stopniowo, bez progu w poprzek
  const rim = hw === null && z < -2640 && z > -2720 ? getHighwayZoneHeight(x, -2640) : null;
  const free = Math.min(h, 60);
  const edge = hw ?? (rim === null ? free : rim + (free - rim) * smooth((-2640 - z) / 80));
  h = edge + (h - edge) * east;
  // grunt autostrady nigdy nie może przebijać zbocza
  if (hw !== null && hw > BASE_Y) h = Math.max(h, hw + 0.25 * east);
  return h;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Strumyki
// ─────────────────────────────────────────────────────────────────────────────

const R_STREAM0 = 150;
const R_STEP = 4;
const BANK = 30;

interface Stream {
  th0: number;
  r1: number;
  floor: Float32Array;
}

const streamAngle = (s: Stream, r: number): number => s.th0 + 0.022 * Math.sin(r / 57 + s.th0 * 9) + 0.009 * Math.sin(r / 23);

/** Liczone przy pierwszym użyciu: wysokość przy autostradzie jest gotowa dopiero po wczytaniu jej modułu. */
let streamList: Stream[] | null = null;
const streams = (): Stream[] => (streamList ??= [
  { th0: -0.19, r1: 990 },
  { th0: 0.115, r1: 1010 },
  { th0: 2.45, r1: 900 },
].map(({ th0, r1 }) => {
  const s: Stream = { th0, r1, floor: new Float32Array(Math.ceil((r1 - R_STREAM0) / R_STEP) + 1) };
  let low = Infinity;
  for (let i = 0; i < s.floor.length; i++) {
    const r = R_STREAM0 + i * R_STEP;
    const th = streamAngle(s, r);
    const depth = 11 * smooth((r - R_STREAM0) / 90) * (1 - 0.75 * smooth((r - r1 + 90) / 90));
    low = Math.min(low, foothill(SX + Math.cos(th) * r, SZ + Math.sin(th) * r) - depth);
    s.floor[i] = low;
  }
  return s;
}));

function streamFloor(s: Stream, r: number): number {
  const u = clamp((r - R_STREAM0) / R_STEP, 0, s.floor.length - 1.001);
  const i = Math.floor(u);
  return s.floor[i] + (s.floor[i + 1] - s.floor[i]) * (u - i);
}

const streamHit = { d: Infinity, floor: 0 };

/** Poprzeczna odległość od najbliższego strumyka i wysokość jego dna. */
function queryStream(x: number, z: number): boolean {
  streamHit.d = Infinity;
  const r = Math.hypot(x - SX, z - SZ);
  if (r < R_STREAM0 || r > 1040) return false;
  const th = Math.atan2(z - SZ, x - SX);
  for (const s of streams()) {
    if (r > s.r1) continue;
    const d = Math.abs(wrap(th - streamAngle(s, r))) * r;
    if (d < streamHit.d) {
      streamHit.d = d;
      streamHit.floor = streamFloor(s, r);
    }
  }
  return streamHit.d < BANK;
}

/** Żleb potoku: jego strome boki są jedyną drogą na górę, bo w dół zamyka go nasyp mostu. */
export const inMountainGully = (x: number, z: number): boolean => queryStream(x, z);

/** Teren z żlebami, jeszcze bez drogi. */
function carved(x: number, z: number): number {
  const h = foothill(x, z);
  if (!queryStream(x, z)) return h;
  const floor = streamHit.floor;
  return floor + (h - floor) * smooth((streamHit.d - 3.5) / (BANK - 3.5));
}

// ─────────────────────────────────────────────────────────────────────────────
//  Publiczne wysokości
// ─────────────────────────────────────────────────────────────────────────────

function groundHeight(x: number, z: number): number {
  if (x >= -150 && z >= -2560 && z <= -2430) return BASE_Y;
  const r = Math.hypot(x - SX, z - SZ);
  if (r <= 50) return TOP_Y;
  let h = carved(x, z);
  if (queryRoad(x, z)) {
    const e = Math.max(0, road.d - ROAD_CORE);
    const blend = clamp(Math.abs(h - road.y) * 0.9, 10, SEG_REACH - 2);
    h = road.y + (h - road.y) * smooth(e / blend);
  }
  if (r < 64) h = TOP_Y + (h - TOP_Y) * smooth((r - 50) / 14);
  return h;
}

/** Miejsce na runo i trawę: 0 poza strefą, −1 na drodze, w potoku i na podwórzach, 1 las, 2 hala. */
export function mountainCover(x: number, z: number, y: number): number {
  if (getMountainZoneHeight(x, z) === null) return 0;
  if ((queryRoad(x, z) && road.d < 6.2) || (queryStream(x, z) && streamHit.d < 3.6) || y < BASE_Y + 1.2 || Math.hypot(x - SX, z - SZ) < 58) return -1;
  return y < 700 ? 1 : 2;
}

export function getMountainZoneHeight(x: number, z: number): number | null {
  if (x > EXT.maxX || x < EXT.minX || z < EXT.minZ || z > EXT.maxZ) return null;
  return surfaceHeight(x, z);
}

let fineSet: Set<number> | null = null;
/** Kafle z gęstą siatką: przy drodze i w żlebach. */
function fineChunks(): Set<number> {
  if (fineSet) return fineSet;
  const fine = (fineSet = new Set<number>());
  const mark = (x: number, z: number): void => {
    for (const dx of [-14, 0, 14]) {
      for (const dz of [-14, 0, 14]) {
        const i = clamp(Math.floor((x + dx - EXT.minX) / CHUNK_W), 0, CHUNKS_X - 1);
        const j = clamp(Math.floor((z + dz - EXT.minZ) / CHUNK_D), 0, CHUNKS_Z - 1);
        fine.add(i + j * CHUNKS_X);
      }
    }
  };
  for (const p of MOUNTAIN_ROAD) mark(p.x, p.z);
  for (const s of streams()) {
    for (let r = R_STREAM0; r <= s.r1; r += 40) mark(SX + Math.cos(streamAngle(s, r)) * r, SZ + Math.sin(streamAngle(s, r)) * r);
  }
  return fine;
}

let crossingList: Crossing[] | null = null;
/** Mostki (liczone raz, przy pierwszym pytaniu o wysokość). */
const crossingsOf = (): Crossing[] => (crossingList ??= findCrossings());
const chunkNodes: Array<Float32Array | undefined> = [];
/** Szerokość przejścia z wstęgi drogi (leży wyżej) na siatkę gruntu obok niej. */
const ROAD_EDGE = 1;
/** Widoczny grunt: dokładnie trójkąty siatki gór; tylko jezdnia idzie po gładkiej niwelecie swojej wstęgi. */
function surfaceHeight(x: number, z: number): number {
  const off = queryRoad(x, z) ? road.d - ROAD_HALF - 0.2 : Infinity;
  if (off >= ROAD_EDGE) return gridHeight(x, z);
  const lane = groundHeight(x, z);
  return off <= 0 ? lane : lane + (gridHeight(x, z) - lane) * (off / ROAD_EDGE);
}

function gridHeight(x: number, z: number): number {
  const u = (x - EXT.minX) / CHUNK_W, v = (z - EXT.minZ) / CHUNK_D;
  const ci = clamp(Math.floor(u), 0, CHUNKS_X - 1), cj = clamp(Math.floor(v), 0, CHUNKS_Z - 1), key = ci + cj * CHUNKS_X;
  const n = fineChunks().has(key) ? FINE : COARSE, row = n + 1;
  const nodes = (chunkNodes[key] ??= new Float32Array(row * row).fill(NaN));
  const node = (a: number, b: number): number => {
    const h = nodes[b * row + a];
    return Number.isNaN(h) ? (nodes[b * row + a] = nodeHeight(ci, cj, a, b, n, crossingsOf())) : h;
  };
  const pu = (u - ci) * n, pv = (v - cj) * n;
  const a = clamp(Math.floor(pu), 0, n - 1), b = clamp(Math.floor(pv), 0, n - 1);
  const fu = pu - a, fv = pv - b, right = node(a + 1, b), down = node(a, b + 1);
  if (fu + fv <= 1) {
    const h = node(a, b);
    return h + (right - h) * fu + (down - h) * fv;
  }
  const h = node(a + 1, b + 1);
  return h + (down - h) * (1 - fu) + (right - h) * (1 - fv);
}

export function isInsideMountainBounds(x: number, z: number): boolean {
  return x >= MOUNTAIN_BOUNDS.minX && x <= MOUNTAIN_BOUNDS.maxX && z >= MOUNTAIN_BOUNDS.minZ && z <= MOUNTAIN_BOUNDS.maxZ;
}

// Wieża: dwubiegowe schody (tor A: z < 0, rośnie na wschód; tor B: z > 0, na zachód),
// siedem biegów po 2,5 m do 17,5 m, ósmy wychodzi na taras obok klatki (pod nim tylko ziemia).
const FLIGHT_RISE = 2.5;
const STEP_UP = 0.8;
const SHELTER_HX = 7;
const SHELTER_HZ = 5;

export function getMountainDeckHeight(x: number, z: number, currentY: number): number | null {
  const sx = x - MOUNTAIN_SHELTER.x;
  const sz = z - MOUNTAIN_SHELTER.z;
  if (Math.abs(sx) <= SHELTER_HX && Math.abs(sz) <= SHELTER_HZ) {
    return currentY > TOP_Y - 1.5 && currentY < TOP_Y + 3 ? MOUNTAIN_SHELTER.y : null;
  }
  const lx = x - MOUNTAIN_TOWER.x;
  const lz = z - MOUNTAIN_TOWER.z;
  if (lx < -4 || lx > 14 || Math.abs(lz) > 4.5) return null;
  const reach = currentY - MOUNTAIN_TOWER.y + STEP_UP;
  let best = 0;
  const level = (h: number): void => {
    if (h <= reach && h > best) best = h;
  };
  if (lx > 8) level(20);
  else if (Math.abs(lz) <= 2.2) {
    if (lx > 4) {
      if (lz <= 0) level(17.5 + FLIGHT_RISE * ((lx - 4) / 4));
    } else if (lx < -2) {
      for (let k = 2; k <= 6; k += 2) level(k * FLIGHT_RISE);
    } else if (lx > 2) {
      for (let k = 1; k <= 7; k += 2) level(k * FLIGHT_RISE);
    } else if (lz <= 0) {
      for (let k = 0; k <= 6; k += 2) level(FLIGHT_RISE * (k + (lx + 2) / 4));
    } else {
      for (let k = 1; k <= 5; k += 2) level(FLIGHT_RISE * (k + (2 - lx) / 4));
      level(17.5);
    }
  }
  return best > 0 ? MOUNTAIN_TOWER.y + best : null;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Materiały i scalanie
// ─────────────────────────────────────────────────────────────────────────────

export { farFog };

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function speckle(seed: number, base: number, amp: number, dots: number): THREE.CanvasTexture {
  return canvasTexture(256, 256, (g) => {
    const rnd = makeRng(seed);
    g.fillStyle = `rgb(${base},${base},${base})`;
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < dots; i++) {
      const v = Math.round(base + (rnd() - 0.5) * amp);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 4, 1 + rnd() * 3);
    }
  }, true);
}

function waterTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 256, (g) => {
    const rnd = makeRng(88);
    g.fillStyle = '#4f6f70';
    g.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 260; i++) {
      const x = rnd() * 128;
      const y = rnd() * 256;
      const len = 8 + rnd() * 34;
      g.fillStyle = `rgba(${200 + rnd() * 55},245,255,${0.12 + rnd() * 0.4})`;
      g.fillRect(x, y, 1 + rnd() * 3, len);
      g.fillRect(x, y - 256, 1 + rnd() * 3, len);
    }
  }, true);
}

export function makeMaterials() {
  const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}, tile = 3, seeThrough = true): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...o });
    m.userData.tile = tile;
    return farFog(m, seeThrough);
  };
  const grain = speckle(19, 225, 95, 4200);
  const gravel = speckle(23, 205, 150, 6500);
  const water = waterTexture();
  return {
    water,
    ground: mottleGround(std(0xffffff, { map: grain, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }, 7, false), 'min(min(p.x + 2260.0, p.y + 3560.0), min(-1540.0 - p.y + max(p.x + 230.0, 0.0), -105.0 - p.x + max(p.y + 2620.0, 0.0)))'),
    road: std(0x8a806c, { map: gravel, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }, 3, false),
    stream: std(0xffffff, { map: water, vertexColors: true, roughness: 0.12, metalness: 0.15, emissive: 0x0a1614, transparent: true, opacity: 0.88, side: THREE.DoubleSide }, 3, false),
    wood: std(0x7a5a3c, { map: grain }, 1.5),
    plank: std(0x9a7850, { map: grain }, 1.5),
    darkWood: std(0x4a3524, { map: grain }, 1.5),
    stone: std(0x8b867d, { map: gravel, flatShading: true }, 1.6),
    roof: std(0x6e3428, { map: grain, side: THREE.DoubleSide }, 1.2),
    iron: std(0x3c3f41, { metalness: 0.5, roughness: 0.6 }),
    brass: std(0xb58a3e, { metalness: 0.6, roughness: 0.4 }),
    cloth: std(0x9c2f26),
    white: std(0xe6e2d5),
    glass: std(0xbcd8e0, { transparent: true, opacity: 0.22, roughness: 0.08, depthWrite: false }),
    needle: std(0xffffff, { vertexColors: true, roughness: 1, flatShading: true }),
    rock: std(0x8d8880, { map: grain, flatShading: true }, 2),
    lamp: farFog(new THREE.MeshBasicMaterial({ color: 0xffd28a })),
    ember: farFog(new THREE.MeshBasicMaterial({ color: 0xff6a1a })),
  };
}

export type Materials = ReturnType<typeof makeMaterials>;

export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

/** Scalanie statycznych brył per materiał i kafel 320 m. */
export class Batch {
  private parts = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();

  add(mat: THREE.Material, src: THREE.BufferGeometry, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0, rz = 0): void {
    const geo = src.index ? src.toNonIndexed() : src.clone();
    geo.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
        new THREE.Vector3(sx, sy, sz),
      ),
    );
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    const tile = (mat.userData.tile as number) || 1;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const ax = Math.abs(nor.getX(i));
      const ay = Math.abs(nor.getY(i));
      const az = Math.abs(nor.getZ(i));
      const top = ay >= ax && ay >= az;
      uv[i * 2] = (top || az >= ax ? pos.getX(i) : pos.getZ(i)) / tile;
      uv[i * 2 + 1] = (top ? pos.getZ(i) : pos.getY(i)) / tile;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const key = `${mat.uuid}:${Math.floor(x / 320)}:${Math.floor(z / 320)}`;
    let part = this.parts.get(key);
    if (!part) this.parts.set(key, (part = { mat, geos: [] }));
    part.geos.push(geo);
  }

  box(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, rx = 0, rz = 0): void {
    this.add(mat, UNIT_BOX, x, y, z, w, h, d, ry, rx, rz);
  }

  cyl(mat: THREE.Material, x: number, y: number, z: number, rTop: number, rBot: number, h: number, seg = 8, rx = 0, rz = 0): void {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, seg);
    this.add(mat, g, x, y, z, 1, 1, 1, 0, rx, rz);
    g.dispose();
  }

  beam(mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, t: number): void {
    const dir = b.clone().sub(a);
    const len = dir.length();
    const g = new THREE.BoxGeometry(t, len, t);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    this.add(mat, g, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    g.dispose();
  }

  flush(into: THREE.Group): void {
    for (const part of this.parts.values()) {
      const merged = mergeGeometries(part.geos, false);
      for (const g of part.geos) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, part.mat);
      mesh.castShadow = !part.mat.transparent;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      into.add(mesh);
    }
    this.parts.clear();
  }
}

export interface Ctx {
  group: THREE.Group;
  batch: Batch;
  mats: Materials;
  collision: CollisionWorld;
}

interface Crossing {
  x: number;
  z: number;
  y: number;
  /** jednostkowy kierunek drogi */
  ux: number;
  uz: number;
}

const BRIDGE_HALF = 9;

/** Miejsca, w których droga przecina strumyk. */
function findCrossings(): Crossing[] {
  const out: Crossing[] = [];
  for (let i = 0; i + 1 < MOUNTAIN_ROAD.length; i++) {
    const a = MOUNTAIN_ROAD[i];
    const b = MOUNTAIN_ROAD[i + 1];
    const ra = Math.hypot(a.x - SX, a.z - SZ);
    const rb = Math.hypot(b.x - SX, b.z - SZ);
    for (const s of streams()) {
      if (ra < R_STREAM0 + 20 || ra > s.r1) continue;
      const da = wrap(Math.atan2(a.z - SZ, a.x - SX) - streamAngle(s, ra));
      const db = wrap(Math.atan2(b.z - SZ, b.x - SX) - streamAngle(s, rb));
      if (da * db > 0 || Math.abs(da - db) > 1) continue;
      const t = da / (da - db || 1);
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      if (out.some((c) => Math.hypot(c.x - x, c.z - z) < 24)) continue;
      out.push({ x, z, y: a.y + (b.y - a.y) * t, ux: (b.x - a.x) / len, uz: (b.z - a.z) / len });
    }
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Siatka terenu
// ─────────────────────────────────────────────────────────────────────────────


/** Wysokość samej bryły: pod wstęgą drogi obniżona, pod mostkami wycięte koryto. */
/** Ostatnie metry gór schodzą na proste odcinki siatki krain (oczko 20 m), żeby na szwie nie było uskoków. */
const SEAM = 40;
const seamNodes = new Map<string, number>();

/** Wysokość na samej krawędzi strefy; z niej bierze ją teren województwa. */
export function mountainSeamHeight(x: number, z: number): number {
  const key = `${x}:${z}`;
  let h = seamNodes.get(key);
  if (h === undefined) seamNodes.set(key, (h = seamLevel(x, z)));
  return h;
}

/** Brzeg wygładzony wzdłuż krawędzi: węzły gór co 12 m i krain co 20 m rozjeżdżają się na każdym ostrym garbie. */
function seamLevel(x: number, z: number): number {
  const alongZ = Math.min(Math.abs(x - EXT.minX), Math.abs(x - EXT.maxX)) < Math.min(Math.abs(z - EXT.minZ), Math.abs(z - EXT.maxZ));
  const room = alongZ ? Math.min(z - EXT.minZ, (Math.abs(x - EXT.maxX) < 1 ? -2640 : EXT.maxZ) - z) : Math.min(x - EXT.minX, (Math.abs(z - EXT.maxZ) < 1 ? -230 : EXT.maxX) - x);
  const reach = clamp(room, 0, 48);
  if (reach < 1) return groundHeight(x, z);
  let sum = 0, all = 0;
  for (let k = -4; k <= 4; k++) {
    const w = 5 - Math.abs(k), d = (k / 4) * reach;
    sum += (alongZ ? groundHeight(x, z + d) : groundHeight(x + d, z)) * w;
    all += w;
  }
  return sum / all;
}

function seamFix(x: number, z: number): number {
  // w narożniku działają dwa boki naraz: na samej krawędzi liczy się tylko jej poprawka
  const fixes: Array<[number, number]> = [];
  const side = (off: number, axis: 0 | 1, at: number, t: number, lo: number, hi: number, weight = 1): void => {
    if (off >= SEAM || weight <= 0) return;
    t = clamp(t, lo + 0.001, hi - 0.001);
    const [a, b] = landGridSpan(axis, t);
    const h = (v: number): number => (axis ? mountainSeamHeight(at, v) : mountainSeamHeight(v, at));
    const here = axis ? groundHeight(at, t) : groundHeight(t, at);
    fixes.push([h(a) + ((h(b) - h(a)) * (t - a)) / (b - a) - here, weight * (1 - smooth(Math.max(0, off) / SEAM))]);
  };
  side(x - EXT.minX, 1, EXT.minX, z, EXT.minZ, EXT.maxZ);
  // z pasem autostrady (wschód od z = −2640, południe od x = −230) góry mają osobne dopasowanie
  side(EXT.maxX - x, 1, EXT.maxX, z, EXT.minZ, -2640, smooth((-2640 - z) / 20));
  side(z - EXT.minZ, 0, EXT.minZ, x, EXT.minX, EXT.maxX);
  side(EXT.maxZ - z, 0, EXT.maxZ, x, EXT.minX, EXT.maxX, smooth((-205 - x) / 25));
  if (fixes.length < 2) return fixes.length ? fixes[0][0] * fixes[0][1] : 0;
  const [[f1, w1], [f2, w2]] = fixes, a = w1 * (1 - w2) + 1e-6, b = w2 * (1 - w1) + 1e-6;
  return ((f1 * a + f2 * b) / (a + b)) * Math.max(w1, w2);
}

function meshHeight(x: number, z: number, crossings: Crossing[]): number {
  const h = meshShape(x, z, crossings);
  return x < EXT.minX + SEAM || x > EXT.maxX - SEAM || z < EXT.minZ + SEAM || z > EXT.maxZ - SEAM ? h + seamFix(x, z) : h;
}

/** Węzeł kafla: na boku stykającym się z rzadszym kaflem gęsty kafel trzyma się jego trójkątów, bez uskoku. */
function nodeHeight(ci: number, cj: number, a: number, b: number, n: number, crossings: Crossing[]): number {
  const at = (q: number, r: number): number => meshHeight(EXT.minX + (ci + q / n) * CHUNK_W, EXT.minZ + (cj + r / n) * CHUNK_D, crossings);
  if (n === FINE) {
    const step = FINE / COARSE;
    const coarse = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < CHUNKS_X && j < CHUNKS_Z && !fineChunks().has(i + j * CHUNKS_X);
    const da = a % step, db = b % step;
    if (db && ((a === 0 && coarse(ci - 1, cj)) || (a === n && coarse(ci + 1, cj)))) return at(a, b - db) + ((at(a, b - db + step) - at(a, b - db)) * db) / step;
    if (da && ((b === 0 && coarse(ci, cj - 1)) || (b === n && coarse(ci, cj + 1)))) return at(a - da, b) + ((at(a - da + step, b) - at(a - da, b)) * da) / step;
  }
  return at(a, b);
}

function meshShape(x: number, z: number, crossings: Crossing[]): number {
  let h = groundHeight(x, z);
  if (queryRoad(x, z) && road.d < ROAD_HALF + 5.5 && !(x > -170 && h <= BASE_Y + 0.01)) h = Math.min(h, road.y) - 0.3;
  if (queryStream(x, z) && streamHit.d < 7) {
    const floor = streamHit.floor;
    for (const c of crossings) {
      if (Math.abs(c.x - x) < 14 && Math.abs(c.z - z) < 14 && Math.abs((x - c.x) * c.ux + (z - c.z) * c.uz) < BRIDGE_HALF - 2) {
        return Math.min(h, floor);
      }
    }
  }
  return h;
}

function buildTerrain(c: Ctx, crossings: Crossing[]): void {
  const fine = fineChunks();

  const forestLow = new THREE.Color(0x4c5a35);
  const forestHigh = new THREE.Color(0x555f3c);
  const dwarf = new THREE.Color(0x5b6236);
  const meadow = new THREE.Color(0x8d9150);
  const granite = new THREE.Color(0x85807a);
  const salt = new THREE.Color(0xcfccc2);
  const scree = new THREE.Color(0x9a9282);
  const bed = new THREE.Color(0x6b736e);
  const yard = new THREE.Color(0x6e624c);
  const col = new THREE.Color();

  const colorAt = (x: number, h: number, z: number, slope: number): void => {
    const n = noise(x / 37, z / 37);
    const y = h + n * 45;
    col.copy(forestLow);
    col.lerp(forestHigh, smooth((y - 340) / 80));
    col.lerp(dwarf, smooth((y - 650) / 60));
    col.lerp(meadow, smooth((y - 830) / 50));
    col.lerp(salt, smooth((y - 975) / 40) * 0.45);
    col.lerp(granite, smooth((slope - 1.0) / 0.55));
    col.lerp(salt, smooth((noise(x / 11, z / 90) - 0.45) / 0.3) * smooth((slope - 1.2) / 0.4) * smooth((h - 500) / 200));
    if (h < BASE_Y + 1.5) col.lerp(yard, smooth((BASE_Y + 1.5 - h) / 1.5));
    if (queryRoad(x, z)) col.lerp(scree, 1 - smooth((road.d - 5) / 7));
    if (queryStream(x, z)) col.lerp(bed, 1 - smooth((streamHit.d - 3) / 5));
    col.multiplyScalar(0.88 + 0.2 * noise(x / 9, z / 9) * 0.5 + 0.12 * noise(x / 3.3 + 7, z / 3.3));
  };

  for (let j = 0; j < CHUNKS_Z; j++) {
    for (let i = 0; i < CHUNKS_X; i++) {
      const n = fine.has(i + j * CHUNKS_X) ? FINE : COARSE;
      const x0 = EXT.minX + i * CHUNK_W;
      const z0 = EXT.minZ + j * CHUNK_D;
      const dx = CHUNK_W / n;
      const dz = CHUNK_D / n;
      const stride = n + 3;
      const heights = new Float32Array(stride * stride);
      for (let b = 0; b < stride; b++) {
        for (let a = 0; a < stride; a++) heights[a + b * stride] = nodeHeight(i, j, a - 1, b - 1, n, crossings);
      }
      const at = (a: number, b: number): number => heights[a + 1 + (b + 1) * stride];
      const pos: number[] = [];
      const nor: number[] = [];
      const colors: number[] = [];
      const uv: number[] = [];
      const index: number[] = [];
      const normal = new THREE.Vector3();
      for (let b = 0; b <= n; b++) {
        for (let a = 0; a <= n; a++) {
          const x = x0 + a * dx;
          const z = z0 + b * dz;
          const h = at(a, b);
          const gx = (at(a + 1, b) - at(a - 1, b)) / (2 * dx);
          const gz = (at(a, b + 1) - at(a, b - 1)) / (2 * dz);
          normal.set(-gx, 1, -gz).normalize();
          colorAt(x, h, z, Math.hypot(gx, gz));
          pos.push(x, h, z);
          nor.push(normal.x, normal.y, normal.z);
          colors.push(col.r, col.g, col.b);
          uv.push(x / 7, z / 7);
        }
      }
      const row = n + 1;
      for (let b = 0; b < n; b++) {
        for (let a = 0; a < n; a++) {
          const p = a + b * row;
          index.push(p, p + row, p + 1, p + 1, p + row, p + row + 1);
        }
      }
      // fartuch zakrywa szczeliny między kaflami o różnej gęstości i zamyka brzeg strefy
      const skirt = (ids: number[], outer: boolean): void => {
        const first = pos.length / 3;
        for (const id of ids) {
          const x = pos[id * 3];
          const z = pos[id * 3 + 2];
          pos.push(x, outer ? Math.min(pos[id * 3 + 1] - 40, 0) : pos[id * 3 + 1] - 7, z);
          nor.push(nor[id * 3], nor[id * 3 + 1], nor[id * 3 + 2]);
          colors.push(colors[id * 3], colors[id * 3 + 1], colors[id * 3 + 2]);
          uv.push(x / 7, z / 7);
        }
        for (let k = 0; k + 1 < ids.length; k++) {
          const a = ids[k];
          const b = ids[k + 1];
          const d = first + k;
          index.push(a, d, b, b, d, d + 1, a, b, d, b, d + 1, d);
        }
      };
      const line = Array.from({ length: row }, (_, k) => k);
      // od strony autostrady (x = maxX) brzeg styka się z jej gruntem, więc fartuch zostaje płytki
      skirt(line, j === 0);
      skirt(line.map((k) => k + n * row), j === CHUNKS_Z - 1);
      skirt(line.map((k) => k * row), i === 0);
      skirt(line.map((k) => n + k * row), false);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(index);
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, c.mats.ground);
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      c.group.add(mesh);
    }
  }
}

export function ribbon(group: THREE.Group, mat: THREE.Material, pos: number[], uv: number[], index: number[], colors?: number[]): void {
  if (!index.length) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (colors) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  group.add(mesh);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Droga i mostki
// ─────────────────────────────────────────────────────────────────────────────

function buildRoad(c: Ctx, crossings: Crossing[]): void {
  const pts = MOUNTAIN_ROAD;
  const across = [-ROAD_HALF, -ROAD_HALF / 2, 0, ROAD_HALF / 2, ROAD_HALF];
  const onBridge = (x: number, z: number): boolean => crossings.some((k) => Math.hypot(k.x - x, k.z - z) < BRIDGE_HALF - 1);
  const CHUNK = 90;
  for (let start = 0; start + 1 < pts.length; start += CHUNK) {
    const pos: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    const end = Math.min(pts.length - 1, start + CHUNK);
    for (let i = start; i <= end; i++) {
      const p = pts[i];
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / len;
      const nz = (b.x - a.x) / len;
      for (const o of across) {
        const x = p.x + nx * o;
        const z = p.z + nz * o;
        pos.push(x, groundHeight(x, z) + 0.1, z);
        uv.push(o / 3, p.s / 3);
      }
      if (i === end || (onBridge(p.x, p.z) && onBridge(pts[i + 1].x, pts[i + 1].z))) continue;
      const row = (i - start) * across.length;
      for (let k = 0; k + 1 < across.length; k++) {
        const q = row + k;
        index.push(q, q + 1, q + across.length, q + 1, q + across.length + 1, q + across.length);
      }
    }
    ribbon(c.group, c.mats.road, pos, uv, index);
  }

  // słupki od strony przepaści i kamienne kopczyki co 250 m
  const posts: THREE.Matrix4[] = [];
  let nextCairn = 250;
  for (let i = 2; i < pts.length - 2; i += 3) {
    const p = pts[i];
    if (p.s < 120 || Math.hypot(p.x - SX, p.z - SZ) < 75) continue;
    const a = pts[i - 1];
    const b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    let nx = -(b.z - a.z) / len;
    let nz = (b.x - a.x) / len;
    if (groundHeight(p.x + nx * 14, p.z + nz * 14) > groundHeight(p.x - nx * 14, p.z - nz * 14)) {
      nx = -nx;
      nz = -nz;
    }
    const x = p.x + nx * 4.2;
    const z = p.z + nz * 4.2;
    queryRoad(x, z);
    if (road.d < 3.9 || onBridge(p.x, p.z)) continue;
    posts.push(matrixAt(x, surfaceHeight(x, z) + 0.35, z));
    if (p.s >= nextCairn) {
      nextCairn += 250;
      const cx = p.x - nx * 5;
      const cz = p.z - nz * 5;
      const cy = surfaceHeight(cx, cz);
      c.batch.add(c.mats.stone, new THREE.DodecahedronGeometry(0.55, 0), cx, cy + 0.3, cz);
      c.batch.add(c.mats.stone, new THREE.DodecahedronGeometry(0.34, 0), cx, cy + 0.95, cz);
      c.batch.box(c.mats.cloth, cx, cy + 1.34, cz, 0.3, 0.14, 0.08, Math.atan2(nx, nz));
    }
  }
  addInstanced(c.group, new THREE.BoxGeometry(0.16, 0.9, 0.16), c.mats.white, posts, false);

  // mostki: deski na wysokości drogi, kamienne przyczółki i barierki
  for (const k of crossings) {
    const ry = Math.atan2(k.ux, k.uz);
    const nx = -k.uz;
    const nz = k.ux;
    const slope = (() => {
      queryRoad(k.x + k.ux * BRIDGE_HALF, k.z + k.uz * BRIDGE_HALF);
      const hi = road.y;
      queryRoad(k.x - k.ux * BRIDGE_HALF, k.z - k.uz * BRIDGE_HALF);
      return (hi - road.y) / (BRIDGE_HALF * 2);
    })();
    const pitch = -Math.atan(slope);
    const yAt = (s: number): number => k.y + slope * s;
    for (let s = -BRIDGE_HALF + 0.35; s < BRIDGE_HALF; s += 0.7) {
      c.batch.box(c.mats.plank, k.x + k.ux * s, yAt(s) - 0.02, k.z + k.uz * s, ROAD_HALF * 2 + 0.6, 0.18, 0.64, ry, pitch);
    }
    for (const side of [-1, 1]) {
      const ox = nx * side * (ROAD_HALF + 0.15);
      const oz = nz * side * (ROAD_HALF + 0.15);
      c.batch.box(c.mats.darkWood, k.x + ox, k.y - 0.45, k.z + oz, 0.4, 0.55, BRIDGE_HALF * 2, ry, pitch);
      c.batch.box(c.mats.darkWood, k.x + ox, k.y + 1.05, k.z + oz, 0.16, 0.14, BRIDGE_HALF * 2, ry, pitch);
      for (let s = -BRIDGE_HALF; s <= BRIDGE_HALF; s += 3) {
        c.batch.box(c.mats.darkWood, k.x + ox + k.ux * s, yAt(s) + 0.55, k.z + oz + k.uz * s, 0.18, 1.1, 0.18, ry);
      }
      c.collision.addBox(k.x + ox, k.z + oz, k.ux, k.uz, BRIDGE_HALF, 0.14, GROUND);
    }
    for (const end of [-1, 1]) {
      const s = end * (BRIDGE_HALF - 1);
      c.batch.box(c.mats.stone, k.x + k.ux * s, yAt(s) - 4.2, k.z + k.uz * s, ROAD_HALF * 2 + 1, 8, 2, ry);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Woda
// ─────────────────────────────────────────────────────────────────────────────

function buildStreams(c: Ctx): (t: number) => void {
  const foam: number[] = [];
  const foamSpeed: Array<{ s: Stream; r: number; off: number; phase: number }> = [];
  const rnd = makeRng(515);
  const white = new THREE.Color(0xf4fbff);
  const deep = new THREE.Color(0x7f9c94);
  const tmp = new THREE.Color();
  for (const s of streams()) {
    const pos: number[] = [];
    const uv: number[] = [];
    const colors: number[] = [];
    const index: number[] = [];
    let run = 0;
    let row = 0;
    for (let r = R_STREAM0 + 14; r <= s.r1; r += 4, row++) {
      const th = streamAngle(s, r);
      const slope = (streamFloor(s, r - 4) - streamFloor(s, r + 4)) / 8;
      const half = 1.5 + 1.7 * smooth((r - R_STREAM0) / 600);
      const y = streamFloor(s, r) + 0.45;
      tmp.copy(deep).lerp(white, smooth((slope - 0.55) / 0.7));
      run += Math.hypot(4, slope * 4);
      for (const side of [-1, 0, 1]) {
        const a = th + (side * half) / r;
        pos.push(SX + Math.cos(a) * r, y + (side ? -0.08 : 0.04), SZ + Math.sin(a) * r);
        uv.push(side * 0.5 + 0.5, -run / 9);
        colors.push(tmp.r, tmp.g, tmp.b);
      }
      if (row > 0) {
        const q = (row - 1) * 3;
        for (let k = 0; k < 2; k++) index.push(q + k, q + k + 1, q + k + 3, q + k + 1, q + k + 4, q + k + 3);
      }
      // piana na kaskadach
      if (slope > 0.75 && rnd() < 0.5) {
        foamSpeed.push({ s, r, off: (rnd() - 0.5) * half * 1.6, phase: rnd() });
        foam.push(0, 0, 0);
      }
    }
    ribbon(c.group, c.mats.stream, pos, uv, index, colors);
  }

  const dot = canvasTexture(32, 32, (g) => {
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
  });
  const geo = new THREE.BufferGeometry();
  const array = new Float32Array(foam);
  geo.setAttribute('position', new THREE.BufferAttribute(array, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({ map: dot, color: 0xe8f4f8, size: 1.7, transparent: true, opacity: 0.55, depthWrite: false }));
  c.group.add(points);

  const update = (t: number): void => {
    c.mats.water.offset.y = (t * 0.75) % 1;
    foamSpeed.forEach((f, i) => {
      const age = (t * 0.9 + f.phase) % 1;
      const r = f.r + age * 7;
      const a = streamAngle(f.s, r) + f.off / r;
      array[i * 3] = SX + Math.cos(a) * r;
      array[i * 3 + 1] = streamFloor(f.s, r) + 0.6 + Math.sin(age * Math.PI) * 0.6;
      array[i * 3 + 2] = SZ + Math.sin(a) * r;
    });
    geo.attributes.position.needsUpdate = true;
  };
  update(0);
  geo.computeBoundingSphere();
  if (geo.boundingSphere) geo.boundingSphere.radius += 10;
  return update;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Roślinność i głazy
// ─────────────────────────────────────────────────────────────────────────────

export function tint(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const k = new THREE.Color(hex);
  const n = geo.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([k.r, k.g, k.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export function grassGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    parts.push(
      tint(new THREE.ConeGeometry(0.07, 0.75, 3).translate(0, 0.37, 0).rotateZ(0.45).rotateY(a), i % 2 ? 0xb4a862 : 0x8c9148),
    );
  }
  return mergeGeometries(parts)!;
}

export function matrixAt(x: number, y: number, z: number, ry = 0, s = 1, sy = s): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
    new THREE.Vector3(s, sy, s),
  );
}

/** InstancedMesh pocięty na kafle 320 m, żeby frustum culling działał. */
export function addInstanced(into: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], cast: boolean): void {
  const cells = new Map<string, THREE.Matrix4[]>();
  for (const m of list) {
    const key = `${Math.floor(m.elements[12] / 320)}:${Math.floor(m.elements[14] / 320)}`;
    const cell = cells.get(key);
    if (cell) cell.push(m);
    else cells.set(key, [m]);
  }
  for (const cell of cells.values()) {
    const im = new THREE.InstancedMesh(geo, mat, cell.length);
    cell.forEach((m, i) => im.setMatrixAt(i, m));
    im.computeBoundingSphere();
    im.castShadow = cast;
    im.receiveShadow = true;
    im.matrixAutoUpdate = false;
    into.add(im);
  }
}

interface Flora {
  /** null: świerki ze wspólnego zestawu drzew */
  geo: THREE.BufferGeometry | null;
  mat: THREE.Material;
  count: number;
  minY: number;
  maxY: number;
  scale: [number, number];
  /** promień kolizji przy skali 1 (0 = przechodnie) */
  solid: number;
  sink: number;
  cast: boolean;
}

function buildNature(c: Ctx): void {
  const rnd = makeRng(1015);
  const { dwarf, dwarfMat, rock: boulder, rockMat } = alpinePlants();
  const flora: Flora[] = [
    { geo: null, mat: c.mats.needle, count: 6500, minY: 15, maxY: 380, scale: [0.85, 1.7], solid: 0.28, sink: 0.4, cast: true },
    { geo: null, mat: c.mats.needle, count: 2200, minY: 380, maxY: 680, scale: [0.55, 1.1], solid: 0.28, sink: 0.4, cast: true },
    { geo: dwarf, mat: dwarfMat, count: 420, minY: 680, maxY: 850, scale: [0.8, 1.7], solid: 0.7, sink: 0.15, cast: true },
    { geo: boulder, mat: rockMat, count: 90, minY: 680, maxY: 850, scale: [0.7, 2.8], solid: 0.8, sink: 0.1, cast: true },
    { geo: boulder, mat: rockMat, count: 220, minY: 850, maxY: 1014, scale: [0.6, 3.4], solid: 0.8, sink: 0.2, cast: true },
    { geo: boulder, mat: rockMat, count: 160, minY: 40, maxY: 680, scale: [0.5, 2.4], solid: 0.8, sink: 0.25, cast: false },
    { geo: grassGeometry(), mat: c.mats.needle, count: 900, minY: 830, maxY: 1016, scale: [0.6, 1.4], solid: 0, sink: 0.05, cast: false },
  ];
  const trees = new Map<string, TreeItem[]>();
  for (const f of flora) {
    const list: THREE.Matrix4[] = [];
    let planted = 0;
    for (let tries = 0; planted < f.count && tries < f.count * 60; tries++) {
      let x: number;
      let z: number;
      if (rnd() < 0.62) {
        // gęściej przy drodze: tam patrzy gracz
        const p = MOUNTAIN_ROAD[Math.floor(rnd() * MOUNTAIN_ROAD.length)];
        const a = rnd() * Math.PI * 2;
        const d = 8 + rnd() * rnd() * 90;
        x = p.x + Math.cos(a) * d;
        z = p.z + Math.sin(a) * d;
      } else {
        const a = rnd() < 0.7 ? (rnd() - 0.5) * 2.4 : rnd() * Math.PI * 2;
        const r = 40 + Math.sqrt(rnd()) * 1090;
        x = SX + Math.cos(a) * r;
        z = SZ + Math.sin(a) * r;
      }
      if (x < EXT.minX + 10 || x > -190 || z < EXT.minZ + 10 || z > EXT.maxZ - 10) continue;
      // lasy płatami, z polanami między nimi
      if (!f.geo && noise(x / 120, z / 120) * 1.4 + 0.45 < rnd()) continue;
      const scale = f.scale[0] + rnd() * rnd() * (f.scale[1] - f.scale[0]);
      const clear = f.solid * scale;
      const y = surfaceHeight(x, z);
      if (y < f.minY || y >= f.maxY) continue;
      if (queryRoad(x, z) && road.d < 6.5 + clear + (f.solid ? 0.8 : 0)) continue;
      if (queryStream(x, z) && streamHit.d < 4 + clear) continue;
      if (Math.hypot(x - SX, z - SZ) < 58 && (f.solid > 0 || rectDist(x, z, MOUNTAIN_TOWER.x - 5, MOUNTAIN_TOWER.x + 15, MOUNTAIN_TOWER.z - 6, MOUNTAIN_TOWER.z + 6) < 1 || rectDist(x, z, MOUNTAIN_SHELTER.x - 8, MOUNTAIN_SHELTER.x + 9, MOUNTAIN_SHELTER.z - 6, MOUNTAIN_SHELTER.z + 6) < 1)) continue;
      // drzewa nie rosną na ścianach
      if (f.maxY <= 850 && f.geo !== boulder && Math.hypot(groundHeight(x + 2, z) - y, groundHeight(x, z + 2) - y) > 3.4) continue;
      planted++;
      if (f.geo) list.push(matrixAt(x, y - f.sink * scale, z, rnd() * Math.PI * 2, scale, scale * (0.8 + rnd() * 0.4)));
      else {
        const key = `${Math.floor(x / 400)}:${Math.floor(z / 400)}`;
        (trees.get(key) ?? trees.set(key, []).get(key)!).push({ x, y: y - 0.2, z, s: scale * 0.85, kind: y < 300 && rnd() < 0.22 ? 'brzoza' : 'swierk' });
      }
      if (f.solid > 0) c.collision.addCircle(x, z, clear, GROUND);
    }
    if (f.geo) addInstanced(c.group, f.geo, f.mat, list, f.cast);
  }
  for (const list of trees.values()) c.group.add(treeKit().wood(list, { mountain: true }).group);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Tablice i postój
// ─────────────────────────────────────────────────────────────────────────────

export function signBoard(c: Ctx, lines: string[], x: number, y: number, z: number, w: number, h: number, ry: number): void {
  const pw = 1024;
  const ph = Math.round((pw * h) / w);
  const tex = canvasTexture(pw, ph, (g) => {
    g.fillStyle = '#5a3d25';
    g.fillRect(0, 0, pw, ph);
    g.strokeStyle = '#e8d9b0';
    g.lineWidth = 8;
    g.strokeRect(12, 12, pw - 24, ph - 24);
    g.fillStyle = '#f3e7c4';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const size = Math.min((ph * 0.7) / lines.length, (pw * 1.6) / Math.max(...lines.map((l) => l.length)));
    g.font = `bold ${size}px "Arial Narrow", "DejaVu Sans Condensed", Arial, sans-serif`;
    lines.forEach((line, i) => g.fillText(line, pw / 2, ph / 2 + (i - (lines.length - 1) / 2) * size * 1.15, pw * 0.92));
  });
  const mat = farFog(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.28 }));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  c.group.add(m);
  c.batch.box(c.mats.darkWood, x - Math.sin(ry) * 0.07, y, z - Math.cos(ry) * 0.07, w + 0.16, h + 0.16, 0.1, ry);
}

export function bench(c: Ctx, x: number, y: number, z: number, ry: number): void {
  c.batch.box(c.mats.plank, x, y + 0.46, z, 2, 0.09, 0.5, ry);
  c.batch.box(c.mats.plank, x - Math.sin(ry) * 0.28, y + 0.85, z - Math.cos(ry) * 0.28, 2, 0.34, 0.07, ry);
  for (const s of [-0.8, 0.8]) c.batch.box(c.mats.darkWood, x + Math.cos(ry) * s, y + 0.3, z - Math.sin(ry) * s, 0.12, 0.6, 0.45, ry);
  c.collision.addBox(x, z, Math.cos(ry), -Math.sin(ry), 1.0, 0.32, GROUND);
}

function buildTrailhead(c: Ctx): void {
  const { x, z } = MOUNTAIN_TRAILHEAD;
  const flat = (mat: THREE.Material, cx: number, cz: number, w: number, d: number, ry: number, lift: number): void => {
    const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
    c.batch.add(mat, g, cx, BASE_Y + lift, cz, 1, 1, 1, ry);
    g.dispose();
  };
  flat(c.mats.road, x - 1, z, 18, 16, 0, 0.06);
  // ścieżka od uliczki osady
  const path: Array<[number, number]> = [[-55, -2481], [-61, -2473], [-90, -2477], [-118, -2492]];
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, az] = path[i];
    const [bx, bz] = path[i + 1];
    flat(c.mats.road, (ax + bx) / 2, (az + bz) / 2, 4, Math.hypot(bx - ax, bz - az) + 2, Math.atan2(bx - ax, bz - az), 0.035 + i * 0.004);
  }

  bench(c, x - 2, BASE_Y, z + 6.4, Math.PI);
  bench(c, x + 3, BASE_Y, z + 6.4, Math.PI);
  // tablica szlaku zwrócona ku osadzie
  const bx = x - 6;
  const bz = z - 8;
  for (const s of [-1, 1]) {
    c.batch.box(c.mats.darkWood, bx - 0.15, BASE_Y + 1.6, bz + s * 2.3, 0.22, 3.2, 0.22);
    c.collision.addCircle(bx - 0.15, bz + s * 2.3, 0.18, GROUND);
  }
  signBoard(c, ['POSTÓJ POD GÓRĄ SOLNĄ', '↑ SZCZYT SOLNY 1015 m n.p.m.', 'SCHRONISKO I WIEŻA'], bx, BASE_Y + 2.3, bz, 4.6, 1.8, Math.PI / 2);
  c.batch.box(c.mats.roof, bx - 0.1, BASE_Y + 3.4, bz, 0.9, 0.12, 5.4, 0, 0, 0.12);
  // kosz i pieniek do siedzenia
  c.batch.cyl(c.mats.iron, x + 6, BASE_Y + 0.45, z + 5.5, 0.32, 0.26, 0.9, 10);
  c.collision.addCircle(x + 6, z + 5.5, 0.34, GROUND);
  c.batch.cyl(c.mats.wood, x + 6, BASE_Y + 0.25, z - 6, 0.45, 0.5, 0.5, 9);
  c.collision.addCircle(x + 6, z - 6, 0.5, GROUND);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Wieża obserwacyjna
// ─────────────────────────────────────────────────────────────────────────────

function buildTower(c: Ctx): void {
  const { batch, mats, collision } = c;
  const { x: tx, z: tz, y: y0 } = MOUNTAIN_TOWER;
  const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(tx + x, y0 + y, tz + z);

  // konstrukcja nośna
  for (const [px, pz] of [[-4.15, -2.35], [-4.15, 2.35], [0, -2.35], [0, 2.35], [4.15, -2.35], [4.15, 2.35]] as const) {
    batch.beam(mats.darkWood, V(px, -0.4, pz), V(px, 19.2, pz), 0.3);
    batch.box(mats.stone, tx + px, y0 + 0.2, tz + pz, 0.7, 0.4, 0.7);
  }
  for (const [px, pz] of [[8.2, -4.4], [8.2, 4.4], [14, -4.4], [14, 4.4]] as const) {
    batch.beam(mats.darkWood, V(px, -0.4, pz), V(px, 20, pz), 0.34);
    batch.box(mats.stone, tx + px, y0 + 0.25, tz + pz, 0.9, 0.5, 0.9);
    collision.addBox(tx + px, tz + pz, 1, 0, 0.2, 0.2, GROUND);
  }
  for (let y = 0; y < 17.5; y += 5) {
    for (const s of [-2.35, 2.35]) {
      batch.beam(mats.wood, V(-4.15, y, s), V(0, y + 5, s), 0.12);
      batch.beam(mats.wood, V(4.15, y, s), V(0, y + 5, s), 0.12);
    }
    for (const [pz] of [[-4.4], [4.4]]) batch.beam(mats.wood, V(8.2, y, pz), V(14, y + 5, pz), 0.14);
    batch.beam(mats.wood, V(14, y, -4.4), V(14, y + 5, 4.4), 0.14);
  }

  /** Bieg schodów od (xa, ya) do (xb, yb) w torze o środku `lz`, z poręczą po zewnętrznej. */
  const flight = (xa: number, ya: number, xb: number, yb: number, lz: number, railZ: number): void => {
    const n = 12;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      batch.box(mats.plank, tx + xa + (xb - xa) * t, y0 + ya + (yb - ya) * t - 0.07, tz + lz, Math.abs(xb - xa) / n + 0.04, 0.12, 2.0);
    }
    for (const side of [-0.98, 0.98]) batch.beam(mats.darkWood, V(xa, ya - 0.2, lz + side), V(xb, yb - 0.2, lz + side), 0.16);
    batch.beam(mats.wood, V(xa, ya + 1.05, railZ), V(xb, yb + 1.05, railZ), 0.1);
    for (const t of [0.1, 0.5, 0.9]) {
      const x = xa + (xb - xa) * t;
      const y = ya + (yb - ya) * t;
      batch.beam(mats.wood, V(x, y, railZ), V(x, y + 1.05, railZ), 0.08);
    }
  };
  for (let k = 0; k < 7; k++) {
    const a = k % 2 === 0;
    const xa = a ? -2 : 2;
    flight(xa, k * FLIGHT_RISE, -xa, (k + 1) * FLIGHT_RISE, a ? -1.1 : 1.1, a ? -2.12 : 2.12);
  }
  flight(4, 17.5, 8, 20, -1.1, -2.12);
  batch.beam(mats.wood, V(4, 18.55, -0.06), V(8, 21.05, -0.06), 0.1);

  // spoczniki z barierkami
  const rail = (ax: number, az: number, bx: number, bz: number, y: number): void => {
    for (const h of [0.55, 1.1]) batch.beam(mats.wood, V(ax, y + h, az), V(bx, y + h, bz), 0.1);
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 1.1));
    for (let i = 0; i <= n; i++) {
      const x = ax + ((bx - ax) * i) / n;
      const z = az + ((bz - az) * i) / n;
      batch.beam(mats.wood, V(x, y, z), V(x, y + 1.1, z), 0.09);
    }
  };
  for (let k = 1; k <= 7; k++) {
    const y = k * FLIGHT_RISE;
    const side = k % 2 === 1 ? 1 : -1;
    batch.box(mats.plank, tx + side * 3, y0 + y - 0.08, tz, 2.04, 0.14, 4.4);
    if (side > 0 && k === 7) rail(4.1, 0, 4.1, 2.2, y);
    else rail(side * 4.1, -2.15, side * 4.1, 2.15, y);
    rail(side * 2.1, -2.15, side * 4.1, -2.15, y);
    rail(side * 2.1, 2.15, side * 4.1, 2.15, y);
  }
  // pomost nad torem B na najwyższej kondygnacji
  batch.box(mats.plank, tx, y0 + 17.42, tz + 1.1, 4.04, 0.14, 2.2);
  rail(-2, 2.15, 2, 2.15, 17.5);
  rail(-2, 0.08, 2, 0.08, 17.5);

  // taras widokowy
  batch.box(mats.plank, tx + 11, y0 + 19.9, tz, 6.2, 0.2, 9.2);
  for (const s of [-1, 1]) batch.box(mats.darkWood, tx + 11, y0 + 19.6, tz + s * 4.4, 6.2, 0.4, 0.3);
  rail(8.1, -4.5, 14, -4.5, 20);
  rail(8.1, 4.5, 14, 4.5, 20);
  rail(14, -4.5, 14, 4.5, 20);
  rail(8.1, -4.5, 8.1, -2.2, 20);
  rail(8.1, 0, 8.1, 4.5, 20);
  // daszek na czterech słupkach nad południową częścią tarasu (obrót PRZED skalowaniem, żeby okap równo krył wszystkie 4 słupki)
  for (const [px, pz] of [[9, 1.4], [13.4, 1.4], [9, 4.2], [13.4, 4.2]] as const) batch.beam(mats.darkWood, V(px, 20, pz), V(px, 23, pz), 0.16);
  batch.add(mats.roof, new THREE.ConeGeometry(3.55, 1.5, 4).rotateY(Math.PI / 4), tx + 11.2, y0 + 23.72, tz + 2.8, 1.02, 1, 0.72, 0);
  // latarnia na maszcie
  batch.cyl(mats.iron, tx + 11.2, y0 + 25.4, tz + 2.8, 0.06, 0.09, 2.2, 6);
  batch.box(mats.lamp, tx + 11.2, y0 + 26.65, tz + 2.8, 0.42, 0.42, 0.42);
  batch.box(mats.iron, tx + 11.2, y0 + 26.95, tz + 2.8, 0.6, 0.14, 0.6);
  // luneta patrząca na dolinę (wschód)
  batch.cyl(mats.iron, tx + 13, y0 + 20.6, tz - 2.2, 0.07, 0.14, 1.2, 8);
  batch.cyl(mats.brass, tx + 13.15, y0 + 21.35, tz - 2.2, 0.17, 0.12, 1.0, 12, 0, -Math.PI / 2 + 0.22);
  collision.addCircle(tx + 13, tz - 2.2, 0.28, DECK);
  signBoard(c, ['WIEŻA OBSERWACYJNA · 1035 m'], tx - 4.35, y0 + 3.4, tz, 4.2, 0.6, -Math.PI / 2);

  // kolizje: na ziemi klatka jest otwarta od zachodu, na kondygnacjach zamknięta ze wszystkich stron
  const wall = (ax: number, bx: number, az: number, bz: number, mask: number): void => {
    collision.addAabb(tx + Math.min(ax, bx) - 0.08, tx + Math.max(ax, bx) + 0.08, tz + Math.min(az, bz) - 0.08, tz + Math.max(az, bz) + 0.08, mask);
  };
  const both = GROUND | DECK;
  wall(-4, 4, -2.25, -2.25, both);
  wall(-4, 4, 2.25, 2.25, both);
  wall(-2, 2, 0, 0, both);
  wall(4.08, 4.08, 0.08, 2.2, both);
  wall(4.08, 4.08, -2.2, 0, GROUND);
  wall(-4.08, -4.08, -2.2, 2.2, DECK);
  wall(4.1, 8, -2.25, -2.25, DECK);
  wall(4.1, 8, 0.1, 0.1, DECK);
  wall(8.1, 14, -4.55, -4.55, DECK);
  wall(8.1, 14, 4.55, 4.55, DECK);
  wall(14.1, 14.1, -4.5, 4.5, DECK);
  wall(8, 8, -4.5, -2.33, DECK);
  wall(8, 8, 0.18, 4.5, DECK);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Schronisko
// ─────────────────────────────────────────────────────────────────────────────

function buildShelter(c: Ctx): (t: number) => void {
  const { batch, mats, collision, group } = c;
  const { x, z } = MOUNTAIN_SHELTER;
  const floor = MOUNTAIN_SHELTER.y;
  const HX = SHELTER_HX;
  const HZ = SHELTER_HZ;
  const H = 4.2;

  batch.box(mats.stone, x, floor - 0.3, z, HX * 2 + 0.6, 0.5, HZ * 2 + 0.6);
  for (let k = -HZ + 0.25; k < HZ; k += 0.5) batch.box(mats.plank, x, floor - 0.04, z + k, HX * 2, 0.1, 0.47);
  // próg i stopień przed wejściem
  batch.box(mats.stone, x + HX + 0.8, TOP_Y + 0.04, z, 1.4, 0.12, 3.4);

  /** Ściana wzdłuż osi z otworami [od, do, parapet, nadproże]; kamienny cokół, drewno wyżej. */
  const wallRun = (alongX: boolean, at: number, from: number, to: number, holes: Array<[number, number, number, number]>): void => {
    const piece = (a: number, b: number, lo: number, hi: number, mat: THREE.Material): void => {
      if (b - a < 0.02 || hi - lo < 0.02) return;
      const mid = (a + b) / 2;
      if (alongX) batch.box(mat, x + mid, floor + (lo + hi) / 2, z + at, b - a, hi - lo, 0.36);
      else batch.box(mat, x + at, floor + (lo + hi) / 2, z + mid, 0.36, hi - lo, b - a);
    };
    const solidPiece = (a: number, b: number, lo: number, hi: number): void => {
      piece(a, b, lo, Math.min(hi, 1.0), mats.stone);
      piece(a, b, Math.max(lo, 1.0), hi, mats.wood);
    };
    const block = (a: number, b: number): void => {
      if (b - a < 0.02) return;
      if (alongX) collision.addAabb(x + a, x + b, z + at - 0.2, z + at + 0.2, GROUND);
      else collision.addAabb(x + at - 0.2, x + at + 0.2, z + a, z + b, GROUND);
    };
    let cursor = from;
    let blocked = from;
    for (const [a, b, sill, lintel] of holes) {
      solidPiece(cursor, a, 0, H);
      solidPiece(a, b, 0, sill);
      solidPiece(a, b, lintel, H);
      if (sill > 0) {
        // okno: szyba i ramy
        const mid = (a + b) / 2;
        const pane = (mat: THREE.Material, w: number, h: number, cy: number, off: number, depth: number): void => {
          if (alongX) batch.box(mat, x + mid + off, floor + cy, z + at, w, h, depth);
          else batch.box(mat, x + at, floor + cy, z + mid + off, depth, h, w);
        };
        pane(mats.glass, b - a, lintel - sill, (sill + lintel) / 2, 0, 0.05);
        for (const off of [-(b - a) / 2, 0, (b - a) / 2]) pane(mats.darkWood, 0.1, lintel - sill, (sill + lintel) / 2, off, 0.42);
        for (const cy of [sill, (sill + lintel) / 2, lintel]) pane(mats.darkWood, b - a + 0.1, 0.1, cy, 0, 0.42);
      } else {
        block(blocked, a);
        blocked = b;
      }
      cursor = b;
    }
    solidPiece(cursor, to, 0, H);
    block(blocked, to);
  };
  // wschód: drzwi 2,8 m bez kolizji w progu
  wallRun(false, HX, -HZ, HZ, [[-4, -2.2, 1.1, 2.7], [-1.4, 1.4, 0, 3.0], [2.2, 4, 1.1, 2.7]]);
  wallRun(false, -HX, -HZ, HZ, [[-4, -1.6, 0.9, 3.0], [-1.2, 1.2, 0.9, 3.0], [1.6, 4, 0.9, 3.0]]);
  wallRun(true, -HZ, -HX, HX, [[-5.6, -3.6, 1.1, 2.7], [3.6, 5.6, 1.1, 2.7]]);
  wallRun(true, HZ, -HX, HX, [[-5, -2.6, 1.1, 2.7]]);
  for (const [px, pz] of [[-HX, -HZ], [HX, -HZ], [-HX, HZ], [HX, HZ]] as const) batch.box(mats.darkWood, x + px, floor + H / 2, z + pz, 0.5, H, 0.5);
  // otwarte skrzydła drzwi
  for (const s of [-1, 1]) batch.box(mats.darkWood, x + HX + 0.75, floor + 1.5, z + s * 1.55, 1.3, 2.95, 0.1);

  // dach dwuspadowy (kalenica wzdłuż X) i szczyty
  const rise = 2.6;
  const span = HZ + 0.8;
  const slopeLen = Math.hypot(span, rise);
  for (const s of [-1, 1]) batch.box(mats.roof, x, floor + H + rise / 2, z + (s * span) / 2, HX * 2 + 1.4, 0.18, slopeLen + 0.1, 0, s * Math.atan2(rise, span));
  const gable = new THREE.BufferGeometry();
  const eave = rise * (1 - HZ / span);
  gable.setAttribute('position', new THREE.Float32BufferAttribute([0, eave, -HZ, 0, eave, HZ, 0, rise, 0, 0, eave, HZ, 0, eave, -HZ, 0, rise, 0], 3));
  gable.computeVertexNormals();
  for (const s of [-1, 1]) {
    batch.add(mats.wood, gable, x + s * HX, floor + H, z);
    batch.box(mats.wood, x + s * HX, floor + H + eave / 2, z, 0.3, eave, HZ * 2);
  }
  gable.dispose();
  for (let k = -HX + 1.5; k < HX; k += 2.75) batch.box(mats.darkWood, x + k, floor + H - 0.12, z, 0.24, 0.24, HZ * 2);

  signBoard(c, ['SCHRONISKO POD SOLNYM SZCZYTEM', '1015 m n.p.m.'], x + HX + 0.3, floor + 3.6, z, 6.2, 1.05, Math.PI / 2);
  signBoard(c, ['GOŚĆ W DOM — HERBATA Z SOLĄ', 'PTTK · ZAMYKAĆ KOMINEK'], x - 2.2, floor + 2.5, z + HZ - 0.22, 2.6, 0.9, Math.PI);

  // kominek przy północnej ścianie
  const fz = z - HZ + 0.6;
  batch.box(mats.stone, x, floor + 0.14, fz + 0.3, 3.0, 0.28, 1.4);
  for (const s of [-1, 1]) batch.box(mats.stone, x + s * 1.05, floor + 0.95, fz, 0.6, 1.4, 0.8);
  batch.box(mats.stone, x, floor + 1.85, fz, 2.9, 0.45, 0.95);
  batch.box(mats.stone, x, floor + 4.6, fz - 0.15, 1.2, 5.0, 0.6);
  batch.box(mats.iron, x, floor + 0.95, fz - 0.35, 1.5, 1.35, 0.06);
  for (const s of [-1, 1]) batch.cyl(mats.darkWood, x + s * 0.12, floor + 0.38, fz + 0.05, 0.11, 0.11, 0.95, 7, 0, Math.PI / 2 + s * 0.22);
  batch.box(mats.ember, x, floor + 0.31, fz + 0.05, 0.8, 0.07, 0.4);
  batch.box(mats.plank, x, floor + 2.15, fz + 0.08, 3.1, 0.1, 0.5);
  for (const [k, hgt] of [[-1.1, 0.36], [-0.8, 0.22], [0.9, 0.42]] as const) batch.cyl(mats.brass, x + k, floor + 2.2 + hgt / 2, fz + 0.1, 0.08, 0.11, hgt, 8);
  collision.addAabb(x - 1.55, x + 1.55, z - HZ, fz + 0.8, GROUND);

  const flames: THREE.Mesh[] = [];
  const flameColors = [0xff5a14, 0xff9a28, 0xffd060, 0xff7a1c];
  flameColors.forEach((color, i) => {
    const mat = farFog(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    const g = new THREE.ConeGeometry(0.2 - (i % 3) * 0.035, 0.75, 6).translate(0, 0.375, 0);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x + (i - 1.5) * 0.18, floor + 0.34, fz + 0.05 + (i % 2) * 0.08);
    group.add(m);
    flames.push(m);
  });

  // stoły i ławy
  for (const [tx, tz] of [[x - 3.7, z - 1.9], [x + 3.7, z - 1.9]] as const) {
    batch.box(mats.plank, tx, floor + 0.8, tz, 1.1, 0.1, 2.8);
    for (const s of [-1, 1]) {
      batch.box(mats.darkWood, tx, floor + 0.38, tz + s * 1.0, 0.8, 0.76, 0.12);
      batch.box(mats.plank, tx + s * 0.9, floor + 0.46, tz, 0.4, 0.08, 2.8);
      batch.box(mats.darkWood, tx + s * 0.9, floor + 0.22, tz, 0.1, 0.44, 2.4);
      collision.addAabb(tx + s * 0.9 - 0.2, tx + s * 0.9 + 0.2, tz - 1.4, tz + 1.4, GROUND, true);
    }
    batch.cyl(mats.cloth, tx - 0.2, floor + 0.94, tz - 0.5, 0.09, 0.08, 0.18, 8);
    batch.cyl(mats.white, tx + 0.2, floor + 0.92, tz + 0.6, 0.08, 0.07, 0.14, 8);
    batch.box(mats.lamp, tx, floor + 0.98, tz, 0.09, 0.22, 0.09);
    collision.addAabb(tx - 0.55, tx + 0.55, tz - 1.4, tz + 1.4, GROUND);
  }

  // lada bufetu przy południowej ścianie
  const cz = z + HZ - 1.7;
  batch.box(mats.wood, x + 2.2, floor + 0.55, cz, 4.2, 1.1, 0.7);
  batch.box(mats.plank, x + 2.2, floor + 1.14, cz, 4.4, 0.1, 0.9);
  batch.cyl(mats.brass, x + 1.0, floor + 1.45, cz, 0.22, 0.25, 0.52, 12);
  batch.cyl(mats.white, x + 2.3, floor + 1.26, cz, 0.08, 0.07, 0.14, 8);
  batch.cyl(mats.white, x + 2.6, floor + 1.26, cz - 0.1, 0.08, 0.07, 0.14, 8);
  for (const sy of [1.5, 2.1]) {
    batch.box(mats.plank, x + 2.2, floor + sy, z + HZ - 0.38, 4.2, 0.07, 0.34);
    for (let k = 0; k < 11; k++) batch.cyl(k % 3 ? mats.brass : mats.cloth, x + 0.35 + k * 0.37, floor + sy + 0.2, z + HZ - 0.38, 0.09, 0.09, 0.3, 7);
  }
  signBoard(c, ['BUFET · ŻUREK · HERBATA'], x + 2.2, floor + 2.85, z + HZ - 0.22, 3.0, 0.5, Math.PI);
  collision.addAabb(x, x + 4.4, cz - 0.45, z + HZ, GROUND);

  // lampa pod belką
  batch.cyl(mats.iron, x, floor + 3.65, z + 0.6, 0.02, 0.02, 0.9, 5);
  batch.box(mats.lamp, x, floor + 3.1, z + 0.6, 0.3, 0.3, 0.3);

  const fire = new THREE.PointLight(0xff8a35, 30, 16, 1.6);
  fire.position.set(x, floor + 1.0, fz + 0.9);
  const lamp = new THREE.PointLight(0xffd09a, 34, 18, 1.7);
  lamp.position.set(x, floor + 3.0, z + 0.6);
  group.add(fire, lamp);

  return (t: number): void => {
    flames.forEach((f, i) => {
      const k = 0.75 + 0.22 * Math.sin(t * 11 + i * 2.1) + 0.16 * Math.sin(t * 17.3 + i * 4.7);
      f.scale.set(0.85 + 0.2 * Math.sin(t * 7 + i), k, 0.85 + 0.2 * Math.cos(t * 9 + i));
      f.rotation.z = Math.sin(t * 5.3 + i * 1.7) * 0.14;
    });
    fire.intensity = 30 + Math.sin(t * 12.7) * 4 + Math.sin(t * 23.1) * 3;
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Całość
// ─────────────────────────────────────────────────────────────────────────────

export function buildMountainZone(collision: CollisionWorld): { group: THREE.Group; update(t: number): void } {
  const group = new THREE.Group();
  group.name = 'mountain-zone';
  const c: Ctx = { group, batch: new Batch(), mats: makeMaterials(), collision };
  const crossings = crossingsOf();

  buildTerrain(c, crossings);
  buildRoad(c, crossings);
  const water = buildStreams(c);
  buildNature(c);
  buildTrailhead(c);
  buildTower(c);
  const hearth = buildShelter(c);

  // ławki widokowe i tablica na szczycie
  bench(c, SX + 26, TOP_Y, SZ - 9, Math.PI / 2);
  bench(c, SX + 26, TOP_Y, SZ + 9, Math.PI / 2);
  for (const s of [-1, 1]) c.batch.box(c.mats.darkWood, SX + 8, TOP_Y + 1.1, SZ - 9 + s * 1.5, 0.18, 2.2, 0.18);
  signBoard(c, ['SZCZYT SOLNY', '1015 m n.p.m.'], SX + 8.15, TOP_Y + 1.9, SZ - 9, 3.4, 1.1, Math.PI / 2);
  collision.addAabb(SX + 7.9, SX + 8.2, SZ - 10.6, SZ - 7.4, GROUND);
  c.batch.flush(group);

  const lantern = new THREE.PointLight(0xffc070, 60, 40, 1.7);
  lantern.position.set(MOUNTAIN_TOWER.x + 11.2, MOUNTAIN_TOWER.y + 26.3, MOUNTAIN_TOWER.z + 2.8);
  group.add(lantern);

  const update = (t: number): void => {
    water(t);
    hearth(t);
  };
  return { group, update };
}
