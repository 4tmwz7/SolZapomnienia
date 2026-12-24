/**
 * ResortBuilder.ts — zabudowa kurortu „Słone Piaski”: promenada, molo z kawiarenką, plaża
 * (kosze, parawany, parasole, leżaki, koce), budki, wieże ratowników, boisko, plac zabaw,
 * domki, dom wczasowy, parking, latarnia morska, łódki i mewy.
 *
 * Wszystko statyczne to scalone geometrie z kolorem w wierzchołkach (powtórki przez
 * InstancedMesh), na jednym materiale. Kolizje: grunt = GROUND, pokład mola = DECK.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DECK, GROUND, type CollisionWorld } from './Collision';
import { applyAtmosphere } from './Shaders';
import { coastX, PIER, RESORT_Y, SEA_Y } from './SeaBuilder';
import { patchLanes, paved, SURF } from './paving';
import { PROMENADE } from './SeasidePlan';

/** Wysokość gruntu na plaży i tarasie (w kurorcie brzeg jest prosty). */
export const sandY = (x: number, z: number): number => Math.min(RESORT_Y, SEA_Y + Math.max(0, x - coastX(z)) * (2 / 75));

// ── miejsca, z których korzysta też życie kurortu ────────────────────────────

export const STALLS = [
  { id: 'gofry', sign: 'GOFRY', x: -10598, z: 2366, color: 0xd8702f },
  { id: 'lody', sign: 'LODY BAMBINO', x: -10598, z: 2432, color: 0x3f8fb0 },
  { id: 'zapiekanki', sign: 'ZAPIEKANKI', x: -10598, z: 2344, color: 0xa83a32 },
  { id: 'ryba', sign: 'SMAŻALNIA „DORSZ”', x: -10598, z: 2456, color: 0x3d6b4a },
  { id: 'wypozyczalnia', sign: 'WYPOŻYCZALNIA SPRZĘTU', x: -10634, z: 2318, color: 0x2f5f8a },
] as const;

const TOWER_Z = [1850, 2080, 2364, 2444, 2850, 3040];

/** Parasole plażowe (pod nimi koc i dwoje plażowiczów). */
export const BEACH_SPOTS: ReadonlyArray<readonly [number, number]> = (() => {
  const out: Array<[number, number]> = [];
  let k = 0;
  for (let z = 1720; z <= 3150; z += 17) {
    for (const d of [22, 40, 58]) {
      k++;
      if ((k * 7) % 5 === 0) continue;
      // z dala od mola luźniej
      if ((z < 2150 || z > 2660) && k % 2) continue;
      const zz = z + ((k * 37) % 9) - 4;
      const x = -10700 + d + ((k * 53) % 9) - 4;
      if (Math.abs(zz - PIER.z) < 10) continue;
      if (zz > 2452 && zz < 2492 && x > -10672 && x < -10636) continue; // boisko
      if (Math.abs(zz - 2318) < 13 && x > -10662) continue; // wypożyczalnia
      if (TOWER_Z.some((t) => Math.abs(zz - t) < 5)) continue;
      if (Math.hypot(x + 10650, zz - 2702) < 9) continue; // latarnia morska
      out.push([x, zz]);
    }
  }
  return out;
})();

export const VOLLEY = { x: -10654, z: 2472 } as const;
export const TOWERS: ReadonlyArray<readonly [number, number]> = TOWER_Z.map((z) => [-10680, z] as const);
export const DECKCHAIRS: ReadonlyArray<readonly [number, number]> = [[-10650, 2382], [-10650, 2388], [-10648, 2416], [-10648, 2422]];
export const RENTAL = { x: -10643, z: 2318 } as const;
export const CAFE_TABLES: ReadonlyArray<readonly [number, number]> = [[-10868, 2392], [-10868, 2408], [-10878, 2390], [-10878, 2410]];
export const HOTEL = { x: -10546, z: 2352 } as const;
export const PARKING = { x0: -10468, x1: -10392, z0: 2396, z1: 2462 } as const;
export const LIGHTHOUSE = { x: -10650, z: 2702 } as const;

export interface Resort {
  group: THREE.Group;
  update(t: number, night: number): void;
}

// ── narzędzia geometrii ──────────────────────────────────────────────────────

export function paint(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  if (n !== g) g.dispose();
  n.deleteAttribute('uv');
  const c = new THREE.Color(hex);
  const count = n.getAttribute('position').count;
  const col = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) col.set([c.r, c.g, c.b], i * 3);
  n.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return n;
}

export function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

/** Prostopadłościan z dołem na y. */
export const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number): THREE.BufferGeometry =>
  paint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), hex);
/** Jak `box`, z zaokrąglonymi krawędziami. */
export const soft = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, r = 0.08): THREE.BufferGeometry =>
  paint(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)).translate(x, y + h / 2, z), hex);
export const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, hex: number, seg = 10): THREE.BufferGeometry =>
  paint(new THREE.CylinderGeometry(rt, rb, h, seg).translate(x, y + h / 2, z), hex);
export const rod = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, hex: number): THREE.BufferGeometry => {
  const a = new THREE.Vector3(ax, ay, az);
  const b = new THREE.Vector3(bx, by, bz);
  const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), 6);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  return paint(g, hex);
};
/** Trójkąty z listy wierzchołków (dachy, płótna). */
export function tris(pts: number[][], hex: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
  g.computeVertexNormals();
  return paint(g, hex);
}
export const quad = (a: number[], b: number[], c: number[], d: number[], hex: number): THREE.BufferGeometry => tris([a, b, c, a, c, d], hex);

/** Dach dwuspadowy z okapem, kalenica wzdłuż X. */
export function roof(w: number, h: number, d: number, y: number, hex: number, gableHex: number, x = 0, z = 0): THREE.BufferGeometry[] {
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
  return [
    merged([
      quad([x0, y, z1], [x1, y, z1], [x1, y + h, z], [x0, y + h, z], hex),
      quad([x1, y, z0], [x0, y, z0], [x0, y + h, z], [x1, y + h, z], hex),
    ]),
    tris([[x0 + 0.25, y, z0 + 0.25], [x0 + 0.25, y, z1 - 0.25], [x0 + 0.25, y + h - 0.12, z]], gableHex),
    tris([[x1 - 0.25, y, z1 - 0.25], [x1 - 0.25, y, z0 + 0.25], [x1 - 0.25, y + h - 0.12, z]], gableHex),
  ];
}

function textTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 96);
  g.strokeStyle = fg;
  g.lineWidth = 5;
  g.strokeRect(8, 8, 496, 80);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 54px "Arial Narrow", "DejaVu Sans Condensed", Arial, sans-serif';
  g.fillText(text, 256, 51, 470);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ── rzeczy powtarzalne ───────────────────────────────────────────────────────

/** Kosz plażowy (wiklinowa buda), przodem w -X (ku morzu). */
function beachBasket(canvas: number): THREE.BufferGeometry {
  const wicker = 0xb88a4c;
  const parts: THREE.BufferGeometry[] = [
    soft(0.95, 0.5, 1.3, 0, 0, 0, wicker, 0.1),
    soft(0.62, 0.14, 1.12, -0.14, 0.48, 0, canvas, 0.05),
    soft(0.16, 0.95, 1.12, 0.24, 0.55, 0, canvas, 0.06),
    soft(0.14, 1.05, 1.3, 0.4, 0.45, 0, wicker, 0.05),
  ];
  for (const s of [-1, 1]) parts.push(soft(0.72, 0.92, 0.12, 0.05, 0.45, s * 0.62, wicker, 0.05));
  // łukowata buda z pasów płótna
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * 1.75 - 0.1;
    const a1 = ((i + 1) / 6) * 1.75 - 0.1;
    const p = (a: number, z: number): number[] => [0.45 - Math.sin(a) * 0.78, 1.0 + Math.cos(a) * 0.62, z];
    for (let k = 0; k < 6; k++) {
      const z0 = -0.68 + (k / 6) * 1.36;
      const z1 = -0.68 + ((k + 1) / 6) * 1.36;
      const hex = k % 2 ? 0xede6d2 : canvas;
      parts.push(quad(p(a0, z0), p(a0, z1), p(a1, z1), p(a1, z0), hex));
    }
  }
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) parts.push(box(0.98, 0.025, 0.02, 0, 0.09 + i * 0.11, s * 0.655, 0x8a6434));
  return merged(parts);
}

