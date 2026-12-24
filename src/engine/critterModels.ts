/**
 * critterModels.ts — zwierzęta z gładkich brył rozpiętych na przekrojach.
 *
 * Każda część niesie `aRig` (numer części i punkt obrotu), po którym shader rusza
 * nogami, głową, ogonem i skrzydłami. Przód zwierzęcia to +Z, ziemia y = 0.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type V3 = [number, number, number];
type Paint = number | ((x: number, y: number, z: number) => number);
/** przekrój: wysokość i z osi, pół szerokości, pół wysokości, odsunięcie w x */
type Ring = readonly [y: number, z: number, w: number, h: number, x?: number];

const C = new THREE.Color();
const NONE: V3 = [0, 0, 0];

function rigged(g: THREE.BufferGeometry, hex: Paint, part: number, pivot: V3): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  if (n !== g) g.dispose();
  n.deleteAttribute('uv');
  const p = n.getAttribute('position');
  const col = new Float32Array(p.count * 3), rig = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    C.setHex(typeof hex === 'number' ? hex : hex(p.getX(i), p.getY(i), p.getZ(i)));
    col.set([C.r, C.g, C.b], i * 3);
    rig.set([part, ...pivot], i * 4);
  }
  n.setAttribute('color', new THREE.BufferAttribute(col, 3));
  n.setAttribute('aRig', new THREE.BufferAttribute(rig, 4));
  return n;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Rura po osi w płaszczyźnie YZ; `sub` zagęszcza przekroje gładką krzywą. */
