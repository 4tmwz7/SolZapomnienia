/**
 * parkedCars.ts — auta stojące w mieście i nad morzem: jedna siatka na model, setki instancji.
 *
 * Czysta biel w kolorze wierzchołka to lakier i tylko ona bierze barwę instancji (`bodyPaint`),
 * dzięki czemu chrom, lampy i opony nie zabarwiają się razem z karoserią.
 */

import * as THREE from 'three';
import { cullInstances } from './InstanceCulling';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface CarShape {
  /** profil nadwozia od tyłu (−x) do przodu (+x): dół, przód, maska, dach, tył */
  body: number[][];
  /** szyby: podstawa przedniej, góra przedniej, góra tylnej, podstawa tylnej */
  glass: number[][];
  w: number;
  axle: number;
  /** okrągłe reflektory */
  round?: boolean;
  wheel?: number;
}

const PAINT = 0xffffff, GLASS = 0x161e24, CHROME = 0xb4b8b8, DARK = 0x101112, TYRE = 0x16171a;

function paint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  const c = new THREE.Color(hex), n = g.getAttribute('position').count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}

/** Lakier: instancja barwi wyłącznie białe wierzchołki. */
export function bodyPaint<T extends THREE.Material>(mat: T): T {
  const base = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey.call(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', /* glsl */ `#include <color_vertex>
  #ifdef USE_INSTANCING_COLOR
    if (min(color.r, min(color.g, color.b)) < 0.98) vColor.xyz = color.xyz;
  #endif`);
  };
  mat.customProgramCacheKey = () => `${key}|lakier`;
  return mat;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, rx = 0): THREE.BufferGeometry =>
  paint(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), hex);

/** Belka z a do b o przekroju w × h (słupki dachu, zderzaki). */
function bar(a: THREE.Vector3, b: THREE.Vector3, w: number, h: number, hex: number): THREE.BufferGeometry {
  const d = b.clone().sub(a), len = d.length();
  const m = new THREE.Matrix4().compose(a.clone().addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.divideScalar(len)), new THREE.Vector3(1, 1, 1));
  return paint(new THREE.BoxGeometry(w, h, len).applyMatrix4(m), hex);
}

function quads(list: THREE.Vector3[][], hex: number): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const [a, b, c, d] of list) for (const v of [a, b, c, a, c, d]) pos.push(v.x, v.y, v.z);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return paint(g, hex);
}

