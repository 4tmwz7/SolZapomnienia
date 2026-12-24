/**
 * Collision.ts — kolizje świata w rzucie z góry: prostokąty obrócone (także AABB) i koła.
 *
 * Każdy kształt ma maskę pasma wysokości (grunt, trzy poziomy wody, pokład estakady)
 * i flagę `soft` (zatrzymuje ludzi, ale nie auta). `ShapeGenerator` wycina kształty
 * wprost z geometrii brył, więc kolizje zgadzają się z tym, co widać.
 */

import * as THREE from 'three';

export const GROUND = 1;
export const WATER3 = 2;
export const WATER2 = 4;
export const WATER1 = 8;
export const DECK = 16;
export const ALL_BANDS = 31;
/** Maska wody dla poziomu 0…3 (przy suchym dnie nie ma czym płynąć). */
export const WATER_MASKS = [0, WATER1, WATER2, WATER3] as const;

export interface Shape {
  round: boolean;
  x: number;
  z: number;
  /** lokalna oś X prostokąta; lokalna Z = (-uz, ux) */
  ux: number;
  uz: number;
  /** połowy boków; dla koła hx = promień */
  hx: number;
  hz: number;
  mask: number;
  soft: boolean;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** AABB, który właściciel może przesuwać w trakcie gry (np. rogatki w metrze). */
export interface LiveBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** prostokąt obrócony (oś lokalna X i połowy boków); min/max to wtedy jego obrys */
  ux?: number;
  uz?: number;
  hx?: number;
  hz?: number;
}

export interface Point {
  x: number;
  z: number;
}

/** Wypycha koło z prostokąta obróconego; wynik w `out`. */
export function pushFromBox(x: number, z: number, r: number, cx: number, cz: number, ux: number, uz: number, hx: number, hz: number, out: Point): boolean {
  const dx = x - cx;
  const dz = z - cz;
  const lx = dx * ux + dz * uz;
  const lz = -dx * uz + dz * ux;
  const qx = lx < -hx ? -hx : lx > hx ? hx : lx;
  const qz = lz < -hz ? -hz : lz > hz ? hz : lz;
  let ex = lx - qx;
  let ez = lz - qz;
  const d2 = ex * ex + ez * ez;
  if (d2 >= r * r) return false;
  if (d2 > 1e-10) {
    const d = Math.sqrt(d2);
    const k = (r - d + 0.0005) / d;
    ex *= k;
    ez *= k;
  } else if (hx - Math.abs(lx) < hz - Math.abs(lz)) {
    // środek wewnątrz prostokąta — wypchnij najkrótszą osią
    ex = (lx < 0 ? -1 : 1) * (hx + r) - lx;
    ez = 0;
  } else {
    ex = 0;
    ez = (lz < 0 ? -1 : 1) * (hz + r) - lz;
  }
  out.x = x + ex * ux - ez * uz;
  out.z = z + ex * uz + ez * ux;
  return true;
}

/** Wypycha koło z koła; wynik w `out`. */
export function pushFromCircle(x: number, z: number, r: number, cx: number, cz: number, cr: number, out: Point): boolean {
  const dx = x - cx;
  const dz = z - cz;
  const min = r + cr;
  const d2 = dx * dx + dz * dz;
  if (d2 >= min * min) return false;
  const d = Math.sqrt(d2);
  if (d > 1e-5) {
    out.x = cx + (dx / d) * (min + 0.0005);
    out.z = cz + (dz / d) * (min + 0.0005);
  } else {
    out.x = cx + min;
    out.z = cz;
  }
  return true;
}

/** Czy dwa prostokąty obrócone na siebie nachodzą (test osi rozdzielających). */
export function boxesOverlap(
  ax: number, az: number, aux: number, auz: number, ahx: number, ahz: number,
  bx: number, bz: number, bux: number, buz: number, bhx: number, bhz: number,
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const c = Math.abs(aux * bux + auz * buz);
  const s = Math.abs(aux * buz - auz * bux);
  return (
    Math.abs(dx * aux + dz * auz) < ahx + bhx * c + bhz * s &&
    Math.abs(-dx * auz + dz * aux) < ahz + bhx * s + bhz * c &&
    Math.abs(dx * bux + dz * buz) < bhx + ahx * c + ahz * s &&
    Math.abs(-dx * buz + dz * bux) < bhz + ahx * s + ahz * c
  );
}

const CELL = 4;
const cellKey = (cx: number, cz: number): number => (cx + 4096) * 8192 + (cz + 4096);

export class CollisionWorld {
  shapes: Shape[] = [];
  /** czas budowy kształtów z geometrii [ms] — do pomiarów */
  buildMs = 0;
  live: readonly LiveBox[] = [];
  private cells = new Map<number, number[]>();
  private big: number[] = [];
  private stamp: number[] = [];
  private stampId = 0;
  private readonly near: number[] = [];
  private readonly tmp: Point = { x: 0, z: 0 };
  /** wynik `resolveCircle` / `findFree` */
  readonly out = { x: 0, z: 0, hit: false };

  addBox(x: number, z: number, ux: number, uz: number, hx: number, hz: number, mask: number, soft = false): void {
    const ex = Math.abs(ux) * hx + Math.abs(uz) * hz;
    const ez = Math.abs(uz) * hx + Math.abs(ux) * hz;
    this.insert({ round: false, x, z, ux, uz, hx, hz, mask, soft, minX: x - ex, maxX: x + ex, minZ: z - ez, maxZ: z + ez });
  }

  addCircle(x: number, z: number, r: number, mask: number, soft = false): void {
    this.insert({ round: true, x, z, ux: 1, uz: 0, hx: r, hz: r, mask, soft, minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r });
  }

  addAabb(minX: number, maxX: number, minZ: number, maxZ: number, mask: number, soft = false): void {
    this.addBox((minX + maxX) / 2, (minZ + maxZ) / 2, 1, 0, (maxX - minX) / 2, (maxZ - minZ) / 2, mask, soft);
  }

