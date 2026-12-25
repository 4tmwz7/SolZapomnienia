/**
 * wildPlaces.ts — ręcznie ułożone miejsca północy i zachodu. Każde dostaje `Kit`
 * i współrzędne bezwzględne; ruchome części zwraca w `spin`.
 */

import * as THREE from 'three';
import { WILD_CACHES, WILD_POIS, type WildPlaceKind, type WildPlace } from '../data/wildlands';
import { Kit, blob, boulder, paint, merge, textPlane, type Sign } from './wildKit';
import { damLevel, hash2 } from './wildTerrain';
import { tread, treadRect } from './footprints';
import { Skin } from './weathering';
import type { TreeKind } from './landTrees';
import { Spot, barrel, beehive, combine, crate, garden, hayCart, hedge, laundry, path, pickets, picnic, poles, rails, rowboat, saltCart, tent, tractor, trailer, waterTower } from './placeProps';

export interface Spin { obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }
export interface PlaceCtx {
  kit: Kit;
  p: WildPlace;
  group: THREE.Group;
  solid: THREE.Material;
  spin: Spin[];
  signs: Sign[];
  /** drzewo ze wspólnego zestawu, z kolizją pnia */
  plant(x: number, z: number, s: number, kind: TreeKind): void;
}

const WOOD = 0x6b4a30;
const DARK = 0x3f2e20;
const STONE = 0x8f897c;
const WHITE = 0xe4dfd0;
const CONCRETE = 0x9a968c;
const ROOF_RED = 0x8a4434;
const ROOF_SLATE = 0x4a5258;
const SALT = 0xf0ede2;

function board(ctx: PlaceCtx, lines: string[], x: number, z: number, ry: number, w = 4, h = 1.2, bg = '#2f4a2c', fg = '#f1ead2', up = 2.2): void {
  const s = textPlane(lines, w, h, bg, fg);
  const y = ctx.kit.h(x, z);
  const m = new THREE.Mesh(s.geo, s.mat);
  m.position.set(x + Math.sin(ry) * 0.09, y + up, z + Math.cos(ry) * 0.09);
  m.rotation.y = ry;
  ctx.group.add(m);
  ctx.signs.push(s);
  ctx.kit.as(Skin.Plank, () => ctx.kit.box(w + 0.2, h + 0.16, 0.1, x, y + up - h / 2 - 0.08, z, 0x7a5f42, ry));
  for (const k of [-1, 1]) {
    const px = x + Math.cos(ry) * k * (w / 2 - 0.2);
    const pz = z - Math.sin(ry) * k * (w / 2 - 0.2);
    ctx.kit.box(0.14, up, 0.14, px, ctx.kit.h(px, pz) - 0.2, pz, DARK, ry);
    ctx.kit.block(px, pz, 0.12, 0.12);
  }
}

function lamp(k: Kit, x: number, z: number): void {
  const y = k.h(x, z);
  k.cyl(0.07, 0.12, 3.6, x, y - 0.1, z, 0x2e3a34, 8);
  k.cyl(0.3, 0.14, 0.2, x, y + 3.5, z, 0x2e3a34, 10);
  k.glow(0.3, 0.3, 0.3, x, y + 3.7, z, 0xffe2a8);
  k.cyl(0.04, 0.34, 0.24, x, y + 4, z, 0x2e3a34, 10);
  k.block(x, z, 0.14, 0.14);
}

function bench(k: Kit, x: number, z: number, ry: number): void {
  const y = k.h(x, z);
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  for (const o of [-0.24, -0.06, 0.12]) k.round(1.9, 0.07, 0.15, x + s * o, y + 0.46, z + c * o, WOOD, ry, 0.03);
  for (const o of [0.72, 0.93]) k.round(1.9, 0.15, 0.06, x - s * 0.36, y + o, z - c * 0.36, WOOD, ry, 0.03);
  for (const e of [-0.8, 0.8]) k.round(0.09, 1.05, 0.52, x + c * e - s * 0.1, y, z - s * e - c * 0.1, 0x2c3032, ry, 0.03);
  k.block(x, z, 0.95, 0.3, ry);
}

export function fence(k: Kit, pts: Array<[number, number]>, hex = WOOD): void {
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 3));
    for (let j = 0; j <= n; j++) {
      const x = ax + ((bx - ax) * j) / n;
      const z = az + ((bz - az) * j) / n;
      k.cyl(0.07, 0.09, 1.15, x, k.h(x, z) - 0.15, z, hex, 6);
      if (j === 0) continue;
      const px = ax + ((bx - ax) * (j - 1)) / n;
      const pz = az + ((bz - az) * (j - 1)) / n;
      for (const up of [0.45, 0.82]) k.beam(px, k.h(px, pz) + up, pz, x, k.h(x, z) + up, z, 0.045, hex, 5);
    }
    k.block((ax + bx) / 2, (az + bz) / 2, Math.hypot(bx - ax, bz - az) / 2, 0.1, -Math.atan2(bz - az, bx - ax));
  }
}

function logPile(k: Kit, x: number, z: number, len: number, rows: number, ry = 0): void {
  const y = k.h(x, z);
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < rows * 2 - r; i++) {
      const o = (i - (rows * 2 - r - 1) / 2) * 0.46;
      const g = new THREE.CylinderGeometry(0.22, 0.22, len, 9).rotateZ(Math.PI / 2);
      k.add(g, i % 3 ? 0x8a6238 : 0x6f4c2c, x + s * o, y + 0.2 + r * 0.4, z + c * o, ry);
      for (const e of [-1, 1]) {
        const cap = new THREE.CylinderGeometry(0.17, 0.17, 0.04, 9).rotateZ(Math.PI / 2);
        k.add(cap, 0xc9a877, x + s * o + c * e * (len / 2), y + 0.2 + r * 0.4, z + c * o - s * e * (len / 2), ry);
      }
    }
  }
  k.block(x, z, len / 2, rows * 0.46, ry);
}

function saltCrystals(k: Kit, x: number, y: number, z: number, s: number, seed: number): void {
  for (let i = 0; i < 6; i++) {
    const h = s * (i === 0 ? 1 : 0.35 + hash2(seed, i, 1) * 0.45);
    const g = new THREE.CylinderGeometry(0.01, h * 0.22, h, 5).translate(0, h / 2, 0);
    g.rotateZ((hash2(seed, i, 2) - 0.5) * 0.9);
    g.rotateX((hash2(seed, i, 3) - 0.5) * 0.9);
    const o = i === 0 ? 0 : s * 0.4;
    k.add(g, SALT, x + (hash2(seed, i, 4) - 0.5) * o, y - 0.1, z + (hash2(seed, i, 5) - 0.5) * o, 0, 0.14);
  }
  k.glow(s * 0.08, s * 0.3, s * 0.08, x, y + s * 0.6, z, 0xdff6ff);
}

// ── Tężnie ──

/** Tężnia: drewniany szkielet wypełniony tarniną, z galerią na górze i korytem. */
function graduationTower(k: Kit, x: number, z: number, len: number): void {
  const y = k.h(x, z);
  k.box(len + 2, 0.5, 9, x, y - 0.15, z, STONE);
  k.box(len + 1.4, 0.12, 8, x, y + 0.36, z, 0x58777a);
  // tarnina: trapez w przekroju, z bruzdami i białym nalotem soli
  k.as(Skin.Thatch, () => k.extrude([[-2.9, 0.5], [2.9, 0.5], [1.7, 9], [-1.7, 9]], len - 1, x, y, z, 0x5a4a38, Math.PI / 2));
  for (let i = 0; i < len * 2.2; i++) {
    const u = hash2(i, 7, 2);
    const v = hash2(i, 7, 3);
    const side = i % 2 ? 1 : -1;
    const up = 0.8 + v * 7.6;
    const out = 2.9 - ((up - 0.5) / 8.5) * 1.2;
    k.add(blob(0.3 + hash2(i, 7, 4) * 0.35, 0, 0.8, i).scale(1.5, 0.8, 0.35), i % 5 === 0 ? 0xcfc6ae : i % 3 ? 0x3d3022 : 0x6a5a44, x + (u - 0.5) * (len - 2), y + up, z + side * out);
  }
  const n = Math.round(len / 5);
  for (let i = 0; i <= n; i++) {
    const px = x - len / 2 + (i * len) / n;
    for (const s of [-1, 1]) {
      k.beam(px, y + 0.3, z + s * 3.7, px, y + 9.4, z + s * 2, 0.17, WOOD);
      if (i < n) k.beam(px, y + 0.6, z + s * 3.6, px + len / n, y + 8.6, z + s * 2.3, 0.08, WOOD);
    }
    k.box(0.24, 0.24, 4.4, px, y + 9.2, z, DARK);
    for (const s of [-1, 1]) k.box(0.1, 1.15, 0.1, px, y + 9.4, z + s * 2.1, WHITE);
  }
  for (const s of [-1, 1]) {
    k.box(len + 0.6, 0.1, 0.12, x, y + 10.45, z + s * 2.1, WHITE);
    k.box(len + 0.6, 0.18, 0.2, x, y + 4.6, z + s * 3, WOOD);
  }
  k.box(len + 0.4, 0.14, 4.2, x, y + 9.4, z, 0x7a5a3c);
  k.box(len, 0.3, 0.5, x, y + 9.55, z, DARK);
  k.block(x, z, len / 2 + 0.5, 4.2);
}

