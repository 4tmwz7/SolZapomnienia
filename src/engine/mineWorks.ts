/**
 * mineWorks.ts — co stoi i kto pracuje w wielkich grotach Kopalni S-47.
 *
 * Każdy rodzaj groty ma swoją funkcję: wyrobisko z wiaduktem i taśmociągiem, jezioro z kamiennym mostem,
 * kaplica, kryształy, las filarów, osada górnicza i Komora Przebicia. Współrzędne są lokalne: środek groty,
 * wysokość 0 = poziom torów.
 */

import * as THREE from 'three';
import type { CavernCtx, MinerAct } from './mineCaverns';
import { crystalGeometry, field, makeRng, mat4, merge, smooth, surface, TEX } from './mineKit';
import { cavernDome, cavernQ, PIT_FLOOR, PIT_RIM, rockNoise, TOWN_STREETS } from './mineLevels';

type V3 = readonly [number, number, number];

const SODIUM = 0xffb76a;
const COOL = 0xdfeaff;
const TEAL = 0x58e0cc;

/** Punkt na obrysie względnym `q` pod kątem `a` (stopnie). */
function polar(ctx: CavernCtx, a: number, q: number): [number, number] {
  const r = (a * Math.PI) / 180;
  return [Math.cos(r) * q * (ctx.c.w / 2), Math.sin(r) * q * (ctx.c.d / 2)];
}

// ─────────────────────────────────────────────────────────────────────────────
//  Części wspólne
// ─────────────────────────────────────────────────────────────────────────────

/** Hałda urobku: niska kopa z bryłami. */
export function heap(ctx: CavernCtx, x: number, z: number, rad: number): void {
  const { k, m, rnd } = ctx;
  const y = ctx.ground(x, z);
  const g = new THREE.ConeGeometry(rad, rad * 0.6, 20, 5);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < rad * 0.29) p.setXYZ(i, p.getX(i) * (0.88 + rnd() * 0.24), p.getY(i) + (rnd() - 0.5) * 0.13 * rad, p.getZ(i) * (0.88 + rnd() * 0.24));
  k.geo(m.rock, g, mat4(x, y + rad * 0.28, z, rnd() * 6));
  for (let i = 0; i < 18; i++) {
    const a = rnd() * Math.PI * 2, d = rad * (0.7 + rnd() * 0.5), s = 0.12 + rnd() * 0.3;
    k.geo(m.rock, new THREE.DodecahedronGeometry(s, 0), mat4(x + Math.cos(a) * d, ctx.ground(x + Math.cos(a) * d, z + Math.sin(a) * d) + s * 0.4, z + Math.sin(a) * d, rnd() * 6));
  }
  ctx.block(x, z, rad * 1.5, rad * 1.5);
}

export function boxes(ctx: CavernCtx, x: number, z: number, n: number, ry = 0): void {
  const { k, m, rnd } = ctx;
  const c = Math.cos(ry), s = Math.sin(ry);
  for (let i = 0; i < n; i++) {
    const col = i % 3, lay = Math.floor(i / 3);
    const dx = (col - 1) * 1.25 + (lay % 2) * 0.3, px = x + dx * c, pz = z - dx * s;
    const y = ctx.ground(px, pz) + lay * 0.66;
    k.box(m.woodH, 1.12, 0.62, 0.7, px, y, pz, { ry: ry + (rnd() - 0.5) * 0.12 });
    k.box(m.wood, 1.18, 0.07, 0.76, px, y + 0.5, pz, { ry });
  }
  ctx.block(x, z, 3.6, 1.6);
}

export function barrels(ctx: CavernCtx, x: number, z: number, n: number): void {
  const { k, m, rnd } = ctx;
  for (let i = 0; i < n; i++) {
    const px = x + (i % 3) * 0.72, pz = z + Math.floor(i / 3) * 0.7 + rnd() * 0.08, y = ctx.ground(px, pz);
    const mat = i % 4 === 0 ? m.rust : m.blue;
    k.cyl(mat, 0.3, 0.3, 0.9, px, y + 0.45, pz, { seg: 14 });
    for (const h of [0.04, 0.45, 0.87]) k.cyl(mat, 0.325, 0.325, 0.05, px, y + h, pz, { seg: 14 });
  }
  ctx.block(x + 0.72, z + 0.35, 2.2, 1.5);
}

/** Girlanda żarówek na słupkach wzdłuż punktów; co któraś lampa świeci naprawdę. */
export function garland(ctx: CavernCtx, pts: Array<[number, number]>, h = 3.1, every = 3): void {
  const { k, m } = ctx;
  let prev: V3 | null = null;
  pts.forEach(([x, z], i) => {
    const y = ctx.ground(x, z);
    k.box(m.wood, 0.13, h + 0.5, 0.13, x, y - 0.3, z);
    const top: V3 = [x, y + h, z];
    k.ball(m.bulb, 0.13, x, y + h - 0.28, z);
    k.cyl(m.green, 0.07, 0.3, 0.14, x, y + h - 0.13, z, { seg: 10, open: true });
    if (i % every === 0) ctx.light(x, y + h - 0.5, z, SODIUM, 70, 26);
    if (prev) {
      // kabel zwisa między słupkami, w połowie wisi dodatkowa żarówka
      const mid: V3 = [(prev[0] + top[0]) / 2, (prev[1] + top[1]) / 2 - 0.55, (prev[2] + top[2]) / 2];
      ctx.strut(m.black, prev, mid, 0.035);
      ctx.strut(m.black, mid, top, 0.035);
      k.ball(m.bulb, 0.1, mid[0], mid[1] - 0.12, mid[2]);
    }
    prev = top;
  });
}

/** Barierka z desek przy krawędzi. `gap` pomija odcinki, którędy schodzi droga. */
function fence(ctx: CavernCtx, pts: Array<[number, number]>, gap: (x: number, z: number) => boolean): void {
  const { k, m } = ctx;
  let prev: V3 | null = null;
  for (const [x, z] of pts) {
    if (gap(x, z)) { prev = null; continue; }
    const y = ctx.ground(x, z);
    k.box(m.wood, 0.12, 1.35, 0.12, x, y - 0.25, z);
    const at: V3 = [x, y, z];
    if (prev && Math.abs(prev[1] - y) < 1.2) for (const h of [0.55, 1.02]) ctx.strut(m.woodH, [prev[0], prev[1] + h, prev[2]], [x, y + h, z], 0.05, 0.13);
    prev = at;
  }
}

let wagonParts: { tub: THREE.BufferGeometry; load: THREE.BufferGeometry } | null = null;

/** Lekki wózek: koleba na ramie i czterech kołach, z ładunkiem brył. */
export function wagonGeometry(): { tub: THREE.BufferGeometry; load: THREE.BufferGeometry } {
  if (wagonParts) return wagonParts;
  const s = new THREE.Shape([[-0.62, 1.28], [-0.56, 0.9], [-0.32, 0.55], [0.32, 0.55], [0.56, 0.9], [0.62, 1.28], [0.56, 1.28], [0.5, 0.92], [0.28, 0.62], [-0.28, 0.62], [-0.5, 0.92], [-0.56, 1.28]].map(([x, y]) => new THREE.Vector2(x, y)));
  const flat = (g: THREE.BufferGeometry): THREE.BufferGeometry => g;
  const parts = [flat(new THREE.ExtrudeGeometry(s, { depth: 1.8, bevelEnabled: false }).translate(0, 0, -0.9))];
  const end = new THREE.Shape([[-0.62, 1.28], [-0.56, 0.9], [-0.32, 0.55], [0.32, 0.55], [0.56, 0.9], [0.62, 1.28]].map(([x, y]) => new THREE.Vector2(x, y)));
  for (const z of [-0.92, 0.88]) parts.push(new THREE.ExtrudeGeometry(end, { depth: 0.04, bevelEnabled: false }).translate(0, 0, z));
  for (const x of [-0.3, 0.3]) parts.push(new THREE.BoxGeometry(0.1, 0.13, 2.1).translate(x, 0.45, 0));
  for (const x of [-0.45, 0.45]) for (const z of [-0.55, 0.55]) parts.push(new THREE.CylinderGeometry(0.2, 0.2, 0.09, 14).rotateZ(Math.PI / 2).translate(x, 0.36, z));
  const load: THREE.BufferGeometry[] = [new THREE.BoxGeometry(1.04, 0.3, 1.74).translate(0, 1.05, 0)];
  for (let i = 0; i < 20; i++) load.push(new THREE.DodecahedronGeometry(0.15 + ((i * 7) % 5) * 0.03, 0).rotateY(i).translate((((i * 13) % 9) / 9 - 0.44) * 0.9, 1.2 + ((i * 5) % 4) * 0.05, (((i * 17) % 11) / 11 - 0.45) * 1.55));
  return (wagonParts = { tub: merge(parts), load: merge(load) });
}

export function wagon(ctx: CavernCtx, x: number, y: number, z: number, ry: number, loaded = true): void {
  const g = wagonGeometry();
  ctx.k.geo(ctx.m.iron, g.tub.clone(), mat4(x, y, z, ry));
  if (loaded) ctx.k.geo(ctx.m.rock, g.load.clone(), mat4(x, y, z, ry));
}

/** Tor boczny na dnie albo półce, po prostej (x0,z0) → (x1,z1). */
export function track(ctx: CavernCtx, x0: number, z0: number, x1: number, z1: number): void {
  const { k, m } = ctx;
  const len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0);
  const nx = Math.cos(ry) * 0.45, nz = -Math.sin(ry) * 0.45;
  const n = Math.max(1, Math.round(len / 5));
  const at = (t: number): V3 => { const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; return [x, ctx.ground(x, z) + 0.1, z]; };
  for (let i = 0; i < n; i++) {
    const a = at(i / n), b = at((i + 1) / n);
    for (const s of [-1, 1]) ctx.strut(m.rail, [a[0] + nx * s, a[1], a[2] + nz * s], [b[0] + nx * s, b[1], b[2] + nz * s], 0.07, 0.12);
  }
  for (let s = 0.4; s < len; s += 1) { const p = at(s / len); k.box(m.woodH, 1.5, 0.07, 0.2, p[0], p[1] - 0.12, p[2], { ry }); }
}

/** Górnik pchający wózek tam i z powrotem po torze bocznym. */
function pusher(ctx: CavernCtx, x0: number, z0: number, x1: number, z1: number, rails = true): void {
  if (rails) track(ctx, x0, z0, x1, z1);
  ctx.miners.push({ x: x0, z: z0, to: [x1, z1], ry: 0, act: 'push' });
}

/** Rząd górników przy ścianie; `face` = kąt, w którą stronę patrzą. */
export function crew(ctx: CavernCtx, x: number, z: number, face: number, acts: MinerAct[], gap = 2.4): void {
  acts.forEach((act, i) => {
    const s = (i - (acts.length - 1) / 2) * gap;
    ctx.miners.push({ x: x + Math.cos(face) * s, z: z - Math.sin(face) * s, ry: face + (ctx.rnd() - 0.5) * 0.4, act });
  });
}

/** Barak sztygara: deski, blaszany dach, świecące okna. */
function shed(ctx: CavernCtx, x: number, z: number, ry: number, label: string): void {
  const { k, m } = ctx;
  const y = ctx.ground(x, z), c = Math.cos(ry), s = Math.sin(ry);
  const at = (a: number, b: number): [number, number] => [x + a * c + b * s, z - a * s + b * c];
  k.box(m.concrete, 6.6, 0.9, 4.6, x, y - 0.7, z, { ry });
  k.box(m.wood, 6.2, 2.7, 4.2, x, y + 0.2, z, { ry });
  k.box(m.rust, 7, 0.14, 5, x, y + 2.95, z, { ry, rx: 0.06 });
  for (const a of [-2, 1.9]) {
    const [wx, wz] = at(a, 2.12);
    k.box(m.bulb, 1.2, 0.95, 0.05, wx, y + 1.25, wz, { ry });
    for (const o of [-0.62, 0, 0.62]) { const [px, pz] = at(a + o, 2.16); k.box(m.woodH, 0.07, 1.05, 0.05, px, y + 1.2, pz, { ry }); }
  }
  const [dx, dz] = at(0, 2.13);
  k.box(m.green, 0.95, 2.05, 0.06, dx, y + 0.22, dz, { ry });
  const [sx, sz] = at(0, 2.2);
  ctx.sign([label], 2.6, 0.45, sx, y + 2.6, sz, ry, { glow: 0.6 });
  const [lx, lz] = at(0, 3.4);
  ctx.light(lx, y + 2.6, lz, 0xffcb86, 60, 18);
  ctx.block(x, z, Math.abs(6.4 * c) + Math.abs(4.4 * s), Math.abs(6.4 * s) + Math.abs(4.4 * c));
}