  private insert(s: Shape): void {
    const i = this.shapes.length;
    this.shapes.push(s);
    this.stamp.push(0);
    const x0 = Math.floor(s.minX / CELL);
    const x1 = Math.floor(s.maxX / CELL);
    const z0 = Math.floor(s.minZ / CELL);
    const z1 = Math.floor(s.maxZ / CELL);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 3000) {
      this.big.push(i);
      return;
    }
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const key = cellKey(cx, cz);
        const arr = this.cells.get(key);
        if (arr) arr.push(i);
        else this.cells.set(key, [i]);
      }
    }
  }

  private query(minX: number, maxX: number, minZ: number, maxZ: number): number[] {
    const out = this.near;
    out.length = 0;
    const id = ++this.stampId;
    for (let k = 0; k < this.big.length; k++) out.push(this.big[k]);
    const x1 = Math.floor(maxX / CELL);
    const z0 = Math.floor(minZ / CELL);
    const z1 = Math.floor(maxZ / CELL);
    for (let cx = Math.floor(minX / CELL); cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const arr = this.cells.get(cellKey(cx, cz));
        if (!arr) continue;
        for (let k = 0; k < arr.length; k++) {
          const i = arr[k];
          if (this.stamp[i] !== id) {
            this.stamp[i] = id;
            out.push(i);
          }
        }
      }
    }
    return out;
  }

  private push(s: Shape, x: number, z: number, r: number): boolean {
    return s.round ? pushFromCircle(x, z, r, s.x, s.z, s.hx, this.tmp) : pushFromBox(x, z, r, s.x, s.z, s.ux, s.uz, s.hx, s.hz, this.tmp);
  }

  /** Wypycha koło ze wszystkich kształtów pasma `mask`; `hardOnly` pomija miękkie. Wynik w `out`. */
  resolveCircle(x: number, z: number, r: number, mask: number, hardOnly = false): boolean {
    let hit = false;
    for (let iter = 0; iter < 5; iter++) {
      let moved = false;
      const ids = this.query(x - r, x + r, z - r, z + r);
      for (let k = 0; k < ids.length; k++) {
        const s = this.shapes[ids[k]];
        if ((s.mask & mask) === 0 || (hardOnly && s.soft)) continue;
        if (x + r <= s.minX || x - r >= s.maxX || z + r <= s.minZ || z - r >= s.maxZ) continue;
        if (!this.push(s, x, z, r)) continue;
        x = this.tmp.x;
        z = this.tmp.z;
        moved = true;
      }
      for (let k = 0; k < this.live.length; k++) {
        const c = this.live[k];
        if (x + r <= c.minX || x - r >= c.maxX || z + r <= c.minZ || z - r >= c.maxZ) continue;
        if (!pushFromBox(x, z, r, (c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2, c.ux ?? 1, c.uz ?? 0, c.hx ?? (c.maxX - c.minX) / 2, c.hz ?? (c.maxZ - c.minZ) / 2, this.tmp)) continue;
        x = this.tmp.x;
        z = this.tmp.z;
        moved = true;
      }
      if (!moved) break;
      hit = true;
    }
    this.out.x = x;
    this.out.z = z;
    this.out.hit = hit;
    return hit;
  }

  /** Czy koło wchodzi w któryś kształt głębiej niż `slack`. */
  overlaps(x: number, z: number, r: number, mask: number, hardOnly = false, slack = 0.01): boolean {
    const rr = r - slack;
    const ids = this.query(x - rr, x + rr, z - rr, z + rr);
    for (let k = 0; k < ids.length; k++) {
      const s = this.shapes[ids[k]];
      if ((s.mask & mask) === 0 || (hardOnly && s.soft)) continue;
      if (x + rr <= s.minX || x - rr >= s.maxX || z + rr <= s.minZ || z - rr >= s.maxZ) continue;
      if (this.push(s, x, z, rr)) return true;
    }
    for (let k = 0; k < this.live.length; k++) {
      const c = this.live[k];
      if (x + rr <= c.minX || x - rr >= c.maxX || z + rr <= c.minZ || z - rr >= c.maxZ) continue;
      if (pushFromBox(x, z, rr, (c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2, c.ux ?? 1, c.uz ?? 0, c.hx ?? (c.maxX - c.minX) / 2, c.hz ?? (c.maxZ - c.minZ) / 2, this.tmp)) return true;
    }
    return false;
  }

  /** Twarde kształty pasma `mask` pod prostokątem (z zapasem 3 cm); dopisuje do `into`. */
  boxHits(x: number, z: number, ux: number, uz: number, hx: number, hz: number, mask: number, into: Set<Shape>): void {
    const R = Math.hypot(hx, hz);
    const ids = this.query(x - R, x + R, z - R, z + R);
    for (let k = 0; k < ids.length; k++) {
      const s = this.shapes[ids[k]];
      if ((s.mask & mask) === 0 || s.soft) continue;
      if (s.round ? pushFromBox(s.x, s.z, s.hx - 0.03, x, z, ux, uz, hx, hz, this.tmp) : boxesOverlap(x, z, ux, uz, hx - 0.03, hz - 0.03, s.x, s.z, s.ux, s.uz, s.hx, s.hz)) into.add(s);
    }
  }

  /** Czy koło wchodzi w dany kształt. */
  touches(s: Shape, x: number, z: number, r: number): boolean {
    return x + r > s.minX && x - r < s.maxX && z + r > s.minZ && z - r < s.maxZ && this.push(s, x, z, r);
  }

  /** Pierwsze trafienie odcinka w twardą ścianę: parametr 0…1 albo 1, gdy droga wolna. */
  segmentHit(x0: number, z0: number, x1: number, z1: number, mask: number): number {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 1e-6) return 1;
    const n = Math.ceil(len / 0.2);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      if (this.overlaps(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, 0.12, mask, true)) return t;
    }
    return 1;
  }

  /** Najbliższy wolny punkt po spirali; `accept` dokłada warunek (np. sucho). Wynik w `out`. */
  findFree(x: number, z: number, r: number, mask: number, accept?: (x: number, z: number) => boolean, maxR = 30): boolean {
    for (let ring = 0; ring <= maxR; ring += 0.4) {
      const n = ring === 0 ? 1 : Math.max(8, Math.ceil((ring * Math.PI * 2) / 0.5));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const px = x + Math.cos(a) * ring;
        const pz = z + Math.sin(a) * ring;
        if (this.overlaps(px, pz, r, mask) || (accept && !accept(px, pz))) continue;
        this.out.x = px;
        this.out.z = pz;
        return true;
      }
    }
    this.out.x = x;
    this.out.z = z;
    return false;
  }

  /** Usuwa kształty w całości schowane w innych i przebudowuje siatkę. */
  prune(): void {
    const dead = new Uint8Array(this.shapes.length);
    for (let i = 0; i < this.shapes.length; i++) {
      const s = this.shapes[i];
      const ids = this.query(s.x, s.x, s.z, s.z);
      for (let k = 0; k < ids.length; k++) {
        const j = ids[k];
        const t = this.shapes[j];
        if (j === i || dead[j] || (t.mask & s.mask) !== s.mask || (t.soft && !s.soft)) continue;
        if (contains(t, s)) {
          dead[i] = 1;
          break;
        }
      }
    }
    const keep = this.shapes.filter((_, i) => !dead[i]);
    this.shapes = [];
    this.stamp = [];
    this.stampId = 0;
    this.big = [];
    this.cells = new Map();
    for (const s of keep) this.insert(s);
  }
}

