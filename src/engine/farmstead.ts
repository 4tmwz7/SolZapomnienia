/**
 * farmstead.ts — gospodarstwo „Złoty Kłos”, siedziba firmy rolniczej: silosy z podajnikiem, stodoła
 * z wiatą, dom z ogródkiem, park maszyn i pastwisko. Plac wylewa ChunkBuilder, reszta stoi w jednej siatce.
 */

import * as THREE from 'three';
import type { CollisionWorld } from './Collision';
import { applyAtmosphere } from './Shaders';
import { bale, barrel, combine, crate, garden, laundry, path, pickets, poles, Spot, tractor, trailer } from './placeProps';
import { cow, fence } from './wildPlaces';
import { Skin, weatherMaterial } from './weathering';
import { Kit } from './wildKit';
import { hash2 } from './wildTerrain';

const STEEL = 0xb9bfbd;

function silo(k: Kit, x: number, z: number, h: number): void {
  const p = new Spot(k, x, z), r = 4.4;
  p.cyl(r + 0.35, r + 0.45, 0.6, 0, -0.25, 0, 0x8a867c, 24);
  p.cyl(r, r, h, 0, 0.3, 0, STEEL, 28);
  // blacha falista: płytkie pierścienie co 60 cm, co czwarty grubszy
  for (let i = 0; i * 0.6 < h - 0.3; i++) p.geo(new THREE.CylinderGeometry(r + 0.05, r + 0.05, 0.16, 28, 1, true), i % 4 ? 0xaab1b0 : 0x8f9796, 0, 0.6 + i * 0.6, 0);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    p.beam(Math.cos(a) * (r + 0.07), 0.3, Math.sin(a) * (r + 0.07), Math.cos(a) * (r + 0.07), h + 0.3, Math.sin(a) * (r + 0.07), 0.05, 0x8a9291, 4);
  }
  p.cyl(0.55, r + 0.25, 2.5, 0, h + 0.28, 0, 0xa3aaa8, 28);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    p.beam(Math.cos(a) * (r + 0.2), h + 0.36, Math.sin(a) * (r + 0.2), Math.cos(a) * 0.5, h + 2.84, Math.sin(a) * 0.5, 0.04, 0x8a9291, 4);
  }
  p.cyl(0.6, 0.6, 0.6, 0, h + 2.7, 0, 0x7f8786, 12);
  // drabina w koszu od strony placu
  for (const s of [-0.24, 0.24]) p.beam(s, 0.3, r + 0.3, s, h + 1, r + 0.3, 0.03, 0x4a4f50, 5);
  for (let y = 0.7; y < h + 0.8; y += 0.4) p.beam(-0.24, y, r + 0.3, 0.24, y, r + 0.3, 0.018, 0x4a4f50, 4);
  for (let y = 3; y < h + 1; y += 1.6) p.geo(new THREE.TorusGeometry(0.42, 0.02, 4, 12, Math.PI).rotateX(Math.PI / 2), 0x4a4f50, 0, y, r + 0.32);
  p.box(1, 1.9, 0.12, -1.6, 0.35, r - 0.32, 0x6a7270);
  k.round_block(x, z, r + 0.5);
}