/** Rusztowanie przy ścianie: trzy kondygnacje, drabina, dwóch ludzi na górze. */
function scaffold(ctx: CavernCtx, x: number, z: number, face: number): void {
  const { k, m } = ctx;
  const y = ctx.ground(x, z), c = Math.cos(face), s = Math.sin(face);
  const at = (a: number, b: number): [number, number] => [x + a * c + b * s, z - a * s + b * c];
  for (const a of [-3, 0, 3]) for (const b of [-0.8, 0.8]) { const [px, pz] = at(a, b); k.box(m.steel, 0.09, 8.2, 0.09, px, y - 0.4, pz); }
  for (const h of [2.3, 4.6, 6.9]) {
    k.box(m.woodH, 6.4, 0.08, 1.9, x, y + h, z, { ry: face });
    const [bx, bz] = at(0, -0.85);
    k.box(m.steel, 6.4, 0.06, 0.06, bx, y + h + 0.95, bz, { ry: face });
    for (const t of [-3, 0]) { const [ax, az] = at(t, -0.8), [cx, cz] = at(t + 3, -0.8); ctx.strut(m.steel, [ax, y + h - 2.3, az], [cx, y + h, cz], 0.05); }
  }
  ctx.miners.push({ x: at(-1.7, 0)[0], z: at(-1.7, 0)[1], y: y + 4.68, ry: face, act: 'drill' });
  ctx.miners.push({ x: at(1.5, 0)[0], z: at(1.5, 0)[1], y: y + 6.98, ry: face, act: 'pick' });
  ctx.miners.push({ x: at(0.2, 0.1)[0], z: at(0.2, 0.1)[1], y: y + 2.38, ry: face + 2.6, act: 'stand' });
  ctx.block(x, z, Math.abs(6.4 * c) + Math.abs(2 * s), Math.abs(6.4 * s) + Math.abs(2 * c));
}

/** Kombajn chodnikowy: gąsienice, kadłub, wysięgnik z obracającą się głowicą. Przód w stronę `face`. */
export function roadheader(ctx: CavernCtx, x: number, z: number, face: number): void {
  const { k, m, group } = ctx;
  const y = ctx.ground(x, z), M = mat4(x, y, z, face);
  const put = (mat: THREE.Material, w: number, h: number, d: number, a: number, b: number, c: number, rx = 0): void => k.geo(mat, new THREE.BoxGeometry(w, h, d).applyMatrix4(mat4(a, b, c, 0, 1, 1, 1, rx)), M);
  for (const s of [-1.05, 1.05]) {
    put(m.iron, 0.62, 0.75, 4.6, s, 0.42, -0.2);
    for (let i = 0; i < 9; i++) put(m.steel, 0.68, 0.06, 0.16, s, 0.83, -2.2 + i * 0.5);
    for (let i = 0; i < 5; i++) k.geo(m.steel, new THREE.CylinderGeometry(0.3, 0.3, 0.66, 14).rotateZ(Math.PI / 2).translate(s, 0.42, -2 + i * 0.95), M);
  }
  put(m.yellow, 1.7, 0.9, 4.4, 0, 1.15, -0.5);
  put(m.yellow, 1.2, 0.75, 1.5, 0.3, 1.9, -1.7);
  put(m.iron, 0.9, 0.08, 1.1, -0.35, 2.75, -0.9);
  for (const a of [-0.75, 0.05]) put(m.iron, 0.06, 1.1, 0.06, a, 2.2, -0.45);
  // osłona i podajnik urobku
  put(m.rust, 2.5, 0.12, 1.5, 0, 0.35, 2.5, 0.22);
  put(m.rust, 0.7, 0.18, 6.4, 0, 1.15, -3.4, 0.16);
  // wysięgnik i głowica
  k.geo(m.steel, new THREE.CylinderGeometry(0.3, 0.42, 3.2, 14).applyMatrix4(mat4(0, 2, 2.6, 0, 1, 1, 1, Math.PI / 2 - 0.12)), M);
  for (const s of [-0.5, 0.5]) k.geo(m.brass, new THREE.CylinderGeometry(0.08, 0.08, 2, 8).applyMatrix4(mat4(s, 1.75, 1.7, 0, 1, 1, 1, Math.PI / 2 - 0.2)), M);
  const parts: THREE.BufferGeometry[] = [new THREE.SphereGeometry(0.72, 14, 10).scale(1, 1, 1.15)];
  for (let i = 0; i < 26; i++) {
    const t = i / 26, a = i * 2.1, r = Math.sin(0.35 + t * 1.75) * 0.74;
    parts.push(new THREE.ConeGeometry(0.07, 0.3, 6).rotateX(Math.PI / 2).translate(0, 0, 0.8).applyMatrix4(mat4(0, 0, 0, Math.atan2(Math.cos(a) * r, Math.cos(0.35 + t * 1.75) * 0.8), 1, 1, 1, -Math.sin(a) * r * 1.3)));
  }
  const head = new THREE.Mesh(merge(parts), m.steel);
  const arm = new THREE.Group();
  arm.position.set(x, y, z);
  arm.rotation.y = face;
  head.position.set(0, 2.2, 4.5);
  arm.add(head);
  group.add(arm);
  ctx.tick((t) => { head.rotation.z = t * 5; head.position.y = 2.2 + Math.sin(t * 0.7) * 0.35; });
  const c = Math.cos(face), s = Math.sin(face);
  for (const a of [-0.55, 0.55]) k.geo(m.bulbCold, new THREE.CircleGeometry(0.16, 12).translate(a, 1.75, 1.72), M);
  ctx.light(x + s * 5.2, y + 2.6, z + c * 5.2, COOL, 90, 24);
  ctx.miners.push({ x: x - 0.35 * c - 0.9 * s, z: z + 0.35 * s - 0.9 * c, y: y + 0.95, ry: face, act: 'sit' });
  ctx.block(x, z, Math.abs(3 * c) + Math.abs(7.5 * s), Math.abs(3 * s) + Math.abs(7.5 * c));
}

/** Taśmociąg w kratownicy: od `a` do `b`, bryły soli jadą po taśmie. */
function conveyor(ctx: CavernCtx, a: V3, b: V3): void {
  const { m, group, rnd } = ctx;
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), D = B.clone().sub(A);
  const len = D.length();
  D.divideScalar(len);
  const side = new THREE.Vector3(D.z, 0, -D.x).normalize();
  const at = (t: number, s: number, h: number): V3 => [a[0] + D.x * t + side.x * s, a[1] + D.y * t + h, a[2] + D.z * t + side.z * s];
  const n = Math.max(2, Math.round(len / 4)), step = len / n;
  for (const s of [-0.75, 0.75]) for (const h of [-0.75, 0.1]) ctx.strut(m.yellow, at(0, s, h), at(len, s, h), 0.1);
  ctx.strut(m.black, at(0, 0, 0), at(len, 0, 0), 1.05, 0.05);
  ctx.strut(m.black, at(0, 0, -0.5), at(len, 0, -0.5), 1.05, 0.04);
  for (let i = 0; i <= n; i++) {
    const t = i * step;
    ctx.strut(m.steel, at(t, -0.72, -0.06), at(t, 0.72, -0.06), 0.13);
    if (i < n) for (const s of [-0.75, 0.75]) ctx.strut(m.yellow, at(t, s, i % 2 ? -0.75 : 0.1), at(t + step, s, i % 2 ? 0.1 : -0.75), 0.06);
    if (i % 4 === 2) {
      const p = at(t, 0, -0.75), y = ctx.ground(p[0], p[2]);
      if (p[1] - y > 0.6) {
        for (const s of [-1, 1]) ctx.strut(m.steel, [p[0] + side.x * s * 1.5, y - 0.2, p[2] + side.z * s * 1.5], [p[0] + side.x * s * 0.7, p[1], p[2] + side.z * s * 0.7], 0.15);
        for (let h = y + 3; h < p[1] - 2; h += 5) ctx.strut(m.steel, [p[0] - side.x * 1.4, h, p[2] - side.z * 1.4], [p[0] + side.x * 1.4, Math.min(p[1], h + 4), p[2] + side.z * 1.4], 0.08);
      }
    }
  }
  const lumps = Math.round(len * 1.5);
  const mesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.2, 0), m.rock, lumps);
  const seeds = Array.from({ length: lumps }, () => [rnd() * len, (rnd() - 0.5) * 0.7, 0.55 + rnd() * 0.8, rnd() * 6]);
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3().addVectors(A, B).multiplyScalar(0.5), len / 2 + 2);
  group.add(mesh);
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), U = new THREE.Vector3(0, 1, 0);
  ctx.tick((t) => {
    seeds.forEach(([o, s, k, r], i) => {
      const p = at((o + t * 1.7) % len, s, 0.12);
      mesh.setMatrixAt(i, M.compose(P.set(p[0], p[1], p[2]), Q.setFromAxisAngle(U, r), S.setScalar(k)));
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
}

/** Wyciąg kubłowy ze stropu: lina, kosz z lampą, rama z kołem linowym na górze. */
function hoist(ctx: CavernCtx, x: number, z: number, top: number, speed: number): void {
  const { m, group } = ctx;
  const y0 = ctx.ground(x, z) + 0.3;
  const roof = cavernDome(ctx.c, cavernQ(ctx.c, x, z)) - 1.5;
  const bucket = new THREE.Group();
  const shellG = new THREE.CylinderGeometry(1.05, 0.8, 1.7, 18, 1, true).translate(0, 0.85, 0);
  const rim = new THREE.TorusGeometry(1.07, 0.07, 8, 22).rotateX(Math.PI / 2).translate(0, 1.7, 0);
  const bottom = new THREE.CylinderGeometry(0.8, 0.8, 0.08, 18);
  const chain = [0, 1, 2].map((i) => new THREE.CylinderGeometry(0.03, 0.03, 2.2, 5).rotateZ(0.48).translate(0.52, 2.7, 0).rotateY((i * Math.PI * 2) / 3));
  bucket.add(new THREE.Mesh(merge([shellG, rim, bottom, ...chain]), m.rust));
  bucket.add(new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1).translate(0, 1.45, 0), m.rock));
  bucket.add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8).translate(0, 3.8, 0), m.bulbRed));
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 6).translate(0, 0.5, 0), m.black);
  group.add(bucket, rope);
  ctx.tick((t) => {
    // postój na dole i u góry, w połowie drogi najszybciej
    const f = smooth(0.08, 0.42, (t * speed) % 1) - smooth(0.58, 0.92, (t * speed) % 1);
    const y = y0 + (top - y0) * f;
    bucket.position.set(x, y, z);
    bucket.rotation.y = Math.sin(t * 0.4) * 0.6;
    rope.position.set(x, y + 3.7, z);
    rope.scale.y = Math.max(0.1, roof - y - 3.7);
  });
  ctx.block(x, z, 2.6, 2.6);
}

/** Skupisko wielkich kryształów pochylonych na wszystkie strony. */
export function crystals(ctx: CavernCtx, x: number, z: number, n: number, big: number, block = true): void {
  const { k, m, rnd } = ctx;
  const y = ctx.ground(x, z);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd();
    const lean = i === 0 ? 0.1 : 0.3 + rnd() * 0.55;
    const h = i === 0 ? big : big * (0.3 + rnd() * 0.5), rad = i === 0 ? big * 0.085 : big * (0.03 + rnd() * 0.04);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)), -lean);
    const off = i === 0 ? 0 : big * 0.09;
    k.geo(m.crystal, crystalGeometry(), new THREE.Matrix4().compose(new THREE.Vector3(x + Math.cos(a) * off, y - 0.4, z + Math.sin(a) * off), q, new THREE.Vector3(rad, h, rad)));
  }
  if (block) ctx.block(x, z, big * 0.34, big * 0.34);
}

