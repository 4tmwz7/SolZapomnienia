/**
 * villageSpots.ts — osiem miejsc, dla których warto zjechać do wsi: targ, remiza, staw z sygnaturką,
 * karczma, boisko, choinka, warzelnia i odpust pod wiatrakiem. Układ ulic i ludzi jest w `data/villages.ts`.
 * Jedna wieś to jedna siatka i kilka szyldów; rzeczy zależne od fabuły stoją w grupach `before` / `after`.
 */

import { treadRect } from './footprints';
import * as THREE from 'three';
import type { CollisionWorld } from './Collision';
import { BAUBLES, villageById, villageFlag, VILLAGES, type VillageId, type VillagePlan } from '../data/villages';
import { applyAtmosphere } from './Shaders';
import { getTerrainHeight } from './Terrain';
import { barrel, beehive, crate, hayCart, path, picnic, rowboat, Spot, trailer } from './placeProps';
import { Skin, weatherMaterial } from './weathering';
import { blob, Kit, textPlane } from './wildKit';

/** Stan fabuły widoczny w terenie; ustawia go VillageController. */
export const villageScene: { flags: Record<string, boolean>; baubles: number } = { flags: {}, baubles: 0 };

const WOOD = 0x6b4a30, PLANK = 0x8a6a48, DARK = 0x4a3524, IRON = 0x3c4144, STONE = 0x9a968a, CREAM = 0xe8e0c8;
const FAIR = [0xc0463a, 0xe0b02c, 0x2f6b8c, 0x5a7a3c, 0xd0702e, 0x8a4a7a];
type Put = (lines: string[], lx: number, up: number, lz: number, w: number, h: number, bg: string, fg: string, turn?: number) => void;
interface Scene { p: Spot; sign: Put; before: Spot; after: Spot; beforeSign: Put; afterSign: Put; root: THREE.Group; spin: Array<{ o: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }>; mats: Mats }
interface Mats { solid: THREE.Material; glow: THREE.Material; water: THREE.Material }

const world = (p: Spot, lx: number, up: number, lz: number): [number, number, number] => {
  const [x, z] = p.at(lx, lz);
  return [x, p.y + up, z];
};
const glow = (p: Spot, w: number, h: number, d: number, lx: number, up: number, lz: number, hex: number): void => p.k.glow(w, h, d, ...world(p, lx, up, lz), hex, p.ry);
/** Nowy układ wewnątrz wsi, obrócony o `turn`. */
const sub = (p: Spot, lx: number, lz: number, turn = 0): Spot => new Spot(p.k, ...p.at(lx, lz), p.ry + turn);

/** Girlanda żarówek zwisająca między dwoma punktami. */
function garland(p: Spot, ax: number, ay: number, az: number, bx: number, by: number, bz: number, sag = 0.7, step = 0.7, colors: readonly number[] = [0xffd86a, 0xff8a6a, 0x9ad0ff, 0xb8f08a]): void {
  const n = Math.max(2, Math.round(Math.hypot(bx - ax, bz - az) / step));
  let last: [number, number, number] = [ax, ay, az];
  for (let i = 1; i <= n; i++) {
    const t = i / n, next: [number, number, number] = [ax + (bx - ax) * t, ay + (by - ay) * t - Math.sin(Math.PI * t) * sag, az + (bz - az) * t];
    p.beam(...last, ...next, 0.012, 0x26282a, 3);
    if (i < n) glow(p, 0.1, 0.12, 0.1, next[0], next[1] - 0.12, next[2], colors[i % colors.length]);
    last = next;
  }
}

/** Pasiasty daszek straganu lub budy. */
function stripes(p: Spot, w: number, d: number, up: number, lz: number, a: number, b = 0xf1ead2, tilt = 0.2): void {
  const n = Math.max(4, Math.round(w / 0.4));
  for (let i = 0; i < n; i++) p.geo(new THREE.BoxGeometry(w / n, 0.04, d).rotateX(tilt), i % 2 ? a : b, -w / 2 + (i + 0.5) * (w / n), up, lz);
  for (let i = 0; i < n; i++) p.box(w / n, 0.22, 0.03, -w / 2 + (i + 0.5) * (w / n), up - (d / 2) * Math.sin(tilt) - 0.2, lz + (d / 2) * Math.cos(tilt), i % 2 ? a : b);
}

/** Stragan frontem do lokalnego +z; `goods` układa towar na ladzie. */
function stall(p: Spot, hex: number, goods: (p: Spot) => void, w = 2.6): void {
  p.k.as(Skin.Plank, () => {
    p.box(w, 0.8, 0.06, 0, 0, 0.45, PLANK);
    p.box(w, 0.06, 1, 0, 0.8, 0, WOOD);
  });
  for (const x of [-w / 2 + 0.06, w / 2 - 0.06]) for (const [z, h] of [[-0.5, 2.5], [0.6, 2.2]] as const) p.beam(x, 0, z, x, h, z, 0.035, DARK, 6);
  stripes(p, w + 0.3, 1.8, 2.36, 0.12, hex);
  goods(p);
  p.solid(w / 2, 0.55);
}
const heaps = (hexes: readonly number[]) => (p: Spot): void => {
  for (let i = 0; i < 4; i++) {
    const x = -0.95 + i * 0.63;
    p.box(0.55, 0.14, 0.7, x, 0.86, 0, WOOD);
    for (let j = 0; j < 9; j++) p.geo(new THREE.IcosahedronGeometry(0.09, 1), hexes[(i + (j >> 2)) % hexes.length], x - 0.16 + (j % 3) * 0.16, 1.03 + (j === 4 ? 0.09 : 0), -0.2 + Math.floor(j / 3) * 0.2);
  }
};

/** Zdeptany prostokąt: pod posadzką i deskami nie rośnie trawa. */
const bare = (p: Spot, lx: number, lz: number, w: number, d: number): void => treadRect(...p.at(lx, lz), w / 2, d / 2, p.ry);

/** Drewniana ława. */
function form(p: Spot, lx: number, lz: number, w = 2, turn = 0): void {
  const q = sub(p, lx, lz, turn);
  q.box(w, 0.07, 0.34, 0, 0.42, 0, PLANK);
  for (const e of [-1, 1]) q.box(0.08, 0.42, 0.3, e * (w / 2 - 0.2), 0, 0, DARK);
  q.solid(w / 2, 0.18);
}

