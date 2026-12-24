/**
 * hillShops.ts — sklepy GS na wzgórzach: pawilon z witryną, taras widokowy, tablica zleceń
 * i atrakcje z epoki (tor kapslowy, skup butelek, salon gier w barakowozie, kino objazdowe,
 * autobus „ogórek”, saturator, beczka z kwasem). Jedno miejsce to jedna siatka i kilka szyldów.
 */

import * as THREE from 'three';
import type { CollisionWorld } from './Collision';
import { HILL_LAYOUT, HILL_SHOPS, type HillShop } from '../data/hillShops';
import { CAPS_STAGES } from '../data/capsStages';
import { drawReel } from './filmReel';
import { applyAtmosphere } from './Shaders';
import { barrel, crate, path, poles, Spot } from './placeProps';
import { Skin, weatherMaterial } from './weathering';
import { Kit, textPlane } from './wildKit';

const WOOD = 0x6b4a30, PLANK = 0x8a6a48, IRON = 0x3c4144, CONCRETE = 0x8f8a7e, CREAM = 0xe8e0c8;
const GOODS = [0xc0463a, 0xd9a83b, 0x2f6b8c, 0xe8e0c8, 0x5a7a3c, 0x8a4a7a, 0xd0702e];

type Put = (lines: string[], lx: number, up: number, lz: number, w: number, h: number, bg: string, fg: string, turn?: number) => void;

/** Pawilon: ściany z witryną, towar na półkach, płaski dach z okapem i neonowym szyldem. */
function pavilion(p: Spot, s: HillShop, sign: Put): void {
  const w = 15, d = 8.4, h = 3.5, cz = -1 - d / 2, f = -1;
  const k = p.k;
  k.as(Skin.Concrete, () => {
    p.box(w + 1.6, 0.34, d + 2.6, 0, -0.26, cz + 0.6, CONCRETE);
    p.box(3.4, 0.05, 1.6, 0, 0.08, f + 0.4, 0xa39d90);
  });
  k.as(Skin.Plaster, () => {
    p.box(w, h, 0.3, 0, 0, f - d + 0.15, s.wall);
    for (const e of [-1, 1]) p.box(0.3, h, d - 0.3, e * (w / 2 - 0.15), 0, cz + 0.15, s.wall);
    // front: filary, podokiennik i nadproże, między nimi szkło
    for (const x of [-7.3, -2.2, 2.2, 7.3]) p.box(0.4, h, 0.34, x, 0, f - 0.16, s.wall);
    for (const e of [-1, 1]) p.box(4.8, 0.62, 0.3, e * 4.75, 0, f - 0.15, s.wall);
    p.box(w, 0.72, 0.3, 0, h - 0.72, f - 0.15, s.wall);
  });
  // pas mozaiki pod witryną
  for (const e of [-1, 1]) for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) {
    p.box(0.27, 0.2, 0.03, e * 4.75 - 2.25 + i * 0.3, 0.12 + j * 0.23, f + 0.01, [s.trim, CREAM, 0x7d8a8c, s.trim][(i * 3 + j * 5 + (i >> 2)) % 4]);
  }
  // wnętrze za szybą: jasna ściana, półki i towar
  p.box(w - 0.7, 0.06, 3, 0, 0.1, f - 1.9, 0x8d8272);
  k.glow(w - 0.8, 2.6, 0.06, ...world(p, 0, 0.16, f - 3.2), 0xb59a68, p.ry);
  p.box(w - 0.8, 0.1, 3, 0, 2.78, f - 1.8, 0x9a8f7a);
  for (const e of [-1, 1]) {
    for (const y of [0.75, 1.35, 1.95]) p.box(4.5, 0.05, 0.4, e * 4.6, y, f - 2.9, WOOD);
    for (let i = 0; i < 33; i++) {
      const row = Math.floor(i / 11), tall = (i * 7 + row) % 3;
      p.box(0.2 + (tall === 2 ? 0.08 : 0), 0.2 + tall * 0.09, 0.2, e * 4.6 - 2.1 + (i % 11) * 0.42, 0.8 + row * 0.6, f - 2.86, GOODS[(i * 5 + row * 2 + (e > 0 ? 3 : 0)) % GOODS.length]);
    }
    // piramida puszek na wystawie i ramy okien
    for (let r = 0; r < 4; r++) for (let i = 0; i < 4 - r; i++) p.cyl(0.11, 0.11, 0.24, e * 5.7 - 0.36 + i * 0.25 + r * 0.125, 0.62 + r * 0.24, f - 0.6, r % 2 ? 0xc0463a : 0xd9d2bd, 9);
    for (const x of [2.45, 4, 5.55, 7.05]) p.box(0.07, 2.18, 0.08, e * x, 0.62, f - 0.1, 0x5c6668);
    p.box(4.7, 0.07, 0.08, e * 4.75, 2.05, f - 0.1, 0x5c6668);
    p.box(4.9, 0.06, 0.3, e * 4.75, 0.6, f + 0.02, 0xb7b0a0);
  }
  // lada z wagą
  k.as(Skin.Plank, () => p.box(3.6, 0.95, 0.6, 0, 0.1, f - 2.4, PLANK));
  p.box(0.4, 0.28, 0.3, 0.9, 1.05, f - 2.4, 0xb03a30);
  p.geo(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 14).rotateX(Math.PI / 2), 0xe8e2d0, 0.9, 1.5, f - 2.34);
  // drzwi: jedno skrzydło otwarte, w progu kotara z koralików
  for (const x of [-1.95, 1.95]) p.box(0.14, 2.7, 0.2, x, 0.1, f - 0.1, 0x5c6668);
  for (const e of [-1, 1]) {
    k.as(Skin.Plank, () => p.box(0.95, 2.6, 0.07, e * 1.42, 0.12, f - 0.1, s.trim));
    p.box(0.6, 1.1, 0.09, e * 1.42, 1.3, f - 0.1, 0x33424a);
  }
  for (let i = 0; i < 11; i++) p.box(0.05, 1.9, 0.03, -0.75 + i * 0.15, 0.78, f - 0.14, GOODS[i % 5]);
  p.box(3.8, 0.1, 0.14, 0, 2.72, f - 0.1, 0x5c6668);
  // dach: płyta z okapem, attyka i papa, daszek nad wejściem na dwóch rurach
  k.as(Skin.Concrete, () => p.box(w + 1.4, 0.24, d + 2, 0, h, cz + 0.5, 0xb9b3a5));
  p.box(w + 1.5, 0.3, 0.12, 0, h + 0.02, f + 1.44, s.trim);
  p.box(w + 1, 0.06, d + 1.6, 0, h + 0.24, cz + 0.5, 0x4a4844);
  for (const x of [-6.8, 6.8]) {
    p.beam(x, 0, f + 1.2, x, h, f + 1.2, 0.06, 0x5c6668, 8);
    p.k.round_block(...p.at(x, f + 1.2), 0.12);
  }
  sign([s.sign], 0, h + 0.86, f + 1.34, 8.6, 1.05, '#f2ead2', `#${s.trim.toString(16).padStart(6, '0')}`);
  p.box(8.8, 1.2, 0.1, 0, h + 0.28, f + 1.26, 0x5c6668);
  for (const x of [-3.6, 3.6]) p.beam(x, h + 0.3, f + 1.2, x, h + 1.3, f + 0.2, 0.04, IRON, 5);
  sign(['TOWAR JEST', 'proszę nie pytać skąd'], 4.75, 1.72, f + 0.02, 1.5, 0.6, '#fff8e0', '#7a2018');
  sign(['OTWARTE', '6–18'], 1.42, 1.85, f - 0.04, 0.5, 0.5, '#e8e2d0', '#24354a');
  // kominek, wentylatory, antena
  k.as(Skin.Brick, () => p.box(0.7, 1.3, 0.7, 4.6, h + 0.2, cz - 1.5, 0x8a5040));
  for (const x of [-4.5, -2.6]) {
    p.box(0.8, 0.5, 0.8, x, h + 0.28, cz - 1, 0x8f9796);
    p.cyl(0.5, 0.5, 0.08, x, h + 0.82, cz - 1, 0x6a7270, 14);
  }
  p.beam(6.6, h, cz - 2, 6.6, h + 3.4, cz - 2, 0.035, IRON, 5);
  for (let i = 0; i < 4; i++) p.box(1.1 - i * 0.16, 0.03, 0.03, 6.6, h + 2.4 + i * 0.28, cz - 2, 0x9aa09f);
  // zaplecze: drzwi towarowe, liczniki, rynna
  p.box(1.3, 2.2, 0.08, -4, 0.05, f - d - 0.04, 0x55504a);
  p.box(0.7, 0.9, 0.2, -2.4, 1, f - d - 0.1, 0x8f9796);
  p.beam(w / 2 + 0.06, 0, f - d + 0.3, w / 2 + 0.06, h, f - d + 0.3, 0.06, 0x565b5c, 6);
  p.solid(w / 2 + 0.05, d / 2, 0, cz);
}