function contains(t: Shape, s: Shape): boolean {
  const e = 0.002;
  if (s.minX < t.minX - e || s.maxX > t.maxX + e || s.minZ < t.minZ - e || s.maxZ > t.maxZ + e) return false;
  if (t.round) {
    if (s.round) return Math.hypot(s.x - t.x, s.z - t.z) + s.hx <= t.hx + e;
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) {
        if (Math.hypot(s.x + a * s.hx * s.ux - b * s.hz * s.uz - t.x, s.z + a * s.hx * s.uz + b * s.hz * s.ux - t.z) > t.hx + e) return false;
      }
    }
    return true;
  }
  const inside = (x: number, z: number, r: number): boolean => {
    const dx = x - t.x;
    const dz = z - t.z;
    return Math.abs(dx * t.ux + dz * t.uz) + r <= t.hx + e && Math.abs(-dx * t.uz + dz * t.ux) + r <= t.hz + e;
  };
  if (s.round) return inside(s.x, s.z, s.hx);
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      if (!inside(s.x + a * s.hx * s.ux - b * s.hz * s.uz, s.z + a * s.hx * s.uz + b * s.hz * s.ux, 0)) return false;
    }
  }
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Kształty z geometrii
// ─────────────────────────────────────────────────────────────────────────────

/** Pasmo wysokości [podłoga + lo, podłoga + hi]; `floor` = null, gdy pasmo tu nie istnieje. */
export interface Band {
  mask: number;
  lo: number;
  hi: number;
  floor: (x: number, z: number) => number | null;
  /** stała podłoga (woda, wnętrze) pozwala odrzucać bryły bez pytania o teren */
  level?: number;
}

/** Do tego rozmiaru bryła o dowolnym kształcie dostaje prostokąt minimalny. */
const SMALL = 1.6;

type Solid = readonly [round: boolean, x: number, z: number, ux: number, uz: number, hx: number, hz: number];

interface BoxInfo {
  cx: number;
  cy: number;
  cz: number;
  w: number;
  h: number;
  d: number;
}

const boxCache = new WeakMap<THREE.BufferGeometry, BoxInfo | null>();

/** Wymiary prostopadłościanu o ścianach równoległych do osi albo null. */
function boxInfo(geo: THREE.BufferGeometry): BoxInfo | null {
  let info = boxCache.get(geo);
  if (info !== undefined) return info;
  info = null;
  if (!geo.boundingBox) geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const p = geo.attributes.position as THREE.BufferAttribute;
  let aligned = true;
  for (let i = 0; i < p.count && aligned; i++) {
    for (let a = 0; a < 3; a++) {
      const v = p.getComponent(i, a);
      const lo = bb.min.getComponent(a);
      const hi = bb.max.getComponent(a);
      if (Math.abs(v - lo) > 1e-4 && Math.abs(v - hi) > 1e-4) aligned = false;
    }
  }
  if (aligned) {
    info = {
      cx: (bb.min.x + bb.max.x) / 2, cy: (bb.min.y + bb.max.y) / 2, cz: (bb.min.z + bb.max.z) / 2,
      w: bb.max.x - bb.min.x, h: bb.max.y - bb.min.y, d: bb.max.z - bb.min.z,
    };
  }
  boxCache.set(geo, info);
  return info;
}

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();

export class ShapeGenerator {
  private readonly found: Solid[] = [];
  private readonly masks: number[] = [];
  private verts = new Float64Array(3 * 1024);
  /** wielokąty przyciętych trójkątów bieżącego pasma: [n, x0, z0, x1, z1, …] */
  private polys: number[] = [];

  constructor(
    private readonly world: CollisionWorld,
    private readonly bands: readonly Band[],
    private readonly cell = 0.35,
  ) {}

  /**
   * Dokłada kształty bryły. `scale` działa przed macierzą (jak w wypieku). `hollow` — bryła
   * oglądana od środka (BackSide, rura): liczy się sama powłoka.
   */
  add(geo: THREE.BufferGeometry, matrix: THREE.Matrix4, sx = 1, sy = 1, sz = 1, soft = false, hollow = false): void {
    const t0 = performance.now();
    this.dispatch(geo, matrix, sx, sy, sz, soft, hollow);
    this.world.buildMs += performance.now() - t0;
  }