// ── Kamionka: rynek z targiem i zakład kamieniarski ──
function kamionka(s: Scene): void {
  const { p, sign } = s, k = p.k;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    p.box(0.8, 0.17, 0.5, 11 + Math.cos(a) * 3.1, 0.02, -7 + Math.sin(a) * 3.1, i % 2 ? 0x5a564e : 0xb8b09c, -a);
  }
  // słup graniczny z kulą: stąd liczy się kilometry
  p.cyl(1.4, 1.6, 0.4, 11, 0.1, -7, STONE, 8);
  p.cyl(0.9, 1.1, 0.35, 11, 0.5, -7, STONE, 8);
  k.as(Skin.Rock, () => p.cyl(0.36, 0.52, 3.6, 11, 0.8, -7, 0xa8a294, 8));
  p.geo(new THREE.SphereGeometry(0.42, 16, 10), 0xb58a3e, 11, 4.75, -7);
  sign(['KAMIONKA', 'prawo targu 1458', 'targ: do odwołania'], 11, 2.5, -6.44, 0.8, 0.9, '#d9d2bd', '#3a342a');
  p.k.round_block(...p.at(11, -7), 1.6);

  // Zenobia: czajniki, garnki, skrzynka z literami
  const z = sub(p, -6, 2.7);
  stall(z, 0xc0463a, (q) => {
    for (let i = 0; i < 5; i++) {
      const x = -1.1 + i * 0.42, hex = [0x2f6b8c, 0xc0463a, 0xe8e0c8, 0x5a7a3c, 0xe0b02c][i];
      q.cyl(0.12, 0.15, 0.2, x, 0.86, -0.2, hex, 12);
      q.cyl(0.03, 0.1, 0.06, x, 1.06, -0.2, hex, 10);
      q.beam(x + 0.12, 0.95, -0.2, x + 0.22, 1.05, -0.2, 0.02, hex, 5);
      q.geo(new THREE.TorusGeometry(0.1, 0.012, 5, 14, Math.PI), IRON, x, 1.08, -0.2);
    }
    q.box(0.62, 0.12, 0.42, 0.95, 0.86, 0.12, DARK);
    for (let i = 0; i < 12; i++) q.box(0.05, 0.02, 0.08, 0.72 + (i % 6) * 0.09, 0.98, 0.02 + (i > 5 ? 0.16 : 0), 0xc9a24a, i);
    for (let i = 0; i < 5; i++) q.cyl(0.16 - i * 0.01, 0.13, 0.12, -1.1 + i * 0.34, 1.62 + (i % 2) * 0.05, 0.62, [0x9aa09f, 0xc9a24a][i % 2], 12);
  });
  sign(['U ZENOBII', 'nowe i jeszcze lepsze'], -6, 2.62, 3.72, 2.4, 0.5, '#f0c23a', '#7a2018');
  const row: ReadonlyArray<readonly [number, number, number, number, readonly number[]]> = [
    [-15, 7, 0, 0x2f6b8c, [0xc0463a, 0xd9a83b]], [-15, -7, 0, 0x5a7a3c, [0x7a9a58, 0xb06a3a]], [3, 8, 0, 0xe0b02c, [0xb8433c, 0x7a3a5a]],
    [-4, -10, Math.PI, 0xc0463a, [0xe8e0c8, 0xd9c48a]], [19, -10, Math.PI, 0x8a4a7a, [0xd0702e, 0xe0b02c]], [21, 4, -Math.PI / 2, 0x2f6b8c, [0x6a4a3a, 0xc9a24a]],
  ];
  for (const [x, lz, turn, hex, goods] of row) stall(sub(p, x, lz, turn), hex, heaps(goods));
  for (const [ax, az, bx, bz] of [[-24, -15, 11, -7], [11, -7, 24, -15], [-24, 15, 11, -7], [11, -7, 24, 15]] as const) garland(p, ax, 4.6, az, bx, bx === 11 ? 4.4 : 4.6, bz, 0.9, 1.1);
  for (const x of [-24, 24]) for (const e of [-15, 15]) {
    p.beam(x, 0, e, x, 4.7, e, 0.07, DARK, 7);
    p.k.round_block(...p.at(x, e), 0.12);
  }
  hayCart(k, ...p.at(-21, -1), 0.4);
  trailer(k, ...p.at(15, 14), Math.PI / 2, 0x4a6a78);
  for (const [x, zz, r] of [[-12, 12.4, 0.2], [-10.8, 12.8, 0.7], [24, -6, 0.1]] as const) crate(k, ...p.at(x, zz), 0.8, r);

  // zakład kamieniarski
  const q = sub(p, 31, -46, 0.1);
  bare(q, 0, 1, 17, 15);
  k.as(Skin.Concrete, () => q.box(17, 0.1, 15, 0, -0.03, 1, 0x8a8578));
  k.as(Skin.Plank, () => {
    q.box(9, 2.9, 0.12, 0, 0, -5.8, PLANK);
    for (const e of [-1, 1]) q.box(0.12, 2.6, 4.2, e * 4.4, 0, -3.7, PLANK);
  });
  k.roof(10, 1.5, 6, ...world(q, 0, 2.8, -3.6), 0x7a4a3a, q.ry);
  for (const e of [-4.3, 0, 4.3]) q.beam(e, 0, -1, e, 2.9, -1, 0.09, DARK, 7);
  q.solid(4.6, 2.4, 0, -3.6);
  sign(['B. SZOT · KAMIENIARSTWO', 'terminy odległe'], 31 - 0.06, 3.1, -46.6, 5.4, 0.85, '#e8e0c8', '#2f2a24', 0.1);
  const slab = (x: number, zz: number, w: number, h: number, hex: number, top: 'flat' | 'arch' | 'cross'): void => {
    q.box(w + 0.35, 0.22, 0.6, x, 0.05, zz, 0x7d786c);
    k.as(Skin.Rock, () => q.box(w, h, 0.18, x, 0.27, zz, hex));
    if (top === 'arch') q.geo(new THREE.CylinderGeometry(w / 2, w / 2, 0.18, 18, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), hex, x, 0.27 + h, zz);
    if (top === 'cross') {
      q.box(0.12, 0.7, 0.12, x, 0.27 + h, zz, hex);
      q.box(0.44, 0.12, 0.12, x, 0.62 + h, zz, hex);
    }
    q.solid(w / 2 + 0.15, 0.3, x, zz);
  };
  slab(-7, 4, 0.8, 1, 0xb8b2a4, 'arch');
  slab(-5.6, 4.6, 0.7, 0.8, 0xa49c8c, 'cross');
  slab(-7, 6.4, 0.9, 0.9, 0xc4beb0, 'flat');
  slab(-5.4, 6.8, 0.8, 1.1, 0x9a8a80, 'arch');
  slab(5.8, 6, 0.7, 0.9, 0xb0aa9c, 'cross');
  // czarny granit bez nazwiska
  slab(1.8, 5, 1.5, 1.9, 0x1c1d20, 'flat');
  for (let i = 0; i < 5; i++) k.as(Skin.Rock, () => q.box(1.2 + (i % 2) * 0.4, 0.7, 0.9, 6 + (i % 2) * 1.5, (i > 2 ? 0.7 : 0) + 0.02, -1 + (i % 3) * 1.1 * (i > 2 ? 0.8 : 1), 0xa8a294, i * 0.05));
  q.solid(1.6, 1.8, 6.8, 0.1);
  // trójnóg z wielokrążkiem
  for (let i = 0; i < 3; i++) {
    const a = i * 2.09;
    q.beam(-1.8 + Math.cos(a) * 1.6, 0, 1 + Math.sin(a) * 1.6, -1.8, 4, 1, 0.07, WOOD, 6);
  }
  q.beam(-1.8, 3.9, 1, -1.8, 1.2, 1, 0.02, IRON, 4);
  k.as(Skin.Rock, () => q.box(1.1, 0.7, 0.8, -1.8, 0.5, 1, 0xb4ae9e));
  q.solid(0.8, 0.8, -1.8, 1);
  const [nx, nz] = q.at(1.8, 5.1);
  s.afterSign(['BRONISŁAW', '1911 – 1962', '„WPISZE PAN PÓŹNIEJ”'], nx - p.x, 1.45, nz - p.z, 1.2, 0.95, '#1c1d20', '#d9b75a', 0.1);
  s.after.geo(new THREE.SphereGeometry(0.07, 12, 8), 0xb8302c, nx - p.x + 0.4, 0.34, nz - p.z + 0.2);
}