const world = (p: Spot, lx: number, up: number, lz: number): [number, number, number] => {
  const [x, z] = p.at(lx, lz);
  return [x, p.y + up, z];
};

/** Podwórko: wylewka, dojazd, tablica zleceń, taras z lunetą, ławki, lampy i skrzynki. */
function yard(k: Kit, p: Spot, s: HillShop, sign: Put): void {
  k.as(Skin.Concrete, () => {
    // osobne płyty z fugą
    for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) p.box(3.7, 0.12, 3.7, -13.1 + i * 3.75, -0.07, 3.4 + j * 3.75, (i * 5 + j * 3) % 4 ? 0x8d887c : 0x9a9486);
  });
  const lane = (lx: number, l0: number): void => path(k, [p.at(lx, l0), p.at(lx, (l0 + s.road) / 2), p.at(lx, s.road - 5)], 6.5, 0xa89c80);
  if (s.end) path(k, [p.at(0, 12.4), p.at(0, 20), p.at(0, s.road + 3)], 7, 0xa89c80);
  else for (const lx of s.lanes) lane(lx, 12.4);
  // tablica zleceń z daszkiem i kartkami
  const [bx, bz] = HILL_LAYOUT.board;
  for (const e of [-1, 1]) p.beam(bx + e * 1.25, 0, bz - 1, bx + e * 1.25, 2.5, bz - 1, 0.07, WOOD, 8);
  k.as(Skin.Plank, () => p.box(2.7, 1.5, 0.08, bx, 0.85, bz - 1, PLANK));
  const [rx, ry, rz] = world(p, bx, 2.42, bz - 1);
  k.roof(3.1, 0.45, 0.9, rx, ry, rz, s.trim, p.ry);
  sign(['ZLECENIA'], bx, 2.17, bz - 0.95, 2.4, 0.32, '#2f4a2c', '#f1ead2');
  for (let i = 0; i < 9; i++) p.box(0.42, 0.52, 0.02, bx - 1 + (i % 5) * 0.5 + (i > 4 ? 0.2 : 0), i < 5 ? 1.42 : 0.92, bz - 0.95, [0xf1ead2, 0xe6dcb8, 0xd8e0dc, 0xf0d8a0][i % 4], (i % 3 - 1) * 0.02);
  k.block(...p.at(bx, bz - 1), 1.35, 0.15, p.ry);
  // taras widokowy z barierką i lunetą
  const tx = 18.5, tz = -4.5;
  k.as(Skin.Plank, () => p.box(8, 0.14, 7, tx, -0.04, tz, PLANK));
  const rail = (ax: number, az: number, bx2: number, bz2: number): void => {
    const n = Math.round(Math.hypot(bx2 - ax, bz2 - az) / 1.6);
    for (let i = 0; i <= n; i++) {
      const x = ax + ((bx2 - ax) * i) / n, z = az + ((bz2 - az) * i) / n;
      p.beam(x, 0, z, x, 1.08, z, 0.045, 0xe8e2d0, 6);
    }
    for (const y of [0.4, 0.74, 1.08]) p.beam(ax, y, az, bx2, y, bz2, 0.03, y > 1 ? s.trim : 0xe8e2d0, 6);
    k.block(...p.at((ax + bx2) / 2, (az + bz2) / 2), Math.abs(bx2 - ax) / 2 + 0.06, Math.abs(bz2 - az) / 2 + 0.06, p.ry);
  };
  rail(tx - 4, tz - 3.5, tx + 4, tz - 3.5);
  rail(tx + 4, tz - 3.5, tx + 4, tz + 3.5);
  p.beam(tx + 2.6, 0, tz - 2.4, tx + 2.6, 1.15, tz - 2.4, 0.06, IRON, 8);
  p.box(0.3, 0.32, 0.34, tx + 2.6, 1.1, tz - 2.4, 0x3f5a48);
  p.beam(tx + 2.35, 1.42, tz - 2.15, tx + 3, 1.6, tz - 2.8, 0.1, 0x55706a, 10);
  k.round_block(...p.at(tx + 2.6, tz - 2.4), 0.25);
  sign(['PUNKT WIDOKOWY', 'luneta 5 zł'], tx - 0.4, 0.72, tz - 3.43, 1.7, 0.56, '#24354a', '#f1ead2');
  const seat = (lx: number, lz: number, turn: number): void => {
    const q = new Spot(k, ...p.at(lx, lz), p.ry + turn);
    k.as(Skin.Wood, () => {
      for (const z of [-0.16, 0.02, 0.2]) q.box(1.8, 0.05, 0.14, 0, 0.45, z, 0x8a5f38);
      for (const y of [0.66, 0.84]) q.box(1.8, 0.12, 0.04, 0, y, -0.29, 0x8a5f38);
    });
    for (const e of [-0.7, 0.7]) {
      q.box(0.08, 0.45, 0.5, e, 0, 0.02, CONCRETE);
      q.box(0.06, 0.96, 0.06, e, 0, -0.28, IRON);
    }
    q.solid(0.9, 0.3);
  };
  seat(tx - 1.6, tz - 1.6, Math.PI);
  seat(tx + 1.2, tz + 1.6, Math.PI);
  seat(-6.4, 1.1, 0);
  // kosz, stojak na rowery z ukrainą, skrzynki po oranżadzie, bańki na mleko, butle z gazem
  p.cyl(0.24, 0.2, 0.6, -5, 0.05, 1.1, 0x4a6a4a, 10);
  for (let i = 0; i < 5; i++) p.geo(new THREE.TorusGeometry(0.3, 0.025, 5, 12, Math.PI).rotateY(Math.PI / 2), 0x9aa09f, 3.2 + i * 0.5, 0.05, 1.3);
  bike(new Spot(k, ...p.at(4.4, 1.6), p.ry));
  for (const [i, j] of [[0, 0], [1, 0], [0, 1], [0, 2], [1, 1]] as const) bottleCrate(p, 9.1 + i * 0.52, j * 0.32, -2.2, i + j);
  for (const [x, z] of [[-8.3, -1.8], [-8.9, -2.3], [-8.4, -2.8]] as const) {
    p.cyl(0.17, 0.2, 0.5, x, 0, z, 0xa9b0ae, 12);
    p.cyl(0.11, 0.17, 0.14, x, 0.5, z, 0xa9b0ae, 12);
    p.cyl(0.13, 0.13, 0.06, x, 0.64, z, 0x8a9291, 12);
  }
  p.k.round_block(...p.at(-8.6, -2.3), 0.55);
  for (const x of [-6.6, -6, -5.4]) {
    p.cyl(0.2, 0.2, 0.62, x, 0, -10, 0x3f5a8a, 12);
    p.cyl(0.08, 0.16, 0.12, x, 0.62, -10, 0x3f5a8a, 10);
  }
  crate(k, ...p.at(5.4, -10.4), 0.9, p.ry + 0.2);
  crate(k, ...p.at(6.5, -10.6), 0.8, p.ry - 0.1);
  barrel(k, ...p.at(7.8, -10.3), 0x3f5a6a);
  // lampy i linia
  for (const lx of [-13, 13]) {
    p.beam(lx, 0, 13, lx, 5.4, 13, 0.08, 0x5c6668, 8);
    p.beam(lx, 5.4, 13, lx, 5.7, 11.8, 0.05, 0x5c6668, 6);
    k.glow(0.34, 0.14, 0.6, ...world(p, lx, 5.58, 11.6), 0xffdf9e, p.ry);
    p.k.round_block(...p.at(lx, 13), 0.16);
  }
  poles(k, [p.at(-26, -13), p.at(4, -13.5), p.at(36, -16)]);
  // okienko ze słodyczami
  const [sx] = HILL_LAYOUT.sweets;
  p.box(1.5, 0.06, 0.4, sx, 0.98, -0.85, 0xb7b0a0);
  for (let i = 0; i < 4; i++) {
    p.cyl(0.1, 0.1, 0.24, sx - 0.5 + i * 0.32, 1.04, -0.84, [0xd9a83b, 0xc0463a, 0x5a7a3c, 0xd06a9a][i], 12);
    p.cyl(0.07, 0.07, 0.05, sx - 0.5 + i * 0.32, 1.28, -0.84, 0xb9bfbd, 10);
  }
  sign(['GUMA BALONOWA', 'z historyjką · 40 zł'], sx, 1.72, -0.96, 1.6, 0.56, '#f0c23a', '#7a2018');
}

