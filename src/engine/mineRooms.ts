/**
 * mineRooms.ts — życie w komorach Kopalni S-47: załogi i sprzęt dostawione do stałego wyposażenia z MineBuilder.
 *
 * Komora jest płaska, a jej środek zajmuje tor (oś x = 0 lub z = 0), więc wszystko stoi z boku.
 * Stare Zroby i Skarbiec Mierniczego nie mają tu wpisu: tam ma być pusto.
 */

import * as THREE from 'three';
import { MINE_CHAMBERS } from '../data/mineData';
import { openSite, type BuiltCavern, type CavernCtx, type MinerAct, type MinerSpec } from './mineCaverns';
import { makeRng, merge, type Mats, type Signs } from './mineKit';
import type { Worker } from './mineCrew';
import { stationLevel } from './mineLevels';
import { barrels, boxes, heap, track, wagon } from './mineWorks';

const N = Math.PI, S = 0, E = Math.PI / 2, W = -Math.PI / 2;

const man = (c: CavernCtx, x: number, z: number, ry: number, act: MinerAct, o: Partial<MinerSpec> = {}): void => { c.miners.push({ x, z, ry, act, ...o }); };
/** Tam i z powrotem. */
const walk = (c: CavernCtx, x: number, z: number, tx: number, tz: number, act: 'walk' | 'push' = 'walk'): void => man(c, x, z, 0, act, { to: [tx, tz] });

function desk(c: CavernCtx, x: number, z: number, w: number, d: number, top: THREE.Material = c.m.woodH): void {
  const { k, m } = c;
  k.box(top, w, 0.06, d, x, 0.74, z);
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(m.wood, 0.08, 0.74, 0.08, x + a * (w / 2 - 0.1), 0, z + b * (d / 2 - 0.1));
  c.block(x, z, w, d);
}

function stool(c: CavernCtx, x: number, z: number): void {
  c.k.cyl(c.m.woodH, 0.2, 0.2, 0.05, x, 0.44, z, { seg: 14 });
  for (let i = 0; i < 3; i++) { const a = i * 2.09; c.strut(c.m.wood, [x + Math.cos(a) * 0.2, 0, z + Math.sin(a) * 0.2], [x + Math.cos(a) * 0.1, 0.43, z + Math.sin(a) * 0.1], 0.04); }
}

function bench(c: CavernCtx, x: number, z: number, len: number, alongX = true): void {
  const { k, m } = c;
  k.box(m.woodH, alongX ? len : 0.36, 0.06, alongX ? 0.36 : len, x, 0.42, z);
  for (const s of [-1, 1]) k.box(m.wood, alongX ? 0.08 : 0.32, 0.42, alongX ? 0.32 : 0.08, x + (alongX ? s * (len / 2 - 0.25) : 0), 0, z + (alongX ? 0 : s * (len / 2 - 0.25)));
  c.block(x, z, alongX ? len : 0.4, alongX ? 0.4 : len);
}

/** Szafki robotnicze w rzędzie, frontem w stronę `face`. */
function lockers(c: CavernCtx, x: number, z: number, n: number, face: number): void {
  const { k, m } = c, ux = Math.cos(face), uz = -Math.sin(face), fx = Math.sin(face), fz = Math.cos(face);
  for (let i = 0; i < n; i++) {
    const o = (i - (n - 1) / 2) * 0.62, px = x + ux * o, pz = z + uz * o;
    k.box(i % 5 === 3 ? m.blue : m.green, 0.58, 1.9, 0.5, px, 0.08, pz, { ry: face });
    k.box(m.black, 0.3, 0.03, 0.02, px + fx * 0.255, 1.72, pz + fz * 0.255, { ry: face });
    k.box(m.steel, 0.03, 0.12, 0.03, px + fx * 0.26 + ux * 0.2, 1.05, pz + fz * 0.26 + uz * 0.2, { ry: face });
  }
  c.block(x, z, Math.abs(ux) * n * 0.62 + 0.5, Math.abs(uz) * n * 0.62 + 0.5);
}