// ── Lipowiec: remiza z parkietem pod chmurką ──
function lipowiec(s: Scene): void {
  const { p, sign } = s, k = p.k;
  const q = sub(p, 34, -26);
  k.as(Skin.Plaster, () => {
    q.box(15, 4.6, 9, 0, 0, 0, 0xeee4cc);
    k.gables(14.8, 3.2, 9, ...world(q, 0, 4.6, 0), 0xeee4cc, q.ry);
    q.box(3.6, 10.5, 3.6, 9.2, 0, -1.6, 0xe4d8bc);
  });
  k.as(Skin.Brick, () => q.box(15.3, 0.7, 9.3, 0, -0.1, 0, 0x8a4a3c));
  k.roof(16.2, 3.4, 10.4, ...world(q, 0, 4.5, 0), 0xa03a2c, q.ry);
  q.geo(new THREE.ConeGeometry(3, 2.6, 4).rotateY(Math.PI / 4), 0xa03a2c, 9.2, 11.8, -1.6);
  q.beam(9.2, 13, -1.6, 9.2, 14.6, -1.6, 0.05, 0xc9ab52, 6);
  for (const e of [-1, 1]) {
    q.box(0.9, 1.6, 0.06, 9.2 + e * 0.75, 8, 0.24, 0x3a342c);
    q.box(0.06, 1.6, 0.9, 9.2 + e * 1.83, 8, -1.6, 0x3a342c);
  }
  // syrena, dzwon alarmowy, dwie czerwone bramy, drzwi
  q.cyl(0.35, 0.35, 0.4, 9.2, 10.5, 0.5, IRON, 10);
  for (const x of [-4.9, -1]) {
    q.box(3.4, 3.5, 0.1, x, 0, 4.52, 0xd8d0bc);
    k.as(Skin.Plank, () => q.box(3.1, 3.3, 0.14, x, 0, 4.55, 0xb0302a));
    q.box(0.06, 3.3, 0.16, x, 0, 4.56, 0x7a1c18);
    for (const e of [-0.8, 0.8]) q.box(0.7, 0.7, 0.16, x + e, 2.2, 4.56, 0x33424a);
  }
  q.box(1.5, 2.5, 0.1, 3.4, 0, 4.52, 0xd8d0bc);
  k.as(Skin.Plank, () => q.box(1.2, 2.3, 0.14, 3.4, 0.05, 4.55, 0x7a1c18));
  glow(q, 1.1, 1.3, 0.05, 5.7, 1.3, 4.52, 0xffc678);
  for (const x of [-5, -1.7, 1.7, 5]) glow(q, 1.1, 1.3, 0.05, x, 1.5, -4.53, 0xffc678);
  sign(['OCHOTNICZA STRAŻ POŻARNA', 'LIPOWIEC · 1926'], 31, 4.35, -21.36, 8, 0.95, '#b0302a', '#f6e6b8');
  sign(['DZIŚ ZABAWA', 'orkiestra: Cichy Walenty'], 39.6, 3.3, -21.4, 2, 0.75, '#f1ead2', '#7a2018');
  q.solid(7.6, 4.6);
  q.solid(1.9, 1.9, 9.2, -1.6);
  // parkiet na deskach, girlandy, ławy pod ścianą, stół z oranżadą
  k.as(Skin.Plank, () => {
    for (let i = 0; i < 20; i++) p.box(0.58, 0.14, 9, 24.4 + i * 0.6, 0, -13.4, i % 3 ? 0x9a7a54 : 0x8a6a48);
  });
  const posts: ReadonlyArray<readonly [number, number]> = [[23.8, -18.2], [36.2, -18.2], [36.2, -8.6], [23.8, -8.6]];
  for (const [x, z] of posts) {
    p.beam(x, 0, z, x, 3.9, z, 0.07, DARK, 7);
    p.k.round_block(...p.at(x, z), 0.12);
  }
  for (let i = 0; i < 4; i++) p.beam(posts[i][0], 3.8, posts[i][1], posts[(i + 1) % 4][0], 3.8, posts[(i + 1) % 4][1], 0.015, 0x26282a, 3);
  for (const t of [s.before, s.after]) {
    const on = t === s.after ? [0xffd86a, 0xff8a6a, 0x9ad0ff, 0xb8f08a] : [0x8a6a3a, 0x7a4a3a];
    garland(t, 23.8, 3.8, -18.2, 36.2, 3.8, -8.6, 0.6, 0.6, on);
    garland(t, 36.2, 3.8, -18.2, 23.8, 3.8, -8.6, 0.6, 0.6, on);
    for (let i = 0; i < 4; i++) garland(t, posts[i][0], 3.8, posts[i][1], posts[(i + 1) % 4][0], 3.8, posts[(i + 1) % 4][1], 0.35, 0.6, on);
  }
  form(p, 22.4, -6.8, 2.4, -0.5);
  form(p, 22.2, -11, 2.4, Math.PI / 2);
  form(p, 22.2, -14.4, 2.4, Math.PI / 2);
  const t = sub(p, 40, -11.5, Math.PI / 2);
  t.box(3.4, 0.07, 0.8, 0, 0.78, 0, CREAM);
  for (const e of [-1.5, 1.5]) t.box(0.08, 0.78, 0.7, e, 0, 0, WOOD);
  for (let i = 0; i < 14; i++) {
    const x = -1.5 + (i % 7) * 0.48;
    t.cyl(0.03, 0.045, 0.24, x, 0.85, i < 7 ? -0.2 : 0.15, [0xd0702e, 0xc0302a, 0xd9a83b][i % 3], 8);
  }
  t.cyl(0.22, 0.22, 0.05, 0.2, 0.85, 0, 0xd9b06a, 14);
  t.solid(1.75, 0.45);
  // bęben i krzesło orkiestry
  p.geo(new THREE.CylinderGeometry(0.36, 0.36, 0.34, 18).rotateX(Math.PI / 2), 0xb0302a, 39.2, 0.45, -7.4);
  p.geo(new THREE.CylinderGeometry(0.34, 0.34, 0.36, 18).rotateX(Math.PI / 2), 0xf1ead2, 39.2, 0.45, -7.4);
  p.solid(0.4, 0.3, 39.2, -7.4);
  // żuk strażacki
  const f = sub(p, 47.5, -11, 0.2);
  f.round(2, 1.5, 4.6, 0, 0.55, 0, 0xb0302a, 0.22);
  f.round(1.9, 0.8, 2, 0, 1.75, -0.9, 0xb0302a, 0.2);
  f.box(1.7, 0.6, 0.06, 0, 1.55, 2.28, 0x2c3840);
  for (const e of [-1, 1]) {
    f.box(0.05, 0.55, 0.9, e * 1.0, 1.45, 1.35, 0x2c3840);
    for (const z of [-1.4, 1.5]) f.wheel(0.38, 0.24, e * 0.88, z, 0xd8d0bc);
    f.cyl(0.13, 0.13, 0.06, e * 0.7, 0.85, 2.3, 0xf4ecd0, 10);
  }
  f.box(2.04, 0.16, 4.62, 0, 1.12, 0, 0xf1ead2);
  f.cyl(0.13, 0.13, 0.2, 0, 2.05, 1.5, 0x3a6ab0, 10);
  for (const e of [-0.3, 0.3]) f.beam(e, 2.66, -2, e, 2.66, 1.4, 0.03, 0xb9bfbd, 5);
  for (let i = 0; i < 8; i++) f.beam(-0.3, 2.66, -1.9 + i * 0.45, 0.3, 2.66, -1.9 + i * 0.45, 0.02, 0xb9bfbd, 4);
  f.solid(1.05, 2.35);
}

// ── Borki: staw, pomost, pasieka i rama na dzwon ──
function borki(s: Scene): void {
  const { p, sign } = s, k = p.k;
  const R = (a: number): number => 24.5 + Math.sin(a * 3) * 1.6 + Math.sin(a * 5 + 1) * 0.9;
  // tafla nad płaskim gruntem w obwałowaniu z darni i kamieni
  const ring = new THREE.Shape(Array.from({ length: 48 }, (_, i) => {
    const a = (i / 48) * Math.PI * 2;
    return new THREE.Vector2(Math.cos(a) * R(a), Math.sin(a) * R(a));
  }));
  const water = new THREE.ShapeGeometry(ring).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(water, s.mats.water);
  mesh.position.set(p.x, p.y + 0.17, p.z);
  mesh.updateMatrix();
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true;
  s.root.add(mesh);
  // brzeg: błotnista skarpa, a na niej drobne kamienie
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2, r = R(-a) + 0.55;
    k.add(new THREE.CylinderGeometry(0.75, 1.5, 0.34, 7).scale(1.5, 1, 1).rotateY(-a + Math.PI / 2), i % 3 ? 0x5b5238 : 0x4f5334, p.x + Math.cos(a) * r, p.y + 0.07, p.z + Math.sin(a) * r, 0, 0.2);
    if ((i * 7) % 5 < 2) k.as(Skin.Rock, () => k.add(blob(0.24 + ((i * 11) % 5) * 0.09, 1, 0.35, i).scale(1.2, 0.7, 1), i % 2 ? 0x8a8578 : 0x757064, p.x + Math.cos(a + 0.02) * (r - 0.5), p.y + 0.24, p.z + Math.sin(a + 0.02) * (r - 0.5)));
  }
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    if (Math.abs(a - Math.PI / 2) < 0.16) continue;
    const r = R(-a) - 0.4;
    k.block(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, 3.4, 0.7, Math.PI / 2 - a);
  }
  // trzciny kępami i grzybienie
  for (let i = 0; i < 110; i++) {
    const a = ((i * 0.618) % 1) * 6.283, near = Math.sin(a * 2 + 0.6);
    if (near < 0.1 || Math.abs(a - Math.PI / 2) < 0.35) continue;
    const r = R(-a) - 1 - ((i * 7) % 10) * 0.22, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 1.5 + ((i * 13) % 10) * 0.08;
    p.beam(x, 0, z, x + 0.12, h, z + 0.06, 0.018, 0x7f8a4a, 3);
    if (i % 2) p.cyl(0.045, 0.045, 0.26, x + 0.12, h - 0.1, z + 0.06, 0x5a3a24, 6);
  }
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4, r = 6 + (i % 9) * 1.3, x = Math.cos(a) * r - 6, z = Math.sin(a) * r - 4;
    if (Math.hypot(x, z) > 19) continue;
    p.geo(new THREE.CylinderGeometry(0.36, 0.36, 0.02, 12, 1, false, 0.3, 5.7), 0x4f7a3e, x, 0.2, z);
    if (i % 4 === 0) p.geo(new THREE.ConeGeometry(0.16, 0.2, 7).rotateX(Math.PI), 0xf4ece4, x, 0.32, z);
  }
  // pomost: deski, pale i ławeczka Floriana
  k.as(Skin.Plank, () => {
    for (let i = 0; i < 24; i++) p.box(2.6, 0.07, 0.36, 0, 0.42, 30.2 - i * 0.4, i % 4 ? PLANK : 0x7a5c3c);
    for (let i = 0; i < 3; i++) p.box(2.4, 0.14, 0.5, 0, 0.05 + i * 0.12, 32 - i * 0.5, PLANK);
  });
  for (const z of [29.8, 26, 22]) for (const e of [-1.25, 1.25]) p.cyl(0.1, 0.1, 1.1, e, -0.1, z, DARK, 7);
  form(p, 5, 30, 1.6);
  p.beam(5.7, 0.4, 30.2, 8, 3.2, 25.4, 0.02, 0x8a6a3c, 5);
  rowboat(k, ...p.at(-7, 29.6), 1.2, 0x3f6a8a, p.y + 0.4, true);
  // wierzbowa rama na dzwon przy kaplicy
  const [cx, cz] = villageById('borki')!.chapel;
  const f = sub(p, cx - 6.4, cz + 2);
  for (const e of [-0.9, 0.9]) f.beam(e, 0, 0, e, 3, 0, 0.09, DARK, 7);
  f.beam(-1.2, 2.95, 0, 1.2, 2.95, 0, 0.09, DARK, 7);
  k.roof(2.9, 0.6, 1.3, ...world(f, 0, 3.05, 0), 0x6a4a38, f.ry);
  f.solid(1, 0.15);
  sign(['MIEJSCE PO DZWONIE', 'zabrany / zapomniany', '(niepotrzebne skreślić)'], cx - 6.4, 1.3, cz + 2.12, 1.4, 0.6, '#d9d2bd', '#3a342a');
  const bell = new THREE.LatheGeometry([[0.02, 0.62], [0.12, 0.6], [0.2, 0.5], [0.23, 0.25], [0.3, 0.08], [0.36, 0]].map(([r, h]) => new THREE.Vector2(r, h)), 20);
  s.after.geo(bell, 0xb58a3e, cx - 6.4, 2.2, cz + 2);
  s.after.beam(cx - 6.4, 2.8, cz + 2, cx - 6.4, 2.95, cz + 2, 0.03, IRON, 5);
  // pasieka
  for (let i = 0; i < 11; i++) beehive(k, ...p.at(-69 + (i % 4) * 2.6, -41 + Math.floor(i / 4) * 3.2), [0xe0b02c, 0x5f8aa0, 0xc87a5a, 0x7a9a58, 0xe8e0c8][i % 5]);
  sign(['PASIEKA', 'pszczoły pamiętają'], -60, 1.7, -29.6, 1.6, 0.6, '#e0b02c', '#4a3524', 0.4);
  p.beam(-60, 0, -29.7, -60, 1.5, -29.7, 0.05, DARK, 6);
  k.as(Skin.Plank, () => {
    p.box(3, 2.1, 2.4, -72.5, 0, -30, 0xc9a45a);
    p.box(0.9, 1.8, 0.06, -72.5, 0, -28.78, 0x5a7a3c);
  });
  k.roof(3.6, 0.9, 3.2, ...world(p, -72.5, 2.1, -30), 0x6a5a48, 0);
  p.solid(1.5, 1.2, -72.5, -30);
}