function bottleCrate(p: Spot, lx: number, up: number, lz: number, seed: number): void {
  const hex = seed % 2 ? 0xc0463a : 0xd9a83b;
  for (const e of [-1, 1]) {
    p.box(0.48, 0.26, 0.03, lx, up, lz + e * 0.17, hex);
    p.box(0.03, 0.26, 0.34, lx + e * 0.225, up, lz, hex);
  }
  p.box(0.46, 0.03, 0.34, lx, up, lz, hex);
  for (let i = 0; i < 8; i++) p.cyl(0.018, 0.04, 0.28, lx - 0.165 + (i % 4) * 0.11, up + 0.03, lz - 0.08 + (i >> 2) * 0.16, i % 3 ? 0x4a6a3c : 0x6b4424, 6);
}

function bike(p: Spot): void {
  for (const z of [-0.52, 0.52]) {
    p.geo(new THREE.TorusGeometry(0.33, 0.022, 6, 22).rotateY(Math.PI / 2), 0x17171a, 0, 0.35, z);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI;
      p.beam(0, 0.35 - Math.sin(a) * 0.31, z - Math.cos(a) * 0.31, 0, 0.35 + Math.sin(a) * 0.31, z + Math.cos(a) * 0.31, 0.005, 0x9aa09f, 3);
    }
  }
  const b = (az: number, ay: number, bz: number, by: number): void => p.beam(0, ay, az, 0, by, bz, 0.02, 0x2f5a3c, 6);
  b(-0.52, 0.35, -0.02, 0.3);
  b(-0.02, 0.3, -0.16, 0.84);
  b(-0.02, 0.3, 0.36, 0.78);
  b(-0.14, 0.76, 0.34, 0.84);
  b(-0.52, 0.35, -0.14, 0.76);
  b(0.52, 0.35, 0.34, 0.98);
  p.beam(-0.26, 1, 0.3, 0.26, 1, 0.3, 0.016, 0x9aa09f, 6);
  p.box(0.15, 0.06, 0.26, 0, 0.86, -0.18, 0x5a3a26);
  p.box(0.24, 0.02, 0.34, 0, 0.72, -0.56, 0x9aa09f);
  p.solid(0.15, 0.8);
}