function teznie(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const { x, z } = ctx.p;
  graduationTower(k, x - 70, z - 60, 96);
  graduationTower(k, x + 55, z - 60, 96);
  graduationTower(k, x - 70, z - 104, 96);
  // wieża pomp między tężniami
  const ty = k.h(x - 8, z - 60);
  k.round(8, 11, 8, x - 8, ty, z - 60, 0x8a6a48);
  k.add(new THREE.ConeGeometry(6.4, 4.5, 4).rotateY(Math.PI / 4).translate(0, 2.25, 0), ROOF_RED, x - 8, ty + 11, z - 60);
  k.box(1.6, 2.6, 0.2, x - 8, ty, z - 55.9, DARK);
  k.block(x - 8, z - 60, 4, 4);

  // pijalnia: rotunda z kolumnami i kopułą
  const px = x + 4;
  const pz = z + 34;
  const py = k.h(px, pz);
  k.cyl(10, 10.6, 0.5, px, py - 0.1, pz, STONE, 32);
  k.cyl(6, 6, 4.6, px, py + 0.4, pz, 0xe8dcbc, 32);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    k.cyl(0.28, 0.36, 4.6, px + Math.cos(a) * 8.6, py + 0.4, pz + Math.sin(a) * 8.6, WHITE, 12);
    k.round_block(px + Math.cos(a) * 8.6, pz + Math.sin(a) * 8.6, 0.4);
    k.glow(1.1, 2.2, 1.1, px + Math.cos(a + 0.22) * 5.6, py + 1.2, pz + Math.sin(a + 0.22) * 5.6, 0xffd598);
  }
  k.cyl(9.5, 9.5, 0.8, px, py + 5, pz, WHITE, 32);
  k.add(new THREE.SphereGeometry(8, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1), 0x5f8a78, px, py + 5.8, pz);
  k.cyl(1.2, 1.4, 1.4, px, py + 10, pz, WHITE, 12);
  k.add(new THREE.SphereGeometry(1.3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0x5f8a78, px, py + 11.4, pz);
  k.round_block(px, pz, 6.2);
  tread(px, pz, px, pz, 10.6);
  board(ctx, ['PIJALNIA WÓD', 'kubek własny'], px, pz + 11.5, 0, 3.6, 1.1, '#f1ead2', '#2f4a2c', 2.4);

  // muszla koncertowa z ławkami
  const mx = x + 92;
  const mz = z + 8;
  const my = k.h(mx, mz);
  k.cyl(10, 10, 1, mx, my - 0.2, mz, 0x8a6a48, 28);
  k.add(new THREE.SphereGeometry(10, 28, 12, Math.PI * 1.0, Math.PI, 0, Math.PI / 2).rotateY(0), 0xe9e2cc, mx, my + 0.8, mz - 1);
  k.add(new THREE.SphereGeometry(9.5, 28, 12, 0, Math.PI, 0, Math.PI / 2).scale(1, 1, -1), 0x9a4a3a, mx, my + 0.8, mz - 1);
  k.add(new THREE.TorusGeometry(10, 0.45, 8, 30, Math.PI), 0xc9a24a, mx, my + 0.8, mz - 1);
  k.block(mx, mz - 8, 9, 1.4);
  for (let row = 0; row < 4; row++) for (const o of [-6, -2, 2, 6]) bench(k, mx + o, mz + 14 + row * 3.4, Math.PI);

  // wille zdrojowe
  const villas: Array<[number, number, number, number]> = [[-118, 40, 0xd9c49a, 0], [-82, 46, 0xc4d0b4, 0], [-140, 2, 0xd8b4a0, Math.PI / 2], [138, 40, 0xbfcbd2, -Math.PI / 2]];
  for (const [dx, dz, wall, ry] of villas) {
    k.house(x + dx, z + dz, 13, 6.2, 9, wall, ROOF_RED, ry, 0.6);
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const vx = x + dx + s * 6;
    const vz = z + dz + c * 6;
    const vy = k.h(vx, vz);
    k.round(9, 0.25, 3, vx, vy + 3.1, vz, WHITE, ry, 0.08);
    for (const e of [-4.2, -1.4, 1.4, 4.2]) k.cyl(0.11, 0.14, 3.1, vx + c * e + s * 1.3, vy, vz - s * e + c * 1.3, WHITE, 8);
  }

  // park: alejki, klomby, fontanna, latarnie
  path(k, [[x - 115, z + 16], [x + 115, z + 16]], 3.6, 0xc2b493);
  for (const [px0, z0, z1] of [[-34, 18, 86], [48, 18, 86], [-8, -54, 14]] as const) path(k, [[x + px0, z + z0], [x + px0, z + z1]], 3.2, 0xc2b493);
  path(k, [[x - 34, z + 86], [x, z + 90], [x + 48, z + 86]], 3.2, 0xc2b493);
  path(k, [[x + 48, z + 18], [x + 80, z + 24], [x + 92, z + 20]], 3, 0xc2b493);
  path(k, [[x - 118, z - 40], [x + 104, z - 40]], 3, 0xb7a986);
  // aleja lipowa, szpalery przy ścieżkach i przycięte żywopłoty
  for (let i = 0; i < 17; i++) {
    const ax = x - 108 + i * 13.5;
    if (Math.abs(ax - x - 4) < 9) continue;
    if (Math.abs(ax - x + 34) > 3.5 && Math.abs(ax - x - 48) > 3.5) ctx.plant(ax, z + 28.5, 0.72 + hash2(i, 41) * 0.12, 'lipa');
    ctx.plant(ax + 5, z - 34.5, 0.66 + hash2(i, 42) * 0.14, i % 4 === 3 ? 'brzoza' : 'lipa');
  }
  for (const px0 of [-34, 48]) for (let i = 0; i < 5; i++) for (const s of [-4.6, 4.6]) ctx.plant(x + px0 + s, z + 38 + i * 10.5, 0.6 + hash2(i, px0, 43) * 0.1, 'brzoza');
  for (const [a, b] of [[-112, -39], [-29, -12], [20, 43], [53, 82]]) hedge(k, x + a, z + 21.4, x + b, z + 21.4, 0.85, 0.7);
  for (const s of [-1, 1]) hedge(k, x + 4 + s * 9, z - 4, x + 4 + s * 9, z + 11, 0.85, 0.7);
  const fx = x + 4;
  const fz = z + 4;
  const fy = k.h(fx, fz);
  k.add(new THREE.TorusGeometry(4.2, 0.35, 8, 32).rotateX(Math.PI / 2), STONE, fx, fy + 0.45, fz);
  k.pool(6, 6, fx, fy + 0.4, fz, 0x5aa0a8);
  k.cyl(0.4, 0.7, 2.2, fx, fy, fz, STONE);
  saltCrystals(k, fx, fy + 2.2, fz, 1.6, 71);
  k.round_block(fx, fz, 4.4);
  for (let i = 0; i < 16; i++) {
    const lx = x - 112 + i * 15;
    lamp(k, lx, z + 18.7);
    if (i % 2) bench(k, lx + 6, z + 12.8, 0);
  }
  const flowers = [0xc43a3a, 0xe0b23a, 0xf0e8e0, 0x8a4a9a];
  for (let b = 0; b < 8; b++) {
    const bx = x - 92 + b * 26;
    const bz = z + 25;
    const by = k.h(bx, bz);
    k.cyl(3, 3.1, 0.35, bx, by - 0.08, bz, 0x4a3a28, 20);
    for (let i = 0; i < 46; i++) {
      const a = i * 2.39996;
      const r = 2.8 * Math.sqrt(i / 46);
      k.add(blob(0.24, 0, 0.5, i), flowers[(b + (r > 1.7 ? 1 : 0)) % 4], bx + Math.cos(a) * r, by + 0.36, bz + Math.sin(a) * r);
    }
  }
  // brama parku od szosy
  const gz = z + 92;
  for (const s of [-6, 6]) {
    k.round(1.6, 5, 1.6, x + s, k.h(x + s, gz) - 0.1, gz, 0xd9cba8);
    k.add(new THREE.SphereGeometry(0.8, 12, 8), 0x5f8a78, x + s, k.h(x + s, gz) + 5.4, gz);
    k.block(x + s, gz, 0.8, 0.8);
  }
  board(ctx, ['UZDROWISKO', 'TĘŻNIE SOLNOGRODZKIE'], x, gz, 0, 10.4, 1.8, '#1d4a5a', '#f1ead2', 4.4);
}

// ── Zalew, zapora, młyn ──

const PLANKS = 0x8a6a48;

/** Szuka brzegu zalewu, idąc od punktu na wodzie na południe; zwraca [x, z, lustro]. */
function lakeEdge(k: Kit, x: number, z: number): [number, number, number] | null {
  const level = damLevel;
  for (let d = -60; d < 90; d++) if (k.h(x, z + d) > level + 0.15) return d > -60 ? [x, z + d, level] : null;
  return null;
}

function zalew(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const x = ctx.p.x;
  const z = ctx.p.z;
  const top = k.h(x, z);
  const low = damLevel - 6;
  const h = Math.max(4, top - low);
  // lico zapory od strony dolnej wody, z przyporami i przelewem
  k.extrude([[16, 0], [-h * 0.5 - 3, 0], [-1.2, h - 0.25], [16, h - 0.25]], 230, x - 30, low, z, CONCRETE);
  for (let i = -5; i <= 5; i++) {
    const bz = z + i * 21;
    k.extrude([[0, 0], [-h * 0.5 - 5, 0], [-1.8, h + 0.1], [0, h + 0.1]], 2.2, x - 30, low, bz, 0x86827a);
  }
  for (const o of [-10.5, 10.5]) {
    k.box(1.4, h * 0.8, 9, x - 31.4 - h * 0.18, low, z + o, 0x3a4a4a);
    for (let j = 0; j < 12; j++) {
      const t = j / 12;
      k.glow(0.9, 0.3, 1.6 + hash2(j, o > 0 ? 1 : 2) * 2, x - 33 - t * (h * 0.36), low + h * 0.75 * (1 - t), z + o + (hash2(j, 3) - 0.5) * 5, 0x9fc4c8);
    }
  }
  // balustrady na koronie
  for (const off of [-13.5, 13.5]) {
    for (let bz = z - 112; bz <= z + 112; bz += 4) k.box(0.18, 1.05, 0.18, x + off, k.h(x + off, bz) - 0.05, bz, WHITE);
    for (let bz = z - 112; bz < z + 112; bz += 16) {
      k.beam(x + off, k.h(x + off, bz) + 1, bz, x + off, k.h(x + off, bz + 16) + 1, bz + 16, 0.08, 0x3f6a70);
    }
    k.block(x + off, z, 0.2, 113);
  }
  k.house(x + 24, z - 130, 7, 4, 6, 0xd9d2c0, ROOF_SLATE, 0, 0.8);
  board(ctx, ['ZAPORA KAMIONECKA', 'zakaz połowu z korony'], x + 17, z + 100, -Math.PI / 2, 5, 1.2, '#f1ead2', '#1d3a4a');

  // plaża i przystań od północy
  const level = lakeEdge(k, -4210, -2380);
  if (level) {
    const [, bz, wy] = level;
    const bx = -4210;
    for (let i = 0; i < 12; i++) k.box(2.4, 0.12, 1.5, bx, wy + 0.4, bz - 2 - i * 1.55 + 3, PLANKS);
    for (let i = 0; i < 6; i++) for (const s of [-1.1, 1.1]) k.cyl(0.12, 0.12, 2.8, bx + s, wy - 1.9, bz - i * 3.1 + 1, DARK, 8);
    for (let i = 0; i < 4; i++) rowboat(k, bx + (i % 2 ? 2.4 : -2.4), bz - 7 - i * 3.2, i % 2 ? 0.1 : -0.1, [0x3f6a80, 0xa8462e, 0xc9a83c, 0x4a7a52][i], wy + 0.02);
    for (let i = 0; i < 4; i++) rowboat(k, bx + 9 + i * 2.2, bz + 5.5, 0.15, [0x6a7a80, 0xa8462e, 0x4a7a52, 0xd8d2c0][i], undefined, i % 2 === 0);
    k.house(bx - 14, bz + 17, 8, 2.7, 5, 0x7a5a3c, 0x7a3a30, Math.PI, 0.5);
    board(ctx, ['PRZYSTAŃ „LESZCZ”', 'łódka 5 zł, kapok gratis'], bx - 4, bz + 13, Math.PI, 4.2, 1.1);
    path(k, [[bx, bz + 3], [bx, bz + 14], [bx - 14, bz + 13.4]], 1.8, 0xb9a97e);
    for (let i = 0; i < 4; i++) tent(k, bx + 14 + i * 6.5, bz + 17 + (i % 2) * 5, hash2(i, 72) * 6, [0xc96a32, 0x3f7a8a, 0x6a7a3a, 0xc9a83c][i]);
    for (let i = 0; i < 3; i++) picnic(k, bx + 4 + i * 5, bz + 12, 0.2 * i);
  }

  // młyn wodny przy dolnym stanowisku
  const mx = -4706;
  const mz = -2462;
  k.house(mx, mz, 11, 5.4, 8, 0x9a6a48, 0x55453a, 0, 0.5);
  const wheel = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-0.6, 0.6]) parts.push(paint(new THREE.TorusGeometry(2.9, 0.16, 6, 28).translate(0, 0, s), DARK));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    parts.push(paint(new THREE.BoxGeometry(5.8, 0.14, 0.2).rotateZ(a), WOOD));
    parts.push(paint(new THREE.BoxGeometry(0.12, 0.8, 1.35).translate(0, 2.75, 0).rotateZ(a), 0x7a5a3c));
  }
  parts.push(paint(new THREE.CylinderGeometry(0.3, 0.3, 2, 10).rotateX(Math.PI / 2), 0x2c3032));
  const mesh = new THREE.Mesh(merge(parts), ctx.solid);
  mesh.castShadow = true;
  wheel.add(mesh);
  const wz = mz - 5.3;
  wheel.position.set(mx + 1, k.h(mx, mz) + 2.2, wz);
  ctx.group.add(wheel);
  ctx.spin.push({ obj: wheel, axis: 'z', speed: 0.5 });
  k.block(mx + 1, wz, 3, 0.9);
  logPile(k, mx + 9, mz + 2, 2.4, 3, Math.PI / 2);
  for (let i = 0; i < 5; i++) k.add(new THREE.SphereGeometry(0.45, 10, 8).scale(1, 1.25, 0.8), 0xc9bfa0, mx - 6.4, k.h(mx - 6.4, mz + i * 0.9) + 0.5, mz + i * 0.9 - 1);
}