function barn(k: Kit, x: number, z: number): void {
  const p = new Spot(k, x, z), w = 24, d = 15, h = 5.6;
  k.as(Skin.Brick, () => p.box(w, 1.5, d, 0, -0.3, 0, 0x8a4a38));
  k.as(Skin.Plank, () => {
    p.box(w - 0.2, h - 1.2, d - 0.2, 0, 1.2, 0, 0x7a3a2c);
    k.gables(w - 0.4, 4.4, d, x, p.y + h, z, 0x7a3a2c);
  });
  k.roof(w + 1.4, 4.5, d + 1.6, x, p.y + h - 0.05, z, 0x5b5852);
  // słupy, zastrzały i wrota przesuwne na szynie
  for (let i = 0; i <= 6; i++) for (const s of [-1, 1]) p.box(0.24, h - 1.2, 0.18, -w / 2 + (i * w) / 6, 1.2, s * (d / 2 - 0.02), 0x4a2a20);
  const f = d / 2;
  for (const [dx, open] of [[-6, 0], [6, 1]] as const) {
    p.box(5.2, 4.3, 0.12, dx, 0.1, f + 0.02, open ? 0x17120f : 0x4a2a20);
    k.as(Skin.Plank, () => {
      for (const s of [-1, 1]) {
        const at = dx + s * (open ? 3.9 : 1.3);
        p.box(2.56, 4.3, 0.1, at, 0.1, f + 0.16, 0x3f5a48);
        p.beam(at - 1.2, 0.3, f + 0.24, at + 1.2, 4.2, f + 0.24, 0.06, 0xd8d0bc, 4);
        for (const y of [0.25, 2.2, 4.25]) p.box(2.56, 0.14, 0.05, at, y, f + 0.22, 0xd8d0bc);
      }
    });
    p.box(11, 0.12, 0.12, dx, 4.5, f + 0.2, 0x3c4144);
  }
  // wrota od pola, okienka, luk na siano z wyciągiem
  p.box(4.6, 4, 0.1, 0, 0.1, -f - 0.02, 0x4a2a20);
  for (const s of [-1, 1]) {
    for (const dz of [-4.4, 0, 4.4]) {
      p.box(0.1, 0.9, 1.3, s * (w / 2 - 0.03), 2.6, dz, 0xd8d0bc);
      p.box(0.06, 0.7, 1.1, s * (w / 2 + 0.03), 2.7, dz, 0x2c3840);
    }
    p.box(0.1, 1.5, 1.5, s * (w / 2 - 0.12), 6.4, 0, 0x2a1f18);
    p.beam(s * (w / 2 - 0.3), 8.4, 0, s * (w / 2 + 1.2), 8.4, 0, 0.09, 0x3c4144);
  }
  for (const dx of [-7, 0, 7]) {
    p.box(1, 0.9, 1, dx, h + 4.1, 0, 0x7a7770);
    p.cyl(0.05, 0.85, 0.5, dx, h + 5, 0, 0x55524c, 4);
  }
  for (const s of [-1, 1]) p.k.glow(0.3, 0.26, 0.3, x + s * 0.01 + (s > 0 ? 6 : -6), p.y + 4.75, z + f + 0.35, 0xffd9a0);
  p.solid(w / 2, d / 2);
}