/** Saturator: wózek na dwóch kołach z butlą CO₂, dwa syropy i szklanka na łańcuszku. */
function saturator(p: Spot, sign: (l: string[], up: number, lz: number, w: number, h: number, bg: string, fg: string) => void): void {
  p.box(1.7, 0.75, 0.8, 0, 0.35, 0, 0xdfe6e4);
  p.box(1.8, 0.06, 0.9, 0, 1.1, 0, 0xa9b0ae);
  p.box(1.72, 0.12, 0.82, 0, 0.62, 0, 0x2f6b8c);
  for (const x of [-0.94, 0.94]) p.wheel(0.32, 0.07, x, -0.1, 0xb9bfbd);
  p.beam(0, 0.4, 0.3, 0, 0, 0.42, 0.03, IRON, 6);
  for (const [x, hex] of [[-0.55, 0xb0303a], [-0.2, 0xd98a2a]] as const) {
    p.cyl(0.11, 0.11, 0.4, x, 1.16, -0.1, hex, 14);
    p.cyl(0.12, 0.12, 0.04, x, 1.56, -0.1, 0xb9bfbd, 14);
  }
  p.beam(0.3, 1.16, -0.1, 0.3, 1.6, -0.1, 0.035, 0xb9bfbd, 8);
  p.beam(0.3, 1.58, -0.12, 0.3, 1.54, 0.18, 0.025, 0xb9bfbd, 8);
  p.cyl(0.045, 0.035, 0.12, 0.3, 1.16, 0.18, 0xd8e6ea, 10);
  p.cyl(0.13, 0.13, 1.05, 1.25, 0, -0.2, 0x5a6a78, 12);
  p.cyl(0.05, 0.12, 0.14, 1.25, 1.05, -0.2, 0x5a6a78, 10);
  for (const x of [-0.78, 0.78]) p.beam(x, 1.1, -0.35, x, 2.25, -0.35, 0.025, 0xb9bfbd, 6);
  for (let i = 0; i < 6; i++) p.geo(new THREE.BoxGeometry(0.34, 0.03, 1.3).rotateX(0.16), i % 2 ? 0xe8e2d0 : 0xb0303a, -0.85 + i * 0.34, 2.24, 0);
  // syfony na blacie
  for (const x of [0.58, 0.72]) {
    p.cyl(0.05, 0.06, 0.24, x, 1.16, -0.2, 0x5a8a9a, 10);
    p.cyl(0.02, 0.05, 0.08, x, 1.4, -0.2, 0xb9bfbd, 8);
    p.box(0.02, 0.02, 0.1, x, 1.45, -0.15, 0xb9bfbd);
  }
  sign(['WODA Z SOKIEM'], 0.48, 0.42, 1.5, 0.24, '#f1ead2', '#b0303a');
  p.solid(1, 0.5);
}

/** Beczka z kwasem chlebowym na dwukołowym podwoziu. */
function kwas(p: Spot, sign: (l: string[], up: number, lz: number, w: number, h: number, bg: string, fg: string) => void): void {
  p.geo(new THREE.CylinderGeometry(0.78, 0.78, 2.6, 22).rotateZ(Math.PI / 2), 0xe0b02c, 0, 1.35, 0);
  for (const x of [-1.32, 1.32]) p.geo(new THREE.SphereGeometry(0.78, 18, 8).scale(0.24, 1, 1), 0xd2a224, x, 1.35, 0);
  for (const x of [-0.9, 0.9]) p.geo(new THREE.TorusGeometry(0.79, 0.03, 5, 22).rotateY(Math.PI / 2), 0xb58a1e, x, 1.35, 0);
  p.cyl(0.22, 0.22, 0.16, 0, 2.08, 0, 0xb9bfbd, 14);
  for (const z of [-0.72, 0.72]) {
    p.geo(new THREE.CylinderGeometry(0.33, 0.33, 0.16, 16).rotateX(Math.PI / 2), 0x17171a, 0.2, 0.33, z);
    p.geo(new THREE.CylinderGeometry(0.16, 0.16, 0.18, 12).rotateX(Math.PI / 2), 0xe8e2d0, 0.2, 0.33, z);
  }
  p.box(2.4, 0.12, 0.8, 0, 0.5, 0, IRON);
  p.beam(-1.2, 0.55, 0, -2.1, 0.45, 0, 0.05, IRON, 6);
  p.beam(-2, 0.45, 0, -2, 0, 0, 0.04, IRON, 6);
  p.box(0.9, 0.06, 0.4, 1, 0.92, 0.95, 0xb9bfbd);
  p.beam(1, 1.2, 0.74, 1, 1.14, 0.98, 0.03, 0xb58a3e, 6);
  for (const x of [0.75, 0.9, 1.2]) p.cyl(0.05, 0.045, 0.13, x, 0.98, 0.96, 0xc9d6d2, 10);
  p.cyl(0.18, 0.18, 0.44, 1.9, 0, 0.9, PLANK, 10);
  sign(['KWAS CHLEBOWY'], 1.42, 0.8, 1.9, 0.44, '#e0b02c', '#7a2018');
  p.solid(1.6, 0.85);
}