// ── Kamieniołom ──

function kamieniolom(ctx: PlaceCtx): void {
  const k = ctx.kit;
  // tarasy gipsu dookoła wyrobiska (wyrobisko jest wycięte w terenie)
  const cx = -4640;
  const cz = -5790;
  for (let i = 0; i < 260; i++) {
    const a = (i / 260) * Math.PI * 2 * 3;
    if (Math.cos(a) > 0.9) continue; // wjazd od wschodu
    const ring = 1.0 + Math.floor(i / 87) * 0.17;
    const bx = cx + Math.cos(a) * 196 * ring + (hash2(i, 1) - 0.5) * 10;
    const bz = cz + Math.sin(a) * 148 * ring + (hash2(i, 2) - 0.5) * 10;
    const s = 1.6 + hash2(i, 3) * 4.2;
    const tone = [0xe4ded0, 0xcfc7b4, 0xbdb4a2, 0xf0ebdf][i % 4];
    const by = k.h(bx, bz);
    k.as(Skin.Rock, () => {
      k.add(boulder(s, i).scale(1.25, 0.82, 1), tone, bx, by + s * 0.25, bz, hash2(i, 4) * 6.3);
      // drobnica osypana u stóp
      for (let c = 0; c < 3; c++) {
        const u = hash2(i, 20 + c) * 6.283, r = s * (1.3 + hash2(i, 24 + c) * 0.9), px = bx + Math.cos(u) * r, pz = bz + Math.sin(u) * r;
        const w = 0.18 + hash2(i, 28 + c) * 0.42;
        k.add(boulder(w, i + c + 1).scale(1.2, 0.7, 1), tone, px, k.h(px, pz) + w * 0.2, pz, u);
      }
    });
    if (ring < 1.05) k.round_block(bx, bz, s);
    else if (s > 3) k.round_block(bx, bz, s * 0.8);
  }
  // koparka porzucona na brzegu
  const ex = -4400;
  const ez = -5790;
  const ey = k.h(ex, ez);
  for (const s of [-1.5, 1.5]) k.round(5.6, 1, 0.9, ex, ey, ez + s, 0x2b2b2c, 0, 0.45);
  k.round(4, 2, 2.8, ex + 0.6, ey + 1.1, ez, 0xb8902c);
  k.round(1.8, 1.7, 1.6, ex - 0.6, ey + 3.1, ez - 0.5, 0xb8902c);
  k.box(1.5, 1.0, 1.66, ex - 0.6, ey + 3.5, ez - 0.5, 0x2c3840);
  k.beam(ex - 1, ey + 2.4, ez + 0.6, ex - 5.2, ey + 5.6, ez + 0.6, 0.32, 0xb8902c);
  k.beam(ex - 5.2, ey + 5.6, ez + 0.6, ex - 7.4, ey + 1.6, ez + 0.6, 0.24, 0xb8902c);
  k.round(1.3, 1.1, 1.6, ex - 7.6, ey + 0.5, ez + 0.6, 0x55524c);
  k.block(ex, ez, 3.2, 2);
  // sortownia z taśmociągiem
  const sx = -4385;
  const sz = -5700;
  const sy = k.h(sx, sz);
  for (const dx of [-3, 3]) for (const dz of [-3, 3]) k.box(0.4, 7, 0.4, sx + dx, sy - 0.2, sz + dz, 0x6d5040);
  k.round(8, 5, 8, sx, sy + 6.6, sz, 0x8a7a66);
  k.roof(9, 2.2, 9.4, sx, sy + 11.6, sz, 0x6d4438);
  k.beam(sx - 4, sy + 7, sz, sx - 22, sy + 0.6, sz, 0.5, 0x3f4446);
  k.block(sx, sz, 4, 4);
  for (let i = 0; i < 3; i++) {
    const hx = sx - 26 - i * 9;
    k.add(new THREE.ConeGeometry(4, 3.2, 12).translate(0, 1.6, 0), 0xe8e3d6, hx, k.h(hx, sz + 6) - 0.2, sz + 6);
    k.round_block(hx, sz + 6, 2.8);
  }
  board(ctx, ['KAMIENIOŁOM „TURKUS”', 'KĄPIEL WZBRONIONA'], -4372, -5742, Math.PI / 2, 5, 1.3, '#f1ead2', '#7a2018');
}

// ── Klasztor ──

function klasztor(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const { x, z } = ctx.p;
  const wallH = 3.6;
  const wall = (ax: number, az: number, bx: number, bz: number): void => {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(len / 8);
    const ry = -Math.atan2(bz - az, bx - ax);
    for (let i = 0; i < n; i++) {
      const mx = ax + ((bx - ax) * (i + 0.5)) / n;
      const mz = az + ((bz - az) * (i + 0.5)) / n;
      const y = k.h(mx, mz) - 0.6;
      k.box(len / n + 0.1, wallH + 0.6, 0.9, mx, y, mz, 0xe2dccb, ry);
      k.roof(len / n + 0.1, 0.55, 1.4, mx, y + wallH + 0.6, mz, ROOF_RED, ry);
      if (i % 2 === 0) k.box(1.4, wallH + 0.9, 1.5, mx, y, mz, 0xd4cdba, ry);
    }
    k.block((ax + bx) / 2, (az + bz) / 2, len / 2, 0.6, ry);
  };
  wall(x - 46, z - 40, x + 46, z - 40);
  wall(x - 46, z - 40, x - 46, z + 40);
  wall(x - 46, z + 40, x + 46, z + 40);
  wall(x + 46, z - 40, x + 46, z - 16);
  wall(x + 46, z - 4, x + 46, z + 40);
  // brama od wschodu (tam dochodzi droga)
  const gy = k.h(x + 46, z - 10);
  for (const s of [-1, 1]) k.round(4, 7, 3, x + 46, gy - 0.3, z - 10 + s * 7.4, 0xe8e2d0);
  k.box(4, 2, 12, x + 46, gy + 4.6, z - 10, 0xe8e2d0);
  k.roof(19, 2.4, 6, x + 46, gy + 6.6, z - 10, ROOF_RED, Math.PI / 2);

  // kościół z dwiema wieżami
  const y = k.h(x - 8, z - 6) - 0.2;
  k.round(30, 11, 14, x - 14, y, z - 6, 0xeee8d6);
  k.roof(31, 6, 15.4, x - 14, y + 11, z - 6, ROOF_RED);
  k.gables(30, 6, 14, x - 14, y + 11, z - 6, 0xeee8d6);
  k.block(x - 14, z - 6, 15, 7);
  for (const s of [-1, 1]) {
    const tz = z - 6 + s * 6;
    k.round(6, 20, 6, x + 3, y, tz, 0xf1ecdc);
    for (const up of [7, 13]) k.box(6.5, 0.4, 6.5, x + 3, y + up, tz, 0xcfc6ae);
    k.cyl(3, 3.6, 3, x + 3, y + 20, tz, 0xf1ecdc, 8);
    k.add(new THREE.SphereGeometry(3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.15, 1), 0x4f8272, x + 3, y + 23, tz);
    k.cyl(0.5, 0.8, 2.4, x + 3, y + 26, tz, 0x4f8272, 8);
    k.add(new THREE.ConeGeometry(0.6, 2.6, 8).translate(0, 1.3, 0), 0xc9a24a, x + 3, y + 28.4, tz);
    for (const up of [9, 15.4]) k.box(0.2, 2.4, 1.4, x + 6.05, y + up, tz, 0x2c3038);
    k.block(x + 3, tz, 3, 3);
  }
  k.round(1, 4.4, 3, x + 1.4, y, z - 6, DARK);
  k.add(new THREE.CylinderGeometry(1.7, 1.7, 0.3, 20).rotateZ(Math.PI / 2), 0x8a5a9a, x + 1.2, y + 7.4, z - 6);
  // eremy w dwóch rzędach
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) k.house(x - 34 + i * 17, z + s * 27, 7, 3.2, 6, 0xe6e0cc, ROOF_RED, s > 0 ? Math.PI : 0, 0.15);
  // studnia i ogródek
  const wy = k.h(x + 24, z + 6);
  k.cyl(1.2, 1.3, 0.9, x + 24, wy - 0.1, z + 6, STONE);
  for (const s of [-1, 1]) k.box(0.16, 2.2, 0.16, x + 24 + s, wy + 0.7, z + 6, WOOD);
  k.roof(2.8, 0.9, 1.8, x + 24, wy + 2.9, z + 6, ROOF_RED);
  k.round_block(x + 24, z + 6, 1.3);
  for (let i = 0; i < 40; i++) {
    const gx = x + 14 + (i % 10) * 1.6;
    const gz = z - 24 + Math.floor(i / 10) * 1.8;
    k.add(blob(0.45, 0, 0.6, i), i % 3 ? 0x4a6a30 : 0x7a8a3a, gx, k.h(gx, gz) + 0.2, gz);
  }
  bench(k, x + 62, z - 30, Math.PI / 2);
}

// ── Wiatraki ──

function windmill(ctx: PlaceCtx, x: number, z: number, ry: number): void {
  const k = ctx.kit;
  const y = k.h(x, z);
  k.cyl(1.8, 2.4, 1.6, x, y - 0.2, z, STONE, 8);
  k.round(4.6, 6.4, 4.2, x, y + 1.3, z, 0x6e5238, ry, 0.12);
  for (let up = 2; up < 7.4; up += 0.7) k.box(4.7, 0.09, 4.3, x, y + up, z, DARK, ry);
  k.gables(4.4, 2.2, 4.4, x, y + 7.7, z, 0x6e5238, ry + Math.PI / 2);
  k.roof(5.2, 2.4, 5, x, y + 7.6, z, 0x4a3a2a, ry + Math.PI / 2);
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  k.box(0.9, 1.6, 0.12, x - s * 2.14, y + 1.5, z - c * 2.14, DARK, ry);
  k.beam(x - s * 2, y + 3, z - c * 2, x - s * 6.5, y + 0.2, z - c * 6.5, 0.18, WOOD);
  const sails = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [paint(new THREE.CylinderGeometry(0.35, 0.35, 1.4, 10).rotateX(Math.PI / 2), DARK)];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const arm: THREE.BufferGeometry[] = [new THREE.BoxGeometry(0.22, 7.2, 0.18).translate(0, 3.6, 0.5)];
    arm.push(new THREE.BoxGeometry(0.1, 5.4, 0.08).translate(1.35, 4.3, 0.5));
    for (let j = 0; j < 9; j++) arm.push(new THREE.BoxGeometry(1.5, 0.1, 0.08).translate(0.68, 1.7 + j * 0.65, 0.5));
    for (const g of arm) parts.push(paint(g.rotateZ(a), 0xb8a488, 0.1));
  }
  const mesh = new THREE.Mesh(merge(parts), ctx.solid);
  mesh.castShadow = true;
  sails.add(mesh);
  const hub = new THREE.Group();
  hub.position.set(x + s * 2.5, y + 6.9, z + c * 2.5);
  hub.rotation.y = ry;
  hub.add(sails);
  ctx.group.add(hub);
  ctx.spin.push({ obj: sails, axis: 'z', speed: 0.35 + hash2(Math.round(x), 2) * 0.2 });
  k.block(x, z, 2.4, 2.2, ry);
}

