/**
 * placeProps.ts — zaplecze ręcznie układanych miejsc: płoty, ogródki, stoły, ule, wozy, maszyny,
 * namioty i łodzie. Wszystko trafia do wspólnego `Kit`, więc nie dokłada rysowań.
 */

import * as THREE from 'three';
import { tread } from './footprints';
import { Skin } from './weathering';
import { blob, type Kit } from './wildKit';
import { hash2 } from './wildTerrain';

const WOOD = 0x6b4a30;
const PLANK = 0x8a6a48;
const DARK = 0x3f2e20;
const IRON = 0x3c4144;
const RUBBER = 0x17171a;

/** Układ lokalny stojący na gruncie w (x, z), obrócony o `ry`. */
export class Spot {
  readonly y: number;
  private readonly c: number;
  private readonly s: number;

  constructor(readonly k: Kit, readonly x: number, readonly z: number, readonly ry = 0, y?: number) {
    this.y = y ?? k.h(x, z);
    this.c = Math.cos(ry);
    this.s = Math.sin(ry);
  }

  at(lx: number, lz: number): [number, number] {
    return [this.x + lx * this.c + lz * this.s, this.z - lx * this.s + lz * this.c];
  }

  box(w: number, h: number, d: number, lx: number, up: number, lz: number, hex: number, turn = 0): void {
    const [x, z] = this.at(lx, lz);
    this.k.box(w, h, d, x, this.y + up, z, hex, this.ry + turn);
  }

  round(w: number, h: number, d: number, lx: number, up: number, lz: number, hex: number, r = 0.1): void {
    const [x, z] = this.at(lx, lz);
    this.k.round(w, h, d, x, this.y + up, z, hex, this.ry, r);
  }

  cyl(rt: number, rb: number, h: number, lx: number, up: number, lz: number, hex: number, seg = 10): void {
    const [x, z] = this.at(lx, lz);
    this.k.cyl(rt, rb, h, x, this.y + up, z, hex, seg);
  }

  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, hex: number, seg = 6): void {
    const [x0, z0] = this.at(ax, az), [x1, z1] = this.at(bx, bz);
    this.k.beam(x0, this.y + ay, z0, x1, this.y + by, z1, r, hex, seg);
  }

  /** Gotowa bryła w układzie lokalnym. */
  geo(g: THREE.BufferGeometry, hex: number, lx: number, up: number, lz: number, shade = 0.08): void {
    const [x, z] = this.at(lx, lz);
    this.k.add(g, hex, x, this.y + up, z, this.ry, shade);
  }

  /** Koło jezdne osią wzdłuż lokalnego X. */
  wheel(r: number, w: number, lx: number, lz: number, rim = 0x9a8a5a): void {
    this.geo(new THREE.CylinderGeometry(r, r, w, 18).rotateZ(Math.PI / 2), RUBBER, lx, r, lz);
    this.geo(new THREE.CylinderGeometry(r * 0.52, r * 0.52, w + 0.03, 12).rotateZ(Math.PI / 2), rim, lx, r, lz);
  }

  solid(hx: number, hz: number, lx = 0, lz = 0): void {
    const [x, z] = this.at(lx, lz);
    this.k.block(x, z, hx, hz, this.ry);
  }
}