/** Tor do kapsli: kredowa trasa pierwszego etapu na wylewce, kapsle peletonu, podium ze skrzynek. */
function capsTrack(p: Spot, sign: (l: string[], lx: number, up: number, lz: number, w: number, h: number, bg: string, fg: string) => void): void {
  p.k.as(Skin.Concrete, () => p.box(9.6, 0.14, 6.6, 0, -0.06, 0, 0x7a766c));
  const st = CAPS_STAGES[0], sx = 8.8 / 720, sz = 5.9 / 480;
  const at = (i: number): [number, number] => [(st.path[i][0] - 360) * sx, (st.path[i][1] - 240) * sz];
  for (let i = 1; i < st.path.length; i++) {
    const [ax, az] = at(i - 1), [bx, bz] = at(i);
    const len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len, nz = (bx - ax) / len, o = (st.width / 2) * sx;
    for (const e of [-1, 1]) {
      const cut = i > 1 && i < st.path.length - 1 ? 0.02 : 0;
      p.beam(ax + nx * o * e + (bx - ax) * cut, 0.085, az + nz * o * e + (bz - az) * cut, bx + nx * o * e - (bx - ax) * cut, 0.085, bz + nz * o * e - (bz - az) * cut, 0.034, 0xefe9d8, 4);
    }
  }
  const flags = [0xe8e2d0, 0xc0302a, 0xd9a83b, 0x2f4f8a, 0x3f7a4a, 0x7a3a68];
  for (let i = 0; i < 6; i++) {
    const [x, z] = at(Math.min(3, i >> 1));
    p.cyl(0.075, 0.09, 0.035, x + (i % 2) * 0.24 - 0.1, 0.09, z + (i % 3) * 0.16 - 0.1, flags[i], 14);
  }
  for (const [x, up] of [[4.0, 0.5], [3.3, 0.34], [4.7, 0.22]] as const) p.k.as(Skin.Plank, () => p.box(0.68, up, 0.6, x, 0, -4.1, PLANK));
  p.solid(1.1, 0.35, 4, -4.1);
  // drewniana skrzynka z kredą i kapslami
  p.box(0.5, 0.2, 0.36, -4.3, 0.05, -3.7, WOOD);
  for (let i = 0; i < 6; i++) p.cyl(0.05, 0.06, 0.03, -4.5 + (i % 3) * 0.16, 0.24, -3.8 + (i >> 1) * 0.08, flags[(i * 2) % 6], 10);
  for (const x of [-1.5, 1.5]) p.beam(x, 0, -3.9, x, 2.5, -3.9, 0.05, 0xe8e2d0, 6);
  sign(['WYŚCIG POKOJU', 'kapsle · podwórko nr 1'], 0, 2.05, -3.85, 3.2, 0.9, '#2f6b8c', '#f1ead2');
  p.k.round_block(...p.at(-1.5, -3.9), 0.1);
  p.k.round_block(...p.at(1.5, -3.9), 0.1);
}

/** Skup butelek i makulatury: buda z ladą, ściana skrzynek, paki gazet i waga. */
function buyback(p: Spot, sign: (l: string[], lx: number, up: number, lz: number, w: number, h: number, bg: string, fg: string) => void): void {
  const k = p.k;
  k.as(Skin.Plank, () => {
    p.box(5.6, 2.6, 0.12, 0, 0, -4.4, 0x5f7a58);
    for (const e of [-1, 1]) p.box(0.12, 2.6, 3, e * 2.8, 0, -2.9, 0x5f7a58);
    p.box(5.4, 1, 0.5, 0, 0, -1.5, PLANK);
  });
  p.box(5.7, 0.07, 0.75, 0, 1, -1.5, 0x8f9796);
  p.box(5.6, 0.08, 2.9, 0, 0, -2.9, 0x5a5048);
  k.as(Skin.Tile, () => p.geo(new THREE.BoxGeometry(6.4, 0.1, 4.2).rotateX(0.1), 0x6a6660, 0, 2.75, -2.7));
  for (const e of [-1, 1]) p.beam(e * 2.75, 0, -1.3, e * 2.75, 2.85, -1.3, 0.06, 0x4a3524, 6);
  for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) if ((i * 3 + j) % 7 < 6 || j < 3) bottleCrate(p, -2.3 + i * 0.56, 0.1 + j * 0.3, -4.05, i + j);
  for (let i = 0; i < 6; i++) bottleCrate(p, 3.5 + (i % 2) * 0.55, Math.floor(i / 2) * 0.3, -1.6, i);
  // paki makulatury przewiązane sznurkiem
  for (let i = 0; i < 7; i++) {
    const x = -3.6 - (i % 3) * 0.75, z = -2.4 - Math.floor(i / 3) * 0.1, up = Math.floor(i / 3) * 0.42;
    p.box(0.62, 0.4, 0.46, x, up, z, i % 2 ? 0xc9c2ae : 0xb8b09a, (i % 3 - 1) * 0.12);
    p.box(0.64, 0.41, 0.03, x, up, z, 0x7a5a3c, (i % 3 - 1) * 0.12);
  }
  p.solid(1.2, 0.4, -4.3, -2.4);
  p.solid(0.6, 0.4, 3.8, -1.6);
  // waga szalkowa i kasa
  p.box(0.5, 0.12, 0.36, -1.5, 1.07, -1.5, 0x3f5a8a);
  p.geo(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 16).rotateX(Math.PI / 2), 0xe8e2d0, -1.5, 1.42, -1.5);
  p.box(0.42, 0.3, 0.36, 1.6, 1.07, -1.5, 0x6a7270);
  k.glow(0.16, 0.14, 0.16, ...world(p, 0, 2.5, -2.4), 0xffd9a0, p.ry);
  sign(['SKUP BUTELEK', 'I MAKULATURY'], 0, 2.78, -0.56, 4.6, 0.86, '#f1ead2', '#2f5a3c');
  sign(['SZKŁO 150 zł', 'bez korka i bez wody'], 0, 0.55, -1.23, 2, 0.62, '#fff8e0', '#24354a');
  p.solid(2.9, 1.6, 0, -2.9);
}