function wiatraki(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const { x, z } = ctx.p;
  windmill(ctx, x - 40, z - 20, 0.3);
  windmill(ctx, x + 6, z + 34, -0.1);
  windmill(ctx, x + 44, z - 36, 0.55);
  k.house(x - 8, z - 48, 9, 3.4, 6.5, 0xd9d2bc, 0x8a6a34, 0.2, 0.3);
  fence(k, [[x - 30, z - 62], [x + 14, z - 62], [x + 14, z - 44]]);
  for (let i = 0; i < 9; i++) {
    const hx = x - 60 + (i % 5) * 26 + hash2(i, 8) * 10;
    const hz = z + 60 + Math.floor(i / 5) * 18;
    const hy = k.h(hx, hz);
    k.add(new THREE.SphereGeometry(1.5, 12, 8).scale(1, 1.5, 1), 0xc3a552, hx, hy + 1.1, hz);
    k.beam(hx, hy, hz, hx, hy + 4, hz, 0.08, DARK);
    k.round_block(hx, hz, 1.4);
  }
  path(k, [[x - 42, z - 8], [x - 20, z + 2], [x + 4, z + 22], [x + 24, z], [x + 42, z - 24]], 1.8, 0xa89a72);
  path(k, [[x - 20, z + 2], [x - 10, z - 40]], 1.8, 0xa89a72);
  garden(k, x + 6, z - 54, 9, 9, 5);
  hayCart(k, x - 20, z - 34, 0.8);
  laundry(k, x - 22, z - 54, 0.2, 3);
  for (let i = 0; i < 5; i++) {
    const gx = x + 1 + i * 0.75, gz = z + 38.8;
    k.add(new THREE.SphereGeometry(0.4, 10, 8).scale(1, 1.3, 0.8), 0xcfc4a2, gx + 2.5, k.h(gx, gz) + 0.42, gz);
  }
  for (const [dx, dz] of [[-18, -66], [-4, -70], [20, -68], [-34, -58]]) ctx.plant(x + dx, z + dz, 0.8, dx > 0 ? 'lipa' : 'jablon');
  board(ctx, ['WIATRAKI „POD KAMIONKĄ”', 'zabytek · nie wchodzić na skrzydła'], x - 24, z + 6, Math.PI / 2, 5, 1.2);
}

// ── Warzelnie ──

function warzelnie(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const { x, z } = ctx.p;
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 4; j++) {
      const cx = x - 72 + i * 28;
      const cz = z - 118 + j * 20;
      if (cz > z - 40) continue;
      const y = k.h(cx, cz);
      treadRect(cx, cz, 13.4, 9.4, 0);
      const tone = [0xd98a92, 0xe8b4b0, 0xece9e0, 0xc97080, 0xa8c4c0][(i * 3 + j) % 5];
      k.pool(24, 16, cx, y + 0.22, cz, tone);
      for (const s of [-1, 1]) {
        k.round(25.6, 0.9, 1, cx, y - 0.1, cz + s * 8.3, 0x6a5540);
        k.round(1, 0.9, 16.6, cx + s * 12.3, y - 0.1, cz, 0x6a5540);
      }
      if ((i + j) % 3 === 0) for (let h = 0; h < 3; h++) k.add(new THREE.ConeGeometry(2, 1.6, 10).translate(0, 0.8, 0), SALT, cx - 6 + h * 5.5, y + 0.1, cz + 3);
    }
  }
  k.house(x + 6, z - 44, 18, 4.6, 9, 0x8a6648, 0x4a4438, 0, 0.2);
  const cy = k.h(x + 22, z - 44);
  k.cyl(0.8, 1.2, 14, x + 22, cy - 0.2, z - 44, 0x8a4a38, 12);
  k.cyl(1, 1, 0.6, x + 22, cy + 13.6, z - 44, DARK, 12);
  k.round_block(x + 22, z - 44, 1.2);
  // koło czerpakowe i rynny
  for (let i = 0; i < 14; i++) {
    const px = x - 84 + i * 12;
    const py = k.h(px, z - 30);
    k.box(0.24, 2.2, 0.24, px, py - 0.2, z - 30, WOOD);
    k.box(12, 0.25, 0.7, px + 6, py + 1.95, z - 30, 0x7a5a3c);
  }
  for (let i = 0; i < 14; i++) k.block(x - 84 + i * 12, z - 30, 0.14, 0.14); // pod rynnami da się przejść
  // kopce soli pod wiatą, kolejka do odstawy, szopy i beczki
  k.house(x - 34, z - 12, 14, 3.4, 8, 0x7a5a3c, 0x55504a, 0, 0.1);
  for (let i = 0; i < 4; i++) {
    const hx = x + 38 + i * 9, hz = z - 40, hy = k.h(hx, hz), r = 3.2 + hash2(i, 61) * 1.4;
    k.add(blob(r, 2, 0.12, i + 3).scale(1, 0.62, 1), SALT, hx, hy, hz, 0, 0.05);
    k.round_block(hx, hz, r * 0.8);
  }
  for (const e of [32, 44, 56, 70]) for (const s of [-5.5, 5.5]) k.box(0.3, 5, 0.3, x + e, k.h(x + e, z - 40 + s) - 0.2, z - 40 + s, WOOD);
  k.roof(42, 2.4, 13, x + 51, k.h(x + 51, z - 40) + 4.7, z - 40, 0x5d564c);
  rails(k, x + 28, z - 28, x + 28, z + 24);
  rails(k, x + 28, z - 28, x + 74, z - 30);
  for (const [dx, dz, ry] of [[28, -14, 0], [28, -11.8, 0], [28, 8, 0], [48, -29, Math.PI / 2]] as const) saltCart(k, x + dx, z + dz, ry);
  for (let i = 0; i < 9; i++) barrel(k, x - 24 + (i % 5) * 0.8, z - 5 + Math.floor(i / 5) * 0.85, i % 3 ? 0x7a5a3c : 0x4a6a78);
  for (let i = 0; i < 7; i++) crate(k, x - 46 + (i % 4) * 1.1, z - 5 + (i % 2) * 1.2, 0.9, hash2(i, 62) - 0.5, i > 4 ? 0.74 : 0);
  // szufle i drabina przy ścianie, wieża do suszenia
  const wx = x - 58, wz = z - 16, wy = k.h(wx, wz);
  for (const a of [-1.6, 1.6]) for (const b of [-1.6, 1.6]) k.beam(wx + a * 1.4, wy - 0.2, wz + b * 1.4, wx + a, wy + 9, wz + b, 0.16, WOOD);
  for (const up of [3, 6]) for (const a of [-1, 1]) {
    k.beam(wx - 1.9, wy + up, wz + a * 1.9, wx + 1.9, wy + up, wz + a * 1.9, 0.08, WOOD);
    k.beam(wx + a * 1.9, wy + up, wz - 1.9, wx + a * 1.9, wy + up, wz + 1.9, 0.08, WOOD);
  }
  k.as(Skin.Plank, () => k.box(4.2, 2.6, 4.2, wx, wy + 8.8, wz, 0x7a5a3c));
  k.roof(5, 1.5, 5, wx, wy + 11.3, wz, 0x55504a);
  k.block(wx, wz, 2.3, 2.3);
  path(k, [[x + 6, z - 10], [x + 6, z - 36]], 3, 0xb9ac90);
  path(k, [[x - 34, z - 4], [x + 6, z - 18], [x + 26, z - 20]], 2.4, 0xb9ac90);
  path(k, [[x + 6, z + 34], [x + 6, z - 8]], 3, 0xb9ac90);
  path(k, [[x + 6, z + 4], [x + 24, z + 4]], 2.4, 0xb9ac90);
  for (const [dx, dz, s] of [[-22, 10, 0.9], [-36, 14, 0.8], [18, 14, 0.8], [-50, 6, 0.85], [52, 10, 0.9], [66, 4, 0.8]] as const) ctx.plant(x + dx, z + dz, s, dx % 4 ? 'wierzba' : 'brzoza');
  for (let i = 0; i < 3; i++) picnic(k, x - 8 - i * 5, z + 4 + (i % 2) * 2, i * 0.4);
  hayCart(k, x - 20, z + 1, 1.2);
  poles(k, [[x + 84, z - 6], [x + 48, z - 12], [x + 12, z - 14], [x - 30, z + 1], [x - 70, z - 2]]);
  board(ctx, ['WARZELNIA SOLI Nr 2', 'WYKONAMY PLAN Z NADWYŻKĄ'], x + 6, z - 16, 0, 7, 1.5, '#7a2018', '#f4ead0', 2.8);
}

// ── Puszcza ──

function lesniczowka(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const { x, z } = ctx.p;
  k.house(x, z - 16, 14, 4, 9, 0x7a5434, 0x3f4a34, 0, 0.7);
  k.house(x + 22, z - 8, 8, 3, 7, 0x66462c, 0x4a3a2a, -Math.PI / 2, 0);
  const y = k.h(x, z - 16);
  k.round(8, 0.25, 2.8, x, y + 3, z - 10.2, 0x3f4a34);
  for (const e of [-3.7, -1.2, 1.2, 3.7]) k.cyl(0.13, 0.15, 3, x + e, y, z - 9.2, WOOD, 8);
  // poroże nad wejściem
  for (const s of [-1, 1]) {
    k.beam(x, y + 3.5, z - 9, x + s * 0.7, y + 4, z - 9, 0.05, 0xd8ceb4);
    for (const t of [0.35, 0.7]) k.beam(x + s * t, y + 3.5 + t * 0.7, z - 9, x + s * t * 1.1, y + 4.2 + t * 0.6, z - 9, 0.035, 0xd8ceb4);
  }
  logPile(k, x - 16, z - 14, 3, 4, Math.PI / 2);
  fence(k, [[x - 24, z + 4], [x - 4, z + 4]]);
  fence(k, [[x + 4, z + 4], [x + 30, z + 4], [x + 30, z - 30], [x - 24, z - 30], [x - 24, z + 4]]);
  path(k, [[x, z + 5], [x, z - 8]], 1.8, 0xa3946e);
  path(k, [[x, z - 6], [x + 17, z - 8]], 1.4, 0xa3946e);
  garden(k, x + 20, z - 24, 9, 7, 9);
  for (let i = 0; i < 6; i++) beehive(k, x - 21 + (i % 3) * 1.7, z - 26 + Math.floor(i / 3) * 2.4, [0xc9a24a, 0x6a8aa0, 0xd8d2c0][i % 3]);
  laundry(k, x + 11, z - 24, 0.4, 5);
  picnic(k, x + 9, z - 2, 0.2);
  for (const [dx, dz] of [[-13, -4], [13, -1], [27, -27]]) ctx.plant(x + dx, z + dz, 0.75, 'jablon');
  // paśnik
  const px = x - 34;
  const py = k.h(px, z + 16);
  for (const dx of [-1.6, 1.6]) for (const dz of [-0.8, 0.8]) k.box(0.18, 2.2, 0.18, px + dx, py - 0.1, z + 16 + dz, WOOD);
  k.roof(4.4, 1.1, 2.6, px, py + 2.1, z + 16, 0x4a3a2a);
  k.round(3, 0.6, 0.9, px, py + 0.8, z + 16, 0xb59a4a);
  k.block(px, z + 16, 1.7, 0.9);
  board(ctx, ['LEŚNICTWO', 'PUSZCZA SOLNA'], x + 14, z + 8, 0, 3.8, 1.2);
}