function joined(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

/** Auto przodem do +z, koła na y = 0; `coarse` to sylwetka na dalszy plan (ok. jedna dziesiąta trójkątów). */
export function carModel(o: CarShape, coarse = false): THREE.BufferGeometry {
  const R = o.wheel ?? 0.33, half = o.w / 2;
  const [gf, rf, rb, gb] = o.glass;
  const parts: THREE.BufferGeometry[] = [];

  // ── nadwozie: profil bez dachu, z wyciętymi łukami kół i zaokrąglonymi krawędziami ──
  const belt = Math.max(gf[1], gb[1]) + 0.03;
  const low = o.body.filter(([, y]) => y <= belt + 0.02);
  const bottom = low[0][1], tail = low[0], nose = low[1];
  const B = 0.075;
  const s = new THREE.Shape();
  s.moveTo(tail[0] + B, bottom);
  for (const ax of [-o.axle, o.axle]) {
    const r = R + 0.07, a = Math.asin(Math.min(0.95, (bottom - R) / r));
    s.lineTo(ax - r * Math.cos(a), bottom);
    const n = coarse ? 3 : 9;
    for (let k = 1; k < n; k++) {
      const t = Math.PI - a - ((Math.PI - 2 * a) * k) / n;
      s.lineTo(ax + Math.cos(t) * r, R + Math.sin(t) * r);
    }
    s.lineTo(ax + r * Math.cos(a), bottom);
  }
  s.lineTo(nose[0] - B, bottom);
  // górna linia: zderzenia profilu ściągnięte o fazę
  const top = low.slice(2).sort((a, b) => b[0] - a[0]);
  for (const [x, y] of top) s.lineTo(Math.min(nose[0] - B * 0.6, Math.max(tail[0] + B * 0.6, x)) , y - B * 0.8);
  s.closePath();
  const shell = coarse ? new THREE.ExtrudeGeometry(s, { depth: o.w - 2 * B, bevelEnabled: true, bevelThickness: B, bevelSize: B * 0.8, bevelSegments: 1, curveSegments: 1 }) : new THREE.ExtrudeGeometry(s, { depth: o.w - 2 * B, bevelEnabled: true, bevelThickness: B, bevelSize: B * 0.8, bevelOffset: 0, bevelSegments: 2, curveSegments: 1 });
  shell.translate(0, 0, -(o.w - 2 * B) / 2).rotateY(-Math.PI / 2);
  parts.push(paint(shell, PAINT));
  parts.push(box(o.w - 0.34, 0.34, o.axle * 2 + R * 2 + 0.2, 0, bottom + 0.16, 0, DARK));

  // ── kabina: szyby pochylone do środka, słupki i dach ──
  const wb = half - 0.09, wr = half - 0.24;
  const P = (sx: number, w: number, [z, y]: number[], out = 0): THREE.Vector3 => new THREE.Vector3(sx * (w + out), y, z);
  const drop = (p: number[]): number[] => [p[0], p[1] - 0.1];
  const f0 = drop(gf), b0 = drop(gb), f1 = rf, b1 = rb;
  parts.push(quads([
    [P(-1, wb, f0), P(1, wb, f0), P(1, wr, f1), P(-1, wr, f1)],
    [P(1, wb, b0), P(-1, wb, b0), P(-1, wr, b1), P(1, wr, b1)],
    [P(1, wb, f0), P(1, wb, b0), P(1, wr, b1), P(1, wr, f1)],
    [P(-1, wb, b0), P(-1, wb, f0), P(-1, wr, f1), P(-1, wr, b1)],
  ], GLASS));
  if (coarse) {
    const wide = wr * 2 + 0.06, long = f1[0] - b1[0] + 0.12;
    parts.push(box(wide, 0.07, long, 0, (f1[1] + b1[1]) / 2 + 0.03, (f1[0] + b1[0]) / 2, PAINT));
    for (const e of [-1, 1]) {
      parts.push(bar(P(e, wb, b0, -0.01), P(e, wr, b1, -0.01), 0.1, 0.11, PAINT));
      for (const z of [-o.axle, o.axle]) parts.push(paint(new THREE.CylinderGeometry(R, R, 0.2, 9).rotateZ(Math.PI / 2).translate(e * (half - 0.13), R, z), TYRE));
      parts.push(box(0.3, 0.16, 0.04, e * (half - 0.24), bottom + 0.34, nose[0] + 0.02, 0xf3ecd2), box(0.36, 0.13, 0.04, e * (half - 0.22), bottom + 0.4, tail[0] - 0.02, 0x8c1a14));
    }
    for (const z of [nose[0] + 0.09, tail[0] - 0.09]) parts.push(box(o.w - 0.06, 0.1, 0.09, 0, bottom + 0.09, z, CHROME));
    return joined(parts);
  }
  const mix = (a: number[], b: number[], t: number): number[] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const mid0 = mix(f0, b0, 0.52), mid1 = mix(f1, b1, 0.5);
  for (const e of [-1, 1]) {
    parts.push(bar(P(e, wb, f0, -0.01), P(e, wr, f1, -0.01), 0.075, 0.06, PAINT));
    parts.push(bar(P(e, wb, b0, -0.01), P(e, wr, b1, -0.01), 0.1, 0.11, PAINT));
    parts.push(bar(P(e, wb, mid0, 0.005), P(e, wr, mid1, 0.005), 0.035, 0.07, PAINT));
    // listwa pod szybami i rynienka dachu
    parts.push(bar(P(e, wb, [f0[0], gf[1] - 0.01], 0.012), P(e, wb, [b0[0], gb[1] - 0.01], 0.012), 0.03, 0.025, CHROME));
  }
  const rl = f1[0] - b1[0] + 0.1, rw = wr * 2 + 0.05, rc = 0.16;
  const roof = new THREE.Shape();
  roof.moveTo(-rw / 2 + rc, -rl / 2).lineTo(rw / 2 - rc, -rl / 2).quadraticCurveTo(rw / 2, -rl / 2, rw / 2, -rl / 2 + rc)
    .lineTo(rw / 2, rl / 2 - rc).quadraticCurveTo(rw / 2, rl / 2, rw / 2 - rc, rl / 2).lineTo(-rw / 2 + rc, rl / 2)
    .quadraticCurveTo(-rw / 2, rl / 2, -rw / 2, rl / 2 - rc).lineTo(-rw / 2, -rl / 2 + rc).quadraticCurveTo(-rw / 2, -rl / 2, -rw / 2 + rc, -rl / 2);
  const lid = new THREE.ExtrudeGeometry(roof, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 2, curveSegments: 3 });
  const slope = Math.atan2(b1[1] - f1[1], f1[0] - b1[0]);
  lid.rotateX(-Math.PI / 2).rotateX(slope).translate(0, (f1[1] + b1[1]) / 2 + 0.01, (f1[0] + b1[0]) / 2);
  parts.push(paint(lid, PAINT));

  // ── koła ──
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (half - 0.13), z = sz * o.axle;
    const ring = (r: number, w: number, at: number, hex: number, seg: number): void =>
      void parts.push(paint(new THREE.CylinderGeometry(r, r, w, seg).rotateZ(Math.PI / 2).translate(x + sx * at, R, z), hex));
    ring(R, 0.2, 0, TYRE, 16);
    ring(R * 0.62, 0.02, 0.1, 0x8e9294, 14);
    ring(R * 0.34, 0.03, 0.11, CHROME, 10);
  }

  // ── przód i tył ──
  const zf = nose[0] + B * 0.1, zb = tail[0] - B * 0.1;
  const fy = (low[2]?.[1] ?? 0.7), by = low[low.length - 1][1];
  const lampY = Math.max(bottom + 0.24, fy - 0.2), rearY = Math.max(bottom + 0.24, by - 0.24);
  parts.push(box(o.w - 0.5, 0.17, 0.03, 0, lampY, zf + 0.01, DARK));
  for (let i = 0; i < 3; i++) parts.push(box(o.w - 0.54, 0.012, 0.012, 0, lampY - 0.05 + i * 0.05, zf + 0.03, CHROME));
  for (const [z, d] of [[zf + 0.09, 1], [zb - 0.09, -1]] as const) {
    parts.push(box(o.w - 0.06, 0.1, 0.09, 0, bottom + 0.09, z, CHROME));
    for (const e of [-1, 1]) parts.push(box(0.07, 0.1, 0.24, e * (half - 0.045), bottom + 0.09, z - d * 0.1, CHROME));
    parts.push(box(0.46, 0.11, 0.015, 0, bottom + 0.1, z + d * 0.05, 0xe4e0d2), box(0.36, 0.05, 0.017, 0, bottom + 0.1, z + d * 0.052, 0x2a2a2a));
  }
  for (const e of [-1, 1]) {
    const x = e * (half - 0.24);
    if (o.round) {
      parts.push(paint(new THREE.CylinderGeometry(0.115, 0.115, 0.06, 14).rotateX(Math.PI / 2).translate(x, lampY, zf + 0.02), CHROME));
      parts.push(paint(new THREE.CylinderGeometry(0.092, 0.092, 0.07, 14).rotateX(Math.PI / 2).translate(x, lampY, zf + 0.025), 0xf3ecd2));
    } else parts.push(box(0.34, 0.17, 0.05, x, lampY, zf + 0.02, 0xf3ecd2));
    parts.push(box(0.1, 0.09, 0.05, e * (half - 0.09), lampY - 0.13, zf, 0xc9762a));
    parts.push(box(0.3, 0.13, 0.05, x, rearY, zb - 0.01, 0x8c1a14), box(0.1, 0.13, 0.055, e * (half - 0.12), rearY, zb - 0.01, 0xb9691f));
    // drzwi, klamki, lusterka
    const side = e * (half + 0.002);
    const dz = [f0[0] - 0.12, mid0[0], b0[0] + 0.05];
    for (const z of dz) parts.push(box(0.012, Math.max(0.2, belt - bottom - 0.2), 0.014, side, (belt + bottom) / 2 - 0.02, z, DARK));
    parts.push(box(0.03, 0.025, 0.13, side, belt - 0.16, mid0[0] + 0.14, CHROME));
    parts.push(box(0.014, 0.022, nose[0] - tail[0] - 0.3, side, bottom + 0.3, (nose[0] + tail[0]) / 2, CHROME));
    parts.push(box(0.12, 0.09, 0.06, e * (half + 0.05), belt + 0.05, f0[0] - 0.22, CHROME));
  }
  return joined(parts);
}