// ── Zarzecze: karczma „Pod Turnią” ──
function zarzecze(s: Scene): void {
  const { p, sign } = s, k = p.k;
  const q = sub(p, -18, 42.5, Math.PI);
  k.as(Skin.Rock, () => q.box(15.4, 1, 9.4, 0, -0.1, 0, 0x8a8578));
  // zrąb z półokrągłych bali
  for (let i = 0; i < 9; i++) for (const e of [-1, 1]) {
    q.beam(-7.7, 1.06 + i * 0.34, e * 4.4, 7.7, 1.06 + i * 0.34, e * 4.4, 0.185, i % 2 ? 0x8a6238 : 0x7c5630, 8);
    q.beam(e * 7.4, 1.23 + i * 0.34, -4.7, e * 7.4, 1.23 + i * 0.34, 4.7, 0.185, i % 2 ? 0x7c5630 : 0x8a6238, 8);
  }
  q.box(14.6, 3, 8.6, 0, 0.9, 0, 0x6a4a2c);
  // stromy dach łamany, naczółek i sterczyny
  k.as(Skin.Plank, () => {
    k.gables(14.4, 6.2, 9.4, ...world(q, 0, 3.9, 0), 0x7c5630, q.ry);
    k.roof(16.8, 7, 11.8, ...world(q, 0, 3.6, 0), 0x54402e, q.ry);
  });
  k.as(Skin.Rock, () => q.box(1.3, 5.4, 1.3, -3.6, 5.6, -1, 0x8a8578));
  for (const e of [-1, 1]) q.geo(new THREE.ConeGeometry(0.14, 0.9, 6), 0x7c5630, e * 8.3, 10.8, 0);
  for (let i = 0; i < 4; i++) {
    const x = [-5.6, -3, 3, 5.6][i];
    q.box(1.35, 1.35, 0.1, x, 1.6, 4.6, 0xd9c49a);
    glow(q, 1.1, 1.1, 0.04, x, 1.72, 4.67, 0xffb85a);
    q.box(0.06, 1.1, 0.06, x, 1.72, 4.7, 0xd9c49a);
    q.box(1.1, 0.06, 0.06, x, 2.24, 4.7, 0xd9c49a);
    q.box(1.4, 0.24, 0.3, x, 1.34, 4.78, WOOD);
    for (let j = 0; j < 6; j++) q.geo(new THREE.IcosahedronGeometry(0.13, 0), j % 2 ? 0xc0302a : 0x5a7a3c, x - 0.55 + j * 0.22, 1.66, 4.8);
  }
  // drzwi z łukiem i kołkami, ganek na rzeźbionych słupach
  k.as(Skin.Plank, () => q.box(1.7, 2.5, 0.16, 0, 0.9, 4.6, 0x4a3524));
  for (let i = 0; i < 9; i++) {
    const a = (i / 8) * Math.PI;
    q.cyl(0.05, 0.05, 0.05, Math.cos(a) * 0.7, 2.4 + Math.sin(a) * 0.6, 4.7, 0xc9a24a, 6);
  }
  k.as(Skin.Rock, () => {
    q.box(3.4, 0.5, 2.2, 0, 0, 5.8, 0x8f897c);
    q.box(3.4, 0.25, 0.6, 0, 0, 7.1, 0x8f897c);
  });
  for (const e of [-1.5, 1.5]) {
    q.cyl(0.13, 0.17, 2.9, e, 0.5, 6.6, 0x7c5630, 8);
    q.cyl(0.24, 0.24, 0.2, e, 1.8, 6.6, 0x8a6238, 8);
  }
  k.roof(4.2, 1.6, 3, ...world(q, 0, 3.3, 5.9), 0x54402e, q.ry);
  sign(['POD TURNIĄ', 'karczma · od 1871 · do rana'], -18, 3.25, 34.86, 3, 0.8, '#54402e', '#f0c878', Math.PI);
  q.solid(7.8, 4.8);
  q.solid(1.7, 1.1, 0, 5.8);
  // taras z ławami: tu się gra w kości
  bare(p, -18, 29.4, 13.4, 5.4);
  k.as(Skin.Plank, () => {
    for (let i = 0; i < 22; i++) p.box(0.58, 0.1, 5.2, -24.3 + i * 0.6, 0.01, 29.4, i % 3 ? 0x8a6a48 : 0x7a5c3c);
  });
  const t = sub(p, -14, 29.6);
  t.cyl(0.62, 0.62, 0.08, 0, 0.74, 0, 0x7c5630, 18);
  t.cyl(0.32, 0.4, 0.74, 0, 0, 0, 0x6b4a30, 12);
  for (let i = 0; i < 5; i++) t.box(0.06, 0.06, 0.06, -0.2 + i * 0.1, 0.82, Math.sin(i * 2) * 0.14, 0xf4ecd8, i);
  t.cyl(0.07, 0.06, 0.13, 0.35, 0.82, -0.1, 0x7a4a2a, 10);
  p.k.round_block(...p.at(-14, 29.6), 0.62);
  form(p, -24.5, 28.6, 2);
  for (const x of [-21, -8.5]) picnic(k, ...p.at(x, 31), 0);
  for (const x of [-25.6, -10.4]) {
    p.beam(x, 0, 26.6, x, 3.1, 26.6, 0.08, 0x7c5630, 7);
    p.k.round_block(...p.at(x, 26.6), 0.1);
  }
  garland(p, -25.6, 3, 26.6, -10.4, 3, 26.6, 0.5, 0.6, [0xffb85a]);
  // sanie na kulig, sąg drewna, koło od wozu, piec do oscypka
  for (let n = 0; n < 2; n++) {
    const g = sub(p, -34.5 + n * 0.4, 35 + n * 5, 0.3 + n * 0.2);
    for (const e of [-0.55, 0.55]) {
      g.beam(e, 0.08, -1.4, e, 0.08, 1.2, 0.045, IRON, 5);
      g.beam(e, 0.08, 1.2, e, 0.75, 1.75, 0.045, IRON, 5);
      for (const z of [-0.9, 0.6]) g.beam(e, 0.08, z, e, 0.45, z, 0.035, WOOD, 5);
    }
    g.box(1.2, 0.08, 2.2, 0, 0.45, -0.2, 0x7c5630);
    for (const [z, h] of [[-1.2, 0.95], [0.3, 0.5]] as const) g.box(1.15, h, 0.08, 0, 0.5, z, n ? 0x2f5a3c : 0xa03a2c);
    g.box(1.1, 0.16, 0.6, 0, 0.75, -0.85, 0xd8d2c4);
    g.solid(0.65, 1.5);
  }
  for (let i = 0; i < 34; i++) p.geo(new THREE.CylinderGeometry(0.15, 0.15, 1, 8).rotateX(Math.PI / 2), i % 3 ? 0x9a7a50 : 0x86663e, -3.6 + (i % 9) * 0.31 + (Math.floor(i / 9) % 2) * 0.15, 0.16 + Math.floor(i / 9) * 0.27, 40);
  p.solid(1.5, 0.55, -2.3, 40);
  barrel(k, ...p.at(-5.5, 38.4), 0x7a5a3c);
  barrel(k, ...p.at(-4.7, 37.8), 0x6b4a30);
}