function tube(rings: readonly Ring[], hex: Paint, part = 0, pivot: V3 = NONE, seg = 10, sub = 2): THREE.BufferGeometry {
  const at = (i: number, k: number): number => rings[Math.max(0, Math.min(rings.length - 1, i))][k] ?? 0;
  const pts: number[][] = [];
  for (let i = 0; i < rings.length; i++) {
    const steps = i === rings.length - 1 ? 1 : sub;
    for (let s = 0; s < steps; s++) {
      const t = s / sub, t2 = t * t, t3 = t2 * t;
      pts.push([0, 1, 2, 3, 4].map((k) => {
        const v = 0.5 * (2 * at(i, k) + (at(i + 1, k) - at(i - 1, k)) * t + (2 * at(i - 1, k) - 5 * at(i, k) + 4 * at(i + 1, k) - at(i + 2, k)) * t2 + (3 * at(i, k) - at(i - 1, k) - 3 * at(i + 1, k) + at(i + 2, k)) * t3);
        return k === 2 || k === 3 ? Math.max(0.0005, v) : v;
      }));
    }
  }
  const pos: number[] = [], idx: number[] = [];
  pts.forEach(([y, z, w, h, x], i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let ty = b[0] - a[0], tz = b[1] - a[1];
    const l = Math.hypot(ty, tz) || 1;
    ty /= l;
    tz /= l;
    for (let j = 0; j < seg; j++) {
      const c = Math.cos((j / seg) * Math.PI * 2), s = Math.sin((j / seg) * Math.PI * 2);
      pos.push(x + c * w, y + s * h * tz, z - s * h * ty);
    }
  });
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * seg + j, b = i * seg + ((j + 1) % seg);
    idx.push(a, b, a + seg, b, b + seg, a + seg);
  }
  for (const [i, flip] of [[0, true], [n - 1, false]] as const) {
    const c = pos.length / 3;
    pos.push(pts[i][4], pts[i][0], pts[i][1]);
    for (let j = 0; j < seg; j++) {
      const a = i * seg + j, b = i * seg + ((j + 1) % seg);
      if (flip) idx.push(c, b, a);
      else idx.push(c, a, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return rigged(g, hex, part, pivot);
}

function ball(rx: number, ry: number, rz: number, x: number, y: number, z: number, hex: Paint, part = 0, pivot: V3 = NONE, seg = 8): THREE.BufferGeometry {
  return rigged(new THREE.SphereGeometry(1, seg, Math.max(4, Math.round(seg * 0.7))).scale(rx, ry, rz).translate(x, y, z), hex, part, pivot);
}

/** Płat (ucho, skrzydło, wachlarz ogona) z par punktów: krawędź przednia i tylna. */
function blade(pairs: ReadonlyArray<readonly [V3, V3]>, hex: Paint, part: number, pivot: V3): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  for (const [a, b] of pairs) pos.push(...a, ...b);
  for (let i = 0; i < pairs.length - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return rigged(g, hex, part, pivot);
}

function rod(a: V3, b: V3, ra: number, rb: number, hex: Paint, part: number, pivot: V3, seg = 5): THREE.BufferGeometry {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length();
  const g = new THREE.CylinderGeometry(rb, ra, l, seg).translate(0, l / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(...a);
  return rigged(g, hex, part, pivot);
}

function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

export interface Beast {
  body: number;
  head: number;
  leg: number;
  hoof: number;
  /** pół szerokości, pół wysokości, pół długości tułowia */
  r: V3;
  /** wysokość środka tułowia */
  y: number;
  legR: number;
  headR: number;
  /** głowa względem nasady szyi: do przodu, w górę */
  neck: [number, number];
  snout: number;
  /** długość ucha i jego kierunek: na bok, w górę */
  ear: number;
  earDir?: [number, number];
  tail: [number, number];
  tailHex?: number;
  /** grubość ogona względem szerokości tułowia */
  bushy?: number;
  belly?: number;
  /** pysk innego koloru */
  muzzle?: number;
  patches?: number;
  stripes?: number;
  /** podkasany brzuch (pies, sarna) albo obwisły (krowa) */
  tuck?: number;
  /** garb karku */
  hump?: number;
  pitch?: number;
  horns?: 'krowa' | 'koziol' | 'kozica';
  tusks?: boolean;
  udder?: boolean;
  /** łapy zamiast kopyt */
  paws?: boolean;
}

export function quadruped(o: Beast): THREE.BufferGeometry {
  const [rx, ry, rz] = o.r;
  const { y, legR: L, headR: h, tuck = 0, hump = 0 } = o;
  const parts: THREE.BufferGeometry[] = [];
  const coat: Paint = (x, py, z) => {
    if (o.patches !== undefined) {
      const n = Math.sin(x * 4.1 + z * 4.6 + 0.6) + Math.sin(z * 3.1 - py * 5.2 + x * 2) * 0.9;
      if (n > 0.32) return o.patches;
    }
    if (o.stripes !== undefined && Math.sin(z / rz * 13 + Math.sin(py * 40) * 0.5) > 0.35 && py > y - ry * 0.2) return o.stripes;
    if (o.belly !== undefined && py < y - ry * (0.52 + tuck * 0.4)) return o.belly;
    return o.body;
  };
  parts.push(tube([
    [y + ry * 0.24, -rz * 1.06, rx * 0.3, ry * 0.32],
    [y + ry * 0.12, -rz * 0.92, rx * 0.78, ry * 0.74],
    [y + ry * 0.05, -rz * 0.62, rx * 1.0, ry * 0.93],
    [y + ry * tuck * 0.55, -rz * 0.18, rx * (0.95 - tuck * 0.3), ry * (0.92 - tuck * 0.55)],
    [y + ry * hump * 0.3, rz * 0.24, rx * 0.97, ry * (0.97 + hump * 0.2)],
    [y + ry * (hump * 0.5 - 0.02), rz * 0.62, rx * 0.9, ry * (1.02 + hump * 0.28)],
    [y + ry * 0.06, rz * 0.92, rx * 0.68, ry * 0.8],
    [y + ry * 0.12, rz * 1.08, rx * 0.34, ry * 0.42],
  ], coat, 0, NONE, 12));

  // ── nogi: przednie proste, tylne z udem i stawem skokowym cofniętym ──
  const sock = y * 0.44;
  const legPaint: Paint = (_x, py) => (py < (o.paws ? L * 1.0 : L * 1.25) ? o.hoof : py < sock ? o.leg : o.body);
  const foot = o.paws ? 1.9 : 1.15;
  for (const [sx, front, part] of [[1, 1, 1], [-1, 1, 2], [1, 0, 2], [-1, 0, 1]] as const) {
    const x = sx * rx * 0.6;
    const top = y - ry * 0.12;
    if (front) {
      const z = rz * 0.66, pivot: V3 = [x, top, z];
      parts.push(tube([
        [y + ry * 0.12, z - L * 0.4, L * 1.3, L * 2.5, x * 0.96],
        [y - ry * 0.45, z - L * 0.3, L * 1.45, L * 2.0, x * 1.04],
        [mix(sock, y - ry, 0.55), z, L * 1.12, L * 1.32, x],
        [sock, z + L * 0.15, L * 0.98, L * 1.08, x],
        [sock * 0.55, z, L * 0.72, L * 0.78, x],
        [L * 1.9, z + L * 0.05, L * 0.86, L * 0.95, x],
        [L * 1.0, z + L * 0.35, L * 1.05, L * foot, x],
        [0.004, z + L * 0.5, L * 1.12, L * (foot + 0.15), x],
      ], legPaint, part, pivot, 7, 1));
    } else {
      const z = -rz * 0.6, pivot: V3 = [x, top, z], back = y * 0.13;
      parts.push(tube([
        [y + ry * 0.3, z + L * 0.2, L * 1.4, L * 3.0, x * 0.9],
        [y - ry * 0.3, z + L * 0.6, L * 1.9, L * 3.0, x * 1.02],
        [mix(sock, y - ry, 0.6), z + L * 0.3, L * 1.4, L * 1.9, x * 1.02],
        [sock * 1.02, z - back, L * 0.85, L * 1.12, x],
        [sock * 0.62, z - back * 0.85, L * 0.74, L * 0.84, x],
        [L * 1.9, z - back * 0.45, L * 0.88, L * 0.98, x],
        [L * 1.0, z - back * 0.25, L * 1.05, L * foot, x],
        [0.004, z - back * 0.15, L * 1.12, L * (foot + 0.15), x],
      ], legPaint, part, pivot, 7, 1));
    }
  }

  // ── szyja i głowa ──
  const base: V3 = [0, y + ry * 0.35, rz * 0.8];
  const hy = base[1] + o.neck[1], hz = base[2] + o.neck[0];
  parts.push(tube([
    [y + ry * 0.02, rz * 0.58, rx * 0.62, ry * 0.72],
    [mix(y + ry * 0.2, hy, 0.4), mix(rz * 0.82, hz, 0.42), mix(rx * 0.62, h * 0.72, 0.55), mix(ry * 0.72, h * 0.95, 0.6)],
    [hy - h * 0.12, hz - h * 0.1, h * 0.74, h * 0.92],
    [hy + h * 0.12, hz + h * 0.35, h * 0.55, h * 0.6],
  ], coat, 3, base, 9));
  const pitch = o.pitch ?? 0.22, long = h * (0.2 + o.snout * 1.35);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  /** wzdłuż osi czaszki: do przodu `a`, w górę `b` */
  const face = (a: number, b: number): [number, number] => [hy + b * cp - a * sp, hz + a * cp + b * sp];
  const ring = (a: number, b: number, w: number, k: number): Ring => { const [py, pz] = face(a, b); return [py, pz, w * h, k * h]; };
  const tipZ = face(h * 0.62 + long * 0.35, 0)[1];
  parts.push(tube([
    ring(-h * 0.78, h * 0.06, 0.42, 0.42),
    ring(-h * 0.4, h * 0.08, 0.84, 0.82),
    ring(h * 0.12, h * 0.08, 0.93, 0.9),
    ring(h * 0.62, -h * 0.06, 0.7, 0.72),
    ring(h * 0.62 + long * 0.45, -h * 0.17, 0.5, 0.5),
    ring(h * 0.62 + long * 0.85, -h * 0.2, o.muzzle !== undefined && !o.paws ? 0.54 : 0.42, 0.44),
    ring(h * 0.62 + long * 1.02, -h * 0.2, 0.26, 0.28),
  ], (_x, _y, z) => (o.muzzle !== undefined && z > tipZ ? o.muzzle : o.head), 3, base, 10));
  const [ny, nz] = face(h * 0.62 + long * 1.0, o.tusks ? -h * 0.18 : -h * 0.02);
  parts.push(ball(h * (o.tusks ? 0.34 : 0.17), h * (o.tusks ? 0.3 : 0.13), h * 0.1, 0, ny, nz, o.tusks ? 0x6a5048 : 0x1c1613, 3, base, 7));
  for (const s of [-1, 1]) {
    const [ey, ez] = face(h * 0.46, h * 0.26);
    parts.push(ball(h * 0.13, h * 0.15, h * 0.16, s * h * 0.7, ey, ez, 0x120e0c, 3, base, 7));
    parts.push(ball(h * 0.035, h * 0.04, h * 0.04, s * h * 0.82, ey + h * 0.06, ez + h * 0.05, 0xffffff, 3, base, 5));
    // ucho: listek z jaśniejszym wnętrzem
    const [oy, oz] = face(-h * 0.28, h * 0.62);
    const [du, dv] = o.earDir ?? [0.35, 1];
    const n = Math.hypot(du, dv), len = h * o.ear, ux = (s * du) / n, uy = dv / n;
    const wide = h * (0.24 + 0.09 * Math.min(1.4, o.ear));
    const p = (t: number, k: number, f: number): V3 => [s * h * 0.5 + ux * len * t + uy * s * k * wide * 0.55, oy + uy * len * t - ux * s * k * wide * 0.55, oz - f + Math.abs(k) * wide * 0.5 + len * t * 0.06];
    for (const [f, hex] of [[0, o.head], [-h * 0.035, 0xb08a78]] as const) {
      const q = f ? 0.72 : 1;
      parts.push(blade([[p(-0.08, -0.7 * q, f), p(-0.08, 0, f)], [p(0.35, -1.05 * q, f), p(0.35, 0, f)], [p(0.7, -0.72 * q, f), p(0.7, 0, f)], [p(1 * q, 0, f), p(1 * q, 0, f)]], hex, 3, base));
      parts.push(blade([[p(-0.08, 0, f), p(-0.08, 0.7 * q, f)], [p(0.35, 0, f), p(0.35, 1.05 * q, f)], [p(0.7, 0, f), p(0.7, 0.72 * q, f)], [p(1 * q, 0, f), p(1 * q, 0, f)]], hex, 3, base));
    }
    const [ky, kz] = face(-h * 0.05, h * 0.78);
    if (o.horns === 'krowa') {
      const a: V3 = [s * h * 0.42, ky, kz], b: V3 = [s * h * 0.98, ky + h * 0.2, kz + h * 0.1], c: V3 = [s * h * 1.12, ky + h * 0.72, kz + h * 0.42];
      parts.push(rod(a, b, h * 0.13, h * 0.1, 0xd9cfb6, 3, base, 6), rod(b, c, h * 0.1, h * 0.015, 0x6a5d4c, 3, base, 6));
    } else if (o.horns === 'koziol') {
      const a: V3 = [s * h * 0.3, ky, kz], b: V3 = [s * h * 0.55, ky + h * 1.15, kz - h * 0.25], c: V3 = [s * h * 0.62, ky + h * 2.1, kz - h * 0.2];
      parts.push(rod(a, b, h * 0.13, h * 0.09, 0x5a4632, 3, base), rod(b, c, h * 0.09, h * 0.015, 0x8a7656, 3, base));
      parts.push(rod(b, [s * h * 0.6, ky + h * 1.6, kz + h * 0.45], h * 0.07, h * 0.012, 0x8a7656, 3, base), rod([s * h * 0.58, ky + h * 1.6, kz - h * 0.23], [s * h * 0.75, ky + h * 1.95, kz - h * 0.75], h * 0.06, h * 0.01, 0x8a7656, 3, base));
    } else if (o.horns === 'kozica') {
      const a: V3 = [s * h * 0.26, ky, kz], b: V3 = [s * h * 0.36, ky + h * 1.3, kz + h * 0.05];
      parts.push(rod(a, b, h * 0.12, h * 0.08, 0x1e1814, 3, base), rod(b, [s * h * 0.42, ky + h * 1.35, kz - h * 0.42], h * 0.08, h * 0.01, 0x1e1814, 3, base));
    }
    if (o.tusks) {
      const [ty, tz] = face(h * 0.62 + long * 0.72, -h * 0.45);
      parts.push(rod([s * h * 0.34, ty, tz], [s * h * 0.52, ty + h * 0.42, tz + h * 0.06], h * 0.07, h * 0.012, 0xe8dfc8, 3, base));
    }
  }
  if (hump > 0.3) {
    // szczecina na karku i grzbiecie
    for (let i = 0; i < 9; i++) {
      const z = mix(rz * 0.86, -rz * 0.35, i / 8), t = z > 0 ? 1 + hump * 0.55 : 0.98 + hump * 0.2;
      parts.push(rod([0, y + ry * (t - 0.14), z], [0, y + ry * (t + 0.16), z - rz * 0.12], rx * 0.13, rx * 0.015, o.leg, 0, NONE, 4));
    }
  }
  if (o.udder) {
    parts.push(ball(rx * 0.42, ry * 0.26, rz * 0.17, 0, y - ry * 0.98, -rz * 0.34, 0xd79c92));
    for (const s of [-1, 1]) for (const e of [-1, 1]) parts.push(rod([s * rx * 0.16, y - ry * 1.16, -rz * 0.34 + e * rz * 0.07], [s * rx * 0.17, y - ry * 1.36, -rz * 0.34 + e * rz * 0.07], rx * 0.05, rx * 0.035, 0xc98a80, 0, NONE));
  }

  // ── ogon ──
  const t0: V3 = [0, y + ry * 0.42, -rz * 0.98];
  const fat = rx * (o.bushy ?? 0.12), tip = o.tailHex ?? o.body;
  const [tb, tu] = o.tail;
  const len = Math.hypot(tb, tu);
  if (o.horns === 'krowa') {
    parts.push(tube([[t0[1], t0[2], fat, fat], [t0[1] + tu * 0.3, t0[2] - tb, fat * 0.7, fat * 0.7], [t0[1] + tu, t0[2] - tb * 1.05, fat * 0.45, fat * 0.45]], o.body, 6, t0, 6));
    parts.push(ball(fat * 1.1, fat * 2.6, fat * 1.1, 0, t0[1] + tu - fat * 1.6, t0[2] - tb * 1.05, tip, 6, t0, 7));
  } else {
    const end = 0.66;
    parts.push(tube([
      [t0[1] - fat * 0.2, t0[2] + fat, fat * 0.6, fat * 0.6],
      [t0[1] + tu * 0.28 - len * 0.05, t0[2] - tb * 0.35, fat * 0.95, fat * 0.95],
      [t0[1] + tu * 0.62 - len * 0.04, t0[2] - tb * 0.72, fat * 1.02, fat * 1.02],
      [t0[1] + tu * 0.92, t0[2] - tb * 0.95, fat * 0.62, fat * 0.62],
      [t0[1] + tu * 1.06, t0[2] - tb * 1.06, fat * 0.08, fat * 0.08],
    ], (_x, py, z) => (Math.hypot(py - t0[1], z - t0[2]) > len * end ? tip : o.body), 6, t0, 7));
  }
  return join(parts);
}

export interface Fowl {
  body: number;
  wing: number;
  head: number;
  beak: number;
  feet: number;
  /** promień tułowia */
  r: number;
  legH: number;
  neck: [number, number];
  beakLen: number;
  span: number;
  comb?: number;
  tailHex?: number;
  tailUp?: number;
  /** lotki innego koloru niż pokrywy */
  tips?: number;
  breast?: number;
  collar?: number;
  /** dziób płaski jak u kaczki */
  bill?: boolean;
}

export function bird(o: Fowl): THREE.BufferGeometry {
  const { r } = o;
  const y = o.legH + r * 0.85, up = o.tailUp ?? 0.2;
  const parts: THREE.BufferGeometry[] = [];
  parts.push(tube([
    [y + r * (0.18 + up * 0.55), -r * 1.55, r * 0.12, r * 0.07],
    [y + r * (0.1 + up * 0.3), -r * 1.1, r * 0.42, r * 0.36],
    [y, -r * 0.45, r * 0.78, r * 0.76],
    [y - r * 0.05, r * 0.25, r * 0.84, r * 0.86],
    [y + r * 0.06, r * 0.82, r * 0.62, r * 0.7],
    [y + r * 0.28, r * 1.14, r * 0.3, r * 0.4],
  ], (_x, py, z) => (o.breast !== undefined && (z > r * 0.45 || py < y - r * 0.5) ? o.breast : o.body), 0, NONE, 10));

  const base: V3 = [0, y + r * 0.35, r * 0.8];
  const h = r * 0.42, hy = base[1] + o.neck[1], hz = base[2] + o.neck[0];
  const thin = Math.min(0.62, 0.5 + r / Math.max(0.05, o.neck[1]) * 0.1);
  parts.push(tube([
    [y + r * 0.1, r * 0.55, r * 0.5, r * 0.6],
    [mix(base[1], hy, 0.32), mix(base[2], hz, 0.55) + r * 0.1, h * thin * 1.35, h * thin * 1.5],
    [mix(base[1], hy, 0.72), mix(base[2], hz, 0.75), h * thin * 1.05, h * thin * 1.1],
    [hy - h * 0.1, hz - h * 0.1, h * 0.8, h * 0.85],
    [hy + h * 0.2, hz + h * 0.3, h * 0.55, h * 0.6],
  ], (_x, py) => (o.collar !== undefined && Math.abs(py - mix(base[1], hy, 0.42)) < o.neck[1] * 0.13 ? o.collar : py < base[1] + o.neck[1] * 0.22 ? (o.breast ?? o.body) : o.head), 3, base, 8));
  parts.push(ball(h * 0.82, h * 0.84, h * 1.12, 0, hy + h * 0.06, hz + h * 0.12, o.head, 3, base, 9));
  const bz = hz + h * 1.02, by = hy - h * 0.02;
  if (o.bill) {
    parts.push(tube([[by, bz, h * 0.4, h * 0.34], [by - h * 0.12, bz + o.beakLen * 0.5, h * 0.36, h * 0.16], [by - h * 0.14, bz + o.beakLen, h * 0.42, h * 0.1], [by - h * 0.15, bz + o.beakLen * 1.12, h * 0.2, h * 0.05]], o.beak, 3, base, 7, 1));
  } else {
    parts.push(tube([[by, bz - h * 0.05, h * 0.34, h * 0.36], [by - h * 0.05, bz + o.beakLen * 0.5, h * 0.2, h * 0.23], [by - h * 0.16, bz + o.beakLen, h * 0.02, h * 0.02]], o.beak, 3, base, 6, 1));
  }
  for (const s of [-1, 1]) {
    parts.push(ball(h * 0.13, h * 0.17, h * 0.17, s * h * 0.72, hy + h * 0.22, hz + h * 0.5, 0x0f0c0a, 3, base, 6));
    parts.push(ball(h * 0.045, h * 0.05, h * 0.05, s * h * 0.84, hy + h * 0.29, hz + h * 0.55, 0xffffff, 3, base, 4));
  }
  if (o.comb !== undefined) {
    for (let i = 0; i < 4; i++) parts.push(ball(h * 0.11, h * (0.42 - Math.abs(i - 1.4) * 0.09), h * 0.2, 0, hy + h * 0.98, hz + h * (0.62 - i * 0.32), o.comb, 3, base, 6));
    for (const s of [-1, 1]) parts.push(ball(h * 0.12, h * 0.34, h * 0.16, s * h * 0.22, hy - h * 0.72, hz + h * 0.95, o.comb, 3, base, 6));
  }

  // nogi z udem, stawem i trzema palcami
  for (const s of [-1, 1]) {
    const part = s > 0 ? 1 : 2, x = s * r * 0.36, hip: V3 = [x, o.legH + r * 0.35, 0], knee: V3 = [x, o.legH * 0.55, -r * 0.14];
    parts.push(ball(r * 0.2, r * 0.42, r * 0.28, x, o.legH + r * 0.28, 0, o.breast ?? o.body, part, hip, 7));
    parts.push(rod([x, o.legH + r * 0.1, 0], knee, r * 0.085, r * 0.07, o.feet, part, hip), rod(knee, [x, 0.012, 0], r * 0.07, r * 0.065, o.feet, part, hip));
    for (const a of [-0.55, 0, 0.55, Math.PI]) {
      const l = r * (a > 3 ? 0.24 : 0.46);
      parts.push(rod([x, 0.013, 0], [x + Math.sin(a) * l, 0.006, Math.cos(a) * l], r * 0.06, r * 0.025, o.feet, part, hip, 4));
    }
    if (o.bill) parts.push(blade([[[x, 0.011, 0], [x, 0.011, 0]], [[x - r * 0.24, 0.009, r * 0.36], [x + r * 0.24, 0.009, r * 0.36]]], o.feet, part, hip));

    // skrzydło: pokrywy i osobne lotki; na ziemi shader składa je wzdłuż boku
    const sh: V3 = [s * r * 0.72, y + r * 0.24, r * 0.35];
    const wing = s > 0 ? 4 : 5, L = o.span * 1.5, chord = Math.max(r * 0.95, o.span * 0.36);
    const pt = (u: number, v: number): V3 => [sh[0] + s * L * u, sh[1] + Math.sin(u * Math.PI) * r * 0.2 - v * r * 0.05, sh[2] + (u < 0.45 ? u * 0.3 : 0.135 - (u - 0.45) * 0.62) * chord - v * chord];
    const cov: Array<readonly [V3, V3]> = [];
    for (let i = 0; i <= 7; i++) { const u = (i / 7) * 0.92; cov.push([pt(u, 0), pt(u, mix(0.6, 0.3, u))]); }
    parts.push(blade(cov, o.wing, wing, sh));
    const feather = o.tips ?? new THREE.Color(o.wing).multiplyScalar(0.62).getHex();
    const n = 11;
    for (let i = 0; i < n; i++) {
      const u0 = (i / n) * 0.92, u1 = u0 + 0.92 / n, out = Math.max(0, (u0 - 0.42) / 0.5);
      const a = pt(u0, mix(0.55, 0.26, u0)), b = pt(u1, mix(0.55, 0.26, u1));
      const reach = chord * mix(0.42, 0.6, out), fan = out * out * L * 0.2;
      const tip = (p: V3, k: number): V3 => [p[0] + s * fan * k, p[1] - r * 0.03, p[2] - reach * k];
      parts.push(blade([[a, b], [tip(a, 0.78), tip(b, 0.78)], [tip([mix(a[0], b[0], 0.3), a[1], a[2]], 1), tip([mix(a[0], b[0], 0.75), b[1], b[2]], 1)]], i % 2 ? feather : new THREE.Color(feather).multiplyScalar(0.86).getHex(), wing, sh));
    }
  }

  // ogon: wachlarz sterówek
  const t0: V3 = [0, y + r * (0.16 + up * 0.42), -r * 1.2], th = o.tailHex ?? o.wing;
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.17, l = r * (1.0 - Math.abs(i) * 0.07), w = r * 0.13;
    const at = (d: number, e: number): V3 => [Math.sin(a) * d + Math.cos(a) * e, t0[1] + d * (up * 0.85 - 0.08) - Math.abs(i) * r * 0.03, t0[2] - Math.cos(a) * d + Math.sin(a) * e];
    parts.push(blade([[at(0, -w * 0.6), at(0, w * 0.6)], [at(l * 0.8, -w), at(l * 0.8, w)], [at(l, -w * 0.4), at(l, w * 0.4)]], i % 2 ? th : new THREE.Color(th).multiplyScalar(0.85).getHex(), 6, t0));
  }
  return join(parts);
}

export function butterfly(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [ball(0.006, 0.006, 0.034, 0, 0, 0, 0x2a2420, 0, NONE, 6)];
  for (const s of [-1, 1]) {
    const part = s > 0 ? 4 : 5;
    parts.push(rod([s * 0.003, 0.004, 0.032], [s * 0.016, 0.02, 0.062], 0.0012, 0.0006, 0x2a2420, 0, NONE, 3));
    parts.push(blade([[[s * 0.004, 0, 0.02], [s * 0.004, 0, -0.004]], [[s * 0.05, 0.004, 0.056], [s * 0.045, 0.002, -0.004]], [[s * 0.095, 0.004, 0.066], [s * 0.088, 0.002, 0.012]], [[s * 0.104, 0.003, 0.048], [s * 0.1, 0.003, 0.03]]], 0xffffff, part, NONE));
    parts.push(blade([[[s * 0.004, 0, 0.0], [s * 0.004, 0, -0.022]], [[s * 0.05, 0.002, -0.006], [s * 0.032, 0, -0.055]], [[s * 0.072, 0.002, -0.022], [s * 0.056, 0, -0.056]]], 0xf0e8d0, part, NONE));
    parts.push(blade([[[s * 0.09, 0.0045, 0.064], [s * 0.084, 0.0045, 0.044]], [[s * 0.106, 0.004, 0.05], [s * 0.098, 0.004, 0.034]]], 0x3a302a, part, NONE));
  }
  return join(parts);
}

export function bat(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    tube([[0, -0.09, 0.012, 0.012], [0, -0.04, 0.04, 0.036], [0.004, 0.03, 0.044, 0.042], [0.014, 0.08, 0.03, 0.03]], 0x2a2020, 0, NONE, 8),
    ball(0.032, 0.03, 0.036, 0, 0.022, 0.1, 0x342828),
    ball(0.012, 0.01, 0.014, 0, 0.012, 0.134, 0x1a1412),
  ];
  for (const s of [-1, 1]) {
    const part = s > 0 ? 4 : 5;
    parts.push(rod([s * 0.016, 0.04, 0.1], [s * 0.034, 0.088, 0.096], 0.013, 0.002, 0x342828, 0, NONE));
    // błona z palcami: tylna krawędź w łuki
    const edge: Array<readonly [V3, V3]> = [];
    for (let i = 0; i <= 12; i++) {
      const u = i / 12, scallop = Math.abs(Math.sin(u * Math.PI * 3)) * 0.035;
      const lead = u < 0.42 ? 0.02 + u * 0.16 : 0.087 - (u - 0.42) * 0.2;
      edge.push([[s * (0.03 + u * 0.36), 0.012 * Math.sin(u * 3), lead], [s * (0.03 + u * 0.35), 0, mix(-0.09, -0.045, u) + scallop + (u > 0.93 ? 0.02 : 0)]]);
    }
    parts.push(blade(edge, 0x1e1716, part, NONE));
    for (const u of [0.34, 0.67]) parts.push(rod([s * 0.18, 0.012, 0.085], [s * (0.03 + u * 0.35), 0.002, mix(-0.09, -0.045, u)], 0.003, 0.0015, 0x3a2c2a, part, NONE, 3));
    parts.push(rod([s * 0.03, 0.01, 0.02], [s * 0.18, 0.012, 0.087], 0.007, 0.004, 0x3a2c2a, part, NONE, 4));
  }
  return join(parts);
}