/** Drobne kryształy i sople: ożywiają podnóża ścian i strop. */
function crust(ctx: CavernCtx, foot: number, drip: number): void {
  const { c, m, group, rnd } = ctx;
  const list: THREE.Matrix4[] = [];
  for (let i = 0; i < foot; i++) {
    const a = rnd() * 360, [x, z] = polar(ctx, a, 1);
    const q = cavernQ(c, x, z), f = (0.93 + rnd() * 0.04) / q;
    const px = x * f, pz = z * f;
    if (Math.abs(px) < 9 || Math.abs(pz) < 9) continue;
    const y = ctx.ground(px, pz);
    for (let j = 0; j < 3; j++) { const h = 0.7 + rnd() * 2.4; list.push(mat4(px + (rnd() - 0.5) * 2, y - 0.2, pz + (rnd() - 0.5) * 2, rnd() * 6, h * 0.15, h, h * 0.15, (rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.9)); }
  }
  for (let i = 0; i < drip; i++) {
    const [x, z] = polar(ctx, rnd() * 360, Math.sqrt(rnd()) * 0.86);
    const h = 2 + rnd() * rnd() * 11;
    list.push(mat4(x, cavernDome(c, cavernQ(c, x, z)) + 0.8, z, rnd() * 6, h * 0.09, h, h * 0.09, Math.PI + (rnd() - 0.5) * 0.25));
  }
  const mesh = new THREE.InstancedMesh(crystalGeometry(), m.crystal, list.length);
  list.forEach((M, i) => mesh.setMatrixAt(i, M));
  mesh.computeBoundingSphere();
  group.add(mesh);
}

/** Pył w świetle reflektorów. */
function dust(ctx: CavernCtx, n: number, color: number, lo: number, hi: number): void {
  const { c, rnd, group } = ctx;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const [x, z] = polar(ctx, rnd() * 360, Math.sqrt(rnd()) * 0.8);
    pos.set([x, lo + rnd() * (hi - lo), z], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color, size: 0.13, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  p.name = `pyl-${c.id}`;
  group.add(p);
  ctx.tick((t) => { p.position.set(Math.sin(t * 0.07) * 2.5, Math.sin(t * 0.11) * 1.2, Math.cos(t * 0.06) * 2.5); p.updateMatrix(); });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Wyrobisko
// ─────────────────────────────────────────────────────────────────────────────

/** Stalowy wiadukt: kratowe wieże, dźwigary, pokład z dyli, poręcze i latarnie. */
function trestle(ctx: CavernCtx, alongX: boolean, from: number, to: number): void {
  const { k, m, c } = ctx;
  const P = (s: number, o: number, y: number): V3 => (alongX ? [s, y, o] : [o, y, s]);
  const towers = c.pillars.filter((p) => p.r < 1 && (alongX ? Math.abs(p.z) < 5 : Math.abs(p.x) < 5)).map((p) => (alongX ? p.x : p.z)).filter((v, i, a) => a.indexOf(v) === i && v > from && v < to);
  const big = (c.depth ?? 0) > 50;
  const spread = big ? 3.4 : 2.2, leg = big ? 0.42 : 0.28;
  for (const s of towers) {
    const y0 = Math.min(ctx.ground(...(alongX ? [s, -spread] : [-spread, s]) as [number, number]), ctx.ground(...(alongX ? [s, spread] : [spread, s]) as [number, number]));
    if (y0 > -1.5) continue;
    for (const e of [-1, 1]) {
      const foot = alongX ? ctx.ground(s, e * spread) : ctx.ground(e * spread, s);
      ctx.strut(m.rust, P(s, e * spread, foot - 0.5), P(s, e * 1.7, -0.7), leg);
      const [bx, , bz] = P(s, e * spread, 0);
      k.box(m.concrete, 1.8, 1, 1.8, bx, foot - 0.35, bz);
    }
    const tiers = Math.max(1, Math.round(-y0 / 9));
    for (let i = 0; i < tiers; i++) {
      const a = y0 + (-0.7 - y0) * (i / tiers), b = y0 + (-0.7 - y0) * ((i + 1) / tiers);
      const wa = spread + (1.7 - spread) * (i / tiers), wb = spread + (1.7 - spread) * ((i + 1) / tiers);
      ctx.strut(m.rust, P(s, -wb, b), P(s, wb, b), 0.18);
      ctx.strut(m.rust, P(s, -wa, a), P(s, wb, b), 0.12);
      ctx.strut(m.rust, P(s, wa, a), P(s, -wb, b), 0.12);
    }
  }
  for (const e of [-1.6, 1.6]) {
    ctx.strut(m.rust, P(from, e, -0.5), P(to, e, -0.5), 0.26, 0.7);
    for (const h of [0.6, 1.08]) ctx.strut(m.rust, P(from, e * 1.5, h), P(to, e * 1.5, h), 0.06);
  }
  const [cx, , cz] = P((from + to) / 2, 0, 0);
  k.box(m.wood, alongX ? to - from : 5, 0.12, alongX ? 5 : to - from, cx, -0.13, cz);
  for (let s = from + 1; s < to; s += 3) for (const e of [-2.4, 2.4]) { const [x, , z] = P(s, e, 0); k.box(m.rust, 0.08, 1.12, 0.08, x, 0, z); }
  for (let s = from + 9; s < to - 4; s += 24) {
    const [x, , z] = P(s, 2.4, 0), [bx, , bz] = P(s, 1.9, 0);
    k.box(m.rust, 0.12, 4.3, 0.12, x, 0, z);
    ctx.strut(m.rust, [x, 4.2, z], [bx, 4.2, bz], 0.09);
    k.cyl(m.green, 0.1, 0.34, 0.2, bx, 4.08, bz, { seg: 14, open: true });
    k.ball(m.bulb, 0.14, bx, 4, bz);
    ctx.light(bx, 3.8, bz, SODIUM, 80, 30);
  }
}

function pit(ctx: CavernCtx): void {
  const { c, k, m, rnd } = ctx;
  const depth = c.depth!, benches = c.benches!, big = c.w > 400;
  const h = depth / benches, dq = (PIT_RIM - PIT_FLOOR) / benches;
  const mid = (i: number): number => PIT_RIM - dq * (i + 0.5); // środek półki `i` (0 = pierwsza pod krawędzią)
  // wiadukt
  for (const d of c.decks) trestle(ctx, d.axis === 'x', d.axis === 'x' ? d.x0 : d.z0, d.axis === 'x' ? d.x1 : d.z1 > 20 ? d.z1 : -2.4);
  // reflektory: cztery na krawędzi, reszta na dnie i półkach
  const L = big ? 26000 : c.w > 250 ? 12000 : 6500;
  const spots: Array<[number, number, number, number]> = [[38, PIT_RIM + 0.06, SODIUM, 1], [142, PIT_RIM + 0.06, COOL, 0.8], [218, PIT_RIM + 0.06, SODIUM, 1], [322, PIT_RIM + 0.06, COOL, 0.8]];
  for (const [a, q, color, p] of spots) {
    const [x, z] = polar(ctx, a, q), [ax, az] = polar(ctx, a + 180, 0.22);
    ctx.lamps.push({ x, y: ctx.ground(x, z) + 11, z, color, power: L * p, aim: [ax, -depth, az] });
  }
  const [bx, bz] = polar(ctx, 60, 0.2), [cx, cz] = polar(ctx, 250, 0.22);
  ctx.lamps.push({ x: bx, y: -depth + 8, z: bz, color: SODIUM, power: L * 0.35, aim: [polar(ctx, 100, 0.42)[0], -depth + 3, polar(ctx, 100, 0.42)[1]] });
  ctx.lamps.push({ x: cx, y: -depth + 8, z: cz, color: SODIUM, power: L * 0.35, aim: [polar(ctx, 290, 0.42)[0], -depth + 3, polar(ctx, 290, 0.42)[1]] });
  // łuna pod sklepieniem, żeby było widać, jak jest wysoko
  ctx.lamps.push({ x: 0, y: c.roof * 0.45, z: 0, color: 0xffcf9a, power: L * 0.6 });

  // barierka na krawędzi, przerwy przy wiadukcie i drogach (tam teren schodzi)
  const rim: Array<[number, number]> = [];
  for (let a = 0; a <= 360; a += big ? 1 : 1.5) rim.push(polar(ctx, a, PIT_RIM + 0.035));
  fence(ctx, rim, (x, z) => ctx.ground(x, z) < -0.35 || c.decks.some((d) => (d.axis === 'x' ? Math.abs(z) : Math.abs(x)) < 3.4));
  for (const s of [0, 180]) garland(ctx, Array.from({ length: 9 }, (_, i) => polar(ctx, s + 20 + i * 16, PIT_RIM + 0.1)));

  // ludzie i sprzęt na każdym piętrze: kopią ścianę, która wznosi się za półką
  for (let i = 0; i < benches; i++) {
    const n = big ? 3 : 4;
    for (let g = 0; g < n; g++) {
      const a = (i * 53 + g * (360 / n) + 25) % 360;
      // z dala od osi mostów i pochylni
      const [x, z] = polar(ctx, a, mid(i) + dq * 0.3);
      if (Math.min(Math.abs(x), Math.abs(z)) < 9 || Math.abs(ctx.ground(x, z) + h * (i + 1)) > 0.8) continue;
      const face = Math.atan2(x, z);
      const pickSet: MinerAct[][] = [['pick', 'pick', 'shovel'], ['drill', 'pick'], ['pick', 'drill', 'shovel', 'stand'], ['pick', 'pick']];
      crew(ctx, x, z, face, pickSet[(i + g) % 4]);
      const [hx, hz] = polar(ctx, a + 11, mid(i));
      if (Math.abs(ctx.ground(hx, hz) + h * (i + 1)) < 0.6 && Math.min(Math.abs(hx), Math.abs(hz)) > 8) (g % 2 ? heap(ctx, hx, hz, 1.6 + rnd()) : boxes(ctx, hx, hz, 5, rnd() * 3));
    }
    if (i % 2 === 0) {
      const a0 = 100 + i * 70;
      const pts = Array.from({ length: 8 }, (_, j) => polar(ctx, a0 + j * (big ? 7 : 11), mid(i) - dq * 0.2)).filter(([x, z]) => Math.abs(ctx.ground(x, z) + h * (i + 1)) < 0.7);
      garland(ctx, pts);
    }
  }
  // rusztowania na dwóch półkach
  for (const [i, a] of [[0, 158], [Math.min(2, benches - 1), 338]] as const) {
    const [x, z] = polar(ctx, a, mid(i) + dq * 0.24);
    if (Math.abs(ctx.ground(x, z) + h * (i + 1)) < 0.8) scaffold(ctx, x, z, Math.atan2(x, z));
  }

  // dno: kombajn, hałdy, tory z wózkami, barak, wyciąg, taśmociąg na krawędź
  const F = PIT_FLOOR;
  for (const a of big ? [35, 215] : [30]) { const [x, z] = polar(ctx, a, F * 0.78); roadheader(ctx, x, z, Math.atan2(x, z)); }
  for (const [a, q, r] of [[70, 0.7, 4], [120, 0.62, 3], [200, 0.7, 4.6], [300, 0.55, 3.2], [330, 0.8, 2.6]] as const) { const [x, z] = polar(ctx, a, F * q); if (Math.min(Math.abs(x), Math.abs(z)) > 7) heap(ctx, x, z, r); }
  const R = Math.min(c.w, c.d) / 2 * F;
  pusher(ctx, 9, R * 0.62, 9, -R * 0.62);
  pusher(ctx, R * 0.35, -R * 0.5, R * 0.75, R * 0.05);
  track(ctx, -9, R * 0.7, -9, -R * 0.55);
  for (let i = 0; i < 5; i++) { const z = R * 0.55 - i * 2.4; wagon(ctx, -9, ctx.ground(-9, z) + 0.06, z, 0, i !== 1); ctx.block(-9, z, 1.4, 2.3); }
  shed(ctx, -R * 0.55, R * 0.34, 1.2, 'SZTYGARÓWKA');
  ctx.miners.push({ x: -R * 0.55 + 3.6, z: R * 0.34 + 2.4, ry: 0.8, act: 'point' }, { x: -R * 0.55 + 4.9, z: R * 0.34 + 3.6, ry: -2.3, act: 'stand' }, { x: -R * 0.55 + 3.5, z: R * 0.34 + 4.6, ry: 2.6, act: 'stand' });
  crew(ctx, R * 0.55, -R * 0.12, 1.2, ['shovel', 'shovel', 'pick']);
  crew(ctx, -R * 0.2, -R * 0.6, 3.4, ['shovel', 'pick', 'pick']);
  crew(ctx, R * 0.2, R * 0.72, 0.3, ['pick', 'drill', 'pick']);
  ctx.miners.push({ x: -R * 0.7, z: -R * 0.2, ry: 0, act: 'walk', to: [R * 0.3, -R * 0.75] }, { x: -4, z: R * 0.45, ry: 0, act: 'walk', to: [-5, -R * 0.6] });
  barrels(ctx, -R * 0.3, R * 0.62, 6);
  boxes(ctx, -R * 0.36, -R * 0.1, 7, 0.7);
  hoist(ctx, R * 0.42, -R * 0.42, Math.min(c.roof * 0.5, 24), 0.018);
  {
    const a = 176, [x0, z0] = polar(ctx, a, F * 0.5), [x1, z1] = polar(ctx, a + 4, PIT_RIM + 0.07);
    if (c.decks.some((d) => d.axis === 'x')) {
      const [sx, sz] = polar(ctx, 118, F * 0.5), [ex, ez] = polar(ctx, 121, PIT_RIM + 0.07);
      conveyor(ctx, [sx, ctx.ground(sx, sz) + 1.6, sz], [ex, 4.4, ez]);
      heap(ctx, ex - 3, ez + 4.5, 4.4);
      crew(ctx, sx + 3, sz + 1, 2.4, ['shovel', 'shovel']);
    } else {
      conveyor(ctx, [x0, ctx.ground(x0, z0) + 1.6, z0], [x1, 4.4, z1]);
      heap(ctx, x1 - 3.4, z1, 4.4);
      crew(ctx, x0 + 1, z0 + 3.4, 3.1, ['shovel', 'shovel', 'stand']);
    }
  }
  // krawędź: posterunek, plan i ludzie przy barierce
  {
    const [x, z] = polar(ctx, 118, PIT_RIM + 0.1);
    if (!big) { shed(ctx, x, z, Math.PI * 0.85, 'MARKOWNIA'); }
    for (const [a, act] of [[55, 'stand'], [57, 'point'], [235, 'stand'], [300, 'stand']] as const) { const [px, pz] = polar(ctx, a, PIT_RIM + 0.05); ctx.miners.push({ x: px, z: pz, ry: Math.atan2(-px, -pz), act }); }
    const [wx, wz] = polar(ctx, 80, PIT_RIM + 0.11), [ex, ez] = polar(ctx, 20, PIT_RIM + 0.11);
    ctx.miners.push({ x: wx, z: wz, ry: 0, act: 'walk', to: [ex, ez] });
  }
  k.box(m.iron, 0.2, 0.2, 0.2, 0, -0.4, 0);
  crust(ctx, big ? 170 : 110, big ? 130 : 70);
  dust(ctx, big ? 900 : 500, 0xffe0b0, -depth * 0.8, c.roof * 0.5);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Jezioro
// ─────────────────────────────────────────────────────────────────────────────

let rippleTex: THREE.CanvasTexture | null = null;

function ripple(): THREE.CanvasTexture {
  return (rippleTex ??= surface((x, y) => {
    const v = 128 + 44 * Math.sin((x + 30 * Math.sin((y / 512) * Math.PI * 4)) * 0.0736) + 38 * Math.sin((y + 26 * Math.sin((x / 512) * Math.PI * 6)) * 0.0982) + 24 * Math.sin((x + y) * 0.1473);
    return [v, v, v];
  }));
}

/** Podświetlone od dołu lustro solanki; drży i odbija lampy. */
function water(ctx: CavernCtx, glowHex: number): void {
  const { c, group } = ctx;
  const y = c.water!;
  const tex = ripple().clone();
  tex.repeat.set(c.w / 14, c.d / 14);
  tex.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ color: 0x0d5a52, roughness: 0.08, metalness: 0.35, bumpMap: tex, bumpScale: 1.6, emissive: glowHex, emissiveIntensity: 0.42, transparent: true, opacity: 0.86 });
  // światło spod wody: jaśniej pośrodku, ciemniej przy brzegu
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDisk;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDisk = uv * 2.0 - 1.0;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vDisk;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.25 + 1.1 * smoothstep(0.85, 0.1, length(vDisk)) + 0.5 * smoothstep(0.55, 0.95, texture2D(bumpMap, vBumpMapUv).x);');
  };
  mat.customProgramCacheKey = () => 'mine-lake';
  const g = new THREE.PlaneGeometry(c.w, c.d).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(g, mat);
  mesh.position.y = y;
  mesh.renderOrder = 2;
  mesh.name = 'jezioro';
  group.add(mesh);
  ctx.tick((t) => tex.offset.set(t * 0.012, t * 0.008));
}

/** Kamienny most z łukami, przypory na filarach z `c.pillars`. */
function stoneBridge(ctx: CavernCtx, alongX: boolean, from: number, to: number, piers: number[]): void {
  const { k, m, c } = ctx;
  const low = c.water! - 1;
  const ps = [from - 1, ...piers.filter((p) => p > from + 6 && p < to - 6).sort((a, b) => a - b), to + 1];
  const shape = new THREE.Shape();
  shape.moveTo(from - 1, -0.08);
  shape.lineTo(to + 1, -0.08);
  // spód od prawej do lewej: noga filara, łuk, noga…
  for (let i = ps.length - 1; i > 0; i--) {
    const a = ps[i] - (i === ps.length - 1 ? 0 : 2.6), b = ps[i - 1] + (i === 1 ? 0 : 2.6);
    const r = (a - b) / 2, top = -1.5, spring = Math.max(low + 3, top - r * 0.8);
    shape.lineTo(a, i === ps.length - 1 ? spring : low - 6);
    if (i !== ps.length - 1) shape.lineTo(a, spring);
    for (let s = 1; s < 18; s++) { const f = (s / 18) * Math.PI; shape.lineTo((a + b) / 2 + Math.cos(f) * r, spring + Math.sin(f) * (top - spring)); }
    shape.lineTo(b, spring);
    if (i !== 1) shape.lineTo(b, low - 6);
  }
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: 5.4, bevelEnabled: false }).translate(0, 0, -2.7);
  if (!alongX) g.rotateY(-Math.PI / 2);
  k.geo(m.concrete, g);
  const at = (s: number, o: number): [number, number] => (alongX ? [s, o] : [o, s]);
  for (const e of [-2.55, 2.55]) {
    const [x, z] = at((from + to) / 2, e);
    k.box(m.concrete, alongX ? to - from : 0.34, 0.8, alongX ? 0.34 : to - from, x, -0.1, z);
    k.box(m.concrete, alongX ? to - from : 0.5, 0.14, alongX ? 0.5 : to - from, x, 0.7, z);
  }
  for (const p of ps.slice(1, -1)) for (const e of [-1, 1]) {
    const [x, z] = at(p, e * 3.1);
    k.box(m.concrete, 3, -low + 4.5, 3, x, low - 6, z);
    k.cyl(m.concrete, 0.1, 2.1, 1.6, x, -0.9 - 0.55, z, { seg: 4, ry: Math.PI / 4 });
  }
  for (let s = from + 6; s < to - 2; s += 20) {
    const [x, z] = at(s, 2.55);
    k.cyl(m.iron, 0.07, 0.11, 2.6, x, 2.1, z, { seg: 8 });
    k.ball(m.bulb, 0.24, x, 3.5, z);
    k.cyl(m.iron, 0.02, 0.3, 0.22, x, 3.8, z, { seg: 10 });
    ctx.light(x, 3.4, z, SODIUM, 85, 30);
  }
}