/** Salon gier w barakowozie: okna z poświatą, schodki, żarówki i automat pod daszkiem. */
function arcade(p: Spot, sign: (l: string[], lx: number, up: number, lz: number, w: number, h: number, bg: string, fg: string) => void): void {
  const k = p.k, z = -3;
  p.round(8.2, 2.5, 2.6, 0, 0.7, z, 0x2f6b7c, 0.18);
  p.box(8.3, 0.34, 2.68, 0, 1.2, z, CREAM);
  p.geo(new THREE.CylinderGeometry(1.42, 1.42, 8.3, 20, 1, false, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).scale(1, 0.26, 1).rotateX(0), 0xd8d2bd, 0, 3.16, z);
  for (const x of [-2.9, 2.9]) for (const e of [-1, 1]) {
    p.geo(new THREE.CylinderGeometry(0.4, 0.4, 0.2, 16).rotateX(Math.PI / 2), 0x17171a, x, 0.4, z + e * 1.15);
    p.geo(new THREE.CylinderGeometry(0.2, 0.2, 0.22, 12).rotateX(Math.PI / 2), 0xd8d2bd, x, 0.4, z + e * 1.15);
  }
  p.box(7.8, 0.14, 2.1, 0, 0.58, z, IRON);
  p.beam(4.1, 0.6, z, 5.7, 0.5, z, 0.06, IRON, 6);
  for (const x of [-3, -1.7, 2.9]) {
    p.box(1.06, 0.92, 0.06, x, 1.62, z + 1.31, 0xe8e2d0);
    k.glow(0.92, 0.78, 0.05, ...world(p, x, 1.69, z + 1.33), [0xffb35a, 0x9ad0d8, 0xe88ab0][x > 0 ? 2 : x < -2 ? 0 : 1], p.ry);
    p.box(0.04, 0.78, 0.04, x, 1.69, z + 1.37, 0xe8e2d0);
  }
  p.box(1.02, 2.05, 0.06, 0.5, 0.76, z + 1.31, 0x7a2018);
  p.box(0.6, 0.7, 0.05, 0.5, 1.85, z + 1.35, 0x33424a);
  for (let i = 0; i < 3; i++) p.box(1.3, 0.1, 0.34, 0.5, 0.14 + i * 0.2, z + 2.3 - i * 0.3, 0x8a6a48);
  // żarówki wzdłuż dachu
  for (let i = 0; i < 17; i++) k.glow(0.09, 0.09, 0.09, ...world(p, -3.9 + i * 0.49, 3.12, z + 1.42), i % 2 ? 0xffd86a : 0xff7a5a, p.ry);
  sign(['SALON GIER'], -1.6, 3.62, z + 1.1, 4.6, 0.82, '#1a1420', '#ffce4a');
  for (const x of [-3.4, 0.2]) p.beam(x, 3, z + 1, x, 4, z + 1, 0.04, IRON, 5);
  // automat pod markizą
  const a = new Spot(k, ...p.at(3.9, z + 2.4), p.ry);
  for (const [x, zz] of [[-0.3, -0.6], [0.3, -0.6], [-0.3, 0.6], [0.3, 0.6]] as const) a.beam(x, 0, zz, x, 0.8, zz, 0.035, 0xb9bfbd, 6);
  a.geo(new THREE.BoxGeometry(0.74, 0.34, 1.5).rotateX(0.07), 0xa82f28, 0, 0.95, 0);
  a.geo(new THREE.BoxGeometry(0.62, 0.02, 1.36).rotateX(0.07), 0x24506a, 0, 1.13, 0);
  for (const [x, zz, hex] of [[-0.14, -0.3, 0xffce4a], [0.16, -0.36, 0xe85a4a], [0, -0.08, 0x9ad0d8]] as const) a.cyl(0.06, 0.06, 0.08, x, 1.14, zz, hex, 12);
  a.box(0.8, 0.72, 0.2, 0, 1.1, -0.78, 0xa82f28);
  k.glow(0.68, 0.56, 0.03, ...world(a, 0, 1.18, -0.67), 0xffc062, a.ry);
  a.solid(0.42, 0.85);
  for (const x of [-1, 1]) a.beam(x, 0, 1.4, x, 2.5, 1.4, 0.04, 0xb9bfbd, 6);
  for (let i = 0; i < 6; i++) a.geo(new THREE.BoxGeometry(0.38, 0.03, 2.7).rotateX(0.14), i % 2 ? 0xe8e2d0 : 0x2f6b7c, -0.95 + i * 0.38, 2.66, 0.1);
  p.solid(4.15, 1.35, 0, z);
}