  private dispatch(geo: THREE.BufferGeometry, matrix: THREE.Matrix4, sx: number, sy: number, sz: number, soft: boolean, hollow: boolean): void {
    const full = _m.copy(matrix).scale(_v.set(sx, sy, sz));
    const boxes = geo.userData.boxes as number[][] | undefined;
    if (boxes) {
      for (const [x, y, z, w, h, d, ry = 0, rx = 0, rz = 0] of boxes) {
        _m2.makeRotationFromEuler(_e.set(rx, ry, rz, 'YXZ')).setPosition(x, y, z).premultiply(full);
        this.box(_m2, 0, 0, 0, w, h, d, soft);
      }
      return;
    }
    const type = geo.type;
    if (!hollow && type === 'BoxGeometry') {
      const b = boxInfo(geo);
      if (b) {
        this.box(full, b.cx, b.cy, b.cz, b.w, b.h, b.d, soft);
        return;
      }
    }
    const param = (geo as unknown as { parameters?: Record<string, number | boolean> }).parameters;
    const pre = geo.userData.cyl as THREE.Matrix4 | undefined;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    // koło liczymy ze środka bryły, więc geometria przesunięta idzie ogólną drogą
    const centred = !!pre || (Math.abs(bb.min.x + bb.max.x) < 0.05 && Math.abs(bb.min.y + bb.max.y) < 0.05 && Math.abs(bb.min.z + bb.max.z) < 0.05);
    if (param && !hollow && centred && (type === 'CylinderGeometry' || type === 'ConeGeometry')) {
      const m = pre ? _m2.multiplyMatrices(full, pre) : full;
      const rTop = type === 'ConeGeometry' ? 0 : (param.radiusTop as number);
      const rBot = type === 'ConeGeometry' ? (param.radius as number) : (param.radiusBottom as number);
      if (this.pillar(m, rTop, rBot, param.height as number, !!param.openEnded, soft)) return;
    }
    if (param && !hollow && centred && type === 'SphereGeometry' && (param.phiLength as number) > 6.2) {
      if (this.ball(full, param.radius as number, soft)) return;
    }
    this.mesh(geo, full, soft);
  }

  private emit(round: boolean, x: number, z: number, ux: number, uz: number, hx: number, hz: number, mask: number): void {
    if (hx < 0.03 && hz < 0.03) return;
    for (let i = 0; i < this.found.length; i++) {
      const s = this.found[i];
      if (s[0] === round && Math.abs(s[1] - x) < 1e-3 && Math.abs(s[2] - z) < 1e-3 && Math.abs(s[5] - hx) < 1e-3 && Math.abs(s[6] - hz) < 1e-3 && Math.abs(s[3] - ux) < 1e-3) {
        this.masks[i] |= mask;
        return;
      }
    }
    this.found.push([round, x, z, ux, uz, hx, hz]);
    this.masks.push(mask);
  }

  private flush(soft: boolean): void {
    for (let i = 0; i < this.found.length; i++) {
      const [round, x, z, ux, uz, hx, hz] = this.found[i];
      if (round) this.world.addCircle(x, z, hx, this.masks[i], soft || hx <= 0.06);
      else this.world.addBox(x, z, ux, uz, hx, hz, this.masks[i], soft || (Math.min(hx, hz) <= 0.04 && Math.max(hx, hz) <= 1.3));
    }
    this.found.length = 0;
    this.masks.length = 0;
  }

  /** Czy zakres wysokości [y0, y1] sięga pasma w punkcie (x, z). */
  private reaches(band: Band, x: number, z: number, y0: number, y1: number): number | null {
    const f = band.floor(x, z);
    return f !== null && y1 > f + band.lo && y0 < f + band.hi ? f : null;
  }

  private box(m: THREE.Matrix4, ox: number, oy: number, oz: number, w: number, h: number, d: number, soft: boolean): void {
    const e = m.elements;
    const cx = e[0] * ox + e[4] * oy + e[8] * oz + e[12];
    const cy = e[1] * ox + e[5] * oy + e[9] * oz + e[13];
    const cz = e[2] * ox + e[6] * oy + e[10] * oz + e[14];
    // połówkowe wektory krawędzi w świecie
    const ax = (e[0] * w) / 2, ay = (e[1] * w) / 2, az = (e[2] * w) / 2;
    const bx = (e[4] * h) / 2, by = (e[5] * h) / 2, bz = (e[6] * h) / 2;
    const gx = (e[8] * d) / 2, gy = (e[9] * d) / 2, gz = (e[10] * d) / 2;
    const ey = Math.abs(ay) + Math.abs(by) + Math.abs(gy);
    const la = Math.hypot(ax, ay, az) || 1e-9;
    const lb = Math.hypot(bx, by, bz) || 1e-9;
    const lg = Math.hypot(gx, gy, gz) || 1e-9;
    let px: number, pz: number, qx: number, qz: number;
    if (Math.abs(by) / lb > 0.96) { px = ax; pz = az; qx = gx; qz = gz; }
    else if (Math.abs(ay) / la > 0.96) { px = bx; pz = bz; qx = gx; qz = gz; }
    else if (Math.abs(gy) / lg > 0.96) { px = ax; pz = az; qx = bx; qz = bz; }
    else {
      // bryła przechylona: przytnij ją jak zwykłą siatkę
      this.reserve(8);
      for (let i = 0; i < 8; i++) {
        const s = i & 1 ? 1 : -1, t = i & 2 ? 1 : -1, u = i & 4 ? 1 : -1;
        this.verts[i * 3] = cx + s * ax + t * bx + u * gx;
        this.verts[i * 3 + 1] = cy + s * ay + t * by + u * gy;
        this.verts[i * 3 + 2] = cz + s * az + t * bz + u * gz;
      }
      this.solid(BOX_TRIS, BOX_TRIS.length, soft);
      return;
    }
    let hp = Math.hypot(px, pz);
    let hq = Math.hypot(qx, qz);
    // oś dłuższa jako lokalne X: wzdłuż niej dzielimy bryłę na odcinki o własnym gruncie
    if (hq > hp) {
      [px, qx] = [qx, px];
      [pz, qz] = [qz, pz];
      [hp, hq] = [hq, hp];
    }
    if (hp < 1e-6) return;
    const ux = px / hp;
    const uz = pz / hp;
    const n = hp > 1.6 ? Math.ceil(hp / 1.5) : 1;
    const step = (hp * 2) / n;
    for (const band of this.bands) {
      if (band.level !== undefined && (cy + ey <= band.level + band.lo || cy - ey >= band.level + band.hi)) continue;
      let from = -1;
      for (let i = 0; i <= n; i++) {
        const t = -hp + step * (i + 0.5);
        const ok = i < n && this.reaches(band, cx + ux * t, cz + uz * t, cy - ey, cy + ey) !== null;
        if (ok && from < 0) from = i;
        else if (!ok && from >= 0) {
          const mid = -hp + (step * (from + i)) / 2;
          this.emit(false, cx + ux * mid, cz + uz * mid, ux, uz, (step * (i - from)) / 2, hq, band.mask);
          from = -1;
        }
      }
    }
    this.flush(soft);
  }