// ── Brzozówka: boisko LZS ──
function brzozowka(s: Scene): void {
  const { p, sign } = s, k = p.k;
  const Z0 = 28, Z1 = 90, W = 17;
  const line = (ax: number, az: number, bx: number, bz: number): void => {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 6)), turn = Math.atan2(bx - ax, bz - az);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      p.box(0.12, 0.05, Math.hypot(bx - ax, bz - az) / n, ax + (bx - ax) * t, 0.01, az + (bz - az) * t, 0xf4f2e8, turn);
    }
  };
  line(-W, Z0, W, Z0); line(-W, Z1, W, Z1); line(-W, Z0, -W, Z1); line(W, Z0, W, Z1); line(-W, 59, W, 59);
  for (let i = 0; i < 28; i++) line(Math.cos(i * 0.2244) * 6, 59 + Math.sin(i * 0.2244) * 6, Math.cos((i + 1) * 0.2244) * 6, 59 + Math.sin((i + 1) * 0.2244) * 6);
  for (const [z, d] of [[Z0, 1], [Z1, -1]] as const) {
    line(-9, z, -9, z + d * 11); line(9, z, 9, z + d * 11); line(-9, z + d * 11, 9, z + d * 11);
    line(-4.5, z, -4.5, z + d * 4); line(4.5, z, 4.5, z + d * 4); line(-4.5, z + d * 4, 4.5, z + d * 4);
    p.cyl(0.14, 0.14, 0.05, 0, 0.02, z + d * 8.5, 0xf4f2e8, 12);
    // bramka z siatką
    for (const e of [-3, 3]) {
      p.beam(e, 0, z, e, 2.3, z, 0.06, 0xf4f2e8, 8);
      p.beam(e, 2.3, z, e, 0, z - d * 1.6, 0.03, 0xd8d2c0, 5);
      p.k.round_block(...p.at(e, z), 0.09);
    }
    p.beam(-3, 2.3, z, 3, 2.3, z, 0.06, 0xf4f2e8, 8);
    for (let i = 1; i < 16; i++) p.beam(-3 + i * 0.375, 2.3, z, -3 + i * 0.375, 0, z - d * 1.6, 0.008, 0xe8e4d8, 3);
    for (let i = 1; i < 8; i++) p.beam(-3, 2.3 - i * 0.29, z - d * i * 0.2, 3, 2.3 - i * 0.29, z - d * i * 0.2, 0.008, 0xe8e4d8, 3);
    p.solid(3, 0.1, 0, z - d * 1.5);
    // wydeptane pole bramkowe
    path(k, [p.at(-2.4, z + d * 1.2), p.at(2.4, z + d * 1.2)], 2.4, 0x9a8560);
  }
  p.geo(new THREE.IcosahedronGeometry(0.14, 1), 0xf4f2e8, 0, 0.16, Z1 - 8.5);
  for (const x of [-W, W]) for (const z of [Z0, Z1]) {
    p.beam(x, 0, z, x, 1.4, z, 0.02, 0xe8e2d0, 5);
    p.box(0.36, 0.24, 0.02, x + 0.18, 1.15, z, 0xc0302a);
  }
  // trybuna: trzy rzędy ław
  const t = sub(p, 21.5, 59, -Math.PI / 2);
  for (let r = 0; r < 3; r++) k.as(Skin.Plank, () => t.box(16, 0.07, 0.4, 0, 0.45 + r * 0.42, -r * 0.8, r % 2 ? 0x5f7f5a : PLANK));
  for (let i = 0; i < 6; i++) for (let r = 0; r < 3; r++) t.box(0.1, 0.45 + r * 0.42, 0.34, -7.5 + i * 3, 0, -r * 0.8, DARK);
  t.solid(8, 1.2, 0, -0.8);
  // ławka rezerwowych pod dachem, szatnia, tablica wyników
  const b = sub(p, -20.4, 59, Math.PI / 2);
  b.box(6, 2, 0.08, 0, 0, -0.7, 0x4a6478);
  b.geo(new THREE.BoxGeometry(6.2, 0.06, 1.8).rotateX(0.12), 0x4a6478, 0, 2.05, 0);
  form(b, 0, -0.2, 5.4);
  b.solid(3, 0.1, 0, -0.7);
  k.house(...p.at(0, 18.6), 8, 2.7, 5, 0xe8dcc0, 0x5a7a5a, 0, 0.6);
  sign(['LZS BRZOZÓWKA', 'rok zał. 1949'], 0, 3.45, 21.86, 4, 0.7, '#2f6a4a', '#f6f0d8');
  for (const e of [-2.6, 2.6]) {
    p.beam(e, 0, 94, e, 4.4, 94, 0.09, DARK, 7);
    p.k.round_block(...p.at(e, 94), 0.12);
  }
  p.box(5.8, 2, 0.1, 0, 2.4, 94, 0x24352c);
  const board = (put: Put, home: string, min: string): void => {
    put(['LZS BRZOZÓWKA', 'ISKRA BORKI'], -1, 3.4, 93.92, 3.4, 1.5, '#24352c', '#f1ead2', Math.PI);
    put([home, '1'], 1.5, 3.4, 93.92, 1, 1.5, '#1a2620', '#f0d23a', Math.PI);
    put([min], 2.4, 3.4, 93.92, 0.7, 0.6, '#1a2620', '#ff8a5a', Math.PI);
  };
  board(s.beforeSign, '1', '89’');
  board(s.afterSign, '2', '90’');
}

// ── Jodłów: choinka, stół wigilijny i tartak ──
function jodlow(s: Scene): void {
  const { p, sign } = s, k = p.k;
  const T = { x: 0, z: -38, h: 19 };
  p.cyl(0.42, 0.6, 3, T.x, 0, T.z, 0x5a4632, 12);
  k.as(Skin.Wood, () => {
    for (let r = 0; r < 13; r++) {
      const u = r / 13, y = 2 + u * (T.h - 3), rad = 5.6 * (1 - u) ** 0.85 + 0.5, n = Math.round(9 + rad * 3.4);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + r * 0.7, l = rad * (0.86 + ((i * 7 + r * 3) % 10) * 0.028);
        // gałąź: spłaszczony stożek opadający ku końcowi
        p.geo(new THREE.ConeGeometry(0.62 - u * 0.25, l, 6).scale(1, 1, 0.34).rotateX(Math.PI / 2 + 0.34).translate(0, 0, l / 2).rotateY(a), (i + r) % 3 ? 0x2f4f34 : 0x3a5f3c, T.x, y + 0.5, T.z, 0.2);
      }
    }
    p.geo(new THREE.ConeGeometry(0.6, 2.2, 8), 0x3a5f3c, T.x, T.h - 0.6, T.z);
  });
  p.k.round_block(...p.at(T.x, T.z), 1.6);
  const spiral = (t: Spot, colors: readonly number[]): void => {
    for (let i = 0; i < 210; i++) {
      const u = i / 210, a = u * 6.283 * 8, r = 5.75 * (1 - u) ** 0.85 + 0.5;
      glow(t, 0.13, 0.15, 0.13, T.x + Math.cos(a) * r, 1.8 + u * (T.h - 3), T.z + Math.sin(a) * r, colors[i % colors.length]);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * 6.283;
      t.beam(T.x, T.h + 1.2, T.z, T.x + Math.sin(a) * 0.9, T.h + 1.2 + Math.cos(a) * 0.9, T.z, 0.08, 0xe0b83a, 5);
      if (colors.length > 2) glow(t, 0.2, 0.2, 0.2, T.x + Math.sin(a) * 0.9, T.h + 1.1 + Math.cos(a) * 0.9, T.z, 0xffe9a0);
    }
  };
  spiral(s.before, [0x5a4a34, 0x44382a]);
  spiral(s.after, [0xffd86a, 0xff6a5a, 0x8ac8ff, 0xa8f08a, 0xffb8e0]);
  // długi stół z talerzami; stoły ustawione w podkowę pod drzewem
  const t = sub(p, 11, -36, 0.5);
  t.box(1.3, 0.07, 9, 0, 0.76, 0, 0xf4efe2);
  for (const e of [-4, 0, 4]) t.box(1, 0.76, 0.1, 0, 0, e, WOOD);
  for (let i = 0; i < 12; i++) for (const e of [-0.42, 0.42]) {
    t.cyl(0.13, 0.1, 0.025, e, 0.83, -4.1 + i * 0.74, 0xf8f6ee, 14);
    t.cyl(0.035, 0.03, 0.12, e * 0.5, 0.83, -4 + i * 0.74, 0xc8d8dc, 8);
  }
  for (const z of [-2.6, 0, 2.6]) {
    t.cyl(0.03, 0.03, 0.24, 0, 0.83, z, 0xf4ecd8, 7);
    glow(t, 0.04, 0.08, 0.04, 0, 1.08, z, 0xffd08a);
  }
  for (const e of [-1.1, 1.1]) form(t, e, 0, 8.6, Math.PI / 2);
  t.solid(0.7, 4.5);
  sign(['WIGILIA', 'czekamy na wszystkich'], -7.6, 1.6, -30, 1.7, 0.7, '#7a2018', '#f6e6b8', 0.3);
  p.beam(-7.6, 0, -30.1, -7.6, 1.4, -30.1, 0.05, DARK, 6);

  // tartak: wiata z trakiem, dłużyce, sztaple desek
  const q = sub(p, 46, 46, -0.35);
  path(k, [q.at(-10, -13), q.at(0, -7), q.at(8, 0)], 6, 0xc0a878);
  for (const x of [-7, -2.4, 2.4, 7]) for (const e of [-3.6, 3.6]) {
    q.beam(x, 0, e, x, 3.9, e, 0.13, WOOD, 7);
    p.k.round_block(...q.at(x, e), 0.16);
  }
  k.roof(16.4, 2.6, 9.4, ...world(q, 0, 3.8, 0), 0x6a5a48, q.ry);
  q.box(12, 0.5, 1, 0, 0.3, 0, IRON);
  for (const e of [-0.8, 0.8]) q.box(0.35, 2.8, 0.7, 0.4, 0, e, 0x4a6a58);
  q.box(0.5, 0.4, 2.2, 0.4, 2.7, 0, 0x4a6a58);
  for (let i = 0; i < 5; i++) q.box(0.03, 1.9, 0.18, 0.4, 0.8, -0.3 + i * 0.15, 0xb9bfbd);
  q.geo(new THREE.CylinderGeometry(0.34, 0.38, 5.6, 14).rotateZ(Math.PI / 2), 0x8a6a48, -3, 1.14, 0);
  q.geo(new THREE.CylinderGeometry(0.75, 0.75, 0.14, 24).rotateX(Math.PI / 2), 0xa03a2c, 0.4, 1.6, 1.5);
  q.solid(6, 1.2);
  for (let i = 0; i < 15; i++) {
    const row = i < 6 ? 0 : i < 11 ? 1 : 2, n = i - [0, 6, 11][row];
    q.geo(new THREE.CylinderGeometry(0.36, 0.4, 9, 12).rotateZ(Math.PI / 2), i % 2 ? 0x6b543c : 0x7a6044, 0, 0.38 + row * 0.66, -10 + n * 0.8 + row * 0.4 - 1);
    for (const e of [-4.51, 4.51]) q.geo(new THREE.CylinderGeometry(0.34, 0.34, 0.02, 12).rotateZ(Math.PI / 2), 0xd9b887, e, 0.38 + row * 0.66, -10 + n * 0.8 + row * 0.4 - 1);
  }
  q.solid(4.6, 2.4, 0, -9);
  for (const [x, z] of [[-6, 7.6], [0, 8], [6, 7.6]] as const) {
    k.as(Skin.Plank, () => {
      for (let r = 0; r < 6; r++) for (let i = 0; i < 5; i++) q.box(4, 0.07, 0.3, x, 0.12 + r * 0.17, z - 0.8 + i * 0.4, (r + i) % 3 ? 0xc9a878 : 0xb8955f);
    });
    for (let r = 0; r < 6; r++) for (const e of [-1.6, 1.6]) q.box(0.08, 0.1, 2, x + e, 0.02 + r * 0.17, z, WOOD);
    q.solid(2, 1.1, x, z);
  }
  k.as(Skin.Thatch, () => q.geo(blob(1.8, 2, 0.2, 5).scale(1.2, 0.5, 1), 0xd2b27a, 8.6, 0.1, 4.4));
  sign(['TARTAK JODŁÓW', 'tniemy wzdłuż i wbrew'], 41, 3.4, 38.6, 3.4, 0.8, '#c9a878', '#3a2a1c', -0.35 + Math.PI);
}