/** Ścieżka po gruncie: jedna wstęga z nierównym brzegiem i wydeptanym, jaśniejszym środkiem. */
export function path(k: Kit, pts: Array<[number, number]>, w: number, hex = 0xb7a986): void {
  const mid: Array<[number, number]> = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    tread(ax, az, bx, bz, w / 2 + 0.05);
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2.4));
    for (let j = 1; j <= n; j++) mid.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n]);
  }
  const edge = new THREE.Color(hex).multiplyScalar(0.42), core = new THREE.Color(hex).multiplyScalar(0.68);
  const rows = mid.map(([x, z], i) => {
    const [ax, az] = mid[Math.max(0, i - 1)], [bx, bz] = mid[Math.min(mid.length - 1, i + 1)];
    const l = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / l, nz = (bx - ax) / l;
    return [-1, -0.62, 0, 0.62, 1].map((u, c) => {
      const o = (u * w) / 2 * (c % 4 ? 1 : 0.94 + hash2(i, c, 5) * 0.16);
      const px = x + nx * o, pz = z + nz * o;
      return [px, k.h(px, pz) + (c % 4 ? 0.075 : 0.012), pz, c % 4 ? 1 : 0];
    });
  });
  const pos: number[] = [], col: number[] = [];
  const push = (v: number[]): void => {
    pos.push(v[0], v[1], v[2]);
    const c = v[3] ? core : edge;
    col.push(c.r, c.g, c.b);
  };
  for (let i = 1; i < rows.length; i++) for (let c = 0; c < 4; c++) {
    const [a, b, d, e] = [rows[i - 1][c], rows[i - 1][c + 1], rows[i][c], rows[i][c + 1]];
    for (const v of [a, b, d, b, e, d]) push(v);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  k.raw(g, Skin.Concrete);
}

/** Płot sztachetowy między punktami. */
export function pickets(k: Kit, pts: Array<[number, number]>, hex = 0xb8ae96): void {
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 0.34)), ry = -Math.atan2(bz - az, bx - ax);
    for (let j = 0; j <= n; j++) {
      const x = ax + ((bx - ax) * j) / n, z = az + ((bz - az) * j) / n, y = k.h(x, z);
      const post = j % 8 === 0;
      k.box(post ? 0.12 : 0.1, (post ? 1.2 : 1.02) + hash2(i, j, 8) * 0.05, post ? 0.12 : 0.03, x, y - 0.05, z, hex, ry);
    }
    const m = Math.max(1, Math.round(len / 2.7));
    for (let j = 1; j <= m; j++) {
      const x0 = ax + ((bx - ax) * (j - 1)) / m, z0 = az + ((bz - az) * (j - 1)) / m, x1 = ax + ((bx - ax) * j) / m, z1 = az + ((bz - az) * j) / m;
      for (const up of [0.32, 0.8]) k.beam(x0, k.h(x0, z0) + up, z0, x1, k.h(x1, z1) + up, z1, 0.035, hex, 4);
    }
    k.block((ax + bx) / 2, (az + bz) / 2, len / 2, 0.1, ry);
  }
}

/** Żywopłot przycięty w sześcian, z lekko poszarpanym wierzchem. */
export function hedge(k: Kit, ax: number, az: number, bx: number, bz: number, h = 1, w = 0.8): void {
  const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 1.3)), ry = -Math.atan2(bz - az, bx - ax);
  for (let j = 0; j < n; j++) {
    const t = (j + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    const g = new THREE.BoxGeometry(len / n + 0.1, h, w, 2, 2, 2);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const r = (hash2(Math.round(p.getX(i) * 9) + j * 7, Math.round(p.getY(i) * 11 + p.getZ(i) * 13), 14) - 0.5) * 0.16;
      p.setXYZ(i, p.getX(i) + r, p.getY(i) + r + h / 2, p.getZ(i) + r);
    }
    g.computeVertexNormals();
    k.add(g, j % 2 ? 0x46602f : 0x4f6a34, x, k.h(x, z) - 0.05, z, ry, 0.35);
  }
  k.block((ax + bx) / 2, (az + bz) / 2, len / 2, w / 2, ry);
}