let streakTex: THREE.CanvasTexture | null = null;

/** Pionowe strugi, gasnące ku brzegom kaskady. */
function streaks(): THREE.CanvasTexture {
  if (streakTex) return streakTex;
  const rnd = makeRng(515), fine = field(rnd, 74, 6), mid = field(rnd, 21, 3), foam = field(rnd, 34, 22);
  return (streakTex = surface((x, y) => {
    const u = Math.abs((x / TEX) * 2 - 1);
    const v = 255 * smooth(1, 0.72, u + (mid(x, y) - 0.5) * 0.35) * Math.min(1, smooth(0.3, 0.8, fine(x, y) * 0.62 + mid(x, y) * 0.38) + smooth(0.72, 0.95, foam(x, y)) * 0.5);
    return [v, v, v];
  }));
}

/** Wodospad solanki spływający po ścianie. */
function waterfall(ctx: CavernCtx, a: number, width: number, topY: number): void {
  const { c, group } = ctx;
  const [ux, uz] = polar(ctx, a, 1);
  const f = 0.945 / cavernQ(c, ux, uz);
  const x = ux * f, z = uz * f, y0 = c.water!;
  const tex = streaks().clone();
  tex.repeat.set(1, (topY - y0) / 22);
  tex.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({ color: 0x9fe8dc, alphaMap: tex, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide });
  const g = new THREE.PlaneGeometry(width, topY - y0, 10, 14);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = (p.getY(i) - (topY - y0) / 2) / (topY - y0); p.setZ(i, 2.4 * t * t + Math.cos((p.getX(i) / width) * Math.PI) * 0.9); }
  const mesh = new THREE.Mesh(g, mat);
  mesh.position.set(x, (topY + y0) / 2, z);
  mesh.rotation.y = Math.atan2(-x, -z);
  mesh.renderOrder = 3;
  group.add(mesh);
  const n = 140, pos = new Float32Array(n * 3);
  const mist = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)), new THREE.PointsMaterial({ color: 0xbff5ea, size: 0.8, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }));
  mist.frustumCulled = false;
  group.add(mist);
  const s = Array.from({ length: n }, () => [ctx.rnd(), (ctx.rnd() - 0.5) * width * 1.3, ctx.rnd() * 5, ctx.rnd() * 3]);
  const nx = -x / Math.hypot(x, z), nz = -z / Math.hypot(x, z);
  ctx.tick((t) => {
    tex.offset.y = t * 0.55;
    s.forEach(([o, w, d, r], i) => { const u = (o + t * 0.22) % 1; pos.set([x + nx * (1 + d * u * 1.6) - nz * w, y0 + 0.2 + u * (2 + r), z + nz * (1 + d * u * 1.6) + nx * w], i * 3); });
    mist.geometry.attributes.position.needsUpdate = true;
  });
}

function boat(ctx: CavernCtx, x: number, z: number, ry: number, who: number): void {
  const { m, group, c } = ctx;
  const s = new THREE.Shape([[-0.75, 0.62], [-0.45, 0], [0.45, 0], [0.75, 0.62], [0.66, 0.62], [0.38, 0.09], [-0.38, 0.09], [-0.66, 0.62]].map(([a, b]) => new THREE.Vector2(a, b)));
  const hull = new THREE.ExtrudeGeometry(s, { depth: 4.4, steps: 8, bevelEnabled: false }).translate(0, 0, -2.2);
  const p = hull.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = Math.abs(p.getZ(i)) / 2.2; p.setX(i, p.getX(i) * (1 - 0.72 * t * t * t)); p.setY(i, p.getY(i) + 0.3 * t * t * t); }
  hull.computeVertexNormals();
  const g = new THREE.Group();
  g.add(new THREE.Mesh(merge([hull, ...[-0.9, 0.7].map((b) => new THREE.BoxGeometry(1.15, 0.05, 0.3).translate(0, 0.42, b))]), m.woodH));
  g.add(new THREE.Mesh(merge([new THREE.CylinderGeometry(0.03, 0.03, 1.5, 6).translate(0, 1.1, 2)]), m.iron));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8).translate(0, 1.9, 2), m.bulb));
  group.add(g);
  const y = c.water! - 0.12;
  ctx.tick((t) => { g.position.set(x, y + Math.sin(t * 0.9 + x) * 0.05, z); g.rotation.set(Math.sin(t * 0.7 + z) * 0.02, ry, Math.sin(t * 0.8) * 0.035); });
  for (let i = 0; i < who; i++) { const b = i ? 0.7 : -0.9; ctx.miners.push({ x: x + Math.sin(ry) * b, z: z + Math.cos(ry) * b, y: y - 0.02, ry: ry + (i ? Math.PI : 0), act: 'sit' }); }
}

