/**
 * CityStreetsMesh.ts — jezdnie, chodniki, place, tory i tafla rzeki całego Solnogrodu.
 * Taśmy w kaflach 1500 m, pocięte wzdłuż trójkątów gruntu: leżą dokładnie na wzgórzach miasta
 * i są na tyle tanie, że widać je z każdej wysokości. Wysokości w tym pliku liczą się od gruntu.
 */

import * as THREE from 'three';
import { applyAtmosphere } from './Shaders';
import { cityY, onCityGround } from './uplands';
import { CITY_AREAS, CITY_RAIL, CITY_RIVER, CITY_SQUARES, CITY_STREETS, type CityPoint } from '../data/cityStreets';

const TILE = 1500;

const WALK = { aleja: 4.2, ulica: 2.6, uliczka: 1.4, bulwar: 3 } as const;
const ROAD_COLOR = { aleja: 0x3d3c3a, ulica: 0x4a4845, uliczka: 0x6a645a, bulwar: 0x55524c } as const;

class Tiles {
  private readonly data = new Map<string, { pos: number[]; col: number[]; idx: number[] }>();
  private readonly color = new THREE.Color();

  private bucket(x: number, z: number): { pos: number[]; col: number[]; idx: number[] } {
    const k = `${Math.floor(x / TILE)}:${Math.floor(z / TILE)}`;
    let b = this.data.get(k);
    if (!b) this.data.set(k, (b = { pos: [], col: [], idx: [] }));
    return b;
  }

  /** wypukły wielokąt położony na gruncie, `lift` metrów nad nim */
  private poly(pts: ReadonlyArray<CityPoint>, lift: number, hex: number): void {
    const t = this.bucket(pts[0][0], pts[0][1]);
    this.color.setHex(hex);
    const { r, g, b } = this.color;
    onCityGround(pts, (p) => {
      let area = 0;
      for (let i = 0; i < p.length; i++) {
        const q = p[(i + 1) % p.length];
        area += p[i][0] * q[1] - q[0] * p[i][1];
      }
      if (Math.abs(area) < 1e-4) return;
      // normalna do góry
      if (area > 0) p.reverse();
      const base = t.pos.length / 3;
      for (const [x, z] of p) {
        t.pos.push(x, cityY(x, z) + lift, z);
        t.col.push(r, g, b);
      }
      for (let i = 2; i < p.length; i++) t.idx.push(base, base + i - 1, base + i);
    });
  }

  tri(a: CityPoint, b: CityPoint, c: CityPoint, y: number, hex: number): void {
    this.poly([a, b, c], y, hex);
  }

  quad(a: CityPoint, b: CityPoint, c: CityPoint, d: CityPoint, y: number, hex: number): void {
    // na ciasnych łukach taśma potrafi się skrzyżować; wtedy dwa trójkąty zamiast wklęsłego czworokąta
    const turn = (p: CityPoint, q: CityPoint, r: CityPoint): boolean => (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) > 0;
    const s = turn(a, b, c);
    if (turn(b, c, d) === s && turn(c, d, a) === s && turn(d, a, b) === s) this.poly([a, b, c, d], y, hex);
    else {
      this.poly([a, b, c], y, hex);
      this.poly([a, c, d], y, hex);
    }
  }

  /** taśma wzdłuż łamanej; `off` przesuwa ją w bok */
  strip(pts: ReadonlyArray<CityPoint>, half: number, y: number, hex: number, off = 0, dash = 0): void {
    let run = 0;
    const side = (i: number, s: number): CityPoint => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
      return [pts[i][0] + nx * (off + s * half), pts[i][1] + nz * (off + s * half)];
    };
    for (let i = 1; i < pts.length; i++) {
      const a = side(i - 1, -1), b = side(i - 1, 1), c = side(i, 1), d = side(i, -1);
      if (!dash) {
        this.quad(a, b, c, d, y, hex);
        continue;
      }
      const len = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const mix = (p: CityPoint, q: CityPoint, t: number): CityPoint => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      for (let s = dash * 0.5 - (run % dash); s < len; s += dash) {
        const t0 = Math.max(0, s / len), t1 = Math.min(1, (s + dash * 0.45) / len);
        if (t1 > t0) this.quad(mix(a, d, t0), mix(b, c, t0), mix(b, c, t1), mix(a, d, t1), y, hex);
      }
      run += len;
    }
  }

  disc(x: number, z: number, r: number, y: number, hex: number, n = 24): void {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
      this.tri([x, z], [x + Math.cos(a) * r, z + Math.sin(a) * r], [x + Math.cos(b) * r, z + Math.sin(b) * r], y, hex);
    }
  }

  build(group: THREE.Group, mat: THREE.Material): void {
    for (const b of this.data.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      const nor = new Float32Array(b.pos.length);
      for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setIndex(b.idx);
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
  }
}