/** Ogródek: grządki z rzędami warzyw, słoneczniki i strach na wróble. */
export function garden(k: Kit, x: number, z: number, w: number, d: number, seed: number): void {
  const beds = Math.max(2, Math.floor(w / 1.7));
  for (let b = 0; b < beds; b++) {
    const bx = x - w / 2 + (b + 0.5) * (w / beds);
    const kind = Math.floor(hash2(seed, b, 21) * 4);
    for (let s = 0; s < Math.ceil(d / 3); s++) {
      const sz = z - d / 2 + (s + 0.5) * (d / Math.ceil(d / 3));
      k.box(1, 0.2, d / Math.ceil(d / 3) + 0.05, bx, k.h(bx, sz) - 0.06, sz, 0x54402c);
    }
    for (let i = 0; i < d / 0.62; i++) {
      const pz = z - d / 2 + 0.35 + i * 0.62;
      if (pz > z + d / 2 - 0.2) break;
      const y = k.h(bx, pz) + 0.12, r = hash2(seed + b, i, 22);
      if (kind === 0) k.add(blob(0.2 + r * 0.08, 0, 0.4, i).scale(1, 0.8, 1), 0x7a9a58, bx, y + 0.12, pz);
      else if (kind === 1) {
        k.beam(bx, y - 0.1, pz, bx, y + 1.25, pz, 0.018, 0xa08a5c, 4);
        k.add(blob(0.2, 0, 0.6, i).scale(0.8, 2.4, 0.8), 0x4f7036, bx, y + 0.55, pz);
        for (const e of [0.35, 0.75]) k.add(new THREE.IcosahedronGeometry(0.06, 0), 0xc23a2c, bx + 0.14, y + e, pz + 0.08);
      } else if (kind === 2) for (const e of [-0.24, 0.24]) k.add(new THREE.ConeGeometry(0.1, 0.38, 5), 0x5f8a3e, bx + e, y + 0.17, pz);
      else k.add(blob(0.24, 0, 0.5, i), [0xd9a13a, 0x5a7a3c, 0xb8433c][i % 3], bx, y + 0.12, pz);
    }
  }
  for (let i = 0; i < 5; i++) {
    const sx = x - w / 2 + 0.5 + i * ((w - 1) / 4), sz = z - d / 2 - 0.5, y = k.h(sx, sz), h = 1.7 + hash2(seed, i, 23) * 0.6;
    k.beam(sx, y, sz, sx, y + h, sz, 0.025, 0x5f7a36, 5);
    k.add(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 10).rotateX(1.2), 0xe0ae2e, sx, y + h, sz + 0.05);
    k.add(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 8).rotateX(1.2), 0x4a3020, sx, y + h + 0.01, sz + 0.06);
    for (const e of [0.5, 0.9]) k.add(new THREE.SphereGeometry(0.16, 6, 3).scale(1.3, 0.15, 0.8), 0x5f7a36, sx + (i % 2 ? 0.14 : -0.14), y + h * e * 0.8, sz);
  }
}

/** Stół z dwiema ławami. */
export function picnic(k: Kit, x: number, z: number, ry = 0): void {
  const p = new Spot(k, x, z, ry);
  for (const o of [-0.28, 0, 0.28]) p.box(1.9, 0.06, 0.25, 0, 0.72, o, PLANK);
  for (const o of [-0.8, 0.8]) p.box(1.9, 0.06, 0.28, 0, 0.42, o, PLANK);
  for (const e of [-0.7, 0.7]) {
    p.beam(e, 0, -0.75, e, 0.72, -0.2, 0.05, WOOD);
    p.beam(e, 0, 0.75, e, 0.72, 0.2, 0.05, WOOD);
    p.box(0.08, 0.08, 1.8, e, 0.34, 0, WOOD);
  }
  p.solid(0.95, 0.9);
}

/** Grill i kociołek nie wchodzą w rachubę: beczka, jaką stawia się wszędzie. */
export function barrel(k: Kit, x: number, z: number, hex = 0x7a5a3c): void {
  const y = k.h(x, z);
  const g = new THREE.LatheGeometry([[0.26, 0], [0.33, 0.25], [0.35, 0.45], [0.33, 0.65], [0.26, 0.9], [0.01, 0.88]].map(([r, h]) => new THREE.Vector2(r, h)), 12);
  k.add(g, hex, x, y - 0.03, z);
  for (const h of [0.2, 0.68]) k.cyl(0.345, 0.345, 0.05, x, y + h, z, IRON, 12);
  k.round_block(x, z, 0.36);
}