function lake(ctx: CavernCtx): void {
  const { c, k, m, rnd } = ctx;
  const sea = c.w > 300;
  const W = c.water!;
  water(ctx, sea ? 0x1f8f9c : 0x1c9a80);
  for (const d of c.decks) {
    const x = d.axis === 'x';
    stoneBridge(ctx, x, x ? d.x0 : Math.abs(d.z0) < 3 ? 2.6 : d.z0, x ? d.x1 : d.z1, c.pillars.map((p) => (x ? (Math.abs(p.z) < 1 ? p.x : NaN) : Math.abs(p.x) < 1 ? p.z : NaN)).filter((v) => Number.isFinite(v) && (d.axis === 'x' || c.decks.length === 1 || v > 3)));
  }
  const P = sea ? 15000 : 6500;
  // światło spod wody barwi ściany od dołu, z brzegów stoją zwykłe reflektory
  for (const a of sea ? [20, 160, 270] : [0, 180]) { const [x, z] = polar(ctx, a, 0.5); ctx.lamps.push({ x, y: W + 3, z, color: TEAL, power: P * 0.75 }); }
  for (const a of [48, 228]) {
    const [x, z] = polar(ctx, a, 0.86), [ax, az] = polar(ctx, a + 180, 0.5);
    ctx.lamps.push({ x, y: ctx.ground(x, z) + 12, z, color: a > 90 ? COOL : SODIUM, power: P, aim: [ax, W + 14, az] });
  }
  ctx.lamps.push({ x: 0, y: c.roof * 0.5, z: 0, color: 0x9fd8ff, power: P * 0.5 });
  waterfall(ctx, sea ? 235 : 140, sea ? 16 : 11, c.roof * 0.2 + 4);
  if (sea) waterfall(ctx, 312, 11, 10);
  // przystań
  const [px, pz] = polar(ctx, sea ? 48 : 12, 0.81), out = Math.atan2(-px, -pz);
  for (let i = 0; i < 9; i++) {
    const x = px + Math.sin(out) * i * 1.8, z = pz + Math.cos(out) * i * 1.8;
    k.box(m.woodH, 2.6, 0.1, 1.76, x, W + 0.6, z, { ry: out });
    for (const s of [-1.15, 1.15]) k.box(m.wood, 0.2, 5, 0.2, x + Math.cos(out) * s, W - 4, z - Math.sin(out) * s);
  }
  boat(ctx, px + Math.sin(out) * 17 + Math.cos(out) * 3, pz + Math.cos(out) * 17 - Math.sin(out) * 3, out + 1.2, 2);
  boat(ctx, px + Math.sin(out) * 9 - Math.cos(out) * 3, pz + Math.cos(out) * 9 + Math.sin(out) * 3, out + 0.2, 0);
  const [b2x, b2z] = polar(ctx, 200, 0.38);
  boat(ctx, b2x, b2z, 0.7, 2);
  // brzeg: beczki z solanką, pompa, ludzie, lampy
  for (let i = 0; i < (sea ? 7 : 5); i++) {
    const [x, z] = polar(ctx, (sea ? 60 : 20) + i * 9 + (i > 3 ? 150 : 0), 0.86);
    if (Math.abs(ctx.ground(x, z) - (W + 0.6)) > 1.6) continue;
    if (i % 2) barrels(ctx, x, z, 6); else boxes(ctx, x, z, 5, i);
    ctx.miners.push({ x: x + 2.6, z: z + 1.8, ry: rnd() * 6, act: i % 2 ? 'stand' : 'shovel' });
  }
  garland(ctx, Array.from({ length: 10 }, (_, i) => polar(ctx, (sea ? 30 : -14) + i * 7, 0.84)).filter(([x, z]) => ctx.ground(x, z) > W));
  garland(ctx, Array.from({ length: 10 }, (_, i) => polar(ctx, (sea ? 196 : 166) + i * 7, 0.84)).filter(([x, z]) => ctx.ground(x, z) > W));
  {
    const [x, z] = polar(ctx, sea ? 40 : 28, 0.88);
    shed(ctx, x, z, Math.atan2(-x, -z), 'POMPOWNIA SOLANKI');
    for (const s of [-1, 1]) { const [qx, qz] = polar(ctx, (sea ? 40 : 28) + s * 3.4, 0.66); ctx.strut(m.rust, [x + s, ctx.ground(x, z) + 1, z], [qx, W - 1, qz], 0.34); }
  }
  // kryształy wyrastające z płycizny
  for (let i = 0; i < (sea ? 16 : 9); i++) {
    const [x, z] = polar(ctx, i * (360 / (sea ? 16 : 9)) + 13, 0.72 + rnd() * 0.06);
    if (Math.min(Math.abs(x), Math.abs(z)) < 9) continue;
    crystals(ctx, x, z, 6, 4 + rnd() * (sea ? 9 : 5));
  }
  crust(ctx, sea ? 170 : 110, sea ? 190 : 120);
  dust(ctx, sea ? 700 : 380, 0xa8f0e2, W + 1, c.roof * 0.6);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Kaplica
// ─────────────────────────────────────────────────────────────────────────────

/** Rzeźba z soli: postać w długiej szacie, wieża albo kilof w ręku. */
export function statue(ctx: CavernCtx, x: number, y: number, z: number, ry: number, s: number, tower: boolean): void {
  const { k, m } = ctx;
  const M = mat4(x, y, z, ry, s, s, s);
  const put = (g: THREE.BufferGeometry): void => k.geo(m.white, g, M);
  const robe = new THREE.LatheGeometry([[0.001, 0], [0.42, 0], [0.4, 0.1], [0.3, 0.7], [0.22, 1.05], [0.25, 1.3], [0.2, 1.42], [0.07, 1.5], [0.06, 1.58]].map(([a, b]) => new THREE.Vector2(a, b)), 40);
  const p = robe.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), f = 1 + 0.07 * Math.sin(a * 11 + p.getY(i) * 1.6) * smooth(1.2, 0.2, p.getY(i)); p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f * 0.82); }
  robe.computeVertexNormals();
  put(robe);
  put(new THREE.SphereGeometry(0.115, 18, 14).scale(0.88, 1.15, 0.95).translate(0, 1.69, 0.01));
  put(new THREE.SphereGeometry(0.15, 18, 12, 0, Math.PI * 2, 0, 1.9).scale(1, 1.15, 1.05).translate(0, 1.7, -0.045)); // welon
  put(new THREE.CylinderGeometry(0.14, 0.24, 0.5, 16, 1, true, Math.PI * 0.6, Math.PI * 0.8).translate(0, 1.45, -0.02));
  put(new THREE.TorusGeometry(0.13, 0.014, 6, 20).rotateX(Math.PI / 2).translate(0, 1.84, -0.02));
  for (const [sx, bend] of [[-1, 1.0], [1, 1.25]] as const) {
    put(new THREE.CylinderGeometry(0.055, 0.075, 0.4, 10).rotateX(-0.35).translate(sx * 0.24, 1.2, 0.05));
    put(new THREE.CylinderGeometry(0.04, 0.05, 0.32, 10).rotateX(Math.PI / 2 - 0.25).rotateY(-sx * 0.55 * bend).translate(sx * 0.17, 1.06, 0.24));
  }
  if (tower) {
    put(new THREE.CylinderGeometry(0.075, 0.09, 0.42, 12).translate(-0.1, 1.27, 0.36));
    for (let i = 0; i < 6; i++) put(new THREE.BoxGeometry(0.035, 0.05, 0.035).translate(-0.1 + Math.cos(i * 1.047) * 0.075, 1.5, 0.36 + Math.sin(i * 1.047) * 0.075));
  } else {
    put(new THREE.CylinderGeometry(0.02, 0.02, 1.3, 8).translate(0.06, 0.95, 0.38));
    put(new THREE.TorusGeometry(0.3, 0.025, 6, 14, 1.4).rotateZ(Math.PI / 2 - 0.7).translate(0.06, 1.3, 0.38));
  }
}

/** Żyrandol z kryształów soli na trzech obręczach. */
function chandelier(ctx: CavernCtx, x: number, y: number, z: number, s: number): void {
  const { k, m, c } = ctx;
  const roof = cavernDome(c, cavernQ(c, x, z)) - 1;
  k.cyl(m.black, 0.04, 0.04, roof - y, x, (roof + y) / 2, z, { seg: 6 });
  k.cyl(m.brass, 0.12, 0.3, 2.4 * s, x, y, z, { seg: 12 });
  const drops: THREE.BufferGeometry[] = [], bulbs: THREE.BufferGeometry[] = [];
  for (const [r, h, n] of [[2.4, -0.9, 24], [1.7, 0.1, 18], [0.95, 0.9, 11]] as const) {
    k.ring(m.brass, r * s, 0.05, x, y + h * s, z, { rx: Math.PI / 2 });
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; ctx.strut(m.brass, [x, y + (h + 0.6) * s, z], [x + Math.cos(a) * r * s, y + h * s, z + Math.sin(a) * r * s], 0.04); }
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, px = x + Math.cos(a) * r * s, pz = z + Math.sin(a) * r * s;
      if (i % 2) bulbs.push(new THREE.SphereGeometry(0.075 * s, 8, 6).scale(1, 1.6, 1).translate(px, y + (h + 0.17) * s, pz));
      for (let j = 0; j < 2; j++) drops.push(new THREE.OctahedronGeometry(0.085 * s, 0).scale(0.8, 1.9, 0.8).translate(px, y + (h - 0.24 - j * 0.32) * s, pz));
    }
  }
  k.geo(m.crystal, merge(drops));
  k.geo(m.bulb, merge(bulbs));
}