  /** Pionowy walec / stożek → koło; false, gdy trzeba go potraktować jak siatkę. */
  private pillar(m: THREE.Matrix4, rTop: number, rBot: number, h: number, open: boolean, soft: boolean): boolean {
    const e = m.elements;
    const ly = Math.hypot(e[4], e[5], e[6]);
    if (Math.abs(e[5]) / (ly || 1) < 0.96) return false;
    const sx = Math.hypot(e[0], e[1], e[2]);
    const sz = Math.hypot(e[8], e[9], e[10]);
    const big = Math.max(rTop, rBot) * Math.max(sx, sz);
    if (open && big > 1.2) return false;
    const x = e[12];
    const z = e[14];
    const y0 = e[13] - (ly * h) / 2;
    const y1 = e[13] + (ly * h) / 2;
    const rAt = (y: number): number => {
      const k = y1 - y0 > 1e-6 ? (y - y0) / (y1 - y0) : 0;
      const t = (e[5] < 0 ? 1 - k : k);
      return rBot + (rTop - rBot) * t;
    };
    for (const band of this.bands) {
      const f = this.reaches(band, x, z, y0, y1);
      if (f === null) continue;
      const r = Math.max(rAt(Math.max(y0, f + band.lo)), rAt(Math.min(y1, f + band.hi)));
      if (Math.abs(sx - sz) > 0.1 * Math.max(sx, sz)) {
        const ux = e[0] / sx;
        const uz = e[2] / sx;
        this.emit(false, x, z, ux, uz, r * sx, r * sz, band.mask);
      } else this.emit(true, x, z, 1, 0, r * sx, r * sx, band.mask);
    }
    this.flush(soft);
    return true;
  }

  private ball(m: THREE.Matrix4, radius: number, soft: boolean): boolean {
    const e = m.elements;
    const sx = Math.hypot(e[0], e[1], e[2]);
    const sy = Math.hypot(e[4], e[5], e[6]);
    const sz = Math.hypot(e[8], e[9], e[10]);
    if (Math.abs(sx - sz) > 0.1 * Math.max(sx, sz) || Math.abs(e[5]) / (sy || 1) < 0.9) return false;
    const x = e[12];
    const y = e[13];
    const z = e[14];
    const R = radius * sx;
    const Ry = radius * sy;
    for (const band of this.bands) {
      const f = this.reaches(band, x, z, y - Ry, y + Ry);
      if (f === null) continue;
      const dy = Math.max(0, f + band.lo - y, y - (f + band.hi)) / Ry;
      const r = R * Math.sqrt(Math.max(0, 1 - dy * dy));
      this.emit(true, x, z, 1, 0, r, r, band.mask);
    }
    this.flush(soft);
    return true;
  }

  private reserve(n: number): void {
    if (this.verts.length < n * 3) this.verts = new Float64Array(n * 6);
  }