/** Ubranie zaczepione za kołnierz: kurtka z rękawami i zwisające nogawki. */
function clothes(ry: number): THREE.BufferGeometry {
  const jacket = new THREE.CylinderGeometry(0.09, 0.23, 0.62, 9, 3).scale(1, 1, 0.5).translate(0, -0.31, 0);
  const parts: THREE.BufferGeometry[] = [jacket];
  for (const s of [-1, 1]) {
    parts.push(new THREE.CylinderGeometry(0.055, 0.045, 0.56, 7).rotateZ(s * 0.13).translate(s * 0.2, -0.38, 0.02));
    parts.push(new THREE.CylinderGeometry(0.085, 0.065, 0.66, 7).rotateZ(s * 0.05).translate(s * 0.085, -0.88, 0));
  }
  return merge(parts).rotateY(ry);
}

/** Łaźnia łańcuszkowa: ubrania górników wiszą pod stropem na łańcuchach. */
function chainRoom(c: CavernCtx, x0: number, x1: number, z0: number, z1: number, top: number): void {
  const { k, m, rnd } = c;
  for (let x = x0; x <= x1 + 0.01; x += 1.15) {
    k.box(m.iron, 0.08, 0.12, z1 - z0 + 0.8, x, top, (z0 + z1) / 2);
    for (let z = z0; z <= z1; z += 0.95) {
      const low = rnd() < 0.14, y = low ? 2.2 : 4.6 + rnd() * 1.6;
      k.cyl(m.black, 0.012, 0.012, top - y, x, (top + y) / 2, z, { seg: 4 });
      k.ring(m.steel, 0.13, 0.014, x, y - 0.05, z, { rx: Math.PI / 2 });
      const mat = [m.cloth, m.linen, m.blue, m.cloth][Math.floor(rnd() * 4)], ry = rnd() * 3;
      k.geo(mat, clothes(ry).translate(x, y - 0.1, z));
      if (rnd() < 0.7) for (const s of [-0.09, 0.09]) k.box(m.black, 0.1, 0.24, 0.25, x + s, y - 1.56, z, { ry });
    }
  }
}