/** Parawan w pasy: 6 przęseł lekko łamanych, wzdłuż Z. */
function windbreak(a: number, b: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const at = (i: number): [number, number] => [(i % 2) * 0.22, -2.1 + i * 0.7];
  for (let i = 0; i < 6; i++) {
    const [x0, z0] = at(i);
    const [x1, z1] = at(i + 1);
    for (let k = 0; k < 4; k++) {
      const u = k / 4, v = (k + 1) / 4;
      const p = (t: number, y: number): number[] => [x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t];
      parts.push(quad(p(u, 0.14), p(v, 0.14), p(v, 0.92), p(u, 0.92), k % 2 ? b : a));
    }
  }
  for (let i = 0; i <= 6; i++) {
    const [x, z] = at(i);
    parts.push(cyl(0.025, 0.02, 1.08, x, -0.04, z, 0x7a5a34, 6));
  }
  return merged(parts);
}

/** Parasol: czasza z dwukolorowych klinów. */
export function umbrella(a: number, b: number, r = 1.35): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [cyl(0.028, 0.028, 2.15, 0, -0.1, 0, 0xd8d4c6, 6), cyl(0.05, 0.02, 0.14, 0, 2.05, 0, 0xd8d4c6, 6)];
  const N = 10;
  const ring = (i: number, rr: number, y: number): number[] => [Math.cos((i / N) * Math.PI * 2) * rr, y, Math.sin((i / N) * Math.PI * 2) * rr];
  for (let i = 0; i < N; i++) {
    const hex = i % 2 ? b : a;
    parts.push(tris([[0, 2.12, 0], ring(i + 1, r * 0.66, 1.94), ring(i, r * 0.66, 1.94)], hex));
    parts.push(quad(ring(i, r * 0.66, 1.94), ring(i + 1, r * 0.66, 1.94), ring(i + 1, r, 1.62), ring(i, r, 1.62), hex));
    parts.push(quad(ring(i, r, 1.62), ring(i + 1, r, 1.62), ring(i + 1, r * 1.005, 1.5), ring(i, r * 1.005, 1.5), hex));
  }
  return merged(parts);
}

function towel(a: number, b: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) parts.push(box(0.27, 0.025 + (i % 2) * 0.004, 0.95, -0.81 + i * 0.27, 0, 0, i % 2 ? b : a));
  return merged(parts);
}

/** Leżak przodem w -X. */
function deckchair(a: number, b: number): THREE.BufferGeometry {
  const wood = 0x9a7040;
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-0.33, 0.33]) {
    parts.push(rod(-0.55, 0.0, s, 0.62, 0.92, s, 0.028, wood), rod(0.45, 0.0, s, -0.45, 0.45, s, 0.028, wood), rod(0.5, 0.82, s, 0.66, 0.0, s, 0.022, wood));
  }
  const seat = [[-0.46, 0.43], [-0.08, 0.3], [0.24, 0.48], [0.56, 0.86]];
  for (let i = 0; i + 1 < seat.length; i++) {
    for (let k = 0; k < 5; k++) {
      const z0 = -0.31 + k * 0.124, z1 = z0 + 0.124;
      parts.push(quad([seat[i][0], seat[i][1], z1], [seat[i + 1][0], seat[i + 1][1], z1], [seat[i + 1][0], seat[i + 1][1], z0], [seat[i][0], seat[i][1], z0], k % 2 ? b : a));
    }
  }
  return merged(parts);
}

export function bench(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) parts.push(soft(1.9, 0.055, 0.13, 0, 0.43, -0.14 + i * 0.16, 0x8a5a30, 0.02));
  for (let i = 0; i < 2; i++) parts.push(soft(1.9, 0.14, 0.05, 0, 0.6 + i * 0.2, -0.25 - i * 0.04, 0x8a5a30, 0.02));
  for (const s of [-0.82, 0.82]) {
    parts.push(box(0.07, 0.44, 0.07, s, 0, 0.18, 0x2f3437), rod(s, 0, -0.18, s, 0.95, -0.3, 0.035, 0x2f3437), box(0.07, 0.05, 0.46, s, 0.39, 0, 0x2f3437));
  }
  return merged(parts);
}

export function lampPost(): THREE.BufferGeometry {
  return merged([
    cyl(0.17, 0.2, 0.35, 0, 0, 0, 0x2b3438),
    cyl(0.055, 0.085, 3.5, 0, 0.3, 0, 0x2b3438, 8),
    cyl(0.1, 0.1, 0.08, 0, 2.2, 0, 0x2b3438),
    cyl(0.2, 0.09, 0.09, 0, 3.74, 0, 0x2b3438),
    paint(new THREE.ConeGeometry(0.3, 0.2, 8).translate(0, 4.36, 0), 0x2b3438),
  ]);
}

/** Mały fiat w wakacyjnym kolorze (instancja tonuje karoserię). */
export function smallCar(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    soft(1.55, 0.55, 3.15, 0, 0.28, 0, 0xffffff, 0.24),
    soft(1.42, 0.6, 1.7, 0, 0.74, -0.18, 0xffffff, 0.26),
    soft(1.46, 0.3, 1.42, 0, 0.92, -0.18, 0x202b33, 0.1),
    soft(1.3, 0.3, 1.74, 0, 0.92, -0.18, 0x202b33, 0.1),
    box(1.58, 0.1, 0.1, 0, 0.36, 1.57, 0xb8bcbf),
    box(1.58, 0.1, 0.1, 0, 0.36, -1.57, 0xb8bcbf),
  ];
  for (const sx of [-1, 1]) {
    parts.push(box(0.2, 0.14, 0.05, sx * 0.5, 0.56, 1.575, 0xf2ecd0), box(0.2, 0.12, 0.05, sx * 0.52, 0.56, -1.575, 0x9a2a22));
    for (const sz of [-1, 1]) {
      parts.push(paint(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 14).rotateZ(Math.PI / 2).translate(sx * 0.72, 0.3, sz * 1.02), 0x141414));
      parts.push(paint(new THREE.CylinderGeometry(0.15, 0.15, 0.22, 10).rotateZ(Math.PI / 2).translate(sx * 0.73, 0.3, sz * 1.02), 0xaaadb0));
    }
  }
  return merged(parts);
}

/** Kadłub łódki wzdłuż X, dziób w +X. */
export function hull(len: number, beam: number, depth: number, hex: number, inner: number): THREE.BufferGeometry {
  const N = 10;
  const half = (t: number): number => Math.sin(Math.min(1, t * 0.75 + 0.25) * Math.PI) * beam / 2 + (t < 0.05 ? beam * 0.1 : 0);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N;
    const x0 = (t0 - 0.5) * len, x1 = (t1 - 0.5) * len;
    const w0 = half(t0), w1 = half(t1);
    for (const s of [-1, 1]) {
      const a = [x0, depth, s * w0], b = [x1, depth, s * w1], c = [x1, 0, s * w1 * 0.55], d = [x0, 0, s * w0 * 0.55];
      parts.push(s > 0 ? quad(a, d, c, b, hex) : quad(a, b, c, d, hex));
      parts.push(rod(x0, depth, s * w0, x1, depth, s * w1, 0.045, 0xe8e2d0));
    }
    parts.push(quad([x0, depth * 0.3, w0 * 0.68], [x1, depth * 0.3, w1 * 0.68], [x1, depth * 0.3, -w1 * 0.68], [x0, depth * 0.3, -w0 * 0.68], inner));
  }
  const s0 = half(0);
  parts.push(quad([-len / 2, depth, -s0], [-len / 2, depth, s0], [-len / 2, 0, s0 * 0.55], [-len / 2, 0, -s0 * 0.55], hex));
  return merged(parts);
}

