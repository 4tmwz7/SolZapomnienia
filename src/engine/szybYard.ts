/**
 * szybYard.ts — obejścia Osady Szyb-7: ścieżki do drzwi, ogródki za płotami, skwer z lipami, pranie
 * przy barakach, stoły przed świetlicą i graty przy kopalni. Domy i ulice stawia HighwayZoneBuilder.
 */

import * as THREE from 'three';
import { GROUND, type CollisionWorld } from './Collision';
import { treadRect } from './footprints';
import type { TreeItem } from './landTrees';
import { Spot, barrel, crate, garden, hedge, laundry, path, pickets, picnic, poles, rails, saltCart, trailer } from './placeProps';
import { blob, type Kit } from './wildKit';
import { hash2 } from './wildTerrain';

/** Uliczki i place wysypane żwirem: x0, x1, z0, z1, wysokość nad gruntem. */
export const YARD_SLABS: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [-58, -1, -2484.5, -2479.5, 0.015], [19, 39, -2487.5, -2482.5, 0.015], [-2, 22, -2520, -2487, 0.01], [22, 92, -2508.5, -2501.5, 0.02],
  [-36, -2, -2534, -2529, 0.02], [22, 52, -2534, -2529, 0.02], [82, 92, -2513, -2497, 0.025],
];

/** Postacie, znaleziska i przystanki: tu nie może stanąć żadna bryła. */
const KEEP: ReadonlyArray<readonly [number, number]> = [[-24, -2468], [34, -2485], [-20.5, -2464], [30.5, -2481], [-6, -2435], [10, -2455], [76, -2505], [84, -2505]];

/** Odległość od żwiru i asfaltu osady; ujemna wewnątrz. */
export function yardGap(x: number, z: number): number {
  let d = Math.min(Math.hypot(x - 10, z + 2475) - 12, Math.max(Math.abs(x - 10) - 7, z < -2463.5 ? -2463.5 - z : 0));
  for (const [x0, x1, z0, z1] of YARD_SLABS) d = Math.min(d, Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)));
  return d;
}

/** Drzewa osady; dołączają do lasu strefy, więc nie kosztują osobnego rysowania. */
export function yardTrees(): Array<Omit<TreeItem, 'y'>> {
  const out: Array<Omit<TreeItem, 'y'>> = [];
  const put = (kind: TreeItem['kind'], s: number, ...at: Array<[number, number]>): void => at.forEach(([x, z], i) => out.push({ x, z, s: s * (0.9 + hash2(i, x, 31) * 0.25), kind }));
  put('lipa', 0.8, [-5, -2523], [25, -2523], [-6, -2500], [26, -2495], [-6, -2511], [26, -2512]);
  put('brzoza', 0.9, [-20, -2495], [-24, -2499], [-30, -2494], [60, -2520], [66, -2523], [-54, -2464], [28, -2440], [-22, -2441], [-28, -2438]);
  put('jablon', 1, [-51, -2473], [-55, -2467], [-71, -2499], [-8, -2551], [-15, -2553]);
  return out;
}