  private mesh(geo: THREE.BufferGeometry, m: THREE.Matrix4, soft: boolean): void {
    const p = geo.attributes.position as THREE.BufferAttribute | undefined;
    if (!p) return;
    const e = m.elements;
    this.reserve(p.count);
    const v = this.verts;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      v[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
      v[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      v[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    const index = geo.index ? (geo.index.array as ArrayLike<number>) : null;
    this.solid(index, index ? index.length : p.count, soft);
  }

  private solid(index: ArrayLike<number> | null, count: number, soft: boolean): void {
    const v = this.verts;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < count; i++) {
      const k = (index ? index[i] : i) * 3;
      if (v[k] < x0) x0 = v[k];
      if (v[k] > x1) x1 = v[k];
      if (v[k + 1] < y0) y0 = v[k + 1];
      if (v[k + 1] > y1) y1 = v[k + 1];
      if (v[k + 2] < z0) z0 = v[k + 2];
      if (v[k + 2] > z1) z1 = v[k + 2];
    }
    const small = Math.max(x1 - x0, z1 - z0) < 4;
    for (const band of this.bands) {
      if (band.level !== undefined) {
        if (y1 <= band.level + band.lo || y0 >= band.level + band.hi) continue;
      } else if (small && this.reaches(band, (x0 + x1) / 2, (z0 + z1) / 2, y0 - 0.6, y1 + 0.6) === null) continue;
      this.polys.length = 0;
      for (let i = 0; i + 2 < count; i += 3) {
        const a = (index ? index[i] : i) * 3;
        const b = (index ? index[i + 1] : i + 1) * 3;
        const c = (index ? index[i + 2] : i + 2) * 3;
        this.triangle(band, v[a], v[a + 1], v[a + 2], v[b], v[b + 1], v[b + 2], v[c], v[c + 1], v[c + 2], 0);
      }
      if (this.polys.length > 0) this.footprint(band.mask);
    }
    this.flush(soft);
  }

  private triangle(band: Band, ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, depth: number): void {
    // długie trójkąty dzielimy, żeby grunt liczyć lokalnie
    if (band.level === undefined && depth < 4 && Math.max(Math.hypot(bx - ax, bz - az), Math.hypot(cx - bx, cz - bz), Math.hypot(ax - cx, az - cz)) > 3) {
      const abx = (ax + bx) / 2, aby = (ay + by) / 2, abz = (az + bz) / 2;
      const bcx = (bx + cx) / 2, bcy = (by + cy) / 2, bcz = (bz + cz) / 2;
      const cax = (cx + ax) / 2, cay = (cy + ay) / 2, caz = (cz + az) / 2;
      this.triangle(band, ax, ay, az, abx, aby, abz, cax, cay, caz, depth + 1);
      this.triangle(band, abx, aby, abz, bx, by, bz, bcx, bcy, bcz, depth + 1);
      this.triangle(band, cax, cay, caz, bcx, bcy, bcz, cx, cy, cz, depth + 1);
      this.triangle(band, abx, aby, abz, bcx, bcy, bcz, cax, cay, caz, depth + 1);
      return;
    }
    const f = this.reaches(band, (ax + bx + cx) / 3, (az + bz + cz) / 3, Math.min(ay, by, cy), Math.max(ay, by, cy));
    if (f === null) return;
    let poly = [ax, ay, az, bx, by, bz, cx, cy, cz];
    poly = clipY(poly, f + band.lo, 1);
    poly = clipY(poly, f + band.hi, -1);
    if (poly.length === 0) return;
    this.polys.push(poly.length / 3);
    for (let i = 0; i < poly.length; i += 3) this.polys.push(poly[i], poly[i + 2]);
  }

  private footprint(mask: number): void {
    const polys = this.polys;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < polys.length; i += polys[i] * 2 + 1) {
      for (let k = 1; k < polys[i] * 2 + 1; k += 2) {
        x0 = Math.min(x0, polys[i + k]);
        x1 = Math.max(x1, polys[i + k]);
        z0 = Math.min(z0, polys[i + k + 1]);
        z1 = Math.max(z1, polys[i + k + 1]);
      }
    }
    if (Math.max(x1 - x0, z1 - z0) <= SMALL * 1.42) {
      // prostokąt o najmniejszym polu (co 7,5°)
      let best = Infinity;
      let ux = 1, uz = 0, hx = 0, hz = 0, mx = 0, mz = 0;
      for (let step = 0; step < 12; step++) {
        const a = (step * Math.PI) / 24;
        const c = Math.cos(a);
        const s = Math.sin(a);
        let p0 = Infinity, p1 = -Infinity, q0 = Infinity, q1 = -Infinity;
        for (let i = 0; i < polys.length; i += polys[i] * 2 + 1) {
          for (let k = 1; k < polys[i] * 2 + 1; k += 2) {
            const p = polys[i + k] * c + polys[i + k + 1] * s;
            const q = -polys[i + k] * s + polys[i + k + 1] * c;
            p0 = Math.min(p0, p);
            p1 = Math.max(p1, p);
            q0 = Math.min(q0, q);
            q1 = Math.max(q1, q);
          }
        }
        const area = (p1 - p0 + 0.02) * (q1 - q0 + 0.02);
        if (area < best - 1e-6) {
          best = area;
          ux = c;
          uz = s;
          hx = (p1 - p0) / 2;
          hz = (q1 - q0) / 2;
          mx = ((p0 + p1) / 2) * c - ((q0 + q1) / 2) * s;
          mz = ((p0 + p1) / 2) * s + ((q0 + q1) / 2) * c;
        }
      }
      if (Math.max(hx, hz) * 2 <= SMALL) {
        this.emit(false, mx, mz, ux, uz, hx, hz, mask);
        return;
      }
    }
    this.raster(x0, x1, z0, z1, mask);
  }

  /** Obrys dużej lub złożonej bryły: małe komórki scalone w prostokąty (łuk zostaje przechodni). */
  private raster(x0: number, x1: number, z0: number, z1: number, mask: number): void {
    const polys = this.polys;
    const nx = Math.max(1, Math.ceil((x1 - x0) / this.cell));
    const nz = Math.max(1, Math.ceil((z1 - z0) / this.cell));
    const cw = (x1 - x0) / nx;
    const cd = (z1 - z0) / nz;
    const grid = new Uint8Array(nx * nz);
    for (let i = 0; i < polys.length; i += polys[i] * 2 + 1) {
      const n = polys[i];
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (let k = 0; k < n; k++) {
        const x = polys[i + 1 + k * 2];
        const z = polys[i + 2 + k * 2];
        a0 = Math.min(a0, x);
        a1 = Math.max(a1, x);
        b0 = Math.min(b0, z);
        b1 = Math.max(b1, z);
      }
      const i0 = Math.min(nx - 1, Math.max(0, Math.floor((a0 - x0) / (cw || 1) + 1e-4)));
      const i1 = Math.min(nx - 1, Math.max(0, Math.floor((a1 - x0) / (cw || 1) - 1e-4)));
      const k0 = Math.min(nz - 1, Math.max(0, Math.floor((b0 - z0) / (cd || 1) + 1e-4)));
      const k1 = Math.min(nz - 1, Math.max(0, Math.floor((b1 - z0) / (cd || 1) - 1e-4)));
      for (let ix = i0; ix <= Math.max(i0, i1); ix++) {
        for (let iz = k0; iz <= Math.max(k0, k1); iz++) {
          if (grid[ix * nz + iz]) continue;
          const mx = x0 + (ix + 0.5) * cw;
          const mz = z0 + (iz + 0.5) * cd;
          // oś rozdzielająca na którejś krawędzi wielokąta?
          let apart = false;
          for (let k = 0; k < n && !apart; k++) {
            const px = polys[i + 1 + k * 2];
            const pz = polys[i + 2 + k * 2];
            const q = (k + 1) % n;
            const ex = polys[i + 1 + q * 2] - px;
            const ez = polys[i + 2 + q * 2] - pz;
            if (ex * ex + ez * ez < 1e-10) continue;
            let lo = Infinity, hi = -Infinity;
            for (let j = 0; j < n; j++) {
              const s = -(polys[i + 1 + j * 2] - px) * ez + (polys[i + 2 + j * 2] - pz) * ex;
              lo = Math.min(lo, s);
              hi = Math.max(hi, s);
            }
            const c = -(mx - px) * ez + (mz - pz) * ex;
            const half = (Math.abs(ez) * cw + Math.abs(ex) * cd) / 2;
            apart = c - half > hi - 1e-7 || c + half < lo + 1e-7;
          }
          if (!apart) grid[ix * nz + iz] = 1;
        }
      }
    }
    // scalanie: pasy wzdłuż Z, potem identyczne pasy wzdłuż X
    for (let ix = 0; ix < nx; ix++) {
      for (let iz = 0; iz < nz; iz++) {
        if (!grid[ix * nz + iz]) continue;
        let end = iz;
        while (end + 1 < nz && grid[ix * nz + end + 1]) end++;
        let jx = ix;
        scan: while (jx + 1 < nx) {
          for (let k = iz; k <= end; k++) if (!grid[(jx + 1) * nz + k]) break scan;
          jx++;
        }
        for (let a = ix; a <= jx; a++) for (let k = iz; k <= end; k++) grid[a * nz + k] = 0;
        const w = Math.max(0.02, (jx - ix + 1) * cw);
        const d = Math.max(0.02, (end - iz + 1) * cd);
        this.emit(false, x0 + ix * cw + ((jx - ix + 1) * cw) / 2, z0 + iz * cd + ((end - iz + 1) * cd) / 2, 1, 0, w / 2, d / 2, mask);
      }
    }
  }
}

/**
 * Kształty z gotowej sceny (wnętrza). Pomija rzeczy ruchome (`userData.live`), przezroczyste
 * i świecące; zlepki brył rozkłada z powrotem (`userData.pieces`).
 */
export function addSceneShapes(gen: ShapeGenerator, root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const m = new THREE.Matrix4();
  const visit = (o: THREE.Object3D): void => {
    if (o.userData.live || !o.visible) return;
    const mesh = o as THREE.InstancedMesh;
    const mat = mesh.isMesh ? ((Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material) : null;
    if (mat && !mat.transparent && !(mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) {
      const hollow = mat.side === THREE.BackSide;
      const pieces = o.userData.pieces as Array<[THREE.BufferGeometry, THREE.Matrix4]> | undefined;
      if (mesh.isInstancedMesh) {
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, m);
          gen.add(mesh.geometry, m.premultiply(mesh.matrixWorld), 1, 1, 1, false, hollow);
        }
      } else if (pieces) {
        for (const [geo, local] of pieces) gen.add(geo, m.multiplyMatrices(o.matrixWorld, local), 1, 1, 1, false, hollow);
      } else gen.add(mesh.geometry, o.matrixWorld, 1, 1, 1, false, hollow);
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
}

/** Trójkąty kostki o rogach numerowanych bitami (x, y, z). */
const BOX_TRIS = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];

/** Sutherland–Hodgman względem płaszczyzny y = `y` (`side` 1 = zostaje góra, −1 = dół). */
function clipY(poly: number[], y: number, side: 1 | -1): number[] {
  const out: number[] = [];
  const n = poly.length;
  for (let i = 0; i < n; i += 3) {
    const j = (i + 3) % n;
    const a = (poly[i + 1] - y) * side;
    const b = (poly[j + 1] - y) * side;
    if (a >= 0) out.push(poly[i], poly[i + 1], poly[i + 2]);
    if ((a > 0 && b < 0) || (a < 0 && b > 0)) {
      const t = a / (a - b);
      out.push(poly[i] + (poly[j] - poly[i]) * t, y, poly[i + 2] + (poly[j + 2] - poly[i + 2]) * t);
    }
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Objazdy tras: zamknięta linia (próbki co ~1 m) omija to, co stoi w świecie
// ─────────────────────────────────────────────────────────────────────────────

export type RoutePoint = [number, number];

function lineFree(a: RoutePoint, b: RoutePoint, free: (x: number, z: number) => boolean): boolean {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.3);
  for (let i = 1; i < n; i++) {
    if (!free(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)) return false;
  }
  return true;
}

/** A* po siatce 0,6 m; trzyma się blisko pierwotnego przebiegu `near`. */
function findDetour(a: RoutePoint, b: RoutePoint, near: RoutePoint[], free: (x: number, z: number) => boolean, margin: number): RoutePoint[] | null {
  const cell = 0.6;
  let x0 = Math.min(a[0], b[0]);
  let x1 = Math.max(a[0], b[0]);
  let z0 = Math.min(a[1], b[1]);
  let z1 = Math.max(a[1], b[1]);
  for (const [x, z] of near) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  x0 -= margin;
  z0 -= margin;
  const w = Math.ceil((x1 + margin - x0) / cell) + 1;
  const h = Math.ceil((z1 + margin - z0) / cell) + 1;
  const g = new Float32Array(w * h).fill(Infinity);
  const from = new Int32Array(w * h).fill(-1);
  const state = new Uint8Array(w * h); // 1 wolne, 2 zajęte
  const away = new Float32Array(w * h); // mnożnik kosztu za oddalenie od trasy
  const heap: Array<[number, number]> = [];
  const push = (f: number, id: number): void => {
    let i = heap.push([f, id]) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= f) break;
      heap[i] = heap[p];
      i = p;
    }
    heap[i] = [f, id];
  };
  const pop = (): number => {
    const top = heap[0][1];
    const last = heap.pop()!;
    const n = heap.length;
    let i = 0;
    while (n > 0) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && heap[c + 1][0] < heap[c][0]) c++;
      if (heap[c][0] >= last[0]) break;
      heap[i] = heap[c];
      i = c;
    }
    if (n > 0) heap[i] = last;
    return top;
  };
  const start = Math.round((a[0] - x0) / cell) + Math.round((a[1] - z0) / cell) * w;
  const gi = Math.round((b[0] - x0) / cell);
  const gj = Math.round((b[1] - z0) / cell);
  g[start] = 0;
  push(0, start);
  while (heap.length) {
    const id = pop();
    const i = id % w;
    const j = (id / w) | 0;
    if (Math.abs(i - gi) <= 1 && Math.abs(j - gj) <= 1) {
      const path: RoutePoint[] = [];
      for (let k = id; k !== -1; k = from[k]) path.push([x0 + (k % w) * cell, z0 + ((k / w) | 0) * cell]);
      path.reverse();
      path[0] = a;
      path.push(b);
      return path;
    }
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        const ni = i + di;
        const nj = j + dj;
        if ((!di && !dj) || ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
        const nid = ni + nj * w;
        const x = x0 + ni * cell;
        const z = z0 + nj * cell;
        const step = (di && dj ? Math.SQRT2 : 1) * cell;
        if (g[id] + step >= g[nid]) continue;
        if (!state[nid]) {
          state[nid] = free(x, z) ? 1 : 2;
          let d = Infinity;
          for (let k = 0; state[nid] === 1 && k < near.length; k += 4) d = Math.min(d, (near[k][0] - x) ** 2 + (near[k][1] - z) ** 2);
          away[nid] = 1 + 0.1 * Math.sqrt(d);
        }
        if (state[nid] === 2) continue;
        const cost = g[id] + step * away[nid];
        if (cost >= g[nid]) continue;
        g[nid] = cost;
        from[nid] = id;
        push(cost + Math.hypot(ni - gi, nj - gj) * cell, nid);
      }
    }
  }
  return null;
}