function wieza(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const { x, z } = ctx.p;
  const y = k.h(x, z);
  const H = 32;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.beam(x + sx * 4.6, y - 0.4, z + sz * 4.6, x + sx * 2.4, y + H, z + sz * 2.4, 0.3, WOOD, 8);
    k.round_block(x + sx * 4.5, z + sz * 4.5, 0.4);
  }
  for (let l = 0; l < 6; l++) {
    const a = l * (H / 6);
    const b = a + H / 6;
    const ra = 4.6 - (2.2 * a) / H;
    const rb = 4.6 - (2.2 * b) / H;
    for (const s of [-1, 1]) {
      k.beam(x - ra, y + a, z + s * ra, x + rb, y + b, z + s * rb, 0.1, DARK);
      k.beam(x + s * ra, y + a, z - ra, x + s * rb, y + b, z + rb, 0.1, DARK);
      k.beam(x - rb, y + b, z + s * rb, x + rb, y + b, z + s * rb, 0.13, WOOD);
      k.beam(x + s * rb, y + b, z - rb, x + s * rb, y + b, z + rb, 0.13, WOOD);
    }
    // schody zygzakiem
    k.beam(x + (l % 2 ? 1.5 : -1.5), y + a + 0.2, z, x + (l % 2 ? -1.5 : 1.5), y + b, z, 0.35, 0x8a6a44);
  }
  k.round(7.4, 0.3, 7.4, x, y + H, z, 0x7a5a3c);
  for (const s of [-1, 1]) {
    k.box(7.4, 0.14, 0.14, x, y + H + 1.2, z + s * 3.6, WHITE);
    k.box(0.14, 0.14, 7.4, x + s * 3.6, y + H + 1.2, z, WHITE);
    for (let o = -3.6; o <= 3.6; o += 0.9) {
      k.box(0.09, 1.2, 0.09, x + o, y + H + 0.1, z + s * 3.6, WOOD);
      k.box(0.09, 1.2, 0.09, x + s * 3.6, y + H + 0.1, z + o, WOOD);
    }
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.2, 3, 0.2, x + sx * 2.6, y + H, z + sz * 2.6, DARK);
  k.add(new THREE.ConeGeometry(5.6, 2.8, 4).rotateY(Math.PI / 4).translate(0, 1.4, 0), 0x3f4a34, x, y + H + 3, z);
  k.glow(0.3, 0.4, 0.3, x, y + H + 2.4, z, 0xffd080);
  bench(k, x + 9, z + 7, -0.7);
  board(ctx, ['WIEŻA P-POŻ Nr 3', 'wejście na własne sumienie'], x - 8, z + 7, 0.4, 3.8, 1.1);
}

function tartak(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const { x, z } = ctx.p;
  // hala otwarta z trakiem
  const hx = x + 34;
  const hz = z + 4;
  const y = k.h(hx, hz);
  for (const dx of [-11, -3.6, 3.6, 11]) for (const dz of [-6, 6]) {
    k.box(0.36, 4.6, 0.36, hx + dx, y - 0.1, hz + dz, WOOD);
    k.block(hx + dx, hz + dz, 0.22, 0.22);
  }
  k.roof(24, 3, 14, hx, y + 4.4, hz, 0x6d4438);
  k.box(8, 0.8, 1.2, hx, y, hz, 0x55524c);
  k.add(new THREE.CylinderGeometry(1.1, 1.1, 0.06, 24).rotateX(Math.PI / 2), 0xb8bcc0, hx, y + 1.4, hz);
  k.add(new THREE.CylinderGeometry(0.45, 0.45, 6, 10).rotateZ(Math.PI / 2), 0x8a6238, hx - 3.6, y + 1.3, hz);
  k.block(hx, hz, 4.2, 0.8);
  k.add(new THREE.ConeGeometry(3.4, 2.4, 14).translate(0, 1.2, 0), 0xc9a877, hx + 15, k.h(hx + 15, hz + 8) - 0.1, hz + 8);
  logPile(k, x + 26, z + 24, 7, 5);
  logPile(k, x + 40, z + 24, 6, 4);
  logPile(k, x + 30, z - 20, 7, 3);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 7; j++) k.box(6, 0.12, 0.36, x + 52, k.h(x + 52, z - 12) + i * 0.2, z - 12 + j * 0.5 + (i % 2) * 0.1, 0xd4b47e);
  k.block(x + 52, z - 10.4, 3, 2);
  // stacyjka przy kolejce
  k.house(x - 16, z - 4, 8, 3.2, 5.5, 0x8a5a38, 0x3f4a34, Math.PI / 2, 0.6);
  const py = k.h(x - 6, z - 30);
  k.round(3, 0.5, 22, x - 6, py - 0.1, z - 30, CONCRETE);
  board(ctx, ['TARTAK', 'kolejka leśna · 750 mm'], x - 9, z - 20, Math.PI / 2, 3.6, 1.1, '#f1ead2', '#17171a');
}

// ── Północny wschód ──

function zamek(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const { x, z } = ctx.p;
  const chunk = (bx: number, bz: number, len: number, h: number, ry: number, seed: number): void => {
    const y = k.h(bx, bz) - 0.8;
    const n = Math.ceil(len / 2.4);
    for (let i = 0; i < n; i++) {
      const o = -len / 2 + (i + 0.5) * (len / n);
      const px = bx + Math.cos(ry) * o;
      const pz = bz - Math.sin(ry) * o;
      const hh = h * (0.45 + hash2(seed, i, 6) * 0.65);
      k.round(len / n + 0.06, hh, 2.2, px, y, pz, [0x8a8070, 0x978c7a, 0x7d7466][i % 3], ry, 0.25);
      if (hash2(seed, i, 7) > 0.5) k.round(0.9, 1, 2.2, px, y + hh, pz, 0x8a8070, ry, 0.3);
    }
    k.block(bx, bz, len / 2, 1.2, ry);
  };
  chunk(x - 4, z - 30, 44, 8, 0, 1);
  chunk(x - 28, z - 6, 40, 7, Math.PI / 2, 2);
  chunk(x + 28, z - 14, 26, 5, Math.PI / 2, 3);
  chunk(x - 18, z + 24, 18, 6, -0.15, 4);
  chunk(x + 16, z + 24, 14, 4, 0.2, 5);
  // brama z łukiem
  const gy = k.h(x, z + 24);
  for (const s of [-1, 1]) {
    k.round(2.6, 6, 3, x + s * 4, gy - 0.5, z + 24, 0x8a8070);
    k.block(x + s * 4, z + 24, 1.3, 1.5);
  }
  k.add(new THREE.TorusGeometry(3.3, 0.8, 6, 16, Math.PI), 0x978c7a, x, gy + 4.6, z + 24);
  // okrągła baszta z wyszczerbioną koroną
  const tx = x - 28;
  const tz = z - 30;
  const ty = k.h(tx, tz) - 1;
  k.cyl(5.6, 6.4, 16, tx, ty, tz, 0x8f8676, 20);
  for (const up of [5.5, 11]) k.cyl(5.9, 6, 0.4, tx, ty + up, tz, 0x7d7466, 20);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const hh = hash2(i, 9) * 4;
    if (hh > 0.6) k.round(1.8, hh, 1, tx + Math.cos(a) * 5.1, ty + 15.8, tz + Math.sin(a) * 5.1, 0x8a8070, -a + Math.PI / 2, 0.2);
  }
  for (const up of [4, 9, 12.5]) k.box(0.7, 1.4, 0.3, tx, ty + up, tz + 6.2 - up * 0.04, 0x17171a);
  k.round_block(tx, tz, 6.2);
  // gruz i studnia
  for (let i = 0; i < 46; i++) {
    const rx = x + (hash2(i, 11) - 0.5) * 60;
    const rz = z + (hash2(i, 12) - 0.5) * 50;
    k.as(Skin.Rock, () => k.add(boulder(0.3 + hash2(i, 13) * 0.9, i).scale(1.3, 0.75, 1), 0x857c6c, rx, k.h(rx, rz) + 0.1, rz, i * 1.7));
  }
  k.cyl(1.6, 1.8, 0.9, x + 6, k.h(x + 6, z) - 0.2, z, 0x857c6c, 14);
  k.round_block(x + 6, z, 1.7);
}