export function buildFarmstead(collision: CollisionWorld, X: number, Z: number): { group: THREE.Group; update(px: number, pz: number): void } {
  const k = new Kit(collision, []);

  // ── silosy, podajnik i suszarnia ──
  for (const [dx, h] of [[-31, 15], [-20.5, 15], [-10, 12]] as const) silo(k, X + dx, Z - 13, h);
  const t = new Spot(k, X - 20.5, Z - 20.5);
  for (const [a, b] of [[-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9]] as const) t.beam(a, 0, b, a, 21, b, 0.09, 0x6a7270);
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) {
    t.beam(-0.9, i * 3, s * 0.9, 0.9, i * 3 + 3, s * 0.9, 0.045, 0x6a7270, 4);
    t.beam(s * 0.9, i * 3, 0.9, s * 0.9, i * 3 + 3, -0.9, 0.045, 0x6a7270, 4);
  }
  t.box(0.9, 21.4, 0.6, 0, 0, 0, 0x9a6a2e);
  t.box(2.6, 1.6, 2.6, 0, 20.6, 0, 0x8f9796);
  t.solid(1.2, 1.2);
  for (const dx of [-10.5, 0, 10.5]) t.beam(0, 21, 0, dx, dx > 5 ? 15.4 : 18.4, 7.5, 0.24, 0xa3aaa8, 8);
  const s = new Spot(k, X - 33.5, Z - 2.6);
  k.as(Skin.Concrete, () => s.box(4.2, 3, 3.6, 0, -0.1, 0, 0xa7a294));
  s.box(4.6, 0.16, 4, 0, 2.9, 0, 0x55524c);
  s.box(1, 2, 0.08, -1, 0.1, 1.82, 0x5a3a26);
  for (let i = 0; i < 6; i++) s.box(1.1, 0.05, 0.1, 1, 1.2 + i * 0.16, 1.83, 0x55595c);
  s.cyl(0.22, 0.22, 2.2, 1.2, 3, -0.8, 0x7f8786, 10);
  s.solid(2.1, 1.8);

  // ── stodoła i wiata z belami ──
  barn(k, X + 24, Z - 9);
  const w = new Spot(k, X + 24, Z - 21.5);
  for (let i = 0; i <= 4; i++) {
    w.box(0.24, 3.6, 0.24, -11 + i * 5.5, 0, -2.4, 0x6b4a30);
    k.round_block(X + 13 + i * 5.5, Z - 23.9, 0.2);
  }
  k.as(Skin.Tile, () => w.geo(new THREE.BoxGeometry(24, 0.12, 6.2).rotateX(-0.16), 0x55524c, 0, 4, 0));
  for (let i = 0; i < 12; i++) {
    const row = Math.floor(i / 7), bx = X + 14.4 + (i % 7) * 1.62 + row * 0.8;
    bale(k, bx, Z - 21, Math.PI / 2, row * 1.3);
  }

  // ── dom z ogródkiem i podwórkiem ──
  k.house(X - 27, Z + 13.5, 13, 3.6, 8.5, 0xe2d6b8, 0x8a4a38, Math.PI / 2, 0.5);
  const gate = (ax: number, az: number, bx: number, bz: number): void => pickets(k, [[ax, az], [bx, bz]]);
  gate(X - 47, Z + 4, X - 33, Z + 4);
  gate(X - 47, Z + 4, X - 47, Z + 24);
  gate(X - 47, Z + 24, X - 21, Z + 24);
  gate(X - 21, Z + 24, X - 21, Z + 20.5);
  garden(k, X - 40, Z + 15, 9, 13, 31);
  path(k, [[X - 21.4, Z + 14.5], [X - 12, Z + 13], [X - 4, Z + 12]], 1.7);
  laundry(k, X - 36, Z + 26.6, 0, 3);
  const well = new Spot(k, X - 15, Z + 19);
  k.as(Skin.Concrete, () => well.cyl(0.8, 0.85, 0.95, 0, -0.1, 0, 0x9a948a, 14));
  well.cyl(0.62, 0.62, 0.03, 0, 0.85, 0, 0x16201f, 14);
  for (const e of [-1, 1]) well.beam(e * 0.85, 0, 0, e * 0.85, 2, 0, 0.06, 0x6b4a30);
  well.beam(-0.85, 1.6, 0, 0.85, 1.6, 0, 0.09, 0x8a6a48, 8);
  k.roof(2.3, 0.7, 1.7, X - 15, well.y + 1.95, Z + 19, 0x8a4a38);
  k.round_block(X - 15, Z + 19, 0.95);
  // buda, kurnik z wybiegiem
  const dog = new Spot(k, X - 18.6, Z + 7.2, Math.PI / 2);
  k.as(Skin.Plank, () => dog.box(0.9, 0.7, 1.1, 0, 0, 0, 0x8a6a48));
  dog.box(0.4, 0.45, 0.02, 0, 0.05, 0.56, 0x17120f);
  k.roof(1.2, 0.4, 1.3, X - 18.6, dog.y + 0.68, Z + 7.2, 0x5b5852);
  dog.solid(0.5, 0.6);

  // ── park maszyn ──
  tractor(k, X + 13, Z + 8.5, Math.PI + 0.15, 0xb03a30);
  tractor(k, X + 18.5, Z + 9.2, -0.1, 0x3f7a58);
  trailer(k, X + 13.7, Z + 14.4, Math.PI + 0.15, 0x4a6a4a);
  trailer(k, X + 33.6, Z + 6.5, 1.5, 0x8a4a34);
  combine(k, X + 27, Z + 13, 0.5);
  // pług trzyskibowy
  const pl = new Spot(k, X + 19.4, Z + 15.6, 0.4);
  pl.beam(-0.6, 0.75, -1.1, 0.7, 0.75, 1.2, 0.07, 0x3f7a58);
  for (let i = 0; i < 3; i++) {
    pl.beam(-0.5 + i * 0.5, 0.75, -0.9 + i * 0.85, -0.5 + i * 0.5, 0.2, -0.8 + i * 0.85, 0.05, 0x3c4144);
    pl.geo(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 10, 1, false, 0, 1.7).rotateX(Math.PI / 2).rotateY(0.6), 0x9aa09f, -0.5 + i * 0.5, 0.05, -0.75 + i * 0.85);
  }
  pl.solid(0.8, 1.3);
  // zbiornik paliwa na nogach, beczki, skrzynie
  const fuel = new Spot(k, X + 35.5, Z + 14.5, Math.PI / 2);
  fuel.geo(new THREE.CapsuleGeometry(0.75, 2.2, 6, 14).rotateX(Math.PI / 2), 0xd8d2bd, 0, 2.2, 0);
  for (const a of [-0.55, 0.55]) for (const b of [-0.9, 0.9]) fuel.beam(a, 0, b, a * 0.8, 1.7, b, 0.06, 0x3c4144);
  fuel.box(0.5, 1.1, 0.4, 1, 0, 0, 0xb03a30);
  fuel.solid(1.1, 1.8);
  for (const [dx, dz, hex] of [[35.4, 10.8, 0x3f5a6a], [36.2, 11.1, 0x7a3a2c], [35.7, 10, 0x3f5a6a]] as const) barrel(k, X + dx, Z + dz, hex);
  for (const [dx, dz, e, ry] of [[9.6, 0.4, 1, 0.1], [9.2, 1.7, 0.8, 0.5]] as const) crate(k, X + dx, Z + dz, e, ry);
  for (let i = 0; i < 9; i++) bale(k, X + 42 + (i % 3) * 1.9, Z - 18 + Math.floor(i / 3) * 2.3, hash2(i, 7, 3) * 0.3);

  // ── pastwisko ──
  fence(k, [[X + 41, Z + 2], [X + 66, Z + 2], [X + 66, Z + 27], [X + 41, Z + 27], [X + 41, Z + 16]], 0x7a6248);
  for (let i = 0; i < 6; i++) cow(k, X + 45 + hash2(i, 61) * 17, Z + 6 + hash2(i, 62) * 17, hash2(i, 63) * 6.28, i);
  const tr = new Spot(k, X + 52, Z + 25);
  k.as(Skin.Concrete, () => tr.box(5, 0.5, 0.9, 0, 0, 0, 0x8a867c));
  tr.box(4.7, 0.04, 0.6, 0, 0.47, 0, 0x4a6a70);
  tr.solid(2.5, 0.5);
  poles(k, [[X + 6, Z + 44], [X + 6, Z + 22], [X + 7, Z - 2], [X + 7, Z - 26]]);

  const group = new THREE.Group();
  group.name = 'zloty-klos';
  const std = (): THREE.MeshStandardMaterial => applyAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }));
  group.add(k.finish({ solid: weatherMaterial(std()), glow: applyAtmosphere(new THREE.MeshBasicMaterial({ vertexColors: true })), water: std() }));
  const update = (px: number, pz: number): void => {
    group.visible = Math.hypot(px - X, pz - Z) < 1500;
  };
  return { group, update };
}