export function crate(k: Kit, x: number, z: number, s = 0.9, ry = 0, up = 0): void {
  const p = new Spot(k, x, z, ry);
  p.box(s, s * 0.8, s, 0, up, 0, PLANK);
  for (const a of [-1, 1]) for (const b of [-1, 1]) p.box(0.08, s * 0.82, 0.08, (a * s) / 2, up, (b * s) / 2, WOOD);
  if (!up) p.solid(s / 2, s / 2);
}

/** Ul słowiański z daszkiem. */
export function beehive(k: Kit, x: number, z: number, hex: number): void {
  const p = new Spot(k, x, z);
  for (const a of [-0.24, 0.24]) for (const b of [-0.2, 0.2]) p.box(0.07, 0.35, 0.07, a, 0, b, DARK);
  p.box(0.62, 0.75, 0.55, 0, 0.32, 0, hex);
  p.box(0.3, 0.05, 0.04, 0, 0.45, 0.29, DARK);
  k.roof(0.85, 0.3, 0.8, x, p.y + 1.06, z, 0x5a5a56);
  p.solid(0.35, 0.32);
}

/** Wóz drabiniasty z sianem. */
export function hayCart(k: Kit, x: number, z: number, ry = 0): void {
  const p = new Spot(k, x, z, ry);
  p.box(1.3, 0.1, 3.4, 0, 0.75, 0, PLANK);
  for (const s of [-1, 1]) {
    for (const e of [-1.1, 1.1]) {
      p.geo(new THREE.TorusGeometry(0.5, 0.06, 6, 18).rotateY(Math.PI / 2), WOOD, s * 0.85, 0.52, e);
      for (let i = 0; i < 4; i++) p.geo(new THREE.BoxGeometry(0.05, 0.98, 0.05).rotateX((i / 4) * Math.PI), WOOD, s * 0.85, 0.52, e);
    }
    p.beam(s * 0.65, 0.85, -1.7, s * 0.95, 1.6, -1.7, 0.04, WOOD);
    p.beam(s * 0.65, 0.85, 1.7, s * 0.95, 1.6, 1.7, 0.04, WOOD);
    p.beam(s * 0.95, 1.6, -1.8, s * 0.95, 1.6, 1.8, 0.045, WOOD);
    for (let i = 0; i < 6; i++) p.beam(s * 0.65, 0.85, -1.4 + i * 0.56, s * 0.95, 1.6, -1.4 + i * 0.56, 0.025, WOOD, 4);
  }
  p.k.as(Skin.Thatch, () => p.geo(blob(1, 2, 0.25, 7).scale(0.95, 0.7, 1.8), 0xc4a24c, 0, 1.55, 0, 0.2));
  p.beam(0, 0.7, 1.7, 0, 0.35, 3.9, 0.06, WOOD);
  p.solid(1, 1.8);
}

/** Płaska przyczepa rolnicza z burtami. */
export function trailer(k: Kit, x: number, z: number, ry = 0, hex = 0x4a6a4a): void {
  const p = new Spot(k, x, z, ry);
  p.box(2.2, 0.16, 4.6, 0, 0.95, 0, IRON);
  for (const s of [-1, 1]) {
    p.box(0.07, 0.65, 4.6, s * 1.08, 1.1, 0, hex);
    p.box(2.2, 0.65, 0.07, 0, 1.1, s * 2.27, hex);
    for (const e of [-1.4, 1.4]) p.wheel(0.45, 0.26, s * 0.95, e);
    for (const e of [-1.5, 0, 1.5]) p.box(0.1, 0.72, 0.1, s * 1.12, 1.06, e, IRON);
  }
  p.k.as(Skin.Thatch, () => p.geo(blob(1, 2, 0.2, 11).scale(1, 0.4, 2.1), 0xb89a56, 0, 1.55, 0, 0.2));
  p.beam(0, 0.85, 2.3, 0, 0.5, 4, 0.07, IRON);
  p.solid(1.15, 2.35);
}