/** Autobus „ogórek”: obłe pudło, kremowa góra, czerwony dół, bagażnik i drabinka. */
function ogorek(p: Spot): void {
  const k = p.k, L = 8.6, W = 2.5;
  const hull = (y0: number, y1: number, hex: number, inset: number): void => {
    const s = new THREE.Shape();
    const r = 1.25, a = L / 2 - inset, b = W / 2 - inset * 0.4;
    s.moveTo(-a + r, -b);
    s.lineTo(a - r, -b);
    s.quadraticCurveTo(a, -b, a, 0);
    s.quadraticCurveTo(a, b, a - r, b);
    s.lineTo(-a + r, b);
    s.quadraticCurveTo(-a, b, -a, 0);
    s.quadraticCurveTo(-a, -b, -a + r, -b);
    const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: 8 });
    p.geo(g.rotateX(-Math.PI / 2), hex, 0, y0, 0, 0);
  };
  hull(0.45, 1.35, 0xa8302a, 0);
  hull(1.35, 1.43, 0xd8d2bd, -0.03);
  hull(1.43, 2.35, 0x2a3840, 0.07);
  hull(2.35, 2.62, CREAM, 0);
  hull(2.62, 2.8, CREAM, 0.22);
  hull(2.8, 2.9, CREAM, 0.6);
  for (let i = 0; i < 8; i++) for (const e of [-1, 1]) p.box(0.1, 0.94, 0.06, -3 + i * 0.86, 1.42, e * (W / 2 - 0.03), CREAM);
  for (const e of [-1, 1]) for (const z of [-0.95, 0, 0.95]) p.box(0.06, 0.94, 0.07, e * (L / 2 - 0.12 - Math.abs(z) * 0.22), 1.42, z, CREAM);
  for (const x of [-2.4, 2.5]) for (const e of [-1, 1]) {
    p.geo(new THREE.CylinderGeometry(0.56, 0.56, 0.1, 18, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2), 0x5a1a16, x, 0.5, e * (W / 2 - 0.02));
    p.geo(new THREE.CylinderGeometry(0.46, 0.46, 0.28, 18).rotateX(Math.PI / 2), 0x17171a, x, 0.46, e * (W / 2 - 0.12));
    p.geo(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 12).rotateX(Math.PI / 2), 0xd8d2bd, x, 0.46, e * (W / 2 - 0.12));
  }
  // drzwi od strony sklepu, chłodnica, reflektory, zderzaki, tablica kierunkowa
  for (const x of [3.2, -0.6]) {
    p.box(0.9, 1.85, 0.05, x, 0.55, W / 2 + 0.01, 0xc0bba8);
    for (const e of [-0.21, 0.21]) p.box(0.34, 1.2, 0.06, x + e, 1.05, W / 2 + 0.02, 0x2a3840);
  }
  for (const e of [-1, 1]) {
    p.geo(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 14).rotateZ(Math.PI / 2), 0xe8e6da, L / 2 - 0.1, 0.92, e * 0.72);
    p.geo(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 14).rotateZ(Math.PI / 2), 0xb9bfbd, L / 2 - 0.13, 0.92, e * 0.72);
    p.box(0.08, 0.14, 0.2, -L / 2 + 0.08, 0.85, e * 0.72, 0xd0302a);
    p.beam(e * (L / 2 + 0.06), 0.5, -0.85, e * (L / 2 + 0.06), 0.5, 0.85, 0.06, 0xb9bfbd, 8);
  }
  for (let i = 0; i < 5; i++) p.box(0.05, 0.03, 0.8, L / 2 - 0.0, 0.66 + i * 0.09, 0, 0xb9bfbd);
  k.glow(0.05, 0.2, 1.1, ...world(p, L / 2 - 0.13, 2.38, 0), 0xe8d49a, p.ry);
  for (const e of [-0.8, 0.8]) p.beam(-3.4, 3.05, e, 0.4, 3.05, e, 0.025, 0xb9bfbd, 5);
  for (let i = 0; i < 5; i++) p.beam(-3.4 + i * 0.95, 3.05, -0.8, -3.4 + i * 0.95, 3.05, 0.8, 0.018, 0xb9bfbd, 5);
  for (const [x, z, w, hex] of [[-2.8, 0.1, 0.9, 0x6b4a30], [-1.7, -0.2, 0.7, 0x4a5a3c], [-0.8, 0.2, 0.8, 0x8a3a30]] as const) p.box(w, 0.34, 0.6, x, 3.06, z, hex, 0.2);
  p.solid(L / 2, W / 2);
}

/** Kino objazdowe: ekran na stelażu, ławki, kabina z projektorem i kolumny. */
function cinema(p: Spot, sign: (l: string[], lx: number, up: number, lz: number, w: number, h: number, bg: string, fg: string) => void): void {
  const k = p.k, z = -8;
  for (const x of [-3.4, 3.4]) {
    p.beam(x, 0, z, x, 5.1, z, 0.09, IRON, 8);
    p.beam(x, 3.6, z, x, 0, z - 2, 0.05, IRON, 6);
    p.box(0.7, 1.1, 0.5, x * 1.28, 0, z + 0.3, 0x2a2622);
    for (const y of [0.3, 0.76]) p.geo(new THREE.CylinderGeometry(0.19, 0.19, 0.04, 14).rotateX(Math.PI / 2), 0x5a5650, x * 1.28, y, z + 0.56);
    p.solid(0.4, 0.3, x * 1.28, z + 0.3);
  }
  p.beam(-3.4, 5.1, z, 3.4, 5.1, z, 0.07, IRON, 8);
  p.beam(-3.4, 1.15, z, 3.4, 1.15, z, 0.07, IRON, 8);
  p.box(6.6, 3.8, 0.05, 0, 1.24, z - 0.04, 0x17150f);
  p.solid(3.5, 0.2, 0, z);
  for (let r = 0; r < 3; r++) for (const e of [-1, 1]) {
    k.as(Skin.Wood, () => p.box(2.6, 0.06, 0.32, e * 1.7, 0.42, -3.8 + r * 1.5, PLANK));
    for (const x of [-1, 1]) p.box(0.1, 0.42, 0.3, e * 1.7 + x, 0, -3.8 + r * 1.5, WOOD);
    p.solid(1.3, 0.17, e * 1.7, -3.8 + r * 1.5);
  }
  // projektor na stoliku pod parasolem, szpule
  p.box(0.9, 0.05, 0.7, 0, 0.95, 1.8, PLANK);
  for (const x of [-0.38, 0.38]) for (const e of [-0.28, 0.28]) p.beam(x, 0, 1.8 + e, x, 0.95, 1.8 + e, 0.025, IRON, 5);
  p.box(0.3, 0.42, 0.5, 0, 1, 1.8, 0x55706a);
  p.geo(new THREE.CylinderGeometry(0.07, 0.09, 0.24, 12).rotateX(Math.PI / 2), 0x2a2622, 0, 1.24, 1.45);
  k.glow(0.1, 0.1, 0.02, ...world(p, 0, 1.19, 1.32), 0xfff2c8, p.ry);
  for (const [y, zz] of [[1.62, 1.6], [1.58, 2.06]] as const) p.geo(new THREE.TorusGeometry(0.19, 0.03, 6, 20).rotateY(Math.PI / 2), 0xb9bfbd, 0, y, zz);
  p.solid(0.5, 0.4, 0, 1.8);
  for (const x of [-3.6, 3.6]) p.beam(x, 0, 2.6, x, 4, 2.6, 0.05, 0xe8e2d0, 6);
  sign(['KINO OBJAZDOWE', 'dziś: Kropek i Solniczka'], 0, 3.5, 2.62, 4.6, 0.9, '#7a2018', '#f6e6b8');
  p.box(7.3, 0.05, 0.05, 0, 3.98, 2.6, 0xe8e2d0);
  for (let i = 0; i < 15; i++) k.glow(0.08, 0.08, 0.08, ...world(p, -3.5 + i * 0.5, 4.02, 2.6), i % 2 ? 0xffd86a : 0xff8a6a, p.ry);
}