export function furnishSzyb(k: Kit, collision: CollisionWorld): void {
  for (const [x0, x1, z0, z1] of YARD_SLABS) treadRect((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, 0);
  treadRect(10, -2445, 7.4, 18, 0);
  treadRect(10, -2475, 12.2, 12.2, 0);
  const free = (x: number, z: number, r: number): boolean =>
    KEEP.every(([a, b]) => Math.hypot(x - a, z - b) > r + 1.6) && !collision.resolveCircle(x, z, r, GROUND);
  const tryAt = (x: number, z: number, r: number, draw: () => void): void => {
    if (free(x, z, r)) draw();
  };

  // ── ścieżki od drzwi do uliczek ──
  path(k, [[-30.4, -2468], [-27.5, -2472], [-27, -2479.6]], 1.5);
  path(k, [[-57, -2450], [-52.5, -2453], [-47, -2466], [-46, -2479.6]], 1.4);
  path(k, [[-61, -2486], [-58, -2483]], 1.6);
  path(k, [[-38.5, -2520], [-33, -2522], [-31, -2529.2]], 2);
  path(k, [[-26, -2540.5], [-26, -2533.8]], 1.6);
  path(k, [[40, -2539.5], [40, -2533.8]], 1.8);
  path(k, [[42.4, -2450], [34, -2451], [18, -2452]], 1.6);
  path(k, [[-2, -2512], [-14, -2515], [-33, -2519]], 1.5);

  // ── ogródki za płotami, każdy z furtką ──
  const plot = (x: number, z: number, w: number, d: number, gate: number, seed: number): void => {
    if (!free(x, z, Math.min(w, d) / 2)) return;
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    const run = (ax: number, az: number, bx: number, bz: number, open: boolean): void => {
      if (!open) return pickets(k, [[ax, az], [bx, bz]], 0xa89c84);
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l;
      pickets(k, [[ax, az], [mx - ux * 0.7, mz - uz * 0.7]], 0xa89c84);
      pickets(k, [[mx + ux * 0.7, mz + uz * 0.7], [bx, bz]], 0xa89c84);
    };
    run(x0, z1, x1, z1, gate === 0);
    run(x1, z1, x1, z0, gate === 1);
    run(x1, z0, x0, z0, gate === 2);
    run(x0, z0, x0, z1, gate === 3);
    garden(k, x, z + 0.3, w - 2.2, d - 3, seed);
  };
  plot(-51, -2443, 10, 8, 0, 11);
  plot(-66, -2497.5, 11, 9, 1, 12);
  plot(-12.5, -2546, 10, 9, 0, 13);
  plot(-47, -2470, 7, 7, 1, 14);
  plot(62, -2541, 11, 8, 3, 15);

  // ── plac: żywopłoty z przerwami, klomby przed pomnikiem, ławki w cieniu lip ──
  for (const s of [-1, 1]) {
    const x = 10 + s * 12.8;
    hedge(k, x, -2492, x, -2499.5, 0.75, 0.7);
    if (s < 0) hedge(k, x, -2518.5, x, -2520.5, 0.75, 0.7);
    else hedge(k, x, -2513, x, -2519.5, 0.75, 0.7);
  }
  hedge(k, -2, -2520.8, 5, -2520.8, 0.75, 0.7);
  hedge(k, 15, -2520.8, 22, -2520.8, 0.75, 0.7);
  for (const s of [-1, 1]) {
    const x = 10 + s * 5.2, z = -2512;
    tryAt(x, z, 1.3, () => {
      k.cyl(1.35, 1.45, 0.24, x, k.h(x, z) - 0.03, z, 0x9a9488, 16);
      k.cyl(1.2, 1.2, 0.06, x, k.h(x, z) + 0.2, z, 0x3c2f22, 16);
      for (let i = 0; i < 26; i++) {
        const a = i * 2.4, r = 1.08 * Math.sqrt((i + 0.5) / 26), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, y = k.h(x, z) + 0.26;
        k.add(blob(0.13, 0, 0.4, i), 0x56763a, px, y + 0.06, pz);
        k.add(new THREE.IcosahedronGeometry(0.075, 0), [0xc03a30, 0xe0b23a, 0xf0ead8][Math.floor(r * 2.6)], px, y + 0.22, pz);
      }
      k.round_block(x, z, 1.45);
    });
  }

  // ── dyrekcja: żywopłot wzdłuż frontu i stojak z rowerami ──
  hedge(k, 36.6, -2478.4, 36.6, -2481.8, 0.7, 0.6);
  hedge(k, 36.6, -2489.4, 36.6, -2492.4, 0.7, 0.6);
  tryAt(42, -2495.5, 1.2, () => {
    const s = new Spot(k, 42, -2495.5);
    for (let i = 0; i < 6; i++) {
      s.beam(-1.5 + i * 0.6, 0, -0.35, -1.5 + i * 0.6, 0.62, 0, 0.02, 0x565b5c, 5);
      s.beam(-1.5 + i * 0.6, 0.62, 0, -1.5 + i * 0.6, 0, 0.35, 0.02, 0x565b5c, 5);
    }
    s.beam(-1.6, 0.05, 0, 1.6, 0.05, 0, 0.025, 0x565b5c, 5);
    s.solid(1.6, 0.4);
  });

  // ── świetlica, baraki, opał ──
  for (const [x, z, ry] of [[-31, -2512, 0.3], [-24, -2523.5, -0.2], [33, -2525, 0.1]] as const) tryAt(x, z, 1.6, () => picnic(k, x, z, ry));
  for (const [x, z, ry] of [[56, -2531.5, 1.57], [47, -2441.5, 0], [-20, -2551, 0.1]] as const) tryAt(x, z, 1.5, () => laundry(k, x, z, ry, Math.abs(x)));
  const wood = (x: number, z: number, ry: number, n: number): void => tryAt(x, z, 1.4, () => {
    const s = new Spot(k, x, z, ry);
    for (let r = 0; r < 4; r++) for (let i = 0; i < n; i++) {
      const [px, pz] = s.at((i - (n - 1) / 2) * 0.27 + (r % 2 ? 0.13 : 0), 0);
      k.add(new THREE.CylinderGeometry(0.125, 0.125, 0.9, 7).rotateX(Math.PI / 2), hash2(i, r, 6) < 0.5 ? 0x8a6a48 : 0x74573a, px, s.y + 0.13 + r * 0.22, pz, ry);
    }
    for (const e of [-1, 1]) s.box(0.09, 1.25, 0.09, e * (n * 0.135 + 0.14), 0, 0, 0x4a3524);
    s.box(n * 0.27 + 0.7, 0.05, 1.3, 0, 1.18, 0, 0x5c564e);
    s.solid(n * 0.14 + 0.2, 0.5);
  });
  wood(-36, -2461.5, 0, 9);
  wood(-66.5, -2442.5, 0, 7);
  wood(29, -2550, 0, 10);
  wood(-34, -2550.5, 0, 6);

  // ── zaplecze kopalni ──
  for (const [x, z, hex] of [[72, -2513, 0x3f5a6a], [73.1, -2513.6, 0x7a3a2c], [72.3, -2514.3, 0x3f5a6a], [79, -2496, 0x6a5a34]] as const) tryAt(x, z, 0.4, () => barrel(k, x, z, hex));
  for (const [x, z, s, ry] of [[66, -2515, 1.1, 0.2], [67.4, -2515.4, 0.9, 0.6], [66.4, -2516.7, 0.8, 0]] as const) tryAt(x, z, s * 0.7, () => crate(k, x, z, s, ry));
  tryAt(75, -2493, 2.4, () => trailer(k, 75, -2493, 0.25, 0x5a6a54));
  if (free(66, -2489, 1.5) && free(74, -2486, 1.5)) {
    rails(k, 62, -2488, 78, -2486);
    saltCart(k, 67, -2487.4, 1.45);
    saltCart(k, 71, -2486.9, 1.45);
  }
  poles(k, [[-62, -2476.5], [-34, -2476.5], [-10, -2489], [28, -2498.5], [56, -2498.5], [80, -2518]].filter(([x, z]) => free(x, z, 0.3)) as Array<[number, number]>);
}