export function kayakGeometry(hex: number): THREE.BufferGeometry {
  const body = paint(new THREE.SphereGeometry(0.5, 16, 10).scale(3.6, 0.55, 0.78).translate(0, 0.14, 0), hex);
  return merged([
    body,
    paint(new THREE.TorusGeometry(0.34, 0.045, 6, 18).rotateX(Math.PI / 2).scale(1.35, 1, 0.85).translate(-0.15, 0.42, 0), 0x22262a),
    box(2.6, 0.02, 0.09, 0, 0.405, 0, 0xf0e8d4),
  ]);
}

export function pedaloGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-0.62, 0.62]) parts.push(paint(new THREE.CapsuleGeometry(0.24, 1.9, 4, 10).rotateZ(Math.PI / 2).translate(0, 0.14, s), 0xf0e8d4));
  parts.push(
    soft(1.5, 0.16, 1.45, -0.1, 0.28, 0, 0xd8702f, 0.06),
    soft(0.14, 0.38, 1.2, -0.72, 0.42, 0, 0xd8702f, 0.06),
    soft(0.4, 0.3, 0.55, 0.72, 0.36, 0, 0x2f6b8c, 0.1),
    rod(0.45, 0.4, 0, 0.25, 0.95, 0, 0.025, 0x33383c),
    rod(0.25, 0.95, -0.2, 0.25, 0.95, 0.2, 0.025, 0x33383c),
  );
  return merged(parts);
}

// ── budowa ───────────────────────────────────────────────────────────────────