// ── Solny Dół: warzelnia i tężnia ──
function solnyDol(s: Scene): void {
  const { p, sign } = s, k = p.k;
  const q = sub(p, 2, 16, Math.PI);
  k.as(Skin.Brick, () => {
    q.box(16, 1, 9.6, 0, -0.1, 0, 0x8a5040);
    for (const e of [-1, 1]) q.box(0.5, 4.4, 9.4, e * 7.75, 0, 0, 0x94584a);
    q.box(15.6, 4.4, 0.5, 0, 0, -4.5, 0x94584a);
    q.cyl(0.8, 1.25, 15, -9.6, 0, -2.4, 0x94584a, 14);
  });
  q.cyl(0.95, 0.95, 0.5, -9.6, 15, -2.4, 0x6a3a30, 14);
  for (const h of [4, 8, 12]) q.cyl(1.22 - h * 0.03, 1.24 - h * 0.03, 0.12, -9.6, h, -2.4, IRON, 14);
  p.k.round_block(...q.at(-9.6, -2.4), 1.3);
  k.roof(17.4, 3.2, 11.2, ...world(q, 0, 4.3, 0), 0x6a4a3c, q.ry);
  // świetlik nad panwią, którym uchodzi para
  k.as(Skin.Plank, () => q.box(6, 1.2, 1.8, 0, 7, 0, 0x7a5c3c));
  k.roof(6.8, 0.9, 2.8, ...world(q, 0, 8.1, 0), 0x6a4a3c, q.ry);
  for (const x of [-4, 0, 4]) q.beam(x, 0.9, 4.5, x, 4.5, 4.5, 0.14, DARK, 7);
  // panew: blacha na ceglanym piecu, w środku solanka z kożuchem soli, z przodu palenisko
  k.as(Skin.Brick, () => q.box(8, 0.95, 4.6, 0, 0.9, 1, 0x7a4438));
  q.box(8.3, 0.34, 4.9, 0, 1.8, 1, 0x4a4e50);
  q.box(7.9, 0.04, 4.5, 0, 2.12, 1, 0xdfe6e2);
  for (let i = 0; i < 26; i++) q.geo(blob(0.3, 0, 0.5, i).scale(1.3, 0.3, 1), 0xf6f6f0, -3.6 + ((i * 1.7) % 7.2), 2.16, -0.9 + ((i * 1.1) % 3.8));
  for (const x of [-2.4, 0, 2.4]) {
    q.box(1.2, 0.7, 0.08, x, 1, 3.32, IRON);
    glow(q, 0.95, 0.46, 0.04, x, 1.1, 3.37, 0xff8a3a);
  }
  glow(q, 6.4, 0.05, 0.2, 0, 2.2, -1.2, 0xffd0a0);
  for (const e of [-1.7, 1.7]) q.beam(e, 2.2, 3.4, e + 0.4, 2.6, 6.4, 0.03, WOOD, 6);
  q.solid(8, 4.8);
  sign(['WARZELNIA SOLI', 'SOLNY DÓŁ · 1604'], 2, 3.4, 10.4, 6, 0.95, '#f1ead2', '#24354a', Math.PI);
  // worki, wiklinowe kosze i pryzma soli
  for (let i = 0; i < 9; i++) p.round(0.75, 0.32, 0.5, 9.4 + (i % 3) * 0.8, Math.floor(i / 3) * 0.3, 6.4 + (i % 2) * 0.06, 0xd8ccb0, 0.14);
  p.solid(1.3, 0.35, 10.2, 6.4);
  for (const [x, z, r] of [[-11.4, 7, 1.3], [-13, 8.4, 0.9]] as const) k.as(Skin.Rock, () => p.geo(blob(r, 2, 0.16, 3).scale(1.2, 0.62, 1.1), 0xf2f0ea, x, 0.1, z));
  p.k.round_block(...p.at(-11.4, 7), 1.5);
  // tężnia: ściana tarniny, po której ścieka solanka
  const t = sub(p, 4, 32);
  k.as(Skin.Thatch, () => t.box(24, 4.7, 1.1, 0, 0.35, 0, 0x4a3c2c));
  // wiązki tarniny ułożone warstwami, końcami na zewnątrz; niżej osiada na nich sól
  for (let i = 0; i < 96; i++) for (let j = 0; j < 9; j++) for (const e of [-1, 1]) {
    const r = (n: number): number => ((i * 73 + j * 151 + (e + 1) * 37 + n * 97) % 101) / 101;
    const x = -11.9 + i * 0.249, y = 0.55 + j * 0.5 + r(1) * 0.3;
    t.beam(x, y, e * 0.35, x + (r(2) - 0.5) * 0.7, y - 0.16 - r(3) * 0.28, e * (0.78 + r(4) * 0.3), 0.035, j < 3 && r(5) < 0.5 ? 0xb9b2a0 : [0x5c4a36, 0x6f5a40, 0x4b3d2e][i % 3], 3);
  }
  for (let i = 0; i < 9; i++) {
    const x = -12 + i * 3;
    for (const e of [-1, 1]) t.beam(x, 0, e * 1.7, x, 5.3, e * 0.5, 0.1, DARK, 6);
    t.beam(x, 2.4, -1.2, x, 2.4, 1.2, 0.07, DARK, 5);
  }
  k.as(Skin.Plank, () => {
    t.box(25, 0.12, 1.7, 0, 5.2, 0, PLANK);
    t.box(25, 0.3, 0.1, 0, 0.1, 1.5, PLANK);
    t.box(25, 0.3, 0.1, 0, 0.1, -1.5, PLANK);
  });
  for (const e of [-0.8, 0.8]) t.beam(-12.4, 6.1, e, 12.4, 6.1, e, 0.04, DARK, 5);
  for (let i = 0; i < 9; i++) for (const e of [-0.8, 0.8]) t.beam(-12 + i * 3, 5.3, e, -12 + i * 3, 6.1, e, 0.035, DARK, 5);
  t.box(24, 0.04, 2.8, 0, 0.14, 0, 0xb8c4c0);
  t.solid(12.6, 1.7);
  for (const x of [-4, 4]) form(p, x + 4, 28.6, 2.4);
}