function chapel(ctx: CavernCtx): void {
  const { c, k, m, rnd } = ctx;
  const F = -16, hw = c.w / 2, hd = c.d / 2;
  // posadzka z ośmiokątnych płyt soli, wypolerowana
  const tiles = surface((x, y) => {
    const u = (x % 128) / 64 - 1, v = (y % 128) / 64 - 1, a = Math.abs(u), b = Math.abs(v);
    const e = Math.max(a, b, (a + b) * 0.72);
    const n = rockNoise(x / 9, y / 9, 3) * 7;
    if (e > 0.93 && e < 0.985) return [36, 38, 36];
    return e < 0.93 ? [86 + n, 92 + n, 86 + n] : [148 + n, 142 + n, 128 + n];
  });
  tiles.repeat.set(26, 24);
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(hw + 32, c.d - 1.5).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.16, metalness: 0.08 }));
  slab.position.set((hw - 32.6) / 2 + 0.2, F + 0.012, 0);
  ctx.group.add(slab);
  // galeria z torem: gładka ściana, gzyms i balustrada
  k.box(m.white, 0.9, 16.2, c.d - 2, -32.7, F - 0.1, 0);
  k.box(m.white, 1.7, 0.45, c.d - 2, -32.7, -0.44, 0);
  for (const s of [-1, 1]) {
    const len = hd - 9;
    k.box(m.white, 0.42, 0.16, len, -32.4, 1, s * (7.6 + len / 2));
    const n = Math.floor(len / 0.62);
    const bal: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) bal.push(new THREE.LatheGeometry([[0.1, 0], [0.1, 0.1], [0.05, 0.16], [0.12, 0.4], [0.05, 0.75], [0.09, 0.9], [0.09, 1]].map(([a, b]) => new THREE.Vector2(a, b)), 9).translate(-32.4, 0, s * (7.9 + i * 0.62)));
    k.geo(m.white, merge(bal));
  }
  for (let i = 0; i < 9; i++) {
    const z = -40 + i * 10;
    if (Math.abs(z) < 9) continue;
    k.box(m.white, 0.5, 12.5, 1.3, -32.2, F, z);
    k.box(m.white, 0.75, 0.6, 1.9, -32.2, F + 12.5, z);
  }
  // reprezentacyjne schody z podestem
  const steps = 64, run = 28 / steps;
  for (let i = 0; i < steps; i++) k.box(m.white, run + 0.04, 0.5, 14, -34 + run * (i + 0.5), -(16 / steps) * (i + 1) - 0.22, 0);
  k.box(m.red, 0.03, 0.03, 0.03, -6, F, 0);
  for (const s of [-1, 1]) {
    ctx.strut(m.white, [-33, 0.5, s * 7.2], [-6, F + 0.9, s * 7.2], 0.6, 1.1);
    for (let i = 0; i < 10; i++) { const x = -32 + i * 2.8, y = -(16 / 28) * (x + 34); k.box(m.white, 0.9, y - F + 0.3, 0.55, x, F, s * 7.2); }
    for (const [x, y] of [[-33, 0], [-5.6, F]] as const) { k.box(m.white, 1.3, 1.9, 1.3, x, y - 0.05, s * 7.2); k.ball(m.bulb, 0.34, x, y + 2.25, s * 7.2); ctx.light(x, y + 2.4, s * 7.2, 0xffd19a, 60, 22); }
    ctx.block(-19.5, s * 7.2, 27, 0.7);
  }
  // czerwony chodnik schodów i nawy
  for (let i = 0; i < steps; i++) k.box(m.cloth, run + 0.03, 0.02, 3.4, -34 + run * (i + 0.5), -(16 / steps) * (i + 1) + 0.28, 0);
  k.box(m.cloth, 50, 0.03, 3.4, 19, F + 0.015, 0);
  // dwa rzędy kolumn, między nimi łuki
  const cols = c.pillars;
  for (const p of cols) {
    const top = cavernDome(c, cavernQ(c, p.x, p.z));
    k.box(m.white, 4.6, 1.2, 4.6, p.x, F, p.z);
    k.cyl(m.white, 1.65, 1.8, top - F - 3, p.x, F + 1.2 + (top - F - 3) / 2, p.z, { seg: 20 });
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; k.cyl(m.white, 0.16, 0.18, top - F - 4.4, p.x + Math.cos(a) * 1.72, F + 1.4 + (top - F - 4.4) / 2, p.z + Math.sin(a) * 1.72, { seg: 7 }); }
    for (const [h, r] of [[1.35, 2.15], [1.7, 1.95]] as const) k.ring(m.white, r - 0.12, 0.2, p.x, F + h, p.z, { rx: Math.PI / 2 });
    k.cyl(m.white, 3.2, 1.7, 2.6, p.x, 6.5, p.z, { seg: 20 });
    k.box(m.white, 5.6, 0.8, 5.6, p.x, 7.8, p.z);
    k.ball(m.bulb, 0.22, p.x - Math.sign(p.x || 1) * 0, F + 5.2, p.z - Math.sign(p.z) * 2.25);
  }
  for (const s of [-25, 25]) for (let i = 0; i < 4; i++) {
    const x = 7.5 + i * 11;
    k.geo(m.white, new THREE.TorusGeometry(5.5, 0.55, 8, 26, Math.PI), mat4(x, 8.2, s, 0, 1, 0.85, 1.6));
  }
  // ołtarz pod wschodnią ścianą
  const ax = hw - 8;
  for (let i = 0; i < 4; i++) k.box(m.white, 13 - i * 1.6, 0.34, 25 - i * 2.6, ax + 1.6 + i * 0.6, F + i * 0.34, 0);
  k.box(m.white, 2, 1.1, 5.4, ax, F + 1.36, 0);
  k.box(m.linen, 2.1, 0.05, 5.5, ax, F + 2.46, 0);
  k.box(m.linen, 0.04, 0.6, 5.5, ax - 1.03, F + 1.88, 0);
  for (const z of [-2.2, -1.6, 1.6, 2.2]) { k.cyl(m.white, 0.06, 0.07, 0.6, ax, F + 2.8, z, { seg: 8 }); k.ball(m.bulb, 0.06, ax, F + 3.17, z, 1.7); }
  k.box(m.brass, 0.1, 1.5, 0.12, ax, F + 2.5, 0); k.box(m.brass, 0.1, 0.12, 0.8, ax, F + 3.45, 0);
  // nisza ze świętą Barbarą
  k.box(m.white, 1.6, 17, 13, ax + 6.2, F, 0);
  for (const s of [-1, 1]) { k.cyl(m.white, 0.8, 0.9, 12, ax + 4.6, F + 7.3, s * 5, { seg: 16 }); k.box(m.white, 2.2, 0.8, 2.2, ax + 4.6, F + 13.3, s * 5); }
  k.geo(m.white, new THREE.TorusGeometry(5, 0.7, 8, 30, Math.PI), mat4(ax + 4.7, F + 14, 0, Math.PI / 2));
  k.geo(m.bulb, new THREE.TorusGeometry(3.9, 0.07, 6, 40, Math.PI), mat4(ax + 5.2, F + 13.2, 0, Math.PI / 2));
  k.box(m.white, 2.4, 3.6, 3, ax + 4, F + 1.3, 0);
  statue(ctx, ax + 3.9, F + 4.9, 0, -Math.PI / 2, 4.1, true);
  statue(ctx, ax + 1.5, F + 1.4, -9.5, -Math.PI / 2, 2.4, false);
  statue(ctx, ax + 1.5, F + 1.4, 9.5, -Math.PI / 2, 2.4, false);
  ctx.light(ax - 6, F + 6.5, 0, 0xffd6a0, 95, 30);
  ctx.block(ax + 3, 0, 12, 24);
  // organy przy południowej ścianie
  {
    const z = hd - 5;
    k.box(m.woodH, 15, 3.4, 3, 24, F, z + 0.6);
    k.box(m.wood, 5, 1.3, 1.2, 24, F, z - 1.8);
    for (let i = 0; i < 31; i++) { const t = Math.abs(i - 15) / 15, h = 4.2 + 7 * (1 - t) + (i % 5) * 0.35; k.cyl(m.steel, 0.2, 0.2, h, 17 + i * 0.467, F + 3.4 + h / 2, z, { seg: 10 }); }
    ctx.block(24, z, 15.4, 4.6);
    ctx.miners.push({ x: 24, z: z - 3, ry: 0, act: 'sit', y: F, civil: true });
    k.box(m.woodH, 1.6, 0.44, 0.5, 24, F, z - 3.05);
  }
  // płaskorzeźby w bocznych nawach
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const x = 2 + i * 13, z = s * (hd - 2.2);
    if (s > 0 && x > 10 && x < 38) continue;
    k.box(m.white, 7, 5, 0.5, x, F + 2.6, z);
    k.box(m.concrete, 6.2, 4.2, 0.16, x, F + 3, z - s * 0.28);
    for (let j = 0; j < 5; j++) { const px = x - 2.3 + j * 1.15; k.cyl(m.white, 0.2, 0.34, 1.7, px, F + 4, z - s * 0.38, { seg: 9 }); k.ball(m.white, 0.21, px, F + 5.1, z - s * 0.4); }
    ctx.strut(m.white, [x - 2.8, F + 6.4, z - s * 0.35], [x + 2.8, F + 5.6, z - s * 0.35], 0.1);
    k.ball(m.bulb, 0.13, x, F + 7.9, z - s * 0.5);
  }
  // ławki i ludzie: w dzień świętej Barbary nikt tu nie jest sam
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
    const x = 0 + i * 3.1, z = s * 9.4;
    k.box(m.woodH, 0.5, 0.08, 11.5, x, F + 0.45, z);
    k.box(m.woodH, 0.08, 0.6, 11.5, x - 0.28, F + 0.5, z, { rz: 0.1 });
    for (const e of [-5.5, 0, 5.5]) k.box(m.wood, 0.55, 0.46, 0.1, x, F, z + e);
    ctx.block(x, z, 0.8, 11.6);
    for (let j = 0; j < 5; j++) if (rnd() < 0.34) ctx.miners.push({ x: x + 0.05, z: z - 4.4 + j * 2.2, y: F, ry: Math.PI / 2, act: 'sit', civil: rnd() < 0.5, female: rnd() < 0.45 });
  }
  for (const [x, z] of [[33, -3.5], [34.5, 3], [31.5, 5.4], [33.6, -6]] as const) ctx.miners.push({ x, z, y: F, ry: Math.PI / 2, act: 'kneel', civil: x > 33 });
  ctx.miners.push({ x: -29, z: 12, ry: Math.PI / 2, act: 'stand', y: 0 }, { x: -38, z: -20, ry: 0, act: 'walk', to: [-38, -40] }, { x: -3, z: 18, ry: 1.8, act: 'stand', civil: true }, { x: -2, z: 19.4, ry: -2, act: 'stand', civil: true, female: true });
  // świeczniki przed figurami
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const z = s * (7.8 + (i % 3) * 0.5), x = ax - 5 + Math.floor(i / 3) * 0.5; k.cyl(m.linen, 0.04, 0.05, 0.3 + (i % 4) * 0.08, x, F + 0.17, z, { seg: 7 }); k.ball(m.ember, 0.04, x, F + 0.42 + (i % 4) * 0.05, z, 1.8); }
  // pięć żyrandoli
  for (const [x, z, s] of [[6, 0, 1.5], [22, 0, 1.9], [38, 0, 1.5], [14, -14, 1.05], [30, 14, 1.05]] as const) { chandelier(ctx, x, 7, z, s); ctx.light(x, 5.4, z, 0xffd9a4, 110, 34); }
  ctx.lamps.push({ x: 6, y: 5, z: 0, color: 0xffd2a0, power: 1500 }, { x: 22, y: 5.2, z: 0, color: 0xffd2a0, power: 2300 }, { x: 38, y: 5, z: 0, color: 0xffd2a0, power: 1500 },
    { x: 14, y: 5, z: -14, color: 0xffcf96, power: 800 }, { x: 30, y: 5, z: 14, color: 0xffcf96, power: 800 }, { x: ax - 3, y: F + 9, z: 0, color: 0xffe6c0, power: 800 },
    { x: -40, y: 8, z: -26, color: 0xffc58a, power: 700 }, { x: -40, y: 8, z: 26, color: 0xffc58a, power: 700 });
  ctx.sign(['KAPLICA ŚWIĘTEJ BARBARY', 'WYKUTA W SOLI 1911–1938'], 7, 1.4, -33.6, 2.7, -14, -Math.PI / 2, { bg: '#d9d3bc', fg: '#3a2410', border: '#8d6a2c', glow: 0.5 });
  k.box(m.iron, 0.1, 2.9, 0.1, -33.5, 0, -11); k.box(m.iron, 0.1, 2.9, 0.1, -33.5, 0, -17);
  dust(ctx, 260, 0xffe2b4, F + 2, 16);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Kryształy
// ─────────────────────────────────────────────────────────────────────────────