export function buildResort(collision: CollisionWorld): Resort {
  const group = new THREE.Group();
  group.name = 'resort';
  const std = applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.82, metalness: 0, side: THREE.DoubleSide }));
  const carMat = applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.45, metalness: 0.2 }));
  // światła: ten sam materiał w dzień przygaszony, w nocy jasny
  const lampMat = applyAtmosphere(new THREE.MeshBasicMaterial({ color: 0x55504a }));
  const windowMat = applyAtmosphere(new THREE.MeshBasicMaterial({ color: 0x2c3a46 }));
  const lampGlow: number[] = [];
  const fixed: THREE.BufferGeometry[] = [];
  const windows: THREE.BufferGeometry[] = [];
  const lights: THREE.BufferGeometry[] = [];

  const solid = (x: number, z: number, w: number, d: number, mask: number = GROUND): void => collision.addBox(x, z, 1, 0, w / 2, d / 2, mask);
  const pane = (w: number, h: number, x: number, y: number, z: number, ry: number): void => {
    windows.push(new THREE.PlaneGeometry(w, h).rotateY(ry).translate(x, y, z).toNonIndexed());
  };

  const instanced = (geo: THREE.BufferGeometry, at: ReadonlyArray<readonly [number, number, number, number?, number?]>, mat: THREE.Material = std, colors?: number[]): THREE.InstancedMesh => {
    const im = new THREE.InstancedMesh(geo, mat, at.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const c = new THREE.Color();
    at.forEach(([x, y, z, ry = 0, k = 1], i) => {
      im.setMatrixAt(i, m.compose(p.set(x, y, z), q.setFromAxisAngle(up, ry), s.setScalar(k)));
      if (colors) im.setColorAt(i, c.setHex(colors[i % colors.length]));
    });
    im.computeBoundingSphere();
    im.receiveShadow = true;
    im.matrixAutoUpdate = false;
    group.add(im);
    return im;
  };

  const sign = (text: string, w: number, x: number, y: number, z: number, ry: number, bg: string, fg = '#fbf4dc'): void => {
    const tex = textTexture(text, bg, fg);
    const mat = applyAtmosphere(new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.28, roughness: 0.8 }));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * (96 / 512)), mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    group.add(m);
  };

  const Y = RESORT_Y;
  const W = -Math.PI / 2; // przodem ku morzu

  // ── promenada i alejki ──
  const paving: THREE.BufferGeometry[] = [];
  const flat = (x0: number, x1: number, z0: number, z1: number, y: number, hex: number, kind: number, half = 1000): void => {
    paving.push(paved(x0, z0, x1, z1, y, hex, kind, half, (x, z) => [z - z0, x - (x0 + x1) / 2]));
  };
  flat(PROMENADE.x - PROMENADE.half, PROMENADE.x + PROMENADE.half, PROMENADE.z0, PROMENADE.z1, Y + 0.05, 0x9f927e, SURF.CHEQUER, PROMENADE.half);
  // zaplecze: chodnik przy budkach, dojścia do hotelu i parkingu
  flat(-10605, -10586, 2334, 2466, Y + 0.035, 0xa99c86, SURF.CHEQUER);
  flat(-10586, -10468, 2424, 2436, Y + 0.04, 0x8d877b, SURF.CHEQUER);
  flat(PARKING.x0, PARKING.x1, PARKING.z0, PARKING.z1, Y + 0.045, 0x4a4844, SURF.ASPHALT);
  for (let i = 0; i <= 12; i++) {
    for (const z of [PARKING.z0 + 9, PARKING.z1 - 9]) flat(PARKING.x0 + 8 + i * 5, PARKING.x0 + 8.14 + i * 5, z - 3, z + 3, Y + 0.075, 0xd9d5c6, SURF.PLAIN);
  }
  const pave = new THREE.Mesh(merged(paving), patchLanes(applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9, metalness: 0 }))));
  pave.name = 'promenada';
  pave.matrixAutoUpdate = false;
  pave.receiveShadow = true;
  group.add(pave);

  // ── latarnie, ławki, kosze ──
  const lamps: Array<[number, number, number]> = [];
  for (let z = PROMENADE.z0 + 10; z <= PROMENADE.z1 - 5; z += 21) if (Math.abs(z - PIER.z) > 6) lamps.push([-10617.6, Y, z]);
  for (let x = PIER.x0 + 40; x <= -10650; x += 30) {
    lamps.push([x, PIER.deckY, PIER.z - 2.8]);
    lamps.push([x + 15, PIER.deckY, PIER.z + 2.8]);
  }
  for (const x of [-10555, -10505, -10470]) lamps.push([x, Y, 2438]);
  instanced(lampPost(), lamps);
  instanced(new THREE.CylinderGeometry(0.2, 0.13, 0.42, 8).translate(0, 4.04, 0), lamps, lampMat);
  for (const [x, y, z] of lamps) {
    lampGlow.push(x, y + 4.05, z);
    solid(x, z, 0.3, 0.3, y === Y ? GROUND : DECK);
  }
  const benches: Array<[number, number, number, number]> = [];
  for (let z = PROMENADE.z0 + 20; z <= PROMENADE.z1 - 10; z += 21) {
    if (Math.abs(z + 0 - PIER.z) < 8) continue;
    benches.push([-10608, Y, z + 0.5, W]);
    solid(-10608, z + 0.5, 0.6, 1.9);
  }
  instanced(bench(), benches);
  instanced(merged([cyl(0.26, 0.2, 0.7, 0, 0, 0, 0x3f6b4a), cyl(0.29, 0.29, 0.07, 0, 0.7, 0, 0x2f4a36)]), benches.filter((_, i) => i % 2 === 0).map(([x, y, z]) => [x, y, z + 1.7] as const));

  // ── plaża ──
  const PAIRS: Array<[number, number]> = [[0xc0463a, 0xede6d2], [0x2f6b8c, 0xede6d2], [0xd9a83b, 0x4d8a5a]];
  const at = (x: number, z: number, ry = 0, dy = 0): [number, number, number, number] => [x, sandY(x, z) + dy, z, ry];
  PAIRS.forEach(([a, b], v) => {
    instanced(umbrella(a, b), BEACH_SPOTS.filter((_, i) => i % 3 === v).map(([x, z]) => at(x + 0.9, z - 0.2)));
    instanced(towel(a, b), BEACH_SPOTS.flatMap(([x, z], i) => ((i + 1) % 3 === v ? [at(x - 0.4, z - 0.85, 0, 0.02), at(x - 0.4, z + 0.85, 0, 0.02)] : [])));
  });
  for (const [x, z] of BEACH_SPOTS) solid(x + 0.9, z - 0.2, 0.12, 0.12);
  const baskets: Array<[number, number]> = [];
  const breaks: Array<[number, number]> = [];
  BEACH_SPOTS.forEach(([x, z], i) => {
    if (i % 3 === 0) baskets.push([x + 3.1, z + 3.4]);
    if (i % 4 === 1) breaks.push([x + 3, z + 0.3]);
  });
  [0x2f6b8c, 0xc0463a].forEach((color, v) => instanced(beachBasket(color), baskets.filter((_, i) => i % 2 === v).map(([x, z]) => at(x, z, ((x * 7) % 1) * 0.4 - 0.2))));
  for (const [x, z] of baskets) solid(x, z, 1.1, 1.4);
  [[0xc0463a, 0xede6d2], [0x2f6b8c, 0xd9a83b]].forEach(([a, b], v) => instanced(windbreak(a, b), breaks.filter((_, i) => i % 2 === v).map(([x, z]) => at(x, z))));
  for (const [x, z] of breaks) solid(x + 0.1, z, 0.3, 4.2);
  instanced(deckchair(0x2f6b8c, 0xede6d2), DECKCHAIRS.map(([x, z]) => at(x, z)));
  instanced(umbrella(0xc0463a, 0xede6d2, 1.5), DECKCHAIRS.filter((_, i) => i % 2 === 0).map(([x, z]) => at(x + 0.4, z + 3)));
  for (const [x, z] of DECKCHAIRS) solid(x, z, 1.1, 0.7);

  // trawy na skraju plaży i na wydmach
  {
    const blades: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, r = 0.05 + (i % 3) * 0.08, h = 0.35 + (i % 4) * 0.13;
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
      blades.push(tris([[cx - 0.025, 0, cz], [cx + 0.025, 0, cz], [cx * 2.6, h, cz * 2.6]], i % 2 ? 0x9a9a5a : 0xb6ab6c));
    }
    const at2: Array<[number, number, number, number, number]> = [];
    for (let i = 0; i < 1600; i++) {
      const z = 1200 + ((i * 977) % 2400) + (i % 7) * 0.3;
      const inside = z > PROMENADE.z0 - 20 && z < PROMENADE.z1 + 20;
      const d = inside ? 71 + ((i * 31) % 9) : 62 + ((i * 131) % 80);
      if (inside && (i % 3 !== 0 || Math.abs(z - PIER.z) < 12)) continue;
      const x = coastX(z) + d;
      // poza kurortem wydma ma własny kształt — wysokość z profilu plaży i lekko zapuszczone kępy
      const flatK = Math.abs(z - PIER.z) < 930;
      const y = d < 75 || flatK ? sandY(x, z) : SEA_Y + 2 + (2.6 + 0.9 * Math.sin(z / 37) + 0.6 * Math.sin(z / 13 + d / 19)) * smoothstep((d - 75) / 30) * (1 - smoothstep((d - 115) / 50));
      if (!flatK && Math.abs(z - PIER.z) < 1090) continue;
      at2.push([x, y - 0.06, z, i, 0.7 + (i % 5) * 0.16]);
    }
    instanced(merged(blades), at2);
  }

  // ── budki ──
  for (const s of STALLS) {
    const y = s.id === 'wypozyczalnia' ? sandY(s.x, s.z) : Y;
    const p: THREE.BufferGeometry[] = [
      soft(3, 2.55, 4.2, s.x, y, s.z, 0xe9e2cc, 0.12),
      box(3.04, 0.45, 4.24, s.x, y, s.z, s.color),
      soft(3.6, 0.22, 4.9, s.x, y + 2.52, s.z, s.color, 0.08),
      soft(0.55, 0.09, 3.6, s.x - 1.7, y + 1.05, s.z, 0x9a7040, 0.03),
      box(0.06, 1.05, 3.1, s.x - 1.52, y + 1.1, s.z, 0x2a3138),
    ];
    // markiza w pasy
    for (let i = 0; i < 9; i++) {
      const z0 = s.z - 1.98 + i * 0.44, z1 = z0 + 0.44;
      const hex = i % 2 ? 0xf0ead8 : s.color;
      p.push(quad([s.x - 1.5, y + 2.45, z0], [s.x - 2.45, y + 2.12, z0], [s.x - 2.45, y + 2.12, z1], [s.x - 1.5, y + 2.45, z1], hex));
      p.push(quad([s.x - 2.45, y + 2.12, z0], [s.x - 2.45, y + 1.96, z0 + 0.04], [s.x - 2.45, y + 1.96, z1 - 0.04], [s.x - 2.45, y + 2.12, z1], hex));
    }
    for (const k of [-1.6, 1.6]) p.push(box(0.07, 1.05, 0.07, s.x - 1.75, y, s.z + k, 0x7a5a34));
    fixed.push(merged(p));
    sign(s.sign, 3.9, s.x - 1.82, y + 3.15, s.z, W, `#${s.color.toString(16).padStart(6, '0')}`);
    fixed.push(box(0.08, 0.85, 4.05, s.x - 1.76, y + 2.72, s.z, 0x4a3a2a));
    lights.push(box(0.08, 0.1, 2.6, s.x - 1.55, y + 2.3, s.z, 0xffffff));
    solid(s.x - 0.2, s.z, 3.5, 4.3);
  }

  // ── wypożyczalnia: kajaki i rowery wodne na piasku ──
  [0xc0463a, 0xd9a83b, 0x2f6b8c].forEach((c, i) => {
    const x = -10652, z = 2311 + i * 1.6;
    fixed.push(kayakGeometry(c).translate(x, sandY(x, z) - 0.02, z));
    solid(x, z, 3.6, 0.8);
  });
  for (let i = 0; i < 2; i++) {
    const x = -10653, z = 2321 + i * 2.6;
    fixed.push(pedaloGeometry().translate(x, sandY(x, z), z));
    solid(x, z, 2.5, 1.8);
  }
  // wiosła w stojaku
  fixed.push(box(0.1, 1.1, 2.2, -10640, sandY(-10640, 2325), 2326, 0x7a5a34));
  for (let i = 0; i < 6; i++) {
    const z = 2325.1 + i * 0.36;
    fixed.push(merged([rod(-10640.5, sandY(-10640, z), z, -10640.05, sandY(-10640, z) + 1.9, z, 0.025, 0x9a7040), soft(0.07, 0.45, 0.2, -10640.05, sandY(-10640, z) + 1.75, z, 0xd8702f, 0.03)]));
  }

  // ── wieże ratowników z flagą ──
  const flags: THREE.Mesh[] = [];
  for (const [x, z] of TOWERS) {
    const y = sandY(x, z);
    const p: THREE.BufferGeometry[] = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      p.push(rod(x + sx * 1.15, y - 0.2, z + sz * 1.15, x + sx * 0.8, y + 2.4, z + sz * 0.8, 0.07, 0xd8d4c6));
      p.push(rod(x + sx * 0.8, y + 2.4, z + sz * 0.8, x + sx * 0.8, y + 4.3, z + sz * 0.8, 0.045, 0xd8d4c6));
    }
    p.push(soft(2.1, 0.16, 2.1, x, y + 2.35, z, 0x9a7040, 0.03));
    for (const s of [-1, 1]) p.push(box(1.7, 0.07, 0.07, x, y + 3.3, z + s * 0.82, 0xc0463a), box(0.07, 0.07, 1.7, x + s * 0.82, y + 3.3, z, 0xc0463a));
    p.push(...roof(2.5, 0.65, 2.5, y + 4.25, 0xc0463a, 0xede6d2, x, z));
    for (let i = 1; i < 8; i++) p.push(box(0.09, 0.05, 0.6, x + 1.55 - i * 0.075, y + i * 0.3, z, 0x9a7040));
    for (const s of [-0.34, 0.34]) p.push(rod(x + 1.62, y, z + s, x + 0.98, y + 2.5, z + s, 0.035, 0x9a7040));
    p.push(cyl(0.035, 0.05, 6.2, x - 0.9, y, z - 0.9, 0xd8d4c6, 6));
    fixed.push(merged(p));
    solid(x, z, 2.4, 2.4);
    const flagGeo = paint(new THREE.PlaneGeometry(1.1, 0.7, 8, 1).translate(0.55, 0, 0), 0xd9a83b);
    const flag = new THREE.Mesh(flagGeo, std);
    flag.position.set(x - 0.9, y + 5.82, z - 0.9);
    group.add(flag);
    flags.push(flag);
  }

  // ── siatkówka ──
  {
    const y = sandY(VOLLEY.x, VOLLEY.z);
    const p: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) p.push(cyl(0.06, 0.07, 2.6, VOLLEY.x + s * 4.6, sandY(VOLLEY.x + s * 4.6, VOLLEY.z), VOLLEY.z, 0x6b7a80, 8));
    for (let i = 0; i <= 5; i++) p.push(box(9.2, 0.014, 0.014, VOLLEY.x, y + 1.45 + i * 0.18, VOLLEY.z, 0x2a2f33));
    for (let i = 0; i <= 46; i++) p.push(box(0.012, 0.9, 0.012, VOLLEY.x - 4.6 + i * 0.2, y + 1.45, VOLLEY.z, 0x2a2f33));
    p.push(box(9.2, 0.08, 0.04, VOLLEY.x, y + 2.35, VOLLEY.z, 0xede6d2));
    // linie boiska z taśmy leżą na pochyłym piasku
    const line = (ax: number, az: number, bx: number, bz: number): void => {
      p.push(rod(ax, sandY(ax, az) + 0.03, az, bx, sandY(bx, bz) + 0.03, bz, 0.025, 0x2f5f8a));
    };
    for (const s of [-1, 1]) {
      line(VOLLEY.x - 4.5, VOLLEY.z + s * 8, VOLLEY.x + 4.5, VOLLEY.z + s * 8);
      line(VOLLEY.x + s * 4.5, VOLLEY.z - 8, VOLLEY.x + s * 4.5, VOLLEY.z + 8);
      solid(VOLLEY.x + s * 4.6, VOLLEY.z, 0.2, 0.2);
    }
    fixed.push(merged(p));
  }

  // ── plac zabaw ──
  {
    const x = -10590, z = 2296;
    const p: THREE.BufferGeometry[] = [quad([x - 11, Y + 0.04, z + 10], [x + 11, Y + 0.04, z + 10], [x + 11, Y + 0.04, z - 10], [x - 11, Y + 0.04, z - 10], 0xd6c08a)];
    // huśtawki
    for (const s of [-2.6, 2.6]) for (const k of [-0.9, 0.9]) p.push(rod(x - 4 + s, Y, z - 3 + k, x - 4 + s, Y + 2.4, z - 3, 0.06, 0xc0463a));
    p.push(rod(x - 6.6, Y + 2.4, z - 3, x - 1.4, Y + 2.4, z - 3, 0.07, 0x2f6b8c));
    for (const s of [-5.2, -2.9]) {
      for (const k of [-0.25, 0.25]) p.push(rod(x + s + k, Y + 2.4, z - 3, x + s + k, Y + 0.55, z - 3, 0.012, 0x55595c));
      p.push(soft(0.6, 0.06, 0.3, x + s, Y + 0.5, z - 3, 0x9a7040, 0.02));
    }
    // zjeżdżalnia
    for (const s of [-0.35, 0.35]) p.push(rod(x + 5.6, Y, z - 3 + s, x + 5, Y + 1.8, z - 3 + s, 0.04, 0x2f6b8c), rod(x + 4.4, Y, z - 3 + s, x + 4.4, Y + 1.8, z - 3 + s, 0.04, 0x2f6b8c), rod(x + 4.4, Y + 1.8, z - 3 + s, x + 1, Y + 0.3, z - 3 + s, 0.05, 0xd9a83b));
    p.push(quad([x + 4.4, Y + 1.78, z - 2.68], [x + 1, Y + 0.28, z - 2.68], [x + 1, Y + 0.28, z - 3.32], [x + 4.4, Y + 1.78, z - 3.32], 0xb9c2c6));
    p.push(soft(0.7, 0.08, 0.75, x + 4.75, Y + 1.76, z - 3, 0x9a7040, 0.02));
    for (let i = 1; i < 6; i++) p.push(box(0.06, 0.05, 0.7, x + 5.6 - i * 0.1, Y + i * 0.3, z - 3, 0x9a7040));
    // piaskownica i ważka
    for (const s of [-1.6, 1.6]) p.push(soft(3.4, 0.22, 0.22, x - 3, Y, z + 4 + s, 0x9a7040, 0.05), soft(0.22, 0.22, 3.4, x - 3 + s, Y, z + 4, 0x9a7040, 0.05));
    p.push(box(3, 0.1, 3, x - 3, Y, z + 4, 0xe8cf94));
    p.push(cyl(0.12, 0.16, 0.55, x + 4.5, Y, z + 4, 0x55595c), rod(x + 2.6, Y + 0.3, z + 4, x + 6.4, Y + 0.82, z + 4, 0.08, 0x3f7a58));
    fixed.push(merged(p));
    solid(x - 6.6, z - 3, 0.3, 1.8);
    solid(x - 1.4, z - 3, 0.3, 1.8);
    solid(x + 3.4, z - 3, 4.4, 0.8);
    solid(x + 4.5, z + 4, 0.4, 0.4);
  }

  // ── domki kempingowe ──
  const PASTEL = [0xd8b46a, 0x8fb0a0, 0xc98a72, 0x9fb4c8, 0xd9d0b0];
  for (let i = 0; i < 12; i++) {
    const x = -10558 + (i % 4) * 18 + (i % 2) * 1.5;
    const z = 2500 + Math.floor(i / 4) * 20 + ((i * 3) % 4);
    const c = PASTEL[i % PASTEL.length];
    const p: THREE.BufferGeometry[] = [
      soft(5.4, 2.4, 4.4, x, Y + 0.25, z, c, 0.08),
      box(5.2, 0.25, 4.2, x, Y, z, 0x6e675c),
      ...roof(6, 1.5, 5.2, Y + 2.62, i % 2 ? 0x8a3f30 : 0x46545c, 0xe9e2cc, x, z),
      box(0.08, 1.95, 0.9, x - 2.73, Y + 0.25, z - 0.9, 0x5a3f28),
      box(1.4, 0.16, 1.6, x - 3.35, Y, z - 0.9, 0x9a8a70),
      box(0.06, 1.05, 1.15, x - 2.72, Y + 1.15, z + 1, 0xf0ead8),
      box(0.35, 0.18, 1.3, x - 2.86, Y + 0.95, z + 1, 0x9a7040),
    ];
    for (let k = 0; k < 5; k++) p.push(paint(new THREE.SphereGeometry(0.09, 6, 5).translate(x - 2.88, Y + 1.19, z + 0.55 + k * 0.23), k % 2 ? 0xc0463a : 0x4d8a5a));
    fixed.push(merged(p));
    pane(0.9, 0.85, x - 2.76, Y + 1.7, z + 1, -Math.PI / 2);
    pane(1.2, 0.9, x, Y + 1.7, z + 2.22, 0);
    pane(1.2, 0.9, x, Y + 1.7, z - 2.22, Math.PI);
    solid(x, z, 5.5, 4.5);
  }

  // ── dom wczasowy „Mewa” z tarasem ──
  {
    const { x, z } = HOTEL;
    const p: THREE.BufferGeometry[] = [
      soft(13, 14, 40, x, Y, z, 0xe6dcc4, 0.2),
      box(13.1, 0.9, 40.1, x, Y, z, 0x8a7a66),
      soft(14, 0.5, 41, x, Y + 13.9, z, 0x7a3f36, 0.12),
      soft(7, 2.2, 9, x + 1, Y + 14.3, z, 0xe6dcc4, 0.1),
      box(0.12, 2.6, 3.2, x - 6.52, Y, z, 0x4a3524),
      soft(2.6, 0.2, 5.4, x - 7.7, Y + 2.9, z, 0x7a3f36, 0.06),
    ];
    for (const k of [-2.4, 2.4]) p.push(cyl(0.1, 0.1, 2.9, x - 8.8, Y, z + k, 0xd8d4c6, 8));
    for (let floor = 0; floor < 4; floor++) {
      const fy = Y + 1.3 + floor * 3.2;
      for (let k = -18; k <= 18; k += 4.5) {
        if (floor === 0 && Math.abs(k) < 4) continue;
        pane(1.9, 1.6, x - 6.53, fy + 0.6, z + k, -Math.PI / 2);
        pane(1.9, 1.6, x + 6.53, fy + 0.6, z + k, Math.PI / 2);
        p.push(box(0.08, 1.75, 0.08, x - 6.55, fy - 0.2, z + k, 0xf0ead8));
        if (floor > 0) {
          p.push(soft(1.15, 0.14, 2.7, x - 7.05, fy - 0.35, z + k, 0xcfc4aa, 0.03));
          const bc = (floor + Math.round(k)) % 2 ? 0xd8a23b : 0x2f6b8c;
          p.push(box(0.07, 0.7, 2.6, x - 7.58, fy - 0.2, z + k, bc), box(0.1, 0.07, 2.7, x - 7.58, fy + 0.55, z + k, 0x55595c));
        }
      }
      for (const k of [-3.2, 3.2]) {
        pane(1.6, 1.5, x + k, fy + 0.6, z - 20.03, Math.PI);
        pane(1.6, 1.5, x + k, fy + 0.6, z + 20.03, 0);
      }
    }
    // taras z balustradą
    p.push(box(12, 0.12, 30, x - 13, Y, z, 0xb0855a));
    for (let k = -15; k <= 15; k += 1.5) if (Math.abs(k) > 3) p.push(box(0.07, 0.95, 0.07, x - 19, Y + 0.1, z + k, 0xf0ead8));
    for (const s of [-1, 1]) p.push(box(0.1, 0.09, 12, x - 19, Y + 1.02, z + s * 9, 0xf0ead8));
    for (const k of [-11, -5, 6, 12]) {
      const tx = x - 13;
      p.push(cyl(0.55, 0.55, 0.05, tx, Y + 0.82, z + k, 0xf0ead8, 16), cyl(0.04, 0.04, 0.82, tx, Y, z + k, 0x55595c, 6), cyl(0.24, 0.28, 0.04, tx, Y + 0.1, z + k, 0x55595c));
      for (const s of [-1, 1]) {
        p.push(soft(0.45, 0.06, 0.45, tx + s * 0.95, Y + 0.45, z + k, 0x8a5a30, 0.02), soft(0.06, 0.5, 0.45, tx + s * 1.17, Y + 0.5, z + k, 0x8a5a30, 0.02), box(0.3, 0.45, 0.3, tx + s * 0.95, Y + 0.02, z + k, 0x55595c));
      }
      solid(tx, z + k, 1.2, 1.2);
    }
    fixed.push(merged(p));
    instanced(umbrella(0xd9a83b, 0xede6d2, 1.6), [-11, -5, 6, 12].map((k) => [x - 13, Y + 0.05, z + k] as const));
    sign('DOM WCZASOWY „MEWA”', 16, x - 6.6, Y + 15.1, z, W, '#1f3f5c');
    fixed.push(box(0.2, 3.2, 16.2, x - 6.45, Y + 13.5, z, 0x26303a));
    solid(x, z, 13.2, 40.2);
    for (const s of [-1, 1]) solid(x - 19, z + s * 9, 0.2, 12.4);
  }

  // ── parking ──
  {
    const at3: Array<[number, number, number, number]> = [];
    for (let i = 0; i < 14; i++) {
      if ((i * 5) % 7 === 2) continue;
      const x = PARKING.x0 + 10.5 + (i % 7) * 10 + (Math.floor(i / 7) % 2) * 5;
      const z = i < 7 ? PARKING.z0 + 9 : PARKING.z1 - 9;
      at3.push([x, Y + 0.05, z, i < 7 ? 0 : Math.PI]);
      solid(x, z, 1.7, 3.3);
    }
    instanced(smallCar(), at3, carMat, [0xb8473a, 0x3f6a86, 0xd8c8a0, 0x5a7a52, 0xd98a3a, 0xe8e4da]);
    sign('PARKING STRZEŻONY', 5, PARKING.x1 - 3, Y + 2.3, 2440, Math.PI / 2, '#1d4a7a');
    fixed.push(box(0.14, 2.6, 0.14, PARKING.x1 - 3.05, Y, 2440, 0x55595c));
    sign('SŁONE PIASKI ZAPRASZAJĄ', 8, -10384, Y + 3.6, 2441, Math.PI / 2, '#8a3f30');
    for (const s of [-3.6, 3.6]) fixed.push(box(0.2, 4.4, 0.2, -10384.1, Y, 2441 + s, 0x6b5138));
    solid(-10384, 2441, 0.4, 7.6);
  }

  // ── latarnia morska ──
  const beam = new THREE.Group();
  {
    const { x, z } = LIGHTHOUSE;
    const y = sandY(x, z);
    const p: THREE.BufferGeometry[] = [cyl(3.6, 4, 1.4, x, y - 0.5, z, 0x8f897c, 20)];
    const H = 24;
    for (let i = 0; i < 6; i++) {
      const r0 = 2.7 - (i / 6) * 1.1, r1 = 2.7 - ((i + 1) / 6) * 1.1;
      p.push(cyl(r1, r0, H / 6, x, y + 0.9 + (i * H) / 6, z, i % 2 ? 0xe9e4d6 : 0xa83a30, 24));
    }
    const top = y + 0.9 + H;
    p.push(cyl(2.3, 1.75, 0.45, x, top, z, 0x33383c, 24));
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      p.push(box(0.07, 0.95, 0.07, x + Math.cos(a) * 2.18, top + 0.45, z + Math.sin(a) * 2.18, 0x33383c));
    }
    p.push(paint(new THREE.TorusGeometry(2.18, 0.05, 6, 40).rotateX(Math.PI / 2).translate(x, top + 1.4, z), 0x33383c));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      p.push(box(0.09, 2, 0.09, x + Math.cos(a) * 1.3, top + 0.45, z + Math.sin(a) * 1.3, 0x33383c));
    }
    p.push(paint(new THREE.ConeGeometry(1.75, 1.3, 24).translate(x, top + 3.1, z), 0x8a3f30), cyl(0.05, 0.05, 1, x, top + 3.6, z, 0x33383c, 6));
    p.push(box(0.1, 2.3, 1.1, x + 2.66, y + 0.9, z, 0x3f2f24));
    fixed.push(merged(p));
    lights.push(paint(new THREE.CylinderGeometry(1.1, 1.1, 1.6, 16).translate(x, top + 1.35, z), 0xffffff));
    for (let i = 1; i < 4; i++) pane(0.5, 0.8, x + 2.72 - i * 0.28, y + 1 + i * 6, z, Math.PI / 2);
    const beamMat = applyAtmosphere(new THREE.MeshBasicMaterial({ color: 0xfff0c0, vertexColors: true, transparent: true, opacity: 0.13, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), { additive: true });
    const cone = new THREE.ConeGeometry(6.5, 104, 20, 8, true).rotateZ(Math.PI / 2).translate(52, 0, 0);
    // snop gaśnie z odległością, zamiast kończyć się równym krążkiem
    const reach = cone.getAttribute('position');
    const fade = new Float32Array(reach.count * 3);
    for (let i = 0; i < reach.count; i++) fade.fill(Math.pow(Math.max(0, 1 - reach.getX(i) / 104), 1.6), i * 3, i * 3 + 3);
    cone.setAttribute('color', new THREE.BufferAttribute(fade, 3));
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(cone, beamMat);
      m.rotation.y = i * Math.PI;
      beam.add(m);
    }
    beam.position.set(x, top + 1.35, z);
    group.add(beam);
    collision.addCircle(x, z, 3.9, GROUND);
  }

  // ── molo ──
  {
    const deckY = PIER.deckY;
    const planks: Array<[number, number, number]> = [];
    for (let x = PIER.headX1; x <= PIER.x1; x += 0.5) planks.push([x, deckY - 0.12, PIER.z]);
    instanced(merged([box(0.46, 0.12, PIER.half * 2, 0, 0, 0, 0xffffff)]), planks, std, [0xa9865a, 0x9a7a52, 0xb39266, 0xa08056]);
    const head: Array<[number, number, number]> = [];
    for (let x = PIER.x0; x < PIER.headX1; x += 0.5) head.push([x, deckY - 0.12, PIER.z]);
    instanced(merged([box(0.46, 0.12, PIER.headHalf * 2, 0, 0, 0, 0xffffff)]), head, std, [0xa9865a, 0x9a7a52, 0xb39266, 0xa08056]);
    const piles: Array<[number, number, number]> = [];
    for (let x = PIER.headX1; x <= -10660; x += 10) for (const s of [-1, 1]) piles.push([x, deckY, PIER.z + s * (PIER.half - 0.25)]);
    for (let x = PIER.x0 + 1; x < PIER.headX1; x += 7) for (let s = -PIER.headHalf + 1; s <= PIER.headHalf - 1; s += 7.3) piles.push([x, deckY, PIER.z + s]);
    instanced(merged([cyl(0.22, 0.25, 9, 0, -9.1, 0, 0x5a4632, 10)]), piles);
    const beams: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) beams.push(box(PIER.x1 - PIER.headX1, 0.28, 0.22, (PIER.x1 + PIER.headX1) / 2, deckY - 0.4, PIER.z + s * (PIER.half - 0.25), 0x6b543a));
    // poręcze (z kolizją na pokładzie)
    const rail = (ax: number, az: number, bx: number, bz: number): void => {
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.round(len / 2.4));
      for (let i = 0; i <= n; i++) beams.push(box(0.1, 1.05, 0.1, ax + ((bx - ax) * i) / n, deckY, az + ((bz - az) * i) / n, 0xe9e2cc));
      for (const h of [0.55, 1.02]) beams.push(rod(ax, deckY + h, az, bx, deckY + h, bz, h > 0.8 ? 0.055 : 0.028, 0xe9e2cc));
      solid((ax + bx) / 2, (az + bz) / 2, Math.abs(bx - ax) + 0.12, Math.abs(bz - az) + 0.12, DECK);
    };
    const land = -10638;
    for (const s of [-1, 1]) {
      rail(PIER.headX1, PIER.z + s * (PIER.half - 0.08), land, PIER.z + s * (PIER.half - 0.08));
      rail(PIER.headX1, PIER.z + s * (PIER.half - 0.08), PIER.headX1, PIER.z + s * (PIER.headHalf - 0.08));
      rail(PIER.x0 + 0.1, PIER.z + s * (PIER.headHalf - 0.08), PIER.headX1, PIER.z + s * (PIER.headHalf - 0.08));
    }
    rail(PIER.x0 + 0.1, PIER.z - PIER.headHalf + 0.1, PIER.x0 + 0.1, PIER.z + PIER.headHalf - 0.1);
    // kawiarenka
    const cx = PIER.x0 + 5.5;
    beams.push(
      soft(5, 2.8, 8, cx, deckY, PIER.z, 0xf0ead8, 0.15),
      box(5.06, 0.6, 8.06, cx, deckY, PIER.z, 0x2f6b8c),
      ...roof(7, 1.5, 9.2, deckY + 2.8, 0xa83a30, 0xf0ead8, cx, PIER.z),
      soft(0.5, 0.1, 5.2, cx + 2.75, deckY + 1.05, PIER.z, 0x9a7040, 0.03),
      box(0.06, 1.1, 5, cx + 2.51, deckY + 1.12, PIER.z, 0x2a3138),
    );
    for (const [x, z] of CAFE_TABLES) {
      beams.push(cyl(0.45, 0.45, 0.05, x, deckY + 0.74, z, 0xf0ead8, 14), cyl(0.04, 0.04, 0.74, x, deckY, z, 0x55595c, 6));
      for (const s of [-1, 1]) beams.push(soft(0.42, 0.06, 0.42, x + s * 0.8, deckY + 0.44, z, 0xc0463a, 0.02), soft(0.06, 0.45, 0.42, x + s * 1.0, deckY + 0.5, z, 0xc0463a, 0.02), cyl(0.04, 0.04, 0.44, x + s * 0.8, deckY, z, 0x55595c, 6));
      solid(x, z, 0.9, 0.9, DECK);
    }
    fixed.push(merged(beams));
    instanced(umbrella(0x2f6b8c, 0xede6d2, 1.2), CAFE_TABLES.map(([x, z]) => [x, deckY, z] as const));
    sign('KAWIARENKA „NA KOŃCU ŚWIATA”', 6.6, cx + 3.55, deckY + 3.1, PIER.z, Math.PI / 2, '#1f3f5c');
    lights.push(box(0.08, 0.1, 5, cx + 2.6, deckY + 2.55, PIER.z, 0xffffff));
    solid(cx + 0.2, PIER.z, 5.6, 8.2, DECK);
    // słupki przy wejściu: auto nie wjedzie na molo
    const posts: THREE.BufferGeometry[] = [];
    for (const k of [-2.6, -0.9, 0.9, 2.6]) {
      posts.push(cyl(0.11, 0.13, 0.8, -10621.5, Y, PIER.z + k, 0x2b3438, 8));
      solid(-10621.5, PIER.z + k, 0.3, 0.3);
    }
    fixed.push(merged(posts));
    sign('MOLO', 3.2, -10634, Y + 3.7, PIER.z, Math.PI / 2, '#1f3f5c');
    for (const s of [-1, 1]) fixed.push(box(0.22, 4.1, 0.22, -10634.1, Y, PIER.z + s * 2.9, 0xe9e2cc));
    fixed.push(box(0.14, 0.75, 5.8, -10634.1, Y + 3.33, PIER.z, 0x1f3f5c));
  }

  // ── łodzie, żaglówki i boje na wodzie ──
  const bobbing: Array<{ o: THREE.Object3D; y: number; phase: number }> = [];
  const float = (geo: THREE.BufferGeometry, x: number, z: number, ry: number, y = SEA_Y): void => {
    const m = new THREE.Mesh(geo, std);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    group.add(m);
    bobbing.push({ o: m, y, phase: x * 0.13 + z * 0.07 });
  };
  [[-10760, 2250, 0.4, 0xc0463a], [-10800, 2545, 2.1, 0x2f6b8c], [-10930, 2310, 3.5, 0x3f7a58], [-10742, 2585, 1.2, 0xd9a83b]].forEach(([x, z, ry, c]) =>
    float(hull(4.2, 1.6, 0.55, c, 0x8a6a44), x, z, ry, SEA_Y - 0.14),
  );
  [[-10860, 2200, 0.3, 0xede6d2], [-10975, 2480, 2.6, 0xc0463a], [-10820, 2680, 4.4, 0xd9a83b], [-11080, 2340, 1.1, 0xede6d2]].forEach(([x, z, ry, sail]) => {
    const g = merged([
      hull(6.4, 2.2, 0.8, 0xe9e4d6, 0x8a6a44),
      cyl(0.05, 0.07, 7.4, 0.3, 0.3, 0, 0xd8d4c6, 8),
      rod(0.3, 1.5, 0, -2.6, 1.4, 0, 0.045, 0xd8d4c6),
      tris([[0.24, 1.62, 0], [-2.55, 1.55, 0.25], [0.24, 7.55, 0]], sail),
      tris([[0.42, 1.1, 0], [0.42, 6.6, 0], [2.9, 0.9, -0.15]], 0xede6d2),
    ]);
    float(g, x, z, ry, SEA_Y - 0.2);
  });
  const buoys: Array<[number, number, number]> = [];
  for (let z = 1760; z <= 3140; z += 16) if (Math.abs(z - PIER.z) > 8) buoys.push([-10760, SEA_Y, z]);
  instanced(merged([paint(new THREE.SphereGeometry(0.32, 10, 8), 0xc0463a), cyl(0.04, 0.04, 0.4, 0, 0.2, 0, 0xf0ead8, 6)]), buoys);

  // ── mewy ──
  const GULLS = 26;
  const gullBody = merged([
    paint(new THREE.SphereGeometry(0.14, 8, 6).scale(1.9, 0.85, 0.85), 0xf2efe8),
    paint(new THREE.SphereGeometry(0.085, 8, 6).translate(0.27, 0.07, 0), 0xf2efe8),
    paint(new THREE.ConeGeometry(0.028, 0.11, 6).rotateZ(-Math.PI / 2).translate(0.39, 0.06, 0), 0xd8952f),
    tris([[-0.2, 0, -0.04], [-0.44, 0.02, -0.11], [-0.44, 0.02, 0.11]], 0xf2efe8),
  ]);
  const wing = (s: number): THREE.BufferGeometry =>
    merged([
      tris([[0.14, 0, 0], [-0.1, 0, 0], [-0.04, 0.02, s * 0.46]], 0xd9dde0),
      tris([[0.14, 0, 0], [-0.04, 0.02, s * 0.46], [0.04, 0.02, s * 0.46]], 0xd9dde0),
      tris([[0.04, 0.02, s * 0.46], [-0.04, 0.02, s * 0.46], [-0.14, -0.01, s * 0.74]], 0x4a5056),
    ]);
  const gulls = [gullBody, wing(1), wing(-1)].map((g) => {
    const im = new THREE.InstancedMesh(g, std, GULLS);
    im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(im);
    return im;
  });

  // ── scalone reszty, okna, światła, poświata ──
  for (const g of fixed) {
    const m = new THREE.Mesh(g, std);
    m.matrixAutoUpdate = false;
    m.receiveShadow = true;
    group.add(m);
  }
  const addMerged = (list: THREE.BufferGeometry[], mat: THREE.Material): void => {
    for (const g of list) for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
    const m = new THREE.Mesh(merged(list), mat);
    m.matrixAutoUpdate = false;
    group.add(m);
  };
  addMerged(windows, windowMat);
  addMerged(lights, lampMat);
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 64;
  {
    const g = glowCanvas.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.3, 'rgba(255,255,255,0.35)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  const glowGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lampGlow, 3));
  const glowMat = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(glowCanvas), color: 0xffb050, size: 3.4, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const glow = new THREE.Points(glowGeo, glowMat);
  glow.renderOrder = 3;
  group.add(glow);

  const lampDay = new THREE.Color(0x8f8a7a);
  const lampNight = new THREE.Color(0xffd590);
  const winDay = new THREE.Color(0x31424f);
  const winNight = new THREE.Color(0xd59a52);
  const gm = new THREE.Matrix4();
  const gq = new THREE.Quaternion();
  const wq = new THREE.Quaternion();
  const gp = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);
  const xAxis = new THREE.Vector3(1, 0, 0);

  return {
    group,
    update(t, night) {
      lampMat.color.copy(lampDay).lerp(lampNight, night);
      windowMat.color.copy(winDay).lerp(winNight, night);
      glowMat.opacity = night * 0.85;
      glow.visible = night > 0.02;
      beam.visible = night > 0.15;
      beam.rotation.y = t * 0.55;
      for (const flag of flags) {
        const pos = flag.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          pos.setZ(i, Math.sin(x * 5 - t * 7) * 0.11 * x);
        }
        pos.needsUpdate = true;
      }
      for (const b of bobbing) {
        b.o.position.y = b.y + Math.sin(t * 1.1 + b.phase) * 0.09;
        b.o.rotation.x = Math.sin(t * 0.85 + b.phase) * 0.045;
        b.o.rotation.z = Math.sin(t * 0.7 + b.phase * 1.7) * 0.03;
      }
      for (let i = 0; i < GULLS; i++) {
        const r = 14 + ((i * 17) % 46);
        const dir = i % 3 === 0 ? -1 : 1;
        const a = dir * t * (5.5 / r) + i * 2.4;
        const cx = -10715 + ((i * 53) % 130) - 80;
        const cz = 2400 + ((i * 97) % 380) - 190;
        gp.set(cx + Math.cos(a) * r, SEA_Y + 9 + ((i * 7) % 14) + Math.sin(t * 0.7 + i) * 1.6, cz + Math.sin(a) * r);
        gq.setFromAxisAngle(up, -a - (dir * Math.PI) / 2);
        gm.compose(gp, gq, one);
        gulls[0].setMatrixAt(i, gm);
        // seria uderzeń skrzydłami, potem szybowanie
        const flap = Math.sin(t * 9 + i) * 0.55 * Math.max(0, Math.sin(t * 0.8 + i * 1.3)) + 0.12;
        for (let k = 1; k <= 2; k++) {
          wq.setFromAxisAngle(xAxis, k === 1 ? -flap : flap).premultiply(gq);
          gm.compose(gp, wq, one);
          gulls[k].setMatrixAt(i, gm);
        }
      }
      for (const g of gulls) g.instanceMatrix.needsUpdate = true;
    },
  };
}

function smoothstep(v: number): number {
  const t = v < 0 ? 0 : v > 1 ? 1 : v;
  return t * t * (3 - 2 * t);
}