/** Kombajn „Bizon”: heder, kabina, zbiornik i wytrząsacze. */
export function combine(k: Kit, x: number, z: number, ry = 0): void {
  const p = new Spot(k, x, z, ry);
  const red = 0xa8402e, cream = 0xd9cfb4;
  p.round(2.3, 1.5, 4.8, 0, 1.2, -0.8, red, 0.16);
  p.round(2.1, 0.8, 2.6, 0, 2.7, -0.6, red, 0.12);
  p.round(1.5, 1.5, 1.4, 0, 2.6, 1.6, cream, 0.1);
  p.box(1.3, 0.9, 0.05, 0, 3, 2.32, 0x2b3a42);
  for (const s of [-1, 1]) p.box(0.05, 0.9, 1.1, s * 0.76, 3, 1.6, 0x2b3a42);
  p.box(1.7, 0.1, 1.7, 0, 4.1, 1.6, red);
  for (const s of [-1, 1]) {
    p.wheel(0.85, 0.55, s * 1.25, 1.2, 0xd9a83b);
    p.wheel(0.5, 0.35, s * 1.05, -2.7, 0xd9a83b);
    p.beam(s * 0.9, 1.6, 2, s * 1.4, 0.7, 3.6, 0.1, IRON);
  }
  p.box(4.6, 0.7, 0.9, 0, 0.35, 3.8, red);
  p.box(4.7, 0.1, 1.2, 0, 0.3, 4.3, IRON);
  p.geo(new THREE.CylinderGeometry(0.28, 0.28, 4.4, 10).rotateZ(Math.PI / 2), 0xb0aca0, 0, 0.75, 4);
  for (let a = 0; a < 5; a++) {
    const u = (a / 5) * Math.PI * 2;
    p.beam(-2.2, 1.35 + Math.sin(u) * 0.55, 4.6 + Math.cos(u) * 0.55, 2.2, 1.35 + Math.sin(u) * 0.55, 4.6 + Math.cos(u) * 0.55, 0.04, 0xd9a83b, 5);
    for (const e of [-2.2, 2.2]) p.beam(e, 1.35, 4.6, e, 1.35 + Math.sin(u) * 0.55, 4.6 + Math.cos(u) * 0.55, 0.03, 0xd9a83b, 4);
  }
  p.geo(new THREE.CylinderGeometry(0.16, 0.16, 3.4, 10).rotateX(Math.PI / 2 - 0.25), cream, -1.3, 3.4, -1.4);
  p.box(1.9, 1.1, 0.8, 0, 1.3, -3.4, 0x7a2f24);
  p.cyl(0.08, 0.08, 1, 0.7, 3.4, -1.2, IRON);
  p.solid(1.6, 3.2);
  p.solid(2.4, 0.8, 0, 4.1);
}

/** Wieża ciśnień na nogach. */
export function waterTower(k: Kit, x: number, z: number, h = 16): void {
  const p = new Spot(k, x, z);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, b = ((i + 1) / 6) * Math.PI * 2;
    p.beam(Math.cos(a) * 3.2, -0.3, Math.sin(a) * 3.2, Math.cos(a) * 2.2, h, Math.sin(a) * 2.2, 0.2, 0x9a968c, 8);
    for (const t of [0.33, 0.66]) {
      const r = 3.2 - t;
      p.beam(Math.cos(a) * r, h * t, Math.sin(a) * r, Math.cos(b) * r, h * t, Math.sin(b) * r, 0.09, 0x8a867c, 5);
      p.beam(Math.cos(a) * r, h * t, Math.sin(a) * r, Math.cos(b) * (r - 0.33), h * Math.min(1, t + 0.33), Math.sin(b) * (r - 0.33), 0.05, 0x7a766c, 4);
    }
    p.k.round_block(x + Math.cos(a) * 3.1, z + Math.sin(a) * 3.1, 0.35);
  }
  p.k.as(Skin.Plaster, () => {
    p.cyl(3.6, 2.4, 1.2, 0, h - 0.2, 0, 0xb7b2a4, 24);
    p.cyl(3.6, 3.6, 3.6, 0, h + 1, 0, 0xcfc8b4, 24);
  });
  p.cyl(0.2, 4, 1.5, 0, h + 4.6, 0, 0x7a3a30, 24);
  p.cyl(0.35, 0.35, h, 0, 0, 0, 0x6a6e70, 10);
}