// ── Podgórze: wiatrak, odpust, karuzela ──
function podgorze(s: Scene): void {
  const { p, sign } = s, k = p.k;
  // koźlak na podstawie, ze skrzydłami na osobnej osi
  const q = sub(p, 4, -66, 0.25);
  k.as(Skin.Rock, () => q.cyl(3.2, 3.6, 0.9, 0, -0.1, 0, 0x8a8578, 12));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 6.283 + 0.78;
    q.beam(Math.cos(a) * 3, 0.7, Math.sin(a) * 3, 0, 3.4, 0, 0.18, DARK, 7);
  }
  q.cyl(0.42, 0.5, 3.4, 0, 0.6, 0, DARK, 10);
  k.as(Skin.Plank, () => {
    q.box(5, 7.6, 5.6, 0, 3, 0, 0x8a6a48);
    k.gables(4.9, 2.3, 5.6, ...world(sub(q, 0, 0, Math.PI / 2), 0, 10.6, 0), 0x8a6a48, q.ry + Math.PI / 2);
  });
  for (let i = 0; i < 7; i++) for (const e of [-1, 1]) q.box(0.05, 7.6, 0.05, -2.4 + i * 0.8, 3, e * 2.82, 0x5a4430);
  k.roof(6.6, 2.7, 6.2, ...world(q, 0, 10.5, 0), 0x5a4a3c, q.ry + Math.PI / 2);
  q.box(1.2, 2.2, 0.1, 0, 3.2, -2.85, DARK);
  for (let i = 0; i < 10; i++) q.box(1.3, 0.08, 0.3, 0, 0.3 + i * 0.32, -5.9 + i * 0.32, PLANK);
  q.beam(0, 3.4, -2.6, 0, 1, -8.6, 0.13, DARK, 7);
  glow(q, 0.7, 0.8, 0.05, 0, 7.6, 2.83, 0xffc678);
  p.k.round_block(...q.at(0, 0), 3.5);
  {
    const kit = new Kit(null as unknown as CollisionWorld, []), w = new Spot(kit, 0, 0, 0, 0);
    w.geo(new THREE.CylinderGeometry(0.3, 0.3, 1.4, 12).rotateX(Math.PI / 2), DARK, 0, 0, -0.3);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * 6.283, c = Math.cos(a), n = Math.sin(a);
      w.beam(0, 0, 0.3, c * 7.4, n * 7.4, 0.3, 0.1, DARK, 6);
      for (let j = 0; j < 14; j++) {
        const r = 1.6 + j * 0.43;
        w.beam(c * r, n * r, 0.3, c * r - n * 1.5, n * r + c * 1.5, 0.42, 0.028, WOOD, 4);
      }
      for (const o of [0.75, 1.5]) w.beam(c * 1.6 - n * o, n * 1.6 + c * o, 0.36, c * 7.2 - n * o, n * 7.2 + c * o, 0.36, 0.03, WOOD, 4);
      // płótno na połowie długości
      const sail = new THREE.PlaneGeometry(3.2, 1.35);
      sail.translate(5.4, 0.78, 0.34).rotateZ(a);
      w.geo(sail, 0xd8ccb0, 0, 0, 0);
      const back = new THREE.PlaneGeometry(3.2, 1.35).rotateY(Math.PI);
      back.translate(5.4, 0.78, 0.33).rotateZ(a);
      w.geo(back, 0xcabf9f, 0, 0, 0);
    }
    const g = kit.finish(s.mats);
    const arm = new THREE.Group();
    arm.position.set(...world(q, 0, 9, 3.5));
    arm.rotation.y = q.ry;
    arm.add(g);
    s.root.add(arm);
    s.spin.push({ o: g, axis: 'z', speed: 0.42 });
  }

  // strzelnica Eugeniusza
  const g = sub(p, -9, -40);
  k.as(Skin.Plank, () => {
    g.box(7, 2.9, 0.1, 0, 0, -3.6, 0x2f4a6a);
    for (const e of [-1, 1]) g.box(0.1, 2.9, 4.6, e * 3.5, 0, -1.3, 0x2f4a6a);
    g.box(7, 0.95, 0.12, 0, 0, 1.1, 0xc0463a);
    g.box(7.2, 0.07, 0.7, 0, 0.95, 1, WOOD);
  });
  stripes(g, 7.8, 5.4, 3.1, -1.2, 0x2f6b8c, 0xf1ead2, 0.1);
  for (let r = 0; r < 3; r++) {
    g.box(6.6, 0.05, 0.3, 0, 0.9 + r * 0.6, -3.4, WOOD);
    for (let i = 0; i < 13; i++) {
      const x = -3 + i * 0.5, hex = FAIR[(i * 5 + r) % 6];
      if (r === 1) g.cyl(0.02, 0.1, 0.3, x, 0.95 + r * 0.6, -3.4, hex, 6);
      else g.geo(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 14).rotateX(Math.PI / 2), hex, x, 1.1 + r * 0.6, -3.4);
    }
  }
  for (const x of [-1.6, 0, 1.6]) {
    g.beam(x, 1.08, 1.2, x, 1.16, -0.1, 0.022, IRON, 6);
    g.box(0.06, 0.12, 0.5, x, 1, 1.15, 0x6b4a30);
  }
  for (let i = 0; i < 15; i++) glow(g, 0.09, 0.09, 0.09, -3.5 + i * 0.5, 2.62, 1.55, i % 2 ? 0xffd86a : 0xff8a6a);
  sign(['STRZELNICA', 'trafiłeś, twoje'], -9, 3.35, -38.36, 3.6, 0.8, '#7a2018', '#f6e6b8');
  g.solid(3.6, 2.5, 0, -1.3);
  // miś na półce; po wygranej półka jest pusta, stoją dwie szklanki
  const bear = (t: Spot, lx: number, up: number, lz: number, sc: number): void => {
    const hex = 0xa8784a;
    t.geo(new THREE.SphereGeometry(0.22 * sc, 14, 10).scale(1, 1.1, 0.9), hex, lx, up + 0.24 * sc, lz);
    t.geo(new THREE.SphereGeometry(0.16 * sc, 14, 10), hex, lx, up + 0.58 * sc, lz);
    t.geo(new THREE.SphereGeometry(0.07 * sc, 8, 6), 0xd9b887, lx, up + 0.55 * sc, lz + 0.14 * sc);
    for (const e of [-1, 1]) {
      t.geo(new THREE.SphereGeometry(0.06 * sc, 8, 6), hex, lx + e * 0.13 * sc, up + 0.72 * sc, lz);
      t.geo(new THREE.SphereGeometry(0.09 * sc, 8, 6), hex, lx + e * 0.14 * sc, up + 0.06 * sc, lz + 0.14 * sc);
      t.geo(new THREE.SphereGeometry(0.08 * sc, 8, 6).scale(0.8, 1.5, 0.8), hex, lx + e * 0.24 * sc, up + 0.32 * sc, lz + 0.05 * sc);
      t.geo(new THREE.SphereGeometry(0.018 * sc, 6, 4), 0x17171a, lx + e * 0.055 * sc, up + 0.62 * sc, lz + 0.15 * sc);
    }
  };
  g.box(1, 0.05, 0.5, 0, 2.3, -3.2, WOOD);
  bear(s.before, -9, 2.35, -43.15, 0.62);
  for (const e of [-0.14, 0.14]) s.after.cyl(0.05, 0.04, 0.12, -9 + e, 2.35, -43.15, 0xb8742a, 10);
  bear(s.after, 10.8, 0.95, -39.7, 0.8);

  // serca z lukrem
  const h = sub(p, 9.6, -40.2);
  stall(h, 0xe0b02c, (t) => {
    for (let i = 0; i < 14; i++) {
      const heart = new THREE.Shape();
      heart.moveTo(0, -0.14); heart.bezierCurveTo(-0.24, 0.02, -0.14, 0.2, 0, 0.09); heart.bezierCurveTo(0.14, 0.2, 0.24, 0.02, 0, -0.14);
      t.geo(new THREE.ExtrudeGeometry(heart, { depth: 0.04, bevelEnabled: false, curveSegments: 6 }), 0x7a4426, -1.2 + (i % 7) * 0.4, 1.95 - (i > 6 ? 0.38 : 0), 0.62);
      t.box(0.16, 0.02, 0.01, -1.2 + (i % 7) * 0.4, 1.96 - (i > 6 ? 0.38 : 0), 0.665, [0xf8f0e8, 0xf0a0b0, 0xa0d0e8][i % 3]);
    }
    for (let i = 0; i < 6; i++) t.cyl(0.16, 0.16, 0.05, -1 + i * 0.36, 0.86, 0, 0x8a5a34, 12);
  }, 3);
  sign(['PIERNIKI · SERCA', 'do 12 liter'], 9.6, 2.6, -39.1, 2.4, 0.5, '#8a4a2a', '#f8f0e0');
  const w = sub(p, 17, -45, -0.7);
  stall(w, 0x8a4a7a, (t) => {
    for (let i = 0; i < 7; i++) t.geo(blob(0.26, 1, 0.3, i), i % 2 ? 0xf4b8cc : 0xf8f0f4, -1 + i * 0.33, 1.5 + (i % 2) * 0.14, 0.3);
    t.cyl(0.42, 0.42, 0.24, 0.6, 0.86, -0.1, 0xb9bfbd, 18);
  });
  sign(['WATA', 'i balony'], 16.4, 2.6, -44.3, 1.6, 0.6, '#f4b8cc', '#7a2050', -0.7);
  for (let i = 0; i < 7; i++) {
    const x = 19.2 + Math.sin(i * 2) * 0.5, y = 2.7 + (i % 3) * 0.4, z = -43 + Math.cos(i * 2) * 0.5;
    p.geo(new THREE.SphereGeometry(0.26, 12, 9).scale(1, 1.2, 1), FAIR[i % 6], x, y, z);
    p.beam(x, y - 0.3, z, 19.2, 1.1, -43, 0.006, 0xe8e2d0, 3);
  }
  const masts: ReadonlyArray<readonly [number, number]> = [[-15, -34], [0, -33], [16, -34], [20, -52], [-18, -52]];
  for (const [x, z] of masts) {
    p.beam(x, 0, z, x, 4.6, z, 0.07, 0xe8e2d0, 7);
    p.k.round_block(...p.at(x, z), 0.12);
  }
  masts.forEach(([x, z], i) => {
    const [bx, bz] = masts[(i + 1) % masts.length];
    garland(p, x, 4.5, z, bx, 4.5, bz, 0.9, 0.8);
  });
  path(k, [p.at(-4, -10), p.at(-3, -24), p.at(-9, -35.4)], 3, 0xb7a986);
  path(k, [p.at(-9, -35.4), p.at(9.6, -36.8)], 3.4, 0xb7a986);

  // karuzela łańcuchowa
  const cx = -28, cz = 40;
  k.as(Skin.Plank, () => p.cyl(3, 3.1, 0.4, cx, 0, cz, 0x7a2018, 24));
  p.cyl(0.36, 0.42, 6.4, cx, 0.3, cz, 0xf1ead2, 14);
  for (let i = 0; i < 6; i++) p.cyl(0.44, 0.44, 0.24, cx, 0.8 + i * 0.9, cz, FAIR[i], 14);
  p.k.round_block(...p.at(cx, cz), 3.1);
  {
    const kit = new Kit(null as unknown as CollisionWorld, []), c = new Spot(kit, 0, 0, 0, 0);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.283;
      c.geo(new THREE.CylinderGeometry(0.2, 4.4, 1.5, 1, 1, true, a, 6.283 / 16), i % 2 ? 0xc0463a : 0xf1ead2, 0, 0.8, 0);
      c.geo(new THREE.CylinderGeometry(4.4, 0.4, 0.4, 1, 1, true, a, 6.283 / 16), i % 2 ? 0xe0b02c : 0x2f6b8c, 0, -0.1, 0);
      glow(c, 0.12, 0.12, 0.12, Math.cos(a) * 4.4, 0, Math.sin(a) * 4.4, i % 2 ? 0xffd86a : 0xff8a6a);
      if (i % 2) continue;
      // krzesełko odchylone siłą odśrodkową
      const ox = Math.cos(a), oz = Math.sin(a), tx = -oz, tz = ox;
      for (const e of [-0.22, 0.22]) c.beam(ox * 3.8 + tx * e, 0, oz * 3.8 + tz * e, ox * 5.4 + tx * e, -3.4, oz * 5.4 + tz * e, 0.014, 0xb9bfbd, 4);
      c.geo(new THREE.BoxGeometry(0.42, 0.06, 0.5).rotateY(-a), FAIR[(i / 2) % 6], ox * 5.45, -3.5, oz * 5.45);
      c.geo(new THREE.BoxGeometry(0.06, 0.5, 0.5).rotateY(-a), FAIR[(i / 2) % 6], ox * 5.66, -3.2, oz * 5.66);
    }
    const r = kit.finish(s.mats);
    r.position.set(...world(p, cx, 6.3, cz));
    s.root.add(r);
    s.spin.push({ o: r, axis: 'y', speed: 0.55 });
  }
  sign(['KARUZELA', 'dorośli też mogą, płaczą taniej'], cx + 5.4, 1.6, cz - 6, 2.6, 0.7, '#2f6b8c', '#f6e6b8', 0.6 + Math.PI);
  p.beam(cx + 5.4, 0, cz - 5.9, cx + 5.4, 1.3, cz - 5.9, 0.05, DARK, 6);
}