function osrodek(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const { x, z } = ctx.p;
  // domki typu „Brda”
  const tones = [0xc4503a, 0x3a7a8a, 0xd9a43a, 0x5a8a4a];
  for (let i = 0; i < 8; i++) {
    const cx = x - 30 + (i % 4) * 22;
    const cz = z + 36 + Math.floor(i / 4) * 24;
    const y = k.h(cx, cz);
    k.gables(7, 5.2, 6.6, cx, y + 0.2, cz, 0xd8cbb0, Math.PI / 2);
    k.roof(7.6, 5.4, 7.2, cx, y + 0.15, cz, tones[i % 4], Math.PI / 2);
    k.box(1, 2, 0.2, cx - 0.8, y + 0.2, cz - 3.55, DARK);
    k.glow(1.1, 1, 0.1, cx + 1, y + 1.1, cz - 3.55, 0xffc678);
    // lukarny w połaciach i komin
    for (const s of [-1, 1]) {
      k.round(1.3, 1.3, 1.9, cx + s * 2.5, y + 1.7, cz + 0.4, 0xd8cbb0, Math.PI / 2, 0.08);
      k.roof(2.2, 0.6, 1.7, cx + s * 2.5, y + 2.95, cz + 0.4, tones[i % 4]);
      k.box(0.08, 0.7, 0.9, cx + s * 3.46, y + 2, cz + 0.4, 0x2c3840);
    }
    k.box(0.5, 1.6, 0.5, cx + 0.6, y + 4.5, cz + 1.4, 0x8a5040);
    k.box(6.4, 0.3, 2, cx, y - 0.05, cz - 4.6, WOOD);
    k.block(cx, cz, 3.4, 3.6);
    board(ctx, [`${i + 1}`], cx - 3.2, cz - 5.4, Math.PI, 0.7, 0.6, '#f1ead2', '#17171a', 1.1);
  }
  // pawilon ze stołówką
  k.house(x + 24, z - 14, 26, 4.2, 11, 0xd9d4c4, 0x7a3a30, 0, 0.8);
  board(ctx, ['OŚRODEK WCZASOWY „HUTNIK”', 'turnusy 14-dniowe'], x + 46, z - 34, Math.PI / 2, 6.4, 1.6, '#1d4a7a', '#fbf4dc', 3);
  // krąg ogniskowy
  const fy = k.h(x - 20, z + 6);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    k.add(blob(0.3, 0, 0.6, i), STONE, x - 20 + Math.cos(a) * 1.3, fy + 0.1, z + 6 + Math.sin(a) * 1.3);
  }
  k.glow(0.5, 0.5, 0.5, x - 20, fy + 0.1, z + 6, 0xff8a30);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    k.add(new THREE.CylinderGeometry(0.28, 0.28, 2.6, 10).rotateZ(Math.PI / 2), 0x8a6238, x - 20 + Math.cos(a) * 3.4, k.h(x - 20, z + 6) + 0.3, z + 6 + Math.sin(a) * 3.4, -a + Math.PI / 2);
  }
  path(k, [[x - 8, z + 29], [x + 42, z + 29]], 2, 0xb7a986);
  path(k, [[x - 36, z + 53], [x + 42, z + 53]], 2, 0xb7a986);
  path(k, [[x - 8, z + 53], [x - 8, z + 12], [x - 14, z + 8]], 2, 0xb7a986);
  path(k, [[x - 8, z + 12], [x + 24, z - 6]], 2.4, 0xb7a986);
  path(k, [[x + 24, z - 6], [x + 48, z - 20]], 2.4, 0xb7a986);
  for (let i = 0; i < 6; i++) lamp(k, x - 26 + i * 13, z + 30.8);
  for (let i = 0; i < 8; i++) picnic(k, x + 5 + (i % 4) * 5.5, z + 2 + Math.floor(i / 4) * 5, hash2(i, 63) * 0.5);
  for (let i = 0; i < 7; i++) tent(k, x + 62 + (i % 4) * 7, z + 30 + Math.floor(i / 4) * 9, hash2(i, 64) * 6, [0xc96a32, 0x3f7a8a, 0x6a7a3a, 0xc9a83c][i % 4]);
  // boisko do siatkówki
  const vx = x + 70, vz = z + 6;
  for (let i = 0; i < 6; i++) path(k, [[vx - 9, vz - 3.75 + i * 1.5], [vx + 9, vz - 3.75 + i * 1.5]], 1.6, 0xcbb98c);
  for (const e of [-5, 5]) k.beam(vx, k.h(vx, vz + e) - 0.1, vz + e, vx, k.h(vx, vz + e) + 2.5, vz + e, 0.06, 0x55595c);
  for (let i = 0; i <= 5; i++) k.beam(vx, k.h(vx, vz) + 1.5 + i * 0.19, vz - 5, vx, k.h(vx, vz) + 1.5 + i * 0.19, vz + 5, 0.012, 0xe8e4da, 3);
  for (let i = 0; i <= 26; i++) k.beam(vx, k.h(vx, vz) + 1.5, vz - 5 + i * 0.385, vx, k.h(vx, vz) + 2.45, vz - 5 + i * 0.385, 0.01, 0xe8e4da, 3);
  // huśtawki i karuzela
  const sw = new Spot(k, x + 46, z + 12, 0.4);
  for (const e of [-2.4, 2.4]) for (const s of [-1, 1]) sw.beam(e, -0.1, s * 0.9, e, 2.4, 0, 0.05, 0xb03a30);
  sw.beam(-2.4, 2.4, 0, 2.4, 2.4, 0, 0.05, 0xb03a30);
  for (const e of [-1.1, 1.1]) {
    for (const s of [-0.24, 0.24]) sw.beam(e + s, 2.4, 0, e + s, 0.55, 0, 0.012, 0x8a8f8c, 3);
    sw.box(0.55, 0.05, 0.24, e, 0.5, 0, 0x3f7a8a);
  }
  sw.solid(2.5, 0.9);
  for (let i = 0; i < 26; i++) {
    const tx = x - 44 + hash2(i, 65) * 130, tz = z + 22 + hash2(i, 66) * 50;
    if ([29, 53].some((q) => Math.abs(tz - z - q) < 4) || (tx < x + 44 && [36, 60].some((q) => Math.abs(tz - z - q) < 7)) || (tx > x + 56 && tz < z + 48)) continue;
    ctx.plant(tx, tz, 0.8 + hash2(i, 67) * 0.35, i % 4 ? 'sosna' : 'brzoza');
  }
  // pomosty i kajaki (brzeg jeziora na zachód od ośrodka)
  const level = k.h(5000, -11500) + 0.12;
  for (const pz of [z - 34, z + 8]) {
    let shore = 5420;
    while (shore < 5640 && k.h(shore, pz) < level + 0.35) shore += 2;
    const from = shore + 6;
    for (let px = from; px > from - 56; px -= 1.6) k.box(1.45, 0.14, 2.6, px, Math.max(level + 0.4, k.h(px, pz) + 0.05), pz, 0x8a6a48);
    for (let px = from - 4; px > from - 56; px -= 7) for (const s of [-1.2, 1.2]) k.cyl(0.14, 0.14, 2.6, px, level - 1.8, pz + s, DARK, 8);
    for (let i = 0; i < 3; i++) {
      const g = new THREE.SphereGeometry(1, 16, 10).scale(2.2, 0.32, 0.55);
      k.add(g, tones[i], from - 20 - i * 9, level + 0.15, pz + 3.4 + (i % 2) * 0.6, 0.2 * (i - 1));
    }
  }
}

function maszt(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const { x, z } = ctx.p;
  k.house(x + 26, z - 8, 24, 6, 12, 0xc9c4b4, ROOF_SLATE, 0, 0.5);
  // wejście dyżurnej: daszek, czerwona lampka anteny i ławka, na której się czeka
  const door = k.h(x + 26, z - 1);
  k.box(4.6, 0.16, 1.9, x + 26, door + 2.75, z - 1.1, CONCRETE);
  for (const o of [-2, 2]) k.cyl(0.06, 0.06, 2.8, x + 26 + o, door, z - 0.35, DARK, 8);
  k.glow(0.9, 0.24, 0.12, x + 26, door + 3.1, z - 1.9, 0xff3a24);
  k.glow(0.5, 0.1, 0.5, x + 26, door + 2.66, z - 1.1, 0xffe0a4);
  k.box(1.8, 0.1, 0.45, x + 20.6, door + 0.46, z - 1.4, 0x7a5532);
  for (const o of [-0.7, 0.7]) k.box(0.1, 0.46, 0.4, x + 20.6 + o, door, z - 1.4, DARK);
  k.house(x + 26, z + 20, 10, 3.4, 8, 0xc9c4b4, ROOF_SLATE, 0, 0.4);
  for (let i = 0; i < 3; i++) {
    const dy = k.h(x + 14 + i * 9, z - 8);
    k.add(new THREE.SphereGeometry(1.8, 16, 8, 0, Math.PI * 2, 0, 0.7).rotateX(-Math.PI / 2 - 0.3), WHITE, x + 18 + i * 8, dy + 9.4, z - 6);
    k.box(0.2, 1.6, 0.2, x + 18 + i * 8, dy + 7.6, z - 8, DARK);
  }
  fence(k, [[x - 30, z + 44], [x - 30, z - 34], [x + 52, z - 34], [x + 52, z + 32], [x + 34, z + 32], [x + 34, z + 44], [x + 12, z + 44]], 0x6a6e70);
  k.cyl(3, 3.4, 2, x - 6, k.h(x - 6, z) - 0.4, z, CONCRETE, 12);
  k.round_block(x - 6, z, 3.4);
  board(ctx, ['RADIOWO-TELEWIZYJNE CENTRUM', 'NADAWCZE SOLNOGRÓD'], x + 2, z + 46, 0, 7, 1.5, '#f1ead2', '#1d3a4a', 2.6);
}

function tank(k: Kit, x: number, z: number, ry: number): void {
  const y = k.h(x, z);
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const at = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
  for (const side of [-1.45, 1.45]) {
    const [tx, tz] = at(0, side);
    k.round(6.4, 1.15, 0.75, tx, y - 0.15, tz, 0x2e2c28, ry, 0.55);
    for (let i = 0; i < 6; i++) {
      const [wx, wz] = at(-2.4 + i * 0.96, side * 1.28);
      k.add(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 12).rotateX(Math.PI / 2), 0x4c4a36, wx, y + 0.36, wz, ry);
    }
  }
  k.extrude([[-3.1, 0.5], [2.6, 0.5], [3.4, 1.1], [2.4, 1.7], [-3.1, 1.7]], 2.4, x, y, z, 0x55603a, ry);
  const [ux, uz] = at(-0.4, 0);
  k.add(new THREE.SphereGeometry(1.45, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.2, 0.75, 1), 0x5c6640, ux, y + 1.68, uz, ry);
  const [hx, hz] = at(-0.7, 0.3);
  k.cyl(0.42, 0.45, 0.22, hx, y + 2.66, hz, 0x4a5232);
  const [bx0, bz0] = at(0.9, 0);
  const [bx1, bz1] = at(5.2, 0);
  k.beam(bx0, y + 2.1, bz0, bx1, y + 1.6, bz1, 0.16, 0x4a5232, 10);
  k.block(x, z, 3.4, 1.9, ry);
}

function poligon(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const { x, z } = ctx.p;
  tank(k, x - 20, z + 6, 0.5);
  for (const [dx, dz, ry] of [[40, -40, 0], [-70, -60, 0.7], [80, 50, -0.5], [-30, 90, 0.2]] as const) {
    const bx = x + dx;
    const bz = z + dz;
    const y = k.h(bx, bz);
    k.add(new THREE.SphereGeometry(7, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.3, 0.45, 1), 0x66683e, bx, y - 0.3, bz, ry);
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    k.round(6, 2.4, 3, bx + s * 6.4, y - 0.2, bz + c * 6.4, CONCRETE, ry);
    k.box(1.4, 1.9, 0.14, bx + s * 7.92, y, bz + c * 7.92, 0x1b1b1c, ry);
    for (const e of [-2, 2]) k.box(1.2, 0.3, 0.14, bx + s * 7.92 + c * e, y + 1.5, bz + c * 7.92 - s * e, 0x17171a, ry);
    k.round_block(bx, bz, 6.6);
    k.block(bx + s * 6.4, bz + c * 6.4, 3, 1.5, ry);
  }
  // tarcze strzelnicze i okopy z worków
  for (let i = 0; i < 9; i++) {
    const tx = x - 60 + i * 15;
    const tz = z - 120 - (i % 3) * 14;
    const y = k.h(tx, tz);
    for (const s of [-0.7, 0.7]) k.box(0.12, 1.6, 0.12, tx + s, y - 0.1, tz, WOOD);
    k.round(1.9, 1.4, 0.1, tx, y + 1.2, tz, 0xd8d0b8);
    k.add(new THREE.TorusGeometry(0.4, 0.09, 6, 18), 0x8a2a20, tx, y + 1.9, tz + 0.08);
  }
  for (let i = 0; i < 42; i++) {
    const a = (i % 14) / 14;
    const sx = x - 8 + Math.cos(a * Math.PI) * 14;
    const sz = z + 40 + Math.sin(a * Math.PI) * 9;
    k.round(1.6, 0.42, 0.8, sx, k.h(sx, sz) + Math.floor(i / 14) * 0.38, sz, 0x9a8a62, -a * Math.PI + Math.PI / 2, 0.2);
  }
  // okopy: zygzak z burtami z żerdzi i workami na przedpiersiu
  const trench = (ax: number, az: number, n: number, ry: number): void => {
    let px = ax;
    let pz = az;
    for (let i = 0; i < n; i++) {
      const a = ry + (i % 2 ? 0.7 : -0.7);
      const nx = px + Math.cos(a) * 9;
      const nz = pz + Math.sin(a) * 9;
      const ox = -Math.sin(a) * 1.1;
      const oz = Math.cos(a) * 1.1;
      for (const s of [-1, 1]) {
        for (let j = 0; j < 6; j++) {
          const t = (j + 0.5) / 6;
          const wx = px + (nx - px) * t + ox * s;
          const wz = pz + (nz - pz) * t + oz * s;
          const y = k.h(wx, wz);
          k.cyl(0.09, 0.1, 1.1, wx, y - 0.15, wz, 0x6a5236, 6);
          k.round(1.6, 0.34, 0.7, wx + ox * s * 0.55, y - 0.06, wz + oz * s * 0.55, j % 2 ? 0x9a8a62 : 0x8a7c58, -a, 0.16);
          if (j % 2 === 0) k.round(1.5, 0.3, 0.6, wx + ox * s * 0.45, y + 0.24, wz + oz * s * 0.45, 0xa4946a, -a, 0.14);
          k.add(blob(1.1, 0, 0.5, i * 13 + j).scale(1.2, 0.45, 1), 0xb8a878, wx + ox * s * 1.6, y - 0.1, wz + oz * s * 1.6);
        }
        k.beam(px + ox * s, k.h(px, pz) + 0.55, pz + oz * s, nx + ox * s, k.h(nx, nz) + 0.55, nz + oz * s, 0.08, 0x5a4630);
      }
      px = nx;
      pz = nz;
    }
  };
  trench(x - 70, z + 62, 9, 0.05);
  trench(x + 34, z - 88, 7, 0.5);
  trench(x - 120, z - 20, 6, 1.6);
  // beczki i wrak ciężarówki
  for (let i = 0; i < 11; i++) {
    const bx = x + 16 + hash2(i, 21) * 14;
    const bz = z + 16 + hash2(i, 22) * 10;
    k.cyl(0.45, 0.45, 1.1, bx, k.h(bx, bz) - 0.05, bz, i % 3 ? 0x6a4a30 : 0x44583a, 12);
    k.round_block(bx, bz, 0.5);
  }
  board(ctx, ['TEREN WOJSKOWY', 'WSTĘP WZBRONIONY'], x - 36, z - 4, Math.PI / 2, 4.6, 1.3, '#f1ead2', '#7a2018', 2);
}