/** Namiot kanadyjka. */
export function tent(k: Kit, x: number, z: number, ry: number, hex: number): void {
  const p = new Spot(k, x, z, ry);
  const g = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-1.15, 0), new THREE.Vector2(1.15, 0), new THREE.Vector2(0.12, 1.5), new THREE.Vector2(-0.12, 1.5)]), { depth: 2.7, bevelEnabled: false }).translate(0, 0, -1.35);
  p.geo(g, hex, 0, 0, 0);
  p.geo(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.4, 0), new THREE.Vector2(0.4, 0), new THREE.Vector2(0, 1.15)])), 0x26241f, 0, 0.02, 1.37);
  for (const s of [-1, 1]) for (const e of [-1.3, 1.3]) p.beam(s * 0.6, 0.8, e, s * 1.9, 0, e * 1.25, 0.012, 0xd8d2c0, 3);
  p.solid(1.1, 1.4);
}

/** Łódź wiosłowa; `flip` leży dnem do góry na brzegu. */
export function rowboat(k: Kit, x: number, z: number, ry: number, hex: number, y?: number, flip = false): void {
  const p = new Spot(k, x, z, ry, y);
  const pos: number[] = [], rows = 9;
  const rim = (t: number): [number, number, number] => {
    const w = 0.68 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)), 0.6);
    return [w, 0.5 + 0.14 * Math.pow(Math.abs(t * 2 - 1), 2), -1.9 + t * 3.8];
  };
  for (let i = 0; i < rows; i++) {
    const [w0, h0, z0] = rim(i / rows), [w1, h1, z1] = rim((i + 1) / rows);
    const ring = (w: number, h: number, zz: number): number[][] => [[-w, h, zz], [-w * 0.72, 0.1, zz], [0, 0, zz], [w * 0.72, 0.1, zz], [w, h, zz]];
    const a = ring(w0, h0, z0), b = ring(w1, h1, z1);
    for (let j = 0; j < 4; j++) for (const [m, n, o] of [[a[j], a[j + 1], b[j]], [b[j], a[j + 1], b[j + 1]]]) {
      pos.push(...m, ...n, ...o, ...m, ...o, ...n);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  if (flip) g.rotateZ(Math.PI).translate(0, 0.62, 0);
  p.geo(g, hex, 0, 0, 0);
  if (!flip) {
    for (const e of [-0.9, 0.3]) p.box(1.15, 0.05, 0.26, 0, 0.34, e, PLANK);
    for (const s of [-1, 1]) p.beam(s * 0.3, 0.45, -0.6, s * 0.45, 0.5, 1.5, 0.025, 0xb89a6a, 5);
  }
  if (y === undefined) p.solid(0.65, 1.8);
}

/** Słupy z przewodami między punktami. */
export function poles(k: Kit, pts: Array<[number, number]>, h = 7.5): void {
  pts.forEach(([x, z], i) => {
    const y = k.h(x, z);
    const [ox, oz] = pts[Math.min(i + 1, pts.length - 1)], [px, pz] = pts[Math.max(0, i - 1)];
    const dir = Math.atan2(ox - px, oz - pz);
    k.cyl(0.11, 0.16, h, x, y - 0.3, z, 0x5c4a38, 8);
    k.box(1.7, 0.12, 0.12, x, y + h - 0.9, z, 0x5c4a38, dir);
    k.round_block(x, z, 0.2);
    if (i === 0) return;
    const y0 = k.h(px, pz);
    for (const s of [-0.75, 0.75]) {
      const wx = Math.cos(dir) * s, wz = -Math.sin(dir) * s;
      let last: [number, number, number] = [px + wx, y0 + h - 0.72, pz + wz];
      for (let t = 1; t <= 6; t++) {
        const u = t / 6, next: [number, number, number] = [px + (x - px) * u + wx, y0 + (y - y0) * u + h - 0.72 - Math.sin(Math.PI * u) * 0.9, pz + (z - pz) * u + wz];
        k.beam(...last, ...next, 0.018, 0x26282a, 3);
        last = next;
      }
    }
  });
}

/** Sznur z praniem. */
export function laundry(k: Kit, x: number, z: number, ry: number, seed = 1): void {
  const p = new Spot(k, x, z, ry);
  for (const e of [-3, 3]) {
    p.cyl(0.05, 0.06, 2.1, e, -0.1, 0, WOOD, 6);
    const [bx, bz] = p.at(e, 0);
    k.round_block(bx, bz, 0.1);
  }
  p.beam(-3, 1.95, 0, 3, 1.95, 0, 0.012, 0xd8d2c0, 3);
  const cloth = [0xe8e4da, 0x8aa4b8, 0xc07a6a, 0xd9c48a, 0x7a8a6a];
  for (let i = 0; i < 7; i++) p.box(0.5 + hash2(seed, i, 31) * 0.25, 0.7 + hash2(seed, i, 32) * 0.45, 0.02, -2.5 + i * 0.82, 0.85 + (1 - hash2(seed, i, 32)) * 0.4, 0, cloth[Math.floor(hash2(seed, i, 33) * 5)], (hash2(seed, i, 34) - 0.5) * 0.3);
}

/** Wózek na szynach polnej kolejki, pełen soli. */
export function saltCart(k: Kit, x: number, z: number, ry: number): void {
  const p = new Spot(k, x, z, ry);
  p.box(1, 0.12, 1.6, 0, 0.42, 0, IRON);
  for (const s of [-1, 1]) for (const e of [-0.5, 0.5]) p.geo(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 12).rotateZ(Math.PI / 2), IRON, s * 0.38, 0.28, e);
  k.extrude([[-0.45, 0.52], [0.45, 0.52], [0.78, 1.25], [-0.78, 1.25]], 1.6, x, p.y, z, 0x6a5a4c, ry);
  p.geo(blob(0.75, 1, 0.2, 5).scale(0.95, 0.5, 1), 0xf0ede2, 0, 1.24, 0);
  p.solid(0.7, 0.85);
}