function crystalHall(ctx: CavernCtx): void {
  const { c, m, group, rnd } = ctx;
  const ice = c.id === 'cv_lodowa';
  const list: THREE.Matrix4[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  // belki selenitu: od dna do ścian i stropu, zawsze ponad głową tam, gdzie przecinają tor
  const n = ice ? 150 : 95;
  for (let i = 0; i < n; i++) {
    const [x, z] = polar(ctx, rnd() * 360, 0.2 + rnd() * 0.72);
    if (Math.abs(x) < 8) continue;
    const y = ctx.ground(x, z);
    const h = (ice ? 9 : 7) + rnd() * rnd() * (ice ? 42 : 30), r = h * (0.028 + rnd() * 0.022) + 0.15;
    const a = rnd() * Math.PI * 2, lean = 0.12 + rnd() * 0.75;
    const dir = new THREE.Vector3(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean));
    // nie kładziemy belki w poprzek toru niżej niż 8 m
    const cross = -x / (dir.x || 1e-6);
    if (cross > 0 && cross < h + 4 && y + dir.y * cross < 8.5) dir.x *= -1;
    list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.8, z), new THREE.Quaternion().setFromUnitVectors(up, dir), new THREE.Vector3(r, h, r)));
    if (r > 0.45) ctx.block(x, z, r * 1.8, r * 1.8);
    for (let j = 0; j < 4; j++) {
      const hh = 0.6 + rnd() * 2.6, px = x + (rnd() - 0.5) * 4, pz = z + (rnd() - 0.5) * 4;
      list.push(mat4(px, ctx.ground(px, pz) - 0.2, pz, rnd() * 6, hh * 0.14, hh, hh * 0.14, (rnd() - 0.5) * 1.1, (rnd() - 0.5) * 1.1));
    }
  }
  const mat = m.crystal.clone();
  mat.onBeforeCompile = m.crystal.onBeforeCompile;
  mat.customProgramCacheKey = m.crystal.customProgramCacheKey;
  mat.color.setHex(ice ? 0xcfe6f6 : 0xf2efe2);
  mat.emissive.setHex(ice ? 0x2f6f96 : 0x6d5a3a);
  mat.emissiveIntensity = 0.5;
  const mesh = new THREE.InstancedMesh(crystalGeometry(), mat, list.length);
  list.forEach((M, i) => mesh.setMatrixAt(i, M));
  mesh.computeBoundingSphere();
  group.add(mesh);
  const [ca, cb, cc] = ice ? [0x7fc4ff, 0xbfe4ff, 0x6fe0e8] : [0xffd9a0, 0x9fe6dc, 0xffb878];
  const P = ice ? 4200 : 2300;
  for (const [a, q, col] of [[35, 0.5, ca], [140, 0.55, cb], [220, 0.5, cc], [320, 0.55, ca]] as const) {
    const [x, z] = polar(ctx, a, q);
    ctx.lamps.push({ x, y: ctx.ground(x, z) + 3.5, z, color: col, power: P });
    ctx.light(x, ctx.ground(x, z) + 3, z, col, 80, 30);
  }
  ctx.lamps.push({ x: 0, y: c.roof * 0.6, z: 0, color: cb, power: P * 0.8 });
  crust(ctx, 130, ice ? 170 : 110);
  dust(ctx, 480, ice ? 0xbfe6ff : 0xfff0cf, -6, c.roof * 0.7);
  // tor wśród kryształów: słupki z lampami, żeby było widać drogę
  for (let z = -c.d / 2 + 16; z < c.d / 2 - 10; z += 17) {
    ctx.k.box(m.iron, 0.1, 2.4, 0.1, 3.4, 0, z);
    ctx.k.ball(m.bulb, 0.15, 3.4, 2.5, z);
    ctx.light(3.2, 2.4, z, SODIUM, 40, 18);
  }
  if (ice) {
    // brygada pomiarowa: ostrożnie zbiera próbki
    const [x, z] = [15, 26];
    boxes(ctx, x, z, 5, 0.4);
    ctx.miners.push({ x: x - 3, z: z + 2, ry: 1, act: 'stand' }, { x: x + 3.2, z: z - 2, ry: 2.2, act: 'kneel' }, { x: x - 1, z: z - 4, ry: 2.8, act: 'point' });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Las filarów
// ─────────────────────────────────────────────────────────────────────────────

function pillarHall(ctx: CavernCtx): void {
  const { c, rnd } = ctx;
  const busy = c.id === 'cv_komory', alongX = busy;
  const L = 5200;
  for (const [a, q, col] of [[20, 0.72, SODIUM], [75, 0.6, SODIUM], [150, 0.74, COOL], [205, 0.6, SODIUM], [265, 0.72, SODIUM], [320, 0.62, COOL]] as const) {
    const [x, z] = polar(ctx, a, q);
    // maszt nie może wyrosnąć w filarze
    const p = c.pillars.find((k) => Math.hypot(k.x - x, k.z - z) < k.r + 2.5);
    const [lx, lz] = p ? [p.x + (p.r + 3.5) * Math.sign(-p.x || 1), p.z + 1.5] : [x, z];
    const [ax, az] = polar(ctx, a + 180, 0.15);
    ctx.lamps.push({ x: lx, y: ctx.ground(lx, lz) + 7, z: lz, color: col, power: L, aim: [ax, 1, az] });
  }
  ctx.lamps.push({ x: 0, y: 6, z: 0, color: SODIUM, power: L * 0.5 });
  // przodki przy filarach: ludzie, hałdy, wózki, girlandy od filara do filara
  c.pillars.forEach((p, i) => {
    const a = (i * 2.4) % 6.283, x = p.x + Math.cos(a) * (p.r + 1.5), z = p.z + Math.sin(a) * (p.r + 1.5);
    const face = Math.atan2(p.x - x, p.z - z);
    if (i % 3 !== 1 || busy) crew(ctx, x, z, face, i % 2 ? ['pick', 'shovel'] : i % 3 ? ['drill', 'pick'] : ['pick', 'pick', 'shovel'], 1.9);
    if (i % 4 === 0) { const q = a + 1.5; heap(ctx, p.x + Math.cos(q) * (p.r + 3), p.z + Math.sin(q) * (p.r + 3), 1.7 + rnd() * 1.2); }
    if (i % 5 === 2) { const q = a - 1.6; boxes(ctx, p.x + Math.cos(q) * (p.r + 2), p.z + Math.sin(q) * (p.r + 2), 5, q); }
  });
  const half = (alongX ? c.w : c.d) * 0.36;
  for (const s of [-1, 1]) {
    const pts = Array.from({ length: 14 }, (_, i) => { const t = -half + (i * half * 2) / 13; return (alongX ? [t, s * 7] : [s * 7, t]) as [number, number]; });
    garland(ctx, pts, 3.4, 2);
  }
  // boczne tory między filarami a torem głównym
  if (alongX) { pusher(ctx, -half, 10.5, half * 0.1, 10.5); pusher(ctx, half, -10.5, half * 0.05, -10.5); track(ctx, half * 0.2, 10.5, half, 10.5); }
  else { pusher(ctx, 10.5, -half, 10.5, half * 0.1); pusher(ctx, -10.5, half, -10.5, half * 0.05); track(ctx, 10.5, half * 0.2, 10.5, half); }
  for (let i = 0; i < 6; i++) { const t = half * 0.35 + i * 2.5; const [x, z] = alongX ? [t, 10.5] : [10.5, t]; wagon(ctx, x, ctx.ground(x, z) + 0.06, z, alongX ? Math.PI / 2 : 0, i !== 4); ctx.block(x, z, alongX ? 2.4 : 1.4, alongX ? 1.4 : 2.4); }
  const free = (a: number, q: number): [number, number] | null => { const [x, z] = polar(ctx, a, q); return c.pillars.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 5) || Math.min(Math.abs(x), Math.abs(z)) < 13 ? null : [x, z]; };
  let sheds = 0, heads = 0;
  for (let a = 15; a < 360 && (sheds < 2 || heads < 2); a += 12) {
    const s = free(a, 0.5);
    if (!s) continue;
    if (sheds <= heads && sheds < 2) { shed(ctx, s[0], s[1], Math.atan2(-s[0], -s[1]), sheds ? 'WARSZTAT' : 'ODDZIAŁ G-9'); ctx.miners.push({ x: s[0] * 0.86, z: s[1] * 0.86, ry: a, act: 'point' }, { x: s[0] * 0.83, z: s[1] * 0.88, ry: a + 2.5, act: 'stand' }); sheds++; }
    else if (heads < 2) { roadheader(ctx, s[0], s[1], Math.atan2(s[0], s[1])); heads++; }
    a += 40;
  }
  crust(ctx, 90, 60);
  dust(ctx, 420, 0xffdcae, 0, c.roof * 0.7);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Osada Solna
// ─────────────────────────────────────────────────────────────────────────────

/** Dom górniczy: zrąb, spadzisty dach z gontu, ganek, okna ze światłem. Front w stronę `ry`. */
function house(ctx: CavernCtx, x: number, z: number, ry: number, w: number, d: number, floors: number, sign?: string): void {
  const { k, m, rnd } = ctx;
  const y = ctx.ground(x, z), h = floors * 2.7 + 0.3, c = Math.cos(ry), s = Math.sin(ry);
  const at = (a: number, b: number): [number, number] => [x + a * c + b * s, z - a * s + b * c];
  const M = mat4(x, y, z, ry);
  k.box(m.concrete, w + 0.3, 2.4, d + 0.3, x, y - 2.1, z, { ry });
  k.box(m.woodH, w, h, d, x, y + 0.3, z, { ry });
  for (const a of [-w / 2, w / 2]) for (const b of [-d / 2, d / 2]) { const [px, pz] = at(a, b); k.box(m.wood, 0.26, h, 0.26, px, y + 0.3, pz, { ry }); }
  // dach dwuspadowy z okapem i szczyty
  const rise = w * 0.42, half = w / 2 + 0.55, slope = Math.hypot(half, rise), ang = Math.atan2(rise, half);
  for (const e of [-1, 1]) k.geo(m.rust, new THREE.BoxGeometry(slope, 0.16, d + 1.1).applyMatrix4(mat4((e * half) / 2, h + 0.35 + rise / 2, 0, 0, 1, 1, 1, 0, -e * ang)), M);
  const gable = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, rise)]);
  for (const b of [-d / 2 + 0.02, d / 2 - 0.12]) k.geo(m.wood, new THREE.ExtrudeGeometry(gable, { depth: 0.1, bevelEnabled: false }).translate(0, h + 0.28, b), M);
  const [cx, cz] = at(w * 0.22, -d * 0.2);
  k.box(m.concrete, 0.7, rise + 1.4, 0.7, cx, y + h + 0.3, cz, { ry });
  // okna i drzwi
  const win = (a: number, b: number, h0: number, turn: number): void => {
    const [px, pz] = at(a, b);
    const lit = rnd() < 0.74;
    k.box(m.white, 1.24, 1.34, 0.08, px, y + h0 - 0.12, pz, { ry: ry + turn });
    const o = turn ? [Math.sign(a) * 0.05, 0] : [0, Math.sign(b) * 0.05], [qx, qz] = at(a + o[0], b + o[1]);
    k.box(lit ? m.bulb : m.black, 1, 1.1, 0.06, qx, y + h0, qz, { ry: ry + turn });
    const [rx, rz] = at(a + o[0] * 1.9, b + o[1] * 1.9);
    k.box(m.white, 0.07, 1.1, 0.05, rx, y + h0, rz, { ry: ry + turn });
    k.box(m.white, 1, 0.07, 0.05, rx, y + h0 + 0.6, rz, { ry: ry + turn });
  };
  for (let f = 0; f < floors; f++) {
    for (const a of w > 7 ? [-w * 0.33, w * 0.33] : [w * 0.28]) win(a, d / 2 + 0.02, 1.25 + f * 2.7, 0);
    if (f > 0) win(0, d / 2 + 0.02, 1.25 + f * 2.7, 0);
    for (const e of [-1, 1]) win(e * (w / 2 + 0.02), 0, 1.25 + f * 2.7, Math.PI / 2);
  }
  const da = w > 7 ? 0 : -w * 0.2, [px, pz] = at(da, d / 2 + 0.05);
  k.box(m.green, 1.05, 2.15, 0.1, px, y + 0.3, pz, { ry });
  const [gx, gz] = at(da, d / 2 + 0.8);
  k.box(m.woodH, 2.6, 0.3, 1.6, gx, y, gz, { ry });
  for (const e of [-1.15, 1.15]) { const [ex, ez] = at(da + e, d / 2 + 1.5); k.box(m.wood, 0.12, 2.5, 0.12, ex, y + 0.2, ez); }
  k.box(m.rust, 3, 0.1, 2, gx, y + 2.7, gz, { ry, rx: 0.2 });
  const [lx, lz] = at(da + 0.8, d / 2 + 0.4);
  k.ball(m.bulb, 0.13, lx, y + 2.2, lz);
  if (sign) { const [sx, sz] = at(0, d / 2 + 0.2); ctx.sign([sign], Math.min(w - 0.6, 6), 0.8, sx, y + h - 0.1, sz, ry, { bg: '#5a2314', glow: 0.8 }); ctx.light(gx, y + 2.6, gz, 0xffcf8f, 70, 20); }
  ctx.block(x, z, Math.abs(w * c) + Math.abs(d * s) + 0.2, Math.abs(w * s) + Math.abs(d * c) + 0.2);
}