/** Bliskie auta pełnym modelem, dalsze sylwetką; `near` musi mieć już macierze i barwy. */
export function carDistance(near: THREE.InstancedMesh, shape: CarShape | THREE.BufferGeometry): THREE.InstancedMesh {
  const low = new THREE.InstancedMesh(shape instanceof THREE.BufferGeometry ? shape : carModel(shape, true), near.material, near.count);
  low.setColorAt(0, new THREE.Color(1, 1, 1));
  low.count = 0;
  low.receiveShadow = true;
  low.matrixAutoUpdate = false;
  cullInstances(near, { far: { mesh: low, dist: CAR_FAR } });
  return low;
}

/** Odległość, od której auto rysuje się sylwetką. */
const CAR_FAR = 42;

/** Profile klasyków: nadwozie, przeszklenie, szerokość, rozstaw osi/2. Oś X profilu: tył (−) → przód (+). */
export const CAR_SHAPES: Record<string, CarShape & { paint: number }> = {
  duzy_fiat: {
    body: [[-2.08, 0.34], [2.08, 0.34], [2.12, 0.78], [2.0, 0.88], [0.86, 0.94], [0.32, 1.42], [-0.92, 1.42], [-1.36, 0.98], [-2.1, 0.94]],
    glass: [[0.8, 0.96], [0.28, 1.36], [-0.88, 1.36], [-1.24, 0.98]], w: 1.62, axle: 1.25, paint: 0xd8d2c0, round: true,
  },
  syrena_sport: {
    body: [[-2.05, 0.35], [2.05, 0.35], [2.1, 0.66], [1.6, 0.82], [0.55, 0.9], [-0.05, 1.3], [-0.7, 1.3], [-1.7, 0.9], [-2.1, 0.72]],
    glass: [[0.42, 0.93], [-0.08, 1.24], [-0.66, 1.24], [-1.4, 0.95]], w: 1.6, axle: 1.3, paint: 0x8f3a30, round: true,
  },
  stratopolonez: {
    body: [[-1.95, 0.34], [2.0, 0.32], [2.08, 0.74], [1.7, 0.84], [0.6, 0.93], [0.0, 1.28], [-0.9, 1.26], [-1.45, 1.0], [-1.95, 0.98]],
    glass: [[0.48, 0.95], [-0.04, 1.22], [-0.85, 1.2], [-1.2, 0.98]], w: 1.78, axle: 1.2, paint: 0xd9d4c4,
  },
  warszawa_210: {
    body: [[-2.25, 0.4], [2.25, 0.4], [2.3, 0.95], [1.9, 1.1], [0.85, 1.12], [0.55, 1.66], [-0.9, 1.68], [-1.35, 1.15], [-2.2, 1.05]],
    glass: [[0.74, 1.15], [0.5, 1.58], [-0.85, 1.6], [-1.2, 1.16]], w: 1.68, axle: 1.42, paint: 0x3f5a4a, round: true,
  },
  mercedes_w123: {
    body: [[-2.35, 0.38], [2.35, 0.38], [2.38, 0.9], [2.2, 1.0], [0.95, 1.04], [0.35, 1.5], [-0.95, 1.5], [-1.45, 1.08], [-2.35, 1.02]],
    glass: [[0.8, 1.06], [0.3, 1.42], [-0.92, 1.42], [-1.32, 1.08]], w: 1.78, axle: 1.45, paint: 0x7a6f52, round: true,
  },
  porsche_911: {
    body: [[-2.0, 0.36], [2.05, 0.36], [2.14, 0.62], [1.8, 0.78], [0.75, 0.88], [0.15, 1.3], [-0.55, 1.34], [-1.55, 0.98], [-2.08, 0.86]],
    glass: [[0.62, 0.91], [0.13, 1.24], [-0.55, 1.27], [-1.25, 1.0]], w: 1.72, axle: 1.22, paint: 0xb8862e, round: true,
  },
};

/** Mały fiat: tylny silnik, okrągłe reflektory, 3,05 m długości. */
export const FIAT: CarShape = {
  body: [[-1.5, 0.3], [1.5, 0.3], [1.52, 0.62], [1.42, 0.74], [0.72, 0.82], [0.28, 1.28], [-0.78, 1.28], [-1.3, 0.84], [-1.52, 0.78]],
  glass: [[0.7, 0.84], [0.3, 1.26], [-0.72, 1.26], [-1.12, 0.86]], w: 1.38, axle: 0.95, round: true, wheel: 0.27,
};