/** Iskry i migający blask: spawacz albo szlifierka. */
function sparks(c: CavernCtx, x: number, y: number, z: number, color: number): void {
  const n = 34, pos = new Float32Array(n * 3), seed = Array.from({ length: n }, () => [c.rnd() * 6.28, c.rnd(), 0.7 + c.rnd()]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.Points(g, new THREE.PointsMaterial({ color, size: 0.045, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
  mesh.position.set(x, y, z);
  mesh.frustumCulled = false;
  mesh.name = 'iskry';
  c.group.add(mesh);
  const arc = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), c.m.bulbCold);
  arc.position.set(x, y, z);
  c.group.add(arc);
  c.light(x, y + 0.35, z, 0xbfd8ff, 40, 14);
  c.tick((t) => {
    // praca seriami: trzy sekundy łuku, dwie przerwy
    const on = (t + x) % 5 < 3;
    mesh.visible = arc.visible = on;
    if (!on) return;
    arc.scale.setScalar(0.6 + 0.8 * Math.abs(Math.sin(t * 57)));
    for (let i = 0; i < n; i++) {
      const [a, o, v] = seed[i], q = (t * 1.5 + o) % 1, r = v * q * 0.9;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = v * 1.1 * q - 2.6 * q * q;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    g.attributes.position.needsUpdate = true;
  });
}

/** Stojak z narzędziami. */
function toolRack(c: CavernCtx, x: number, z: number, ry: number): void {
  const { k, m } = c, ux = Math.cos(ry), uz = -Math.sin(ry);
  for (const y of [0.55, 1.35]) k.box(m.woodH, 3, 0.1, 0.12, x, y, z, { ry });
  for (const s of [-1.4, 1.4]) k.box(m.wood, 0.12, 1.6, 0.12, x + ux * s, 0, z + uz * s, { ry });
  for (let i = 0; i < 8; i++) {
    const o = -1.2 + i * 0.34, px = x + ux * o + Math.sin(ry) * 0.1, pz = z + uz * o + Math.cos(ry) * 0.1;
    k.cyl(m.wood, 0.022, 0.025, 1.35, px, 0.72, pz, { seg: 6 });
    if (i % 2) k.box(m.steel, 0.56, 0.05, 0.05, px, 1.38, pz, { ry }); else k.box(m.iron, 0.24, 0.3, 0.03, px, 1.3, pz, { ry });
  }
  c.block(x, z, Math.abs(ux) * 3 + 0.3, Math.abs(uz) * 3 + 0.3);
}

/** Stos rur albo stempli wzdłuż Z. */
function pile(c: CavernCtx, mat: THREE.Material, x: number, z: number, r: number, len: number, base: number): void {
  for (let l = 0; l < base; l++) for (let i = 0; i < base - l; i++) c.k.cyl(mat, r, r, len, x + (i - (base - 1 - l) / 2) * r * 2.05, r + l * r * 1.76, z, { seg: 14, rx: Math.PI / 2 });
  c.block(x, z, base * r * 2.05, len);
}

/** Kołowrót wyciągowy z obracającym się bębnem. */
function winch(c: CavernCtx, x: number, z: number): void {
  const { k, m } = c;
  k.box(m.concrete, 5, 0.35, 4, x, 0, z);
  for (const s of [-1.5, 1.5]) { k.box(m.iron, 0.4, 1.7, 1.2, x + s, 0.35, z); k.cyl(m.brass, 0.22, 0.22, 0.5, x + s, 1.75, z, { rz: Math.PI / 2, seg: 16 }); }
  k.box(m.green, 1.3, 1.2, 1.4, x + 2.4, 0.35, z + 1.1);
  const drum = new THREE.Mesh(merge([
    new THREE.CylinderGeometry(0.85, 0.85, 2.3, 28).rotateZ(Math.PI / 2),
    ...[-1.15, 1.15].map((s) => new THREE.CylinderGeometry(1.25, 1.25, 0.1, 28).rotateZ(Math.PI / 2).translate(s, 0, 0)),
    ...[0, 1, 2].map((i) => new THREE.BoxGeometry(0.06, 2.4, 0.16).rotateX((i * Math.PI) / 3).translate(1.23, 0, 0)),
  ]), m.steel);
  drum.position.set(x, 1.75, z);
  c.group.add(drum);
  c.tick((t) => { drum.rotation.x = 2.2 * Math.sin(t * 0.16) * 6; });
  // dźwignie i siedzisko maszynisty
  k.box(m.iron, 1.2, 0.9, 0.3, x, 0.35, z + 2.3);
  for (const s of [-0.35, 0, 0.35]) { k.cyl(m.steel, 0.02, 0.02, 0.6, x + s, 1.5, z + 2.3, { seg: 6, rx: 0.3 }); k.ball(m.red, 0.05, x + s, 1.8, z + 2.4); }
  c.block(x, z + 0.3, 5.2, 4.8);
}

const ROOMS: Record<string, (c: CavernCtx) => void> = {
  // Nadszybie: zmiana zjeżdża na dół
  ch_depot(c) {
    chainRoom(c, -20.6, -9.2, -14.2, -9.4, 9);
    lockers(c, -22.2, -12, 9, E);
    bench(c, -18, -12.2, 3.4); bench(c, -12, -12.2, 3.4);
    man(c, -18.6, -12.2, S, 'sit'); man(c, -12.7, -12.2, S, 'sit'); man(c, -11.3, -12.2, S, 'sit');
    man(c, -15, -9.2, N, 'stand');
    c.sign(['ŁAŹNIA ŁAŃCUSZKOWA', 'CZYSTE NA PRAWO · BRUDNE NA LEWO'], 4.6, 0.8, -15, 4, -8.7, S, { glow: 0.5 });
    for (const x of [-17, -13]) c.k.box(c.m.iron, 0.08, 5, 0.08, x, 0, -8.75);
    // kolejka po lampy
    for (const z of [-10.6, -8.9, -7.3, -5.8]) man(c, 20.1, z, E, 'stand');
    man(c, 14.5, -4, W, 'point');
    walk(c, 5, 18, 5, -16); walk(c, -4.6, -18, -4.6, 16);
    pile(c, c.m.wood, 13, -19, 0.2, 4.6, 5);
    toolRack(c, -20.8, 11, E); man(c, -19.2, 11.6, W, 'stand');
    // zbiórka przed zjazdem
    for (const [x, z, r] of [[8.4, 6.2, E], [8.6, 8.3, E], [8.3, 10.6, E], [10, 13, N]] as const) man(c, x, z, r, 'stand');
    man(c, 5.6, 8.6, E, 'point');
  },
  ch_dispatch(c) {
    // drugi rząd pulpitów z telefonami
    for (const [x, z] of [[-6.6, -9], [-6.6, 7], [6.4, -7]] as const) {
      desk(c, x, z, 1.3, 3.4, c.m.steel);
      for (const o of [-1.1, 0, 1.1]) { c.k.box(c.m.black, 0.3, 0.12, 0.26, x, 0.8, z + o); c.k.box(c.m.black, 0.32, 0.05, 0.07, x, 0.95, z + o); c.k.ball(o ? c.m.bulbGreen : c.m.bulbRed, 0.035, x + 0.3, 0.86, z + o); }
      const s = Math.sign(x) * -1;
      for (const o of [-0.95, 0.95]) { stool(c, x + s * 1.15, z + o); man(c, x + s * 1.15, z + o, s > 0 ? W : E, 'sit'); }
    }
    man(c, -9, -3, W, 'point'); man(c, -8.7, -1.4, W, 'stand');
    man(c, 12.6, -11, E, 'stand');
    walk(c, 4, 14, 4, -14);
    lockers(c, 10, 15.9, 8, N);
  },
  ch_dynamite(c) {
    wagon(c, 6.4, 0.1, 10.8, E, false); c.block(6.4, 10.8, 2.6, 1.8);
    man(c, 7.9, 9, S, 'kneel'); man(c, 5, 8.6, 0.7, 'stand');
    boxes(c, -5.6, -9, 6, 0.2); man(c, -7, -8.2, W, 'kneel'); man(c, -6.6, -11.2, W, 'stand');
    toolRack(c, 14.6, 4.6, W); man(c, 13, 4, E, 'stand');
    man(c, -5, -13.2, S, 'stand');
    walk(c, 10, -13, 10, 4.6);
    barrels(c, 12.8, -13, 5);
  },
  ch_pumps(c) {
    man(c, -8.6, 8.6, S, 'kneel'); man(c, -12, 8.8, S, 'stand');
    man(c, 9, 8.2, S, 'point'); man(c, 10.6, -8.8, N, 'kneel'); man(c, 8.4, -8.6, 2.8, 'stand');
    // spawanie nowego odcinka rurociągu
    for (const x of [-13, -9.4]) { c.k.box(c.m.iron, 0.9, 0.7, 0.2, x, 0, -9); c.k.box(c.m.iron, 0.9, 0.7, 0.2, x + 1, 0, -9); }
    c.k.cyl(c.m.rust, 0.36, 0.36, 7, -10.8, 1.06, -9, { rz: Math.PI / 2, seg: 22 });
    for (const x of [-14.2, -10.8, -7.4]) c.k.cyl(c.m.iron, 0.48, 0.48, 0.12, x, 1.06, -9, { rz: Math.PI / 2, seg: 22 });
    c.block(-10.8, -9, 7.2, 1);
    man(c, -10.8, -7.75, N, 'kneel'); man(c, -12.6, -7.5, N, 'stand');
    sparks(c, -10.8, 1.25, -8.58, 0xffd9a0);
    pile(c, c.m.rust, -14, -14, 0.32, 5, 4);
    toolRack(c, -16.6, 5, E);
    walk(c, 4.6, -15, 4.6, 14.5);
  },
  ch_shaft4(c) {
    winch(c, -11, -12.5);
    man(c, -11, -9.2, N, 'stand'); man(c, -7.4, -11, W, 'point');
    man(c, -11.6, 5.6, W, 'stand'); man(c, -12, 2.2, W, 'kneel');
    pile(c, c.m.wood, 13.5, 14.5, 0.2, 5, 5); man(c, 10.6, 13.6, E, 'stand');
    boxes(c, -13, 13.5, 8, 0.1); man(c, -10.4, 12.4, W, 'stand');
    walk(c, 4, -17, 4, 16);
    walk(c, -5, 15, -5, -6);
  },
  ch_infirmary(c) {
    const { k, m } = c;
    for (const z of [-10, -6.4]) {
      const x = 11.4;
      k.box(m.linen, 2.1, 0.22, 0.88, x, 0.42, z); k.box(m.linen, 0.42, 0.12, 0.7, x + 0.75, 0.64, z); k.box(m.cloth, 1.2, 0.05, 0.94, x - 0.4, 0.63, z);
      for (const s of [-1, 1]) for (const e of [-0.42, 0.42]) k.cyl(m.white, 0.03, 0.03, s > 0 ? 1.2 : 0.9, x + s * 1.05, s > 0 ? 0.6 : 0.45, z + e, { seg: 8 });
      c.block(x, z, 2.4, 1);
    }
    // chorzy siedzą na brzegach łóżek, siostry obchodzą salę
    man(c, -11.6, -9.4, S, 'sit', { y: 0.16 }); man(c, -11.2, 7, S, 'sit', { y: 0.16 }); man(c, 11.4, -5.8, S, 'sit', { y: 0.16 });
    man(c, -9.7, -8.6, W, 'stand', { civil: true, female: true }); man(c, 9.4, -8.2, E, 'stand', { civil: true, female: true });
    man(c, -4.2, 11.8, S, 'stand', { civil: true, female: true });
    bench(c, 13.9, 9, 4, false); man(c, 13.8, 8.2, W, 'sit'); man(c, 13.8, 9.8, W, 'sit');
  },
  ch_canteen(c) {
    const { rnd } = c;
    for (const x of [-12, -6, 6, 12]) for (const z of [4.6, 8.4, 12]) for (const s of [-0.75, 0.75]) for (const o of [-1.05, 0, 1.05]) {
      if (rnd() < 0.42) man(c, x + o, z + s, s > 0 ? N : S, 'sit', { y: 0.01 });
    }
    // kucharka i kolejka
    man(c, 8, -9.6, S, 'stand', { civil: true, female: true }); man(c, 11.4, -9.7, S, 'stand', { civil: true, female: true }); man(c, 9.6, -11.5, N, 'stand', { civil: true, female: true });
    for (let i = 0; i < 4; i++) man(c, 12.6 - i * 1.5, -6.9, i ? E : N, 'stand');
    walk(c, 3.6, 13.5, 3.6, 2.6);
  },
  ch_hub(c) {
    bench(c, 9, -20.5, 4); man(c, 8, -20.5, S, 'sit'); man(c, 9.4, -20.5, S, 'sit'); man(c, 10.4, -20.5, S, 'sit');
    man(c, -9.5, 7.4, E, 'point'); man(c, 9.6, -7.2, W, 'stand');
    boxes(c, -20, -21, 9, 0); man(c, -17.6, -20.4, W, 'kneel');
    walk(c, 6, 21, 6, 8); walk(c, 20, -5.6, 8, -5.6);
    walk(c, -20, 6, -7, 6, 'push');
    man(c, 17.4, 10.4, E, 'kneel'); man(c, 16.6, 13, 0.6, 'stand');
    for (const [x, z, r] of [[12.5, 20, 0.4], [13.6, 20.6, W], [12.8, 21.8, N]] as const) man(c, x, z, r, 'stand');
    barrels(c, 21, -21, 8);
  },
  ch_brine(c) {
    // zgarnianie soli z panwi
    for (const z of [-9, -3, 3, 8.6]) man(c, 0.6, z, W, 'shovel');
    heap(c, 4.4, -6, 1.8); heap(c, 5.2, 7.6, 2.1); heap(c, 3.4, 16.4, 1.5);
    man(c, 6.8, -5, W - 0.4, 'shovel'); man(c, 7.8, 6.6, W + 0.4, 'shovel');
    track(c, 9.5, 19, 9.5, 5); wagon(c, 9.5, 0.1, 14.4, S, true); c.block(9.5, 14.4, 1.6, 2.6);
    barrels(c, 16.6, 5.6, 9); man(c, 14.4, 5.6, E, 'kneel');
    walk(c, 13, -16.5, 13, -6);
    man(c, 8.6, -10.6, 2.4, 'point'); man(c, 9.8, -11.6, W, 'stand');
  },
  ch_workshop(c) {
    const { k, m } = c;
    // wagonik na kozłach, kowadło, szlifierka
    for (const [x, z] of [[-12, 8], [-5, 11]] as const) {
      for (const s of [-0.7, 0.7]) k.box(m.woodH, 1.8, 0.5, 0.24, x, 0, z + s);
      wagon(c, x, 0.55, z, S, false); c.block(x, z, 2, 2.8);
    }
    man(c, -10.3, 8.4, W, 'kneel'); man(c, -12.4, 5.9, S, 'stand'); man(c, -3.4, 11.4, W, 'kneel');
    k.cyl(m.wood, 0.42, 0.46, 0.6, -14, 0.3, -9.5, { seg: 14 }); k.box(m.iron, 0.95, 0.24, 0.3, -14, 0.6, -9.5); k.box(m.iron, 0.4, 0.14, 0.2, -13.4, 0.68, -9.5);
    c.block(-14, -9.5, 0.9, 0.9);
    man(c, -14, -8.5, N, 'pick'); man(c, -15.6, -10, E, 'stand');
    k.box(m.iron, 0.7, 0.9, 0.5, 11, 0, -13); k.cyl(m.steel, 0.32, 0.32, 0.09, 11, 1.12, -13, { rz: Math.PI / 2, seg: 24 }); c.block(11, -13, 0.8, 0.8);
    man(c, 11, -12.1, N, 'kneel'); sparks(c, 11, 1.0, -12.68, 0xffa040);
    // zapas kół zestawowych
    for (let i = 0; i < 6; i++) { const x = 4 + i * 0.75; k.cyl(m.steel, 0.06, 0.06, 1.3, x, 0.28, 16.4, { rx: Math.PI / 2, seg: 10 }); for (const s of [-0.5, 0.5]) k.cyl(m.rust, 0.28, 0.28, 0.09, x, 0.28, 16.4 + s, { rx: Math.PI / 2, seg: 20 }); }
    c.block(5.9, 16.4, 4.6, 1.5);
    toolRack(c, 2, -17.8, S); man(c, 1.4, -16.5, N, 'stand');
    walk(c, 10, 5, -8, 5);
  },
  ch_seal62(c) {
    man(c, -12.6, -3.4, W, 'point'); man(c, -11.8, -1.6, W, 'stand'); man(c, -12.8, 3.6, W, 'kneel');
    desk(c, -8, 12, 2.4, 1.1); c.k.box(c.m.paper, 1.3, 0.02, 0.8, -8, 0.8, 12, { ry: 0.1 }); man(c, -8.4, 13.1, N, 'stand', { civil: true });
    man(c, 5.2, 9.5, E, 'stand'); boxes(c, 10, 5.6, 4, 0.3);
  },
  ch_pipeline(c) {
    for (const z of [-7.4, 9.4]) { man(c, 9.6, z, E, 'kneel'); man(c, 9.4, z + 1.7, E - 0.3, 'stand'); }
    sparks(c, 10.6, 0.9, -7.4, 0xffd9a0);
    pile(c, c.m.rust, -12, -3, 0.34, 5, 4); toolRack(c, -16, 5.5, E); man(c, -14.4, 6, W, 'stand');
    man(c, -6.8, 9, S, 'drill'); man(c, 6.4, 2.8, E, 'point');
    walk(c, -4.6, -14, -4.6, 6.5);
  },
  ch_lab(c) {
    for (const [x, z] of [[4, -13.4], [9, -13.4]] as const) {
      desk(c, x, z, 2.6, 1, c.m.white);
      for (const o of [-0.7, 0.5]) { c.k.cyl(c.m.black, 0.09, 0.11, 0.05, x + o, 0.83, z, { seg: 12 }); c.k.cyl(c.m.steel, 0.035, 0.035, 0.32, x + o, 1, z + 0.04, { seg: 10, rx: 0.35 }); c.k.cyl(c.m.white, 0.12, 0.1, 0.05, x + o + 0.35, 0.82, z, { seg: 12 }); }
      stool(c, x - 0.6, z + 0.95); man(c, x - 0.6, z + 0.95, N, 'sit', { civil: true, female: x > 5 });
    }
    man(c, -9.4, -5.9, N, 'stand', { civil: true, female: true }); man(c, -11, 9.2, S, 'point', { civil: true });
    man(c, 8.6, 12.2, N, 'stand', { civil: true }); boxes(c, 14, 14, 6, 0);
  },
};

export interface RoomSite { key: string; x: number; z: number; make: () => { built: BuiltCavern; crew: Worker[] } }

/** Komory z załogą; otwiera je i zamyka ten sam mechanizm co wnęki przy chodnikach. */
export function roomSites(m: Mats, signs: Signs): RoomSite[] {
  return MINE_CHAMBERS.filter((r) => ROOMS[r.id]).map((r) => ({
    key: `zaloga-${r.id}`, x: r.x, z: r.z,
    make: () => {
      const y = stationLevel(r.id);
      const { ctx, built } = openSite(m, signs, makeRng(Math.abs(r.x * 3 + r.z * 7) + 5), `zaloga-${r.id}`, { x: r.x, y, z: r.z }, () => 0, null as never);
      ROOMS[r.id](ctx);
      ctx.group.add(ctx.k.finish());
      ctx.group.updateMatrix();
      ctx.group.matrixAutoUpdate = false;
      return { built, crew: built.miners.map((w) => ({ ...w, x: r.x + w.x, y: y + (w.y ?? 0), z: r.z + w.z, to: w.to && ([r.x + w.to[0], r.z + w.to[1]] as const) })) };
    },
  }));
}