export function buildCityStreetsMesh(): { group: THREE.Group; dispose(): void } {
  const group = new THREE.Group();
  group.name = 'city-streets';
  const t = new Tiles();

  CITY_STREETS.forEach((s, i) => {
    const ring = s.id === 'obwodnica';
    const half = s.width / 2;
    // drobne różnice wysokości rozstrzygają skrzyżowania bez migotania
    const jitter = (i % 13) * 0.0007;
    if (!ring) t.strip(s.pts, half + WALK[s.kind], 0.025 + jitter, s.kind === 'uliczka' ? 0x8f877a : 0x9b968a);
    else t.strip(s.pts, half + 2.5, 0.03, 0x6f695c);
    t.strip(s.pts, half, 0.075 + (ring ? 0.012 : s.kind === 'aleja' ? 0.01 : jitter), ring ? 0x363533 : ROAD_COLOR[s.kind]);
    if (s.kind === 'aleja') t.strip(s.pts, 0.1, 0.1, 0xd9d5c6, 0, 9);
    if (ring) for (const side of [-1, 1]) t.strip(s.pts, 0.12, 0.1, 0xd9d5c6, side * (half - 0.6));
  });

  for (const q of CITY_SQUARES) {
    if (q.kind === 'rondo') {
      t.disc(q.x, q.z, q.r, 0.095, 0x3d3c3a);
      t.disc(q.x, q.z, q.r * 0.48, 0.11, 0x9b968a);
      t.disc(q.x, q.z, q.r * 0.42, 0.12, 0x5f7a3a);
    } else if (q.id !== 'plac_wyborczy') {
      t.disc(q.x, q.z, q.r, 0.095, 0x8f877a);
      t.disc(q.x, q.z, q.r * 0.3, 0.11, 0xb8b0a0);
    }
  }

  // tory: podsypka, podkłady, dwie szyny
  const rail: CityPoint[] = [];
  for (let i = 1; i < CITY_RAIL.length; i++) {
    const [ax, az] = CITY_RAIL[i - 1], [bx, bz] = CITY_RAIL[i];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 30);
    for (let k = 0; k < n; k++) rail.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  t.strip(rail, 2.4, 0.105, 0x6b6459);
  for (let i = 1; i < rail.length; i++) {
    const [ax, az] = rail[i - 1], [bx, bz] = rail[i];
    const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
    for (let s = 0; s < len; s += 1.3) {
      const x = ax + ux * s, z = az + uz * s;
      const at = (along: number, across: number): CityPoint => [x + ux * along - uz * across, z + uz * along + ux * across];
      t.quad(at(0, -1.35), at(0, 1.35), at(0.45, 1.35), at(0.45, -1.35), 0.125, 0x4a3a2c);
    }
  }
  for (const off of [-0.75, 0.75]) t.strip(rail, 0.07, 0.17, 0x9a9ca0, off);

  // tafla widoczna z daleka (z bliska przykrywa ją woda z kafla świata) i nabrzeża
  t.strip(CITY_RIVER.pts, CITY_RIVER.width / 2 + 2.4, 0.012, 0x8f897c);
  t.strip(CITY_RIVER.pts, CITY_RIVER.width / 2, 0.018, 0x3f6a78);
  const island = CITY_RIVER.island;
  const cx = island.reduce((a, p) => a + p[0], 0) / island.length, cz = island.reduce((a, p) => a + p[1], 0) / island.length;
  for (let i = 1; i < island.length; i++) t.tri([cx, cz], island[i - 1], island[i], 0.06, 0x67863a);

  // alejki w parkach: od bram do środka
  for (const a of CITY_AREAS) {
    if (a.style !== 'park') continue;
    const px = a.poly.reduce((s, p) => s + p[0], 0) / a.poly.length, pz = a.poly.reduce((s, p) => s + p[1], 0) / a.poly.length;
    const loop = a.poly.map((p): CityPoint => [px + (p[0] - px) * 0.66, pz + (p[1] - pz) * 0.66]);
    loop.push(loop[0]);
    t.strip(loop, 2, 0.14, 0xc2b394);
    for (let i = 0; i < a.poly.length - 1; i += Math.max(1, Math.floor(a.poly.length / 5))) {
      const from = a.poly[i], mid: CityPoint = [(from[0] + px) / 2 + (pz - from[1]) * 0.12, (from[1] + pz) / 2 + (from[0] - px) * 0.12];
      t.strip([from, mid, [px, pz]], 1.6, 0.145 + i * 0.0001, 0xc2b394);
    }
  }

  const mat = applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.94, metalness: 0 }));
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1;
  mat.polygonOffsetUnits = -4;
  t.build(group, mat);
  return {
    group,
    dispose(): void {
      for (const o of group.children) (o as THREE.Mesh).geometry.dispose();
      group.clear();
      mat.dispose();
    },
  };
}