/** Krowa czerwona polska albo łaciata, na pastwisku. */
export function cow(k: Kit, x: number, z: number, ry: number, i: number): void {
  const p = new Spot(k, x, z, ry);
  const hide = i % 3 ? 0x7a3c26 : 0xe2dccd, spot = i % 3 ? 0x6a3220 : 0x26221e;
  const graze = i % 2 === 0;
  p.geo(blob(0.5, 2, 0.06, i).scale(0.78, 0.82, 1.65), hide, 0, 1.02, 0, 0.06);
  p.geo(blob(0.4, 1, 0.1, i + 1).scale(0.95, 0.55, 0.9), spot, 0, 1.3, -0.3, 0.06);
  p.geo(blob(0.4, 1, 0.08, i + 2).scale(0.9, 0.95, 0.8), hide, 0, 1.08, 0.62, 0.06);
  const hy = graze ? 0.32 : 1.42, hz = graze ? 1.38 : 1.3;
  p.beam(0, 1.2, 0.75, 0, hy + 0.05, hz - 0.12, 0.17, hide, 8);
  p.geo(new THREE.SphereGeometry(0.18, 10, 8).scale(0.85, 0.85, 1.5).rotateX(graze ? 0.9 : 0.25), hide, 0, hy, hz + 0.08);
  p.geo(new THREE.SphereGeometry(0.11, 8, 6), 0xc9a08c, 0, hy - (graze ? 0.18 : 0.06), hz + (graze ? 0.22 : 0.32));
  for (const s of [-1, 1]) {
    p.beam(s * 0.1, hy + 0.14, hz, s * 0.24, hy + 0.28, hz + 0.04, 0.025, 0xd8ceb4, 5);
    p.geo(new THREE.SphereGeometry(0.09, 6, 5).scale(1.4, 0.7, 0.4), hide, s * 0.22, hy + 0.08, hz - 0.05);
    for (const e of [-0.55, 0.55]) {
      p.beam(s * 0.24, 0.9, e, s * 0.24, 0.48, e + 0.02, 0.1, hide, 7);
      p.beam(s * 0.24, 0.48, e + 0.02, s * 0.24, 0.06, e, 0.055, hide, 6);
      p.box(0.13, 0.08, 0.16, s * 0.24, 0, e + 0.01, 0x2a2420);
    }
  }
  p.geo(new THREE.SphereGeometry(0.17, 8, 6), 0xd0a090, 0, 0.66, -0.38);
  p.beam(0, 1.3, -0.82, 0.04, 0.55, -0.92, 0.025, hide, 5);
  p.geo(new THREE.SphereGeometry(0.06, 6, 5).scale(1, 1.7, 1), spot, 0.04, 0.5, -0.92);
  k.round_block(x, z, 0.75);
}

function pgr(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const { x, z } = ctx.p;
  for (let i = 0; i < 3; i++) {
    const sx = x - 70 + i * 14;
    const y = k.h(sx, z - 46);
    k.cyl(5, 5, 22, sx, y - 0.3, z - 46, 0xc2c4bc, 24);
    for (let up = 3; up < 22; up += 4.5) k.cyl(5.12, 5.12, 0.3, sx, y + up, z - 46, 0x8a8f8c, 24);
    k.add(new THREE.SphereGeometry(5.1, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1), 0x8a5a48, sx, y + 21.7, z - 46);
    k.beam(sx + 3.6, y, z - 42.4, sx + 3.6, y + 22, z - 42.4, 0.09, 0x3f4446);
    k.round_block(sx, z - 46, 5.1);
  }
  for (const [dx, dz, ry] of [[-6, -50, 0], [46, -30, Math.PI / 2]] as const) {
    const bx = x + dx;
    const bz = z + dz;
    const y = k.h(bx, bz) - 0.2;
    k.round(34, 5, 13, bx, y, bz, 0xa85a40, ry);
    k.gables(33.6, 4, 13, bx, y + 5, bz, 0xa85a40, ry);
    k.roof(35, 4.2, 14.4, bx, y + 5, bz, 0x777068, ry);
    for (let i = -2; i <= 2; i++) k.box(2.6, 3.2, 0.14, bx + Math.cos(ry) * i * 6 + Math.sin(ry) * 6.55, y + 0.4, bz - Math.sin(ry) * i * 6 + Math.cos(ry) * 6.55, i % 2 ? 0x5a6a50 : 0x2b2b2c, ry);
    k.block(bx, bz, 17, 6.5, ry);
  }
  // blok dla pracowników
  k.house(x - 36, z + 46, 30, 8.6, 10, 0xcfc8b4, ROOF_SLATE, Math.PI, 0.45);
  // plac maszyn, wieża ciśnień, przyczepy i zagroda
  path(k, [[x - 50, z + 2], [x + 60, z + 2]], 5, 0x9a8c70);
  path(k, [[x - 6, z + 2], [x - 6, z - 40]], 5, 0x9a8c70);
  path(k, [[x - 36, z + 38], [x - 36, z + 4]], 2.6, 0xa59a80);
  waterTower(k, x + 78, z - 66);
  combine(k, x + 14, z - 18, 0.25);
  combine(k, x + 21, z - 17, 0.2);
  trailer(k, x - 7, z - 24, 0.1, 0x4a6a4a);
  trailer(k, x - 18, z - 20, 1.3, 0x5a5a7a);
  trailer(k, x + 34, z + 14, 1.5, 0x8a4a34);
  poles(k, [[x - 84, z + 9], [x - 46, z + 9], [x - 8, z + 9], [x + 32, z + 9], [x + 70, z + 9]]);
  const pen: Array<[number, number]> = [[x + 34, z + 24], [x + 84, z + 24], [x + 84, z + 62], [x + 34, z + 62], [x + 34, z + 46]];
  fence(k, pen, 0x7a6248);
  for (let i = 0; i < 9; i++) cow(k, x + 40 + hash2(i, 68) * 38, z + 28 + hash2(i, 69) * 28, hash2(i, 70) * 6.28, i);
  const tr = new Spot(k, x + 60, z + 26.5);
  tr.box(9, 0.5, 0.9, 0, 0.25, 0, 0x8a867c);
  tr.box(8.6, 0.06, 0.6, 0, 0.72, 0, 0x4a6a70);
  tr.solid(4.5, 0.5);
  for (let i = 0; i < 9; i++) ctx.plant(x - 84 + i * 9, z + 60 + (i % 2) * 2, 0.95 + hash2(i, 71) * 0.2, 'topola');
  for (let i = 0; i < 4; i++) garden(k, x - 58 + i * 12, z + 28 - (i % 2) * 2, 7, 8, 20 + i);
  laundry(k, x - 16, z + 50, 1.5, 8);
  // bele i ciągnik
  for (let i = 0; i < 14; i++) {
    const bx = x + 10 + (i % 7) * 3.2;
    const bz = z + 40 + Math.floor(i / 7) * 3.4;
    k.add(new THREE.CylinderGeometry(1.2, 1.2, 1.7, 16).rotateZ(Math.PI / 2), 0xc7a648, bx, k.h(bx, bz) + 1.1, bz, 0.15 * (i % 3));
    k.round_block(bx, bz, 1.2);
  }
  tractor(k, x - 6, z - 15, 0.1);
  board(ctx, ['PGR „PRZODOWNIK”', 'ŻNIWA NASZĄ SPRAWĄ'], x - 28, z + 6, Math.PI / 2, 6, 1.5, '#7a2018', '#f4ead0', 2.8);
}

function radioteleskop(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const { x, z } = ctx.p;
  const y = k.h(x, z);
  k.cyl(5, 7, 4, x, y - 0.3, z, CONCRETE, 16);
  for (const s of [-1, 1]) k.round(2.2, 15, 4, x + s * 6.4, y + 3, z, 0xcfccc0);
  k.round(15, 1.4, 5, x, y + 3.2, z, 0xcfccc0);
  k.add(new THREE.CylinderGeometry(0.8, 0.8, 15, 12).rotateZ(Math.PI / 2), 0x55595c, x, y + 17, z);
  // czasza: paraboloida pochylona ku niebu
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const r = (i / 14) * 16;
    pts.push(new THREE.Vector2(r + 0.01, (r * r) / 54));
  }
  const tilt = 0.6;
  for (const [off, hex] of [[0, 0xe8e6dc], [-0.45, 0x9a9d98]] as const) {
    const g = new THREE.LatheGeometry(off ? [...pts].reverse().map((p) => new THREE.Vector2(p.x, p.y + off)) : pts, 36);
    g.translate(0, 1.6, 0).rotateX(tilt);
    k.add(g, hex, x, y + 17, z);
  }
  k.add(new THREE.TorusGeometry(16, 0.25, 6, 40).rotateX(Math.PI / 2).translate(0, 1.6 + 256 / 54, 0).rotateX(tilt), 0x8a8f8c, x, y + 17, z);
  const feed = new THREE.Vector3(0, 15, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), tilt);
  for (const a of [0, 2.1, 4.2]) {
    const rim = new THREE.Vector3(Math.cos(a) * 14, 1.6 + 196 / 54, Math.sin(a) * 14).applyAxisAngle(new THREE.Vector3(1, 0, 0), tilt);
    k.beam(x + rim.x, y + 17 + rim.y, z + rim.z, x + feed.x, y + 17 + feed.y, z + feed.z, 0.2, 0x55595c);
  }
  k.round(1.8, 1.8, 1.8, x + feed.x, y + 16 + feed.y, z + feed.z, 0xb03a30);
  k.round_block(x, z, 7.5);
  k.house(x + 32, z + 12, 16, 3.6, 9, 0xcfc8b4, ROOF_SLATE, -0.3, 0.7);
  for (let i = 0; i < 8; i++) {
    const ax = x - 40 + i * 6;
    const ay = k.h(ax, z + 34);
    k.cyl(0.08, 0.1, 3, ax, ay - 0.1, z + 34, 0x6a6e70, 6);
    for (const up of [2.2, 2.7]) k.box(2.4, 0.07, 0.07, ax, ay + up, z + 34, 0x8a8f8c);
  }
  board(ctx, ['OBSERWATORIUM PAN', 'PROSZĘ NIE TRZASKAĆ DRZWIAMI'], x + 20, z + 34, 0, 5.4, 1.3, '#f1ead2', '#17171a');
}