function town(ctx: CavernCtx): void {
  const { c, k, m, rnd } = ctx;
  water(ctx, 0x1c8a80);
  ctx.lamps.push({ x: -70, y: 26, z: -40, color: 0xffc98c, power: 6500 }, { x: 60, y: 28, z: -44, color: 0xffc98c, power: 6500 }, { x: -60, y: 22, z: 50, color: 0xffc98c, power: 5200 }, { x: 64, y: 22, z: 52, color: 0xffc98c, power: 5200 }, { x: 0, y: 34, z: 0, color: 0xffe0b4, power: 6500 }, { x: -4, y: -7, z: 86, color: TEAL, power: 700 });
  // wielkie kule lamp pod sklepieniem: „słońca” osady
  for (const l of ctx.lamps.slice(0, 5)) { k.ball(m.bulb, 1.5, l.x, l.y + 2.4, l.z); k.cyl(m.black, 0.06, 0.06, cavernDome(c, cavernQ(c, l.x, l.z)) - l.y - 3, l.x, (cavernDome(c, cavernQ(c, l.x, l.z)) + l.y + 3) / 2, l.z, { seg: 6 }); k.cyl(m.green, 0.5, 2.2, 1.1, l.x, l.y + 3.8, l.z, { seg: 20, open: true }); }
  const named: Record<string, string> = { '0:0': 'KARCZMA „POD STROPEM”', '0:2': 'SKLEP GS NR 47', '1:1': 'ŁAŹNIA', '2:0': 'POCZTA', '3:2': 'SZKOŁA PODZIEMNA' };
  const rows: Array<[number, number, number[]]> = [
    [-22, 0, [-92, -76, -58, -40, 4, 22, 40, 78, 94]], [-46, 0, [-86, -68, -50, -36, 2, 20, 38, 74]], [-72, 0, [-56, -38, 4, 24, 42]],
    [23, Math.PI, [-84, -66, -26, -8, 10, 56, 74, 92]], [47, Math.PI, [-76, -62, -28, -10, 8, 24, 56, 74]],
  ];
  rows.forEach(([z, ry, xs], j) => xs.forEach((x, i) => {
    if (cavernQ(c, x, z) > 0.86 || c.pillars.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 7)) return;
    // ulice zostają wolne
    if (TOWN_STREETS.some((s) => Math.abs(s[0][0] - x) < 8 && Math.sign(s[1][1]) === Math.sign(z))) return;
    const name = named[`${j}:${i}`];
    house(ctx, x, z + (rnd() - 0.5) * 1.6, ry + (rnd() - 0.5) * 0.12, name ? 10.5 : 6.6 + rnd() * 2.4, name ? 8.5 : 7 + rnd() * 1.6, name || rnd() < 0.36 ? 2 : 1, name);
  }));
  // latarnie wzdłuż toru i ulic
  for (let x = -100; x <= 100; x += 20) for (const z of [-9, 9]) {
    k.cyl(m.iron, 0.06, 0.1, 3.8, x, 1.9, z, { seg: 8 });
    k.ball(m.bulb, 0.26, x, 4, z);
    k.cyl(m.iron, 0.03, 0.34, 0.24, x, 4.3, z, { seg: 10 });
    if (z > 0) ctx.light(x, 3.8, z, SODIUM, 70, 26);
  }
  for (const s of TOWN_STREETS) for (const p of [s[1], s[3], s[4]]) { const y = ctx.ground(p[0] + 3.4, p[1]); k.cyl(m.iron, 0.06, 0.1, 3.6, p[0] + 3.4, y + 1.8, p[1], { seg: 8 }); k.ball(m.bulb, 0.24, p[0] + 3.4, y + 3.8, p[1]); ctx.light(p[0] + 3.4, y + 3.6, p[1], SODIUM, 60, 24); }
  // mury oporowe na krawędziach tarasów
  // rynek: studnia, ławki, stragany, pranie, gołębnik z papieru
  k.cyl(m.concrete, 1.5, 1.6, 0.9, 12, ctx.ground(12, 13) + 0.45, 13, { seg: 18 });
  k.cyl(m.brine, 1.2, 1.2, 0.06, 12, ctx.ground(12, 13) + 0.86, 13, { seg: 18 });
  for (const e of [-1.3, 1.3]) k.box(m.wood, 0.16, 2.6, 0.16, 12 + e, 0, 13);
  k.box(m.rust, 3.6, 0.12, 2, 12, 2.6, 13); k.cyl(m.wood, 0.12, 0.12, 2.5, 12, 2, 13, { rz: Math.PI / 2 });
  ctx.block(12, 13, 3.2, 3.2);
  for (const [x, z, col] of [[-24, 12.5, m.red], [-16, 12.5, m.blue], [28, -12.5, m.green]] as const) {
    k.box(m.woodH, 4, 0.9, 1.6, x, 0, z);
    for (const a of [-1.9, 1.9]) for (const b of [-0.9, 0.9]) k.box(m.wood, 0.1, 2.4, 0.1, x + a, 0, z + b);
    k.box(col, 4.6, 0.08, 2.6, x, 2.4, z, { rx: z > 0 ? 0.16 : -0.16 });
    for (let i = 0; i < 9; i++) k.ball(i % 3 ? m.yellow : m.red, 0.14, x - 1.6 + i * 0.4, 1, z + (rnd() - 0.5) * 0.9);
    ctx.block(x, z, 4.4, 2);
    ctx.miners.push({ x, z: z + (z > 0 ? 1.4 : -1.4), ry: z > 0 ? Math.PI : 0, act: 'stand', civil: true, female: true }, { x: x - 1, z: z - (z > 0 ? 1.7 : -1.7), ry: z > 0 ? 0 : Math.PI, act: 'stand', civil: true });
  }
  for (const x of [-36, -4, 50]) for (const z of [-7.4, 7.4]) { k.box(m.woodH, 2.2, 0.08, 0.5, x, 0.45, z); for (const e of [-0.9, 0.9]) k.box(m.iron, 0.08, 0.45, 0.45, x + e, 0, z); k.box(m.woodH, 2.2, 0.4, 0.06, x, 0.65, z + Math.sign(z) * 0.24); ctx.block(x, z, 2.2, 0.6); ctx.miners.push({ x: x - 0.5, z, ry: z > 0 ? Math.PI : 0, act: 'sit', y: ctx.ground(x, z), civil: true, female: x < 0 }); }
  // przechodnie na głównej ulicy i ulicach w górę i w dół
  for (const [x0, z0, x1, z1] of [[-90, 6.6, 60, 6.8], [80, -6.6, -70, -6.7], [40, 6, -30, 6.2], [-46, 10, -46, 68], [38, 66, 38, 9], [-20, -10, -20, -68], [58, -66, 58, -10], [-70, -34.5, 10, -34.5], [70, 35.5, -20, 35.5]] as const) ctx.miners.push({ x: x0, z: z0, to: [x1, z1], ry: 0, act: 'walk', civil: rnd() < 0.7, female: rnd() < 0.5 });
  for (const [x, z] of [[8, 8.4], [9.5, 9.6], [7.6, 10], [-46, 26], [-44.6, 27.2], [30, 8], [-14, -29], [-12.6, -28.2]] as const) ctx.miners.push({ x, z, ry: rnd() * 6, act: 'stand', civil: rnd() < 0.6, female: rnd() < 0.5 });
  // ogródki przy stawie: grzybnia w skrzyniach
  for (let i = 0; i < 6; i++) { const x = -40 + i * 7, z = 69; if (Math.abs(x - 38) < 5 || Math.abs(x + 46) < 5) continue; const y = ctx.ground(x, z); k.box(m.woodH, 4.6, 0.5, 2, x, y - 0.05, z); for (let j = 0; j < 7; j++) { const px = x - 1.9 + j * 0.62; k.cyl(m.linen, 0.04, 0.05, 0.3, px, y + 0.6, z + (rnd() - 0.5), { seg: 6 }); k.ball(m.white, 0.13, px, y + 0.74, z + (rnd() - 0.5), 0.6); } ctx.block(x, z, 4.8, 2.2); }
  // nisze mieszkalne wykute w ścianie: światła wysoko nad dachami
  for (let i = 0; i < 90; i++) {
    const a = rnd() * 360, y = 9 + rnd() * 15, [ux, uz] = polar(ctx, a, 1);
    if (Math.min(Math.abs(ux), Math.abs(uz)) < 14) continue;
    const t = Math.pow(Math.max(0, 1 - Math.pow((y - 7) / (c.roof - 7), 2.3)), 1 / 2.3), f = (t * 0.945) / cavernQ(c, ux, uz), x = ux * f, z = uz * f, ry = Math.atan2(-x, -z);
    k.box(m.iron, 1.8, 2, 0.7, x, y, z, { ry });
    k.box(m.bulb, 1.3, 1.4, 0.74, x, y + 0.3, z, { ry });
    k.box(m.wood, 0.1, 1.4, 0.78, x, y + 0.3, z, { ry });
    k.box(m.woodH, 2.6, 0.12, 1.6, x - (x / Math.hypot(x, z)) * 0.7, y - 0.1, z - (z / Math.hypot(x, z)) * 0.7, { ry });
  }
  crust(ctx, 90, 70);
  dust(ctx, 300, 0xffe0b0, 0, 30);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Komora Przebicia
// ─────────────────────────────────────────────────────────────────────────────

/** Bez załogi: tu od pięciu dni nikt nie pracuje. Obóz i znaki fabuły stawia `MineBuilder`. */
function breach(ctx: CavernCtx): void {
  const { c, k, m, rnd } = ctx;
  water(ctx, 0x1c8f8a);
  const P = 5200;
  ctx.lamps.push({ x: -62, y: -14, z: 10, color: TEAL, power: P * 0.9 }, { x: -58, y: -14, z: -46, color: TEAL, power: P * 0.5 }, { x: 20, y: 9, z: 44, color: SODIUM, power: P * 0.7, aim: [40, 10, -10] }, { x: 70, y: 36, z: -10, color: SODIUM, power: P, aim: [0, 0, 20] }, { x: 0, y: 34, z: 0, color: 0xa9e4dc, power: P * 0.9 }, { x: 34, y: 34, z: -76, color: COOL, power: P * 0.6, aim: [-30, 0, 20] });
  waterfall(ctx, 196, 14, 12);
  for (const [x, z, n, big] of [[-14, -12, 11, 17], [15, -13, 10, 14], [18, 13, 11, 17], [-16, 13, 9, 13], [-25, 0, 7, 9], [25.5, -1, 7, 9], [-9.5, -24, 6, 7], [10.5, 24, 6, 7.5], [-20, 46, 9, 12], [24, 62, 10, 15], [-22, -44, 8, 11], [-12, 74, 8, 10], [16, -52, 9, 13], [82, 20, 10, 16], [90, -14, 8, 12], [64, 56, 9, 12]] as const) crystals(ctx, x, z, n, big);
  for (let i = 0; i < 14; i++) { const [x, z] = polar(ctx, 118 + i * 10, 0.8 + rnd() * 0.05); if (ctx.ground(x, z) < 0) crystals(ctx, x, z, 6, 6 + rnd() * 10); }
  // przebicie: rozdarta ściana na wschodnim tarasie, za nią ciemność i rumosz
  {
    const [ux, uz] = polar(ctx, 0, 1), x = ux * 0.94, z = uz;
    k.geo(m.void, new THREE.CircleGeometry(8, 9), mat4(x - 1.2, ctx.ground(80, 0) + 6, z, -Math.PI / 2, 1, 1.1, 1));
    for (let i = 0; i < 46; i++) { const a = rnd() * Math.PI * 2, r = 7.4 + rnd() * 2.2, s = 0.8 + rnd() * 2; k.geo(m.rock, new THREE.DodecahedronGeometry(s, 0), mat4(x - 2 + rnd() * 1.6, ctx.ground(80, 0) + 6 + Math.sin(a) * r * 1.1, z + Math.cos(a) * r, rnd() * 6, 1, 1, 1, rnd() * 6)); }
    for (let i = 0; i < 40; i++) { const px = x - 5 - rnd() * 16, pz = z + (rnd() - 0.5) * 20, s = 0.3 + rnd() * 1.1; k.geo(m.rock, new THREE.DodecahedronGeometry(s, 0), mat4(px, ctx.ground(px, pz) + s * 0.4, pz, rnd() * 6)); }
  }
  for (let z = -90; z <= 90; z += 18) { if (Math.abs(z) < 5) continue; k.box(m.iron, 0.1, 2.6, 0.1, 3.6, 0, z); k.ball(m.bulb, 0.16, 3.6, 2.7, z); ctx.light(3.4, 2.6, z, SODIUM, 60, 24); }
  garland(ctx, [[35, 48], [46, 48], [54, 46], [62, 40], [70, 34], [76, 26]], 3, 2);
  ctx.sign(['TARAS WIDOKOWY', 'WSTĘP NA WŁASNE RYZYKO'], 4, 0.9, 30, 2.6, 50, -0.9);
  k.box(m.iron, 0.1, 2.2, 0.1, 30, 0, 50.1);
  crust(ctx, 150, 170);
  dust(ctx, 700, 0xc9f4ea, -16, 48);
}

/** Drogie faktury tafli i wodospadu, każda w osobnej klatce, zanim zacznie się wyposażanie groty. */
export function* prepareCavern(ctx: CavernCtx): Generator<void> {
  if (ctx.c.water === undefined) return;
  ripple();
  yield;
  streaks();
  yield;
}

export function furnishCavern(ctx: CavernCtx): void {
  ({ pit, lake, chapel, crystal: crystalHall, pillars: pillarHall, town, breach } as const)[ctx.c.kind](ctx);
}