export function buildHillShops(collision: CollisionWorld): { group: THREE.Group; update(t: number, px: number, pz: number): void } {
  const group = new THREE.Group();
  group.name = 'sklepy-gs';
  const std = (extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial => applyAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, ...extra }));
  const solid = weatherMaterial(std());
  const glow = applyAtmosphere(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const water = std();
  const places: Array<{ s: HillShop; g: THREE.Group; signs: THREE.Group }> = [];
  let film: { g2: CanvasRenderingContext2D; tex: THREE.CanvasTexture; x: number; z: number } | null = null;
  let frame = -1;

  const build = (s: HillShop): { g: THREE.Group; signs: THREE.Group } => {
    const k = new Kit(collision, []);
    const root = new THREE.Group();
    const signs = new THREE.Group();
    root.name = s.id;
    const p = new Spot(k, s.x, s.z, s.ry);
    const plate = (at: Spot): ((l: string[], lx: number, up: number, lz: number, w: number, h: number, bg: string, fg: string, turn?: number) => void) =>
      (lines, lx, up, lz, w, h, bg, fg, turn = 0) => {
        const t = textPlane(lines, w, h, bg, fg);
        t.mat.dispose();
        const m = new THREE.Mesh(t.geo, applyAtmosphere(new THREE.MeshStandardMaterial({ map: t.tex, roughness: 0.8, emissive: 0xffffff, emissiveMap: t.tex, emissiveIntensity: 0.16 })));
        m.position.set(...world(at, lx, up, lz));
        m.rotation.y = at.ry + turn;
        m.updateMatrix();
        m.matrixAutoUpdate = false;
        signs.add(m);
      };
    const main = plate(p);
    pavilion(p, s, main);
    yard(k, p, s, main);
    if (s.drink) {
      const [lx, lz] = HILL_LAYOUT.drink;
      const q = new Spot(k, ...p.at(lx, lz - 1.3), s.ry);
      const put = plate(q);
      const small = (l: string[], up: number, z: number, w: number, h: number, bg: string, fg: string): void => put(l, 0, up, z, w, h, bg, fg);
      if (s.drink === 'saturator') saturator(q, small);
      else kwas(q, small);
    }
    const [ax, az] = HILL_LAYOUT.play;
    const q = new Spot(k, ...p.at(ax - 2, az), s.ry);
    if (s.play === 'kapsle') capsTrack(q, plate(q));
    else if (s.play === 'skup') buyback(q, plate(q));
    else if (s.play === 'salon') {
      arcade(q, plate(q));
      const bus = new Spot(k, ...p.at(17.5, 9.5), s.ry);
      ogorek(bus);
      const stop = plate(p);
      p.beam(11.6, 0, 13.2, 11.6, 2.7, 13.2, 0.045, 0xe8e2d0, 8);
      k.round_block(...p.at(11.6, 13.2), 0.1);
      stop(['PKS', 'kurs wg uznania', 'kierowcy'], 11.6, 2.3, 13.26, 0.8, 0.8, '#f0c23a', '#24354a');
    } else {
      cinema(q, plate(q));
      const c = document.createElement('canvas');
      c.width = 384;
      c.height = 216;
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.6), applyAtmosphere(new THREE.MeshBasicMaterial({ map: tex, color: 0xd8d4c8 })));
      m.position.set(...world(q, 0, 3.14, -7.96));
      m.rotation.y = s.ry;
      m.updateMatrix();
      m.matrixAutoUpdate = false;
      signs.add(m);
      film = { g2: c.getContext('2d')!, tex, x: m.position.x, z: m.position.z };
      drawReel(film.g2, 384, 216, 4);
    }
    root.add(k.finish({ solid, glow, water }), signs);
    group.add(root);
    return { g: root, signs };
  };
  for (const s of HILL_SHOPS) places.push({ s, ...build(s) });

  return {
    group,
    update(t, px, pz) {
      for (const p of places) {
        const d = Math.hypot(px - p.s.x, pz - p.s.z);
        p.g.visible = d < 1600;
        p.signs.visible = d < 320;
      }
      if (!film || Math.hypot(px - film.x, pz - film.z) > 110) return;
      const n = Math.floor(t * 12);
      if (n === frame) return;
      frame = n;
      drawReel(film.g2, 384, 216, t);
      film.tex.needsUpdate = true;
    },
  };
}