function skansen(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const { x, z } = ctx.p;
  // drewniany kościół
  const cx = x + 8;
  const cz = z - 34;
  const y = k.h(cx, cz) - 0.2;
  k.round(16, 6, 9, cx, y, cz, 0x5a3c28);
  for (let o = -7.6; o <= 7.6; o += 0.8) for (const s of [-1, 1]) k.box(0.14, 6, 0.1, cx + o, y, cz + s * 4.55, 0x3f2a1c);
  k.roof(18, 7, 12, cx, y + 5.6, cz, 0x3a2e26);
  k.gables(16, 7, 10, cx, y + 5.6, cz, 0x5a3c28);
  k.round(6, 5, 6, cx + 10.6, y, cz, 0x5a3c28);
  k.roof(7, 3.4, 7.6, cx + 10.6, y + 4.8, cz, 0x3a2e26);
  k.block(cx + 1.3, cz, 9.3, 4.5);
  k.round(5, 12, 5, cx - 10.5, y, cz, 0x5a3c28);
  k.box(5.8, 0.5, 5.8, cx - 10.5, y + 8, cz, 0x3a2e26);
  k.add(new THREE.ConeGeometry(4.4, 3, 4).rotateY(Math.PI / 4).translate(0, 1.5, 0), 0x3a2e26, cx - 10.5, y + 12, cz);
  k.cyl(1.1, 1.3, 2.4, cx - 10.5, y + 14, cz, 0x5a3c28, 8);
  k.add(new THREE.SphereGeometry(1.4, 12, 8).scale(1, 0.9, 1), 0x3a2e26, cx - 10.5, y + 17, cz);
  k.add(new THREE.ConeGeometry(0.5, 2.6, 8).translate(0, 1.3, 0), 0x3a2e26, cx - 10.5, y + 18, cz);
  k.box(0.14, 1.4, 0.14, cx - 10.5, y + 20.4, cz, 0xc9a24a);
  k.box(0.8, 0.14, 0.14, cx - 10.5, y + 21.2, cz, 0xc9a24a);
  k.box(1.4, 2.6, 0.2, cx - 10.5, y, cz + 2.55, DARK);
  k.block(cx - 10.5, cz, 2.5, 2.5);
  // chałupy kryte strzechą
  for (const [dx, dz, ry, wall] of [[-48, 4, Math.PI / 2, 0x7a5a3c], [-20, 34, Math.PI, 0xd9d6ca], [26, 32, Math.PI, 0x6e4e34], [52, -2, -Math.PI / 2, 0xbfcbd8]] as const) {
    k.house(x + dx, z + dz, 11, 2.8, 7, wall, 0xa08a4a, ry, 0.2);
  }
  // droga przez wieś, ogródki za sztachetami, pasieka i wozy
  path(k, [[x, z + 118.5], [x, z + 90], [x, z + 60], [x, z + 14], [x + 6, z - 26]], 3, 0xb09c74);
  path(k, [[x - 42, z + 4], [x, z + 14], [x + 46, z - 2]], 2.4, 0xb09c74);
  path(k, [[x - 20, z + 28], [x - 1, z + 16], [x + 26, z + 26]], 1.8, 0xb09c74);
  path(k, [[x + 6, z - 26], [x - 2.5, z - 29.5]], 2.4, 0xb09c74);
  for (const [gx, gz, w, d, seed] of [[-34, 24, 8, 8, 31], [40, 24, 8, 8, 32], [-52, -12, 9, 8, 33], [56, 14, 8, 8, 34]] as const) {
    garden(k, x + gx, z + gz, w, d, seed);
    const a = w / 2 + 1, b = d / 2 + 1.4;
    pickets(k, [[x + gx - 1, z + gz + b], [x + gx - a, z + gz + b], [x + gx - a, z + gz - b], [x + gx + a, z + gz - b], [x + gx + a, z + gz + b], [x + gx + 0.6, z + gz + b]], seed % 2 ? 0xb8ae96 : 0x8a755a);
  }
  for (let i = 0; i < 8; i++) beehive(k, x + 30 + (i % 4) * 2, z - 14 - Math.floor(i / 4) * 2.6, [0xc9a24a, 0x6a8aa0, 0xd8d2c0, 0x8a5a40][i % 4]);
  hayCart(k, x - 12, z + 20, 1.9);
  hayCart(k, x + 16, z + 6, 0.5);
  laundry(k, x - 34, z + 40, 0.1, 12);
  for (let i = 0; i < 5; i++) barrel(k, x + 20 + (i % 3) * 0.8, z + 24.5 + Math.floor(i / 3) * 0.8);
  logPile(k, x - 26, z + 27, 1.6, 3, Math.PI / 2);
  windmill(ctx, x - 74, z - 48, 0.7);
  for (let i = 0; i < 6; i++) {
    const hx = x + 74 + (i % 3) * 8, hz = z + 12 + Math.floor(i / 3) * 10, hy = k.h(hx, hz);
    k.as(Skin.Thatch, () => k.add(new THREE.LatheGeometry([[1.5, 0], [1.75, 0.8], [1.3, 2], [0.5, 3], [0.01, 3.2]].map(([r, h]) => new THREE.Vector2(r, h)), 12), 0xb89a4e, hx, hy, hz));
    k.round_block(hx, hz, 1.6);
  }
  for (const [dx, dz, kind] of [[-9, -20, 'lipa'], [22, -22, 'lipa'], [24, -46, 'lipa'], [-14, -48, 'dab'], [-60, 26, 'jablon'], [-54, 34, 'jablon'], [-46, 44, 'jablon'], [60, 34, 'jablon'], [52, 42, 'jablon'], [8, 26, 'lipa']] as const) ctx.plant(x + dx, z + dz, kind === 'jablon' ? 0.7 : 1, kind);
  // żuraw studzienny i płoty
  const wy = k.h(x - 6, z + 4);
  k.cyl(1, 1.1, 0.9, x - 6, wy - 0.1, z + 4, 0x6b5138, 8);
  k.round_block(x - 6, z + 4, 1.1);
  k.beam(x - 2.4, wy - 0.2, z + 4, x - 2.4, wy + 4.4, z + 4, 0.2, WOOD);
  k.beam(x - 8, wy + 6.4, z + 4, x + 1, wy + 3, z + 4, 0.11, WOOD);
  k.beam(x - 6, wy + 5.65, z + 4, x - 6, wy + 1, z + 4, 0.03, DARK);
  fence(k, [[x - 64, z - 20], [x - 64, z + 52], [x - 6, z + 52]], 0x7a6248);
  fence(k, [[x + 6, z + 52], [x + 66, z + 52], [x + 66, z - 20]], 0x7a6248);
  board(ctx, ['SKANSEN WSI SOLNEJ', 'czynne, gdy pani Krysia ma klucz'], x + 9, z + 54, 0, 5.6, 1.4);
}

function kurhany(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const { x, z } = ctx.p;
  const mounds: Array<[number, number, number]> = [[0, 0, 13], [-42, -16, 8], [34, -30, 9], [-20, 38, 7], [44, 26, 10], [-56, 30, 6], [8, -58, 7]];
  mounds.forEach(([dx, dz, r], i) => {
    const mx = x + dx;
    const mz = z + dz;
    const y = k.h(mx, mz);
    k.add(new THREE.SphereGeometry(r, 26, 9, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.34, 1), i % 2 ? 0x5d6a3a : 0x6e6a44, mx, y - 0.25, mz);
    saltCrystals(k, mx, y + r * 0.34 - 0.2, mz, 1.6 + r * 0.16, i * 13);
    for (let s = 0; s < 9; s++) {
      const a = (s / 9) * Math.PI * 2;
      const sx = mx + Math.cos(a) * (r + 0.6);
      const sz = mz + Math.sin(a) * (r + 0.6);
      k.add(blob(0.55, 0, 0.6, i * 9 + s), STONE, sx, k.h(sx, sz) + 0.2, sz);
    }
    k.round_block(mx, mz, r * 0.7);
  });
  for (let i = 0; i < 14; i++) {
    const sx = x + (hash2(i, 31) - 0.5) * 130;
    const sz = z + (hash2(i, 32) - 0.5) * 120;
    if (Math.hypot(sx - x, sz - z) < 18) continue;
    saltCrystals(k, sx, k.h(sx, sz), sz, 0.8 + hash2(i, 33), i + 99);
  }
  board(ctx, ['KURHANY', 'stanowisko archeologiczne nr 47'], x + 22, z + 18, 0.6, 4.4, 1.2);
}

export const PLACE_BUILDERS: Record<WildPlaceKind, (ctx: PlaceCtx) => void> = {
  zdroj: teznie, zalew, kamieniolom, klasztor, wiatraki, warzelnie, lesniczowka, wieza, tartak, zamek, osrodek, maszt, poligon, pgr, radioteleskop, skansen, kurhany,
};

/** Tabliczka przy każdym punkcie „obejrzyj” i skrzynka przy każdej nagrodzie. */
export function placeMarkers(ctx: PlaceCtx): void {
  const k = ctx.kit;
  const near = (x: number, z: number): boolean => Math.hypot(x - ctx.p.x, z - ctx.p.z) < ctx.p.r + 120;
  for (const poi of WILD_POIS) {
    if (!near(poi.x, poi.z)) continue;
    const y = k.h(poi.x, poi.z);
    k.cyl(0.07, 0.09, 1.3, poi.x, y - 0.1, poi.z - 0.9, DARK, 8);
    k.round(1.2, 0.8, 0.12, poi.x, y + 1.05, poi.z - 0.9, 0x6b4a30);
    k.round(1.02, 0.62, 0.04, poi.x, y + 1.14, poi.z - 0.82, 0xe8e0c4);
    for (let i = 0; i < 3; i++) k.box(0.75 - i * 0.12, 0.05, 0.02, poi.x, y + 1.56 - i * 0.15, poi.z - 0.8, 0x3a3428);
    k.roof(1.4, 0.3, 0.5, poi.x, y + 1.85, poi.z - 0.9, ROOF_RED);
  }
  for (const c of WILD_CACHES) {
    if (!near(c.x, c.z)) continue;
    const y = k.h(c.x, c.z);
    k.round(0.8, 0.45, 0.55, c.x, y, c.z, 0x6a5030, 0.3);
    k.add(new THREE.CylinderGeometry(0.28, 0.28, 0.8, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), 0x7a5c38, c.x, y + 0.45, c.z, 0.3);
    for (const o of [-0.24, 0.24]) k.box(0.07, 0.5, 0.58, c.x + o, y + 0.01, c.z - o * 0.3, 0x2c3032, 0.3);
    k.glow(0.12, 0.12, 0.05, c.x + 0.1, y + 0.28, c.z + 0.29, 0xfff2b0, 0.3);
  }
}