/**
 * Zastępuje zablokowane odcinki zamkniętej trasy objazdami. `free` mówi, czy środek
 * pojazdu (lub postaci) mieści się w punkcie. Odcinki bez objazdu zostają jak były.
 */
export function detourLoop(line: readonly RoutePoint[], free: (x: number, z: number) => boolean): RoutePoint[] {
  const n = line.length;
  const ok = line.map(([x, z]) => free(x, z));
  if (ok.every(Boolean)) return line.slice();
  let first = 0;
  while (first < n && !(ok[first] && ok[(first + n - 1) % n] && ok[(first + n - 2) % n] && ok[(first + n - 3) % n])) first++;
  if (first === n) return line.slice();
  const pts = line.map((_, i) => line[(first + i) % n]);
  const good = pts.map(([x, z]) => free(x, z));
  const out: RoutePoint[] = [];
  let i = 0;
  while (i < n) {
    if (good[i] || out.length === 0) {
      out.push(pts[i++]);
      continue;
    }
    // koniec przeszkody: kilka wolnych próbek z rzędu
    let j = i;
    while (j < n && !(good[j] && good[(j + 1) % n] && good[(j + 2) % n] && good[(j + 3) % n])) j++;
    const back = Math.min(3, out.length - 1);
    out.length -= back;
    const a = out[out.length - 1];
    const end = Math.min(n - 1, j + 3);
    const b = good[end % n] ? pts[end] : pts[Math.min(j, n - 1)];
    const near = pts.slice(Math.max(0, i - 4), end + 1);
    const raw = free(b[0], b[1]) ? findDetour(a, b, near, free, 14) ?? findDetour(a, b, near, free, 30) : null;
    // objazd dookoła pół miasta jest gorszy niż otarcie się o przeszkodę
    let long = 0;
    for (let k = 1; raw && k < raw.length; k++) long += Math.hypot(raw[k][0] - raw[k - 1][0], raw[k][1] - raw[k - 1][1]);
    if (!raw || long > (end - i + back) * 1.6 + 16) {
      for (let k = i - back; k < end; k++) out.push(pts[k]);
      i = end;
      continue;
    }
    // skróty „na widoczność”, potem próbki co ~1 m
    let k = 0;
    const part: RoutePoint[] = [];
    while (k < raw.length - 1) {
      let m = Math.min(raw.length - 1, k + 14);
      while (m > k + 1 && !lineFree(raw[k], raw[m], free)) m--;
      const [p, q] = [raw[k], raw[m]];
      const steps = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1])));
      for (let s = 1; s <= steps; s++) part.push([p[0] + ((q[0] - p[0]) * s) / steps, p[1] + ((q[1] - p[1]) * s) / steps]);
      k = m;
    }
    part.pop(); // punkt `b` dołoży pętla główna
    // zaokrąglenie załamań tam, gdzie jest na to miejsce
    for (let pass = 0; pass < 3; pass++) {
      for (let q = 0; q < part.length; q++) {
        const p = q ? part[q - 1] : a;
        const r = q + 1 < part.length ? part[q + 1] : b;
        const x = (p[0] + 2 * part[q][0] + r[0]) / 4;
        const z = (p[1] + 2 * part[q][1] + r[1]) / 4;
        if (free(x, z) && lineFree(p, [x, z], free) && lineFree([x, z], r, free)) part[q] = [x, z];
      }
    }
    for (const p of part) out.push(p);
    i = end;
  }
  return out;
}