const DRAW: Record<VillageId, (s: Scene) => void> = { kamionka, lipowiec, borki, zarzecze, brzozowka, jodlow, solny_dol: solnyDol, podgorze };

export function buildVillageSpots(collision: CollisionWorld): { group: THREE.Group; update(t: number, px: number, pz: number): void } {
  const group = new THREE.Group();
  group.name = 'wsie';
  const std = (extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial => applyAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, ...extra }));
  const mats: Mats = { solid: weatherMaterial(std()), glow: applyAtmosphere(new THREE.MeshBasicMaterial({ vertexColors: true })), water: applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0x2c4238, roughness: 0.16, metalness: 0.15, transparent: true, opacity: 0.94 })) };

  interface Built { v: VillagePlan; root: THREE.Group; signs: THREE.Group; before: THREE.Group; after: THREE.Group; spin: Scene['spin']; balls: THREE.Mesh[] }
  const build = (v: VillagePlan): Built => {
    const root = new THREE.Group(), signs = new THREE.Group(), before = new THREE.Group(), after = new THREE.Group();
    root.name = `wies-${v.id}`;
    const spot = (): Spot => new Spot(new Kit(collision, []), v.x, v.z);
    const p = spot(), b = spot(), a = spot();
    const plate = (into: THREE.Group): Put => (lines, lx, up, lz, w, h, bg, fg, turn = 0) => {
      const t = textPlane(lines, w, h, bg, fg);
      t.mat.dispose();
      const mat = applyAtmosphere(new THREE.MeshStandardMaterial({ map: t.tex, roughness: 0.8, emissive: 0xffffff, emissiveMap: t.tex, emissiveIntensity: 0.16 }));
      const m = new THREE.Mesh(t.geo, mat);
      m.position.set(...world(p, lx, up, lz));
      m.rotation.y = turn;
      m.updateMatrix();
      m.matrixAutoUpdate = false;
      into.add(m);
    };
    const scene: Scene = { p, sign: plate(signs), before: b, after: a, beforeSign: plate(before), afterSign: plate(after), root, spin: [], mats };
    DRAW[v.id](scene);
    before.add(b.k.finish(mats));
    after.add(a.k.finish(mats));
    after.visible = false;
    const balls: THREE.Mesh[] = [];
    if (v.id === 'jodlow') {
      const geo = new THREE.SphereGeometry(0.17, 18, 12);
      BAUBLES.forEach(([x, z], i) => {
        const hex = [0xd83a3a, 0xe0b02c, 0x3a7ad0, 0x4aa05a, 0xd06ab0, 0xe07a2a, 0x6ac0d0, 0xf0ece0][i];
        const m = new THREE.Mesh(geo, applyAtmosphere(new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.4 })));
        m.position.set(...world(p, x, 0.22, z));
        balls.push(m);
        root.add(m);
      });
    }
    root.add(p.k.finish(mats), signs, before, after);
    group.add(root);
    return { v, root, signs, before, after, spin: scene.spin, balls };
  };
  const built = VILLAGES.map(build);
  let shown = -1;

  return {
    group,
    update(t, px, pz) {
      for (const b of built) {
        const d = Math.hypot(px - b.v.x, pz - b.v.z);
        b.root.visible = d < 1500;
        if (!b.root.visible) continue;
        b.signs.visible = d < 330;
        const done = !!villageScene.flags[villageFlag(b.v.id, 'gotowe')];
        b.after.visible = done;
        b.before.visible = !done;
        for (const s of b.spin) s.o.rotation[s.axis] = t * s.speed;
        if (b.balls.length && shown !== villageScene.baubles) {
          shown = villageScene.baubles;
          b.balls.forEach((m, i) => {
            const hung = (shown >> i) & 1, [x, z] = BAUBLES[i];
            if (hung) {
              const a = i * 0.785 + 0.4, u = 0.12 + (i % 4) * 0.17, r = 5.7 * (1 - u) ** 0.85 + 0.55;
              m.position.set(b.v.x + Math.cos(a) * r, getTerrainHeight(b.v.x, b.v.z) + 1.7 + u * 16, b.v.z - 38 + Math.sin(a) * r);
              m.scale.setScalar(2.2);
            } else {
              m.position.set(b.v.x + x, getTerrainHeight(b.v.x + x, b.v.z + z) + 0.22, b.v.z + z);
              m.scale.setScalar(1);
            }
          });
        }
      }
    },
  };
}