/** Tor wąski: dwie szyny i podkłady. */
export function rails(k: Kit, ax: number, az: number, bx: number, bz: number): void {
  const len = Math.hypot(bx - ax, bz - az), ry = Math.atan2(bx - ax, bz - az), n = Math.ceil(len / 0.8);
  const sx = Math.cos(ry) * 0.38, sz = -Math.sin(ry) * 0.38;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    k.box(1.2, 0.1, 0.18, x, k.h(x, z), z, DARK, ry);
  }
  const m = Math.ceil(len / 5);
  for (let i = 0; i < m; i++) for (const s of [-1, 1]) {
    const x0 = ax + ((bx - ax) * i) / m + sx * s, z0 = az + ((bz - az) * i) / m + sz * s, x1 = ax + ((bx - ax) * (i + 1)) / m + sx * s, z1 = az + ((bz - az) * (i + 1)) / m + sz * s;
    k.beam(x0, k.h(x0, z0) + 0.15, z0, x1, k.h(x1, z1) + 0.15, z1, 0.045, 0x6a5a50, 4);
  }
}

/** Ciągnik Ursus: maska z kratą, kabina na słupkach, błotniki, komin i koła z bieżnikiem. Przodem do +z. */
export function tractor(k: Kit, x: number, z: number, ry = 0, hex = 0xb03a30): void {
  const p = new Spot(k, x, z, ry);
  p.round(0.78, 0.72, 1.9, 0, 0.95, 0.95, hex, 0.12);
  p.box(0.7, 0.62, 0.06, 0, 1, 1.92, 0x1d1f20);
  for (let i = 0; i < 5; i++) p.box(0.72, 0.03, 0.03, 0, 1.06 + i * 0.12, 1.96, 0x9a9c98);
  for (const s of [-1, 1]) {
    p.geo(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12).rotateX(Math.PI / 2), 0xf2e6b8, s * 0.24, 1.44, 1.97);
    for (let i = 0; i < 4; i++) p.box(0.02, 0.26, 0.05, s * 0.4, 1.08, 0.5 + i * 0.3, 0x2a1512);
  }
  p.box(0.5, 0.42, 2.7, 0, 0.55, 0.3, IRON);
  p.cyl(0.04, 0.05, 0.95, 0.27, 1.6, 1.3, 0x2b2c2d, 8);
  p.cyl(0.06, 0.06, 0.3, 0.27, 1.85, 1.3, 0x55504a, 8);
  // kabina: słupki, szyby, dach, fotel i kierownica
  for (const s of [-1, 1]) {
    p.beam(s * 0.62, 1.1, 0.02, s * 0.6, 2.42, -0.1, 0.035, hex);
    p.beam(s * 0.62, 1.1, -1.25, s * 0.6, 2.42, -1.2, 0.035, hex);
    p.box(0.02, 0.92, 1.1, s * 0.62, 1.46, -0.62, 0x53656c);
  }
  p.box(1.18, 0.86, 0.02, 0, 1.52, -0.02, 0x53656c);
  p.box(1.18, 0.8, 0.02, 0, 1.55, -1.25, 0x53656c);
  p.round(1.46, 0.14, 1.6, 0, 2.4, -0.64, hex, 0.06);
  p.box(1.24, 0.5, 1.3, 0, 0.95, -0.62, 0x2b2c2d);
  for (const s of [-1, 1]) {
    // koła z klockami bieżnika
    for (const [r, w, lx, lz] of [[0.74, 0.36, 0.86, -0.72], [0.4, 0.22, 0.7, 1.42]] as const) {
      p.wheel(r, w, s * lx, lz, 0xd9b23a);
      const n = r > 0.5 ? 18 : 12;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        p.geo(new THREE.BoxGeometry(w * 0.52, 0.07, 0.09).rotateX(-a), RUBBER, s * lx + (i % 2 ? 1 : -1) * w * 0.24, r + Math.cos(a) * r, lz + Math.sin(a) * r);
      }
    }
    p.geo(new THREE.CylinderGeometry(0.9, 0.9, 0.42, 14, 1, true, -0.2, 2.5).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2 + 0.2), hex, s * 0.86, 0.74, -0.72);
  }
  p.beam(0, 0.6, -1.3, 0, 0.5, -1.75, 0.05, IRON);
  p.solid(1.1, 1.75, 0, 0.3);
}

/** Bela słomy: leżący walec z nawiniętymi warstwami na czole. */
export function bale(k: Kit, x: number, z: number, ry = 0, up = 0): void {
  const y = k.h(x, z) + up;
  k.as(Skin.Thatch, () => k.add(new THREE.CylinderGeometry(0.75, 0.75, 1.25, 16).rotateZ(Math.PI / 2), 0xc2a252, x, y + 0.72, z, ry, 0.2));
  for (const s of [-1, 1]) for (const r of [0.6, 0.4, 0.2]) {
    k.add(new THREE.TorusGeometry(r, 0.018, 4, 14).rotateY(Math.PI / 2), 0x8f7434, x + Math.cos(ry) * s * 0.63, y + 0.72, z - Math.sin(ry) * s * 0.63, ry);
  }
  if (!up) k.round_block(x, z, 0.8);
}
